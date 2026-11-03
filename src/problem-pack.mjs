const text = (value, name, max = 30_000) => {
  const result = String(value ?? '').trim();
  if (!result) throw new Error(`题目包缺少${name}`);
  return result.slice(0, max);
};

const TOPIC_IDS = {
  '数组与哈希': 'array-hash', '滑动窗口': 'sliding-window', '前缀和 / 差分': 'prefix-sum',
  '贪心': 'greedy', '二分答案': 'binary-answer', 'BFS / DFS': 'bfs-dfs',
  Dijkstra: 'dijkstra', '动态规划': 'dynamic-programming',
};

function stringList(value, name, minimum = 1) {
  if (!Array.isArray(value) || value.length < minimum) throw new Error(`题目包缺少${name}`);
  return value.slice(0, 12).map((item) => text(item, name, 500));
}

function cases(value, name, minimum) {
  if (!Array.isArray(value) || value.length < minimum) throw new Error(`题目包的${name}不足`);
  return value.slice(0, 20).map((item, index) => {
    const input = String(item?.input ?? '').slice(0, 8000);
    if (!input.trim()) throw new Error(`${name}输入不能为空`);
    return {
      id: text(item?.id || `${name}-${index + 1}`, `${name}编号`, 100),
      input,
      expected: text(item?.expected, `${name}期望输出`, 8000),
    };
  });
}

export function validateProblemPack(value, { expectedTopic } = {}) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('AI 未返回有效题目包');
  const topicName = text(value.topicName, '专题', 100);
  if (expectedTopic && topicName !== expectedTopic) throw new Error('AI 返回的专题与当前专题不一致');
  const topicId = text(value.topicId, '专题编号', 100);
  if (TOPIC_IDS[topicName] !== topicId) throw new Error('AI 返回的专题编号无效');
  const frames = Array.isArray(value.lessonFrames) ? value.lessonFrames : [];
  if (frames.length < 3) throw new Error('题目包的教学分镜不足');
  const publicCases = cases(value.publicCases, '公开样例', 2);
  const judgeCases = cases(value.judgeCases, '评测用例', 6);
  const ids = [...publicCases, ...judgeCases].map((item) => item.id);
  if (new Set(ids).size !== ids.length) throw new Error('题目包的用例编号必须唯一');
  const lessonCode = text(value.lessonCode, '教学代码');
  const lessonLineCount = lessonCode.split('\n').length;
  return {
    id: text(value.id, '题目编号', 120),
    source: 'ai',
    topicId,
    topicName,
    difficulty: text(value.difficulty || '中等', '难度', 20),
    knowledgeCard: {
      signals: stringList(value.knowledgeCard?.signals, '识别信号'),
      template: text(value.knowledgeCard?.template, '核心模板', 2000),
      pitfalls: stringList(value.knowledgeCard?.pitfalls, '常见陷阱'),
    },
    problem: {
      title: text(value.problem?.title, '标题', 200),
      description: text(value.problem?.description, '题目描述'),
      inputFormat: text(value.problem?.inputFormat, '输入格式', 4000),
      outputFormat: text(value.problem?.outputFormat, '输出格式', 4000),
      constraints: stringList(value.problem?.constraints, '数据范围'),
    },
    publicCases,
    judgeCases,
    starterCode: text(value.starterCode, '初始代码'),
    referenceSolution: text(value.referenceSolution, '参考答案'),
    lessonCode,
    lessonFrames: frames.slice(0, 12).map((frame, index) => ({
      id: text(frame?.id || `frame-${index + 1}`, '分镜编号', 100),
      codeAnchor: String(frame?.codeAnchor ?? '').slice(0, 200),
      codeLines: (() => {
        if (!Array.isArray(frame?.codeLines) || !frame.codeLines.length) throw new Error('题目包分镜缺少代码行');
        const lines = frame.codeLines.map(Number);
        if (lines.some((line) => !Number.isInteger(line) || line < 1 || line > lessonLineCount)) throw new Error('题目包分镜代码行越界');
        return [...new Set(lines)];
      })(),
      caption: text(frame?.caption, '分镜说明', 2000),
      variables: frame?.variables && typeof frame.variables === 'object' ? frame.variables : {},
      visual: {
        kind: (() => {
          const kind = String(frame?.visual?.kind || 'items').slice(0, 50);
          if (!['items', 'array', 'sliding-window', 'queue', 'stack', 'graph', 'table'].includes(kind)) throw new Error('题目包分镜视觉类型无效');
          return kind;
        })(),
        items: Array.isArray(frame?.visual?.items) ? frame.visual.items.slice(0, 30).map(String) : [],
        highlights: Array.isArray(frame?.visual?.highlights) ? frame.visual.highlights.slice(0, 30).map(Number) : [],
        activeRange: Array.isArray(frame?.visual?.activeRange) ? frame.visual.activeRange.slice(0, 2).map(Number) : [],
      },
    })),
  };
}

export function parseProblemPack(content, options) {
  const cleaned = String(content || '').trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');
  let value;
  try {
    value = JSON.parse(cleaned);
  } catch {
    throw new Error('AI 返回的题目结构无法解析，请重新生成');
  }
  return validateProblemPack(value, options);
}

