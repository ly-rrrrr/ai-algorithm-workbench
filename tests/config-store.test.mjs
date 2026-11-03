import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { updateEnvText, createConfigStore, createMemoryConfigStore } from '../src/config-store.mjs';
import { loadConfig, validateEditableConfig } from '../src/config.mjs';

const current = loadConfig({ PORT: '4300', AI_BASE_URL: 'https://old.example', AI_MODEL: 'old', AI_API_KEY: 'old-secret-key' });
const editable = { baseUrl: 'https://new.example/v1', model: 'new-model', apiKey: 'new-secret-key' };

test('updateEnvText replaces only canonical keys and preserves unrelated content', () => {
  const source = '# keep me\n\nPORT=4301\nDEEPSEEK_API_KEY=legacy-key\nUNKNOWN=value\nAI_BASE_URL="https://old.example"\nAI_MODEL=old\nAI_API_KEY=old-key';
  const result = updateEnvText(source, editable);
  assert.match(result, /^# keep me\n\nPORT=4301\nDEEPSEEK_API_KEY=legacy-key\nUNKNOWN=value\nAI_BASE_URL="https:\/\/new\.example\/v1"\nAI_MODEL="new-model"\nAI_API_KEY="new-secret-key"\n$/);
  assert.equal(result.endsWith('\n\n'), false);
});

test('updateEnvText preserves CRLF and appends missing canonical keys', () => {
  const result = updateEnvText('PORT=4173\r\n# comment\r\n', editable);
  assert.equal(result, 'PORT=4173\r\n# comment\r\nAI_BASE_URL="https://new.example/v1"\r\nAI_MODEL="new-model"\r\nAI_API_KEY="new-secret-key"\r\n');
});

test('updateEnvText always emits one final newline, including for empty input', () => {
  const result = updateEnvText('', editable);
  assert.equal(result.endsWith('\n\n'), false);
  assert.equal(result.match(/\n/g).length, 3);
});

test('updateEnvText collapses trailing blank lines while preserving internal blanks', () => {
  const source = `# before\nAI_BASE_URL=old\n\nAI_MODEL=old\nAI_API_KEY=old\n\n\n`;
  const result = updateEnvText(source, editable);
  assert.equal(result, `# before\nAI_BASE_URL="https://new.example/v1"\n\nAI_MODEL="new-model"\nAI_API_KEY="new-secret-key"\n`);
});

test('file and memory updates preserve the stored API key when the submitted key is blank', async () => {
  const fileStore = createConfigStore({
    initialConfig: current,
    envPath: 'blank-key.env',
    fileOps: {
      readFile: async () => '',
      writeFile: async () => {},
      rename: async () => {},
      rm: async () => {},
    },
  });
  const memoryStore = createMemoryConfigStore(current);
  const blankKeyInput = { ...editable, apiKey: ' ' };
  await fileStore.update(blankKeyInput);
  await memoryStore.update(blankKeyInput);
  assert.equal(fileStore.get().apiKey, current.apiKey);
  assert.equal(memoryStore.get().apiKey, current.apiKey);
});

test('store changes its snapshot only after write and rename succeed', async () => {
  const calls = [];
  const store = createConfigStore({
    initialConfig: current,
    envPath: 'private.env',
    fileOps: {
      readFile: async () => 'AI_BASE_URL="https://old.example"\nAI_MODEL="old"\nAI_API_KEY="old-secret-key"\n',
      writeFile: async (...args) => { calls.push(['write', ...args]); },
      rename: async (...args) => { calls.push(['rename', ...args]); throw new Error('disk failure'); },
      rm: async (...args) => { calls.push(['rm', ...args]); },
    },
  });
  await assert.rejects(store.update(editable), error => error.message === '无法写入本机配置文件');
  assert.deepEqual(store.get(), current);
  assert.deepEqual(calls.map(call => call[0]), ['write', 'rename', 'rm']);
  assert.deepEqual(calls[0], ['write', `private.env.${process.pid}.tmp`, calls[0][2], { encoding: 'utf8', mode: 0o600 }]);
  assert.deepEqual(calls[1], ['rename', `private.env.${process.pid}.tmp`, 'private.env']);
  assert.deepEqual(calls[2], ['rm', `private.env.${process.pid}.tmp`, { force: true }]);
});

test('write and read failures preserve snapshot and expose only a safe error', async () => {
  for (const failure of ['readFile', 'writeFile']) {
    const fileOps = {
      readFile: async () => { if (failure === 'readFile') throw new Error('path-secret'); return ''; },
      writeFile: async () => { if (failure === 'writeFile') throw new Error('value-secret'); },
      rename: async () => {},
      rm: async () => { if (failure === 'writeFile') throw new Error('cleanup-secret'); },
    };
    const store = createConfigStore({ initialConfig: current, envPath: 'secret-path.env', fileOps });
    await assert.rejects(store.update(editable), error => {
      assert.equal(error.message, '无法写入本机配置文件');
      assert.equal(error.message.includes('secret'), false);
      return true;
    });
    assert.deepEqual(store.get(), current);
  }
});

test('write failure cleanup rejection does not replace the safe error', async () => {
  const store = createConfigStore({
    initialConfig: current,
    envPath: 'cleanup.env',
    fileOps: {
      readFile: async () => '',
      writeFile: async () => { throw new Error('write-secret'); },
      rename: async () => {},
      rm: async () => { throw new Error('cleanup-secret'); },
    },
  });
  await assert.rejects(store.update(editable), error => error.message === '无法写入本机配置文件');
  assert.deepEqual(store.get(), current);
});

test('write failure attempts exact temp file cleanup', async () => {
  const calls = [];
  const store = createConfigStore({
    initialConfig: current,
    envPath: 'write-failure.env',
    fileOps: {
      readFile: async () => '',
      writeFile: async (...args) => { calls.push(['write', ...args]); throw new Error('write-secret'); },
      rename: async () => {},
      rm: async (...args) => { calls.push(['rm', ...args]); },
    },
  });
  await assert.rejects(store.update(editable), error => error.message === '无法写入本机配置文件');
  assert.deepEqual(calls[0], ['write', `write-failure.env.${process.pid}.tmp`, calls[0][2], { encoding: 'utf8', mode: 0o600 }]);
  assert.deepEqual(calls[1], ['rm', `write-failure.env.${process.pid}.tmp`, { force: true }]);
});

test('snapshot stays old while rename is pending', async () => {
  let finishRename;
  const pendingRename = new Promise(resolve => { finishRename = resolve; });
  const store = createConfigStore({
    initialConfig: current,
    envPath: 'pending.env',
    fileOps: {
      readFile: async () => '',
      writeFile: async () => {},
      rename: async () => pendingRename,
      rm: async () => {},
    },
  });
  const pendingUpdate = store.update(editable);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(store.get(), current);
  finishRename();
  await pendingUpdate;
  assert.equal(store.get().model, editable.model);
});

test('validation runs before file access and the queue remains usable after failure', async () => {
  let reads = 0;
  let writes = 0;
  let shouldFail = true;
  const store = createConfigStore({
    initialConfig: current,
    envPath: 'recovery.env',
    fileOps: {
      readFile: async () => { reads += 1; return ''; },
      writeFile: async () => { writes += 1; if (shouldFail) throw new Error('failure'); },
      rename: async () => {},
      rm: async () => {},
    },
  });
  await assert.rejects(store.update({ ...editable, baseUrl: 'not a URL' }), { statusCode: 400, field: 'baseUrl' });
  assert.equal(reads, 0);
  await assert.rejects(store.update(editable), error => error.message === '无法写入本机配置文件');
  shouldFail = false;
  await store.update({ ...editable, model: 'recovered-model' });
  assert.equal(reads, 2);
  assert.equal(writes, 2);
  assert.equal(store.get().model, 'recovered-model');
});

test('real filesystem store saves twice over an existing env file and removes its temp file', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'config-store-'));
  const envPath = path.join(directory, '.env.local');
  try {
    const store = createConfigStore({ initialConfig: current, envPath });
    await store.update(editable);
    assert.deepEqual(store.get(), { ...current, ...validateEditableConfig(editable, current) });

    const secondInput = { baseUrl: 'https://second.example/v2', model: 'second-model', apiKey: ' ' };
    await store.update(secondInput);
    const expected = { ...current, ...validateEditableConfig(secondInput, store.get()) };
    const text = await readFile(envPath, 'utf8');
    assert.equal(text, `AI_BASE_URL="https://second.example/v2"\nAI_MODEL="second-model"\nAI_API_KEY="${editable.apiKey}"\n`);
    assert.deepEqual(store.get(), expected);
    assert.equal(store.get().apiKey, editable.apiKey);
    assert.equal((await readdir(directory)).includes(`.env.local.${process.pid}.tmp`), false);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('concurrent updates run in request order and final snapshot is the second update', async () => {
  const writes = [];
  let releaseFirst;
  const firstWrite = new Promise(resolve => { releaseFirst = resolve; });
  let writeCount = 0;
  const store = createConfigStore({
    initialConfig: current,
    envPath: 'ordered.env',
    fileOps: {
      readFile: async () => '',
      writeFile: async (_path, content) => {
        writeCount += 1;
        writes.push(content);
        if (writeCount === 1) await firstWrite;
      },
      rename: async () => {},
      rm: async () => {},
    },
  });
  const first = { ...editable, model: 'first-model' };
  const second = { ...editable, model: 'second-model' };
  const p1 = store.update(first);
  const p2 = store.update(second);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(writeCount, 1);
  releaseFirst();
  await Promise.all([p1, p2]);
  assert.equal(writes.length, 2);
  assert.deepEqual(store.get(), { ...current, ...validateEditableConfig(second, current) });
});

test('both stores return defensive snapshots and public values without API keys', async () => {
  const stores = [
    createMemoryConfigStore(current),
    createConfigStore({
      initialConfig: current,
      envPath: 'public.env',
      fileOps: { readFile: async () => '', writeFile: async () => {}, rename: async () => {}, rm: async () => {} },
    }),
  ];
  for (const store of stores) {
    const snapshot = store.get();
    snapshot.apiKey = 'mutated-secret';
    assert.equal(store.get().apiKey, current.apiKey);
    const publicValue = store.getPublic();
    assert.equal(JSON.stringify(publicValue).includes(current.apiKey), false);
    assert.deepEqual(publicValue, { baseUrl: current.baseUrl, model: current.model, configured: true });
  }
});

test('memory update succeeds asynchronously and invalid input rejects without mutation', async () => {
  const store = createMemoryConfigStore(current);
  const success = store.update({ ...editable, model: 'memory-model' });
  assert.equal(typeof success.then, 'function');
  await success;
  assert.equal(store.get().model, 'memory-model');
  const beforeInvalid = store.get();
  const failure = store.update({ ...editable, baseUrl: 'not a URL' });
  assert.equal(typeof failure.then, 'function');
  await assert.rejects(failure, { statusCode: 400, field: 'baseUrl' });
  assert.deepEqual(store.get(), beforeInvalid);
});
