import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createPythonRunner } from '../public/python-runner.mjs';

class FakeWorker {
  constructor() {
    this.listeners = new Map();
    this.messages = [];
    this.terminated = false;
  }

  addEventListener(type, listener) {
    this.listeners.set(type, listener);
  }

  removeEventListener(type, listener) {
    if (this.listeners.get(type) === listener) this.listeners.delete(type);
  }

  postMessage(message) {
    this.messages.push(message);
  }

  terminate() {
    this.terminated = true;
  }

  emit(type, payload) {
    this.listeners.get(type)?.(type === 'message' ? { data: payload } : payload);
  }
}

function setupRunner() {
  const workers = [];
  const timers = [];
  const runner = createPythonRunner({
    createWorker() {
      const worker = new FakeWorker();
      workers.push(worker);
      return worker;
    },
    setTimer(callback, milliseconds) {
      timers.push({ callback, milliseconds, cleared: false });
      return timers.length - 1;
    },
    clearTimer(id) {
      if (timers[id]) timers[id].cleared = true;
    },
    timeoutMs: 5000,
  });
  return { runner, workers, timers };
}

test('runner returns captured output and terminates the worker', async () => {
  const { runner, workers } = setupRunner();
  const resultPromise = runner.run({ code: 'print(input())', stdin: 'hello\n' });
  assert.deepEqual(workers[0].messages[0], {
    type: 'run',
    code: 'print(input())',
    stdin: 'hello\n',
  });

  workers[0].emit('message', { type: 'result', stdout: 'hello\n', stderr: '' });

  assert.deepEqual(await resultPromise, { status: 'success', stdout: 'hello\n', stderr: '' });
  assert.equal(workers[0].terminated, true);
  assert.equal(runner.isRunning(), false);
});

test('runner rejects a second run while one is active', async () => {
  const { runner } = setupRunner();
  const firstRun = runner.run({ code: 'while True: pass', stdin: '' });

  assert.deepEqual(await runner.run({ code: 'print(1)', stdin: '' }), { status: 'busy' });
  runner.stop();
  await firstRun;
});

test('runner reports worker execution errors', async () => {
  const { runner, workers } = setupRunner();
  const resultPromise = runner.run({ code: '1 / 0', stdin: '' });

  workers[0].emit('message', {
    type: 'result',
    stdout: '',
    stderr: '',
    error: 'ZeroDivisionError: division by zero',
  });

  assert.deepEqual(await resultPromise, {
    status: 'error',
    stdout: '',
    stderr: '',
    error: 'ZeroDivisionError: division by zero',
  });
});

test('debug run returns line trace without changing the normal run protocol', async () => {
  const { runner, workers } = setupRunner();
  const resultPromise = runner.debug({ code: 'value = 1\nprint(value)', stdin: '' });
  assert.deepEqual(workers[0].messages[0], {
    type: 'debug', code: 'value = 1\nprint(value)', stdin: '', watches: [], breakpoints: [],
  });
  workers[0].emit('message', {
    type: 'result', stdout: '1\n', stderr: '', error: '',
    trace: { frames: [{ line: 1, event: 'line', locals: [], globals: [] }], truncated: false },
  });
  assert.deepEqual(await resultPromise, {
    status: 'success', stdout: '1\n', stderr: '',
    trace: { frames: [{ line: 1, event: 'line', locals: [], globals: [] }], truncated: false },
  });
});

test('runner reports worker loading failures', async () => {
  const { runner, workers } = setupRunner();
  const resultPromise = runner.run({ code: 'print(1)', stdin: '' });

  workers[0].emit('error', { message: 'failed to load runtime' });

  assert.deepEqual(await resultPromise, {
    status: 'error',
    stdout: '',
    stderr: '',
    error: 'failed to load runtime',
  });
});

test('runner can stop an active execution', async () => {
  const { runner, workers } = setupRunner();
  const resultPromise = runner.run({ code: 'while True: pass', stdin: '' });

  assert.equal(runner.stop(), true);
  assert.deepEqual(await resultPromise, { status: 'stopped' });
  assert.equal(workers[0].terminated, true);
  assert.equal(runner.stop(), false);
});

test('runner terminates execution after the timeout', async () => {
  const { runner, workers, timers } = setupRunner();
  const resultPromise = runner.run({ code: 'while True: pass', stdin: '' });

  workers[0].emit('message', { type: 'status', status: 'running' });
  timers[1].callback();

  assert.deepEqual(await resultPromise, { status: 'timeout' });
  assert.equal(workers[0].terminated, true);
});

test('runner gives runtime loading a separate budget before execution timeout starts', async () => {
  const { runner, workers, timers } = setupRunner();
  const resultPromise = runner.run({ code: 'print(1)', stdin: '' });

  assert.equal(timers[0].milliseconds, 60_000);
  workers[0].emit('message', { type: 'status', status: 'running', version: '3' });
  assert.equal(timers[0].cleared, true);
  assert.equal(timers[1].milliseconds, 5000);

  workers[0].emit('message', { type: 'result', stdout: '1\n', stderr: '' });
  assert.deepEqual(await resultPromise, { status: 'success', stdout: '1\n', stderr: '' });
});

test('runBatch reuses one loaded worker for sequential cases', async () => {
  const { runner, workers } = setupRunner();
  const progress = [];
  const promise = runner.runBatch({
    code: 'print(input())',
    cases: [{ stdin: 'a' }, { stdin: 'b' }],
    onCase(result, index) { progress.push([result.status, index]); },
  });
  assert.equal(workers.length, 1);
  assert.equal(workers[0].messages[0].stdin, 'a');
  workers[0].emit('message', { type: 'status', status: 'running' });
  workers[0].emit('message', { type: 'result', stdout: 'a\n', stderr: '' });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(workers.length, 1);
  assert.equal(workers[0].messages[1].stdin, 'b');
  workers[0].emit('message', { type: 'status', status: 'running' });
  workers[0].emit('message', { type: 'result', stdout: 'b\n', stderr: '' });
  const result = await promise;
  assert.deepEqual(result.results.map((item) => item.stdout), ['a\n', 'b\n']);
  assert.deepEqual(progress, [['success', 0], ['success', 1]]);
  assert.equal(workers[0].terminated, true);
});

test('python worker uses a pinned Pyodide module and the runner protocol', async () => {
  const source = await readFile(new URL('../public/python-worker.mjs', import.meta.url), 'utf8');

  assert.match(source, /https:\/\/cdn\.jsdelivr\.net\/pyodide\/v314\.0\.7\/full\/pyodide\.mjs/);
  assert.match(source, /\['run', 'debug'\]\.includes\(request\.type\)/);
  assert.match(source, /type:\s*['"]result['"]/);
  assert.match(source, /stdout/);
  assert.match(source, /stderr/);
  assert.match(source, /debugWrapper/);
  assert.match(source, /sys\.settrace/);
});

