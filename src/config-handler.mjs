function json(res, statusCode, payload) {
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
  // Keep the socket available to return a 413 even for chunked requests.
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > maxBytes) {
      req.resume();
      throw Object.assign(new Error('请求内容过大'), { statusCode: 413 });
    }
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw Object.assign(new Error('请求必须是有效 JSON'), { statusCode: 400 });
  }
}

export async function handleUpdateConfig(req, res, { configStore, expectedOrigin }) {
  if (!expectedOrigin || (req.headers.origin !== undefined && req.headers.origin !== expectedOrigin)) {
    json(res, 403, { error: '仅允许本机同源请求更新模型配置' });
    return;
  }
  const mediaType = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  if (mediaType !== 'application/json') {
    json(res, 415, { error: '请求必须使用 application/json' });
    return;
  }

  let input;
  try {
    input = await readJson(req, configStore.get().maxBodyBytes);
  } catch (error) {
    if (error?.statusCode === 413) {
      json(res, 413, { error: '请求内容过大' });
    } else if (error?.statusCode === 400) {
      json(res, 400, { error: '请求必须是有效 JSON' });
    } else {
      json(res, 500, { error: '无法写入本机配置文件' });
    }
    return;
  }

  try {
    const publicValue = await configStore.update(input);
    json(res, 200, { ...publicValue, message: '模型配置已更新' });
  } catch (error) {
    if (error?.statusCode === 400 && ['baseUrl', 'model', 'apiKey'].includes(error.field)) {
      json(res, 400, { error: error.message, field: error.field });
    } else {
      json(res, 500, { error: '无法写入本机配置文件' });
    }
  }
}
