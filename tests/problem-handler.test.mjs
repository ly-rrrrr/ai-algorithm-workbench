import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { handleGenerateProblem, handleImportProblem } from '../src/problem-handler.mjs';

function request(body) {
  const req = new EventEmitter();
  req[Symbol.asyncIterator] = async function* iterator() { yield Buffer.from(JSON.stringify(body)); };
  return req;
}

function response() {
  return {
    statusCode: 0, body: '', headers: {},
    writeHead(statusCode, headers) { this.statusCode = statusCode; this.headers = headers; },
    end(chunk = '') { this.body += chunk; },
  };
}

test('problem handler grounds generation and returns a validated pack', async () => {
  const res = response();
  let messages;
  const pack = {
    id: 'generated', topicId: 'sliding-window', topicName: '滑动窗口', difficulty: '中等',
    knowledgeCard: { signals: ['连续'], template: '窗口', pitfalls: ['边界'] },
    problem: { title: '测试题', description: '描述', inputFormat: '输入', outputFormat: '输出', constraints: ['n <= 10'] },
    publicCases: [{ id: 's1', input: 'a', expected: '1' }, { id: 's2', input: 'b', expected: '1' }],
    judgeCases: [1, 2, 3, 4, 5, 6].map((id) => ({ id: `j${id}`, input: `${id}`, expected: '1' })),
    starterCode: 'pass', referenceSolution: 'print(1)', lessonCode: 'pass',
    lessonFrames: [1, 2, 3].map((id) => ({ id: `f${id}`, caption: '步骤', codeAnchor: 'pass', codeLines: [1], variables: {}, visual: { kind: 'array', items: ['a'], highlights: [], activeRange: [0, 0] } })),
  };
  await handleGenerateProblem(request({ topic: '滑动窗口', difficulty: '中等' }), res, {
    config: { apiKey: 'test', maxBodyBytes: 100000 },
    handbookStore: { async getRelevant() { return [{ title: '手册', content: '窗口规则' }]; } },
    completeModel: async (_config, received) => { messages = received; return JSON.stringify(pack); },
  });

  assert.equal(res.statusCode, 200);
  assert.equal(JSON.parse(res.body).pack.problem.title, '测试题');
  assert.match(JSON.stringify(messages), /窗口规则/);
});

test('problem import asks AI to classify uploaded content and returns an upload pack', async () => {
  const res = response();
  let messages;
  const pack = {
    id: 'uploaded', topicId: 'prefix-sum', topicName: '前缀和 / 差分', difficulty: '中等',
    knowledgeCard: { signals: ['区间和'], template: '前缀相减', pitfalls: ['下标'] },
    problem: { title: '上传的区间和', description: '求区间和', inputFormat: 'n q', outputFormat: '每行答案', constraints: ['n <= 10'] },
    publicCases: [{ id: 's1', input: '1 1\n1\n1 1', expected: '1' }, { id: 's2', input: '2 1\n1 2\n1 2', expected: '3' }],
    judgeCases: [1, 2, 3, 4, 5, 6].map((id) => ({ id: `j${id}`, input: '1 1\n1\n1 1', expected: '1' })),
    starterCode: 'def solve():\n    pass', referenceSolution: 'print(1)', lessonCode: 'pass',
    lessonFrames: [1, 2, 3].map((id) => ({ id: `f${id}`, caption: '步骤', codeAnchor: 'pass', codeLines: [1], variables: {}, visual: { kind: 'array', items: ['1'], highlights: [], activeRange: [0, 0] } })),
  };
  await handleImportProblem(request({ filename: '题目.md', content: '# 区间和\n给定数组回答查询' }), res, {
    config: { apiKey: 'test', maxBodyBytes: 100000 },
    completeModel: async (_config, received) => { messages = received; return JSON.stringify(pack); },
  });
  const result = JSON.parse(res.body).pack;
  assert.equal(res.statusCode, 200);
  assert.equal(result.source, 'upload');
  assert.equal(result.topicName, '前缀和 / 差分');
  assert.match(result.id, /^upload-/);
  assert.match(JSON.stringify(messages), /给定数组回答查询/);
});

test('problem import forwards a pasted image as multimodal model input', async () => {
  const res = response();
  let messages;
  const imageDataUrl = `data:image/jpeg;base64,${Buffer.from('tiny-image').toString('base64')}`;
  const pack = {
    id: 'image-problem', topicId: 'array-hash', topicName: '数组与哈希', difficulty: '简单',
    knowledgeCard: { signals: ['查重'], template: '集合', pitfalls: ['顺序'] },
    problem: { title: '截图题目', description: '判断重复', inputFormat: '数组', outputFormat: 'YES/NO', constraints: ['n <= 10'] },
    publicCases: [{ id: 's1', input: '1\n1', expected: 'NO' }, { id: 's2', input: '2\n1 1', expected: 'YES' }],
    judgeCases: [1, 2, 3, 4, 5, 6].map((id) => ({ id: `j${id}`, input: '1\n1', expected: 'NO' })),
    starterCode: 'pass', referenceSolution: 'print("NO")', lessonCode: 'pass',
    lessonFrames: [1, 2, 3].map((id) => ({ id: `f${id}`, caption: '步骤', codeAnchor: 'pass', codeLines: [1], variables: {}, visual: { kind: 'array', items: ['1'], highlights: [], activeRange: [0, 0] } })),
  };
  await handleImportProblem(request({ imageDataUrl }), res, {
    config: { apiKey: 'test', maxBodyBytes: 100000 },
    completeModel: async (_config, received) => { messages = received; return JSON.stringify(pack); },
  });
  assert.equal(res.statusCode, 200);
  assert.equal(messages[1].content[1].type, 'image_url');
  assert.equal(messages[1].content[1].image_url.url, imageDataUrl);
});

test('problem import fills knowledge cards and lesson frames when AI returns only core fields', async () => {
  const res = response();
  await handleImportProblem(request({ filename: 'range.md', content: '给定数组，多次询问区间和。' }), res, {
    config: { apiKey: 'test', maxBodyBytes: 100000 },
    completeModel: async () => JSON.stringify({
      topicName: '前缀和 / 差分',
      problem: { title: '区间求和', description: '回答区间和查询' },
      publicCases: [{ input: '3 1\n1 2 3\n1 3', expected: '6' }],
    }),
  });
  const pack = JSON.parse(res.body).pack;
  assert.equal(res.statusCode, 200);
  assert.equal(pack.problem.title, '区间求和');
  assert.equal(pack.knowledgeCard.signals.length >= 1, true);
  assert.equal(pack.lessonFrames.length, 3);
  assert.deepEqual(pack.lessonFrames.map((frame) => frame.codeLines), [[1], [1], [1]]);
});

