import { activateConversation, appendMessage, buildChatPayload, clearConversation, createInitialState } from './state.mjs';
import { createCodeEditor } from './code-editor.mjs';
import { createPythonRunner } from './python-runner.mjs';
import { createModelConfig } from './model-config.mjs';
import { createTrainingState, listProblems, replacePack, selectProblem, selectTopic, updateDraft } from './training-state.mjs';
import { TOPIC_ORDER } from './topic-catalog.mjs';
import { judgeCase, summarizeSubmission } from './judge.mjs';
import { createSubmissionStore } from './submission-store.mjs';
import {
  classifySwipe, pageRecords, pruneSelection, togglePageSelection, toggleSelected,
} from './submission-history-state.mjs';
import { createLessonState, findAnchorLine, moveLesson, setLessonFrame } from './lesson-player.mjs';
import { buildProblemContext, contextSummary } from './chat-context.mjs';
import { renderMarkdown } from './markdown-renderer.mjs';

const STORAGE_KEY = 'algo-workbench-state-v1';
const TRAINING_KEY = 'algo-workbench-training-v1';
const STATUS_LABELS = {
  accepted: '全部通过', wrong_answer: '答案错误', timeout: '运行超时',
  runtime_error: '运行错误', cancelled: '评测停止',
};

const byId = (id) => document.querySelector(`#${id}`);
const elements = {
  code: byId('code-editor'), editorHost: byId('editor-host'), runtimeStatus: byId('runtime-status'),
  practice: document.querySelector('.practice'), ideBody: document.querySelector('.ide-body'),
  debugPanel: byId('debug-panel'), debug: byId('debug-button'),
  debugStatus: byId('debug-status'), debugRange: byId('debug-range'), debugPosition: byId('debug-position'),
  debugMetrics: byId('debug-metrics'), debugSource: byId('debug-source'), debugOutput: byId('debug-output'),
  debugVariables: byId('debug-variables'), debugPrev: byId('debug-prev'), debugNext: byId('debug-next'),
  debugContinue: byId('debug-continue'), debugClose: byId('debug-close'),
  debugBreakpointLines: byId('debug-breakpoint-lines'), debugApplyBreakpoints: byId('debug-apply-breakpoints'),
  debugEditorResizer: byId('debug-editor-resizer'), debugConsoleResizer: byId('debug-console-resizer'),
  problemEditorResizer: byId('problem-editor-resizer'),
  stdin: byId('stdin-input'), runOutput: byId('run-output'), outputPane: document.querySelector('.output-pane'),
  run: byId('run-button'), stopRun: byId('stop-run-button'), submit: byId('submit-button'),
  input: byId('chat-input'), messages: byId('chat-messages'), send: byId('send-button'),
  stop: byId('stop-button'), retry: byId('retry-button'), clear: byId('clear-chat'),
  newChat: byId('new-chat'), chatSessionTitle: byId('chat-session-title'),
  status: byId('ai-status'), context: byId('context-status'), chatContextSummary: byId('chat-context-summary'),
  topicList: byId('topic-list'), uploadProblem: byId('upload-problem-button'),
  problemStatusFilters: byId('problem-status-filters'),
  problemImportDialog: byId('problem-import-dialog'), problemImportText: byId('problem-import-text'),
  problemImageDrop: byId('problem-image-drop'), problemImagePreview: byId('problem-image-preview'),
  problemImageEmpty: byId('problem-image-empty'), problemImageInput: byId('problem-image-input'),
  chooseProblemImage: byId('choose-problem-image'), clearProblemImage: byId('clear-problem-image'),
  cancelProblemImport: byId('cancel-problem-import'), submitProblemImport: byId('submit-problem-import'),
  problemImportError: byId('problem-import-error'),
  modelSettingsButton: byId('model-settings-button'), modelConfigPanel: byId('model-config-panel'),
  modelBaseUrl: byId('model-base-url'), modelName: byId('model-name'), modelApiKey: byId('model-api-key'),
  modelKeyStatus: byId('model-key-status'), modelConfigError: byId('model-config-error'),
  cancelModelConfig: byId('cancel-model-config'), saveModelConfig: byId('save-model-config'),
  topicSearch: byId('topic-search'), problemMeta: byId('problem-meta'), problemTitle: byId('problem-title'),
  problemDescription: byId('problem-description'), inputFormat: byId('input-format'), outputFormat: byId('output-format'),
  constraints: byId('problem-constraints'), knowledgeSignals: byId('knowledge-signals'),
  knowledgeTemplate: byId('knowledge-template'), knowledgePitfalls: byId('knowledge-pitfalls'),
  publicSamples: byId('public-samples'), completed: byId('completed-count'), mastery: byId('mastery-value'),
  weakPoints: byId('weak-points'), toast: byId('toast'), generateProblem: byId('generate-problem-button'),
  judgePanel: byId('judge-panel'), judgeProgress: byId('judge-progress'), judgeSummary: byId('judge-summary'),
  judgeFailures: byId('judge-failures'), lessonPanel: byId('lesson-panel'), chatPanel: byId('chat-panel'),
  submissionsPanel: byId('submissions-panel'), lessonCounter: byId('lesson-counter'), lessonRange: byId('lesson-range'),
  lessonCode: byId('lesson-code'), lessonVisual: byId('lesson-visual'), lessonVariables: byId('lesson-variables'),
  lessonCaption: byId('lesson-caption'), lessonPrev: byId('lesson-prev'), lessonPlay: byId('lesson-play'),
  lessonNext: byId('lesson-next'), submissionList: byId('submission-list'),
  submissionDetail: byId('submission-detail'), submissionManage: byId('submission-manage'),
  submissionMenu: byId('submission-menu'), submissionBulkToolbar: byId('submission-bulk-toolbar'),
  submissionSelectedCount: byId('submission-selected-count'), submissionPagination: byId('submission-pagination'),
  submissionPrev: byId('submission-prev'), submissionPageStatus: byId('submission-page-status'),
  submissionNext: byId('submission-next'), submissionListHeading: byId('submission-list-heading'),
};

let state = loadChatState();
let training = loadTrainingState(state);
state = activateConversation(state, training.currentPack.id);
let lesson = createLessonState(training.currentPack);
let editor = null;
let activeController = null;
let judgeController = null;
let lastRequest = null;
let toastTimer = null;
let lessonTimer = null;
let messageRenderFrame = null;
let submissions = [];
let submissionPage = 1;
let submissionSelection = new Set();
let submissionBulkMode = false;
let revealedSubmissionId = null;
let detailedSubmissionId = null;
let submissionMutationPending = false;
let submissionPointerStart = null;
let ignoreSubmissionClickUntil = 0;
let importedProblemImage = '';
let problemStatusFilter = 'all';
let debugSession = null;
let debugFrameIndex = 0;
let debugBreakpoints = new Set();
const pythonRunner = createPythonRunner();
const submissionStore = createSubmissionStore();

function loadChatState() {
  const initial = createInitialState();
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (!saved || typeof saved !== 'object') return initial;
    return {
      ...initial, ...saved,
      messages: Array.isArray(saved.messages) ? saved.messages.slice(-12) : [],
      conversations: saved.conversations && typeof saved.conversations === 'object' ? saved.conversations : {},
      weakPoints: Array.isArray(saved.weakPoints) ? saved.weakPoints.slice(0, 12) : initial.weakPoints,
    };
  } catch { return initial; }
}

function loadTrainingState(legacy) {
  try {
    const saved = JSON.parse(localStorage.getItem(TRAINING_KEY) || 'null');
    if (saved && typeof saved === 'object') return createTrainingState(saved.activeTopic, saved);
  } catch {}
  const initial = createTrainingState(legacy.topic || '滑动窗口');
  return legacy.code ? updateDraft(initial, legacy.code) : initial;
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  localStorage.setItem(TRAINING_KEY, JSON.stringify({
    activeTopic: training.activeTopic,
    activeProblemId: training.activeProblemId,
    activeProblemByTopic: training.activeProblemByTopic,
    drafts: training.drafts,
    customPacks: training.customPacks,
    completedProblemIds: training.completedProblemIds,
  }));
}

function showToast(message) {
  elements.toast.textContent = message;
  elements.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => elements.toast.classList.remove('show'), 2200);
}

function listItems(host, values) {
  host.replaceChildren(...values.map((value) => {
    const item = document.createElement('li');
    item.textContent = value;
    return item;
  }));
}

function renderSamples(pack) {
  elements.publicSamples.replaceChildren(...pack.publicCases.map((testCase, index) => {
    const card = document.createElement('article');
    card.className = 'sample-item';
    const head = document.createElement('div');
    head.className = 'sample-title';
    const label = document.createElement('span');
    label.textContent = `样例 ${index + 1}`;
    const actions = document.createElement('div');
    for (const [action, text] of [['fill', '填入'], ['run', '运行']]) {
      const button = document.createElement('button');
      button.className = 'mini-button';
      button.dataset.sampleAction = action;
      button.dataset.caseId = testCase.id;
      button.textContent = text;
      actions.append(button);
    }
    head.append(label, actions);
    const io = document.createElement('div');
    io.className = 'sample-io';
    for (const [name, value] of [['输入', testCase.input], ['期望输出', testCase.expected]]) {
      const block = document.createElement('div');
      const caption = document.createElement('label');
      caption.textContent = name;
      const pre = document.createElement('pre');
      pre.textContent = value;
      block.append(caption, pre);
      io.append(block);
    }
    const result = document.createElement('div');
    result.className = 'sample-result';
    result.dataset.sampleResult = testCase.id;
    result.hidden = true;
    card.append(head, io, result);
    return card;
  }));
}

function renderTopicList() {
  const query = elements.topicSearch.value.trim().toLowerCase();
  const completedIds = new Set(training.completedProblemIds || []);
  const groups = TOPIC_ORDER.map((topicName) => {
    const problems = listProblems(training, topicName);
    const statusProblems = problems.filter((pack) => problemStatusFilter === 'all'
      || (problemStatusFilter === 'completed') === completedIds.has(pack.id));
    const topicMatches = topicName.toLowerCase().includes(query);
    const visibleProblems = query
      ? statusProblems.filter((pack) => topicMatches || pack.problem.title.toLowerCase().includes(query))
      : statusProblems;
    if (!visibleProblems.length) return null;

    const group = document.createElement('section');
    group.className = 'topic-group';
    const header = document.createElement('button');
    header.type = 'button';
    header.className = `topic ${training.activeTopic === topicName ? 'active' : ''}`;
    header.dataset.topic = topicName;
    const name = document.createElement('span');
    name.textContent = topicName;
    const count = document.createElement('small');
    count.textContent = `${problems.filter((pack) => completedIds.has(pack.id)).length}/${problems.length}`;
    count.title = '已完成 / 总题数';
    header.append(name, count);

    const problemList = document.createElement('div');
    problemList.className = 'topic-problems';
    problemList.hidden = !query && problemStatusFilter === 'all' && training.activeTopic !== topicName;
    visibleProblems.forEach((pack) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `problem-nav-item ${training.currentPack.id === pack.id ? 'active' : ''}`;
      button.dataset.problemId = pack.id;
      const completed = completedIds.has(pack.id);
      button.title = `${pack.problem.title} · ${completed ? '已完成' : '待做'}`;
      const dot = document.createElement('i');
      dot.className = `problem-status-dot ${completed ? 'completed' : 'pending'}`;
      dot.setAttribute('aria-label', completed ? '已完成' : '待做');
      const title = document.createElement('span');
      title.textContent = pack.problem.title;
      button.append(dot, title);
      problemList.append(button);
    });
    group.append(header, problemList);
    return group;
  }).filter(Boolean);
  if (groups.length) elements.topicList.replaceChildren(...groups);
  else {
    const empty = document.createElement('p');
    empty.className = 'problem-filter-empty';
    empty.textContent = problemStatusFilter === 'completed' ? '还没有已完成题目' : '没有匹配的待做题目';
    elements.topicList.replaceChildren(empty);
  }
}

function renderPack() {
  const pack = training.currentPack;
  if (editor) {
    if (editor.getValue() !== training.code) editor.setValue(training.code);
  } else elements.code.value = training.code;
  const sourceLabel = pack.source === 'upload' ? '上传题' : pack.source === 'ai' ? 'AI 变式' : '内置题';
  elements.problemMeta.textContent = `${pack.difficulty} · ${pack.topicName} · ${sourceLabel}`;
  elements.problemTitle.textContent = pack.problem.title;
  elements.problemDescription.textContent = pack.problem.description;
  elements.inputFormat.textContent = pack.problem.inputFormat;
  elements.outputFormat.textContent = pack.problem.outputFormat;
  elements.constraints.textContent = pack.problem.constraints.join(' · ');
  listItems(elements.knowledgeSignals, pack.knowledgeCard.signals);
  elements.knowledgeTemplate.textContent = pack.knowledgeCard.template;
  listItems(elements.knowledgePitfalls, pack.knowledgeCard.pitfalls);
  renderSamples(pack);
  renderTopicList();
  elements.context.textContent = `${pack.topicName} · ${pack.problem.title} · 已同步题目与代码`;
  elements.chatSessionTitle.textContent = `${pack.topicName} · ${pack.problem.title}`;
  elements.chatContextSummary.textContent = contextSummary(pack, training.code);
  elements.judgePanel.hidden = true;
}

function messageElement(message, index) {
  const node = document.createElement('article');
  node.className = `message ${message.role}`;
  node.dataset.index = String(index);
  const role = document.createElement('span');
  role.className = 'role';
  role.textContent = message.role === 'user' ? '你' : 'AI 教练';
  const content = document.createElement('div');
  content.className = 'content';
  if (message.role === 'assistant') renderMarkdown(content, message.content || '');
  else content.textContent = message.content || '';
  node.append(role, content);
  if (message.role === 'assistant' && message.content) {
    const actions = document.createElement('div');
    actions.className = 'message-actions';
    const copy = document.createElement('button');
    copy.type = 'button';
    copy.textContent = '复制回答';
    copy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(message.content);
        showToast('回答已复制');
      } catch { showToast('复制失败，请手动选择文本'); }
    });
    actions.append(copy);
    node.append(actions);
  }
  return node;
}

function renderMessages({ streaming = false } = {}) {
  elements.messages.replaceChildren();
  if (!state.messages.length) {
    const welcome = document.createElement('div');
    welcome.className = 'welcome';
    welcome.textContent = '直接问一个具体问题即可。AI 已获得当前完整题目、公开样例、知识卡和编辑器代码，会优先给简短结论。';
    elements.messages.append(welcome);
  } else {
    state.messages.forEach((message, index) => elements.messages.append(messageElement(message, index)));
    if (streaming) elements.messages.lastElementChild?.classList.add('streaming');
  }
  elements.messages.scrollTop = elements.messages.scrollHeight;
}

function renderStats() {
  elements.completed.textContent = String(state.completed);
  elements.mastery.textContent = `${state.mastery}%`;
  listItems(elements.weakPoints, state.weakPoints);
}

function renderLesson() {
  const pack = training.currentPack;
  if (lesson.packId !== pack.id) lesson = createLessonState(pack);
  const frame = lesson.frames[lesson.index];
  const total = lesson.frames.length;
  elements.lessonCounter.textContent = `${total ? lesson.index + 1 : 0} / ${total}`;
  elements.lessonRange.max = String(Math.max(0, total - 1));
  elements.lessonRange.value = String(lesson.index);
  elements.lessonPrev.disabled = lesson.index <= 0;
  elements.lessonNext.disabled = lesson.index >= total - 1;
  elements.lessonPlay.textContent = lesson.playing ? '暂停' : '自动播放';
  const anchorLine = frame ? findAnchorLine(pack.lessonCode, frame.codeAnchor) : null;
  const highlightedLines = new Set(frame?.codeLines || []);
  const codeLines = pack.lessonCode.split('\n');
  elements.lessonCode.replaceChildren(...codeLines.flatMap((line, index) => {
    const span = document.createElement('span');
    span.textContent = line || ' ';
    if (highlightedLines.has(index + 1)) span.className = 'active-line';
    return index === codeLines.length - 1 ? [span] : [span, document.createTextNode('\n')];
  }));
  editor?.highlightLine?.(anchorLine);
  elements.lessonVisual.replaceChildren(...(frame?.visual?.items || []).map((value, index) => {
    const item = document.createElement('span');
    item.className = 'visual-item';
    const [start, end] = frame.visual.activeRange || [];
    if (Number.isFinite(start) && index >= start && index <= end) item.classList.add('in-range');
    if ((frame.visual.highlights || []).includes(index)) item.classList.add('highlight');
    item.textContent = value;
    return item;
  }));
  elements.lessonVariables.replaceChildren(...Object.entries(frame?.variables || {}).map(([key, value]) => {
    const group = document.createElement('div');
    const term = document.createElement('dt');
    const definition = document.createElement('dd');
    term.textContent = key;
    definition.textContent = typeof value === 'object' ? JSON.stringify(value) : String(value);
    group.append(term, definition);
    return group;
  }));
  elements.lessonCaption.textContent = frame?.caption || '当前题目暂时没有分镜。';
}

function renderState() {
  renderPack();
  renderStats();
  renderMessages();
  renderLesson();
}

function setCoachTab(name) {
  document.querySelectorAll('[data-coach-tab]').forEach((button) => button.classList.toggle('active', button.dataset.coachTab === name));
  elements.lessonPanel.hidden = name !== 'lesson';
  elements.chatPanel.hidden = name !== 'chat';
  elements.submissionsPanel.hidden = name !== 'submissions';
}

function stopLessonPlayback() {
  clearInterval(lessonTimer);
  lessonTimer = null;
  lesson = { ...lesson, playing: false };
  renderLesson();
}

function toggleLessonPlayback() {
  if (lesson.playing) { stopLessonPlayback(); return; }
  lesson = { ...lesson, playing: true };
  renderLesson();
  lessonTimer = setInterval(() => {
    if (lesson.index >= lesson.frames.length - 1) { stopLessonPlayback(); return; }
    lesson = moveLesson(lesson, 1);
    renderLesson();
  }, 1800);
}

function setGenerating(value) {
  elements.send.disabled = value;
  elements.stop.hidden = !value;
  document.querySelectorAll('.quick-actions button').forEach((button) => { button.disabled = value; });
}

function replaceLastAssistant(content, { render = true, persist = true } = {}) {
  const messages = [...state.messages];
  const last = messages.at(-1);
  if (!last || last.role !== 'assistant') return;
  messages[messages.length - 1] = { ...last, content };
  const key = state.activeConversationKey || training.currentPack.id;
  state = { ...state, messages, conversations: { ...state.conversations, [key]: messages } };
  if (persist) saveState();
  if (render) renderMessages({ streaming: Boolean(activeController) });
}

function appendAssistantDelta(delta) {
  replaceLastAssistant(`${state.messages.at(-1)?.content || ''}${delta}`, { render: false, persist: false });
  if (messageRenderFrame) return;
  messageRenderFrame = requestAnimationFrame(() => {
    messageRenderFrame = null;
    saveState();
    renderMessages({ streaming: Boolean(activeController) });
  });
}

function flushMessageRender() {
  if (messageRenderFrame) cancelAnimationFrame(messageRenderFrame);
  messageRenderFrame = null;
  saveState();
  renderMessages({ streaming: Boolean(activeController) });
}

async function readNdjson(response) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  while (true) {
    const { value, done } = await reader.read();
    buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';
    for (const line of lines) {
      if (!line.trim()) continue;
      const record = JSON.parse(line);
      if (record.type === 'meta') {
        elements.context.textContent = record.handbookLoaded ? `已读取手册：${record.sections.join(' · ') || '当前上下文'}` : '使用当前页面上下文';
      } else if (record.type === 'delta') appendAssistantDelta(record.text);
      else if (record.type === 'error') throw new Error(record.message);
    }
    if (done) break;
  }
}

async function sendMessage(action = 'chat', suppliedMessage = '') {
  if (activeController) return;
  const message = String(suppliedMessage || elements.input.value).trim();
  if (!message) return;
  captureCode();
  const pack = training.currentPack;
  const payload = buildChatPayload({
    ...state, topic: pack.topicName, difficulty: pack.difficulty,
    problem: buildProblemContext(pack), code: training.code,
  }, { message, action });
  lastRequest = { action, message };
  elements.retry.disabled = true;
  state = appendMessage(state, { role: 'user', content: message });
  state = appendMessage(state, { role: 'assistant', content: '' });
  saveState();
  elements.input.value = '';
  activeController = new AbortController();
  setGenerating(true);
  setCoachTab('chat');
  renderMessages({ streaming: true });
  try {
    const response = await fetch('/api/chat', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload), signal: activeController.signal,
    });
    if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || '请求失败');
    await readNdjson(response);
    flushMessageRender();
  } catch (error) {
    replaceLastAssistant(error.name === 'AbortError' ? '生成已停止。' : `请求失败：${error.message}`);
    if (error.name !== 'AbortError') elements.input.value = message;
    elements.retry.disabled = false;
  } finally {
    flushMessageRender();
    activeController = null;
    setGenerating(false);
    renderMessages();
  }
}

function renderConfigStatus(config) {
  elements.status.textContent = config.configured ? `● ${config.model}` : '● 缺少密钥';
  elements.status.className = `status ${config.configured ? 'ready' : 'missing'}`;
}

async function requestModelConfig(url, options) {
  const response = await fetch(url, options);
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || '模型配置更新失败');
  return payload;
}

function setRuntimeStatus(status, text) {
  elements.runtimeStatus.className = `runtime-status ${status}`;
  elements.runtimeStatus.textContent = text;
}

function setRunControls(running) {
  elements.run.disabled = running;
  elements.debug.disabled = running;
  elements.submit.disabled = running;
  elements.generateProblem.disabled = running;
  elements.stopRun.hidden = !running;
}

const DEBUG_EVENT_LABELS = { call: '进入函数', line: '执行到此行', return: '函数返回', exception: '发生异常' };

function isDebugStep(frame) {
  return frame?.event === 'line' || frame?.event === 'exception';
}

function findDebugStep(fromIndex, direction) {
  const frames = debugSession?.frames || [];
  for (let index = fromIndex + direction; index >= 0 && index < frames.length; index += direction) {
    if (isDebugStep(frames[index])) return index;
  }
  return -1;
}

function moveDebugStep(direction) {
  const target = findDebugStep(debugFrameIndex, direction);
  if (target < 0) { showToast(direction > 0 ? '程序已经执行结束' : '已经是第一步'); return; }
  debugFrameIndex = target;
  renderDebugFrame();
}

function continueToBreakpoint() {
  if (!debugBreakpoints.size) { showToast('请先点击编辑器左侧行号设置断点'); return; }
  const frames = debugSession?.frames || [];
  const target = frames.findIndex((frame, index) => index > debugFrameIndex && frame.event === 'line' && debugBreakpoints.has(frame.line));
  if (target < 0) { showToast('后面没有再次命中断点，程序已执行结束'); return; }
  debugFrameIndex = target;
  renderDebugFrame();
}

function syncBreakpointInput(lines = [...debugBreakpoints]) {
  const sorted = [...new Set(lines)].sort((a, b) => a - b);
  debugBreakpoints = new Set(sorted);
  elements.debugBreakpointLines.value = sorted.join(', ');
  const frames = debugSession?.frames || [];
  elements.debugContinue.disabled = !frames.some((item, index) => index > debugFrameIndex && item.event === 'line' && debugBreakpoints.has(item.line));
}

function applyTypedBreakpoints() {
  const maxLine = (editor?.getValue() || '').split(/\r?\n/).length;
  const lines = [...new Set((elements.debugBreakpointLines.value.match(/\d+/g) || [])
    .map(Number).filter((line) => line > 0 && line <= maxLine))].sort((a, b) => a - b);
  editor?.setBreakpoints?.(lines);
  syncBreakpointInput(lines);
  showToast(lines.length ? `已设置 ${lines.length} 个断点` : '已清除全部断点');
}

function closeDebugPanel() {
  elements.debugPanel.hidden = true;
  elements.ideBody.classList.remove('debug-open');
  elements.practice.classList.remove('debug-mode');
  editor?.highlightDebugLine?.(0);
}

function beginDebugResize(kind, event) {
  event.preventDefault();
  const editorHeight = document.querySelector('.editor-pane').getBoundingClientRect().height;
  const debugHeight = elements.debugPanel.getBoundingClientRect().height;
  const consoleHeight = document.querySelector('.console').getBoundingClientRect().height;
  const debugOpen = elements.ideBody.classList.contains('debug-open');
  const startY = event.clientY;
  const handle = event.currentTarget;
  handle.setPointerCapture?.(event.pointerId);
  document.body.classList.add('debug-resizing');

  const move = (moveEvent) => {
    const rawDelta = moveEvent.clientY - startY;
    if (!debugOpen) {
      const delta = Math.max(120 - editorHeight, Math.min(consoleHeight - 100, rawDelta));
      elements.ideBody.style.setProperty('--normal-console-height', `${Math.round(consoleHeight - delta)}px`);
      return;
    }
    if (kind === 'editor') {
      const delta = Math.max(120 - editorHeight, Math.min(debugHeight - 160, rawDelta));
      elements.ideBody.style.setProperty('--debug-editor-height', `${Math.round(editorHeight + delta)}px`);
      elements.ideBody.style.setProperty('--debug-panel-height', `${Math.round(debugHeight - delta)}px`);
    } else {
      const delta = Math.max(160 - debugHeight, Math.min(consoleHeight - 100, rawDelta));
      elements.ideBody.style.setProperty('--debug-panel-height', `${Math.round(debugHeight + delta)}px`);
    }
  };
  const finish = () => {
    handle.removeEventListener('pointermove', move);
    handle.removeEventListener('pointerup', finish);
    handle.removeEventListener('pointercancel', finish);
    document.body.classList.remove('debug-resizing');
  };
  handle.addEventListener('pointermove', move);
  handle.addEventListener('pointerup', finish);
  handle.addEventListener('pointercancel', finish);
}

function beginPracticeResize(event) {
  event.preventDefault();
  const problemCard = document.querySelector('.problem-card');
  const editorCard = document.querySelector('.editor-card');
  const problemHeight = problemCard.getBoundingClientRect().height;
  const editorHeight = editorCard.getBoundingClientRect().height;
  const minimumEditorHeight = elements.practice.classList.contains('debug-mode') ? 620 : 320;
  const startY = event.clientY;
  const handle = event.currentTarget;
  handle.setPointerCapture?.(event.pointerId);
  document.body.classList.add('debug-resizing');

  const move = (moveEvent) => {
    const rawDelta = moveEvent.clientY - startY;
    const delta = Math.max(140 - problemHeight, Math.min(editorHeight - minimumEditorHeight, rawDelta));
    elements.practice.classList.add('problem-resized');
    elements.practice.style.setProperty('--problem-panel-height', `${Math.round(problemHeight + delta)}px`);
  };
  const finish = () => {
    handle.removeEventListener('pointermove', move);
    handle.removeEventListener('pointerup', finish);
    handle.removeEventListener('pointercancel', finish);
    document.body.classList.remove('debug-resizing');
  };
  handle.addEventListener('pointermove', move);
  handle.addEventListener('pointerup', finish);
  handle.addEventListener('pointercancel', finish);
}

function renderDebugFrame() {
  const frames = debugSession?.frames || [];
  if (!frames.length) return;
  debugFrameIndex = Math.max(0, Math.min(debugFrameIndex, frames.length - 1));
  const frame = frames[debugFrameIndex];
  const source = debugSession.code.split(/\r?\n/)[frame.line - 1] || '';
  const variables = [
    ...(frame.watches || []).map((item) => ({ ...item, scope: '监视' })),
    ...(frame.locals || []).map((item) => ({ ...item, scope: '局部' })),
    ...(frame.globals || []).map((item) => ({ ...item, scope: '全局' })),
  ];
  elements.debugRange.max = String(frames.length - 1);
  elements.debugRange.value = String(debugFrameIndex);
  elements.debugPosition.textContent = `${debugFrameIndex + 1} / ${frames.length}`;
  elements.debugStatus.textContent = `${DEBUG_EVENT_LABELS[frame.event] || frame.event} · 第 ${frame.line} 行 · ${frame.function}()`;
  elements.debugSource.textContent = `${frame.line}: ${source.trim() || '（空行）'}`;
  elements.debugOutput.textContent = [frame.detail, frame.stdout ? `当前输出：\n${frame.stdout}` : ''].filter(Boolean).join('\n') || '当前步骤还没有输出';
  elements.debugMetrics.textContent = `${debugSession.lineCount} 行代码 · ${debugSession.nonEmptyCount} 行有效代码 · 当前 ${variables.length} 个变量${debugSession.truncated ? ' · 长循环轨迹已压缩，断点仍保留' : ''}`;
  elements.debugPrev.disabled = findDebugStep(debugFrameIndex, -1) < 0;
  elements.debugNext.disabled = findDebugStep(debugFrameIndex, 1) < 0;
  elements.debugContinue.disabled = ![...frames].some((item, index) => index > debugFrameIndex && item.event === 'line' && debugBreakpoints.has(item.line));
  elements.debugVariables.replaceChildren(...variables.map((item) => {
    const row = document.createElement('tr');
    for (const value of [item.scope, item.name, item.type, item.value]) {
      const cell = document.createElement('td');
      cell.textContent = value;
      cell.title = value;
      row.append(cell);
    }
    return row;
  }));
  editor?.highlightDebugLine?.(frame.line);
}

async function debugCode() {
  const code = captureCode();
  if (!code.trim()) { showToast('请先编写 Python 代码'); return; }
  setRunControls(true);
  elements.debugPanel.hidden = false;
  elements.ideBody.classList.add('debug-open');
  elements.practice.classList.add('debug-mode');
  elements.debugStatus.textContent = '正在编译并记录执行轨迹…';
  elements.debugVariables.replaceChildren();
  elements.debugOutput.textContent = '';
  setRuntimeStatus('loading', '准备调试…');
  const result = await pythonRunner.debug({
    code,
    stdin: elements.stdin.value,
    breakpoints: [...debugBreakpoints],
    onStatus(status, detail) {
      if (status === 'loading') setRuntimeStatus('loading', '加载 Python…');
      else if (status === 'running') setRuntimeStatus('running', `Python ${detail.version || '3'} 调试中`);
    },
  });
  const frames = Array.isArray(result.trace?.frames) ? result.trace.frames : [];
  debugSession = {
    code,
    frames,
    truncated: Boolean(result.trace?.truncated),
    lineCount: code.split(/\r?\n/).length,
    nonEmptyCount: code.split(/\r?\n/).filter((line) => line.trim()).length,
  };
  const firstBreakpoint = frames.findIndex((frame) => frame.event === 'line' && debugBreakpoints.has(frame.line));
  debugFrameIndex = firstBreakpoint >= 0 ? firstBreakpoint : 0;
  if (frames.length) {
    renderDebugFrame();
    setRuntimeStatus(result.status === 'success' ? 'success' : 'error', result.status === 'success' ? `调试完成 · ${frames.length} 步` : '调试发现异常');
  } else {
    elements.debugStatus.textContent = '没有生成执行轨迹';
    elements.debugPosition.textContent = '0 / 0';
    elements.debugMetrics.textContent = `${debugSession.lineCount} 行代码 · ${debugSession.nonEmptyCount} 行有效代码`;
    elements.debugSource.textContent = '—';
    elements.debugOutput.textContent = result.error || '程序没有可执行语句。';
    setRuntimeStatus(result.status === 'stopped' ? 'idle' : 'error', result.status === 'stopped' ? '调试已停止' : '编译失败');
  }
  elements.outputPane.classList.toggle('has-error', result.status !== 'success');
  elements.runOutput.textContent = [result.stdout, result.stderr, result.error].filter(Boolean).join('\n') || '调试执行完成，没有输出。';
  setRunControls(false);
}

function captureCode() {
  training = updateDraft(training, editor?.getValue() ?? elements.code.value);
  saveState();
  return training.code;
}

function renderRunResult(result) {
  elements.outputPane.classList.toggle('has-error', ['error', 'timeout'].includes(result.status));
  if (result.status === 'success') {
    elements.runOutput.textContent = [result.stdout, result.stderr].filter(Boolean).join('\n') || '程序运行完成，没有输出。';
    setRuntimeStatus('success', '运行成功');
  } else if (result.status === 'timeout') {
    elements.runOutput.textContent = '运行超过 5 秒，已自动停止。';
    setRuntimeStatus('error', '运行超时');
  } else if (result.status === 'stopped') {
    elements.runOutput.textContent = '运行已停止。';
    setRuntimeStatus('idle', '已停止');
  } else {
    elements.runOutput.textContent = [result.stdout, result.stderr, result.error].filter(Boolean).join('\n') || 'Python 执行失败。';
    setRuntimeStatus('error', '运行失败');
  }
}

async function runCode(stdin = elements.stdin.value) {
  const code = captureCode();
  if (!code.trim()) {
    const emptyResult = { status: 'error', error: '请先编写 Python 代码。' };
    renderRunResult(emptyResult);
    return emptyResult;
  }
  setRunControls(true);
  elements.outputPane.classList.remove('has-error');
  elements.runOutput.textContent = '正在准备 Python 运行环境…';
  setRuntimeStatus('loading', '加载 Python…');
  const result = await pythonRunner.run({
    code, stdin,
    onStatus(status, detail) {
      if (status === 'loading') setRuntimeStatus('loading', '加载 Python…');
      else if (status === 'running') {
        setRuntimeStatus('running', `Python ${detail.version || '3'} 运行中`);
        elements.runOutput.textContent = '正在运行…';
      }
    },
  });
  renderRunResult(result);
  setRunControls(false);
  return result;
}

function renderSampleResult(testCase, execution) {
  const host = [...elements.publicSamples.querySelectorAll('[data-sample-result]')]
    .find((node) => node.dataset.sampleResult === testCase.id);
  if (!host) return;
  const judged = judgeCase(testCase, execution);
  host.hidden = false;
  host.className = `sample-result ${judged.status === 'accepted' ? 'accepted' : 'failed'}`;
  host.textContent = judged.status === 'accepted'
    ? `通过 · 实际输出：${judged.actual || '（无输出）'}`
    : `${STATUS_LABELS[judged.status]} · 实际输出：${judged.actual || '（无输出）'}${judged.error ? `\n${judged.error}` : ''}`;
}

function failureCard(item, index) {
  const card = document.createElement('article');
  card.className = 'failure-card';
  const title = document.createElement('strong');
  title.textContent = `失败用例 ${index + 1} · ${STATUS_LABELS[item.status] || item.status}`;
  const grid = document.createElement('div');
  grid.className = 'failure-grid';
  for (const [label, value] of [['输入', item.input], ['期望输出', item.expected], ['实际输出', item.actual || '（无输出）']]) {
    const block = document.createElement('div');
    const name = document.createElement('label');
    const pre = document.createElement('pre');
    name.textContent = label;
    pre.textContent = value;
    block.append(name, pre);
    grid.append(block);
  }
  card.append(title, grid);
  if (item.error) {
    const error = document.createElement('p');
    error.className = 'failure-error';
    error.textContent = item.error;
    card.append(error);
  }
  if (item.truncatedFields?.length) {
    const note = document.createElement('p');
    note.className = 'failure-error';
    note.textContent = `记录过长，以下字段已截断：${item.truncatedFields.join('、')}`;
    card.append(note);
  }
  return card;
}

function renderJudgeResult(result) {
  elements.judgePanel.hidden = false;
  const { summary } = result;
  elements.judgeProgress.textContent = `${summary.passed} / ${summary.total} 通过`;
  elements.judgeSummary.className = `judge-summary ${summary.status === 'accepted' ? 'accepted' : 'failed'}`;
  elements.judgeSummary.textContent = `${STATUS_LABELS[summary.status]} · 通过率 ${summary.passRate}%（${summary.passed}/${summary.total}）`;
  const failed = result.cases.filter((item) => item.status !== 'accepted');
  elements.judgeFailures.replaceChildren(...failed.map(failureCard));
}

async function submitCode() {
  if (judgeController) return;
  const code = captureCode();
  if (!code.trim()) { showToast('请先编写代码'); return; }
  const pack = training.currentPack;
  const testCases = [...pack.publicCases, ...pack.judgeCases];
  if (!testCases.length) { showToast('这道导入题暂未识别出可用样例，仍可运行自定义输入'); return; }
  judgeController = new AbortController();
  setRunControls(true);
  elements.judgePanel.hidden = false;
  elements.judgeSummary.className = 'judge-summary';
  elements.judgeSummary.textContent = '正在评测…';
  elements.judgeFailures.replaceChildren();
  const judgedCases = [];
  const batch = await pythonRunner.runBatch({
    code,
    cases: testCases.map((testCase) => ({ stdin: testCase.input })),
    onCase(execution, index, total) {
      judgedCases.push(judgeCase(testCases[index], execution));
      elements.judgeProgress.textContent = `${index + 1} / ${total}`;
    },
  });
  if (!['complete', 'stopped'].includes(batch.status) || batch.results.length !== testCases.length || judgedCases.length !== testCases.length) {
    judgeController = null;
    setRunControls(false);
    showToast('评测未完整执行，请稍后重试');
    return;
  }
  const result = { cases: judgedCases, summary: summarizeSubmission(judgedCases) };
  renderJudgeResult(result);
  const record = {
    problemId: pack.id, problemTitle: pack.problem.title, topicName: pack.topicName,
    code, summary: result.summary, cases: result.cases,
  };
  try {
    await submissionStore.add(record);
    submissionPage = 1;
    await loadSubmissions();
  } catch { showToast('评测完成，但提交记录保存失败'); }
  if (result.summary.status === 'accepted') {
    training = {
      ...training,
      completedProblemIds: [...new Set([...(training.completedProblemIds || []), pack.id])],
    };
    state = { ...state, completed: state.completed + 1, mastery: Math.min(100, state.mastery + 2) };
    saveState();
    renderStats();
    renderTopicList();
  }
  judgeController = null;
  setRunControls(false);
}

async function generateProblem() {
  if (elements.generateProblem.disabled) return;
  captureCode();
  const requestedTopic = training.activeTopic;
  const originalText = elements.generateProblem.textContent;
  elements.generateProblem.disabled = true;
  elements.generateProblem.textContent = 'AI 出题中…';
  setRunControls(true);
  document.querySelectorAll('[data-topic],[data-problem-id]').forEach((button) => { button.disabled = true; });
  try {
    const response = await fetch('/api/problems/generate', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ topic: requestedTopic, difficulty: training.currentPack.difficulty, weakPoints: state.weakPoints }),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || 'AI 出题失败');
    if (training.activeTopic !== requestedTopic) throw new Error('专题已切换，本次生成结果未加载');
    elements.generateProblem.textContent = '校验题目中…';
    const allCases = [...payload.pack.publicCases, ...payload.pack.judgeCases];
    const judgedCases = [];
    const batch = await pythonRunner.runBatch({
      code: payload.pack.referenceSolution,
      cases: allCases.map((testCase) => ({ stdin: testCase.input })),
      onCase(execution, index) { judgedCases.push(judgeCase(allCases[index], execution)); },
    });
    if (batch.status !== 'complete' || batch.results.length !== allCases.length || judgedCases.length !== allCases.length) {
      throw new Error('AI 题目未完成全部用例自检，请重新生成');
    }
    if (summarizeSubmission(judgedCases).status !== 'accepted') throw new Error('AI 题目的参考答案未通过自检，请重新生成');
    training = replacePack(training, payload.pack);
    state = activateConversation(state, training.currentPack.id);
    lesson = createLessonState(training.currentPack);
    saveState();
    stopLessonPlayback();
    renderState();
    showToast('变式题已加载，题目、样例、代码和分镜已同步');
  } catch (error) {
    showToast(error.message);
  } finally {
    setRunControls(false);
    document.querySelectorAll('[data-topic],[data-problem-id]').forEach((button) => { button.disabled = false; });
    elements.generateProblem.disabled = false;
    elements.generateProblem.textContent = originalText;
  }
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('图片读取失败'));
    reader.readAsDataURL(blob);
  });
}

async function prepareProblemImage(file) {
  if (!file?.type?.startsWith('image/')) throw new Error('请粘贴 PNG、JPEG 或 WebP 图片');
  const bitmap = await createImageBitmap(file);
  let scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  let quality = 0.84;
  let blob;
  for (let attempt = 0; attempt < 7; attempt += 1) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (blob?.size <= 120_000) break;
    quality = Math.max(0.55, quality - 0.08);
    scale *= 0.85;
  }
  bitmap.close();
  if (!blob) throw new Error('图片处理失败');
  if (blob.size > 140_000) throw new Error('图片仍然过大，请裁剪后重试');
  return blobToDataUrl(blob);
}

function renderImportedProblemImage() {
  elements.problemImagePreview.hidden = !importedProblemImage;
  elements.problemImageEmpty.hidden = Boolean(importedProblemImage);
  elements.clearProblemImage.hidden = !importedProblemImage;
  if (importedProblemImage) elements.problemImagePreview.src = importedProblemImage;
  else elements.problemImagePreview.removeAttribute('src');
}

async function setImportedProblemImage(file) {
  elements.problemImportError.textContent = '';
  try {
    importedProblemImage = await prepareProblemImage(file);
    renderImportedProblemImage();
  } catch (error) {
    elements.problemImportError.textContent = error.message;
  }
}

function openProblemImport() {
  elements.problemImportError.textContent = '';
  elements.problemImportDialog.showModal();
  elements.problemImportText.focus();
}

async function submitProblemImport() {
  const content = elements.problemImportText.value.trim();
  if (!content && !importedProblemImage) {
    elements.problemImportError.textContent = '请粘贴题目文本或题目截图';
    return;
  }
  const originalText = elements.submitProblemImport.textContent;
  elements.submitProblemImport.disabled = true;
  elements.submitProblemImport.textContent = 'AI 整理归类中…';
  elements.problemImportError.textContent = '';
  try {
    captureCode();
    const response = await fetch('/api/problems/import', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ filename: importedProblemImage ? '剪贴板题目截图.jpg' : '粘贴题目.txt', content, imageDataUrl: importedProblemImage }),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || '题目智能整理失败');
    training = replacePack(training, payload.pack);
    state = activateConversation(state, training.currentPack.id);
    lesson = createLessonState(training.currentPack);
    lastRequest = null;
    saveState();
    stopLessonPlayback();
    renderState();
    elements.problemImportDialog.close();
    elements.problemImportText.value = '';
    importedProblemImage = '';
    renderImportedProblemImage();
    showToast(`已归入「${training.activeTopic}」：${training.currentPack.problem.title}`);
  } catch (error) {
    elements.problemImportError.textContent = error.message;
  } finally {
    elements.submitProblemImport.disabled = false;
    elements.submitProblemImport.textContent = originalText;
  }
}

function renderSubmissionDetail(record) {
  elements.submissionDetail.replaceChildren();
  detailedSubmissionId = record?.id || null;
  if (!record) return;
  const summary = document.createElement('div');
  summary.className = `judge-summary ${record.summary.status === 'accepted' ? 'accepted' : 'failed'}`;
  summary.textContent = `${STATUS_LABELS[record.summary.status] || '未通过'} · ${record.summary.passRate}%`;
  const code = document.createElement('pre');
  code.textContent = record.code;
  const restore = document.createElement('button');
  restore.className = 'button ghost restore-submission';
  restore.textContent = '恢复这次代码到编辑器';
  restore.addEventListener('click', () => {
    training = updateDraft(training, record.code);
    editor?.setValue(record.code);
    saveState();
    showToast('代码已恢复');
  });
  const failures = (record.cases || []).filter((item) => item.status !== 'accepted');
  elements.submissionDetail.append(summary, code, ...failures.map(failureCard), restore);
}

function setSubmissionMenu(open) {
  const visible = Boolean(open) && !submissionBulkMode && !submissionMutationPending;
  elements.submissionMenu.hidden = !visible;
  elements.submissionManage.setAttribute('aria-expanded', String(visible));
}

function createSubmissionRow(record, index) {
  const row = document.createElement('div');
  row.className = `submission-row${revealedSubmissionId === record.id ? ' actions-open' : ''}`;
  row.dataset.submissionId = record.id;

  const deleteButton = document.createElement('button');
  deleteButton.type = 'button';
  deleteButton.id = `submission-delete-action-${index}`;
  deleteButton.className = 'submission-delete-action';
  deleteButton.dataset.submissionAction = 'delete';
  deleteButton.textContent = '删除';
  deleteButton.setAttribute('aria-label', `删除“${record.problemTitle || '未命名题目'}”的提交记录`);
  deleteButton.hidden = submissionBulkMode || revealedSubmissionId !== record.id;

  const content = document.createElement('div');
  content.className = `submission-item-content${submissionBulkMode ? ' bulk' : ''}`;

  if (submissionBulkMode) {
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.className = 'submission-select';
    checkbox.checked = submissionSelection.has(record.id);
    checkbox.dataset.submissionAction = 'select';
    checkbox.setAttribute('aria-label', `选择“${record.problemTitle || '未命名题目'}”的提交记录`);
    content.append(checkbox);
  }

  const item = document.createElement('button');
  item.type = 'button';
  item.className = 'submission-item';
  item.dataset.submissionAction = submissionBulkMode ? 'select' : 'open';
  const title = document.createElement('strong');
  title.textContent = record.problemTitle || '未命名题目';
  const time = document.createElement('span');
  time.textContent = new Date(record.createdAt).toLocaleString('zh-CN');
  const status = document.createElement('em');
  status.className = record.summary.status === 'accepted' ? 'accepted' : 'failed';
  status.textContent = `${record.summary.passed}/${record.summary.total}`;
  item.append(title, time, status);
  content.append(item);

  if (!submissionBulkMode) {
    const more = document.createElement('button');
    more.type = 'button';
    more.className = 'submission-more';
    more.dataset.submissionAction = 'more';
    more.textContent = '•••';
    more.setAttribute('aria-label', `管理“${record.problemTitle || '未命名题目'}”的提交记录`);
    more.setAttribute('aria-expanded', String(revealedSubmissionId === record.id));
    more.setAttribute('aria-controls', deleteButton.id);
    content.append(more);
  }

  row.append(deleteButton, content);
  return row;
}

function renderSubmissions() {
  const page = pageRecords(submissions, submissionPage);
  submissionPage = page.page;
  submissionSelection = pruneSelection(submissionSelection, submissions);
  elements.submissionsPanel.classList.toggle('is-bulk', submissionBulkMode);
  elements.submissionManage.hidden = submissionBulkMode;
  elements.submissionManage.disabled = submissionMutationPending || !submissions.length;
  elements.submissionBulkToolbar.hidden = !submissionBulkMode;
  elements.submissionSelectedCount.textContent = `已选 ${submissionSelection.size} 条`;

  const selectedDelete = elements.submissionBulkToolbar.querySelector('[data-bulk-command="delete"]');
  const togglePage = elements.submissionBulkToolbar.querySelector('[data-bulk-command="toggle-page"]');
  const allPageSelected = page.records.length > 0 && page.records.every(({ id }) => submissionSelection.has(id));
  selectedDelete.disabled = submissionMutationPending || submissionSelection.size === 0;
  togglePage.disabled = submissionMutationPending || page.records.length === 0;
  togglePage.textContent = allPageSelected ? '取消本页全选' : '本页全选';
  elements.submissionBulkToolbar.querySelector('[data-bulk-command="cancel"]').disabled = submissionMutationPending;

  const failedCount = submissions.filter((record) => record.summary?.status !== 'accepted').length;
  elements.submissionMenu.querySelector('[data-submission-command="select"]').disabled = submissionMutationPending || !submissions.length;
  elements.submissionMenu.querySelector('[data-submission-command="clear-failed"]').disabled = submissionMutationPending || failedCount === 0;
  elements.submissionMenu.querySelector('[data-submission-command="clear-all"]').disabled = submissionMutationPending || !submissions.length;

  elements.submissionPagination.hidden = submissions.length === 0;
  elements.submissionPageStatus.textContent = `第 ${page.page} / ${page.pageCount} 页`;
  elements.submissionPrev.disabled = submissionMutationPending || page.page <= 1;
  elements.submissionNext.disabled = submissionMutationPending || page.page >= page.pageCount;

  if (detailedSubmissionId && !submissions.some(({ id }) => id === detailedSubmissionId)) {
    detailedSubmissionId = null;
    elements.submissionDetail.replaceChildren();
  }
  if (revealedSubmissionId && !submissions.some(({ id }) => id === revealedSubmissionId)) revealedSubmissionId = null;

  if (!submissions.length) {
    const empty = document.createElement('p');
    empty.className = 'welcome';
    empty.textContent = '还没有提交记录。完成一次评测后会自动保存在本机。';
    elements.submissionList.replaceChildren(empty);
    elements.submissionDetail.replaceChildren();
    detailedSubmissionId = null;
    setSubmissionMenu(false);
    return;
  }
  elements.submissionList.replaceChildren(...page.records.map(createSubmissionRow));
}

async function loadSubmissions() {
  try { submissions = await submissionStore.list(); } catch { submissions = []; }
  const acceptedIds = submissions.filter((record) => record.summary?.status === 'accepted')
    .map((record) => record.problemId).filter(Boolean);
  const mergedCompleted = [...new Set([...(training.completedProblemIds || []), ...acceptedIds])];
  if (mergedCompleted.length !== (training.completedProblemIds || []).length) {
    training = { ...training, completedProblemIds: mergedCompleted };
    saveState();
  }
  submissionSelection = pruneSelection(submissionSelection, submissions);
  renderSubmissions();
  renderTopicList();
}

async function runSubmissionMutation(action, successMessage) {
  if (submissionMutationPending) return false;
  submissionMutationPending = true;
  renderSubmissions();
  try {
    const affected = await action();
    submissions = await submissionStore.list();
    submissionSelection = pruneSelection(submissionSelection, submissions);
    if (detailedSubmissionId && !submissions.some(({ id }) => id === detailedSubmissionId)) renderSubmissionDetail(null);
    if (revealedSubmissionId && !submissions.some(({ id }) => id === revealedSubmissionId)) revealedSubmissionId = null;
    showToast(typeof successMessage === 'function' ? successMessage(affected) : successMessage);
    return true;
  } catch {
    showToast('提交记录删除失败，请重试');
    return false;
  } finally {
    submissionMutationPending = false;
    renderSubmissions();
  }
}

async function deleteSubmission(record) {
  const submittedAt = new Date(record.createdAt).toLocaleString('zh-CN');
  if (!confirm(`确定删除“${record.problemTitle || '未命名题目'}”在 ${submittedAt} 的提交记录吗？`)) return;
  setSubmissionMenu(false);
  await runSubmissionMutation(() => submissionStore.delete(record.id), '已删除 1 条提交记录');
}

function changeSubmissionPage(offset) {
  const page = pageRecords(submissions, submissionPage + offset);
  if (page.page === submissionPage) return;
  submissionPage = page.page;
  revealedSubmissionId = null;
  renderSubmissionDetail(null);
  renderSubmissions();
  elements.submissionsPanel.scrollTo({ top: 0, behavior: 'smooth' });
  elements.submissionListHeading.focus({ preventScroll: true });
}

async function initializeEditor() {
  setRuntimeStatus('loading', '正在加载编辑器…');
  editor = await createCodeEditor({
    textarea: elements.code, host: elements.editorHost, initialValue: training.code,
    onFallback() { setRuntimeStatus('idle', '基础编辑器 · 离线模式'); },
  });
  editor.onChange((code) => { training = updateDraft(training, code); saveState(); });
  editor.onBreakpointsChange?.((lines) => syncBreakpointInput(lines));
  if (editor.mode === 'monaco') setRuntimeStatus('success', 'Monaco · Python 3');
  renderLesson();
}

elements.send.addEventListener('click', () => sendMessage());
elements.stop.addEventListener('click', () => activeController?.abort());
elements.retry.addEventListener('click', () => lastRequest && sendMessage(lastRequest.action, lastRequest.message));
elements.clear.addEventListener('click', () => {
  if (!confirm('确定清空本次对话吗？编辑器代码会保留。')) return;
  state = clearConversation(state);
  saveState();
  elements.retry.disabled = true;
  renderMessages();
});
elements.newChat.addEventListener('click', () => {
  if (state.messages.length && !confirm('新建当前题目的空白会话吗？')) return;
  state = clearConversation(state);
  lastRequest = null;
  elements.retry.disabled = true;
  saveState();
  renderMessages();
  elements.input.focus();
});
elements.input.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); sendMessage(); }
});
document.querySelectorAll('[data-action]').forEach((button) => button.addEventListener('click', () => sendMessage(button.dataset.action, button.dataset.message)));
document.querySelectorAll('[data-coach-tab]').forEach((button) => button.addEventListener('click', () => setCoachTab(button.dataset.coachTab)));
elements.topicList.addEventListener('click', (event) => {
  const problemButton = event.target.closest('[data-problem-id]');
  const button = event.target.closest('[data-topic]');
  if (!problemButton && !button) return;
  closeDebugPanel();
  captureCode();
  training = problemButton
    ? selectProblem(training, problemButton.dataset.problemId)
    : selectTopic(training, button.dataset.topic);
  state = activateConversation(state, training.currentPack.id);
  lesson = createLessonState(training.currentPack);
  lastRequest = null;
  elements.retry.disabled = true;
  stopLessonPlayback();
  saveState();
  renderState();
});
elements.topicSearch.addEventListener('input', renderTopicList);
elements.problemStatusFilters.addEventListener('click', (event) => {
  const button = event.target.closest('[data-problem-status]');
  if (!button) return;
  problemStatusFilter = button.dataset.problemStatus;
  elements.problemStatusFilters.querySelectorAll('[data-problem-status]').forEach((item) => {
    item.classList.toggle('active', item === button);
  });
  renderTopicList();
});
elements.publicSamples.addEventListener('click', async (event) => {
  const button = event.target.closest('[data-sample-action]');
  if (!button) return;
  const testCase = training.currentPack.publicCases.find((item) => item.id === button.dataset.caseId);
  if (!testCase) return;
  elements.stdin.value = testCase.input;
  if (button.dataset.sampleAction === 'run') renderSampleResult(testCase, await runCode(testCase.input));
});
elements.run.addEventListener('click', () => runCode());
elements.debug.addEventListener('click', debugCode);
elements.debugPrev.addEventListener('click', () => moveDebugStep(-1));
elements.debugNext.addEventListener('click', () => moveDebugStep(1));
elements.debugContinue.addEventListener('click', continueToBreakpoint);
elements.debugApplyBreakpoints.addEventListener('click', applyTypedBreakpoints);
elements.debugBreakpointLines.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') { event.preventDefault(); applyTypedBreakpoints(); }
});
elements.debugRange.addEventListener('input', () => { debugFrameIndex = Number(elements.debugRange.value); renderDebugFrame(); });
elements.debugClose.addEventListener('click', closeDebugPanel);
elements.debugEditorResizer.addEventListener('pointerdown', (event) => beginDebugResize('editor', event));
elements.debugConsoleResizer.addEventListener('pointerdown', (event) => beginDebugResize('console', event));
elements.problemEditorResizer.addEventListener('pointerdown', beginPracticeResize);
document.addEventListener('keydown', (event) => {
  if (elements.debugPanel.hidden) return;
  if (event.key === 'F5') { event.preventDefault(); continueToBreakpoint(); }
  if (event.key === 'F10') { event.preventDefault(); moveDebugStep(1); }
});
elements.submit.addEventListener('click', submitCode);
elements.stopRun.addEventListener('click', () => { judgeController?.abort(); pythonRunner.stop(); });
elements.generateProblem.addEventListener('click', generateProblem);
elements.uploadProblem.addEventListener('click', openProblemImport);
elements.cancelProblemImport.addEventListener('click', () => elements.problemImportDialog.close());
elements.submitProblemImport.addEventListener('click', submitProblemImport);
elements.chooseProblemImage.addEventListener('click', () => elements.problemImageInput.click());
elements.problemImageInput.addEventListener('change', () => setImportedProblemImage(elements.problemImageInput.files?.[0]));
elements.clearProblemImage.addEventListener('click', () => {
  importedProblemImage = '';
  elements.problemImageInput.value = '';
  renderImportedProblemImage();
});
for (const host of [elements.problemImportText, elements.problemImageDrop]) {
  host.addEventListener('paste', (event) => {
    const imageItem = [...(event.clipboardData?.items || [])].find((item) => item.type.startsWith('image/'));
    if (imageItem) setImportedProblemImage(imageItem.getAsFile());
  });
}
elements.lessonPrev.addEventListener('click', () => { lesson = moveLesson(lesson, -1); renderLesson(); });
elements.lessonNext.addEventListener('click', () => { lesson = moveLesson(lesson, 1); renderLesson(); });
elements.lessonRange.addEventListener('input', () => { lesson = setLessonFrame(lesson, Number(elements.lessonRange.value)); renderLesson(); });
elements.lessonPlay.addEventListener('click', toggleLessonPlayback);
elements.submissionManage.addEventListener('click', () => {
  setSubmissionMenu(elements.submissionMenu.hidden);
});
elements.submissionMenu.addEventListener('click', async (event) => {
  const command = event.target.closest('[data-submission-command]')?.dataset.submissionCommand;
  if (!command || submissionMutationPending) return;
  if (command === 'select') {
    submissionBulkMode = true;
    submissionSelection = new Set();
    revealedSubmissionId = null;
    renderSubmissionDetail(null);
    setSubmissionMenu(false);
    renderSubmissions();
    return;
  }
  if (command === 'clear-failed') {
    const failedCount = submissions.filter((record) => record.summary?.status !== 'accepted').length;
    if (!failedCount || !confirm(`确定删除 ${failedCount} 条失败记录并保留成功记录吗？`)) return;
    setSubmissionMenu(false);
    await runSubmissionMutation(() => submissionStore.clearFailed(), (count) => `已删除 ${count} 条失败记录`);
    return;
  }
  if (command === 'clear-all') {
    if (!submissions.length || !confirm(`确定清空全部 ${submissions.length} 条本机提交记录吗？`)) return;
    setSubmissionMenu(false);
    await runSubmissionMutation(() => submissionStore.clear(), (count) => `已清空 ${count} 条提交记录`);
  }
});
elements.submissionBulkToolbar.addEventListener('click', async (event) => {
  const command = event.target.closest('[data-bulk-command]')?.dataset.bulkCommand;
  if (!command || submissionMutationPending) return;
  if (command === 'toggle-page') {
    submissionSelection = togglePageSelection(submissionSelection, pageRecords(submissions, submissionPage).records);
    renderSubmissions();
    return;
  }
  if (command === 'cancel') {
    submissionBulkMode = false;
    submissionSelection = new Set();
    renderSubmissions();
    return;
  }
  if (command === 'delete') {
    if (!submissionSelection.size || !confirm(`确定删除已选的 ${submissionSelection.size} 条提交记录吗？`)) return;
    const deleted = await runSubmissionMutation(
      () => submissionStore.deleteMany(submissionSelection),
      (count) => `已删除 ${count} 条提交记录`,
    );
    if (deleted) {
      submissionBulkMode = false;
      submissionSelection = new Set();
      renderSubmissions();
    }
  }
});
elements.submissionList.addEventListener('click', async (event) => {
  if (Date.now() < ignoreSubmissionClickUntil) return;
  const actionTarget = event.target.closest('[data-submission-action]');
  const row = event.target.closest('[data-submission-id]');
  if (!actionTarget || !row) return;
  const record = submissions.find(({ id }) => id === row.dataset.submissionId);
  if (!record) return;
  const action = actionTarget.dataset.submissionAction;
  if (action === 'select') {
    submissionSelection = toggleSelected(submissionSelection, record.id);
    renderSubmissions();
  } else if (action === 'open') {
    revealedSubmissionId = null;
    renderSubmissionDetail(record);
    renderSubmissions();
  } else if (action === 'more') {
    revealedSubmissionId = revealedSubmissionId === record.id ? null : record.id;
    renderSubmissions();
  } else if (action === 'delete') {
    await deleteSubmission(record);
  }
});
elements.submissionList.addEventListener('pointerdown', (event) => {
  if (submissionBulkMode || event.button !== 0) return;
  const row = event.target.closest('[data-submission-id]');
  if (!row) return;
  submissionPointerStart = { id: row.dataset.submissionId, x: event.clientX, y: event.clientY };
});
elements.submissionList.addEventListener('pointerup', (event) => {
  if (!submissionPointerStart || submissionBulkMode) return;
  const row = event.target.closest('[data-submission-id]');
  const start = submissionPointerStart;
  submissionPointerStart = null;
  if (!row || row.dataset.submissionId !== start.id) return;
  const direction = classifySwipe({ dx: event.clientX - start.x, dy: event.clientY - start.y });
  if (!direction) return;
  revealedSubmissionId = direction === 'open' ? start.id : null;
  ignoreSubmissionClickUntil = Date.now() + 250;
  renderSubmissions();
});
elements.submissionList.addEventListener('pointercancel', () => { submissionPointerStart = null; });
elements.submissionPrev.addEventListener('click', () => changeSubmissionPage(-1));
elements.submissionNext.addEventListener('click', () => changeSubmissionPage(1));
document.addEventListener('click', (event) => {
  if (event.target.closest('#submission-menu, #submission-manage, [data-submission-id]')) return;
  if (!elements.submissionMenu.hidden) setSubmissionMenu(false);
  if (revealedSubmissionId && !submissionBulkMode) {
    revealedSubmissionId = null;
    renderSubmissions();
  }
});

renderState();
setCoachTab('lesson');
const modelConfig = createModelConfig({
  elements: {
    openButton: elements.modelSettingsButton, panel: elements.modelConfigPanel,
    baseUrl: elements.modelBaseUrl, model: elements.modelName, apiKey: elements.modelApiKey,
    keyStatus: elements.modelKeyStatus, error: elements.modelConfigError,
    cancelButton: elements.cancelModelConfig, saveButton: elements.saveModelConfig,
  },
  request: requestModelConfig,
  onUpdated: renderConfigStatus,
  showToast,
});
modelConfig.bind();
modelConfig.load().catch(() => {
  elements.status.textContent = '● 本地服务异常';
  elements.status.className = 'status missing';
});
loadSubmissions();
initializeEditor();
