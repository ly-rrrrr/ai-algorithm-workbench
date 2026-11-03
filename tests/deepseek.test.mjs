import test from 'node:test';
import assert from 'node:assert/strict';
import { streamDeepSeek } from '../src/deepseek.mjs';

test('streamDeepSeek extracts content deltas', async () => {
  const body = [
    'data: {"choices":[{"delta":{"content":"你"}}]}\n\n',
    'data: {"choices":[{"delta":{"content":"好"}}]}\n\n',
    'data: [DONE]\n\n',
  ].join('');
  const fetchImpl = async () => new Response(body, { status: 200 });
  const chunks = [];
  for await (const chunk of streamDeepSeek(
    { apiKey: 'x', baseUrl: 'https://example.test', model: 'm' },
    [{ role: 'user', content: 'hi' }],
    { fetchImpl },
  )) chunks.push(chunk);
  assert.equal(chunks.join(''), '你好');
});

test('streamDeepSeek reports a safe authentication error', async () => {
  const fetchImpl = async () => new Response(
    '{"error":{"message":"raw upstream detail"}}',
    { status: 401 },
  );
  await assert.rejects(async () => {
    for await (const _ of streamDeepSeek(
      { apiKey: 'secret', baseUrl: 'https://example.test', model: 'm' },
      [],
      { fetchImpl },
    )) {}
  }, /鉴权失败/);
});

test('streamDeepSeek handles an SSE JSON object split across chunks', async () => {
  const encoder = new TextEncoder();
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"con'));
      controller.enqueue(encoder.encode('tent":"完整"}}]}\n\ndata: [DONE]\n\n'));
      controller.close();
    },
  });
  const fetchImpl = async () => new Response(body, { status: 200 });
  const chunks = [];
  for await (const chunk of streamDeepSeek(
    { apiKey: 'x', baseUrl: 'https://example.test', model: 'm' },
    [],
    { fetchImpl },
  )) chunks.push(chunk);
  assert.equal(chunks.join(''), '完整');
});
