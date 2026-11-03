import test from 'node:test';
import assert from 'node:assert/strict';
import { TOPIC_PACKS, TOPIC_ORDER, getPackByTopic } from '../public/topic-catalog.mjs';
import {
  createTrainingState,
  listProblems,
  replacePack,
  selectProblem,
  selectTopic,
  updateDraft,
} from '../public/training-state.mjs';

test('catalog exposes a complete default training pack for every visible topic', () => {
  assert.deepEqual(TOPIC_ORDER, [
    '数组与哈希', '滑动窗口', '前缀和 / 差分', '贪心',
    '二分答案', 'BFS / DFS', 'Dijkstra', '动态规划',
  ]);
  assert.equal(Object.keys(TOPIC_PACKS).length, 8);
  for (const topic of TOPIC_ORDER) {
    const pack = getPackByTopic(topic);
    assert.equal(pack.topicName, topic);
    assert.ok(pack.publicCases.length >= 2);
    assert.ok(pack.judgeCases.length >= 6);
    assert.ok(pack.id);
    assert.ok(pack.problem.title);
    assert.ok(pack.problem.description);
    assert.ok(pack.problem.inputFormat);
    assert.ok(pack.problem.outputFormat);
    assert.ok(pack.knowledgeCard.signals.length >= 2);
    assert.ok(pack.publicCases.length >= 2);
    assert.ok(pack.judgeCases.length >= 4);
    assert.ok(pack.starterCode.includes('def solve'));
    assert.ok(pack.lessonCode);
    assert.ok(pack.lessonFrames.length >= 3);
  }
});

test('selectTopic atomically replaces every topic-owned field', () => {
  const initial = createTrainingState('滑动窗口');
  const next = selectTopic(initial, '动态规划');
  const expected = getPackByTopic('动态规划');

  assert.equal(next.activeTopic, '动态规划');
  assert.equal(next.currentPack.id, expected.id);
  assert.deepEqual(next.currentPack.knowledgeCard, expected.knowledgeCard);
  assert.deepEqual(next.currentPack.problem, expected.problem);
  assert.deepEqual(next.currentPack.publicCases, expected.publicCases);
  assert.deepEqual(next.currentPack.lessonFrames, expected.lessonFrames);
  assert.equal(next.code, expected.starterCode);
});

test('completed problem ids survive training state restoration', () => {
  const state = createTrainingState('滑动窗口', {
    completedProblemIds: ['window-longest-unique', 'window-longest-unique', 'custom-1'],
  });
  assert.deepEqual(state.completedProblemIds, ['window-longest-unique', 'custom-1']);
});

test('topic switching restores each problem draft independently', () => {
  let state = createTrainingState('滑动窗口');
  state = updateDraft(state, 'print("window")');
  state = selectTopic(state, '动态规划');
  state = updateDraft(state, 'print("dp")');
  state = selectTopic(state, '滑动窗口');

  assert.equal(state.code, 'print("window")');
  state = selectTopic(state, '动态规划');
  assert.equal(state.code, 'print("dp")');
});

test('selectTopic leaves state unchanged for an unknown topic', () => {
  const initial = createTrainingState('滑动窗口');
  assert.equal(selectTopic(initial, '不存在'), initial);
});

test('AI replacement remains available after switching topics and restoring state', () => {
  let state = createTrainingState('滑动窗口');
  const generated = { ...state.currentPack, id: 'ai-window', source: 'ai', starterCode: '# ai starter' };
  state = replacePack(state, generated);
  state = selectTopic(state, '贪心');
  state = selectTopic(state, '滑动窗口');
  assert.equal(state.currentPack.id, 'ai-window');
  assert.equal(createTrainingState('滑动窗口', state).currentPack.id, 'ai-window');
});

test('an intentionally empty draft is restored instead of replaced by starter code', () => {
  let state = createTrainingState('滑动窗口');
  state = updateDraft(state, '');
  state = selectTopic(state, '贪心');
  state = selectTopic(state, '滑动窗口');
  assert.equal(state.code, '');
});

test('one topic can keep multiple problems and select them independently', () => {
  let state = createTrainingState('滑动窗口');
  const generated = { ...state.currentPack, id: 'window-variant', source: 'ai', problem: { ...state.currentPack.problem, title: '窗口变式题' } };
  state = replacePack(state, generated);
  const problems = listProblems(state, '滑动窗口');
  assert.deepEqual(problems.map((pack) => pack.problem.title), ['无重复字符的最长子串', '窗口变式题']);
  state = selectProblem(state, 'sliding-window-longest-unique');
  assert.equal(state.currentPack.problem.title, '无重复字符的最长子串');
  state = selectProblem(state, 'window-variant');
  assert.equal(state.currentPack.problem.title, '窗口变式题');
});
