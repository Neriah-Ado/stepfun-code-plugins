import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile, writeFile, mkdir, readdir, stat, rename, cp, mkdtemp, rm } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
export const DEFAULT_CATALOG_URL = 'https://awesome-dsh-plugin.com/plugins.json';
export const MAX_CATALOG_BYTES = 64 * 1024 * 1024;
const MAX_MANIFEST_BYTES = 512 * 1024;
const SAFE_ID = /^[a-z0-9][a-z0-9._-]*$/;
const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

export class MarketError extends Error {
  constructor(code, message, status = 0) {
    super(message);
    this.name = 'MarketError';
    this.code = code;
    this.status = status;
  }
}

export function storageRoot(env = process.env) {
  return env.STEPCODE_STORAGE_ROOT_DIR?.trim() || join(env.HOME?.trim() || env.USERPROFILE?.trim() || homedir(), env.STEPCODE_CONFIG_DIR?.trim() || '.stepcode');
}

export function contained(root, target) {
  const rel = relative(resolve(root), resolve(target));
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
}

export function safeId(value) {
  return typeof value === 'string' && SAFE_ID.test(value) && value !== '.' && value !== '..';
}

export function normalizePlugin(input, index = 0) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const rawName = typeof input.name === 'string' ? input.name.trim() : '';
  const name = rawName.includes('#') ? rawName.split('#').at(-1) : rawName;
  const normalizedName = name.toLowerCase();
  if (!safeId(normalizedName)) return null;
  const description = input.description && typeof input.description === 'object'
    ? { zh: String(input.description.zh ?? ''), en: String(input.description.en ?? '') }
    : { zh: String(input.description ?? ''), en: String(input.description ?? '') };
  const category = Array.isArray(input.category) ? input.category.filter((item) => typeof item === 'string') : [input.category].filter((item) => typeof item === 'string');
  return {
    name: normalizedName,
    displayName: rawName,
    owner: typeof input.owner === 'string' ? input.owner : '',
    url: typeof input.url === 'string' ? input.url : '',
    category,
    description,
    npm: typeof input.npm === 'string' ? input.npm : null,
    tarball: typeof input.tarball === 'string' ? input.tarball : null,
    version: typeof input.version === 'string' ? input.version : null,
    install: typeof input.install === 'string' ? input.install : '',
    added: typeof input.added === 'string' ? input.added : '',
    capabilities: Array.isArray(input.capabilities) ? input.capabilities.filter((item) => typeof item === 'string') : null,
    deprecated: input.deprecated === true,
    replacement: typeof input.replacement === 'string' ? input.replacement : null,
    source: input.source && typeof input.source === 'object' ? { id: String(input.source.id ?? ''), label: String(input.source.label?.zh ?? input.source.label ?? '') } : null,
    _index: index,
  };
}

export function normalizeCatalog(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.plugins)) throw new MarketError('invalid-catalog', '目录格式无效：缺少 plugins 数组');
  const plugins = [];
  const seen = new Set();
  let skipped = 0;
  for (const item of raw.plugins) {
    const plugin = normalizePlugin(item, plugins.length);
    if (plugin && !seen.has(plugin.name)) {
      seen.add(plugin.name);
      plugins.push(plugin);
    } else {
      skipped += 1;
    }
  }
  if (!plugins.length) throw new MarketError('empty-catalog', '目录中没有可用插件');
  const search = plugins.map((plugin) => `${plugin.name}\n${plugin.displayName}\n${plugin.owner}\n${plugin.description.zh}\n${plugin.description.en}\n${plugin.category.join(' ')}`.toLowerCase());
  return {
    name: String(raw.name ?? 'DSH Plugin Catalog'),
    updated: String(raw.updated ?? ''),
    count: plugins.length,
    skipped,
    categories: raw.categories && typeof raw.categories === 'object' ? raw.categories : {},
    plugins,
    search,
  };
}

export function restoreCatalog(catalog) {
  if (!catalog || !Array.isArray(catalog.plugins)) throw new MarketError('invalid-catalog', '缓存目录格式无效');
  const plugins = [];
  const seen = new Set();
  for (let index = 0; index < catalog.plugins.length; index += 1) {
    const plugin = normalizePlugin(catalog.plugins[index], index);
    if (plugin && !seen.has(plugin.name)) {
      seen.add(plugin.name);
      plugins.push(plugin);
    }
  }
  if (!plugins.length) throw new MarketError('empty-catalog', '缓存目录为空');
  const search = plugins.map((plugin) => `${plugin.name}\n${plugin.displayName}\n${plugin.owner}\n${plugin.description.zh}\n${plugin.description.en}\n${plugin.category.join(' ')}`.toLowerCase());
  return { ...catalog, count: plugins.length, plugins, search };
}

export function summarizePlugin(plugin) {
  return {
    name: plugin.name,
    displayName: plugin.displayName,
    owner: plugin.owner,
    url: plugin.url,
    category: plugin.category,
    description: plugin.description,
    version: plugin.version,
    capabilities: plugin.capabilities,
    deprecated: plugin.deprecated,
  };
}

export function searchCatalog(catalog, { query = '', category = '', limit = 20, cursor = 0 } = {}) {
  const q = String(query).trim().toLowerCase();
  const cat = String(category).trim().toLowerCase();
  const start = Math.max(0, Math.floor(Number(cursor) || 0));
  const max = Math.max(1, Math.min(Math.floor(Number(limit) || 20), 100));
  const matches = [];
  let total = 0;
  for (let i = 0; i < catalog.plugins.length; i += 1) {
    const plugin = catalog.plugins[i];
    if (cat && !plugin.category.some((item) => item.toLowerCase() === cat)) continue;
    if (q && !catalog.search[i].includes(q)) continue;
    total += 1;
    if (total > start && matches.length < max) matches.push(plugin);
  }
  return {
    total,
    items: matches.map(summarizePlugin),
    nextCursor: start + max < total ? start + max : null,
    scanned: catalog.plugins.length,
  };
}

export function publicPluginToStep(plugin) {
  const parsed = parseSourceUrl(plugin.url);
  if (!parsed) return { compatible: false, reason: '来源不是受支持的 GitHub 仓库', repo: null, subpath: null };
  return {
    compatible: null,
    reason: '需要验证仓库内存在 step.plugin.json 或 .claude-plugin/plugin.json',
    repo: parsed.repo,
    subpath: parsed.subpath,
    branch: parsed.branch,
  };
}

export function parseSourceUrl(value) {
  if (typeof value !== 'string') return null;
  const match = /^https:\/\/github\.com\/([^/]+\/[^/]+?)(?:\/tree\/([^/]+)\/(.+?))?\/?$/.exec(value.trim());
  if (!match || !REPO_RE.test(match[1])) return null;
  const subpath = match[3] ?? null;
  if (subpath && subpath.split('/').some((part) => !part || part === '.' || part === '..')) return null;
  return { repo: match[1], branch: match[2] ?? null, subpath };
}

export async function readBoundedResponse(response, maxBytes = MAX_CATALOG_BYTES) {
  if (!response.ok) throw new MarketError('http-error', `目录请求失败：HTTP ${response.status}`, response.status);
  const declared = Number(response.headers.get('content-length') || 0);
  if (declared > maxBytes) throw new MarketError('catalog-too-large', `目录超过 ${maxBytes / 1024 / 1024} MB 上限`);
  if (!response.body?.getReader) {
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length > maxBytes) throw new MarketError('catalog-too-large', '目录超过大小上限');
    return buffer;
  }
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel().catch(() => {});
      throw new MarketError('catalog-too-large', `目录超过 ${maxBytes / 1024 / 1024} MB 上限`);
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks, size);
}

export async function fetchPublicCatalog({ url = DEFAULT_CATALOG_URL, etag, modified, fetchImpl = fetch } = {}) {
  let response;
  try {
    const headers = { accept: 'application/json', 'user-agent': 'step-plugin-market/1.0' };
    if (etag) headers['if-none-match'] = etag;
    if (modified) headers['if-modified-since'] = modified;
    response = await fetchImpl(url, { headers, signal: AbortSignal.timeout(30000) });
  } catch (error) {
    throw new MarketError('network-error', `目录请求失败：${error?.message ?? error}`);
  }
  if (response.status === 304) return { notModified: true };
  const bytes = await readBoundedResponse(response);
  let raw;
  try { raw = JSON.parse(bytes.toString('utf8')); }
  catch { throw new MarketError('invalid-json', '目录不是合法 JSON'); }
  return {
    notModified: false,
    catalog: normalizeCatalog(raw),
    etag: response.headers.get('etag'),
    modified: response.headers.get('last-modified'),
    bytes: bytes.length,
  };
}
