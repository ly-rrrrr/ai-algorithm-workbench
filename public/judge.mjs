export function normalizeOutput(value) {
  return String(value ?? '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[\t ]+$/g, ''))
    .join('\n')
    .replace(/\n+$/g, '');
}

export function judgeCase(testCase, execution, durationMs = 0) {
  const base = {
    id: String(testCase.id),
    input: String(testCase.input ?? ''),
    expected: String(testCase.expected ?? ''),
    actual: String(execution?.stdout ?? ''),
    status: 'runtime_error',
    durationMs: Math.max(0, Math.round(durationMs)),
    error: String(execution?.error || execution?.stderr || ''),
  };

  if (execution?.status === 'success') {
    return {
      ...base,
      status: normalizeOutput(base.expected) === normalizeOutput(base.actual)
        ? 'accepted'
        : 'wrong_answer',
      error: String(execution.stderr || ''),
    };
  }
  if (execution?.status === 'timeout') return { ...base, status: 'timeout', error: '运行超时' };
  if (execution?.status === 'stopped' || execution?.status === 'cancelled') {
    return { ...base, status: 'cancelled', error: '评测已停止' };
  }
  return base;
}

const STATUS_PRIORITY = {
  accepted: 0,
  wrong_answer: 1,
  timeout: 2,
  runtime_error: 3,
  cancelled: 4,
};

export function summarizeSubmission(cases) {
  const total = cases.length;
  const passed = cases.filter((item) => item.status === 'accepted').length;
  if (!total) return { passed: 0, total: 0, passRate: 0, status: 'cancelled' };
  const status = cases.reduce((worst, item) => (
    STATUS_PRIORITY[item.status] > STATUS_PRIORITY[worst] ? item.status : worst
  ), 'accepted');
  return {
    passed,
    total,
    passRate: total ? Math.round((passed / total) * 100) : 0,
    status,
  };
}

export async function runCases(testCases, execute, {
  signal,
  onProgress = () => {},
  now = () => performance.now(),
} = {}) {
  const results = [];
  for (const testCase of testCases) {
    if (signal?.aborted) {
      const cancelled = judgeCase(testCase, { status: 'cancelled' }, 0);
      results.push(cancelled);
      onProgress(cancelled, results.length, testCases.length);
      continue;
    }
    const startedAt = now();
    let execution;
    try {
      execution = await execute(testCase);
    } catch (error) {
      execution = { status: 'error', error: error?.message || String(error) };
    }
    const result = judgeCase(testCase, execution, now() - startedAt);
    results.push(result);
    onProgress(result, results.length, testCases.length);
  }
  return { cases: results, summary: summarizeSubmission(results) };
}

