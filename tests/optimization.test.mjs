import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { aggregate } from '../plugins/step-token-meter/server/lib.mjs';
import { proxyStatus, ProxyError } from '../plugins/step-qwenwork-proxy/server/proxy.mjs';
import { readOnlyQuery, buildWriteConfirmation } from '../plugins/step-db-insight/server/lib.mjs';
import { matlabAppCandidates } from '../plugins/step-matlab-plot/server/exec.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const servers = [
  'step-api-forge', 'step-ci-fixer', 'step-db-insight', 'step-docker-mate',
  'step-qwenwork-proxy', 'step-sec-scan', 'step-token-meter',
];

for (const plugin of servers) {
  test(`${plugin} rejects invalid JSON-RPC without dying`, () => {
    const result = spawnSync(process.execPath, [join(ROOT, 'plugins', plugin, 'server/index.mjs')], {
      input: 'null\n{"jsonrpc":"2.0","id":2,"method":"ping"}\n',
      encoding: 'utf8',
      timeout: 10000,
      env: { ...process.env, EASYCLIPROXYAPI_API_KEY: 'test-key' },
    });
    assert.equal(result.status, 0, result.stderr);
    const messages = result.stdout.trim().split('\n').filter(Boolean).map((line) => JSON.parse(line));
    assert.equal(messages[0].error.code, -32600);
    assert.deepEqual(messages[1].result, {});
  });
}

test('matlab macOS app discovery selects the newest release', () => {
  const root = mkdtempSync(join(tmpdir(), 'matlab-apps-'));
  try {
    for (const name of ['MATLAB_R2023b.app', 'MATLAB_R2024a.app', 'MATLAB_R2024b.app', 'Other.app']) mkdirSync(join(root, name));
    assert.deepEqual(matlabAppCandidates(root), [
      join(root, 'MATLAB_R2024b.app', 'bin', 'matlab'),
      join(root, 'MATLAB_R2024a.app', 'bin', 'matlab'),
      join(root, 'MATLAB_R2023b.app', 'bin', 'matlab'),
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('token-meter aggregation treats __proto__ as data', () => {
  const before = {}.input;
  const result = aggregate([{ timestamp: '2026-12-06T00:00:00Z', project: '__proto__', model: '__proto__', input: 1, output: 2, cacheRead: 3, cacheWrite: 4, total: 10 }]);
  assert.equal(result.byProject.__proto__.total, 10);
  assert.equal(result.byModel.__proto__.total, 10);
  assert.equal({}.input, before);
});

test('db-insight rejects oversized SQL without throwing', () => {
  const sql = `SELECT '${'x'.repeat(1024 * 1024 + 1)}'`;
  assert.equal(readOnlyQuery(sql).error, 'invalid-argument');
  assert.equal(buildWriteConfirmation(sql, { kind: 'insert' }, { confirm: true }).error, 'invalid-argument');
});

test('qwenwork proxy classifies stream read timeouts', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(new ReadableStream({
    pull(controller) {
      controller.error(Object.assign(new Error('timeout'), { name: 'TimeoutError' }));
    },
  }), { status: 200 });
  try {
    await assert.rejects(
      proxyStatus({ EASYCLIPROXYAPI_BASE_URL: 'http://127.0.0.1:8317/v1', EASYCLIPROXYAPI_API_KEY: 'test-key' }),
      (error) => error instanceof ProxyError && error.code === 'upstream-timeout',
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('qwenwork proxy cancels oversized streamed responses', async () => {
  const originalFetch = globalThis.fetch;
  let cancelled = false;
  globalThis.fetch = async () => new Response(new ReadableStream({
    pull(controller) {
      controller.enqueue(new Uint8Array(1024 * 1024));
    },
    cancel() { cancelled = true; },
  }), { status: 200, headers: { 'content-type': 'application/json' } });
  try {
    await assert.rejects(
      proxyStatus({ EASYCLIPROXYAPI_BASE_URL: 'http://127.0.0.1:8317/v1', EASYCLIPROXYAPI_API_KEY: 'test-key' }),
      (error) => error instanceof ProxyError && error.code === 'upstream-response-too-large',
    );
    assert.equal(cancelled, true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
