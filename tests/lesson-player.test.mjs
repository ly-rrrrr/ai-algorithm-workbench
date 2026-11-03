import test from 'node:test';
import assert from 'node:assert/strict';
import { createLessonState, findAnchorLine, moveLesson, setLessonFrame } from '../public/lesson-player.mjs';

const pack = {
  id: 'demo',
  lessonCode: 'def solve():\n    left = 0\n    return left',
  lessonFrames: [
    { id: 'one', codeAnchor: 'def solve():' },
    { id: 'two', codeAnchor: 'left = 0' },
    { id: 'three', codeAnchor: 'missing' },
  ],
};

test('lesson state starts at the first frame and stays within bounds', () => {
  let state = createLessonState(pack);
  assert.equal(state.index, 0);
  state = moveLesson(state, 1);
  assert.equal(state.index, 1);
  state = moveLesson(state, 99);
  assert.equal(state.index, 2);
  state = moveLesson(state, -99);
  assert.equal(state.index, 0);
  assert.equal(setLessonFrame(state, 2).index, 2);
});

test('findAnchorLine returns a one-based line only when the anchor exists', () => {
  assert.equal(findAnchorLine(pack.lessonCode, 'left = 0'), 2);
  assert.equal(findAnchorLine(pack.lessonCode, 'missing'), null);
  assert.equal(findAnchorLine(pack.lessonCode, ''), null);
});

