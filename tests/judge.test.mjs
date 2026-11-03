import test from 'node:test';
import assert from 'node:assert/strict';
import {
  judgeCase,
  normalizeOutput,
  runCases,
  summarizeSubmission,
} from '../public/judge.mjs';

test('normalizeOutput ignores line endings, trailing spaces, and final blank lines only', () => {
  assert.equal(normalizeOutput('a  \r\nb\r\n\r\n'), 'a\nb');
  assert.notEqual(normalizeOutput('a b\n'), normalizeOutput('ab\n'));
  assert.notEqual(normalizeOutput('YES\n'), normalizeOutput('yes\n'));
});

test('judgeCase exposes expected and actual output for wrong answers', () => {
  const result = judgeCase(
    { id: 'case-1', input: '1\n', expected: '2\n' },
    { status: 'success', stdout: '3\n', stderr: '' },
    12,
  );
  assert.deepEqual(result, {
    id: 'case-1',
    input: '1\n',
    expected: '2\n',
    actual: '3\n',
    status: 'wrong_answer',
    durationMs: 12,
    error: '',
  });
});

test('summarizeSubmission calculates pass rate and failure priority', () => {
  const summary = summarizeSubmission([
    { status: 'accepted' },
    { status: 'wrong_answer' },
    { status: 'timeout' },
    { status: 'runtime_error' },
  ]);
  assert.deepEqual(summary, {
    passed: 1,
    total: 4,
    passRate: 25,
    status: 'runtime_error',
  });
});

test('summarizeSubmission never treats an empty run as accepted', () => {
  assert.deepEqual(summarizeSubmission([]), { passed: 0, total: 0, passRate: 0, status: 'cancelled' });
});

test('runCases continues after timeout and reports every failed case', async () => {
  const cases = [
    { id: 'a', input: 'a', expected: 'A\n' },
    { id: 'b', input: 'b', expected: 'B\n' },
    { id: 'c', input: 'c', expected: 'C\n' },
  ];
  const seen = [];
  const result = await runCases(cases, async (testCase) => {
    seen.push(testCase.id);
    if (testCase.id === 'a') return { status: 'success', stdout: 'A\n', stderr: '' };
    if (testCase.id === 'b') return { status: 'timeout' };
    return { status: 'success', stdout: 'wrong\n', stderr: '' };
  }, { now: (() => { let value = 0; return () => (value += 5); })() });

  assert.deepEqual(seen, ['a', 'b', 'c']);
  assert.deepEqual(result.summary, {
    passed: 1,
    total: 3,
    passRate: 33,
    status: 'timeout',
  });
  assert.deepEqual(result.cases.map((item) => item.status), [
    'accepted', 'timeout', 'wrong_answer',
  ]);
  assert.equal(result.cases[2].actual, 'wrong\n');
});

test('runCases marks remaining cases cancelled after an abort signal', async () => {
  const controller = new AbortController();
  const result = await runCases([
    { id: 'a', input: '', expected: '' },
    { id: 'b', input: '', expected: '' },
  ], async () => {
    controller.abort();
    return { status: 'success', stdout: '', stderr: '' };
  }, { signal: controller.signal });

  assert.deepEqual(result.cases.map((item) => item.status), ['accepted', 'cancelled']);
  assert.equal(result.summary.status, 'cancelled');
});
