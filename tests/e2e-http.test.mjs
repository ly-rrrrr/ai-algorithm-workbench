import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../server.mjs';
import { loadConfig } from '../src/config.mjs';

test('workbench serves the UI and streams a handbook-grounded hint', async () => {
  let capturedMessages = [];
  async function* streamModel(_config, messages) {
    capturedMessages = messages;
    yield '先维护左边界';
    yield '，再扩展右边界';
  }
  const handbookStore = {
    async getRelevant() {
      return [{ title: '滑动窗口', content: '连续区间使用左右边界维护' }];
    },
  };
  const server = http.createServer(createApp({
    config: loadConfig({ DEEPSEEK_API_KEY: 'test-key' }),
    handbookStore,
    streamModel,
  }));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const page = await (await fetch(`${baseUrl}/`)).text();
    assert.match(page, /AI 算法教练/);

    const response = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        action: 'hint',
        message: '只提示一步',
        topic: '滑动窗口',
        problem: '最长无重复子串',
        code: 'left = 0',
      }),
    });
    const stream = await response.text();
    assert.equal(stream.indexOf('先维护左边界') < stream.indexOf('，再扩展右边界'), true);
    assert.equal(JSON.stringify(capturedMessages).includes('滑动窗口'), true);
    assert.equal(JSON.stringify(capturedMessages).includes('left = 0'), true);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
