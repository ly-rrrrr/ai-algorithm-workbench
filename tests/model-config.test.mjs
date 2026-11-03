import test from 'node:test';
import assert from 'node:assert/strict';
import { createModelConfig } from '../public/model-config.mjs';

function setup(request = async () => ({ baseUrl: 'https://api.example/v1', model: 'model-a', configured: true })) {
  const calls = [];
  const elements = Object.fromEntries(['openButton', 'panel', 'baseUrl', 'model', 'apiKey', 'keyStatus', 'error', 'cancelButton', 'saveButton'].map((key) => [key, { value: '', textContent: '', hidden: key === 'panel', disabled: false, listeners: {}, attributes: {}, focusCount: 0, focusDisabled: [], addEventListener(type, fn) { this.listeners[type] = fn; }, setAttribute(name, value) { this.attributes[name] = String(value); }, getAttribute(name) { return this.attributes[name] ?? null; }, focus() { this.focused = true; this.focusCount += 1; this.focusDisabled.push(this.disabled); } }]));
  const updates = [];
  const toasts = [];
  const controller = createModelConfig({ elements, request: async (...args) => { calls.push(args); return request(...args); }, onUpdated: (value) => updates.push(value), showToast: (value) => toasts.push(value) });
  return { controller, elements, calls, updates, toasts };
}

test('load applies only public config and never copies a returned key into the secret field', async () => {
  const { controller, elements, calls, updates } = setup(async () => ({ baseUrl: 'https://x/v1', model: 'm', configured: true, apiKey: 'must-ignore' }));
  elements.apiKey.value = 'autofilled-secret';
  const config = await controller.load();
  assert.deepEqual(config, { baseUrl: 'https://x/v1', model: 'm', configured: true });
  assert.equal(Object.hasOwn(config, 'apiKey'), false);
  assert.deepEqual(calls, [['/api/config']]);
  assert.equal(elements.baseUrl.value, 'https://x/v1');
  assert.equal(elements.model.value, 'm');
  assert.equal(elements.apiKey.value, '');
  assert.equal(elements.keyStatus.textContent, '已配置密钥');
  assert.deepEqual(updates, [config]);
  for (const update of updates) {
    assert.deepEqual(update, { baseUrl: 'https://x/v1', model: 'm', configured: true });
    assert.equal(Object.hasOwn(update, 'apiKey'), false);
  }
  const absent = setup(async () => ({ baseUrl: 'u', model: 'n', configured: false }));
  await absent.controller.load();
  assert.equal(absent.elements.keyStatus.textContent, '尚未配置密钥');
});

test('open and close restore current public values and clear secret/error', async () => {
  const { controller, elements } = setup();
  await controller.load();
  controller.open();
  assert.equal(elements.panel.hidden, false);
  assert.equal(elements.baseUrl.value, 'https://api.example/v1');
  assert.equal(elements.model.value, 'model-a');
  assert.equal(elements.apiKey.value, '');
  assert.equal(elements.error.textContent, '');
  assert.equal(elements.baseUrl.focused, true);
  assert.equal(elements.openButton.getAttribute('aria-expanded'), 'true');
  elements.baseUrl.value = 'unsaved'; elements.model.value = 'unsaved'; elements.apiKey.value = 'secret'; elements.error.textContent = 'oops';
  controller.close();
  assert.equal(elements.panel.hidden, true);
  assert.equal(elements.baseUrl.value, 'https://api.example/v1');
  assert.equal(elements.model.value, 'model-a');
  assert.equal(elements.apiKey.value, '');
  assert.equal(elements.error.textContent, '');
  assert.equal(elements.openButton.getAttribute('aria-expanded'), 'false');
  assert.equal(elements.openButton.focusCount, 1);
  assert.deepEqual(elements.openButton.focusDisabled, [false]);
});

test('successful save sends exact JSON config, supports blank key, updates and closes', async () => {
  let resolveRequest;
  const { controller, elements, calls, updates, toasts } = setup((...args) => { if (args.length > 1) return new Promise((resolve) => { resolveRequest = resolve; }); return { baseUrl: 'old', model: 'old', configured: false }; });
  await controller.load(); controller.open();
  elements.baseUrl.value = 'new-url'; elements.model.value = 'new-model'; elements.apiKey.value = '';
  const pending = controller.save();
  assert.deepEqual(calls[1], ['/api/config', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ baseUrl: 'new-url', model: 'new-model', apiKey: '' }) }]);
  assert.equal(elements.saveButton.disabled, true); assert.equal(elements.saveButton.textContent, '正在更新…');
  resolveRequest({ baseUrl: 'new-url', model: 'new-model', configured: false, message: '完成', apiKey: 'ignored' });
  const result = await pending;
  const expectedPublic = { baseUrl: 'new-url', model: 'new-model', configured: false, message: '完成' };
  assert.deepEqual(result, expectedPublic);
  assert.equal(Object.hasOwn(result, 'apiKey'), false);
  assert.equal(elements.baseUrl.value, 'new-url'); assert.equal(elements.model.value, 'new-model');
  assert.equal(elements.apiKey.value, ''); assert.equal(elements.panel.hidden, true);
  assert.deepEqual(updates, [{ baseUrl: 'old', model: 'old', configured: false }, expectedPublic]);
  assert.equal(Object.hasOwn(updates[1], 'apiKey'), false);
  assert.deepEqual(toasts, ['完成']);
  assert.equal(elements.saveButton.disabled, false);
  assert.equal(elements.saveButton.textContent, '保存');
  assert.equal(elements.openButton.getAttribute('aria-expanded'), 'false');
  assert.equal(elements.openButton.focusCount, 1);
  assert.deepEqual(elements.openButton.focusDisabled, [false]);
});

for (const outcome of ['success', 'failure']) {
  test(`pending initial GET prevents opening and re-enables settings after ${outcome}`, async () => {
    let settle;
    const { controller, elements } = setup(() => new Promise((resolve, reject) => { settle = outcome === 'success' ? resolve : reject; }));
    assert.equal(elements.openButton.disabled, true);
    const pending = controller.load();
    controller.open();
    assert.equal(elements.panel.hidden, true);
    assert.equal(elements.baseUrl.focusCount, 0);
    assert.equal(elements.openButton.disabled, true);
    if (outcome === 'success') {
      settle({ baseUrl: 'loaded', model: 'loaded', configured: true });
      await pending;
    } else {
      settle(new Error('offline'));
      await assert.rejects(pending, /offline/);
    }
    assert.equal(elements.openButton.disabled, false);
    controller.open();
    assert.equal(elements.panel.hidden, false);
  });
}

for (const outcome of ['success', 'failure']) {
  test(`late GET ${outcome} cannot overwrite a newer successful save or subsequent draft`, async () => {
    let settleGet;
    const saved = { baseUrl: 'saved-url', model: 'saved-model', configured: true };
    const { controller, elements, updates } = setup((url, options) => options ? saved : new Promise((resolve, reject) => { settleGet = outcome === 'success' ? resolve : reject; }));
    const loading = controller.load();
    elements.baseUrl.value = saved.baseUrl; elements.model.value = saved.model;
    assert.deepEqual(await controller.save(), saved);
    assert.equal(elements.openButton.disabled, true);
    assert.equal(elements.openButton.focusCount, 0);
    elements.baseUrl.value = 'later-draft'; elements.apiKey.value = 'later-secret';
    settleGet(outcome === 'success' ? { baseUrl: 'obsolete', model: 'obsolete', configured: false } : new Error('obsolete failure'));
    assert.deepEqual(await loading, saved);
    assert.deepEqual(updates, [saved]);
    assert.equal(elements.baseUrl.value, 'later-draft');
    assert.equal(elements.apiKey.value, 'later-secret');
    assert.equal(elements.error.textContent, '');
    assert.equal(elements.openButton.disabled, false);
    assert.equal(elements.openButton.focusCount, 1);
    assert.deepEqual(elements.openButton.focusDisabled, [false]);
  });
}

test('failed save retains typed fields and key, reports safe error, and does not notify', async () => {
  const { controller, elements, updates, toasts } = setup(async (...args) => { if (args.length > 1) throw new Error('server unavailable'); return { baseUrl: 'old', model: 'old', configured: false }; });
  await controller.load(); controller.open();
  Object.assign(elements.baseUrl, { value: 'typed-url' }); Object.assign(elements.model, { value: 'typed-model' }); Object.assign(elements.apiKey, { value: 'typed-key' });
  assert.equal(await controller.save(), null);
  assert.equal(elements.baseUrl.value, 'typed-url'); assert.equal(elements.model.value, 'typed-model'); assert.equal(elements.apiKey.value, 'typed-key');
  assert.equal(elements.panel.hidden, false); assert.equal(elements.error.textContent, 'server unavailable');
  assert.equal(elements.saveButton.disabled, false); assert.equal(elements.saveButton.textContent, '保存');
  assert.equal(updates.length, 1); assert.deepEqual(toasts, []);
});

test('load failure displays error and rethrows', async () => {
  const { controller, elements } = setup(async () => { throw new Error('offline'); });
  await assert.rejects(controller.load(), /offline/);
  assert.equal(elements.error.textContent, 'offline');
});

test('bind wires open, cancel and save; save prevents default and completes request', async () => {
  const { controller, elements, calls, updates, toasts } = setup(async (...args) => args.length > 1
    ? { baseUrl: 'saved-url', model: 'saved-model', configured: true, message: 'saved' }
    : { baseUrl: 'old-url', model: 'old-model', configured: false });
  controller.bind();
  await controller.load();
  await elements.openButton.listeners.click();
  assert.equal(elements.panel.hidden, false);
  elements.baseUrl.value = 'saved-url'; elements.model.value = 'saved-model'; elements.apiKey.value = 'secret';
  let prevented = false;
  await elements.saveButton.listeners.click({ preventDefault() { prevented = true; } });
  assert.equal(prevented, true);
  assert.deepEqual(calls[1], ['/api/config', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ baseUrl: 'saved-url', model: 'saved-model', apiKey: 'secret' }) }]);
  assert.deepEqual(updates[1], { baseUrl: 'saved-url', model: 'saved-model', configured: true, message: 'saved' });
  assert.equal(elements.panel.hidden, true); assert.equal(elements.apiKey.value, '');
  assert.deepEqual(toasts, ['saved']);
  elements.cancelButton.listeners.click();
  assert.equal(elements.panel.hidden, true);
});

test('pending save locks controls and user open/close cannot discard draft before success', async () => {
  let resolveRequest;
  const { controller, elements } = setup((...args) => args.length > 1
    ? new Promise((resolve) => { resolveRequest = resolve; })
    : { baseUrl: 'old', model: 'old', configured: false });
  await controller.load(); controller.open();
  Object.assign(elements.baseUrl, { value: 'draft-url' }); Object.assign(elements.model, { value: 'draft-model' }); Object.assign(elements.apiKey, { value: 'draft-key' });
  const pending = controller.save();
  for (const control of [elements.openButton, elements.cancelButton, elements.saveButton, elements.baseUrl, elements.model, elements.apiKey]) assert.equal(control.disabled, true);
  controller.close(); controller.open();
  assert.equal(elements.panel.hidden, false);
  assert.equal(elements.baseUrl.value, 'draft-url'); assert.equal(elements.model.value, 'draft-model'); assert.equal(elements.apiKey.value, 'draft-key');
  resolveRequest({ baseUrl: 'new-url', model: 'new-model', configured: true });
  await pending;
  assert.equal(elements.panel.hidden, true); assert.equal(elements.baseUrl.value, 'new-url'); assert.equal(elements.model.value, 'new-model');
  assert.equal(elements.apiKey.value, '');
  for (const control of [elements.openButton, elements.cancelButton, elements.saveButton, elements.baseUrl, elements.model, elements.apiKey]) assert.equal(control.disabled, false);
});

test('rejected pending save keeps the original draft visible and unlocks controls', async () => {
  let rejectRequest;
  const { controller, elements } = setup((...args) => args.length > 1
    ? new Promise((_, reject) => { rejectRequest = reject; })
    : { baseUrl: 'old', model: 'old', configured: false });
  await controller.load(); controller.open();
  Object.assign(elements.baseUrl, { value: 'draft-url' }); Object.assign(elements.model, { value: 'draft-model' }); Object.assign(elements.apiKey, { value: 'draft-key' });
  const pending = controller.save(); controller.close(); controller.open();
  rejectRequest(new Error('temporarily unavailable'));
  await pending;
  assert.equal(elements.panel.hidden, false);
  assert.equal(elements.baseUrl.value, 'draft-url'); assert.equal(elements.model.value, 'draft-model'); assert.equal(elements.apiKey.value, 'draft-key');
  assert.equal(elements.error.textContent, 'temporarily unavailable');
  for (const control of [elements.openButton, elements.cancelButton, elements.saveButton, elements.baseUrl, elements.model, elements.apiKey]) assert.equal(control.disabled, false);
});

test('duplicate save while a PUT is pending returns null without another request', async () => {
  let resolveRequest;
  let putCount = 0;
  const { controller } = setup((...args) => args.length > 1
    ? (putCount += 1, new Promise((resolve) => { resolveRequest = resolve; }))
    : { baseUrl: 'old', model: 'old', configured: false });
  await controller.load(); controller.open();
  const first = controller.save();
  assert.equal(await controller.save(), null);
  assert.equal(putCount, 1);
  resolveRequest({ baseUrl: 'new', model: 'new', configured: true });
  await first;
  assert.equal(putCount, 1);
});
