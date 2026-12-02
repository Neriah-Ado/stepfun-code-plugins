#!/usr/bin/env node
/** V1.0.8 优化专项真机验收：CSV、JSON 矩阵、heatmap、超时进程树、输出截断、异步读回。 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  buildPlotScript, execScript, matlabEnv, readFigureAsync, runScript,
  scriptPathFor, sessionStatus, stopSession,
} from './lib.mjs';

delete process.env.MATLAB_MATE_FAKE;
process.env.MATLAB_MATE_SESSION = 'always';
const OUT = process.env.AUDIT_OUT || join(tmpdir(), `mp-v107-opt-${process.pid}`);
mkdirSync(OUT, { recursive: true });
const checks = [];
const check = (name, pass, detail = '') => {
  checks.push({ name, pass: Boolean(pass), detail });
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${pass ? '' : ` → ${detail}`}`);
};
const sha256 = (b) => createHash('sha256').update(b).digest('hex');
const pngOk = (file, w = 960, h = 600) => {
  if (!existsSync(file)) return false;
  const b = readFileSync(file);
  return b.length > 1000 && b.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' && b.readUInt32BE(16) === w && b.readUInt32BE(20) === h;
};
async function plot(spec, name) {
  const built = buildPlotScript({ ...spec, name, format: 'png' }, OUT);
  if (!built.ok) throw new Error(built.reason);
  const p = scriptPathFor(OUT, built.value.name);
  writeFileSync(p, built.value.code.replace(/%SELF_PATH%/g, p.replace(/\\/g, '/')), 'utf8');
  const run = await execScript(p, { outDir: OUT, timeoutMs: 300000 });
  return { built, p, run };
}

try {
  const env = await matlabEnv({ timeoutMs: 180000 });
  check('MATLAB 可用', env.available, JSON.stringify(env).slice(0, 300));

  const csv = join(OUT, 'vector-100.csv');
  writeFileSync(csv, Array.from({ length: 100 }, (_, i) => `${i + 1},${(i + 1) * 2}`).join('\n'), 'utf8');
  const csvPlot = await plot({ type: 'line', data: { csv } }, 'opt-csv-vector');
  check('CSV vector 100 点真机出图', csvPlot.run.result?.ok === true && pngOk(csvPlot.built.value.outFile), JSON.stringify(csvPlot.run).slice(0, 300));

  const z = Array.from({ length: 100 }, (_, r) => Array.from({ length: 100 }, (_, c) => (r * c) % 17));
  const heat = await plot({ type: 'heatmap', data: { z } }, 'opt-heatmap-100');
  check('heatmap 100×100 真机出图', heat.run.result?.ok === true && pngOk(heat.built.value.outFile), JSON.stringify(heat.run).slice(0, 300));

  const nestedJson = join(OUT, 'nested-matrix.json');
  writeFileSync(nestedJson, JSON.stringify({ y: [[1, 2, 3], [4, 5, 6]] }), 'utf8');
  const jsonPlot = await plot({ type: 'line', data: { json: nestedJson } }, 'opt-json-matrix');
  check('JSON 多维矩阵真机出图', jsonPlot.run.result?.ok === true && pngOk(jsonPlot.built.value.outFile), JSON.stringify(jsonPlot.run).slice(0, 300));

  const marker = join(OUT, 'timeout-marker.txt');
  const slow = join(OUT, 'slow_timeout.m');
  writeFileSync(slow, `pause(10); fid=fopen('${marker.replace(/\\/g, '/').replace(/'/g, "''")}','w'); fprintf(fid,'late'); fclose(fid);\n`, 'utf8');
  const timed = await runScript(slow, { timeoutMs: 2000 });
  await new Promise((r) => setTimeout(r, 3000));
  check('一次性超时终止进程树且无延迟副作用', timed.timedOut === true && !existsSync(marker), JSON.stringify({ timedOut: timed.timedOut, marker: existsSync(marker) }));

  const noisy = join(OUT, 'noisy_output.m');
  writeFileSync(noisy, "fprintf('%s', repmat('x',1,9000000));\n", 'utf8');
  const noisyRun = await runScript(noisy, { timeoutMs: 60000 });
  check('一次性超长输出有界截断', noisyRun.stdoutTruncated === true && noisyRun.stdout.length <= 8 * 1024 * 1024 + 1024, JSON.stringify({ truncated: noisyRun.stdoutTruncated, chars: noisyRun.stdout.length }));

  const sessionNoisy = join(OUT, 'session_noisy.m');
  writeFileSync(sessionNoisy, "fprintf('%s', repmat('x',1,9000000));\n", 'utf8');
  const sessionRun = await execScript(sessionNoisy, { outDir: OUT, timeoutMs: 60000 });
  check('会话 stdout 有界截断', sessionRun.stdoutTruncated === true && sessionRun.stdout.length <= 8 * 1024 * 1024 + 1024, JSON.stringify({ truncated: sessionRun.stdoutTruncated, chars: sessionRun.stdout.length }));

  const disk = readFileSync(csvPlot.built.value.outFile);
  const fig = await readFigureAsync(OUT, 'opt-csv-vector.png');
  const decoded = fig.data ? Buffer.from(fig.data, 'base64') : null;
  check('异步读回字节数与 SHA-256 一致', decoded?.length === disk.length && sha256(decoded) === sha256(disk), JSON.stringify({ bytes: disk.length, width: fig.width, height: fig.height }));
} catch (e) {
  check('优化专项流程未抛异常', false, String(e?.stack ?? e));
} finally {
  await stopSession(OUT);
  const summary = {
    schema: 'stepcode-v107-real-optimization-v1', at: new Date().toISOString(), outDir: OUT,
    passed: checks.filter((c) => c.pass).length, total: checks.length, checks,
    session: sessionStatus(OUT),
  };
  writeFileSync(join(OUT, 'summary.json'), JSON.stringify(summary, null, 2), 'utf8');
  console.log(`\n优化专项真机验收：${summary.passed}/${summary.total} 通过`);
  process.exitCode = summary.passed === summary.total ? 0 : 1;
}
