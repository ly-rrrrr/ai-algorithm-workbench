function upstreamError(status) {
  if (status === 401 || status === 403) return new Error('AI 服务鉴权失败，请检查 DEEPSEEK_API_KEY');
  if (status === 402) return new Error('AI 服务余额不足');
  if (status === 429) return new Error('AI 服务请求过于频繁，请稍后重试');
  return new Error('AI 服务暂时不可用');
}

function parseEvent(frame) {
  const data = frame
    .split(/\r?\n/)
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice(5).trimStart())
    .join('\n')
    .trim();

  if (!data) return { done: false, text: '' };
  if (data === '[DONE]') return { done: true, text: '' };

  try {
    const payload = JSON.parse(data);
    return {
      done: false,
      text: payload?.choices?.[0]?.delta?.content || '',
    };
  } catch {
    throw new Error('AI 服务返回了无法解析的数据');
  }
}

export async function* streamDeepSeek(
  config,
  messages,
  { fetchImpl = fetch, signal } = {},
) {
  const baseUrl = config.baseUrl.replace(/\/$/, '');
  let response;
  try {
    response = await fetchImpl(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model: config.model,
        messages,
        stream: true,
      }),
      signal,
    });
  } catch (error) {
    if (error?.name === 'AbortError') throw new Error('AI 服务请求已取消或超时');
    throw new Error('无法连接 AI 服务');
  }

  if (!response.ok) throw upstreamError(response.status);
  if (!response.body) throw new Error('AI 服务未返回响应内容');

  const decoder = new TextDecoder();
  const reader = response.body.getReader();
  let buffer = '';
  let finished = false;

  while (!finished) {
    const { value, done } = await reader.read();
    buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
    const frames = buffer.split(/\r?\n\r?\n/);
    buffer = frames.pop() || '';

    for (const frame of frames) {
      const event = parseEvent(frame);
      if (event.done) {
        finished = true;
        break;
      }
      if (event.text) yield event.text;
    }

    if (done) {
      if (buffer.trim()) {
        const event = parseEvent(buffer);
        if (event.text) yield event.text;
      }
      break;
    }
  }
}

export async function completeDeepSeek(config, messages, { fetchImpl = fetch, signal } = {}) {
  const baseUrl = config.baseUrl.replace(/\/$/, '');
  let response;
  try {
    response = await fetchImpl(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${config.apiKey}` },
      body: JSON.stringify({ model: config.model, messages, stream: false, response_format: { type: 'json_object' } }),
      signal,
    });
  } catch (error) {
    if (error?.name === 'AbortError') throw new Error('AI 服务请求已取消或超时');
    throw new Error('无法连接 AI 服务');
  }
  if (!response.ok) throw upstreamError(response.status);
  const payload = await response.json().catch(() => null);
  const content = payload?.choices?.[0]?.message?.content;
  if (!content) throw new Error('AI 服务未返回题目内容');
  return content;
}
