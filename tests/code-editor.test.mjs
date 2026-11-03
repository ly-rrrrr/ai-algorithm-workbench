import test from 'node:test';
import assert from 'node:assert/strict';
import { createCodeEditor } from '../public/code-editor.mjs';

class FakeTextarea {
  constructor() {
    this.value = '';
    this.hidden = false;
    this.listeners = new Map();
  }

  addEventListener(type, listener) {
    this.listeners.set(type, listener);
  }

  removeEventListener(type, listener) {
    if (this.listeners.get(type) === listener) this.listeners.delete(type);
  }

  dispatch(type) {
    this.listeners.get(type)?.();
  }

  focus() {}
}

test('editor falls back to a working textarea when Monaco cannot load', async () => {
  const textarea = new FakeTextarea();
  const host = { hidden: false };
  const editor = await createCodeEditor({
    textarea,
    host,
    initialValue: 'print(1)',
    loadMonaco: async () => { throw new Error('offline'); },
  });

  assert.equal(editor.mode, 'fallback');
  assert.equal(editor.getValue(), 'print(1)');
  assert.equal(host.hidden, true);
  assert.equal(textarea.hidden, false);

  let changedTo = '';
  editor.onChange((value) => { changedTo = value; });
  textarea.value = 'print(2)';
  textarea.dispatch('input');
  assert.equal(changedTo, 'print(2)');

  editor.setValue('print(3)');
  assert.equal(editor.getValue(), 'print(3)');

  let breakpoints = [];
  editor.onBreakpointsChange((lines) => { breakpoints = lines; });
  editor.setBreakpoints([2, 5]);
  assert.deepEqual(editor.getBreakpoints(), [2, 5]);
  assert.deepEqual(breakpoints, [2, 5]);
});

test('editor exposes Monaco through the same value interface', async () => {
  const textarea = new FakeTextarea();
  const host = { hidden: true };
  let value = '';
  let changeListener = () => {};
  const fakeEditor = {
    getValue: () => value,
    setValue: (nextValue) => { value = nextValue; },
    onDidChangeModelContent(listener) {
      changeListener = listener;
      return { dispose() {} };
    },
    focus() {},
    dispose() {},
  };
  const monaco = {
    editor: {
      create(_host, options) {
        value = options.value;
        return fakeEditor;
      },
    },
  };

  const editor = await createCodeEditor({
    textarea,
    host,
    initialValue: 'print(1)',
    loadMonaco: async () => monaco,
  });

  assert.equal(editor.mode, 'monaco');
  assert.equal(host.hidden, false);
  assert.equal(textarea.hidden, true);
  assert.equal(editor.getValue(), 'print(1)');

  let changedTo = '';
  editor.onChange((nextValue) => { changedTo = nextValue; });
  value = 'print(4)';
  changeListener();
  assert.equal(changedTo, 'print(4)');
});

