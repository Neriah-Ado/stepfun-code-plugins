import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { scanSecretsInText } from '../plugins/step-sec-scan/server/lib.mjs';
import { generateMockServer, validateOpenApi } from '../plugins/step-api-forge/server/lib.mjs';
import { assertReadOnlyQuery, parseDatabaseUrl } from '../plugins/step-db-insight/server/lib.mjs';
import { fetchPrComments } from '../plugins/step-ci-fixer/server/lib.mjs';
import { toCsv, mergeCsvs, DEFAULT_PRICES } from '../plugins/step-token-meter/server/lib.mjs';
import { inspectRepository, installFromMarketplace, listInstalled } from '../plugins/step-plugin-market/server/state.mjs';
import { inspectPluginManifest } from '../scripts/lib/plugin-manifest.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

test('sec-scan reports multiple distinct secrets on the same line', () => {
  const findings = scanSecretsInText([
    '+++ b/src/keys.js',
    '+const keys = ["AKIAABCDEFGHIJKLMNOP", "AKIAQRSTUVWXYZABCDEF"];',
    '',
  ].join('\n'));
  assert.equal(findings.length, 2);
  assert.equal(new Set(findings.map((finding) => finding.fingerprint)).size, 2);
  assert.ok(findings.every((finding) => !finding.evidence.includes('AKIA')));
});

test('api-forge maps non-numeric OpenAPI response codes to a valid mock status', () => {
  const spec = {
    openapi: '3.0.3',
    info: { title: 'Default response', version: '1.0.0' },
    paths: { '/health': { get: { responses: { default: { description: 'fallback' } } } } },
  };
  const mock = generateMockServer(spec, { style: 'express' });
  assert.equal(mock.error, undefined);
  assert.match(mock.code, /status\(200\)/);
  assert.doesNotMatch(mock.code, /status\(default\)/);
});

test('api-forge rejects malformed parameter containers without throwing', () => {
  const spec = {
    openapi: '3.0.3',
    info: { title: 'Malformed parameters', version: '1.0.0' },
    paths: { '/items': { get: { parameters: {}, responses: { 200: { description: 'ok' } } } } },
  };
  const result = validateOpenApi(spec);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.includes('parameters')));
});

test('db-insight blocks side-effecting PostgreSQL functions in read-only mode', () => {
  for (const sql of [
    "SELECT nextval('users_id_seq')",
    "SELECT pg_read_file('/etc/passwd')",
    'SELECT pg_terminate_backend(123)',
    "SELECT set_config('transaction_read_only', 'off', false)",
  ]) {
    assert.equal(assertReadOnlyQuery(sql).ok, false, sql);
  }
});

test('db-insight rejects malformed percent encoding in DATABASE_URL without throwing', () => {
  const result = parseDatabaseUrl('postgres://user:p%ss@localhost/app');
  assert.equal(result.error, 'invalid-credential-url');
});

test('ci-fixer bounds structured PR comments as well as rendered text', () => {
  const root = mkdtempSync(join(tmpdir(), 'gh-comments-'));
  const fake = join(root, 'fake-gh.mjs');
  const oldFake = process.env.GH_FIXER_FAKE;
  try {
    writeFileSync(fake, `process.stdout.write(JSON.stringify({ comments: Array.from({ length: 200 }, (_, i) => ({ author: { login: 'reviewer' }, body: 'x'.repeat(1024) + i })) }));\n`);
    process.env.GH_FIXER_FAKE = fake;
    const result = fetchPrComments(42, { maxBytes: 4096 });
    assert.equal(result.truncated, true);
    assert.ok(Buffer.byteLength(result.text, 'utf8') <= 4096);
    assert.ok(result.comments.length < 200);
    assert.ok(result.comments.every((comment) => comment.body.length < 1024));
  } finally {
    if (oldFake === undefined) delete process.env.GH_FIXER_FAKE;
    else process.env.GH_FIXER_FAKE = oldFake;
    rmSync(root, { recursive: true, force: true });
  }
});

test('token-meter CSV export neutralizes spreadsheet formulas and round-trips quoted fields', () => {
  const records = [{
    timestamp: '2026-12-10T00:00:00Z',
    project: '=HYPERLINK("https://example.invalid")',
    model: 'model,with,commas',
    input: 1,
    output: 2,
    cacheRead: 3,
    cacheWrite: 4,
    total: 10,
  }];
  const csv = toCsv(records, DEFAULT_PRICES);
  assert.match(csv, /'=HYPERLINK/);
  assert.match(csv, /"model,with,commas"/);
  const merged = mergeCsvs([csv], DEFAULT_PRICES);
  assert.match(merged, /'=HYPERLINK/);
  assert.match(merged, /"model,with,commas"/);
});

test('plugin-market rejects repository subpath traversal before network access', async () => {
  await assert.rejects(inspectRepository('owner/repo', '../../outside'), /subpath/);
  await assert.rejects(inspectRepository('owner/repo', '/absolute'), /subpath/);
});

test('plugin-market rejects symlink escapes during installation and diagnostics', async () => {
  const root = mkdtempSync(join(tmpdir(), 'step-market-links-'));
  try {
    const market = join(root, 'market');
    const outside = join(root, 'outside');
    const sourceLink = join(market, 'plugins', 'demo');
    const plugins = join(root, 'installed');
    mkdirSync(join(market, 'plugins'), { recursive: true });
    mkdirSync(join(market, '.step-plugin'), { recursive: true });
    mkdirSync(outside, { recursive: true });
    writeFileSync(join(outside, 'step.plugin.json'), JSON.stringify({ id: 'demo', version: '1.0.0' }));
    symlinkSync(outside, sourceLink, 'junction');
    writeFileSync(join(market, '.step-plugin', 'marketplace.json'), JSON.stringify({ name: 'local', plugins: [{ name: 'demo', source: './plugins/demo' }] }));
    const env = { STEPCODE_STORAGE_ROOT_DIR: root, STEP_PLUGIN_MARKET_MARKETPLACES: market };
    await assert.rejects(installFromMarketplace({ name: 'demo', pluginsDir: plugins }, env), /逃逸|越界/);

    const pluginDir = join(plugins, 'demo');
    mkdirSync(pluginDir, { recursive: true });
    writeFileSync(join(pluginDir, 'step.plugin.json'), JSON.stringify({ id: 'demo', version: '1.0.0', skills: ['skills'] }));
    symlinkSync(outside, join(pluginDir, 'skills'), 'junction');
    const installed = await listInstalled(plugins);
    assert.ok(installed.plugins.find((plugin) => plugin.id === 'demo')?.errors.some((error) => error.includes('逃逸')));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('manifest inspector allows the official metadata-only entry field', () => {
  const root = mkdtempSync(join(tmpdir(), 'step-manifest-entry-'));
  try {
    const pluginDir = join(root, 'demo-plugin');
    mkdirSync(pluginDir);
    writeFileSync(join(pluginDir, 'entry.mjs'), 'export default {};\n');
    writeFileSync(join(pluginDir, 'step.plugin.json'), JSON.stringify({ id: 'demo-plugin', version: '1.0.0', entry: 'entry.mjs' }));
    const result = inspectPluginManifest(pluginDir);
    assert.deepEqual(result.errors, []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
