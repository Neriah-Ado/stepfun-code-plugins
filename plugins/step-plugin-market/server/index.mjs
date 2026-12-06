#!/usr/bin/env node
/** step-plugin-market：Step Code 声明式插件市场 MCP server。 */
import { createInterface } from 'node:readline';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';
import {
  DEFAULT_CATALOG_URL, MarketError, fetchPublicCatalog, searchCatalog, publicPluginToStep, restoreCatalog,
} from './lib.mjs';
import {
  marketPaths, loadState, setFavorite, setGroup, setNote, listInstalled, inspectRepository,
  installFromMarketplace, uninstall, createBackup, restoreBackup, checkUpdates, diagnostics,
} from './state.mjs';

const PLUGIN_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
const VERSION = JSON.parse(readFileSync(join(PLUGIN_DIR, 'step.plugin.json'), 'utf8')).version;
const TOOLS = [
  { name: 'catalog_search', description: '搜索 DSH 社区目录；query/category/limit/cursor，结果分页且只返回摘要', inputSchema: { type: 'object', properties: { query: { type: 'string' }, category: { type: 'string' }, limit: { type: 'number' }, cursor: { type: 'number' } } } },
  { name: 'plugin_detail', description: '查看插件详情、能力披露与 Step Code 兼容性', inputSchema: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] } },
  { name: 'compatibility_check', description: '浅克隆 GitHub 仓库并检查 Step Code 清单；默认 dry-run，confirm=true 才联网克隆', inputSchema: { type: 'object', properties: { repo: { type: 'string' }, subpath: { type: 'string' }, branch: { type: 'string' }, confirm: { type: 'boolean' } }, required: ['repo'] } },
  { name: 'install_plan', description: '生成 Step Code 安装/更新命令，不执行安装', inputSchema: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] } },
  { name: 'marketplace_install', description: '从本地已配置市场安装插件；confirm=true 才写入，完成后需重启 Step Code', inputSchema: { type: 'object', properties: { name: { type: 'string' }, marketplace: { type: 'string' }, confirm: { type: 'boolean' } }, required: ['name'] } },
  { name: 'marketplace_uninstall', description: '卸载本地插件；confirm=true 才删除，完成后需重启 Step Code', inputSchema: { type: 'object', properties: { name: { type: 'string' }, confirm: { type: 'boolean' } }, required: ['name'] } },
  { name: 'list_installed', description: '列出当前 Step Code 已安装插件与清单诊断', inputSchema: { type: 'object', properties: {} } },
  { name: 'favorite_set', description: '设置/取消收藏', inputSchema: { type: 'object', properties: { name: { type: 'string' }, enabled: { type: 'boolean' } }, required: ['name'] } },
  { name: 'group_set', description: '设置插件分组', inputSchema: { type: 'object', properties: { name: { type: 'string' }, group: { type: 'string' } }, required: ['name'] } },
  { name: 'note_set', description: '设置插件备注（最多 500 字符）', inputSchema: { type: 'object', properties: { name: { type: 'string' }, note: { type: 'string' } }, required: ['name'] } },
  { name: 'library_list', description: '列出收藏、分组与备注', inputSchema: { type: 'object', properties: {} } },
  { name: 'backup_create', description: '创建插件清单与市场状态备份（不包含凭据）', inputSchema: { type: 'object', properties: {} } },
  { name: 'backup_restore', description: '恢复收藏/分组/备注；confirm=true 才写入', inputSchema: { type: 'object', properties: { path: { type: 'string' }, confirm: { type: 'boolean' } }, required: ['path'] } },
  { name: 'updates_check', description: '将已安装版本与目录版本对比', inputSchema: { type: 'object', properties: {} } },
  { name: 'diagnostics', description: '诊断已安装插件的清单、资源与重复项', inputSchema: { type: 'object', properties: {} } },
];

function pluginsDir() {
  return process.env.STEP_PLUGIN_MARKET_PLUGINS_DIR || join(process.env.STEPCODE_STORAGE_ROOT_DIR?.trim() || join(process.env.HOME?.trim() || process.env.USERPROFILE?.trim() || homedir(), '.stepcode'), 'plugins');
}

function projectPluginsDir() {
  return process.env.STEP_PLUGIN_MARKET_PROJECT_DIR || join(process.cwd(), '.stepcode', 'plugins');
}

let catalogCache = null;
let catalogPromise = null;
async function getCatalog() {
  if (catalogCache) return catalogCache;
  if (catalogPromise) return catalogPromise;
  catalogPromise = (async () => {
    const paths = marketPaths();
    let validator = {};
    try {
      const saved = JSON.parse(await import('node:fs/promises').then((fs) => fs.readFile(paths.cache, 'utf8')));
      validator = { etag: saved.etag, modified: saved.modified };
      if (saved.catalog) catalogCache = restoreCatalog(saved.catalog);
    } catch { /* cache optional */ }
    const result = await fetchPublicCatalog({ url: process.env.STEP_PLUGIN_MARKET_CATALOG_URL || DEFAULT_CATALOG_URL, ...validator });
    if (!result.notModified) {
      catalogCache = result.catalog;
      await import('node:fs/promises').then((fs) => fs.mkdir(paths.root, { recursive: true, mode: 0o700 }))
        .then(() => import('node:fs/promises').then((fs) => fs.writeFile(paths.cache, JSON.stringify({ catalog: { ...result.catalog, search: undefined }, etag: result.etag, modified: result.modified }), { mode: 0o600 })))
        .catch(() => {});
    }
    if (!catalogCache) throw new MarketError('catalog-unavailable', '目录暂时不可用，且没有可用缓存');
    return catalogCache;
  })().finally(() => { catalogPromise = null; });
  return catalogPromise;
}

async function handleCall(name, args) {
  switch (name) {
    case 'catalog_search':
      return searchCatalog(await getCatalog(), args ?? {});
    case 'plugin_detail': {
      const catalog = await getCatalog();
      const plugin = catalog.plugins.find((item) => item.name.toLowerCase() === String(args?.name ?? '').toLowerCase());
      if (!plugin) return { error: 'not-found', message: '目录中没有该插件' };
      return { plugin, stepCode: publicPluginToStep(plugin) };
    }
    case 'compatibility_check': {
      if (args?.confirm !== true) return { dryRun: true, repo: args?.repo, message: 'dry-run：不会克隆仓库。确认后以 confirm=true 重新调用。' };
      return inspectRepository(args.repo, args.subpath, args.branch);
    }
    case 'install_plan': {
      const catalog = await getCatalog();
      const plugin = catalog.plugins.find((item) => item.name.toLowerCase() === String(args?.name ?? '').toLowerCase());
      if (!plugin) return { error: 'not-found', message: '目录中没有该插件' };
      const step = publicPluginToStep(plugin);
      return {
        name: plugin.name,
        source: plugin.url,
        stepCode: step,
        commands: step.compatible === false ? [] : [
          `/plugin marketplace add ${plugin.url}`,
          `/plugin install ${plugin.name}`,
          '/mcp',
        ],
        note: '社区目录主要面向 DSH/Cordis；只有仓库根目录本身是 Step Code 市场时才能直接 marketplace add。单插件仓库请先克隆到本地，再从插件目录导入。当前命令不会执行安装。',
      };
    }
    case 'marketplace_install': {
      if (args?.confirm !== true) return { dryRun: true, name: args?.name, message: 'dry-run：不会写入插件目录。确认后以 confirm=true 重新调用。' };
      return installFromMarketplace({ name: args.name, marketplace: args.marketplace, pluginsDir: pluginsDir() });
    }
    case 'marketplace_uninstall': {
      if (args?.confirm !== true) return { dryRun: true, name: args?.name, message: 'dry-run：不会删除插件。确认后以 confirm=true 重新调用。' };
      return uninstall(args.name, pluginsDir());
    }
    case 'list_installed':
      return listInstalled(pluginsDir(), projectPluginsDir());
    case 'favorite_set':
      return setFavorite(args?.name, args?.enabled !== false);
    case 'group_set':
      return setGroup(args?.name, args?.group);
    case 'note_set':
      return setNote(args?.name, args?.note);
    case 'library_list':
      return loadState();
    case 'backup_create':
      return createBackup(pluginsDir());
    case 'backup_restore':
      if (args?.confirm !== true) return { dryRun: true, path: args?.path, message: 'dry-run：不会恢复状态。确认后以 confirm=true 重新调用。' };
      return restoreBackup(args.path, pluginsDir());
    case 'updates_check':
      return checkUpdates((await listInstalled(pluginsDir())).plugins, await getCatalog());
    case 'diagnostics':
      return diagnostics(pluginsDir(), projectPluginsDir());
    default:
      return null;
  }
}

const rl = createInterface({ input: process.stdin });
const send = (message) => process.stdout.write(`${JSON.stringify(message)}\n`);
rl.on('line', (line) => {
  if (!line.trim()) return;
  let request;
  try { request = JSON.parse(line); }
  catch { send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); return; }
  if (!request || typeof request !== 'object' || Array.isArray(request) || (request.jsonrpc !== undefined && request.jsonrpc !== '2.0') || typeof request.method !== 'string') {
    send({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } });
    return;
  }
  const { id, method, params } = request;
  const reply = (message) => { if (Object.hasOwn(request, 'id')) send(message); };
  if (method === 'initialize') {
    reply({ jsonrpc: '2.0', id, result: { protocolVersion: '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'step-plugin-market', version: VERSION } } });
    return;
  }
  if (method?.startsWith('notifications/')) return;
  if (method === 'ping') { reply({ jsonrpc: '2.0', id, result: {} }); return; }
  if (method === 'tools/list') { reply({ jsonrpc: '2.0', id, result: { tools: TOOLS } }); return; }
  if (method === 'tools/call') {
    void handleCall(params?.name, params?.arguments).then((result) => {
      if (result === null) { reply({ jsonrpc: '2.0', id, error: { code: -32602, message: `Unknown tool: ${params?.name}` } }); return; }
      if (result?.error) { reply({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: result.message ?? result.error }], isError: true, structuredContent: result } }); return; }
      reply({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result } });
    }).catch((error) => {
      reply({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: `工具执行失败：${error?.message ?? error}` }], isError: true } });
    });
    return;
  }
  reply({ jsonrpc: '2.0', id: id ?? null, error: { code: -32601, message: `Method not found: ${method}` } });
});
