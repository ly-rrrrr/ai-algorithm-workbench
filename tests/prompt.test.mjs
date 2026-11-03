import test from 'node:test';
import assert from 'node:assert/strict';
import { validateChatRequest, buildMessages } from '../src/prompt.mjs';

test('validateChatRequest rejects empty messages', () => {
  assert.throws(() => validateChatRequest({ message: '   ' }), /message/);
});

test('validateChatRequest routes typed code intents to their focused actions', () => {
  assert.equal(validateChatRequest({ action: 'chat', message: '给我完整代码' }).action, 'solution');
  assert.equal(validateChatRequest({ action: 'chat', message: '帮我补全当前代码' }).action, 'solution');
  assert.equal(validateChatRequest({ action: 'chat', message: '检查一下我的代码哪里错了' }).action, 'code_review');
  assert.equal(validateChatRequest({ action: 'chat', message: '为什么要移动左指针？' }).action, 'chat');
});

test('buildMessages includes action, handbook, problem, and code', () => {
  const messages = buildMessages({
    action: 'code_review',
    message: '检查代码',
    topic: '滑动窗口',
    problem: '最长子串',
    code: 'print(1)',
    history: [],
    handbookSections: [{ title: '滑动窗口', content: '维护左右边界' }],
  });
  const serialized = messages.map((message) => message.content).join('\n');
  for (const expected of ['code_review', '维护左右边界', '最长子串', 'print(1)']) {
    assert.equal(serialized.includes(expected), true);
  }
});

test('default chat prompt prioritizes the exact question and beginner-friendly brevity', () => {
  const [system] = buildMessages({
    action: 'chat', message: '为什么这里要移动左指针？', topic: '滑动窗口',
    problem: '完整题目与样例', code: 'print(1)', history: [], handbookSections: [],
  });
  for (const expected of ['先直接回答', '不要复述题目', '新手', '默认不超过 350 个中文字符', 'Markdown']) {
    assert.equal(system.content.includes(expected), true, expected);
  }
});

test('action prompts have distinct concise response contracts', () => {
  const hint = JSON.stringify(buildMessages({ action: 'hint', message: '提示', history: [] }));
  const review = JSON.stringify(buildMessages({ action: 'code_review', message: '检查', history: [] }));
  assert.equal(hint.includes('最多给一个关键提示'), true);
  assert.equal(hint.includes('150 个中文字符'), true);
  assert.equal(review.includes('最小修改'), true);
  assert.equal(review.includes('不要整份重写'), true);
});

test('solution treats current code as an editable baseline instead of a disposable reference', () => {
  const messages = buildMessages({
    action: 'solution', message: '给我完整代码', topic: '前缀和 / 差分',
    problem: '静态区间和查询',
    code: 'def solve():\n    n, q = map(int, input().split())\n    # 在这里完成',
    history: [], handbookSections: [],
  });
  const serialized = messages.map((message) => message.content).join('\n');
  for (const expected of [
    '可编辑基线', '保留已有的导入', '输入方式', '变量名', '只补全 TODO',
    '不得擅自换成另一套模板', '不得声称“AC”', '不要输出“复制代码”',
    'role="editable_draft"',
  ]) assert.equal(serialized.includes(expected), true, expected);
});

test('focused code actions do not inherit previous assistant code answers', () => {
  const messages = buildMessages({
    action: 'solution', message: '给我完整代码', code: '# 在这里完成',
    history: [
      { role: 'user', content: '旧问题' },
      { role: 'assistant', content: '```python\n# 错误旧答案\n```' },
    ],
    handbookSections: [],
  });
  assert.equal(JSON.stringify(messages).includes('错误旧答案'), false);
});
