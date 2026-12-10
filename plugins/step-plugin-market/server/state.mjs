import { existsSync } from 'node:fs';
import { readFile, writeFile, mkdir, readdir, stat, lstat, realpath, rename, cp, mkdtemp, rm } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve, delimiter } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { contained, safeId, storageRoot } from './lib.mjs';

const execFileAsync = promisify(execFile);
const SAFE_NAME = /^[a-z0-9][a-z0-9._-]*$/;
const REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const FORBIDDEN = ['hooks', 'lspServers'];

async function realContained(root, target) {
  try {
    const [realRoot, realTarget] = await Promise.all([realpath(root), realpath(target)]);
    const rel = relative(realRoot, realTarget);
    return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
  } catch {
    return false;
  }
}

function normalizeSubpath(value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') throw new Error('subpath 必须是字符串');
  const normalized = value.trim().replace(/\\/g, '/');
  if (!normalized || normalized.startsWith('/') || normalized.startsWith('-') || /^[A-Za-z]:/.test(normalized)) throw new Error('subpath 必须是市场目录内的相对路径');
  const parts = normalized.split('/');
  if (parts.some((part) => !part || part === '.' || part === '..')) throw new Error('subpath 包含非法路径段');
  return parts.join('/');
}

function normalizeBranch(value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') throw new Error('branch 必须是字符串');
  const branch = value.trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9._/-]{0,254}$/.test(branch) || branch.includes('..') || branch.includes('//') || branch.startsWith('/') || branch.endsWith('/') || branch.endsWith('.')) throw new Error('branch 不是合法的 Git 引用');
  return branch;
}

async function assertNoEscapingSymlinks(root) {
  const realRoot = await realpath(root);
  const stack = [root];
  while (stack.length) {
    const dir = stack.pop();
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isSymbolicLink()) {
        if (!(await realContained(realRoot, path))) throw new Error(`插件包含越界符号链接：${entry.name}`);
      } else if (entry.isDirectory()) {
        stack.push(path);
      }
    }
  }
}

export function marketPaths(env = process.env) {
  const root = join(storageRoot(env), 'plugin-market');
  return { root, state: join(root, 'state.json'), cache: join(root, 'catalog.json'), backups: join(root, 'backups') };
}

async function readJson(path, fallback) {
  try { return JSON.parse(await readFile(path, 'utf8')); }
  catch { return fallback; }
}

export function defaultState() {
  return { version: 1, favorites: [], groups: {}, notes: {}, backups: [] };
}

export async function loadState(env = process.env) {
  const value = await readJson(marketPaths(env).state, null);
  if (!value || typeof value !== 'object') return defaultState();
  return {
    version: 1,
    favorites: Array.isArray(value.favorites) ? value.favorites.filter(safeId) : [],
    groups: value.groups && typeof value.groups === 'object' && !Array.isArray(value.groups) ? value.groups : {},
    notes: value.notes && typeof value.notes === 'object' && !Array.isArray(value.notes) ? value.notes : {},
    backups: Array.isArray(value.backups) ? value.backups.slice(-20) : [],
  };
}

export async function saveState(state, env = process.env) {
  const path = marketPaths(env).state;
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  const temporary = `${path}.tmp-${process.pid}`;
  await writeFile(temporary, `${JSON.stringify(state, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
  await rename(temporary, path);
  return path;
}

export async function setFavorite(name, enabled = true, env = process.env) {
  if (!safeId(name)) throw new Error('插件名称非法');
  const state = await loadState(env);
  const set = new Set(state.favorites);
  if (enabled) set.add(name); else set.delete(name);
  state.favorites = [...set].sort();
  await saveState(state, env);
  return { favorites: state.favorites };
}

export async function setGroup(name, group, env = process.env) {
  if (!safeId(name)) throw new Error('插件名称非法');
  const clean = String(group ?? '').trim();
  if (clean && !SAFE_NAME.test(clean)) throw new Error('分组名称非法');
  const state = await loadState(env);
  if (clean) state.groups[name] = clean; else delete state.groups[name];
  await saveState(state, env);
  return { groups: state.groups };
}

export async function setNote(name, note, env = process.env) {
  if (!safeId(name)) throw new Error('插件名称非法');
  const state = await loadState(env);
  const text = String(note ?? '').slice(0, 500);
  if (text) state.notes[name] = text; else delete state.notes[name];
  await saveState(state, env);
  return { notes: state.notes };
}

export async function listInstalled(userDir, projectDir) {
  const roots = [];
  if (projectDir) roots.push({ path: projectDir, source: 'project' });
  if (userDir) roots.push({ path: userDir, source: 'user' });
  const byId = new Map();
  const warnings = [];
  for (const root of roots) {
    let entries;
    try { entries = await readdir(root.path, { withFileTypes: true }); }
    catch { continue; }
    for (const entry of entries) {
      if (!entry.isDirectory() || !SAFE_NAME.test(entry.name)) continue;
      const pluginDir = join(root.path, entry.name);
      let manifest;
      try {
        const raw = await readFile(join(pluginDir, 'step.plugin.json'), 'utf8');
        if (Buffer.byteLength(raw) > 512 * 1024) throw new Error('manifest too large');
        manifest = JSON.parse(raw);
      } catch {
        try {
          const raw = await readFile(join(pluginDir, '.claude-plugin', 'plugin.json'), 'utf8');
          if (Buffer.byteLength(raw) > 512 * 1024) throw new Error('manifest too large');
          manifest = JSON.parse(raw);
        } catch { continue; }
      }
      if (!manifest || !safeId(manifest.id)) { warnings.push(`${entry.name}: 清单 id 非法`); continue; }
      const errors = [];
      for (const key of FORBIDDEN) if (key in manifest) errors.push(`不支持的字段 ${key}`);
      for (const key of ['skills', 'commands', 'agents']) {
        if (manifest[key] === undefined) continue;
        if (!Array.isArray(manifest[key])) { errors.push(`${key} 必须是路径数组`); continue; }
        for (const item of manifest[key]) {
          if (typeof item !== 'string') { errors.push(`${key} 包含非字符串路径`); continue; }
          const target = resolve(pluginDir, item);
          if (!(await realContained(pluginDir, target))) errors.push(`${key} 资源无效或逃逸：${item}`);
        }
      }
      if (manifest.entry !== undefined) {
        const target = resolve(pluginDir, manifest.entry);
        if (typeof manifest.entry !== 'string' || !(await realContained(pluginDir, target))) errors.push('entry 路径无效或逃逸');
      }
      if (typeof manifest.mcpServers === 'string') {
        const target = resolve(pluginDir, manifest.mcpServers);
        if (!(await realContained(pluginDir, target))) errors.push('mcpServers 声明路径无效或逃逸');
      }
      if (byId.has(manifest.id)) { warnings.push(`${manifest.id}: 重复插件，保留 project 优先项`); continue; }
      byId.set(manifest.id, {
        id: manifest.id,
        name: manifest.name ?? manifest.id,
        version: manifest.version ?? null,
        description: manifest.description ?? '',
        source: root.source,
        rootPath: pluginDir,
        mcpServers: manifest.mcpServers && typeof manifest.mcpServers === 'object' ? Object.keys(manifest.mcpServers) : typeof manifest.mcpServers === 'string' ? [manifest.mcpServers] : [],
        errors,
      });
    }
  }
  return { plugins: [...byId.values()].sort((a, b) => a.id.localeCompare(b.id)), warnings };
}

export async function inspectRepository(repo, subpath = null, branch = null) {
  if (!REPO_RE.test(repo)) throw new Error('仓库必须为 owner/repo');
  const safeSubpath = normalizeSubpath(subpath);
  const safeBranch = normalizeBranch(branch);
  const target = safeSubpath ? `${repo}/tree/${safeBranch ?? 'HEAD'}/${safeSubpath}` : repo;
  await mkdir(storageRoot(), { recursive: true, mode: 0o700 });
  const temp = await mkdtemp(join(storageRoot(), 'market-probe-'));
  try {
    await execFileAsync('git', ['clone', '--depth', '1', '--filter=blob:none', '--sparse', ...(safeBranch ? ['--branch', safeBranch] : []), `https://github.com/${repo}.git`, temp], { timeout: 30000, maxBuffer: 1024 * 1024 });
    await execFileAsync('git', ['-C', temp, 'sparse-checkout', 'set', '--', safeSubpath ?? '.'], { timeout: 30000, maxBuffer: 1024 * 1024 });
    const root = safeSubpath ? resolve(temp, safeSubpath) : temp;
    if (!(await realContained(temp, root))) throw new Error('插件 subpath 逃逸克隆目录');
    const candidates = [join(root, 'step.plugin.json'), join(root, '.claude-plugin', 'plugin.json')];
    for (const candidate of candidates) {
      try {
        const info = await stat(candidate);
        if (!info.isFile() || info.size > 512 * 1024) continue;
        const manifest = JSON.parse(await readFile(candidate, 'utf8'));
        if (!safeId(manifest.id)) continue;
        return { repo, target, manifest, compatible: true, reason: '发现 Step Code 清单' };
      } catch { /* try next */ }
    }
    return { repo, target, manifest: null, compatible: false, reason: '未发现 step.plugin.json 或 .claude-plugin/plugin.json' };
  } finally {
    await rm(temp, { recursive: true, force: true }).catch(() => {});
  }
}

export async function installFromMarketplace({ name, marketplace, pluginsDir }, env = process.env) {
  if (!safeId(name)) throw new Error('插件名称非法');
  const roots = env.STEP_PLUGIN_MARKET_MARKETPLACES
    ? env.STEP_PLUGIN_MARKET_MARKETPLACES.split(delimiter).filter(Boolean)
    : [join(storageRoot(env), 'marketplaces'), join(process.cwd(), '.stepcode', 'marketplaces')];
  let entry;
  for (const root of roots) {
    const manifestPath = join(root, '.step-plugin', 'marketplace.json');
    let market;
    try { market = JSON.parse(await readFile(manifestPath, 'utf8')); } catch { continue; }
    if (marketplace && market.name !== marketplace) continue;
    const found = (market.plugins ?? []).find((item) => item.name === name);
    if (found) { entry = { ...found, root, marketplace: market.name }; break; }
  }
  if (!entry) throw new Error(`本地市场未找到插件 ${name}${marketplace ? `@${marketplace}` : ''}`);
  if (entry.source !== undefined && typeof entry.source !== 'string') throw new Error('该插件来自远程 source，Step Code 当前只能安装本地市场条目');
  const source = resolve(entry.root, entry.source ?? join('plugins', name));
  if (!contained(entry.root, source) || !(await realContained(entry.root, source))) throw new Error('插件 source 逃逸市场目录');
  const sourceInfo = await stat(source);
  if (!sourceInfo.isDirectory()) throw new Error('插件 source 必须是目录');
  await assertNoEscapingSymlinks(source);
  const installedBefore = await listInstalled(pluginsDir);
  if (installedBefore.plugins.some((plugin) => plugin.id === name)) throw new Error(`插件已安装：${name}`);
  await mkdir(pluginsDir, { recursive: true, mode: 0o700 });
  const pluginsRoot = await realpath(pluginsDir);
  const target = resolve(pluginsRoot, name);
  if (dirname(target) !== pluginsRoot) throw new Error('插件目标路径非法');
  try { await lstat(target); throw new Error(`插件已安装：${target}`); } catch (error) { if (error.message.startsWith('插件已安装')) throw error; }
  try {
    await cp(source, target, { recursive: true, force: false, errorOnExist: true, verbatimSymlinks: true });
    const installed = await listInstalled(pluginsDir);
    return { installedPath: target, plugin: installed.plugins.find((item) => item.id === name) ?? null, restartRequired: true };
  } catch (error) {
    await rm(target, { recursive: true, force: true }).catch(() => {});
    throw error;
  }
}

export async function uninstall(name, pluginsDir) {
  if (!safeId(name)) throw new Error('插件名称非法');
  const pluginsRoot = await realpath(pluginsDir);
  const target = resolve(pluginsRoot, name);
  if (dirname(target) !== pluginsRoot) throw new Error('插件目标路径非法');
  await rm(target, { recursive: true, force: true });
  return { removedPath: target, restartRequired: true };
}

export async function createBackup(pluginsDir, env = process.env) {
  const installed = await listInstalled(pluginsDir);
  const state = await loadState(env);
  const document = { format: 'step-plugin-market-backup', version: 1, createdAt: new Date().toISOString(), plugins: installed.plugins, state };
  const bytes = Buffer.byteLength(JSON.stringify(document));
  if (bytes > 2 * 1024 * 1024) throw new Error('备份超过 2 MB 上限');
  const path = marketPaths(env).state;
  await mkdir(marketPaths(env).backups, { recursive: true, mode: 0o700 });
  const backupPath = join(marketPaths(env).backups, `backup-${Date.now()}.json`);
  await writeFile(backupPath, `${JSON.stringify(document, null, 2)}\n`, { mode: 0o600 });
  state.backups.push({ path: backupPath, createdAt: document.createdAt, count: installed.plugins.length, bytes });
  state.backups = state.backups.slice(-20);
  await saveState(state, env);
  return { path: backupPath, count: installed.plugins.length, bytes, statePath: path };
}

export async function restoreBackup(path, pluginsDir, env = process.env) {
  const resolved = resolve(path);
  if (!contained(marketPaths(env).backups, resolved) || !(await realContained(marketPaths(env).backups, resolved))) throw new Error('备份路径必须位于插件市场备份目录');
  const info = await stat(resolved);
  if (!info.isFile() || info.size > 2 * 1024 * 1024) throw new Error('备份文件无效或超过 2 MB 上限');
  const document = JSON.parse(await readFile(resolved, 'utf8'));
  if (document?.format !== 'step-plugin-market-backup' || document.version !== 1 || !Array.isArray(document.plugins)) throw new Error('备份格式无效');
  const current = await loadState(env);
  await saveState(document.state && typeof document.state === 'object' ? document.state : current, env);
  return { restored: document.plugins.length, note: '已恢复收藏、分组与备注；已安装插件文件不会被删除，缺失插件请按备份清单重新安装。' };
}

export async function checkUpdates(installed, catalog) {
  const byName = new Map(catalog.plugins.map((plugin) => [plugin.name.toLowerCase(), plugin]));
  const updates = [];
  for (const plugin of installed) {
    const remote = byName.get(plugin.id.toLowerCase());
    if (!remote?.version || !plugin.version || remote.version === plugin.version) continue;
    updates.push({ id: plugin.id, installed: plugin.version, available: remote.version, source: remote.url });
  }
  return { updates, checked: installed.length };
}

export async function diagnostics(pluginsDir, projectDir) {
  const installed = await listInstalled(pluginsDir, projectDir);
  const errors = [];
  for (const plugin of installed.plugins) errors.push(...plugin.errors.map((error) => `${plugin.id}: ${error}`));
  errors.push(...installed.warnings);
  return { ok: errors.length === 0, pluginCount: installed.plugins.length, mcpServerCount: installed.plugins.reduce((sum, plugin) => sum + plugin.mcpServers.length, 0), errors: errors.slice(0, 100) };
}
