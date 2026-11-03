function isBlockStart(line) {
  return /^\s*```/.test(line)
    || /^#{1,3}\s+/.test(line)
    || /^\s*[-*]\s+/.test(line)
    || /^\s*\d+[.)]\s+/.test(line)
    || /^\s*>\s?/.test(line);
}

export function parseMarkdownBlocks(source = '') {
  const rows = String(source).replace(/\r\n?/g, '\n').split('\n');
  const blocks = [];
  let index = 0;

  while (index < rows.length) {
    const line = rows[index];
    if (!line.trim()) { index += 1; continue; }

    const fence = line.match(/^\s*```\s*([\w+-]*)\s*$/);
    if (fence) {
      const code = [];
      index += 1;
      while (index < rows.length && !/^\s*```\s*$/.test(rows[index])) {
        code.push(rows[index]);
        index += 1;
      }
      if (index < rows.length) index += 1;
      blocks.push({ type: 'code', language: fence[1] || '', text: code.join('\n') });
      continue;
    }

    const heading = line.match(/^(#{1,3})\s+(.+)$/);
    if (heading) {
      blocks.push({ type: 'heading', depth: heading[1].length, text: heading[2].trim() });
      index += 1;
      continue;
    }

    const unordered = line.match(/^\s*[-*]\s+(.+)$/);
    const ordered = line.match(/^\s*\d+[.)]\s+(.+)$/);
    if (unordered || ordered) {
      const isOrdered = Boolean(ordered);
      const pattern = isOrdered ? /^\s*\d+[.)]\s+(.+)$/ : /^\s*[-*]\s+(.+)$/;
      const items = [];
      while (index < rows.length) {
        const match = rows[index].match(pattern);
        if (!match) break;
        items.push(match[1].trim());
        index += 1;
      }
      blocks.push({ type: 'list', ordered: isOrdered, items });
      continue;
    }

    if (/^\s*>\s?/.test(line)) {
      const quote = [];
      while (index < rows.length) {
        const match = rows[index].match(/^\s*>\s?(.*)$/);
        if (!match) break;
        quote.push(match[1]);
        index += 1;
      }
      blocks.push({ type: 'quote', text: quote.join('\n').trim() });
      continue;
    }

    const paragraph = [line.trim()];
    index += 1;
    while (index < rows.length && rows[index].trim() && !isBlockStart(rows[index])) {
      paragraph.push(rows[index].trim());
      index += 1;
    }
    blocks.push({ type: 'paragraph', text: paragraph.join('\n') });
  }
  return blocks;
}

function appendInline(host, source, documentImpl) {
  const pattern = /(\*\*[^*\n]+\*\*|`[^`\n]+`|\[[^\]\n]+\]\(https?:\/\/[^\s)]+\))/g;
  let cursor = 0;
  for (const match of source.matchAll(pattern)) {
    if (match.index > cursor) host.append(documentImpl.createTextNode(source.slice(cursor, match.index)));
    const token = match[0];
    if (token.startsWith('**')) {
      const strong = documentImpl.createElement('strong');
      strong.textContent = token.slice(2, -2);
      host.append(strong);
    } else if (token.startsWith('`')) {
      const code = documentImpl.createElement('code');
      code.textContent = token.slice(1, -1);
      host.append(code);
    } else {
      const parts = token.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
      const link = documentImpl.createElement('a');
      link.textContent = parts[1];
      link.href = parts[2];
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      host.append(link);
    }
    cursor = match.index + token.length;
  }
  if (cursor < source.length) host.append(documentImpl.createTextNode(source.slice(cursor)));
}

async function copyText(value, button) {
  try {
    await navigator.clipboard.writeText(value);
    const previous = button.textContent;
    button.textContent = '已复制';
    setTimeout(() => { button.textContent = previous; }, 1200);
  } catch {
    button.textContent = '复制失败';
  }
}

export function renderMarkdown(host, source, { documentImpl = document } = {}) {
  const fragment = documentImpl.createDocumentFragment();
  for (const block of parseMarkdownBlocks(source)) {
    if (block.type === 'code') {
      const wrapper = documentImpl.createElement('section');
      wrapper.className = 'md-code';
      const header = documentImpl.createElement('div');
      header.className = 'md-code-head';
      const language = documentImpl.createElement('span');
      language.textContent = block.language || 'text';
      const copy = documentImpl.createElement('button');
      copy.type = 'button';
      copy.textContent = '复制代码';
      copy.addEventListener('click', () => copyText(block.text, copy));
      const pre = documentImpl.createElement('pre');
      const code = documentImpl.createElement('code');
      code.textContent = block.text;
      pre.append(code);
      header.append(language, copy);
      wrapper.append(header, pre);
      fragment.append(wrapper);
      continue;
    }

    if (block.type === 'list') {
      const list = documentImpl.createElement(block.ordered ? 'ol' : 'ul');
      block.items.forEach((value) => {
        const item = documentImpl.createElement('li');
        appendInline(item, value, documentImpl);
        list.append(item);
      });
      fragment.append(list);
      continue;
    }

    const tag = block.type === 'heading' ? (block.depth === 1 ? 'h3' : 'h4')
      : block.type === 'quote' ? 'blockquote' : 'p';
    const element = documentImpl.createElement(tag);
    appendInline(element, block.text, documentImpl);
    fragment.append(element);
  }
  host.replaceChildren(fragment);
}
