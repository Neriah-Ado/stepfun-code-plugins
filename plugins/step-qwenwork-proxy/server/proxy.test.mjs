import test from 'node:test';
import assert from 'node:assert/strict';
import { ALIASES, resolveAlias } from './aliases.mjs';
import { ProxyError, proxyChat, proxyStatus } from './proxy.mjs';

const ENV = {
  EASYCLIPROXYAPI_BASE_URL: 'http://127.0.0.1:8317/v1',
  EASYCLIPROXYAPI_API_KEY: 'synthetic-test-key',
};

test('alias catalog contains 14 unique client-prefixed models', () => {
  assert.equal(ALIASES.length, 14);
  assert.equal(new Set(ALIASES.map((item) => item.alias)).size, 14);
  assert.equal(resolveAlias('qwenwork--flash').source, 'qwenwork/flash');
  assert.equal(resolveAlias('unknown--flash'), null);
});

test('proxyChat maps alias to source model and shapes OpenAI request', async () => {
  const originalFetch = globalThis.fetch;
  let captured;
  globalThis.fetch = async (url, options) => {
    captured = { url, options };
    return new Response(JSON.stringify({
      model: 'flash',
      choices: [{ message: { content: 'pong' }, finish_reason: 'stop' }],
      usage: { total_tokens: 3 },
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  try {
    const result = await proxyChat({
      model: 'qwenwork--flash',
      messages: [{ role: 'user', content: 'ping' }],
      max_tokens: 16,
    }, ENV);
    assert.equal(captured.url, 'http://127.0.0.1:8317/v1/chat/completions');
    const payload = JSON.parse(captured.options.body);
    assert.equal(payload.model, 'qwenwork/flash');
    assert.equal(payload.stream, false);
    assert.equal(payload.max_tokens, 16);
    assert.equal(result.content, 'pong');
    assert.equal(result.requestedAlias, 'qwenwork--flash');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('proxyChat rejects unknown aliases before network access', async () => {
  await assert.rejects(
    proxyChat({ model: 'other--flash', messages: [{ role: 'user', content: 'ping' }] }, ENV),
    (error) => error instanceof ProxyError && error.code === 'unknown-alias',
  );
});

test('proxyStatus reports alias visibility', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({
    data: ALIASES.map((item) => ({ id: item.alias })),
  }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  try {
    const result = await proxyStatus(ENV);
    assert.equal(result.status, 'ok');
    assert.equal(result.modelCount, 14);
    assert.equal(result.visibleAliases, 14);
    assert.deepEqual(result.missingAliases, []);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('missing API key produces actionable error', async () => {
  await assert.rejects(
    proxyStatus({ EASYCLIPROXYAPI_BASE_URL: ENV.EASYCLIPROXYAPI_BASE_URL }),
    (error) => error instanceof ProxyError && error.code === 'missing-api-key',
  );
});
