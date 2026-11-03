import { loadPyodide } from 'https://cdn.jsdelivr.net/pyodide/v314.0.7/full/pyodide.mjs';

const pyodideReady = loadPyodide();

const executionWrapper = String.raw`
import io
import sys
import traceback

_acm_stdout_buffer = io.StringIO()
_acm_stderr_buffer = io.StringIO()
_acm_old_stdin, _acm_old_stdout, _acm_old_stderr = sys.stdin, sys.stdout, sys.stderr
_acm_error_text = ""

try:
    sys.stdin = io.StringIO(_acm_stdin_text)
    sys.stdout = _acm_stdout_buffer
    sys.stderr = _acm_stderr_buffer
    exec(compile(_acm_source_text, "solution.py", "exec"), {"__name__": "__main__"})
except BaseException:
    _acm_error_text = traceback.format_exc()
finally:
    sys.stdin, sys.stdout, sys.stderr = _acm_old_stdin, _acm_old_stdout, _acm_old_stderr
    _acm_stdout_text = _acm_stdout_buffer.getvalue()
    _acm_stderr_text = _acm_stderr_buffer.getvalue()
`;

const debugWrapper = String.raw`
import io
import json
import sys
import traceback

_acm_stdout_buffer = io.StringIO()
_acm_stderr_buffer = io.StringIO()
_acm_old_stdin, _acm_old_stdout, _acm_old_stderr = sys.stdin, sys.stdout, sys.stderr
_acm_error_text = ""
_acm_trace = []
_acm_trace_truncated = False
_acm_extra_breakpoint_frames = 0
_acm_breakpoint_counts = {}
_acm_breakpoint_lines = set(_acm_breakpoints)

def _acm_safe_value(value):
    try:
        text = repr(value)
    except BaseException as error:
        text = "<repr failed: " + type(error).__name__ + ">"
    if len(text) > 500:
        text = text[:497] + "..."
    return {"type": type(value).__name__, "value": text}

def _acm_snapshot(values):
    result = []
    for name, value in sorted(values.items(), key=lambda item: str(item[0])):
        if str(name).startswith("__"):
            continue
        item = _acm_safe_value(value)
        item["name"] = str(name)
        result.append(item)
    return result

def _acm_tracer(frame, event, arg):
    global _acm_trace_truncated, _acm_extra_breakpoint_frames
    if frame.f_code.co_filename != "solution.py":
        return _acm_tracer
    if event not in ("call", "line", "return", "exception"):
        return _acm_tracer
    if event == "call" and frame.f_code.co_name == "<module>":
        return _acm_tracer
    if len(_acm_trace) >= 2000:
        _acm_trace_truncated = True
        line_hits = _acm_breakpoint_counts.get(frame.f_lineno, 0)
        if not (event == "line" and frame.f_lineno in _acm_breakpoint_lines and line_hits < 100 and _acm_extra_breakpoint_frames < 500):
            return _acm_tracer
        _acm_breakpoint_counts[frame.f_lineno] = line_hits + 1
        _acm_extra_breakpoint_frames += 1
    local_values = _acm_snapshot(frame.f_locals)
    local_names = {item["name"] for item in local_values}
    global_values = [item for item in _acm_snapshot(frame.f_globals) if item["name"] not in local_names]
    watches = []
    for expression in _acm_watch_expressions:
        try:
            item = _acm_safe_value(eval(expression, frame.f_globals, frame.f_locals))
        except BaseException as error:
            item = {"type": "error", "value": type(error).__name__ + ": " + str(error)}
        item["name"] = expression
        watches.append(item)
    detail = ""
    if event == "exception" and arg:
        detail = getattr(arg[0], "__name__", str(arg[0])) + ": " + str(arg[1])
    _acm_trace.append({
        "line": frame.f_lineno,
        "event": event,
        "function": frame.f_code.co_name,
        "locals": local_values,
        "globals": global_values,
        "watches": watches,
        "stdout": _acm_stdout_buffer.getvalue(),
        "detail": detail,
    })
    return _acm_tracer

try:
    sys.stdin = io.StringIO(_acm_stdin_text)
    sys.stdout = _acm_stdout_buffer
    sys.stderr = _acm_stderr_buffer
    _acm_compiled = compile(_acm_source_text, "solution.py", "exec")
    _acm_scope = {"__name__": "__main__"}
    sys.settrace(_acm_tracer)
    exec(_acm_compiled, _acm_scope)
except BaseException:
    _acm_error_text = traceback.format_exc()
finally:
    sys.settrace(None)
    sys.stdin, sys.stdout, sys.stderr = _acm_old_stdin, _acm_old_stdout, _acm_old_stderr
    _acm_stdout_text = _acm_stdout_buffer.getvalue()
    _acm_stderr_text = _acm_stderr_buffer.getvalue()
    _acm_trace_json = json.dumps({"frames": _acm_trace, "truncated": _acm_trace_truncated})
`;

self.addEventListener('message', async (event) => {
  const request = event.data || {};
  if (!['run', 'debug'].includes(request.type)) return;

  self.postMessage({ type: 'status', status: 'loading' });

  try {
    const pyodide = await pyodideReady;
    self.postMessage({ type: 'status', status: 'running', version: pyodide.version });
    pyodide.globals.set('_acm_source_text', String(request.code || ''));
    pyodide.globals.set('_acm_stdin_text', String(request.stdin || ''));
    if (request.type === 'debug') {
      pyodide.globals.set('_acm_watch_expressions', Array.isArray(request.watches) ? request.watches : []);
      pyodide.globals.set('_acm_breakpoints', Array.isArray(request.breakpoints) ? request.breakpoints : []);
      await pyodide.runPythonAsync(debugWrapper);
    } else {
      await pyodide.runPythonAsync(executionWrapper);
    }

    self.postMessage({
      type: 'result',
      stdout: String(pyodide.globals.get('_acm_stdout_text') || ''),
      stderr: String(pyodide.globals.get('_acm_stderr_text') || ''),
      error: String(pyodide.globals.get('_acm_error_text') || ''),
      trace: request.type === 'debug'
        ? JSON.parse(String(pyodide.globals.get('_acm_trace_json') || '{"frames":[]}'))
        : undefined,
    });
  } catch (error) {
    self.postMessage({
      type: 'result',
      stdout: '',
      stderr: '',
      error: String(error?.message || error || 'Python 执行失败'),
    });
  }
});

