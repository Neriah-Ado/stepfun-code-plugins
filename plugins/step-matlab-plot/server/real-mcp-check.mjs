#!/usr/bin/env node
/**
 * 真实 MCP 端到端验收。
 * 通过插件工具调用本地 MATLAB 出图，并用 matlab_figure_read 读回校验。
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SERVER = join(dirname(fileURLToPath(import.meta.url)), 'index.mjs');
const EXPECTED_VERSION = process.env.AUDIT_EXPECT_VERSION || JSON.parse(readFileSync(new URL('../step.plugin.json', import.meta.url), 'utf8')).version;
const rawOut = process.env.AUDIT_OUT?.trim();
if (rawOut && !isAbsolute(rawOut)) throw new Error('AUDIT_OUT 必须是绝对路径');
const OUT = rawOut ? resolve(rawOut) : join(tmpdir(), `mp-v104-mcp-${process.pid}`);
mkdirSync(OUT, { recursive: true });
const env = {
  ...process.env,
  MATLAB_MATE_BIN: process.env.MATLAB_MATE_BIN || 'D:/Matlab/bin/matlab.exe',
  MATLAB_MATE_OUTDIR: OUT,
  MATLAB_MATE_SESSION: 'always',
  MATLAB_MATE_SESSION_IDLE_MS: '600000',
};
delete env.MATLAB_MATE_FAKE;

const child = spawn(process.execPath, [SERVER], { env, stdio: ['pipe', 'pipe', 'inherit'] });
let buffer = '';
const pending = new Map();
let nextId = 1;
child.stdout.on('data', (chunk) => {
  buffer += chunk.toString('utf8');
  let idx;
  while ((idx = buffer.indexOf('\n')) !== -1) {
    const line = buffer.slice(0, idx).trim();
    buffer = buffer.slice(idx + 1);
    if (!line) continue;
    let msg;
    try { msg = JSON.parse(line); } catch { continue; }
    const resolver = pending.get(msg.id);
    if (resolver) {
      pending.delete(msg.id);
      resolver(msg);
    }
  }
});

function rpc(method, params, timeoutMs = 240000) {
  const id = nextId++;
  return new Promise((resolveP, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`RPC 超时: ${method}`));
    }, timeoutMs);
    pending.set(id, (msg) => { clearTimeout(timer); resolveP(msg); });
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
  });
}

const checks = [];
const check = (name, pass, detail = '') => {
  checks.push({ name, pass: Boolean(pass), detail });
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${pass ? '' : ` → ${detail}`}`);
};
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
const pngSize = (buf) => buf.length >= 24 && buf.subarray(0, 8).toString('hex') === '89504e470d0a1a0a'
  ? { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) }
  : null;

let plotJson = null;
let readImage = null;
let fileBuf = null;
try {
  const init = await rpc('initialize', {});
  check(`initialize 返回 V${EXPECTED_VERSION}`, init.result?.serverInfo?.version === EXPECTED_VERSION, JSON.stringify(init.result?.serverInfo ?? {}));

  const envRpc = await rpc('tools/call', { name: 'matlab_env', arguments: { timeoutMs: 180000 } });
  const envJson = JSON.parse(envRpc.result.content[0].text);
  check('matlab_env 调用本地 MATLAB', envJson.available === true && /2026a/.test(envJson.release ?? ''), JSON.stringify(envJson).slice(0, 300));

  const spec = {
    type: 'line', name: 'v104-mcp-real', format: 'png', title: 'V1.0.4 真实 MCP 出图',
    xlabel: 'X', ylabel: 'Y', size: { width: 960, height: 600 },
    data: { x: [1, 2, 3, 4], y: [[1, 4, 9, 16], [1, 8, 27, 64]] },
  };
  const t0 = performance.now();
  const plot = await rpc('tools/call', { name: 'matlab_plot', arguments: { spec } });
  const plotMs = performance.now() - t0;
  plotJson = JSON.parse(plot.result.content[0].text);
  check('matlab_plot 真实出图', plotJson.ok === true && plotJson.mode === 'session' && plotJson.bytes > 0, JSON.stringify(plotJson).slice(0, 400));

  const file = join(OUT, 'v104-mcp-real.png');
  check('输出文件存在且非空', existsSync(file) && statSync(file).size > 0, file);
  fileBuf = readFileSync(file);
  const dim = pngSize(fileBuf);
  check('PNG 魔数与尺寸正确', dim?.width === 960 && dim?.height === 600, JSON.stringify(dim));

  const ls = await rpc('tools/call', { name: 'matlab_figure_ls', arguments: {} });
  const lsJson = JSON.parse(ls.result.content[0].text);
  check('matlab_figure_ls 列出输出', lsJson.figures?.some((f) => f.name === 'v104-mcp-real.png'), JSON.stringify(lsJson).slice(0, 300));

  const read = await rpc('tools/call', { name: 'matlab_figure_read', arguments: { name: 'v104-mcp-real.png' } });
  readImage = (read.result?.content ?? []).find((c) => c.type === 'image');
  const decoded = readImage?.data ? Buffer.from(readImage.data, 'base64') : null;
  check('matlab_figure_read 返回 PNG', readImage?.mimeType === 'image/png' && decoded?.length > 0, JSON.stringify(readImage ?? {}).slice(0, 200));
  check('读回字节数与文件一致', decoded?.length === fileBuf.length, `${decoded?.length ?? 0} vs ${fileBuf.length}`);
  check('读回 SHA-256 与文件一致', decoded && sha256(decoded) === sha256(fileBuf), sha256(fileBuf));

  const ping = await rpc('ping', {});
  check('出图后 server 仍可响应', ping.result !== undefined);
} catch (err) {
  check('MCP 真机流程未抛异常', false, String(err?.stack ?? err));
} finally {
  child.stdin.end();
  await Promise.race([
    new Promise((r) => child.on('exit', r)),
    new Promise((r) => setTimeout(r, 10000)),
  ]);
  if (child.exitCode === null) child.kill();
}

const queueDir = join(OUT, '.session', 'queue');
const resultDir = join(OUT, '.session', 'results');
const queueLeft = existsSync(queueDir) ? readdirSync(queueDir).length : 0;
const resultLeft = existsSync(resultDir) ? readdirSync(resultDir).length : 0;
check('server 退出且会话 spool 清空', child.exitCode === 0 && queueLeft === 0 && resultLeft === 0, `exit=${child.exitCode} queue=${queueLeft} results=${resultLeft}`);

const failed = checks.filter((c) => !c.pass);
const summary = {
  schema: 'stepcode-v104-real-mcp-v1',
  at: new Date().toISOString(),
  outDir: OUT,
  serverVersion: EXPECTED_VERSION,
  checks,
  passed: checks.length - failed.length,
  total: checks.length,
  plot: plotJson,
  image: readImage ? { mimeType: readImage.mimeType, bytes: readImage.data ? Buffer.from(readImage.data, 'base64').length : 0 } : null,
  file: fileBuf ? { bytes: fileBuf.length, sha256: sha256(fileBuf), ...pngSize(fileBuf) } : null,
  cleanup: { serverExitCode: child.exitCode, queueLeft, resultLeft },
};
writeFileSync(join(OUT, 'mcp-check.json'), `${JSON.stringify(summary, null, 2)}\n`, 'utf8');
console.log(`\n真实 MCP 验收：${summary.passed}/${summary.total} 通过；输出=${OUT}`);
process.exitCode = failed.length ? 1 : 0;
