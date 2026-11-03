import { parseProblemPack } from './problem-pack.mjs';

const TOPICS = new Set(['数组与哈希', '滑动窗口', '前缀和 / 差分', '贪心', '二分答案', 'BFS / DFS', 'Dijkstra', '动态规划']);
const TOPIC_IDS = {
  '数组与哈希': 'array-hash', '滑动窗口': 'sliding-window', '前缀和 / 差分': 'prefix-sum',
  '贪心': 'greedy', '二分答案': 'binary-answer', 'BFS / DFS': 'bfs-dfs',
  Dijkstra: 'dijkstra', '动态规划': 'dynamic-programming',
};

function writeJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
  });
  res.end(body);
}

async function readJson(req, maxBytes) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) throw Object.assign(new Error('请求内容过大'), { statusCode: 413 });
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw Object.assign(new Error('请求必须是有效 JSON'), { statusCode: 400 }); }
}

function generationMessages({ topic, difficulty, weakPoints, handbookSections }) {
  const schema = `返回且只返回一个 JSON 对象，字段必须包含：id, topicId, topicName, difficulty, knowledgeCard{signals[],template,pitfalls[]}, problem{title,description,inputFormat,outputFormat,constraints[]}, publicCases(至少2个，元素含唯一id、非空input、expected), judgeCases(至少6个且id全局唯一), starterCode, referenceSolution, lessonCode, lessonFrames(至少3帧；每帧含id,codeAnchor,codeLines,caption,variables,visual{kind,items,highlights,activeRange})。codeLines 是 lessonCode 的 1-based 有效行号；visual.kind 只能为 items,array,sliding-window,queue,stack,graph,table。所有代码必须是可直接运行的 Python 3 ACM 输入输出格式。topicName 必须严格等于“${topic}”，topicId 必须严格等于“${TOPIC_IDS[topic]}”。公开样例和评测用例必须与 referenceSolution 一致。不要 Markdown 代码围栏。`;
  return [
    { role: 'system', content: `你是校招算法命题与教学专家。${schema}` },
    { role: 'user', content: `专题：${topic}\n难度：${difficulty}\n薄弱点：${weakPoints.join('、') || '无'}\n手册依据：\n${handbookSections.map((item) => `${item.title}\n${item.content}`).join('\n\n')}` },
  ];
}

function importMessages(filename, content, imageDataUrl) {
  const topics = [...TOPICS].map((topic) => `${topic}(${TOPIC_IDS[topic]})`).join('、');
  const schema = '返回一个简洁 JSON：topicName、difficulty、problem{title,description,inputFormat,outputFormat,constraints[]}、publicCases[{input,expected}]、knowledgeCard{signals[],template,pitfalls[]}、starterCode、referenceSolution。识别不到的可省略，不要编造题意，不要 Markdown 围栏。';
  const userText = `文件名：${filename}\n\n${content ? `粘贴文本：\n${content}` : '题目文本未提供，请读取截图中的题目。'}`;
  return [
    { role: 'system', content: `你是算法题整理助手。忠实提取题面并选择最接近的专题：${topics}。${schema}` },
    {
      role: 'user',
      content: imageDataUrl ? [
        { type: 'text', text: userText },
        { type: 'image_url', image_url: { url: imageDataUrl } },
      ] : userText,
    },
  ];
}

function parseLooseJson(content) {
  const cleaned = String(content || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try { return JSON.parse(cleaned); }
  catch { throw new Error('AI 没有识别出可用题目，请补充更完整的题面或截图'); }
}

function inferTopic(value, source) {
  if (TOPICS.has(value)) return value;
  const text = `${value || ''}\n${source || ''}`.toLowerCase();
  if (/dijkstra|非负权|单源最短路/.test(text)) return 'Dijkstra';
  if (/bfs|dfs|广度优先|深度优先|迷宫|网格|连通/.test(text)) return 'BFS / DFS';
  if (/动态规划|\bdp\b|背包|状态转移/.test(text)) return '动态规划';
  if (/二分|最小可行|最大可行/.test(text)) return '二分答案';
  if (/前缀和|差分|区间和/.test(text)) return '前缀和 / 差分';
  if (/滑动窗口|连续子串|连续子数组/.test(text)) return '滑动窗口';
  if (/贪心|区间调度|最早结束/.test(text)) return '贪心';
  return '数组与哈希';
}

function valueText(value, fallback, max = 30_000) {
  const result = String(value ?? '').trim();
  return (result || fallback).slice(0, max);
}

function valueList(value, fallback) {
  const result = Array.isArray(value) ? value.map(String).map((item) => item.trim()).filter(Boolean).slice(0, 12) : [];
  return result.length ? result : fallback;
}

function looseCases(value, prefix) {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 20).map((item, index) => ({
    id: `${prefix}-${index + 1}`,
    input: String(item?.input ?? ''),
    expected: String(item?.expected ?? ''),
  })).filter((item) => item.input.trim() || item.expected.trim());
}

function normalizeImportedPack(content, { filename, source }) {
  const value = parseLooseJson(content);
  const topicName = inferTopic(value.topicName, `${source}\n${value.problem?.description || ''}`);
  const titleFallback = filename.replace(/\.[^.]+$/, '') || '导入题目';
  const starterCode = valueText(value.starterCode, "import sys\n\ndef solve():\n    # 在这里完成\n    pass\n\nif __name__ == '__main__':\n    solve()", 20_000);
  const lessonCode = valueText(value.lessonCode || value.referenceSolution, starterCode, 20_000);
  const card = value.knowledgeCard || {};
  const signals = valueList(card.signals, [`识别为${topicName}`, '先确认输入输出与数据范围']);
  const template = valueText(card.template, `使用${topicName}的基础模板完成核心处理`, 2_000);
  const pitfalls = valueList(card.pitfalls, ['注意边界与下标', '用公开样例核对输入输出']);
  const visualKind = topicName === '动态规划' ? 'table' : topicName === 'Dijkstra' ? 'graph' : topicName === 'BFS / DFS' ? 'queue' : 'array';
  return {
    id: `upload-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    source: 'upload',
    topicId: TOPIC_IDS[topicName],
    topicName,
    difficulty: valueText(value.difficulty, '中等', 20),
    knowledgeCard: { signals, template, pitfalls },
    problem: {
      title: valueText(value.problem?.title || value.title, titleFallback, 200),
      description: valueText(value.problem?.description, source || '题面来自上传截图。'),
      inputFormat: valueText(value.problem?.inputFormat, '见题目描述', 4_000),
      outputFormat: valueText(value.problem?.outputFormat, '见题目描述', 4_000),
      constraints: valueList(value.problem?.constraints, ['以原题为准']),
    },
    publicCases: looseCases(value.publicCases, 'sample'),
    judgeCases: looseCases(value.judgeCases, 'judge'),
    starterCode,
    referenceSolution: valueText(value.referenceSolution, starterCode, 20_000),
    lessonCode,
    lessonFrames: [
      { id: 'frame-1', caption: `识别信号：${signals.join('、')}`, codeAnchor: '', codeLines: [1], variables: { topic: topicName }, visual: { kind: visualKind, items: signals, highlights: [0], activeRange: [0, 0] } },
      { id: 'frame-2', caption: `核心模板：${template}`, codeAnchor: '', codeLines: [1], variables: { step: 'template' }, visual: { kind: visualKind, items: [template], highlights: [0], activeRange: [0, 0] } },
      { id: 'frame-3', caption: `检查：${pitfalls.join('、')}`, codeAnchor: '', codeLines: [1], variables: { step: 'check' }, visual: { kind: visualKind, items: pitfalls, highlights: [0], activeRange: [0, Math.max(0, pitfalls.length - 1)] } },
    ],
  };
}

export async function handleGenerateProblem(req, res, { config, handbookStore, completeModel }) {
  if (!config.apiKey) {
    writeJson(res, 503, { error: '尚未配置 DEEPSEEK_API_KEY，请在本机环境中配置后重试。' });
    return;
  }
  try {
    const input = await readJson(req, config.maxBodyBytes);
    const topic = String(input.topic || '').trim();
    if (!TOPICS.has(topic)) throw Object.assign(new Error('不支持的算法专题'), { statusCode: 400 });
    const difficulty = String(input.difficulty || '中等').slice(0, 20);
    const weakPoints = Array.isArray(input.weakPoints) ? input.weakPoints.slice(0, 10).map(String) : [];
    let handbookSections = [];
    try { handbookSections = await handbookStore.getRelevant({ topic, query: `${topic} 出题`, limit: 4 }); } catch {}
    const messages = generationMessages({ topic, difficulty, weakPoints, handbookSections });
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), config.requestTimeoutMs || 60_000);
    try {
      const content = await completeModel(config, messages, { signal: controller.signal });
      writeJson(res, 200, { pack: parseProblemPack(content, { expectedTopic: topic }) });
    } finally {
      clearTimeout(timeout);
    }
  } catch (error) {
    writeJson(res, error.statusCode || 502, { error: error.message || 'AI 出题失败' });
  }
}

export async function handleImportProblem(req, res, { config, completeModel }) {
  if (!config.apiKey) {
    writeJson(res, 503, { error: '尚未配置 AI API Key，请先在模型配置中填写。' });
    return;
  }
  try {
    const input = await readJson(req, config.maxBodyBytes);
    const filename = String(input.filename || '上传题目').slice(0, 200);
    const source = String(input.content || '').trim();
    const imageDataUrl = String(input.imageDataUrl || '');
    if (!source && !imageDataUrl) throw Object.assign(new Error('请提供题目文本或图片'), { statusCode: 400 });
    if (source.length > 60_000) throw Object.assign(new Error('题目文件过大，请控制在 60000 字符以内'), { statusCode: 413 });
    if (imageDataUrl && (!/^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(imageDataUrl) || imageDataUrl.length > 200_000)) {
      throw Object.assign(new Error('题目图片格式无效或过大'), { statusCode: 400 });
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), config.requestTimeoutMs || 60_000);
    try {
      const content = await completeModel(config, importMessages(filename, source, imageDataUrl), { signal: controller.signal });
      const pack = normalizeImportedPack(content, { filename, source });
      writeJson(res, 200, { pack });
    } finally {
      clearTimeout(timeout);
    }
  } catch (error) {
    writeJson(res, error.statusCode || 502, { error: error.message || '题目智能整理失败' });
  }
}

