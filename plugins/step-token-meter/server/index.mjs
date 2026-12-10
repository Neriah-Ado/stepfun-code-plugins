#!/usr/bin/env node
/**
 * step-token-meter MCP server（stdio JSON-RPC，零依赖；协议与 @modelcontextprotocol/sdk 兼容）。
 * TM-110-1/2：工具 get_usage(range)、get_usage_by_model(range)；单价表热加载。
 * 目录解析：环境变量 STEP_TOKEN_METER_DIR（默认 ~/.stepcode/projects）。
 * 单价覆盖：环境变量 STEP_TOKEN_METER_PRICES 或插件目录 config/prices.json（mtime 热加载）。
 */
import { createInterface } from 'node:readline';
import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { parseSessionText, aggregate, loadPrices, loadPriceOverride, DEFAULT_PRICES, costOf, dayOf } from './lib.mjs';

const PLUGIN_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
const VERSION = JSON.parse(readFileSync(join(PLUGIN_DIR, 'step.plugin.json'), 'utf8')).version;

function sessionDir() {
  return process.env.STEP_TOKEN_METER_DIR || join(homedir(), '.stepcode', 'projects');
}

// 只读遍历 *.jsonl；目录不存在/不可读 → 空结果 + 警告，绝不抛错
function collectRecords() {
  const root = sessionDir();
  const records = [];
  const warnings = [];
  const stack = [{ dir: root, depth: 0 }];
  const limits = { files: 10000, bytes: 512 * 1024 * 1024, fileBytes: 64 * 1024 * 1024, depth: 64 };
  let files = 0;
  let bytes = 0;
  let truncated = false;
  const warn = (message) => {
    if (warnings.length < 20) warnings.push(message);
    else truncated = true;
  };
  while (stack.length) {
    const { dir, depth } = stack.pop();
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      warn(`unreadable-dir: ${dir}`);
      continue;
    }
    for (const entry of entries) {
      if (files >= limits.files || bytes >= limits.bytes) { truncated = true; break; }
      const path = join(dir, entry.name);
      if (entry.isSymbolicLink()) {
        warn(`skipped-symlink: ${path}`);
      } else if (entry.isDirectory()) {
        if (depth + 1 < limits.depth) stack.push({ dir: path, depth: depth + 1 });
        else truncated = true;
      } else if (entry.name.endsWith('.jsonl')) {
        try {
          const size = statSync(path).size;
          if (size > limits.fileBytes || bytes + size > limits.bytes) { truncated = true; continue; }
          const parsed = parseSessionText(readFileSync(path, 'utf8'));
          for (const record of parsed.records) records.push(record);
          for (const warning of parsed.warnings) warn(warning);
          files += 1;
          bytes += size;
        } catch {
          warn(`unreadable-file: ${path}`);
        }
      }
    }
  }
  if (!existsSync(root)) warn(`no-session-dir: ${root}`);
  if (truncated) warn('scan-truncated: 已达到文件数、深度或字节预算');
  return { records, warnings };
}

function inRange(timestamp, range) {
  if (!range || range === 'all') return true;
  const day = dayOf(timestamp);
  const today = new Date().toISOString().slice(0, 10);
  const m = /^(\d+)d$/.exec(String(range));
  if (m) {
    const days = Number(m[1]);
    const from = new Date(Date.now() - (days - 1) * 86400000).toISOString().slice(0, 10);
    return day !== 'unknown' && day >= from && day <= today;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(range))) return day === range;
  return true;
}

function currentPrices() {
  const overridePath = process.env.STEP_TOKEN_METER_PRICES || join(PLUGIN_DIR, 'config', 'prices.json');
  return loadPrices(DEFAULT_PRICES, loadPriceOverride(overridePath));
}

function sumRecords(records, keyFn) {
  const buckets = new Map();
  const prices = currentPrices();
  for (const record of records) {
    const key = keyFn(record);
    const bucket = buckets.get(key) ?? { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0, cost: 0, count: 0 };
    for (const field of ['input', 'output', 'cacheRead', 'cacheWrite', 'total']) bucket[field] += record[field];
    bucket.cost += costOf(record, prices).cost;
    bucket.count += 1;
    buckets.set(key, bucket);
  }
  return buckets;
}

function toolGetUsage(range) {
  const { records, warnings } = collectRecords();
  const scoped = records.filter((r) => inRange(r.timestamp, range));
  const buckets = sumRecords(scoped, (r) => dayOf(r.timestamp));
  const entries = [...buckets.entries()]
    .sort(([a], [b]) => (a === 'unknown' ? 1 : b === 'unknown' ? -1 : a < b ? -1 : 1))
    .map(([day, bucket]) => ({ day, input: bucket.input, output: bucket.output, cacheRead: bucket.cacheRead, cacheWrite: bucket.cacheWrite, total: bucket.total, cost: Math.round(bucket.cost * 1e4) / 1e4 }));
  return { range: range ?? 'all', days: entries, grandTotal: scoped.reduce((s, r) => s + r.total, 0), warnings: warnings.slice(0, 20), note: '成本为按公开单价的粗估，未含套餐折扣' };
}

function toolGetUsageByModel(range) {
  const { records, warnings } = collectRecords();
  const scoped = records.filter((r) => inRange(r.timestamp, range));
  const buckets = sumRecords(scoped, (r) => r.model);
  const entries = [...buckets.entries()]
    .sort(([, left], [, right]) => right.total - left.total)
    .map(([model, bucket]) => ({ model, input: bucket.input, output: bucket.output, cacheRead: bucket.cacheRead, cacheWrite: bucket.cacheWrite, total: bucket.total, cost: Math.round(bucket.cost * 1e4) / 1e4 }));
  return { range: range ?? 'all', models: entries, warnings: warnings.slice(0, 20) };
}

const TOOLS = [
  {
    name: 'get_usage',
    description: '按日聚合本地 Step Code 会话 token 消耗与成本粗估。参数 range："all"、天数（如 "7d"）或 YYYY-MM-DD。',
    inputSchema: { type: 'object', properties: { range: { type: 'string', description: 'all / Nd / YYYY-MM-DD' } } },
  },
  {
    name: 'get_usage_by_model',
    description: '按模型聚合本地会话 token 消耗与成本粗估。参数同 get_usage。',
    inputSchema: { type: 'object', properties: { range: { type: 'string' } } },
  },
];

function handleCall(name, args) {
  switch (name) {
    case 'get_usage':
      return toolGetUsage(args?.range);
    case 'get_usage_by_model':
      return toolGetUsageByModel(args?.range);
    default:
      return null;
  }
}

const server = {
  protocolVersion: '2024-11-05',
  capabilities: { tools: {} },
  serverInfo: { name: 'step-token-meter', version: VERSION },
};

const rl = createInterface({ input: process.stdin });
const send = (msg) => process.stdout.write(`${JSON.stringify(msg)}\n`);

rl.on('line', (line) => {
  if (!line.trim()) return;
  let req;
  try {
    req = JSON.parse(line);
  } catch {
    send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
    return;
  }
  if (!req || typeof req !== 'object' || Array.isArray(req) || (req.jsonrpc !== undefined && req.jsonrpc !== '2.0') || typeof req.method !== 'string') {
    send({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } });
    return;
  }
  const { id, method, params } = req;
  const reply = (message) => { if (Object.hasOwn(req, 'id')) send(message); };
  if (method === 'initialize') {
    reply({ jsonrpc: '2.0', id, result: server });
    return;
  }
  if (method === 'notifications/initialized' || method?.startsWith('notifications/')) return;
  if (method === 'ping') {
    reply({ jsonrpc: '2.0', id, result: {} });
    return;
  }
  if (method === 'tools/list') {
    reply({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
    return;
  }
  if (method === 'tools/call') {
    let result;
    try {
      result = handleCall(params?.name, params?.arguments);
    } catch (error) {
      reply({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: `工具执行失败：${error?.message ?? String(error)}` }], isError: true } });
      return;
    }
    if (result === null) {
      reply({ jsonrpc: '2.0', id, error: { code: -32602, message: `Unknown tool: ${params?.name}` } });
      return;
    }
    reply({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }], structuredContent: result } });
    return;
  }
  reply({ jsonrpc: '2.0', id: id ?? null, error: { code: -32601, message: `Method not found: ${method}` } });
});
