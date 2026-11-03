const ACTIONS = new Set([
  'chat',
  'generate_problem',
  'hint',
  'solution',
  'code_review',
  'review',
]);

function badRequest(message) {
  const error = new Error(message);
  error.statusCode = 400;
  return error;
}

function text(value, maxLength) {
  return typeof value === 'string' ? value.slice(0, maxLength) : '';
}

function inferAction(action, message) {
  if (action !== 'chat') return action;
  if (/(?:给我|帮我|请|能否|可以)?(?:写|给|生成|补全|完成|提供).{0,8}(?:完整|全部|当前)?代码|(?:完整|全部)代码/i.test(message)) return 'solution';
  if (/(?:检查|审查|看看|分析).{0,10}代码|代码.{0,10}(?:哪里错|问题|错误|bug)/i.test(message)) return 'code_review';
  return action;
}

export function validateChatRequest(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw badRequest('request body must be an object');
  }

  const message = text(input.message, 8_001).trim();
  if (!message || message.length > 8_000) {
    throw badRequest('message must contain 1 to 8000 characters');
  }

  const requestedAction = input.action || 'chat';
  if (!ACTIONS.has(requestedAction)) throw badRequest('action is not supported');
  const action = inferAction(requestedAction, message);

  const rawHistory = Array.isArray(input.history) ? input.history.slice(-12) : [];
  const history = rawHistory
    .filter((item) => item && ['user', 'assistant'].includes(item.role))
    .map((item) => ({ role: item.role, content: text(item.content, 8_000) }))
    .filter((item) => item.content.trim());

  return {
    message,
    action,
    topic: text(input.topic, 200),
    difficulty: text(input.difficulty, 40),
    problem: text(input.problem, 12_000),
    code: text(input.code, 30_001),
    weakPoints: Array.isArray(input.weakPoints)
      ? input.weakPoints.slice(0, 12).map((item) => text(item, 100))
      : [],
    history,
  };
}

function actionInstruction(action) {
  const instructions = {
    chat: '先给明确结论，再补最必要的原因或下一步。只回答用户这一次真正问的内容；信息不足时最多提出一个必要问题。',
    generate_problem: [
      '生成一道不与上下文样例重复的算法题。',
      '必须使用以下标题：题目描述、输入格式、输出格式、数据范围、样例、知识点。',
      '样例必须自洽；暂不直接给出完整答案，除非用户明确要求。',
    ].join('\n'),
    hint: '最多给一个关键提示，可附一个引导问题；不泄露完整思路或代码，总计不超过 150 个中文字符。',
    solution: [
      '基于 current_code 这份可编辑基线给出完整代码，不要另写模板。',
      '若草稿有 TODO/“在这里完成”占位行，只补全 TODO：该行之外是锁定区域，必须逐字保留已有的导入、函数结构、输入方式、变量名、注释和主入口，不得擅自换成另一套模板。',
      '先简述思路和复杂度，再输出且只输出一个完整的 ```python 代码块；不要输出“复制代码”。',
    ].join('\n'),
    code_review: [
      '进行静态代码检查，不得声称已经真实运行代码。',
      '优先指出最关键的一处：具体位置、原因、最小修改和验证方法。',
      '不要整份重写代码；除非用户明确要求，否则只展示需要替换的片段。',
    ].join('\n'),
    review: '简短复盘本题的识别信号、一个关键判断、一个易错边界和下一步练习。',
  };
  return instructions[action];
}

export function buildMessages(input) {
  const handbookText = (input.handbookSections || [])
    .map((section) => `### ${section.title}\n${section.content}`)
    .join('\n\n');

  const system = [
    '你是面向算法新手的校招训练教练。先直接回答具体问题，不要复述题目；普通问答默认不超过 350 个中文字符。',
    '只使用提供的上下文；current_code 是用户当前草稿。使用简洁 Markdown，代码采用 Python 3 ACM 模式。',
    '没有实际评测结果时，不得声称“AC”“已通过”或“已经运行”。',
    `当前操作：${input.action}`,
    actionInstruction(input.action),
    handbookText ? `相关训练手册：\n${handbookText}` : '相关训练手册：本次未能载入。',
  ].join('\n\n');

  const user = [
    `<user_question>\n${input.message}\n</user_question>`,
    `<current_problem>\n${input.problem || '无'}\n</current_problem>`,
    `<current_code role="editable_draft" language="python">\n${input.code || '# 无代码'}\n</current_code>`,
    `<learner_profile>\n专题：${input.topic || '未选择'}\n难度：${input.difficulty || '未指定'}\n薄弱点：${(input.weakPoints || []).join('、') || '无记录'}\n</learner_profile>`,
  ].join('\n\n');

  return [
    { role: 'system', content: system },
    ...(['solution', 'code_review'].includes(input.action) ? [] : (input.history || []).slice(-6)),
    { role: 'user', content: user },
  ];
}
