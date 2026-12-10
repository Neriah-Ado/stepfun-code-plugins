#!/usr/bin/env node
/** Step Code 插件实机诊断：清单校验 + MCP initialize/tools/list 握手。 */
import { readdirSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { inspectPluginManifest } from './lib/plugin-manifest.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const jsonOnly = args.includes('--json');
const timeoutMs = Math.max(1000, Math.min(Number(args.find((arg) => arg.startsWith('--timeout='))?.split('=')[1]) || 10000, 60000));

function inspectManifest(pluginDir) {
  return inspectPluginManifest(pluginDir);
}

function handshake(pluginDir, declaration, serverName) {
  return new Promise((resolvePromise) => {
    if (!declaration?.command || (declaration.args !== undefined && !Array.isArray(declaration.args))) {
      resolvePromise({ name: serverName, ok: false, error: 'MCP 声明缺少 command 或 args 类型非法' });
      return;
    }
    const child = spawn(declaration.command, declaration.args ?? [], {
      cwd: declaration.cwd ? resolve(pluginDir, declaration.cwd) : pluginDir,
      env: { ...process.env, ...(declaration.env ?? {}) },
      stdio: ['pipe', 'pipe', 'pipe'],
      shell: false,
    });
    const messages = [];
    let stdout = '';
    let stderr = '';
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { child.stdin.end(); } catch { /* ignore */ }
      try { child.kill(); } catch { /* ignore */ }
      resolvePromise(result);
    };
    const timer = setTimeout(() => finish({ name: serverName, ok: false, error: `握手超时（${timeoutMs}ms）`, stderr: stderr.slice(-500) }), timeoutMs);
    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8');
      if (stdout.length > 1024 * 1024) {
        finish({ name: serverName, ok: false, error: 'MCP 握手输出超过 1 MB' });
        return;
      }
      const lines = stdout.split('\n');
      stdout = lines.pop() ?? '';
      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          const message = JSON.parse(line);
          messages.push(message);
          if (message.id === 2 && Array.isArray(message.result?.tools)) {
            const init = messages.find((item) => item.id === 1)?.result;
            if (init?.serverInfo?.name) {
              finish({ name: serverName, ok: true, serverInfo: init.serverInfo, toolCount: message.result.tools.length });
              return;
            }
          }
        } catch { /* ignore non-JSON noise */ }
      }
    });
    child.stderr.on('data', (chunk) => { stderr = (stderr + chunk.toString('utf8')).slice(-4000); });
    child.on('error', (error) => finish({ name: serverName, ok: false, error: error.message }));
    child.on('close', (code) => {
      if (settled) return;
      const init = messages.find((message) => message.id === 1)?.result;
      const tools = messages.find((message) => message.id === 2)?.result?.tools;
      if (code !== 0) finish({ name: serverName, ok: false, error: `进程退出码 ${code}`, stderr: stderr.slice(-500) });
      else if (!init?.serverInfo?.name) finish({ name: serverName, ok: false, error: 'initialize 响应无效', stderr: stderr.slice(-500) });
      else finish({ name: serverName, ok: true, serverInfo: init.serverInfo, toolCount: Array.isArray(tools) ? tools.length : null });
    });
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} })}\n`);
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' })}\n`);
  });
}

async function main() {
  const pluginsDir = join(ROOT, 'plugins');
  const pluginDirs = readdirSync(pluginsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => join(pluginsDir, entry.name))
    .filter((dir) => existsSync(join(dir, 'step.plugin.json')))
    .sort();
  const results = [];
  for (const pluginDir of pluginDirs) {
    const { manifest, errors } = inspectManifest(pluginDir);
    const mcp = [];
    if (!errors.length && manifest.mcpServers && typeof manifest.mcpServers === 'object') {
      for (const [name, declaration] of Object.entries(manifest.mcpServers)) mcp.push(await handshake(pluginDir, declaration, name));
    }
    results.push({ id: manifest?.id ?? pluginDir.split(/[\\/]/).at(-1), version: manifest?.version ?? null, errors, mcp });
  }
  const failed = results.filter((result) => result.errors.length || result.mcp.some((server) => !server.ok));
  const report = {
    platform: process.platform,
    arch: process.arch,
    node: process.version,
    pluginCount: results.length,
    mcpServerCount: results.reduce((sum, result) => sum + result.mcp.length, 0),
    ok: failed.length === 0,
    results,
  };
  if (jsonOnly) process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  else {
    process.stdout.write(`Step Code 插件诊断：${report.platform}/${report.arch}，Node ${report.node}\n`);
    process.stdout.write(`插件 ${report.pluginCount} 个，MCP Server ${report.mcpServerCount} 个\n`);
    for (const result of results) {
      const mcpSummary = result.mcp.length ? result.mcp.map((server) => `${server.name}:${server.ok ? 'OK' : 'FAIL'}`).join(' ') : '无 MCP';
      process.stdout.write(`${result.errors.length || result.mcp.some((server) => !server.ok) ? 'FAIL' : 'PASS'} ${result.id}@${result.version} ${mcpSummary}\n`);
      for (const error of result.errors) process.stdout.write(`  - ${error}\n`);
      for (const server of result.mcp) if (!server.ok) process.stdout.write(`  - ${server.name}: ${server.error}${server.stderr ? ` :: ${server.stderr}` : ''}\n`);
    }
    process.stdout.write(`${report.ok ? 'ALL PASS' : 'DIAGNOSTICS FAILED'}\n`);
  }
  process.exitCode = report.ok ? 0 : 1;
}

main().catch((error) => {
  process.stderr.write(`诊断失败：${error?.stack ?? error}\n`);
  process.exitCode = 1;
});
