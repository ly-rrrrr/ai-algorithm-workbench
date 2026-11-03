import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemorySubmissionBackend, createSubmissionStore } from '../public/submission-store.mjs';

test('submission store keeps newest records first and limits history', async () => {
  const store = createSubmissionStore({
    backend: createMemorySubmissionBackend(),
    limit: 2,
    now: () => '2026-10-20T10:00:00.000Z',
  });

  await store.add({ id: 'one', problemId: 'p1', code: 'print(1)', summary: { status: 'accepted' }, cases: [] });
  await store.add({ id: 'two', problemId: 'p1', code: 'print(2)', summary: { status: 'wrong_answer' }, cases: [] });
  await store.add({ id: 'three', problemId: 'p2', code: 'print(3)', summary: { status: 'accepted' }, cases: [] });

  assert.deepEqual((await store.list()).map((item) => item.id), ['three', 'two']);
});

test('submission store truncates long diagnostics but preserves failed case details', async () => {
  const store = createSubmissionStore({ backend: createMemorySubmissionBackend(), diagnosticLimit: 8 });
  await store.add({
    id: 'failure',
    problemId: 'p1',
    code: 'x',
    summary: { status: 'wrong_answer' },
    cases: [{ id: 'case-1', status: 'wrong_answer', input: '123456789', expected: 'abcdefghi', actual: 'uvwxyz123', error: 'long error!' }],
  });

  const [record] = await store.list();
  assert.equal(record.cases[0].input, '12345678');
  assert.equal(record.cases[0].expected, 'abcdefgh');
  assert.equal(record.cases[0].actual, 'uvwxyz12');
  assert.equal(record.cases[0].error, 'long err');
  assert.deepEqual(record.cases[0].truncatedFields, ['input', 'expected', 'actual', 'error']);
});

test('submission store defaults to the newest 200 records', async () => {
  const store = createSubmissionStore({ backend: createMemorySubmissionBackend() });
  for (let index = 0; index < 201; index += 1) {
    await store.add({
      id: `r-${index}`,
      createdAt: new Date(index * 1000).toISOString(),
      summary: { status: 'accepted' },
      cases: [],
    });
  }

  const records = await store.list();
  assert.equal(records.length, 200);
  assert.equal(records[0].id, 'r-200');
  assert.equal(records.at(-1).id, 'r-1');
});

test('delete and deleteMany remove only requested records', async () => {
  const backend = createMemorySubmissionBackend([
    { id: 'a', createdAt: '2026-01-03', summary: { status: 'accepted' } },
    { id: 'b', createdAt: '2026-01-02', summary: { status: 'wrong_answer' } },
    { id: 'c', createdAt: '2026-01-01', summary: { status: 'timeout' } },
  ]);
  const store = createSubmissionStore({ backend });

  assert.equal(await store.delete('b'), 1);
  assert.equal(await store.deleteMany(new Set(['a', 'missing'])), 1);
  assert.deepEqual((await store.list()).map((item) => item.id), ['c']);
});

test('clearFailed preserves accepted records and returns deleted count', async () => {
  const backend = createMemorySubmissionBackend([
    { id: 'ok', createdAt: '2026-01-03', summary: { status: 'accepted' } },
    { id: 'wa', createdAt: '2026-01-02', summary: { status: 'wrong_answer' } },
    { id: 'tle', createdAt: '2026-01-01', summary: { status: 'timeout' } },
  ]);
  const store = createSubmissionStore({ backend });

  assert.equal(await store.clearFailed(), 2);
  assert.deepEqual((await store.list()).map((item) => item.id), ['ok']);
});

