#!/usr/bin/env node
/**
 * fake-matlab：step-matlab-plot 测试缝（对应 DOCKER_MATE_FAKE）。
 * 用法：MATLAB_MATE_FAKE=<本脚本> node server/index.mjs
 * 行为：
 *   -batch "cd(...); sessionDaemon(...)"  → 以 Node 模拟常驻 daemon（同协议：queue/results/heartbeat/stop）
 *   -batch <脚本路径> / run('...')         → 读头部注释里的 out= 路径，生成占位图并回传 RESULT 行
 *   -batch <代码>                          → 探测请求返回 canned 环境 JSON；否则回显执行标记
 *   -nodisplay ... -r                      → 同上（run('...') 形式）
 * 环境变量：
 *   FAKE_MATLAB_FAIL=1      模拟 MATLAB 执行失败
 *   FAKE_MATLAB_SLEEP_MS=N  模拟耗时（用于超时测试）
 *   FAKE_MATLAB_IDLE_MS=N   daemon 空闲退出时间（默认 5000，测试用可缩短）
 */
import { existsSync, mkdirSync, writeFileSync, readFileSync, unlinkSync, readdirSync, statSync, renameSync, writeSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { makePng } from './png.mjs';

const args = process.argv.slice(2);
const flagIdx = args.findIndex((a) => a === '-batch' || a === '-r');
const payload = flagIdx >= 0 ? args[flagIdx + 1] : '';

function sleep(ms) {
  if (!ms || ms <= 0) return;
  const end = Date.now() + ms;
  while (Date.now() < end) { /* busy-wait：spawnSync 场景下可接受 */ }
}

function parseRunPath(code) {
  // 兼容两种形式：run('x.m') 与 run('x.m'); exit;
  const m = /^run\('(.+?)'\)(;\s*exit;?)?$/.exec(code.trim());
  return m ? m[1].replace(/''/g, "'") : null;
}

function emit(obj, exitCode = 0) {
  // 同步写 stdout：process.exit 不等管道 flush，异步 write 会丢输出
  writeSync(1, `STEPCODE_MATLAB_RESULT:${JSON.stringify(obj)}\n`);
  process.exit(exitCode);
}

/** daemon 模式：与 session.mjs 的 MATLAB daemon 同协议 */
function runDaemon(sessionDir, idleMsArg) {
  const queueDir = join(sessionDir, 'queue');
  const resultDir = join(sessionDir, 'results');
  mkdirSync(queueDir, { recursive: true });
  mkdirSync(resultDir, { recursive: true });
  const heartbeatFile = join(sessionDir, 'heartbeat');
  const stopFile = join(sessionDir, 'stop');
  if (existsSync(stopFile)) unlinkSync(stopFile);
  const idleMs = Number.isFinite(Number(idleMsArg)) && Number(idleMsArg) > 0
    ? Number(idleMsArg)
    : Number(process.env.FAKE_MATLAB_IDLE_MS || 5000);
  let lastActive = Date.now();
  const touch = () => writeFileSync(heartbeatFile, `${Date.now()}`);
  touch();
  const timer = setInterval(() => {
    touch();
    if (existsSync(stopFile)) {
      clearInterval(timer);
      try { unlinkSync(stopFile); } catch { /* 忽略 */ }
      process.exit(0);
    }
    let jobs = [];
    try { jobs = readdirSync(queueDir).filter((f) => f.endsWith('.job')); } catch { /* 忽略 */ }
    if (jobs.length === 0) {
      if (Date.now() - lastActive > idleMs) { clearInterval(timer); process.exit(0); }
      // 与真实 daemon 一致：清扫没有对应 job 的孤儿 cancel 标记。
      for (const cancelName of readdirSync(queueDir).filter((f) => f.endsWith('.cancel'))) {
        const stem = cancelName.replace(/(?:\.job)?\.cancel$/, '');
        if (!existsSync(join(queueDir, `${stem}.job`))) {
          try { unlinkSync(join(queueDir, cancelName)); } catch { /* 忽略 */ }
        }
      }
      return;
    }
    const jobName = jobs.sort((a, b) => statSync(join(queueDir, a)).mtimeMs - statSync(join(queueDir, b)).mtimeMs)[0];
    const stem = jobName.replace(/\.job$/, '');
    const cancelPath = [join(queueDir, `${stem}.cancel`), join(queueDir, `${stem}.job.cancel`)].find((p) => existsSync(p));
    if (cancelPath) {
      try { unlinkSync(join(queueDir, jobName)); } catch { /* 忽略 */ }
      try { unlinkSync(cancelPath); } catch { /* 忽略 */ }
      return;
    }
    let jobPath = join(queueDir, jobName);
    const claimedPath = join(queueDir, `${stem}.run`);
    try { renameSync(jobPath, claimedPath); jobPath = claimedPath; } catch { /* 回退到原 job */ }
    if (process.env.FAKE_MATLAB_DIE_AFTER_CLAIM === '1') process.exit(1);
    let job = {};
    let jobParseError = null;
    try { job = JSON.parse(readFileSync(jobPath, 'utf8')); } catch (err) { jobParseError = err; }
    // 与真机 daemon 契约一致：坏 job 用文件名 stem 回填 id，让调用方快速失败
    const jobId = job.id ?? stem;
    sleep(Number(process.env.FAKE_MATLAB_JOB_SLEEP_MS || process.env.FAKE_MATLAB_SLEEP_MS || 0));
    if (process.env.FAKE_MATLAB_FAIL === '1') {
      writeResult(resultDir, stem, { id: jobId, ok: false, output: '', exitCode: 1, error: 'fake failure: 模拟 MATLAB 执行报错' });
      try { unlinkSync(jobPath); } catch { /* 忽略 */ }
      lastActive = Date.now();
      return;
    }
    // 坏 job（JSON 解析失败）：与真机 daemon 一样快速失败并回填 id
    if (jobParseError) {
      writeResult(resultDir, stem, { id: jobId, ok: false, output: '', exitCode: 1, error: `fake failure: job-protocol: ${jobParseError.message}` });
      try { unlinkSync(jobPath); } catch { /* 忽略 */ }
      lastActive = Date.now();
      return;
    }
    // 真实执行 job.code 里的 run('...')：逐脚本生成占位图与 RESULT 行（嵌套 run 递归展开）
    const outputLines = [];
    const expandRuns = (code, depth = 0) => {
      const paths = [];
      for (const m of String(code).matchAll(/run\('(.+?)'\)/g)) {
        const p = m[1];
        if (!existsSync(p)) {
          outputLines.push(`STEPCODE_MATLAB_RESULT:${JSON.stringify({ ok: false, error: `fake: 脚本不存在 ${p}`, identifier: 'MATLAB:fakeMissingScript' })}`);
          continue;
        }
        const content = readFileSync(p, 'utf8');
        if (depth < 3 && /run\('/.test(content)) paths.push(...expandRuns(content, depth + 1));
        else paths.push(p);
      }
      return paths;
    };
    for (const scriptPath of expandRuns(job.code)) {
      const header = readFileSync(scriptPath, 'utf8').split('\n')[0];
      const outM = /\bout=(\S+)/.exec(header);
      const fmtM = /\bfmt=(\S+)/.exec(header);
      const nameM = /\bname=(\S+)/.exec(header);
      const out = outM ? outM[1] : null;
      const fmt = fmtM ? fmtM[1] : 'png';
      if (out && process.env.FAKE_MATLAB_STALE !== '1') {
        mkdirSync(dirname(out), { recursive: true });
        if (fmt === 'png' || fmt === 'jpg') writeFileSync(out, makePng(320, 240, [70, 130, 180]));
        else if (fmt === 'svg') writeFileSync(out, process.env.FAKE_MATLAB_BAD_SVG === '1' ? '<html>not svg</html>' : `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="240"><rect width="320" height="240" fill="#4682b4"/></svg>`);
        else if (fmt === 'pdf') writeFileSync(out, '%PDF-1.4\n% fake-matlab placeholder\n%%EOF\n');
        else writeFileSync(out, `fake-matlab fig placeholder for ${nameM ? nameM[1] : 'figure'}`);
        // sidecar（与真实生成脚本契约一致）
        writeFileSync(`${scriptPath}.result.json`, JSON.stringify({ ok: true, type: 'fake', name: nameM ? nameM[1] : null, files: [out], bytes: statSync(out).size, analyzer: 0 }));
      }
      outputLines.push(`STEPCODE_MATLAB_RESULT:${JSON.stringify({ ok: true, type: 'fake', name: nameM ? nameM[1] : null, files: out ? [out] : [], bytes: out ? statSync(out).size : 0, analyzer: 0 })}`);
    }
    const sessionOutputBytes = Math.max(0, Math.min(64 * 1024 * 1024, Number(process.env.FAKE_MATLAB_SESSION_OUTPUT_BYTES) || 0));
    if (sessionOutputBytes) outputLines.unshift('x'.repeat(sessionOutputBytes));
    writeResult(resultDir, stem, { id: job.id, ok: true, output: `${outputLines.join('\n')}\n`, exitCode: 0, error: '' });
    try { unlinkSync(jobPath); } catch { /* 忽略 */ }
    lastActive = Date.now();
  }, 25);
  timer.unref();
  // 主循环保活
  setInterval(() => touch(), 25);
}

/** 与 MATLAB daemon 一致：tmp + rename 原子写结果 */
function writeResult(resultDir, stem, payload) {
  const tmp = join(resultDir, `${stem}.tmp`);
  const final = join(resultDir, `${stem}.res`);
  writeFileSync(tmp, JSON.stringify(payload), 'utf8');
  renameSync(tmp, final);
}

sleep(Number(process.env.FAKE_MATLAB_SLEEP_MS || 0));

const daemonM = /sessionDaemon\('([^']+)'(?:,\s*(\d+))?/.exec(payload ?? '');
if (daemonM) {
  runDaemon(daemonM[1].replace(/''/g, "'"), daemonM[2] ? Number(daemonM[2]) : undefined);
} else {
  oneShot(payload);
}

function oneShot(payload) {
  const outputBytes = Math.max(0, Math.min(64 * 1024 * 1024, Number(process.env.FAKE_MATLAB_OUTPUT_BYTES) || 0));
  if (outputBytes) writeSync(1, 'x'.repeat(outputBytes));
  const scriptPath = payload.endsWith('.m') && existsSync(payload) ? payload : parseRunPath(payload ?? '');

  if (scriptPath && existsSync(scriptPath)) {
    if (process.env.FAKE_MATLAB_FAIL === '1') {
      emit({ ok: false, error: 'fake failure: 模拟 MATLAB 执行报错', identifier: 'MATLAB:fakeFail' }, 1);
    }
    const content = readFileSync(scriptPath, 'utf8');
    const header = content.split('\n')[0];
    if (header === '% stepcode-matlab-simulation-runner') {
      const programM = /scpProgramPath = '((?:[^']|'')+)';/.exec(content);
      const programPath = programM ? programM[1].replace(/''/g, "'") : null;
      const outputBlock = /scpOutputNames = \{([^}]*)\};/.exec(content);
      const checkBlock = /scpCheckNames = \{([^}]*)\};/.exec(content);
      const parseNames = (block) => block ? [...block[1].matchAll(/'((?:[^']|'')+)'/g)].map((m) => m[1].replace(/''/g, "'")) : [];
      const outputNames = parseNames(outputBlock);
      const checkNames = parseNames(checkBlock);
      if (!programPath || !existsSync(programPath)) {
        emit({ ok: false, type: 'fake', phase: 'preflight', error: `fake: 仿真文件不存在 ${programPath}`, analyzerIssueCount: 0, output: '', outputTruncated: false, outputs: {}, checks: [], allChecksPassed: false, checksEvaluated: false }, 1);
      }
      const outputs = {};
      for (const name of outputNames) outputs[name] = 14;
      const checkFailed = process.env.FAKE_MATLAB_CHECK_FAIL === '1';
      const checks = checkNames.map((name) => ({ name, passed: !checkFailed }));
      const payload = {
        ok: !checkFailed,
        type: 'fake',
        phase: checkFailed ? 'validation' : 'completed',
        program: programPath,
        analyzerIssueCount: 0,
        output: '[fake-matlab] simulation executed\n',
        outputTruncated: false,
        outputs,
        checks,
        allChecksPassed: !checkFailed,
        checksEvaluated: true,
        ...(checkFailed ? { error: 'fake: simulation assertion failed' } : {}),
      };
      if (process.env.FAKE_MATLAB_CHECKS_EVALUATED === '0') payload.checksEvaluated = false;
      if (process.env.FAKE_MATLAB_CHECKS_EVALUATED === 'missing') delete payload.checksEvaluated;
      emit(payload, checkFailed ? 1 : 0);
    }
    if (header === '% stepcode-matlab-program-runner') {
      const programM = /scpProgramPath = '((?:[^']|'')+)';/.exec(content);
      const programPath = programM ? programM[1].replace(/''/g, "'") : null;
      const runRequested = /scpRunRequested = true;/.test(content);
      const openEditor = /scpOpenEditor = true;/.test(content);
      if (!programPath || !existsSync(programPath)) {
        emit({ ok: false, type: 'fake', phase: 'preflight', error: `fake: 程序文件不存在 ${programPath}`, analyzerIssueCount: 0, output: '' }, 1);
      }
      emit({
        ok: true,
        type: 'fake',
        phase: runRequested ? 'completed' : (openEditor ? 'editor-opened' : 'written'),
        program: programPath,
        analyzerIssueCount: 0,
        output: runRequested ? '[fake-matlab] program executed\n' : '',
        outputTruncated: false,
      });
    }
    const outM = /\bout=(\S+)/.exec(header);
    const fmtM = /\bfmt=(\S+)/.exec(header);
    const nameM = /\bname=(\S+)/.exec(header);
    const out = outM ? outM[1] : null;
    const fmt = fmtM ? fmtM[1] : 'png';
    if (out && process.env.FAKE_MATLAB_STALE !== '1') {
      mkdirSync(dirname(out), { recursive: true });
      if (fmt === 'png' || fmt === 'jpg') writeFileSync(out, makePng(320, 240, [70, 130, 180]));
      else if (fmt === 'svg') writeFileSync(out, process.env.FAKE_MATLAB_BAD_SVG === '1' ? '<html>not svg</html>' : `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="240"><rect width="320" height="240" fill="#4682b4"/></svg>`);
      else if (fmt === 'pdf') writeFileSync(out, '%PDF-1.4\n% fake-matlab placeholder\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
      else writeFileSync(out, `fake-matlab fig placeholder for ${nameM ? nameM[1] : 'figure'}`);
    }
    emit({ ok: true, type: 'fake', name: nameM ? nameM[1] : null, files: out ? [out] : [] });
  }

  if (/STEPCODE_MATLAB_RESULT/.test(payload ?? '')) {
    // 与真实 MATLAB 契约一致：toolboxes 为换符合并的字符串（jsonencode 会转义为 \n）
    emit({ release: 'R2023b', version: '9.15.0.2100247', toolboxes: ['MATLAB', 'Statistics and Machine Learning Toolbox', 'Curve Fitting Toolbox'].join('\n') });
  }

  process.stdout.write(`[fake-matlab] executed: ${String(payload).slice(0, 200)}\n`);
}
