import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SUBMISSION_PAGE_SIZE,
  classifySwipe,
  pageInfo,
  pageRecords,
  pruneSelection,
  togglePageSelection,
  toggleSelected,
} from '../public/submission-history-state.mjs';

function makeRecords(count) {
  return Array.from({ length: count }, (_, index) => ({ id: `r-${index + 1}` }));
}

test('pageInfo clamps empty and out-of-range pages at 21 records per page', () => {
  assert.equal(SUBMISSION_PAGE_SIZE, 21);
  assert.deepEqual(pageInfo([], 7), { page: 1, pageCount: 1, total: 0, start: 0, end: 21 });
  assert.deepEqual(pageInfo(makeRecords(21), 1), { page: 1, pageCount: 1, total: 21, start: 0, end: 21 });
  assert.deepEqual(pageInfo(makeRecords(22), 1), { page: 1, pageCount: 2, total: 22, start: 0, end: 21 });
  assert.deepEqual(pageInfo(makeRecords(22), 9), { page: 2, pageCount: 2, total: 22, start: 21, end: 42 });
  assert.deepEqual(pageInfo(makeRecords(200), 1), { page: 1, pageCount: 10, total: 200, start: 0, end: 21 });
});

test('pageRecords returns only the requested page and falls back after deletion', () => {
  const records = makeRecords(22);
  assert.deepEqual(pageRecords(records, 2).records.map(({ id }) => id), ['r-22']);
  const afterDelete = pageRecords(records.slice(0, 21), 2);
  assert.equal(afterDelete.page, 1);
  assert.equal(afterDelete.records.length, 21);
});

test('selection helpers preserve cross-page choices without mutating input sets', () => {
  const original = new Set(['r-1']);
  const toggled = toggleSelected(original, 'r-22');
  assert.deepEqual([...original], ['r-1']);
  assert.deepEqual([...toggled], ['r-1', 'r-22']);

  const page = [{ id: 'r-2' }, { id: 'r-3' }];
  const pageSelected = togglePageSelection(toggled, page);
  assert.deepEqual([...toggled], ['r-1', 'r-22']);
  assert.deepEqual([...pageSelected], ['r-1', 'r-22', 'r-2', 'r-3']);
  assert.deepEqual([...togglePageSelection(pageSelected, page)], ['r-1', 'r-22']);

  const pruned = pruneSelection(pageSelected, [{ id: 'r-1' }, { id: 'r-3' }]);
  assert.deepEqual([...pageSelected], ['r-1', 'r-22', 'r-2', 'r-3']);
  assert.deepEqual([...pruned], ['r-1', 'r-3']);
});

test('classifySwipe recognizes deliberate horizontal gestures only', () => {
  assert.equal(classifySwipe({ dx: -70, dy: 8 }), 'open');
  assert.equal(classifySwipe({ dx: 70, dy: 8 }), 'close');
  assert.equal(classifySwipe({ dx: -70, dy: 75 }), null);
  assert.equal(classifySwipe({ dx: -20, dy: 2 }), null);
});
