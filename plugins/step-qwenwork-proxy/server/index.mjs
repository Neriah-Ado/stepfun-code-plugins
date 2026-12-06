#!/usr/bin/env node
/**
 * step-qwenwork-proxy MCP server.
 * stdio JSON-RPC，零第三方依赖；仅通过 EasyCLIProxyAPI 转发 QwenWork 别名请求。
 */
import { createInterface } from 'node:readline';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { listAliases } from './aliases.mjs';
import { ProxyError, proxyChat, proxyStatus } from './proxy.mjs';

const PLUGIN_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
const VERSION = JSON.parse(readFileSync(join(PLUGIN_DIR, 'step.plugin.json'), 'utf8')).version;
const MODEL_ENUM = listAliases().map((item) => item.alias);

const TOOLS = [
  {
    name: 'qwenwork_models',
    description: '列出 Step QwenWork Proxy 支持的 14 个客户端别名及其真实 QwenWork 源模型。',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'qwenwork_status',
    description: '检查 EasyCLIProxyAPI 连通性、模型数量和 QwenWork 别名可见性。',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'qwenwork_chat',
    description: '使用 qwenwork--* 别名调用 EasyCLIProxyAPI，并由现有 QwenWork OAuth provider 执行。',
    inputSchema: {
      type: 'object',
      properties: {
        model: { type: 'string', enum: MODEL_ENUM },
        messages: {
          type: 'array',
          minItems: 1,
          maxItems: 32,
          items: {
            type: 'object',
            properties: {
              role: { type: 'string', enum: ['system', 'user', 'assistant'] },
              content: { type: 'string', minLength: 1, maxLength: 200000 },
            },
            required: ['role', 'content'],
            additionalProperties: false,
          },
        },
        max_tokens: { type: 'integer', minimum: 1, maximum: 4096, default: 256 },
        temperature: { type: 'number', minimum: 0, maximum: 2 },
      },
      required: ['model', 'messages'],
      additionalProperties: false,
    },
  },
];

function handleCall(name, args) {
  switch (name) {
    case 'qwenwork_models':
      return { aliases: listAliases() };
    case 'qwenwork_status':
      return proxyStatus();
    case 'qwenwork_chat':
      return proxyChat(args);
    default:
      return null;
  }
}

const rl = createInterface({ input: process.stdin });
const send = (message) => process.stdout.write(`${JSON.stringify(message)}\n`);

rl.on('line', async (line) => {
  if (!line.trim()) return;
  let request;
  try {
    request = JSON.parse(line);
  } catch {
    send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
    return;
  }
  if (!request || typeof request !== 'object' || Array.isArray(request) || (request.jsonrpc !== undefined && request.jsonrpc !== '2.0') || typeof request.method !== 'string') {
    send({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } });
    return;
  }
  const { id, method, params } = request;
  const reply = (message) => { if (Object.hasOwn(request, 'id')) send(message); };
  if (method === 'initialize') {
    reply({
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'step-qwenwork-proxy', version: VERSION },
      },
    });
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
    try {
      const result = handleCall(params?.name, params?.arguments);
      if (result === null) {
        reply({ jsonrpc: '2.0', id, error: { code: -32602, message: `Unknown tool: ${params?.name}` } });
        return;
      }
      const resolved = await result;
      reply({
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text: JSON.stringify(resolved, null, 2) }],
          structuredContent: resolved,
        },
      });
    } catch (error) {
      const code = error instanceof ProxyError ? error.code : 'plugin_error';
      const message = error instanceof Error ? error.message : 'plugin operation failed';
      reply({
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text: JSON.stringify({ error: code, message }, null, 2) }],
          structuredContent: { error: code, message },
          isError: true,
        },
      });
    }
    return;
  }
  reply({ jsonrpc: '2.0', id: id ?? null, error: { code: -32601, message: `Method not found: ${method}` } });
});
