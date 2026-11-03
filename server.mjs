import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './src/config.mjs';
import { createConfigStore, createMemoryConfigStore } from './src/config-store.mjs';
import { handleUpdateConfig } from './src/config-handler.mjs';
import { createHandbookStore } from './src/handbook.mjs';
import { completeDeepSeek, streamDeepSeek } from './src/deepseek.mjs';
import { handleChat } from './src/chat-handler.mjs';
import { handleGenerateProblem, handleImportProblem } from './src/problem-handler.mjs';
import { serveStatic } from './src/static-handler.mjs';

const appDirectory = path.dirname(fileURLToPath(import.meta.url));

function trustedLocalOrigin(req) {
  const authority = req.headers.host;
  // Match an authority before URL parsing can normalize paths or credentials.
  if (typeof authority !== 'string' || !/^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(authority)) return undefined;
  try {
    const base = new URL(`http://${authority}`);
    if (Number(base.port || 80) !== req.socket.localPort) return undefined;
    return base.origin;
  } catch {
    return undefined;
  }
}

function json(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
  });
  res.end(body);
}

export function createApp({
  config,
  configStore,
  handbookStore,
  streamModel = streamDeepSeek,
  completeModel = completeDeepSeek,
  generateProblem = handleGenerateProblem,
  importProblem = handleImportProblem,
  publicDir = path.join(appDirectory, 'public'),
} = {}) {
  const activeStore = configStore || createMemoryConfigStore(config || loadConfig());
  const activeHandbookStore = handbookStore || createHandbookStore(path.resolve(appDirectory, activeStore.get().handbookPath));
  return async function app(req, res) {
    try {
      const expectedOrigin = trustedLocalOrigin(req);
      const url = new URL(req.url, expectedOrigin || 'http://localhost');
      if (req.method === 'GET' && url.pathname === '/api/config') {
        json(res, 200, activeStore.getPublic());
        return;
      }
      if (req.method === 'PUT' && url.pathname === '/api/config') {
        await handleUpdateConfig(req, res, { configStore: activeStore, expectedOrigin });
        return;
      }
      if (req.method === 'POST' && url.pathname === '/api/chat') {
        const snapshot = activeStore.get();
        await handleChat(req, res, { config: snapshot, handbookStore: activeHandbookStore, streamModel });
        return;
      }
      if (req.method === 'POST' && url.pathname === '/api/problems/generate') {
        const snapshot = activeStore.get();
        await generateProblem(req, res, { config: snapshot, handbookStore: activeHandbookStore, completeModel });
        return;
      }
      if (req.method === 'POST' && url.pathname === '/api/problems/import') {
        const snapshot = activeStore.get();
        await importProblem(req, res, { config: snapshot, completeModel });
        return;
      }
      if (req.method === 'GET' && await serveStatic(req, res, publicDir)) return;
      json(res, 404, { error: 'Not found' });
    } catch {
      if (!res.headersSent) json(res, 500, { error: '本地服务发生错误' });
      else res.end();
    }
  };
}

const isMain = process.argv[1]
  && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const config = loadConfig();
  const configStore = createConfigStore({ initialConfig: config, envPath: path.join(appDirectory, '.env.local') });
  const server = http.createServer(createApp({ configStore }));
  server.listen(config.port, config.host, () => {
    console.log(`AI Algorithm Workbench: http://${config.host}:${config.port}`);
    console.log(`Model: ${configStore.get().model}`);
  });
}
