import { buildMessages, validateChatRequest } from './prompt.mjs';
import { validateDraftCompletion } from './draft-guard.mjs';

function writeJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
  });
  res.end(body);
}

async function readJson(req, maxBytes) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) {
      const error = new Error('请求内容过大');
      error.statusCode = 413;
      throw error;
    }
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    const error = new Error('请求必须是有效 JSON');
    error.statusCode = 400;
    throw error;
  }
}

function writeRecord(res, record) {
  res.write(`${JSON.stringify(record)}\n`);
}

async function collectModel(streamModel, config, messages, signal) {
  let content = '';
  for await (const chunk of streamModel(config, messages, { signal })) content += chunk;
  return content;
}

export async function handleChat(req, res, {
  config,
  handbookStore,
  streamModel,
}) {
  if (!config.apiKey) {
    writeJson(res, 503, {
      error: '尚未配置 DEEPSEEK_API_KEY，请在本机环境中配置后重试。',
    });
    return;
  }

  let input;
  try {
    input = validateChatRequest(await readJson(req, config.maxBodyBytes));
  } catch (error) {
    writeJson(res, error.statusCode || 400, { error: error.message });
    return;
  }

  let handbookSections = [];
  let handbookLoaded = true;
  try {
    handbookSections = await handbookStore.getRelevant({
      topic: input.topic,
      query: input.message,
      limit: 4,
    });
  } catch {
    handbookLoaded = false;
  }

  const messages = buildMessages({ ...input, handbookSections });
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.requestTimeoutMs);

  res.writeHead(200, {
    'content-type': 'application/x-ndjson; charset=utf-8',
    'cache-control': 'no-store',
    connection: 'keep-alive',
    'x-content-type-options': 'nosniff',
  });
  writeRecord(res, {
    type: 'meta',
    model: config.model,
    handbookLoaded,
    sections: handbookSections.map((section) => section.title),
  });

  try {
    if (input.action === 'solution') {
      let candidate = '';
      let validation;
      let attemptMessages = messages;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        candidate = await collectModel(streamModel, config, attemptMessages, controller.signal);
        validation = validateDraftCompletion(input.code, candidate);
        if (validation.ok) break;
        attemptMessages = [...messages, {
          role: 'user',
          content: `上一次输出未通过草稿校验：${validation.reason}。重新回答，只替换占位行，其他代码逐字保留。`,
        }];
      }
      if (!validation?.ok) throw new Error('模型连续修改了草稿锁定区域，已阻止错误答案；请重试或切换模型');
      writeRecord(res, { type: 'delta', text: candidate });
    } else {
      for await (const chunk of streamModel(config, messages, { signal: controller.signal })) {
        writeRecord(res, { type: 'delta', text: chunk });
      }
    }
    writeRecord(res, { type: 'done' });
  } catch (error) {
    writeRecord(res, { type: 'error', message: error.message || 'AI 响应失败' });
  } finally {
    clearTimeout(timeout);
    res.end();
  }
}
