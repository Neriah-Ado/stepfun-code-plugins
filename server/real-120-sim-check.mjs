#!/usr/bin/env node
/**
 * V1.0.5 真实 MATLAB 复杂仿真与绘图验证。
 * 12 类仿真 × 10 组参数 = 120 轮；仿真与绘图均在持久 MATLAB 会话内执行。
 */
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildPlotScript, execInSession, execScript, matlabEnv, matlabStr,
  readFigure, scriptPathFor, sessionStatus, stopSession,
} from './lib.mjs';

const BASE = 'C:/Users/34660/Desktop/matlab测试';
const runId = new Date().toISOString().replace(/[:.]/g, '-');
const OUT = process.env.AUDIT_OUT || join(BASE, `v105-120-sim-${runId}`);
for (const d of [OUT, join(OUT, 'data'), join(OUT, 'sim-scripts'), join(OUT, 'plot-scripts'), join(OUT, 'figures'), join(OUT, 'logs'), join(OUT, 'snapshots')]) mkdirSync(d, { recursive: true });
copyFileSync(fileURLToPath(import.meta.url), join(OUT, 'real-120-sim-check.mjs'));
const LOG = join(OUT, 'logs', 'run.log');
const JSONL = join(OUT, 'results.jsonl');
writeFileSync(LOG, '', 'utf8'); writeFileSync(JSONL, '', 'utf8');
const log = (s) => { const line = `[${new Date().toISOString()}] ${s}`; console.log(line); appendFileSync(LOG, line + '\n', 'utf8'); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pct = (a, p) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const i = (s.length - 1) * p; const lo = Math.floor(i), hi = Math.ceil(i); return s[lo] + (s[hi] - s[lo]) * (i - lo); };

const defs = [
  { name: 'sine_sweep', plot: 'line', cols: 2, desc: '变频正弦扫频' },
  { name: 'fft_spectrum', plot: 'scatter', cols: 2, desc: 'FFT 频谱' },
  { name: 'damped_oscillator', plot: 'line', cols: 2, desc: '阻尼振子 ODE' },
  { name: 'lorenz', plot: 'line', cols: 4, desc: 'Lorenz 混沌系统' },
  { name: 'heat_equation', plot: 'heatmap', cols: 0, desc: '二维热传导' },
  { name: 'random_walk', plot: 'line', cols: 2, desc: '随机游走' },
  { name: 'monte_carlo', plot: 'line', cols: 2, desc: 'Monte Carlo 积分' },
  { name: 'logistic_map', plot: 'line', cols: 2, desc: 'Logistic 混沌映射' },
  { name: 'wave_equation', plot: 'heatmap', cols: 0, desc: '一维波动方程' },
  { name: 'sir_model', plot: 'line', cols: 4, desc: 'SIR 传染病模型' },
  { name: 'lowpass_filter', plot: 'line', cols: 3, desc: 'FIR 低通滤波' },
  { name: 'parametric_surface', plot: 'surf', cols: 0, desc: '参数化三维曲面' },
];

function simCode(def, idx, k, csv, meta) {
  const c = matlabStr(csv.replace(/\\/g, '/'));
  const m = matlabStr(meta.replace(/\\/g, '/'));
  const head = `rng(${idx * 1000 + k});\n`;
  const tail = `writematrix(data, ${c});\nmeta.family='${def.name}'; meta.variant=${k}; meta.rows=size(data,1); meta.cols=size(data,2);\n`;
  let body = '';
  switch (def.name) {
    case 'sine_sweep':
      body = `t = linspace(0,2*pi,400+(k-1)*20); f = 1+0.1*(k-1); y = sin(f*t)+0.2*cos(0.5*f*t); data=[t(:),y(:)]; meta.maxAbs=max(abs(y)); meta.meanY=mean(y);`;
      break;
    case 'fft_spectrum':
      body = `N=256+32*(k-1); t=(0:N-1)/N; f0=5+mod(k,5); sig=sin(2*pi*f0*t)+0.5*sin(2*pi*(f0+7)*t)+0.05*randn(1,N); Y=abs(fft(sig)); freq=(0:N-1)/N; data=[freq(:),Y(:)]; [~,mi]=max(Y); meta.peakFreq=freq(mi); meta.peakMag=Y(mi);`;
      break;
    case 'damped_oscillator':
      body = `zeta=0.05+0.02*(k-1); w0=2+0.1*(k-1); odefun=@(t,x)[x(2);-2*zeta*w0*x(2)-w0^2*x(1)]; [t,y]=ode45(odefun,[0 20],[1;0]); data=[t,y(:,1)]; meta.initial=y(1,1); meta.finalValue=y(end,1); meta.maxAbs=max(abs(y(:,1)));`;
      break;
    case 'lorenz':
      body = `sigma=10; beta=8/3; rho=20+5*(k-1); odefun=@(t,x)[sigma*(x(2)-x(1)); x(1)*(rho-x(3))-x(2); x(1)*x(2)-beta*x(3)]; [t,y]=ode45(odefun,[0 2+0.1*(k-1)],[1;1;1]); data=[t,y]; meta.maxAbs=max(abs(y(:))); meta.finalValue=y(end,1);`;
      break;
    case 'heat_equation':
      body = `n=32+2*(k-1); steps=40+4*(k-1); [X,Y]=meshgrid(1:n,1:n); u=sin(pi*X/n).*sin(pi*Y/n); u([1 n],:)=0; u(:,[1 n])=0; initialMax=max(u(:)); initialMean=mean(u(:)); meta.initialBoundaryMax=max(abs([u(1,:),u(end,:),u(:,1)',u(:,end)'])); for step=1:steps, lap=[u(2:n,:);zeros(1,n)]+[zeros(1,n);u(1:n-1,:)]+[u(:,2:n),zeros(n,1)]+[zeros(n,1),u(:,1:n-1)]-4*u; u=u+0.2*lap; u([1 n],:)=0; u(:,[1 n])=0; end; data=u; meta.initialMax=initialMax; meta.finalMax=max(u(:)); meta.initialMean=initialMean; meta.finalMean=mean(u(:)); meta.boundaryMax=max(abs([u(1,:),u(end,:),u(:,1)',u(:,end)']));`;
      break;
    case 'random_walk':
      body = `steps=800+100*(k-1); increments=randn(steps,1); pos=cumsum(increments); data=[(1:steps)',pos]; meta.finalValue=pos(end); meta.maxAbs=max(abs(pos)); meta.steps=steps;`;
      break;
    case 'monte_carlo':
      body = `N=20000*k; x=rand(N,1); estimate=4*mean(sqrt(1-x.^2)); idx=round(linspace(1,N,120)); running=arrayfun(@(q)4*mean(sqrt(1-x(1:q).^2)),idx); data=[idx(:),running(:)]; meta.estimate=estimate; meta.error=abs(pi-estimate); meta.samples=N;`;
      break;
    case 'logistic_map':
      body = `r=3.2+0.05*(k-1); x=0.2; vals=zeros(1,1200); for i=1:1200, x=r*x*(1-x); vals(i)=x; end; data=[(1:numel(vals))',vals(:)]; meta.minValue=min(vals); meta.maxValue=max(vals); meta.finalValue=vals(end);`;
      break;
    case 'wave_equation':
      body = `n=128+8*(k-1); grid=linspace(-1,1,n); u0=exp(-(grid.^2)/0.1); u0([1 n])=0; u=u0; uPrev=u0; c=0.5; steps=80+4*(k-1); initialMax=max(abs(u0)); initialEnergy=0.5*c^2*sum(diff([0,u0,0]).^2); for step=1:steps, lap=[u(2:n),0]+[0,u(1:n-1)]-2*u; uNext=2*u-uPrev+c^2*lap; uNext([1 n])=0; uPrev=u; u=uNext; end; velocity=u-uPrev; finalEnergy=0.5*sum(velocity.^2)+0.5*c^2*sum(diff([0,u,0]).^2); data=[u;uPrev]; meta.initialMax=initialMax; meta.finalMax=max(abs(u)); meta.steps=steps; meta.energyDrift=abs(finalEnergy-initialEnergy)/initialEnergy; meta.boundaryMax=max(abs([u(1),u(end),uPrev(1),uPrev(end)]));`;
      break;
    case 'sir_model':
      body = `beta=0.2+0.02*(k-1); gamma=0.05+0.005*(k-1); odefun=@(t,x)[-beta*x(1)*x(2); beta*x(1)*x(2)-gamma*x(2); gamma*x(2)]; [t,y]=ode45(odefun,[0 100],[0.99;0.01;0]); data=[t,y]; meta.maxSumError=max(abs(sum(y,2)-1)); meta.minValue=min(y(:)); meta.finalS=y(end,1);`;
      break;
    case 'lowpass_filter':
      body = `N=1024+128*(k-1); t=(0:N-1)/1024; noisy=sin(2*pi*5*t)+0.8*sin(2*pi*80*t)+0.2*randn(1,N); b=fir1(20,0.15); filtered=filter(b,1,noisy); ampNoisy=2*abs(sum(noisy.*exp(-1j*2*pi*80*t)))/N; ampFiltered=2*abs(sum(filtered.*exp(-1j*2*pi*80*t)))/N; data=[t(:),noisy(:),filtered(:)]; meta.noiseVar=var(noisy); meta.filteredVar=var(filtered); meta.ampNoisy=ampNoisy; meta.ampFiltered=ampFiltered; meta.attenuation=20*log10(ampNoisy/ampFiltered); meta.retention=ampFiltered/ampNoisy;`;
      break;
    case 'parametric_surface':
      body = `n=40+2*(k-1); [X,Y]=meshgrid(linspace(-3,3,n)); Z=sin(sqrt(X.^2+Y.^2)+0.2*(k-1)).*exp(-0.2*(X.^2+Y.^2)); data=Z; meta.maxAbs=max(abs(Z(:))); meta.meanZ=mean(Z(:));`;
      break;
    default: throw new Error(def.name);
  }
  const kk = String(k);
  const code = `${head}k=${kk};\n${body}\n${tail}meta.ok=true;\nfid=fopen(${m},'w'); fwrite(fid,jsonencode(meta),'char'); fclose(fid);\nfprintf('SIM_DONE:${def.name}:${kk}\\n');\n`;
  return code;
}

function readCsv(path) {
  return readFileSync(path, 'utf8').trim().split(/\r?\n/).map((line) => line.split(',').map(Number));
}
function cols(data) { return data[0].map((_, i) => data.map((r) => r[i])); }
function buildSpec(def, data, name) {
  if (def.cols === 0) return { type: def.plot, name, format: 'png', size: { width: 960, height: 600 }, data: { z: data } };
  const cs = cols(data);
  if (def.name === 'lorenz' || def.name === 'sir_model') return { type: 'line', name, format: 'png', data: { x: cs[0], y: [cs[1], cs[2], cs[3]] } };
  if (def.name === 'lowpass_filter') return { type: 'line', name, format: 'png', data: { x: cs[0], y: [cs[1], cs[2]] } };
  return { type: def.plot, name, format: 'png', data: { x: cs[0], y: cs[1] } };
}
function validateData(def, k, data, meta) {
  const errors = [];
  if (!data.length || !data[0].length || data.some((r) => r.some((v) => !Number.isFinite(v)))) errors.push('non-finite-data');
  if (def.cols && data[0].length !== def.cols) errors.push(`cols:${data[0].length}`);
  if (!meta || meta.family !== def.name || meta.variant !== k || meta.ok !== true) errors.push('metadata');
  const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;
  switch (def.name) {
    case 'sine_sweep': if (!(meta.maxAbs <= 1.200001)) errors.push('sine-bound'); break;
    case 'fft_spectrum': if (!(meta.peakMag > 0 && meta.peakFreq >= 0 && meta.peakFreq <= 1)) errors.push('fft-peak'); break;
    case 'damped_oscillator': if (!(Math.abs(meta.finalValue) <= Math.abs(meta.initial) + 0.1)) errors.push('damping'); break;
    case 'lorenz': if (!(meta.maxAbs < 2 * (20 + 5 * (k - 1)) + 10)) errors.push('lorenz-bound'); break;
    case 'heat_equation': if (!(meta.finalMax <= meta.initialMax + 1e-6 && meta.finalMean <= meta.initialMean + 1e-6 && Math.abs(meta.boundaryMax) < 1e-10 && Math.abs(meta.initialBoundaryMax) < 1e-10)) errors.push('heat-invariant'); break;
    case 'random_walk': if (!(meta.steps === 800 + 100 * (k - 1))) errors.push('walk-steps'); break;
    case 'monte_carlo': if (!(meta.error < 0.1)) errors.push('mc-error'); break;
    case 'logistic_map': if (!(meta.minValue >= 0 && meta.maxValue <= 1)) errors.push('logistic-bound'); break;
    case 'wave_equation': if (!(meta.energyDrift < 0.05 && Math.abs(meta.boundaryMax) < 1e-10)) errors.push('wave-invariant'); break;
    case 'sir_model': if (!(meta.maxSumError < 1e-6 && meta.minValue >= -1e-8)) errors.push('sir-invariant'); break;
    case 'lowpass_filter': if (!(meta.attenuation > 5 && meta.retention < 0.562)) errors.push('filter-attenuation'); break;
    case 'parametric_surface': if (!(meta.maxAbs <= 1.000001)) errors.push('surface-bound'); break;
  }
  return errors;
}

delete process.env.MATLAB_MATE_FAKE;
process.env.MATLAB_MATE_SESSION = 'always';
process.env.MATLAB_MATE_SESSION_IDLE_MS = '1800000';
const sampleMode = process.env.AUDIT_SAMPLE === '1';
let cases = [];
if (sampleMode) {
  cases = defs.map((def, idx) => ({ def, idx, k: 1, index: idx + 1 }));
} else {
  for (let idx = 0; idx < defs.length; idx++) for (let k = 1; k <= 10; k++) cases.push({ def: defs[idx], idx, k, index: cases.length + 1 });
}
const familyFilter = process.env.AUDIT_FAMILY?.trim();
if (familyFilter) {
  if (!defs.some((d) => d.name === familyFilter)) throw new Error(`未知 AUDIT_FAMILY: ${familyFilter}`);
  cases = cases.filter((c) => c.def.name === familyFilter);
}
const requested = Math.max(1, Math.min(120, Math.floor(Number(process.env.AUDIT_ROUNDS) || cases.length)));
if (!sampleMode) cases = cases.slice(0, requested);

const results = [];
const startedAt = new Date().toISOString();
const t0 = performance.now();
let env;
try {
  env = await matlabEnv({ timeoutMs: 180000 });
  if (!env.available) throw new Error(`MATLAB unavailable: ${JSON.stringify(env)}`);
  log(`MATLAB=${env.version} toolboxes=${env.toolboxes?.length ?? 0} cases=${cases.length} out=${OUT}`);

  for (const c of cases) {
    const { def, idx, k } = c;
    const tag = `${def.name}-${String(k).padStart(2, '0')}`;
    const csv = join(OUT, 'data', `${tag}.csv`);
    const metaPath = join(OUT, 'data', `${tag}.json`);
    const simPath = join(OUT, 'sim-scripts', `sim_${String(c.index).padStart(3, '0')}_${def.name}.m`);
    const code = simCode(def, idx, k, csv, metaPath);
    writeFileSync(simPath, code, 'utf8');
    const before = sessionStatus(OUT);
    const errors = [];
    let sim = null;
    let data = null;
    let meta = null;
    let plot = null;
    let artifact = null;
    let elapsedSim = 0;
    let elapsedPlot = 0;
    try {
      const st = performance.now();
      sim = await execInSession(OUT, `run('${simPath.replace(/\\/g, '/').replace(/'/g, "''")}');`, { timeoutMs: 300000 });
      elapsedSim = performance.now() - st;
      if (!sim?.ok || !String(sim.output ?? '').includes(`SIM_DONE:${def.name}:${k}`)) errors.push('simulation-result');
      if (existsSync(csv)) data = readCsv(csv); else errors.push('csv-missing');
      if (existsSync(metaPath)) meta = JSON.parse(readFileSync(metaPath, 'utf8')); else errors.push('meta-missing');
      if (data && meta) errors.push(...validateData(def, k, data, meta));
    } catch (e) { errors.push(`simulation-exception:${String(e?.message ?? e)}`); }

    if (!errors.length) {
      try {
        const name = `v105-${tag}`;
        const spec = buildSpec(def, data, name);
        const built = buildPlotScript(spec, join(OUT, 'figures'));
        if (!built.ok) throw new Error(built.reason);
        const plotPath = scriptPathFor(join(OUT, 'figures'), built.value.name);
        writeFileSync(plotPath, built.value.code.replace(/%SELF_PATH%/g, plotPath.replace(/\\/g, '/')), 'utf8');
        writeFileSync(join(OUT, 'plot-scripts', `${tag}.spec.json`), JSON.stringify(spec, null, 2), 'utf8');
        const st = performance.now();
        plot = await execScript(plotPath, { outDir: OUT, timeoutMs: 300000 });
        elapsedPlot = performance.now() - st;
        if (plot.mode !== 'session' || plot.result?.ok !== true || plot.exitCode !== 0) errors.push('plot-result');
        const file = built.value.outFile;
        if (!existsSync(file)) errors.push('plot-file-missing');
        else {
          const buf = readFileSync(file);
          if (buf.length === 0 || buf.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') errors.push('png-magic');
          const width = buf.readUInt32BE(16), height = buf.readUInt32BE(20);
          if (width !== 960 || height !== 600) errors.push(`png-size:${width}x${height}`);
          const snapshot = join(OUT, 'snapshots', `${tag}.png`);
          copyFileSync(file, snapshot);
          artifact = { file, snapshot, bytes: buf.length, width, height };
        }
      } catch (e) { errors.push(`plot-exception:${String(e?.stack ?? e)}`); }
    }

    let readback = null;
    if (!errors.length && c.index % 10 === 0) {
      try {
        const fig = readFigure(join(OUT, 'figures'), `v105-${tag}.png`);
        readback = fig.error ? { error: fig.error } : { width: fig.width, height: fig.height, bytes: fig.bytes };
        if (fig.error || fig.width !== 960 || fig.height !== 600) errors.push('readback');
      } catch (e) { errors.push(`readback-exception:${String(e?.message ?? e)}`); }
    }

    const after = sessionStatus(OUT);
    const row = {
      index: c.index, family: def.name, description: def.desc, variant: k,
      pass: errors.length === 0, errors, elapsedSimMs: elapsedSim, elapsedPlotMs: elapsedPlot,
      simulation: sim ? { ok: sim.ok, output: sim.output, error: sim.error ?? null } : null,
      metadata: meta, dataShape: data ? [data.length, data[0].length] : null,
      plot: plot ? { mode: plot.mode, exitCode: plot.exitCode, result: plot.result, error: plot.error ?? null } : null,
      artifact, readback,
      before: { mode: before.mode, pid: before.pid ?? null, heartbeatAgeMs: before.heartbeatAgeMs ?? null },
      after: { mode: after.mode, pid: after.pid ?? null, heartbeatAgeMs: after.heartbeatAgeMs ?? null },
      at: new Date().toISOString(),
    };
    results.push(row);
    appendFileSync(JSONL, JSON.stringify(row) + '\n', 'utf8');
    log(`${errors.length ? 'FAIL' : 'PASS'} ${String(c.index).padStart(3, '0')} ${def.name.padEnd(20)} k=${k} sim=${elapsedSim.toFixed(1)}ms plot=${elapsedPlot.toFixed(1)}ms ${artifact?.bytes ?? 0}B${errors.length ? ' errors=' + errors.join(',') : ''}`);
    await sleep(10);
  }
} catch (e) {
  log(`FATAL ${e?.stack ?? e}`);
  results.push({ index: results.length + 1, pass: false, errors: [String(e?.stack ?? e)] });
} finally {
  const finalStatus = sessionStatus(OUT);
  await stopSession(OUT);
  const stoppedStatus = sessionStatus(OUT);
  const passed = results.filter((r) => r.pass);
  const familyStats = {};
  for (const def of defs) {
    const rows = results.filter((r) => r.family === def.name);
    const simTimes = rows.filter((r) => r.pass).map((r) => r.elapsedSimMs);
    const plotTimes = rows.filter((r) => r.pass).map((r) => r.elapsedPlotMs);
    familyStats[def.name] = { total: rows.length, passed: rows.filter((r) => r.pass).length, simP50Ms: pct(simTimes, 0.5), simP95Ms: pct(simTimes, 0.95), plotP50Ms: pct(plotTimes, 0.5), plotP95Ms: pct(plotTimes, 0.95) };
  }
  const summary = {
    schema: 'stepcode-v105-real-120-sim-v1', startedAt, completedAt: new Date().toISOString(), durationMs: performance.now() - t0,
    outDir: OUT, sampleMode, environment: env ? { version: env.version, release: env.release, toolboxes: env.toolboxes?.length ?? 0 } : null,
    totals: { expected: cases.length, rounds: results.length, passed: passed.length, failed: results.length - passed.length },
    session: { uniquePids: [...new Set(passed.map((r) => r.after.pid).filter(Boolean))], finalBeforeStop: finalStatus, stoppedStatus },
    familyStats, failures: results.filter((r) => !r.pass),
  };
  writeFileSync(join(OUT, 'summary.json'), JSON.stringify(summary, null, 2), 'utf8');
  const md = [`# V1.0.5 MATLAB 120 轮复杂仿真报告`, ``, `- 用例：${summary.totals.rounds}/${summary.totals.expected}`, `- 通过：${summary.totals.passed}`, `- 失败：${summary.totals.failed}`, `- MATLAB：${env?.version ?? 'unavailable'}`, ``, `| 仿真 | 总数 | 通过 | 仿真 p50 ms | 绘图 p50 ms |`, `|---|---:|---:|---:|---:|`];
  for (const [name, s] of Object.entries(familyStats)) md.push(`| ${name} | ${s.total} | ${s.passed} | ${s.simP50Ms?.toFixed(1) ?? '-'} | ${s.plotP50Ms?.toFixed(1) ?? '-'} |`);
  if (summary.failures.length) md.push('', '## 失败明细', '', ...summary.failures.map((f) => `- ${f.family ?? f.index}: ${(f.errors ?? []).join('; ')}`));
  writeFileSync(join(OUT, 'report.md'), md.join('\n') + '\n', 'utf8');
  log(`SUMMARY ${JSON.stringify(summary.totals)} pids=${JSON.stringify(summary.session.uniquePids)}`);
  process.exitCode = summary.totals.failed || passed.length !== cases.length || stoppedStatus.mode !== 'none' ? 1 : 0;
}
