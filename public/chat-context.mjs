function lines(values = []) {
  return values.length ? values.map((value) => `- ${value}`).join('\n') : '- 无';
}

export function buildProblemContext(pack) {
  if (!pack?.problem) return '当前没有可用题目。';
  const samples = (pack.publicCases || []).map((testCase, index) => [
    `### 公开样例 ${index + 1}`,
    '输入：',
    '```text',
    String(testCase.input || '').trimEnd(),
    '```',
    '期望输出：',
    '```text',
    String(testCase.expected || '').trimEnd(),
    '```',
  ].join('\n')).join('\n\n');
  const card = pack.knowledgeCard || {};

  return [
    `题目：${pack.problem.title || '未命名'}`,
    `专题：${pack.topicName || '未选择'}`,
    `难度：${pack.difficulty || '未指定'}`,
    '',
    '题目描述：',
    pack.problem.description || '无',
    '',
    '输入格式：',
    pack.problem.inputFormat || '无',
    '',
    '输出格式：',
    pack.problem.outputFormat || '无',
    '',
    '数据范围：',
    lines(pack.problem.constraints),
    '',
    samples || '公开样例：无',
    '',
    '知识卡：',
    `识别信号：\n${lines(card.signals)}`,
    `核心模板：${card.template || '无'}`,
    `常见陷阱：\n${lines(card.pitfalls)}`,
  ].join('\n');
}

export function contextSummary(pack, code) {
  const sampleCount = Array.isArray(pack?.publicCases) ? pack.publicCases.length : 0;
  const card = pack?.knowledgeCard ? '知识卡' : '无知识卡';
  const codeState = String(code || '').trim() ? '当前代码' : '代码为空';
  return `已附带：完整题目 · ${sampleCount} 个公开样例 · ${card} · ${codeState}`;
}
