import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, delimiter } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { normalizeCatalog, searchCatalog, parseSourceUrl, readBoundedResponse, MarketError } from '../plugins/step-plugin-market/server/lib.mjs';
import { marketPaths, loadState, setFavorite, setGroup, setNote, createBackup, restoreBackup, installFromMarketplace } from '../plugins/step-plugin-market/server/state.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

function fixture(size = 100) {
  return normalizeCatalog({ name: 'fixture', plugins: Array.from({ length: size }, (_, index) => ({
    name: `plugin-${index}`,
    owner: 'fixture',
    url: `https://github.com/fixture/plugin-${index}`,
    category: index % 2 ? 'tools' : 'agi',
    description: { zh: `工具 ${index}`, en: `tool ${index}` },
    capabilities: index % 3 ? ['fs-read'] : null,
  })) });
}

test('catalog normalizes and paginates without unbounded output', () => {
  const catalog = fixture(1000);
  assert.equal(catalog.count, 1000);
  const page = searchCatalog(catalog, { query: '工具', limit: 20, cursor: 20 });
  assert.equal(page.items.length, 20);
  assert.equal(page.nextCursor, 40);
  assert.equal(page.total, 1000);
  assert.equal(page.items[0].name, 'plugin-20');
  assert.equal(searchCatalog(catalog, { query: 'plugin', limit: 20, cursor: 20 }).nextCursor, 40);
  assert.equal(searchCatalog(catalog, { category: 'agi', limit: 100 }).items.length, 100);
});

test('catalog rejects malformed input and escapes are not sources', () => {
  assert.throws(() => normalizeCatalog({ plugins: [] }), MarketError);
  assert.equal(parseSourceUrl('https://github.com/a/b/tree/main/plugins/x').subpath, 'plugins/x');
  assert.equal(parseSourceUrl('https://github.com/a/b/tree/main/../escape'), null);
});

test('response reader enforces byte limit before buffering everything', async () => {
  const stream = new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array(2048)); controller.close(); } });
  await assert.rejects(readBoundedResponse(new Response(stream), 1024), /上限/);
});

test('market state writes atomically and survives reload', async () => {
  const root = mkdtempSync(join(tmpdir(), 'step-market-'));
  const env = { STEPCODE_STORAGE_ROOT_DIR: root };
  try {
    assert.deepEqual((await loadState(env)).favorites, []);
    await setFavorite('demo', true, env);
    await setGroup('demo', 'daily', env);
    await setNote('demo', 'used for CI', env);
    const state = await loadState(env);
    assert.deepEqual(state.favorites, ['demo']);
    assert.equal(state.groups.demo, 'daily');
    assert.equal(state.notes.demo, 'used for CI');
    assert.ok(marketPaths(env).state.startsWith(root));
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('backup restore only touches market state', async () => {
  const root = mkdtempSync(join(tmpdir(), 'step-market-backup-'));
  const env = { STEPCODE_STORAGE_ROOT_DIR: root };
  try {
    await setFavorite('one', true, env);
    const backup = await createBackup(join(root, 'plugins'), env);
    await setFavorite('two', true, env);
    const restored = await restoreBackup(backup.path, join(root, 'plugins'), env);
    assert.equal(restored.restored, 0);
    assert.deepEqual((await loadState(env)).favorites, ['one']);
    await assert.rejects(restoreBackup(join(root, 'outside.json'), join(root, 'plugins'), env), /备份目录/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('local marketplace install copies once and rejects duplicates', async () => {
  const root = mkdtempSync(join(tmpdir(), 'step-market-install-'));
  try {
    const market = join(root, 'market');
    const source = join(market, 'plugins', 'demo');
    const plugins = join(root, 'installed');
    mkdirSync(source, { recursive: true });
    writeFileSync(join(source, 'step.plugin.json'), JSON.stringify({ id: 'demo', name: 'Demo', version: '1.0.0' }));
    mkdirSync(join(market, '.step-plugin'), { recursive: true });
    writeFileSync(join(market, '.step-plugin', 'marketplace.json'), JSON.stringify({ name: 'local', plugins: [{ name: 'demo', source: './plugins/demo' }] }));
    const env = { STEPCODE_STORAGE_ROOT_DIR: root, STEP_PLUGIN_MARKET_MARKETPLACES: market };
    const installed = await installFromMarketplace({ name: 'demo', pluginsDir: plugins }, env);
    assert.equal(installed.plugin.id, 'demo');
    assert.equal(installed.restartRequired, true);
    await assert.rejects(installFromMarketplace({ name: 'demo', pluginsDir: plugins }, env), /已安装/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('MCP validates requests and exposes market tools', () => {
  const result = spawnSync(process.execPath, [join(ROOT, 'plugins/step-plugin-market/server/index.mjs')], {
    input: 'null\n{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}\n{"jsonrpc":"2.0","id":2,"method":"tools/list"}\n',
    encoding: 'utf8', timeout: 10000, env: { ...process.env, STEP_PLUGIN_MARKET_CATALOG_URL: 'http://127.0.0.1:1/fixture.json' },
  });
  assert.equal(result.status, 0, result.stderr);
  const messages = result.stdout.trim().split('\n').map((line) => JSON.parse(line));
  assert.equal(messages[0].error.code, -32600);
  assert.equal(messages[1].result.serverInfo.name, 'step-plugin-market');
  assert.ok(messages[2].result.tools.length >= 10);
});
