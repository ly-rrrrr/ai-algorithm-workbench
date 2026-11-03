import test from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig, publicConfig, validateEditableConfig } from '../src/config.mjs';

test('loadConfig uses local-only safe defaults', () => {
  const config = loadConfig({ DEEPSEEK_API_KEY: 'secret' });
  assert.equal(config.host, '127.0.0.1');
  assert.equal(config.port, 4173);
  assert.equal(config.baseUrl, 'https://api.deepseek.com');
  assert.equal(config.model, 'deepseek-flash');
});

test('publicConfig never returns the API key', () => {
  const value = publicConfig(loadConfig({ DEEPSEEK_API_KEY: 'secret' }));
  assert.deepEqual(value, {
    baseUrl: 'https://api.deepseek.com',
    model: 'deepseek-flash',
    configured: true,
  });
  assert.equal(JSON.stringify(value).includes('secret'), false);
});

test('AI_* variables override legacy DEEPSEEK_* variables', () => {
  const config = loadConfig({
    AI_BASE_URL: 'https://ai.example/v1/',
    DEEPSEEK_BASE_URL: 'https://legacy.example',
    AI_API_KEY: 'ai-secret-key',
    DEEPSEEK_API_KEY: 'legacy-secret-key',
    AI_MODEL: 'new-model',
    DEEPSEEK_MODEL: 'old-model',
  });
  assert.equal(config.baseUrl, 'https://ai.example/v1');
  assert.equal(config.apiKey, 'ai-secret-key');
  assert.equal(config.model, 'new-model');
});

test('validateEditableConfig normalizes values and preserves a blank key', () => {
  assert.deepEqual(validateEditableConfig({
    baseUrl: '  https://api.example/v1///  ',
    model: '  model-x  ',
    apiKey: '   ',
  }, { apiKey: ' existing-secret ' }), {
    baseUrl: 'https://api.example/v1//',
    model: 'model-x',
    apiKey: 'existing-secret',
  });
});

test('validateEditableConfig rejects credential-bearing or query URLs', () => {
  for (const baseUrl of ['https://user:pass@example.com/v1', 'https://example.com/v1?token=x']) {
    assert.throws(() => validateEditableConfig({ baseUrl, model: 'model-x', apiKey: 'valid-key-123' }), {
      statusCode: 400,
      field: 'baseUrl',
    });
  }
});

test('validateEditableConfig requires an API key when none is stored', () => {
  assert.throws(() => validateEditableConfig({
    baseUrl: 'https://api.example.com',
    model: 'model-x',
    apiKey: '',
  }), { statusCode: 400, field: 'apiKey' });
});

test('validateEditableConfig rejects control characters before trimming', () => {
  for (const [field, input] of [
    ['baseUrl', { baseUrl: 'https://api.example.com\n', model: 'model-x', apiKey: 'valid-key-123' }],
    ['model', { baseUrl: 'https://api.example.com', model: 'model-x\n', apiKey: 'valid-key-123' }],
    ['apiKey', { baseUrl: 'https://api.example.com', model: 'model-x', apiKey: 'valid-key-123\n' }],
  ]) {
    assert.throws(() => validateEditableConfig(input), { statusCode: 400, field });
  }
});

test('validateEditableConfig treats a tab-only API key as blank and preserves the current key', () => {
  const result = validateEditableConfig({
    baseUrl: 'https://api.example.com',
    model: 'model-x',
    apiKey: '\t',
  }, { apiKey: 'existing-valid-key' });
  assert.equal(result.apiKey, 'existing-valid-key');
});

test('validateEditableConfig rejects unsafe characters in a nonblank supplied API key', () => {
  for (const apiKey of ['valid\u0001key', 'valid\u007fkey', 'valid\u0100key']) {
    assert.throws(() => validateEditableConfig({
      baseUrl: 'https://api.example.com',
      model: 'model-x',
      apiKey,
    }, { apiKey: 'existing-valid-key' }), {
      statusCode: 400,
      field: 'apiKey',
      message: 'API Key 只能包含可用于 HTTP Authorization 的可打印 ASCII 字符',
    });
  }
});

test('validateEditableConfig accepts empty query and fragment delimiters only by rejecting them', () => {
  for (const baseUrl of ['https://example.com?', 'https://example.com#']) {
    assert.throws(() => validateEditableConfig({ baseUrl, model: 'model-x', apiKey: 'valid-key-123' }), {
      statusCode: 400,
      field: 'baseUrl',
    });
  }
});

test('validateEditableConfig errors use stable field names', () => {
  for (const [field, input] of [
    ['baseUrl', { baseUrl: 'not a URL', model: 'model-x', apiKey: 'valid-key-123' }],
    ['model', { baseUrl: 'https://api.example.com', model: '  ', apiKey: 'valid-key-123' }],
    ['apiKey', { baseUrl: 'https://api.example.com', model: 'model-x', apiKey: 'short' }],
  ]) {
    assert.throws(() => validateEditableConfig(input), { statusCode: 400, field });
  }
});
