import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';

const SAFE_ID = /^[a-z0-9][a-z0-9._-]*$/;
const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const SKILL_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const FORBIDDEN_KEYS = ['hooks', 'lspServers'];

function isRecord(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function contained(root, target) {
  try {
    const rel = relative(realpathSync(root), realpathSync(target));
    return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
  } catch {
    return false;
  }
}

function frontmatter(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);
  if (!match) return null;
  const values = {};
  for (const line of match[1].split(/\r?\n/)) {
    const item = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line);
    if (!item) continue;
    let value = item[2].trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    values[item[1]] = value;
  }
  return values;
}

function collectSkillFiles(target) {
  if (statSync(target).isFile()) return basename(target) === 'SKILL.md' ? [target] : [];
  const files = [];
  const stack = [target];
  while (stack.length) {
    const dir = stack.pop();
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
      const path = join(dir, entry.name);
      if (entry.isDirectory()) stack.push(path);
      else if (entry.isFile() && entry.name === 'SKILL.md') files.push(path);
    }
  }
  return files;
}

function collectCommandFiles(target) {
  if (statSync(target).isFile()) return target.endsWith('.md') ? [target] : [];
  return readdirSync(target, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.md'))
    .map((entry) => join(target, entry.name));
}

function validateResourcePath(pluginDir, value, label, errors) {
  if (typeof value !== 'string' || !value.trim()) {
    errors.push(`${label}: 必须是非空相对路径`);
    return null;
  }
  const target = resolve(pluginDir, value);
  if (!contained(pluginDir, target)) {
    errors.push(`${label}: 路径逃逸或不存在：${value}`);
    return null;
  }
  return target;
}

function validateMarkdownResource(path, kind, errors) {
  let text;
  try { text = readFileSync(path, 'utf8'); }
  catch (error) { errors.push(`${kind}: 无法读取 ${path}: ${error.message}`); return; }
  const meta = frontmatter(text);
  if (!meta) {
    errors.push(`${kind}: 缺少 frontmatter: ${path}`);
    return;
  }
  if (kind === 'skill') {
    if (!SKILL_NAME.test(meta.name ?? '') || (meta.name ?? '').length > 64) errors.push(`skill: name 非法: ${path}`);
    if (typeof meta.description !== 'string' || !meta.description.trim() || meta.description.length > 1024) errors.push(`skill: description 非法: ${path}`);
  } else {
    if (typeof meta.description !== 'string' || !meta.description.trim()) errors.push(`${kind}: description 缺失: ${path}`);
  }
}

function validateMcpServers(pluginDir, value, errors) {
  if (typeof value === 'string') {
    const path = validateResourcePath(pluginDir, value, 'mcpServers', errors);
    if (!path) return;
    try {
      if (!isRecord(JSON.parse(readFileSync(path, 'utf8')))) errors.push('mcpServers: 声明文件必须是 JSON 对象');
    } catch (error) { errors.push(`mcpServers: 声明文件解析失败: ${error.message}`); }
    return;
  }
  if (!isRecord(value)) { errors.push('mcpServers: 必须是对象或相对 JSON 路径'); return; }
  for (const [name, declaration] of Object.entries(value)) {
    if (!isRecord(declaration)) { errors.push(`mcpServers.${name}: 必须是对象`); continue; }
    if (typeof declaration.command !== 'string' && typeof declaration.url !== 'string') errors.push(`mcpServers.${name}: 缺少 command/url`);
    if (declaration.args !== undefined && (!Array.isArray(declaration.args) || declaration.args.some((arg) => typeof arg !== 'string'))) errors.push(`mcpServers.${name}.args: 必须是字符串数组`);
    if (declaration.env !== undefined && (!isRecord(declaration.env) || Object.values(declaration.env).some((item) => typeof item !== 'string'))) errors.push(`mcpServers.${name}.env: 必须是字符串对象`);
    if (declaration.cwd !== undefined) validateResourcePath(pluginDir, declaration.cwd, `mcpServers.${name}.cwd`, errors);
    for (const key of ['startup_timeout_sec', 'tool_timeout_sec']) {
      if (declaration[key] !== undefined && (!Number.isFinite(declaration[key]) || declaration[key] <= 0)) errors.push(`mcpServers.${name}.${key}: 必须是正数`);
    }
  }
}

export function inspectPluginManifest(pluginDir) {
  const errors = [];
  const manifestPath = join(pluginDir, 'step.plugin.json');
  if (!existsSync(manifestPath)) return { manifest: null, errors: ['缺少 step.plugin.json'] };
  try {
    if (statSync(manifestPath).size >= 512 * 1024) errors.push('清单必须小于 512 KiB');
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    if (!isRecord(manifest)) return { manifest: null, errors: ['清单必须是 JSON 对象'] };
    if (!SAFE_ID.test(manifest.id ?? '')) errors.push('id 非法');
    if (manifest.id !== basename(pluginDir)) errors.push('id 与目录名不一致');
    if (!SEMVER.test(manifest.version ?? '')) errors.push('version 不是 semver');
    for (const key of FORBIDDEN_KEYS) if (key in manifest) errors.push(`包含不支持的字段 ${key}`);
    for (const key of ['name', 'description']) if (manifest[key] !== undefined && typeof manifest[key] !== 'string') errors.push(`${key}: 必须是字符串`);
    if (manifest.entry !== undefined) validateResourcePath(pluginDir, manifest.entry, 'entry', errors);
    for (const key of ['skills', 'commands', 'agents']) {
      if (manifest[key] === undefined) continue;
      if (!Array.isArray(manifest[key])) { errors.push(`${key}: 必须是相对路径数组`); continue; }
      for (const [index, value] of manifest[key].entries()) {
        const target = validateResourcePath(pluginDir, value, `${key}[${index}]`, errors);
        if (!target) continue;
        if (key === 'skills') for (const file of collectSkillFiles(target)) validateMarkdownResource(file, 'skill', errors);
        if (key === 'commands') for (const file of collectCommandFiles(target)) validateMarkdownResource(file, 'command', errors);
        if (key === 'agents') for (const file of collectCommandFiles(target)) validateMarkdownResource(file, 'agent', errors);
      }
    }
    if (manifest.mcpServers !== undefined) validateMcpServers(pluginDir, manifest.mcpServers, errors);
    if (manifest.provision !== undefined) {
      if (!isRecord(manifest.provision) || typeof manifest.provision.command !== 'string' || !manifest.provision.command.trim()) errors.push('provision: 缺少 command');
      if (manifest.provision?.requiresEnv !== undefined && (!Array.isArray(manifest.provision.requiresEnv) || manifest.provision.requiresEnv.some((item) => typeof item !== 'string' || !item.trim()))) errors.push('provision.requiresEnv: 必须是环境变量名数组');
    }
    return { manifest, errors };
  } catch (error) {
    return { manifest: null, errors: [`清单解析失败：${error?.message ?? error}`] };
  }
}
