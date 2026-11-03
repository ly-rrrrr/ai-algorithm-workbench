export function createPythonRunner({
  createWorker = () => new Worker('/python-worker.mjs', { type: 'module' }),
  timeoutMs = 5000,
  loadTimeoutMs = 60_000,
  setTimer = setTimeout,
  clearTimer = clearTimeout,
} = {}) {
  let active = null;

  function isRunning() {
    return Boolean(active);
  }

  function settle(result) {
    if (!active) return;
    const current = active;
    active = null;
    if (current.timer !== null) clearTimer(current.timer);
    current.worker.removeEventListener('message', current.onMessage);
    current.worker.removeEventListener('error', current.onError);
    current.worker.terminate();
    current.resolve(result);
  }

  async function execute({ type = 'run', code = '', stdin = '', watches = [], breakpoints = [], onStatus = () => {} } = {}) {
    if (active) return { status: 'busy' };

    const worker = createWorker();
    return new Promise((resolve) => {
      const onMessage = (event) => {
        const data = event.data || {};
        if (data.type === 'status') {
          if (data.status === 'running' && active && !active.executionTimerStarted) {
            clearTimer(active.timer);
            active.executionTimerStarted = true;
            active.timer = setTimer(() => settle({ status: 'timeout' }), timeoutMs);
          }
          onStatus(data.status, data);
          return;
        }
        if (data.type !== 'result') return;
        const output = {
          stdout: String(data.stdout || ''),
          stderr: String(data.stderr || ''),
        };
        const trace = data.trace && typeof data.trace === 'object' ? { trace: data.trace } : {};
        settle(data.error
          ? { status: 'error', ...output, ...trace, error: String(data.error) }
          : { status: 'success', ...output, ...trace });
      };
      const onError = (event) => settle({
        status: 'error',
        stdout: '',
        stderr: '',
        error: String(event?.message || 'Python 运行环境加载失败'),
      });
      active = {
        worker,
        resolve,
        onMessage,
        onError,
        executionTimerStarted: false,
        timer: null,
      };
      active.timer = setTimer(() => settle({
        status: 'error',
        stdout: '',
        stderr: '',
        error: 'Python 运行环境加载超时，请检查网络后重试。',
      }), loadTimeoutMs);
      worker.addEventListener('message', onMessage);
      worker.addEventListener('error', onError);
      worker.postMessage({ type, code: String(code), stdin: String(stdin), ...(type === 'debug' ? { watches, breakpoints } : {}) });
    });
  }

  function run(options = {}) {
    return execute({ ...options, type: 'run' });
  }

  function debug(options = {}) {
    const watches = Array.isArray(options.watches) ? options.watches.map(String).filter(Boolean).slice(0, 20) : [];
    const breakpoints = Array.isArray(options.breakpoints)
      ? [...new Set(options.breakpoints.map(Number).filter((line) => Number.isInteger(line) && line > 0))]
      : [];
    return execute({ ...options, type: 'debug', watches, breakpoints });
  }

  function stop() {
    if (!active) return false;
    if (active.kind === 'batch') {
      active.stop();
      return true;
    }
    settle({ status: 'stopped' });
    return true;
  }

  async function runBatch({ code = '', cases = [], onCase = () => {}, onStatus = () => {} } = {}) {
    if (active) return { status: 'busy', results: [] };
    let worker = createWorker();
    let workerUsable = true;
    let stopped = false;
    let finishCurrent = null;
    const batch = {
      kind: 'batch',
      worker,
      stop() {
        stopped = true;
        if (finishCurrent) finishCurrent({ status: 'stopped' }, true);
        else {
          worker.terminate();
          workerUsable = false;
        }
      },
    };
    active = batch;

    function execute(stdin) {
      return new Promise((resolve) => {
        let timer = setTimer(() => finish({ status: 'error', stdout: '', stderr: '', error: 'Python 运行环境加载超时，请检查网络后重试。' }, true), loadTimeoutMs);
        let executionTimerStarted = false;
        const finish = (result, terminate = false) => {
          clearTimer(timer);
          worker.removeEventListener('message', onMessage);
          worker.removeEventListener('error', onError);
          if (terminate) {
            worker.terminate();
            workerUsable = false;
          }
          finishCurrent = null;
          resolve(result);
        };
        finishCurrent = finish;
        const onMessage = (event) => {
          const data = event.data || {};
          if (data.type === 'status') {
            if (data.status === 'running' && !executionTimerStarted) {
              clearTimer(timer);
              executionTimerStarted = true;
              timer = setTimer(() => finish({ status: 'timeout' }, true), timeoutMs);
            }
            onStatus(data.status, data);
            return;
          }
          if (data.type !== 'result') return;
          const output = { stdout: String(data.stdout || ''), stderr: String(data.stderr || '') };
          finish(data.error ? { status: 'error', ...output, error: String(data.error) } : { status: 'success', ...output });
        };
        const onError = (event) => finish({
          status: 'error', stdout: '', stderr: '', error: String(event?.message || 'Python 运行环境加载失败'),
        }, true);
        worker.addEventListener('message', onMessage);
        worker.addEventListener('error', onError);
        worker.postMessage({ type: 'run', code: String(code), stdin: String(stdin || '') });
      });
    }

    const results = [];
    try {
      for (let index = 0; index < cases.length; index += 1) {
        if (stopped) {
          const cancelled = { status: 'cancelled' };
          results.push(cancelled);
          onCase(cancelled, index, cases.length);
          continue;
        }
        const result = await execute(cases[index].stdin);
        results.push(result);
        onCase(result, index, cases.length);
        if (!workerUsable) {
          worker = createWorker();
          workerUsable = true;
          batch.worker = worker;
        }
      }
      return { status: stopped ? 'stopped' : 'complete', results };
    } finally {
      if (workerUsable) worker.terminate();
      active = null;
      finishCurrent = null;
    }
  }

  return { run, debug, runBatch, stop, isRunning };
}

