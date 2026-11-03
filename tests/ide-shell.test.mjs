import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('app wires the code editor and Python runner adapters', async () => {
  const source = await readFile(new URL('../public/app.mjs', import.meta.url), 'utf8');

  assert.match(source, /import\s*{\s*createCodeEditor\s*}\s*from\s*['"]\.\/code-editor\.mjs['"]/);
  assert.match(source, /import\s*{\s*createPythonRunner\s*}\s*from\s*['"]\.\/python-runner\.mjs['"]/);
  assert.match(source, /editor\.getValue\(\)/);
  assert.doesNotMatch(source, /elements\.code\.addEventListener\(['"]input['"]/);
});

test('page provides an editor host and stdin/output console controls', async () => {
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');

  for (const id of ['editor-host', 'runtime-status', 'stdin-input', 'run-output', 'stop-run-button']) {
    assert.match(html, new RegExp(`id=["']${id}["']`));
  }
});

const modelConfigIds = ['model-settings-button', 'model-config-panel', 'model-base-url', 'model-name', 'model-api-key', 'model-key-status', 'model-config-error', 'cancel-model-config', 'save-model-config'];

test('coach provides an inline model configuration panel with safe key input', async () => {
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  for (const id of modelConfigIds) assert.match(html, new RegExp(`id=["']${id}["']`));
  assert.match(html, /class="coach-title-actions"[\s\S]*?id="ai-status"[\s\S]*?id="model-settings-button"/);
  assert.match(html, /<\/header>\s*<section id="model-config-panel"[^>]*hidden[\s\S]*?<\/section>\s*<nav class="coach-tabs"/);
  assert.match(html, /模型连接设置/);
  assert.match(html, /id="model-settings-button"[^>]*disabled[^>]*aria-controls="model-config-panel"[^>]*aria-expanded="false"/);
  assert.match(html, /<input id="model-base-url"[^>]*type="url"[^>]*autocomplete="off"/);
  assert.match(html, /<input id="model-name"[^>]*type="text"[^>]*autocomplete="off"/);
  assert.match(html, /<input id="model-api-key"[^>]*type="password"[^>]*autocomplete="new-password"[^>]*spellcheck="false"[^>]*placeholder="留空则保留当前密钥"/);
  assert.match(html, /id="model-config-error"[^>]*role="alert"/);
  for (const id of ['model-settings-button', 'cancel-model-config', 'save-model-config']) {
    assert.match(html, new RegExp(`id="${id}"[^>]*type="button"`));
  }
  for (const id of ['context-status', 'lesson-panel', 'chat-panel', 'submissions-panel']) assert.match(html, new RegExp(`id="${id}"`));
});

test('model configuration integrates the controller and shared GET/PUT request adapter', async () => {
  const source = await readFile(new URL('../public/app.mjs', import.meta.url), 'utf8');
  const controller = await readFile(new URL('../public/model-config.mjs', import.meta.url), 'utf8');
  assert.match(source, /import\s*{\s*createModelConfig\s*}\s*from\s*['"]\.\/model-config\.mjs['"]/);
  for (const id of modelConfigIds) assert.match(source, new RegExp(`byId\\('${id}'\\)`));
  assert.match(source, /function renderConfigStatus\(config\)/);
  assert.match(source, /config\.configured \? `● \$\{config\.model\}` : '● 缺少密钥'/);
  assert.match(source, /config\.configured \? 'ready' : 'missing'/);
  assert.match(source, /async function requestModelConfig\(url, options\)[\s\S]*?await fetch\(url, options\)[\s\S]*?await response\.json\(\)[\s\S]*?if \(!response\.ok\) throw new Error\(payload\.error \|\| '模型配置更新失败'\)/);
  assert.equal((source.match(/createModelConfig\(\{/g) || []).length, 1);
  assert.match(source, /request: requestModelConfig,[\s\S]*?onUpdated: renderConfigStatus,[\s\S]*?showToast,/);
  assert.match(source, /modelConfig\.bind\(\);\s*modelConfig\.load\(\)\.catch\(/);
  assert.match(source, /● 本地服务异常/);
  assert.doesNotMatch(source, /loadConfigStatus/);
  assert.match(controller, /request\('\/api\/config'\)/);
  assert.match(controller, /request\('\/api\/config',\s*\{\s*method: 'PUT'/);
});

test('coach grid keeps optional configuration above tabs and the remaining-height panel', async () => {
  const css = await readFile(new URL('../public/styles.css', import.meta.url), 'utf8');
  assert.match(css, /\.coach\{grid-template-rows:auto auto auto minmax\(0,1fr\)\}/);
  for (const [selector, row] of [['coach-head', 1], ['model-config-panel', 2], ['coach-tabs', 3], ['coach-panel', 4]]) {
    assert.match(css, new RegExp(`\\.${selector}\\{[^}]*grid-row:${row}[;} ]`));
  }
  assert.match(css, /\.model-config-field input\{[^}]*min-height:36px/);
  assert.match(css, /\.model-config-field input:focus-visible\{/);
  assert.match(css, /@media\(max-width:760px\)\{[^\n]*\.model-config-actions\{[^}]*grid-template-columns:1fr 1fr/);
});

test('submission panel exposes 200-record management and pagination controls', async () => {
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  for (const id of [
    'submission-manage', 'submission-menu', 'submission-bulk-toolbar',
    'submission-pagination', 'submission-prev', 'submission-page-status', 'submission-next',
  ]) {
    assert.match(html, new RegExp(`id=["']${id}["']`));
  }
  assert.match(html, /最近 200 次提交/);
  assert.doesNotMatch(html, /最近 50 次提交/);
  assert.match(html, /id="submission-manage"[^>]*aria-expanded="false"[^>]*aria-controls="submission-menu"/);
  assert.match(html, /data-submission-command="clear-failed"/);
  assert.match(html, /data-bulk-command="toggle-page"/);
});

test('app integrates submission paging, batch deletion, and swipe decisions', async () => {
  const source = await readFile(new URL('../public/app.mjs', import.meta.url), 'utf8');
  assert.match(source, /from ['"]\.\/submission-history-state\.mjs['"]/);
  for (const helper of ['classifySwipe', 'pageRecords', 'pruneSelection', 'togglePageSelection', 'toggleSelected']) {
    assert.match(source, new RegExp(`\\b${helper}\\b`));
  }
  assert.match(source, /submissionStore\.deleteMany\(submissionSelection\)/);
  assert.match(source, /submissionStore\.clearFailed\(\)/);
  assert.match(source, /submissionStore\.delete\(record\.id\)/);
  assert.match(source, /deleteButton\.hidden = submissionBulkMode \|\| revealedSubmissionId !== record\.id/);
  assert.match(source, /确定删除已选的 \$\{submissionSelection\.size\} 条提交记录吗/);
  assert.match(source, /确定删除 \$\{failedCount\} 条失败记录并保留成功记录吗/);
});

test('chat exposes context transparency and structured markdown rendering', async () => {
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  const source = await readFile(new URL('../public/app.mjs', import.meta.url), 'utf8');
  assert.match(html, /id="chat-context-summary"/);
  assert.match(source, /from ['"]\.\/chat-context\.mjs['"]/);
  assert.match(source, /from ['"]\.\/markdown-renderer\.mjs['"]/);
  assert.match(source, /buildProblemContext\(pack\)/);
  assert.match(source, /renderMarkdown\(content, message\.content/);
});

test('page exposes multi-problem navigation, upload, and isolated chat session controls', async () => {
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  const source = await readFile(new URL('../public/app.mjs', import.meta.url), 'utf8');
  for (const id of [
    'upload-problem-button', 'problem-import-dialog', 'problem-import-text',
    'problem-image-drop', 'problem-image-preview', 'problem-image-input',
    'submit-problem-import', 'new-chat', 'chat-session-title',
  ]) {
    assert.match(html, new RegExp(`id=["']${id}["']`));
  }
  assert.match(source, /listProblems\(training, topicName\)/);
  assert.match(source, /selectProblem\(training, problemButton\.dataset\.problemId\)/);
  assert.match(source, /activateConversation\(state, training\.currentPack\.id\)/);
  assert.match(source, /fetch\('\/api\/problems\/import'/);
  assert.match(source, /clipboardData\?\.items/);
  assert.match(source, /imageDataUrl: importedProblemImage/);
});

test('debug layout keeps editor, debugger, and console in stable in-flow rows', async () => {
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  const css = await readFile(new URL('../public/styles.css', import.meta.url), 'utf8');
  const source = await readFile(new URL('../public/app.mjs', import.meta.url), 'utf8');
  assert.match(css, /\.practice\.debug-mode \.editor-card\{min-height:620px\}/);
  assert.match(css, /grid-template-rows:minmax\(120px,var\(--debug-editor-height,195px\)\) 7px minmax\(160px,var\(--debug-panel-height,260px\)\) 7px minmax\(100px,1fr\)/);
  assert.match(css, /\.ide-body\.debug-open \.debug-panel\{position:static/);
  assert.match(css, /\.debug-resizer\{display:none/);
  assert.match(html, /id="debug-editor-resizer"/);
  assert.match(html, /id="debug-console-resizer"/);
  assert.match(html, /id="problem-editor-resizer"/);
  assert.match(source, /function beginDebugResize\(kind, event\)/);
  assert.match(source, /function beginPracticeResize\(event\)/);
  assert.match(css, /\.ide-body:not\(\.debug-open\).*--normal-console-height/);
  assert.match(css, /\.practice-resizer\{position:relative/);
  assert.match(source, /elements\.practice\.classList\.add\('debug-mode'\)/);
  assert.match(source, /elements\.practice\.classList\.remove\('debug-mode'\)/);
});

test('topic library exposes completion status and quick filters', async () => {
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  const source = await readFile(new URL('../public/app.mjs', import.meta.url), 'utf8');
  const css = await readFile(new URL('../public/styles.css', import.meta.url), 'utf8');
  assert.match(html, /id="problem-status-filters"/);
  assert.match(html, /data-problem-status="pending"/);
  assert.match(html, /data-problem-status="completed"/);
  assert.match(source, /completedProblemIds/);
  assert.match(source, /summary\?\.status === 'accepted'/);
  assert.match(css, /\.problem-status-dot\.pending\{background:#eab308\}/);
  assert.match(css, /\.problem-status-dot\.completed\{background:#16a34a\}/);
});
