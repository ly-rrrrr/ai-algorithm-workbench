import test from 'node:test';
import assert from 'node:assert/strict';
import { parseProblemPack, validateProblemPack } from '../src/problem-pack.mjs';

const validPack = {
  id: 'ai-window-1',
  topicId: 'sliding-window',
  topicName: '滑动窗口',
  difficulty: '中等',
  knowledgeCard: { signals: ['连续区间'], template: '左右指针', pitfalls: ['边界'] },
  problem: {
    title: '至多两种字符', description: '求最长连续子串。',
    inputFormat: '一行字符串', outputFormat: '一个整数', constraints: ['长度不超过 100000'],
  },
  publicCases: [
    { id: 'sample-1', input: 'eceba\n', expected: '3\n' },
    { id: 'sample-2', input: 'ccaabbb\n', expected: '5\n' },
  ],
  judgeCases: [1, 2, 3, 4, 5, 6].map((id) => ({ id: `judge-${id}`, input: `${id}\n`, expected: '1\n' })),
  starterCode: 'def solve():\n    pass',
  referenceSolution: "print(len(input().strip()))",
  lessonCode: 'left = 0',
  lessonFrames: [1, 2, 3].map((id) => ({
    id: `frame-${id}`, codeAnchor: 'left', codeLines: [1], caption: `步骤 ${id}`,
    variables: { left: 0 }, visual: { kind: 'array', items: ['a'], highlights: [0], activeRange: [0, 0] },
  })),
};

test('validateProblemPack accepts a complete pack and stamps its source', () => {
  const result = validateProblemPack(validPack, { expectedTopic: '滑动窗口' });
  assert.equal(result.source, 'ai');
  assert.equal(result.publicCases.length, 2);
  assert.equal(result.judgeCases.length, 6);
});

test('validateProblemPack rejects topic mismatches and incomplete judge cases', () => {
  assert.throws(() => validateProblemPack({ ...validPack, topicName: '贪心' }, { expectedTopic: '滑动窗口' }), /专题/);
  assert.throws(() => validateProblemPack({ ...validPack, judgeCases: [] }, { expectedTopic: '滑动窗口' }), /评测/);
});

test('validateProblemPack rejects duplicate case ids and invalid lesson lines', () => {
  const duplicate = structuredClone(validPack);
  duplicate.judgeCases[0].id = duplicate.publicCases[0].id;
  assert.throws(() => validateProblemPack(duplicate, { expectedTopic: '滑动窗口' }), /唯一/);
  const invalidLine = structuredClone(validPack);
  invalidLine.lessonFrames[0].codeLines = [99];
  assert.throws(() => validateProblemPack(invalidLine, { expectedTopic: '滑动窗口' }), /越界/);
});

test('parseProblemPack accepts JSON wrapped in a markdown fence', () => {
  const parsed = parseProblemPack(`\`\`\`json\n${JSON.stringify(validPack)}\n\`\`\``, { expectedTopic: '滑动窗口' });
  assert.equal(parsed.problem.title, '至多两种字符');
});

