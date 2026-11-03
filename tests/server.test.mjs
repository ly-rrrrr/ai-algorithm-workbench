import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../server.mjs';
import { loadConfig } from '../src/config.mjs';
import { createMemoryConfigStore } from '../src/config-store.mjs';

async function withServer(options, callback) {
  const server = http.createServer(createApp(options));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  try {
    await callback(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

const handbookStore = {
  async getRelevant() {
    return [{ title: '滑动窗口', content: '维护左右边界' }];
  },
};

async function* fakeStreamModel() {
  yield '第一段';
  yield '第二段';
}

test('POST /api/chat streams meta, delta, and done records', async () => {
  await withServer({
    config: loadConfig({ DEEPSEEK_API_KEY: 'test' }),
    handbookStore,
    streamModel: fakeStreamModel,
  }, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        message: '出题',
        action: 'generate_problem',
        topic: '滑动窗口',
      }),
    });
    assert.equal(response.status, 200);
    const body = await response.text();
    assert.match(body, /"type":"meta"/);
    assert.match(body, /"type":"delta"/);
    assert.match(body, /"type":"done"/);
  });
});

test('typed complete-code intent retries rewritten drafts and returns only a locked completion', async () => {
  const draft = `def solve():\n    value = int(input())\n    # 在这里完成\n\nsolve()`;
  let calls = 0;
  const captured = [];
  async function* guardedModel(_config, messages) {
    calls += 1;
    captured.push(messages);
    if (calls === 1) {
      yield '```python\ndef solve():\n    data = list(map(int, input().split()))\n    print(data)\n\nsolve()\n```';
      return;
    }
    yield '思路：输出两倍。\n\n```python\ndef solve():\n    value = int(input())\n    print(value * 2)\n\nsolve()\n```';
  }
  await withServer({
    config: loadConfig({ DEEPSEEK_API_KEY: 'test' }), handbookStore, streamModel: guardedModel,
  }, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        action: 'chat', message: '给我完整代码', code: draft,
        history: [{ role: 'assistant', content: '错误旧答案 buffer.read()' }],
      }),
    });
    const body = await response.text();
    assert.equal(calls, 2);
    assert.match(body, /print\(value \* 2\)/);
    assert.doesNotMatch(body, /data = list/);
    assert.doesNotMatch(JSON.stringify(captured[0]), /错误旧答案/);
    assert.match(JSON.stringify(captured[1]), /草稿校验/);
  });
});

test('POST /api/chat returns 503 when no key is configured', async () => {
  await withServer({
    config: loadConfig({}),
    handbookStore,
    streamModel: fakeStreamModel,
  }, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ message: 'hi' }),
    });
    assert.equal(response.status, 503);
    assert.equal((await response.text()).includes('DEEPSEEK_API_KEY'), true);
  });
});

test('POST /api/problems/generate delegates structured problem generation', async () => {
  const expected = { id: 'generated', topicName: '滑动窗口' };
  await withServer({
    config: loadConfig({ DEEPSEEK_API_KEY: 'test' }),
    handbookStore,
    generateProblem: async (_req, res) => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ pack: expected }));
    },
  }, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/problems/generate`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ topic: '滑动窗口' }),
    });
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).pack, expected);
  });
});

const initialConfig = () => loadConfig({ AI_API_KEY: 'original-secret-key' });
const editableConfig = { baseUrl: 'https://example.com/v1', model: 'new-model', apiKey: 'new-secret-key' };

function putConfig(baseUrl, { headers = {}, body = JSON.stringify(editableConfig) } = {}) {
  return fetch(`${baseUrl}/api/config`, {
    method: 'PUT', headers: { 'content-type': 'application/json', ...headers }, body,
  });
}

function rawPutConfig(baseUrl, { headers = {}, chunks = [JSON.stringify(editableConfig)], agent } = {}) {
  const target = new URL(baseUrl);
  return new Promise((resolve, reject) => {
    const request = http.request({
      hostname: target.hostname, port: target.port, path: '/api/config', method: 'PUT', agent,
      headers: { 'content-type': 'application/json', ...headers },
    }, response => {
      const body = [];
      response.on('data', chunk => body.push(chunk));
      response.on('error', reject);
      response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, body: JSON.parse(Buffer.concat(body).toString('utf8')) }));
    });
    request.setTimeout(2000, () => request.destroy(new Error('HTTP request timed out')));
    request.on('error', reject);
    for (const chunk of chunks) request.write(chunk);
    request.end();
  });
}

for (const scenario of ['attacker-origin', 'attacker-no-origin', 'malformed-host', 'wrong-port', 'omitted-port', 'userinfo']) {
  test(`PUT /api/config rejects untrusted Host: ${scenario}`, async () => {
    let updates = 0;
    const store = createMemoryConfigStore(initialConfig());
    await withServer({ configStore: { ...store, update: async input => { updates++; return store.update(input); } } }, async baseUrl => {
      const { port } = new URL(baseUrl);
      const host = scenario.startsWith('attacker') ? `attacker.example:${port}`
        : scenario === 'malformed-host' ? `localhost:${port}/secret`
          : scenario === 'wrong-port' ? `localhost:${Number(port) + 1}`
            : scenario === 'userinfo' ? `secret@localhost:${port}` : 'localhost';
      const response = await rawPutConfig(baseUrl, { headers: {
        host, ...(['attacker-origin', 'wrong-port'].includes(scenario) ? { origin: `http://${host}` } : {}),
      } });
      assert.equal(response.status, 403);
      assert.deepEqual(response.body, { error: '仅允许本机同源请求更新模型配置' });
      assert.equal(response.headers['access-control-allow-origin'], undefined);
      assert.equal(updates, 0);
    });
  });
}

test('PUT /api/config accepts localhost Host with the actual listening port', async () => {
  await withServer({ configStore: createMemoryConfigStore(initialConfig()) }, async baseUrl => {
    const host = `localhost:${new URL(baseUrl).port}`;
    const response = await rawPutConfig(baseUrl, { headers: { host, origin: `http://${host}` } });
    assert.equal(response.status, 200);
  });
});

test('chunked oversized PUT returns JSON 413 and leaves subsequent requests healthy', async () => {
  let updates = 0;
  const store = createMemoryConfigStore({ ...initialConfig(), maxBodyBytes: 200 });
  const agent = new http.Agent({ keepAlive: true, maxSockets: 1 });
  try {
    await withServer({ configStore: { ...store, update: async input => { updates++; return store.update(input); } } }, async baseUrl => {
      const response = await rawPutConfig(baseUrl, { agent,
        headers: { 'transfer-encoding': 'chunked' }, chunks: ['{"content":"', 'x'.repeat(100), 'x'.repeat(100), 'x'.repeat(100), '"}'],
      });
      assert.equal(response.status, 413);
      assert.match(response.headers['content-type'], /application\/json/);
      assert.deepEqual(response.body, { error: '请求内容过大' });
      assert.equal(updates, 0);
      const next = await rawPutConfig(baseUrl, { agent });
      assert.equal(next.status, 200);
      assert.equal(updates, 1);
    });
  } finally {
    agent.destroy();
  }
});

test('GET /api/config returns exactly the public store configuration', async () => {
  await withServer({ configStore: createMemoryConfigStore(initialConfig()) }, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/config`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await response.json(), { baseUrl: 'https://api.deepseek.com', model: 'deepseek-flash', configured: true });
  });
});

for (const origin of ['same-origin', 'absent']) {
  test(`PUT /api/config accepts ${origin} Origin and returns only public configuration`, async () => {
    const store = createMemoryConfigStore(initialConfig());
    let updates = 0;
    const configStore = { ...store, update: async input => { updates++; return store.update(input); } };
    await withServer({ configStore }, async baseUrl => {
      const response = await putConfig(baseUrl, { headers: {
        'content-type': 'application/json; charset=utf-8',
        ...(origin === 'same-origin' ? { origin: baseUrl } : {}),
      } });
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('cache-control'), 'no-store');
      assert.equal(response.headers.get('access-control-allow-origin'), null);
      assert.deepEqual(await response.json(), { baseUrl: editableConfig.baseUrl, model: editableConfig.model, configured: true, message: '模型配置已更新' });
      assert.equal(updates, 1);
      assert.equal(store.get().apiKey, editableConfig.apiKey);
    });
  });
}

test('PUT /api/config rejects cross-origin requests before updating', async () => {
  let updates = 0;
  const store = createMemoryConfigStore(initialConfig());
  await withServer({ configStore: { ...store, update: async () => { updates++; } } }, async baseUrl => {
    for (const origin of ['https://evil.example', 'null', `${baseUrl}/`]) {
      const response = await putConfig(baseUrl, { headers: { origin } });
      assert.equal(response.status, 403);
      assert.equal(response.headers.get('access-control-allow-origin'), null);
      await response.text();
    }
    assert.equal(updates, 0);
  });
});

test('PUT absolute request target cannot replace the Host-derived expected origin', async () => {
  let updates = 0;
  const store = createMemoryConfigStore(initialConfig());
  await withServer({ configStore: { ...store, update: async () => { updates++; } } }, async baseUrl => {
    const target = new URL(baseUrl);
    const response = await new Promise((resolve, reject) => {
      const request = http.request({
        hostname: target.hostname, port: target.port,
        method: 'PUT', path: 'http://evil.example/api/config',
        headers: { origin: 'http://evil.example', 'content-type': 'application/json' },
      }, response => {
        const chunks = [];
        response.on('data', chunk => chunks.push(chunk));
        response.on('end', () => resolve({ status: response.statusCode, body: Buffer.concat(chunks).toString('utf8') }));
      });
      request.on('error', reject);
      request.end(JSON.stringify(editableConfig));
    });
    assert.equal(response.status, 403);
    assert.equal(updates, 0);
  });
});

test('GET / continues to serve the workbench UI', async () => {
  await withServer({ config: initialConfig() }, async baseUrl => {
    const response = await fetch(`${baseUrl}/`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /text\/html/);
    assert.match(await response.text(), /AI 算法教练/);
  });
});

test('unknown routes return JSON 404', async () => {
  await withServer({ config: initialConfig() }, async baseUrl => {
    const response = await fetch(`${baseUrl}/missing-route`);
    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), { error: 'Not found' });
  });
});

test('unexpected internal errors return only the generic local service error', async () => {
  const store = createMemoryConfigStore(initialConfig());
  await withServer({ configStore: { ...store, getPublic() {
    throw new Error('C:\\private\\.env.local original-secret-key stack details');
  } } }, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/config`);
    assert.equal(response.status, 500);
    assert.deepEqual(await response.json(), { error: '本地服务发生错误' });
  });
});

for (const [name, request, expectedStatus] of [
  ['non-JSON content type', { headers: { 'content-type': 'text/plain' } }, 415],
  ['JSON-like content type', { headers: { 'content-type': 'application/jsonp' } }, 415],
  ['invalid JSON', { body: '{secret-broken-json' }, 400],
  ['oversized body', { body: JSON.stringify({ content: 'x'.repeat(300) }) }, 413],
]) {
  test(`PUT /api/config rejects ${name} without updating`, async () => {
    let updates = 0;
    const store = createMemoryConfigStore({ ...initialConfig(), maxBodyBytes: 200 });
    await withServer({ configStore: { ...store, update: async () => { updates++; } } }, async baseUrl => {
      const response = await putConfig(baseUrl, request);
      assert.equal(response.status, expectedStatus);
      assert.equal(response.headers.get('cache-control'), 'no-store');
      assert.doesNotMatch(await response.text(), /secret-broken-json|original-secret-key/);
      assert.equal(updates, 0);
    });
  });
}

for (const [field, value] of [['baseUrl', 'https://user:secret@example.com'], ['model', ''], ['apiKey', 'bad\nsecret']]) {
  test(`PUT /api/config returns stable validation field ${field}`, async () => {
    await withServer({ configStore: createMemoryConfigStore(initialConfig()) }, async baseUrl => {
      const response = await putConfig(baseUrl, { body: JSON.stringify({ ...editableConfig, [field]: value }) });
      assert.equal(response.status, 400);
      const body = await response.json();
      assert.equal(body.field, field);
      assert.equal(typeof body.error, 'string');
      assert.doesNotMatch(JSON.stringify(body), /user:secret|bad\\nsecret|original-secret-key/);
    });
  });
}

test('PUT /api/config hides internal errors, paths, keys and stack traces', async () => {
  const store = createMemoryConfigStore(initialConfig());
  await withServer({ configStore: { ...store, update: async () => {
    throw new Error('C:\\private\\.env.local original-secret-key stack details');
  } } }, async baseUrl => {
    const response = await putConfig(baseUrl);
    assert.equal(response.status, 500);
    assert.deepEqual(await response.json(), { error: '无法写入本机配置文件' });
  });
});

test('PUT /api/config does not expose an internal error carrying an HTTP status', async () => {
  const store = createMemoryConfigStore(initialConfig());
  await withServer({ configStore: { ...store, update: async () => {
    throw Object.assign(new Error('C:\\private\\.env.local original-secret-key'), { statusCode: 400 });
  } } }, async baseUrl => {
    const response = await putConfig(baseUrl);
    assert.equal(response.status, 500);
    assert.deepEqual(await response.json(), { error: '无法写入本机配置文件' });
  });
});

test('successful PUT changes the next chat request snapshot without restart', async () => {
  const snapshots = [];
  await withServer({ configStore: createMemoryConfigStore(initialConfig()), handbookStore,
    streamModel: async function* (config) { snapshots.push(config); yield 'ok'; },
  }, async baseUrl => {
    const chat = () => fetch(`${baseUrl}/api/chat`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ message: 'hi' }) });
    await (await chat()).text();
    assert.equal((await putConfig(baseUrl)).status, 200);
    await (await chat()).text();
    assert.equal(snapshots[0].apiKey, 'original-secret-key');
    assert.equal(snapshots[1].apiKey, editableConfig.apiKey);
    assert.equal(snapshots[1].model, editableConfig.model);
    assert.equal(snapshots[1].baseUrl, editableConfig.baseUrl);
    assert.notEqual(snapshots[0], snapshots[1]);
  });
});

test('successful PUT changes the next problem generation snapshot without restart', async () => {
  const snapshots = [];
  await withServer({ configStore: createMemoryConfigStore(initialConfig()), handbookStore,
    generateProblem: async (_req, res, { config }) => { snapshots.push(config); res.end('{}'); },
  }, async baseUrl => {
    const generate = () => fetch(`${baseUrl}/api/problems/generate`, { method: 'POST' });
    await (await generate()).text();
    assert.equal((await putConfig(baseUrl)).status, 200);
    await (await generate()).text();
    assert.equal(snapshots[0].apiKey, 'original-secret-key');
    assert.equal(snapshots[1].apiKey, editableConfig.apiKey);
    assert.equal(snapshots[1].model, editableConfig.model);
    assert.equal(snapshots[1].baseUrl, editableConfig.baseUrl);
    assert.notEqual(snapshots[0], snapshots[1]);
  });
});
