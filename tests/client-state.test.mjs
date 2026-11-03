import test from 'node:test';
import assert from 'node:assert/strict';
import {
  activateConversation,
  appendMessage,
  buildChatPayload,
  clearConversation,
  createInitialState,
} from '../public/state.mjs';

test('appendMessage limits persisted history to 12 messages', () => {
  let state = createInitialState();
  for (let index = 0; index < 15; index += 1) {
    state = appendMessage(state, { role: 'user', content: String(index) });
  }
  assert.equal(state.messages.length, 12);
  assert.equal(state.messages[0].content, '3');
});

test('buildChatPayload includes current editor code and topic', () => {
  const state = {
    ...createInitialState(),
    topic: '滑动窗口',
    code: 'print(1)',
  };
  const payload = buildChatPayload(state, {
    message: '检查代码',
    action: 'code_review',
  });
  assert.equal(payload.topic, '滑动窗口');
  assert.equal(payload.code, 'print(1)');
});

test('buildChatPayload preserves Unicode code and trailing newlines exactly', () => {
  const code = '# 最长子串\nprint("答案")\n\n';
  const payload = buildChatPayload({ ...createInitialState(), code }, {
    message: '检查代码',
    action: 'code_review',
  });

  assert.equal(payload.code, code);
});

test('chat conversations are isolated by problem and restored when switching back', () => {
  let state = activateConversation(createInitialState(), 'problem-a');
  state = appendMessage(state, { role: 'user', content: 'A 的问题' });
  state = activateConversation(state, 'problem-b');
  assert.deepEqual(state.messages, []);
  state = appendMessage(state, { role: 'user', content: 'B 的问题' });
  state = activateConversation(state, 'problem-a');
  assert.equal(state.messages[0].content, 'A 的问题');
  state = clearConversation(state);
  state = activateConversation(state, 'problem-b');
  assert.equal(state.messages[0].content, 'B 的问题');
});
