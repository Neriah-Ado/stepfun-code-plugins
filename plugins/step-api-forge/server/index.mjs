#!/usr/bin/env node
/**
 * step-api-forge MCP server（stdio JSON-RPC，零依赖；协议与 @modelcontextprotocol/sdk 兼容）。
 * 工具：validate_spec / generate_ts_client / generate_mock / generate_docs / diff_spec / generate_python_sdk。
 */
import { createInterface } from 'node:readline';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateOpenApi, generateTsClient, generateMockServer, generateDocsPage, diffOpenApi, generatePythonSdk } from './lib.mjs';

const PLUGIN_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
const VERSION = JSON.parse(readFileSync(join(PLUGIN_DIR, 'step.plugin.json'), 'utf8')).version;

const TOOLS = [
  { name: 'validate_spec', description: 'OpenAPI 3.0/3.1 结构校验', inputSchema: { type: 'object', properties: { specPath: { type: 'string' } }, required: ['specPath'] } },
  { name: 'generate_ts_client', description: '生成 TypeScript fetch 客户端（产物文本返回，落盘由调用方执行）', inputSchema: { type: 'object', properties: { specPath: { type: 'string' }, baseUrl: { type: 'string' } }, required: ['specPath'] } },
  { name: 'generate_mock', description: '生成 express/MSW mock server 代码（v1.1.0）', inputSchema: { type: 'object', properties: { specPath: { type: 'string' }, style: { type: 'string', enum: ['express', 'msw'] } }, required: ['specPath'] } },
  { name: 'generate_docs', description: '生成 API 参考文档 HTML（v1.1.0）', inputSchema: { type: 'object', properties: { specPath: { type: 'string' } }, required: ['specPath'] } },
  { name: 'diff_spec', description: '两版 spec 对比，报告 breaking changes（v1.2.0）', inputSchema: { type: 'object', properties: { oldSpecPath: { type: 'string' }, newSpecPath: { type: 'string' } }, required: ['oldSpecPath', 'newSpecPath'] } },
  { name: 'generate_python_sdk', description: '生成 Python requests SDK（v1.3.0）', inputSchema: { type: 'object', properties: { specPath: { type: 'string' } }, required: ['specPath'] } },
];

const loadSpec = (p) => {
  if (!p || !existsSync(p)) return null;
  try {
    return JSON.parse(readFileSync(p, 'utf8'));
  } catch {
    return null;
  }
};

function handleCall(name, args) {
  const spec = loadSpec(args?.specPath ?? args?.oldSpecPath);
  if ((args?.specPath || args?.oldSpecPath) && !spec) return { error: 'spec-not-found-or-invalid-json' };
  switch (name) {
    case 'validate_spec':
      return validateOpenApi(spec);
    case 'generate_ts_client':
      return generateTsClient(spec, { baseUrl: args?.baseUrl });
    case 'generate_mock':
      return generateMockServer(spec, { style: args?.style ?? 'express' });
    case 'generate_docs':
      return generateDocsPage(spec);
    case 'diff_spec': {
      const newSpec = loadSpec(args?.newSpecPath);
      if (!newSpec) return { error: 'new-spec-not-found-or-invalid-json' };
      return diffOpenApi(spec, newSpec);
    }
    case 'generate_python_sdk':
      return generatePythonSdk(spec);
    default:
      return null;
  }
}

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
    reply({ jsonrpc: '2.0', id, result: { protocolVersion: '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'step-api-forge', version: VERSION } } });
    return;
  }
  if (method?.startsWith('notifications/')) return;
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
