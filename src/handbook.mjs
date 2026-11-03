import { readFile, stat } from 'node:fs/promises';

function tokenize(value = '') {
  const normalized = String(value).toLowerCase();
  const matches = normalized.match(/[a-z0-9_]+|[\p{Script=Han}]+/gu) || [];
  const tokens = new Set();

  for (const match of matches) {
    tokens.add(match);
    if (/^[\p{Script=Han}]+$/u.test(match) && match.length > 2) {
      for (let size = 2; size <= Math.min(4, match.length); size += 1) {
        for (let index = 0; index <= match.length - size; index += 1) {
          tokens.add(match.slice(index, index + size));
        }
      }
    }
  }

  return [...tokens];
}

export function parseSections(markdown) {
  const sections = [];
  let current = null;

  for (const line of String(markdown).split(/\r?\n/)) {
    const heading = /^(#{2,4})\s+(.+?)\s*$/.exec(line);
    if (heading) {
      if (current) sections.push(current);
      current = {
        level: heading[1].length,
        title: heading[2].trim(),
        content: '',
        keywords: [],
      };
      continue;
    }
    if (current) current.content += `${line}\n`;
  }

  if (current) sections.push(current);

  return sections.map((section) => ({
    ...section,
    content: section.content.trim(),
    keywords: tokenize(`${section.title} ${section.content}`),
  }));
}

export function selectSections(sections, { topic = '', query = '', limit = 4 } = {}) {
  const normalizedTopic = String(topic).trim().toLowerCase();
  const topicTokens = tokenize(topic);
  const queryTokens = tokenize(query);

  const ranked = sections.map((section, index) => {
    const title = section.title.toLowerCase();
    const haystack = `${title} ${section.content.toLowerCase()}`;
    let score = normalizedTopic && title === normalizedTopic ? 20 : 0;
    for (const token of topicTokens) if (haystack.includes(token)) score += 6;
    for (const token of queryTokens) if (haystack.includes(token)) score += 2;
    return { section, score, index };
  });

  ranked.sort((a, b) => b.score - a.score || a.index - b.index);

  const selected = [];
  let totalCharacters = 0;
  for (const { section } of ranked.slice(0, Math.max(0, limit))) {
    const remaining = 12_000 - totalCharacters;
    if (remaining <= 0) break;
    const content = section.content.slice(0, remaining);
    selected.push({ ...section, content });
    totalCharacters += content.length;
  }
  return selected;
}

export function createHandbookStore(filePath) {
  let cachedMtime = -1;
  let cachedSections = [];

  return {
    async getRelevant(input = {}) {
      const fileStat = await stat(filePath);
      if (fileStat.mtimeMs !== cachedMtime) {
        cachedSections = parseSections(await readFile(filePath, 'utf8'));
        cachedMtime = fileStat.mtimeMs;
      }
      return selectSections(cachedSections, input);
    },
  };
}
