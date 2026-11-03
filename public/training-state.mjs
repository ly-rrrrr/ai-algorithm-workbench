import { TOPIC_ORDER, getPackByTopic } from './topic-catalog.mjs';

function normalizeCustomPacks(value) {
  if (!value || typeof value !== 'object') return {};
  return Object.fromEntries(Object.values(value)
    .filter((pack) => pack?.id && pack?.topicName)
    .map((pack) => [pack.id, structuredClone(pack)]));
}

function findProblem(state, problemId) {
  if (state.customPacks?.[problemId]) return structuredClone(state.customPacks[problemId]);
  return TOPIC_ORDER.map(getPackByTopic).find((pack) => pack?.id === problemId) || null;
}

export function listProblems(state, topicName) {
  const builtin = getPackByTopic(topicName);
  const custom = Object.values(state.customPacks || {}).filter((pack) => pack.topicName === topicName);
  const all = [...(builtin ? [builtin] : []), ...custom];
  return all.filter((pack, index) => all.findIndex((item) => item.id === pack.id) === index)
    .map((pack) => structuredClone(pack));
}

export function createTrainingState(topicName = '滑动窗口', saved = {}) {
  const customPacks = normalizeCustomPacks(saved.customPacks);
  const baseState = { customPacks };
  const rememberedId = saved.activeProblemId || saved.activeProblemByTopic?.[topicName];
  const remembered = rememberedId ? findProblem(baseState, rememberedId) : null;
  const topicCustom = Object.values(customPacks).filter((pack) => pack.topicName === topicName).at(-1);
  const currentPack = structuredClone(remembered || topicCustom || getPackByTopic(topicName) || getPackByTopic('滑动窗口'));
  const drafts = saved.drafts && typeof saved.drafts === 'object' ? { ...saved.drafts } : {};
  return {
    activeTopic: currentPack.topicName,
    activeProblemId: currentPack.id,
    activeProblemByTopic: { ...(saved.activeProblemByTopic || {}), [currentPack.topicName]: currentPack.id },
    currentPack,
    drafts,
    customPacks,
    completedProblemIds: [...new Set(Array.isArray(saved.completedProblemIds) ? saved.completedProblemIds.filter(Boolean) : [])],
    code: Object.hasOwn(drafts, currentPack.id) ? drafts[currentPack.id] : currentPack.starterCode,
  };
}

export function updateDraft(state, code) {
  const value = String(code);
  return {
    ...state,
    code: value,
    drafts: { ...state.drafts, [state.currentPack.id]: value },
  };
}

export function selectProblem(state, problemId) {
  const currentPack = findProblem(state, problemId);
  if (!currentPack) return state;
  const drafts = { ...state.drafts, [state.currentPack.id]: state.code };
  return {
    ...state,
    activeTopic: currentPack.topicName,
    activeProblemId: currentPack.id,
    activeProblemByTopic: { ...state.activeProblemByTopic, [currentPack.topicName]: currentPack.id },
    currentPack,
    drafts,
    code: Object.hasOwn(drafts, currentPack.id) ? drafts[currentPack.id] : currentPack.starterCode,
  };
}

export function selectTopic(state, topicName) {
  const rememberedId = state.activeProblemByTopic?.[topicName];
  const first = listProblems(state, topicName)[0];
  const target = rememberedId ? findProblem(state, rememberedId) : first;
  return target ? selectProblem(state, target.id) : state;
}

export function replacePack(state, currentPack) {
  if (!currentPack?.id || !TOPIC_ORDER.includes(currentPack.topicName)) return state;
  const drafts = { ...state.drafts, [state.currentPack.id]: state.code };
  const next = {
    ...state,
    customPacks: { ...state.customPacks, [currentPack.id]: structuredClone(currentPack) },
    drafts,
  };
  return selectProblem(next, currentPack.id);
}

