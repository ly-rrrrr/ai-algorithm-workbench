export function loadConfig(env = process.env) {
  const baseUrl = env.AI_BASE_URL || env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com';
  return {
    host: '127.0.0.1',
    port: Number(env.PORT || 4173),
    baseUrl: String(baseUrl).replace(/\/$/, ''),
    model: env.AI_MODEL || env.DEEPSEEK_MODEL || 'deepseek-flash',
    apiKey: env.AI_API_KEY || env.DEEPSEEK_API_KEY || '',
    handbookPath: env.HANDBOOK_PATH || '../Python3_ACM_AI校招算法专项训练手册.md',
    maxBodyBytes: 256_000,
    requestTimeoutMs: 60_000,
  };
}

function cleanText(value, field, name, maxLength) {
  const rawText = String(value ?? '');
  if (/[\u0000-\u001f\u007f]/.test(rawText)) {
    throw Object.assign(new Error(`${name} 格式无效`), { statusCode: 400, field });
  }
  const text = rawText.trim();
  if (!text || text.length > maxLength || /[\u0000-\u001f\u007f]/.test(text)) {
    throw Object.assign(new Error(`${name} 格式无效`), { statusCode: 400, field });
  }
  return text;
}

export function validateEditableConfig(input, current = {}) {
  const rawUrl = cleanText(input?.baseUrl, 'baseUrl', 'Base URL', 2048);
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw Object.assign(new Error('Base URL 必须是有效的绝对地址'), { statusCode: 400, field: 'baseUrl' });
  }
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password || parsed.search || parsed.hash || rawUrl.includes('?') || rawUrl.includes('#')) {
    throw Object.assign(new Error('Base URL 只允许不含凭据、查询参数和片段的 HTTP(S) 地址'), { statusCode: 400, field: 'baseUrl' });
  }
  const model = cleanText(input?.model, 'model', 'Model Name', 120);
  const suppliedKey = String(input?.apiKey ?? '');
  if (/[\r\n\u0000]/.test(suppliedKey)) {
    throw Object.assign(new Error('API Key 不得包含 CR、LF 或 NUL 字符'), { statusCode: 400, field: 'apiKey' });
  }
  const apiKey = suppliedKey.trim() || String(current.apiKey || '').trim();
  if (apiKey.length < 8 || apiKey.length > 512) {
    throw Object.assign(new Error('API Key 必须为 8 至 512 个不含换行的字符'), { statusCode: 400, field: 'apiKey' });
  }
  if (!/^[\u0021-\u007e]+$/.test(apiKey)) {
    throw Object.assign(new Error('API Key 只能包含可用于 HTTP Authorization 的可打印 ASCII 字符'), { statusCode: 400, field: 'apiKey' });
  }
  return { baseUrl: parsed.toString().replace(/\/$/, ''), model, apiKey };
}

export function publicConfig(config) {
  return {
    baseUrl: config.baseUrl,
    model: config.model,
    configured: Boolean(config.apiKey),
  };
}
