const MONACO_BASE_URL = 'https://cdn.jsdelivr.net/npm/monaco-editor@0.55.1/min/vs';
let monacoPromise;

function appendScript(src) {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.onload = resolve;
    script.onerror = () => reject(new Error('Monaco 编辑器资源加载失败'));
    document.head.append(script);
  });
}

export function loadMonacoFromCdn() {
  if (globalThis.monaco?.editor) return Promise.resolve(globalThis.monaco);
  if (monacoPromise) return monacoPromise;

  monacoPromise = (async () => {
    if (!globalThis.require?.config) {
      await appendScript(`${MONACO_BASE_URL}/loader.js`);
    }

    const workerSource = `
      self.MonacoEnvironment = { baseUrl: '${MONACO_BASE_URL}/' };
      importScripts('${MONACO_BASE_URL}/base/worker/workerMain.js');
    `;
    globalThis.MonacoEnvironment = {
      getWorkerUrl: () => `data:text/javascript;charset=utf-8,${encodeURIComponent(workerSource)}`,
    };
    globalThis.require.config({ paths: { vs: MONACO_BASE_URL } });

    return new Promise((resolve, reject) => {
      globalThis.require(['vs/editor/editor.main'], () => resolve(globalThis.monaco), reject);
    });
  })();

  return monacoPromise;
}

function createTextareaAdapter(textarea, host, initialValue) {
  let breakpoints = new Set();
  const breakpointListeners = new Set();
  textarea.value = initialValue;
  textarea.hidden = false;
  if (host) host.hidden = true;
  return {
    mode: 'fallback',
    getValue: () => textarea.value,
    setValue(value) { textarea.value = String(value); },
    onChange(callback) {
      const listener = () => callback(textarea.value);
      textarea.addEventListener('input', listener);
      return { dispose: () => textarea.removeEventListener('input', listener) };
    },
    highlightLine() {},
    highlightDebugLine() {},
    getBreakpoints: () => [...breakpoints].sort((a, b) => a - b),
    setBreakpoints(lines) {
      breakpoints = new Set(lines);
      breakpointListeners.forEach((callback) => callback([...breakpoints]));
    },
    onBreakpointsChange(callback) {
      breakpointListeners.add(callback);
      return { dispose: () => breakpointListeners.delete(callback) };
    },
    focus: () => textarea.focus(),
    dispose() {},
  };
}

export async function createCodeEditor({
  textarea,
  host,
  initialValue = '',
  loadMonaco = loadMonacoFromCdn,
  onFallback = () => {},
} = {}) {
  if (!textarea) throw new Error('缺少代码编辑器回退文本框');

  try {
    const monaco = await loadMonaco();
    const instance = monaco.editor.create(host, {
      value: String(initialValue),
      language: 'python',
      theme: 'vs',
      automaticLayout: true,
      fontFamily: 'Consolas, "SFMono-Regular", monospace',
      fontSize: 13,
      lineHeight: 22,
      lineNumbersMinChars: 3,
      glyphMargin: true,
      minimap: { enabled: false },
      padding: { top: 14, bottom: 14 },
      tabSize: 4,
      insertSpaces: true,
      detectIndentation: false,
      formatOnPaste: true,
      bracketPairColorization: { enabled: true },
      guides: { bracketPairs: true, indentation: true },
      scrollBeyondLastLine: false,
      smoothScrolling: true,
      wordWrap: 'off',
    });
    textarea.hidden = true;
    host.hidden = false;
    let decorations = [];
    let debugDecorations = [];
    let breakpointDecorations = [];
    let breakpoints = new Set();
    const breakpointListeners = new Set();
    const renderBreakpoints = () => {
      breakpointDecorations = instance.deltaDecorations(breakpointDecorations, [...breakpoints].map((lineNumber) => ({
        range: new monaco.Range(lineNumber, 1, lineNumber, 1),
        options: { isWholeLine: false, glyphMarginClassName: 'debug-breakpoint-glyph' },
      })));
    };
    instance.onMouseDown?.((event) => {
      const types = monaco.editor.MouseTargetType || {};
      if (![types.GUTTER_GLYPH_MARGIN, types.GUTTER_LINE_NUMBERS].includes(event.target.type)) return;
      const lineNumber = event.target.position?.lineNumber;
      if (!lineNumber) return;
      if (breakpoints.has(lineNumber)) breakpoints.delete(lineNumber);
      else breakpoints.add(lineNumber);
      renderBreakpoints();
      breakpointListeners.forEach((callback) => callback([...breakpoints].sort((a, b) => a - b)));
    });
    return {
      mode: 'monaco',
      getValue: () => instance.getValue(),
      setValue(value) { instance.setValue(String(value)); },
      onChange(callback) {
        return instance.onDidChangeModelContent(() => callback(instance.getValue()));
      },
      highlightLine(lineNumber) {
        decorations = instance.deltaDecorations(decorations, lineNumber ? [{
          range: new monaco.Range(lineNumber, 1, lineNumber, 1),
          options: { isWholeLine: true, className: 'lesson-editor-line' },
        }] : []);
        if (lineNumber) instance.revealLineInCenterIfOutsideViewport(lineNumber);
      },
      highlightDebugLine(lineNumber) {
        debugDecorations = instance.deltaDecorations(debugDecorations, lineNumber ? [{
          range: new monaco.Range(lineNumber, 1, lineNumber, 1),
          options: { isWholeLine: true, className: 'debug-editor-line' },
        }] : []);
        if (lineNumber) instance.revealLineInCenterIfOutsideViewport(lineNumber);
      },
      getBreakpoints: () => [...breakpoints].sort((a, b) => a - b),
      setBreakpoints(lines) {
        breakpoints = new Set(lines);
        renderBreakpoints();
        breakpointListeners.forEach((callback) => callback([...breakpoints].sort((a, b) => a - b)));
      },
      onBreakpointsChange(callback) {
        breakpointListeners.add(callback);
        return { dispose: () => breakpointListeners.delete(callback) };
      },
      focus: () => instance.focus(),
      dispose: () => instance.dispose(),
    };
  } catch (error) {
    onFallback(error);
    return createTextareaAdapter(textarea, host, String(initialValue));
  }
}

