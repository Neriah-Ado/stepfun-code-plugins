#!/usr/bin/env node
/**
 * V1.0.4 真机 110 轮性能轮询。
 *
 * 每轮在持久 MATLAB 会话中绘制一种图形，记录：
 * - 会话状态 / daemon PID / heartbeat 年龄
 * - 端到端绘图耗时
 * - RESULT、analyzer、输出字节数、PNG 魔数与尺寸
 *
 * 用法：
 *   node server/real-110-check.mjs
 *   AUDIT_OUT=/absolute/path node server/real-110-check.mjs
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';
import {
  buildPlotScript, execScript, matlabEnv, readFigure, scriptPathFor,
  sessionStatus, stopSession,
} from './lib.mjs';

delete process.env.MATLAB_MATE_FAKE;
process.env.MATLAB_MATE_SESSION = 'always';
process.env.MATLAB_MATE_SESSION_IDLE_MS = '1800000';

const ROUNDS = Math.max(1, Math.min(110, Math.floor(Number(process.env.AUDIT_ROUNDS) || 110)));
const pollRaw = process.env.AUDIT_POLL_MS?.trim();
const pollValue = Number(pollRaw);
const POLL_MS = !pollRaw || !Number.isFinite(pollValue) ? 20 : Math.max(0, pollValue);
const rawOut = process.env.AUDIT_OUT?.trim();
if (rawOut && !isAbsolute(rawOut)) throw new Error('AUDIT_OUT 必须是绝对路径');
const OUT = rawOut ? resolve(rawOut) : join(tmpdir(), `mp-v104-110-${process.pid}`);
mkdirSync(OUT, { recursive: true });
const JSONL = join(OUT, 'rounds.jsonl');
writeFileSync(JSONL, '', 'utf8');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const percentile = (values, p) => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
};
const mean = (values) => values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;

function pngInfo(file) {
  const buf = readFileSync(file);
  if (buf.length < 24 || buf.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') {
    return { ok: false, reason: 'png-magic' };
  }
  return { ok: true, width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

function specFor(type, i) {
  const x = [1, 2, 3, 4, 5];
  const y = x.map((v) => v * (1 + (i % 7) / 10));
  const y2 = x.map((v) => v * (2 + (i % 5) / 10));
  switch (type) {
    case 'line': return { type, data: { x, y: [y, y2] } };
    case 'scatter': return { type, data: { x, y } };
    case 'bar': return { type, data: { x: ['甲', '乙', '丙', '丁', '戊'], y } };
    case 'barh': return { type, data: { x: ['A', 'B', 'C', 'D', 'E'], y } };
    case 'histogram': return { type, data: { y: [...y, ...y2, 3.3, 4.4], binCount: 6 } };
    case 'area': return { type, data: { x, y: [y, y2] } };
    case 'pie': return { type, data: { y: [1, 2, 3, 4, 5], labels: ['一', '二', '三', '四', '五'] } };
    case 'stem': return { type, data: { x, y } };
    case 'stairs': return { type, data: { x, y } };
    case 'errorbar': return { type, data: { x, y: [y], err: [x.map(() => 0.2)] } };
    case 'loglog': return { type, data: { x, y: x.map((v) => v * v + 1) } };
    case 'semilogx': return { type, data: { x, y } };
    case 'semilogy': return { type, data: { x, y: x.map((v) => v * v + 1) } };
    case 'boxplot': return { type, data: { groups: [[1, 2, 3], [2, 4, 6, 8], [1, 5, 9]], labels: ['A', 'B', 'C'] } };
    case 'surf': return { type, data: { z: [[1, 2, 3, 4], [2, 3, 4, 5], [3, 4, 5, 6], [4, 5, 6, 7]] } };
    case 'heatmap': return { type, data: { z: [[1, 2, 3, 4], [2, 3, 4, 5], [3, 4, 5, 6], [4, 5, 6, 7]], x: ['列一', '列二', '列三', '列四'], y: ['行一', '行二', '行三', '行四'] } };
    default: throw new Error(`未知图形类型：${type}`);
  }
}

const TYPES = ['line', 'scatter', 'bar', 'barh', 'histogram', 'area', 'pie', 'stem', 'stairs', 'errorbar', 'loglog', 'semilogx', 'semilogy', 'boxplot', 'surf', 'heatmap'];
const startedAt = new Date().toISOString();
const t0 = performance.now();
const failures = [];
let env;

try {
  env = await matlabEnv({ timeoutMs: 180000 });
  if (!env.available) throw new Error(`MATLAB 不可用：${env.error ?? env.guidance ?? 'unknown'}`);
  console.log(`MATLAB=${env.version} toolboxes=${env.toolboxes?.length ?? 0} out=${OUT}`);

  for (let i = 1; i <= ROUNDS; i++) {
    const type = TYPES[(i - 1) % TYPES.length];
    const name = `v104-r${String(i).padStart(3, '0')}-${type}`;
    const spec = { ...specFor(type, i), name, format: 'png', size: { width: 960, height: 600 } };
    const built = buildPlotScript(spec, OUT);
    if (!built.ok) throw new Error(`R${i} build 失败：${built.reason}`);
    const scriptPath = scriptPathFor(OUT, built.value.name);
    writeFileSync(scriptPath, built.value.code.replace(/%SELF_PATH%/g, scriptPath.replace(/\\/g, '/')), 'utf8');

    const before = sessionStatus(OUT);
    const roundStart = performance.now();
    const run = await execScript(scriptPath, { outDir: OUT, timeoutMs: 300000 });
    const elapsedMs = performance.now() - roundStart;
    const after = sessionStatus(OUT);
    const file = built.value.outFile;
    const exists = existsSync(file);
    const bytes = exists ? statSync(file).size : 0;
    const png = exists ? pngInfo(file) : { ok: false, reason: 'missing' };
    let readback = null;
    if (i % 10 === 0 && exists) {
      const fig = readFigure(OUT, `${name}.png`);
      readback = fig.error ? { error: fig.error } : { width: fig.width, height: fig.height, bytes: fig.bytes };
    }

    const checks = {
      session: run.mode === 'session',
      result: run.result?.ok === true,
      exitCode: run.exitCode === 0,
      output: exists && bytes > 0,
      png: png.ok,
      dimensions: png.ok && png.width === 960 && png.height === 600,
      heartbeat: after.mode === 'session' && Number.isFinite(after.heartbeatAgeMs),
    };
    const pass = Object.values(checks).every(Boolean);
    const row = {
      round: i, type, name, pass, elapsedMs, bytes,
      mode: run.mode, exitCode: run.exitCode, analyzer: run.result?.analyzer ?? null,
      warnings: built.value.warnings ?? [], png, readback, checks,
      before: { mode: before.mode, pid: before.pid ?? null, heartbeatAgeMs: before.heartbeatAgeMs ?? null },
      after: { mode: after.mode, pid: after.pid ?? null, heartbeatAgeMs: after.heartbeatAgeMs ?? null },
      error: pass ? null : (run.error ?? run.result?.error ?? run.stderr ?? JSON.stringify(checks)),
      at: new Date().toISOString(),
    };
    appendFileSync(JSONL, `${JSON.stringify(row)}\n`, 'utf8');
    if (!pass) failures.push(row);
    console.log(`${pass ? 'PASS' : 'FAIL'} R${String(i).padStart(3, '0')} ${type.padEnd(10)} ${elapsedMs.toFixed(1)}ms ${bytes}B pid=${after.pid ?? '-'} hb=${Math.round(after.heartbeatAgeMs ?? -1)}ms`);
    await sleep(POLL_MS);
  }
} catch (err) {
  failures.push({ round: null, pass: false, error: String(err?.stack ?? err) });
  console.error(err?.stack ?? err);
} finally {
  const finalStatus = sessionStatus(OUT);
  await stopSession(OUT);
  const stoppedStatus = sessionStatus(OUT);
  const rows = readFileSync(JSONL, 'utf8').trim().split('\n').filter(Boolean).map((line) => JSON.parse(line));
  const passed = rows.filter((r) => r.pass);
  const hot = passed.slice(1).map((r) => r.elapsedMs);
  const all = passed.map((r) => r.elapsedMs);
  const pids = [...new Set(passed.map((r) => r.after.pid).filter(Boolean))];
  const summary = {
    schema: 'stepcode-real-110-v1',
    startedAt, completedAt: new Date().toISOString(), durationMs: performance.now() - t0,
    environment: env ? { available: env.available, bin: env.bin, release: env.release, version: env.version, toolboxCount: env.toolboxes?.length ?? 0 } : null,
    config: { rounds: ROUNDS, pollMs: POLL_MS, outDir: OUT, session: 'always' },
    totals: { rounds: rows.length, passed: passed.length, failed: failures.length },
    performance: {
      coldFirstMs: passed[0]?.elapsedMs ?? null,
      hotMeanMs: mean(hot), hotP50Ms: percentile(hot, 0.5), hotP95Ms: percentile(hot, 0.95), hotMaxMs: hot.length ? Math.max(...hot) : null,
      allP50Ms: percentile(all, 0.5), allP95Ms: percentile(all, 0.95),
      throughputFiguresPerSecond: all.length ? all.length / (all.reduce((a, b) => a + b, 0) / 1000) : null,
    },
    session: {
      uniquePids: pids, modeCounts: rows.reduce((acc, r) => ({ ...acc, [r.mode]: (acc[r.mode] ?? 0) + 1 }), {}),
      maxHeartbeatAgeMs: passed.length ? Math.max(...passed.map((r) => r.after.heartbeatAgeMs ?? 0)) : null,
      finalBeforeStop: finalStatus, stoppedStatus,
    },
    outputs: {
      totalBytes: passed.reduce((sum, r) => sum + r.bytes, 0),
      minBytes: passed.length ? Math.min(...passed.map((r) => r.bytes)) : null,
      maxBytes: passed.length ? Math.max(...passed.map((r) => r.bytes)) : null,
      typeCounts: rows.reduce((acc, r) => ({ ...acc, [r.type]: (acc[r.type] ?? 0) + 1 }), {}),
    },
    failures,
  };
  writeFileSync(join(OUT, 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`, 'utf8');
  console.log(`\n===== ${ROUNDS} 轮汇总：${passed.length}/${rows.length} 通过；失败=${failures.length} =====`);
  console.log(JSON.stringify({ performance: summary.performance, session: summary.session, outputs: summary.outputs }, null, 2));
  process.exitCode = failures.length || passed.length !== ROUNDS ? 1 : 0;
}
