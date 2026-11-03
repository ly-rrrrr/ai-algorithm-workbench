import test from 'node:test';
import assert from 'node:assert/strict';
import { buildProblemContext, contextSummary } from '../public/chat-context.mjs';

const pack = {
  topicName: '滑动窗口',
  difficulty: '中等',
  problem: {
    title: '最长子串',
    description: '求不含重复字符的最长子串长度。',
    inputFormat: '一行字符串 s。',
    outputFormat: '输出一个整数。',
    constraints: ['1 ≤ |s| ≤ 200000'],
  },
  publicCases: [
    { input: 'abcabcbb\n', expected: '3\n' },
    { input: 'bbbbb\n', expected: '1\n' },
  ],
  knowledgeCard: {
    signals: ['连续区间', '无重复'],
    template: '右端加入，左端收缩',
    pitfalls: ['更新左边界时不能后退'],
  },
};

test('buildProblemContext includes the complete visible problem, samples, and knowledge card', () => {
  const context = buildProblemContext(pack);
  for (const value of [
    '最长子串', '求不含重复字符的最长子串长度。', '一行字符串 s。',
    '输出一个整数。', '1 ≤ |s| ≤ 200000', 'abcabcbb', '3', 'bbbbb',
    '连续区间', '右端加入，左端收缩', '更新左边界时不能后退',
  ]) assert.equal(context.includes(value), true, value);
  assert.equal(context.includes('judgeCases'), false);
});

test('contextSummary reports visible samples and current code state', () => {
  assert.equal(contextSummary(pack, 'print(1)'), '已附带：完整题目 · 2 个公开样例 · 知识卡 · 当前代码');
  assert.equal(contextSummary({ ...pack, publicCases: [] }, '  '), '已附带：完整题目 · 0 个公开样例 · 知识卡 · 代码为空');
});
