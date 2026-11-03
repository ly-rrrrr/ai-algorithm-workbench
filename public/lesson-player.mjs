export function createLessonState(pack) {
  return {
    packId: pack?.id || '',
    frames: Array.isArray(pack?.lessonFrames) ? pack.lessonFrames : [],
    index: 0,
    playing: false,
  };
}

export function setLessonFrame(state, index) {
  const last = Math.max(0, state.frames.length - 1);
  return { ...state, index: Math.max(0, Math.min(last, Number(index) || 0)) };
}

export function moveLesson(state, delta) {
  return setLessonFrame(state, state.index + Number(delta || 0));
}

export function findAnchorLine(code, anchor) {
  if (!anchor) return null;
  const index = String(code).split('\n').findIndex((line) => line.includes(anchor));
  return index < 0 ? null : index + 1;
}

