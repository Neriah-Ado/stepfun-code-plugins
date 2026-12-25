#!/usr/bin/env node
/**
 * step-matlab-plot MCP server v1.2.1（stdio JSON-RPC，零依赖；协议与 @modelcontextprotocol/sdk 兼容）。
 * 工具：matlab_env / matlab_plot_types / matlab_plot / matlab_plot_many / matlab_run / matlab_write_code / matlab_simulate / matlab_figure_ls / matlab_figure_read。
 * 安全：matlab_run 默认 dry-run，confirm=true 才执行（G3）；图表名/路径白名单（C-05）；
 *       长输出尾截断（C5）；MATLAB 缺失给安装指引。
 * 环境变量：MATLAB_MATE_BIN / MATLAB_MATE_ROOT / MATLAB_MATE_OUTDIR / MATLAB_MATE_FAKE（测试缝）。
 */
import { createInterface } from 'node:readline';
import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync, statSync, openSync, readSync, closeSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  PLOT_TYPES, buildPlotScript, validateSpec,
  INSTALL_GUIDANCE, matlabEnv, runScript, execScript, cleanupSidecars, readSidecar, classifyMatlabError,
  ensureDir, scriptPathFor, listFigures, readFigureAsync,
  resolveOutDir, isConfirmed, MAX_CODE_CHARS, resetSessions, stopAllSessionsSync,
  assertFigureName, writeProgram, verifyProgramFile, buildProgramRunner, parseAnalyzerLine,
  assertOutputNames, assertSimulationChecks, buildSimulationRunner,
} from './lib.mjs';
const PLUGIN_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
const VERSION = JSON.parse(readFileSync(join(PLUGIN_DIR, 'step.plugin.json'), 'utf8')).version;
const DEFAULT_OUTDIR = join(PLUGIN_DIR, 'figures');
const MAX_BATCH_CODE_CHARS = 8000000;   // 批量生成代码聚合上限（8MB）
const DRYRUN_CODE_MAX = 50000;          // dryRun 回传代码截断阈值
const nameReservations = new Map();     // outDir -> 正在执行的图表名，防止并发同名互相覆盖

function reserveName(outDir, name) {
  let set = nameReservations.get(outDir);
  if (!set) nameReservations.set(outDir, set = new Set());
  set.add(name);
}
function releaseName(outDir, name) {
  const set = nameReservations.get(outDir);
  if (!set) return;
  set.delete(name);
  if (!set.size) nameReservations.delete(outDir);
}

function outDirOrGuidance() {
  const r = resolveOutDir(process.env, DEFAULT_OUTDIR);
  if (!r.ok) return { error: 'invalid-outdir', reason: r.reason };
  return { ok: true, dir: ensureDir(r.value) };
}

// C5：长输出只保留尾部 N 行，并限制单行与总字符数。
function tailLines(text, max = 200, maxChars = 200000, maxLineChars = 10000) {
  const lines = String(text ?? '').split('\n');
  while (lines.length && lines.at(-1) === '') lines.pop();
  let truncated = lines.length > max;
  const slice = lines.slice(-max);
  const kept = [];
  let used = 0;
  for (let i = slice.length - 1; i >= 0; i--) {
    let line = slice[i];
    if (line.length > maxLineChars) {
      line = `${line.slice(0, maxLineChars)}…[单行已截断]`;
      truncated = true;
    }
    const remaining = maxChars - used;
    if (line.length > remaining) {
      kept.unshift(line.slice(0, Math.max(0, remaining)) + '…[输出已截断]');
      truncated = true;
      break;
    }
    kept.unshift(line);
    used += line.length + 1;
  }
  return { truncated, lines: kept };
}

// 防覆盖：已存在且未声明 overwrite 时自动追加 -2/-3…
// taken：本批次已占用的名字（批内同名也要去重，否则后写的脚本会覆盖先写的）。
// 探测优先：先用 existsSync/白名单找到可用名，最后只构建一次——避免同名冲突时
// 99 次全量重建（实测 200k 点 spec 最坏 ~1.1s → ~12ms）。
function uniqueBuild(spec, outDir, taken = null, reserve = false) {
  const base = typeof spec?.name === 'string' && spec.name.trim() ? spec.name.trim() : 'figure';
  const fmt = (typeof spec?.format === 'string' && spec.format.trim() ? spec.format.trim().toLowerCase() : 'png');
  const reserved = reserve ? nameReservations.get(outDir) : null;
  let chosen = null;
  for (let i = 1; i <= 99; i++) {
    const candidate = i === 1 ? base : `${base}-${i}`;
    const nameCheck = assertFigureName(candidate, fmt);
    if (!nameCheck.ok) break; // 候选名非法（如超长）→ 交给最终 build 报错
    const finalName = nameCheck.value;
    const clash = Boolean(taken?.has(finalName) || reserved?.has(finalName));
    const outFile = `${outDir.replace(/\\/g, '/')}/${finalName}.${fmt}`;
    if ((!existsSync(outFile) && !clash) || (spec.overwrite === true && i === 1 && !clash)) {
      chosen = { ...spec, name: finalName };
      break;
    }
  }
  const built = buildPlotScript(chosen ?? { ...spec, name: base }, outDir);
  if (!built.ok) return built;
  if (!chosen) {
    // 99 个候选名全被占用或被并发占用：显式报错，绝不静默覆盖。
    return { ok: false, reason: `输出文件名 ${base} 及 ${base}-2…${base}-99 均已存在或被并发占用；请改名或稍后重试` };
  }
  if (taken) taken.add(built.value.name);
  if (reserve) reserveName(outDir, built.value.name);
  return built;
}

const TOOLS = [
  { name: 'matlab_env', description: '探测 MATLAB 可用性/版本/工具箱清单（缺失时给安装指引）', inputSchema: { type: 'object', properties: { timeoutMs: { type: 'number' } } } },
  { name: 'matlab_plot_types', description: '列出支持的图形类型、必需/可选数据字段（不触达 MATLAB）', inputSchema: { type: 'object', properties: {} } },
  {
    name: 'matlab_plot',
    description: '按结构化 spec 生成 MATLAB 图表并导出文件；dryRun=true 只返回生成的 .m 代码不执行',
    inputSchema: {
      type: 'object',
      properties: {
        spec: { type: 'object' },
        dryRun: { type: 'boolean' },
      },
      required: ['spec'],
    },
  },
  {
    name: 'matlab_run',
    description: '执行任意 MATLAB 代码。默认 dry-run 只预览；confirm=true 才真正执行（危险操作，见 skill G3）',
    inputSchema: {
      type: 'object',
      properties: {
        code: { type: 'string' },
        confirm: { type: 'boolean' },
        timeoutMs: { type: 'number' },
      },
      required: ['code'],
    },
  },
  {
    name: 'matlab_write_code',
    description: '把 Prompt 生成的 MATLAB 代码写入独立 .m 文件并打开 MATLAB 编辑器；可选 Code Analyzer 预检与确认后一次性执行，返回文件哈希、诊断和运行结果',
    inputSchema: {
      type: 'object',
      properties: {
        code: { type: 'string', description: '完整 MATLAB 脚本或函数代码' },
        name: { type: 'string', description: '程序名，默认 program；无需写 .m 后缀' },
        openEditor: { type: 'boolean', default: true, description: 'Windows 用 winopen 打开 MATLAB 编辑器；其他平台用 edit' },
        run: { type: 'boolean', default: false, description: '是否在 Code Analyzer 预检后一次性执行；需要 confirm=true' },
        confirm: { type: 'boolean', description: '执行用户代码前必须为 true' },
        overwrite: { type: 'boolean', default: false, description: '允许覆盖同名普通 .m 文件；默认自动追加 -2' },
        timeoutMs: { type: 'number' },
      },
      required: ['code'],
    },
  },
  {
    name: 'matlab_simulate',
    description: '自主仿真：默认 dry-run 预览 MATLAB 脚本、输出变量与断言；confirm=true 后一次性执行，采集 outputs、逐项求值 checks，并返回哈希、Analyzer 诊断与结构化结果',
    inputSchema: {
      type: 'object',
      properties: {
        code: { type: 'string', description: '完整 MATLAB 仿真脚本' },
        name: { type: 'string', description: '仿真名，默认 simulation；无需写 .m 后缀' },
        outputs: { type: 'array', items: { type: 'string' }, description: '需要采集的 MATLAB 变量名' },
        checks: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              expression: { type: 'string', description: '仿真结束后求值的 MATLAB 逻辑表达式' },
            },
            required: ['expression'],
          },
          description: '仿真断言，全部通过才报告成功',
        },
        confirm: { type: 'boolean', description: '执行仿真前必须为 true' },
        overwrite: { type: 'boolean', default: false },
        timeoutMs: { type: 'number' },
      },
      required: ['code'],
    },
  },
  { name: 'matlab_figure_ls', description: '列出输出目录中的图表（名称/格式/大小/时间）', inputSchema: { type: 'object', properties: {} } },
  {
    name: 'matlab_figure_read',
    description: '按文件名读回图表（png/jpg/svg 以图片 content 返回，用于视觉验证）',
    inputSchema: {
      type: 'object',
      properties: { name: { type: 'string' } },
      required: ['name'],
    },
  },
  {
    name: 'matlab_plot_many',
    description: '批量绘图：多张图合并为一次 MATLAB 执行（会话内一个作业），N 张图只付一次启动成本；dryRun=true 只返回各图代码',
    inputSchema: {
      type: 'object',
      properties: {
        specs: { type: 'array', items: { type: 'object' } },
        dryRun: { type: 'boolean' },
      },
      required: ['specs'],
    },
  },
];

/** 写脚本并把 %SELF_PATH% 占位符替换为真实路径（供 checkcode 自检与 sidecar 使用）。
 *  路径做单引号成倍转义——outDir 可含引号时未转义会构成 MATLAB 注入；
 *  用函数作替换串——字符串替换串里的 $&/$'/$$ 会被特殊语义吞掉。 */
function writeScript(scriptPath, code) {
  const selfPath = scriptPath.replace(/\\/g, '/').replace(/'/g, "''");
  writeFileSync(scriptPath, code.replace(/%SELF_PATH%/g, () => selfPath), 'utf8');
}

const MAX_VERIFY_OUTPUT_BYTES = 256 * 1024 * 1024;

// 产物校验：非空 + 魔数与格式相符；只读取文件头，避免为大文件分配等量内存。
function verifyOutput(file, format) {
  let fd = null;
  try {
    const st = statSync(file);
    if (!st.isFile() || st.size === 0) return { ok: false, reason: 'empty-output' };
    if (st.size > MAX_VERIFY_OUTPUT_BYTES) return { ok: false, reason: 'output-too-large' };
    fd = openSync(file, 'r');
    const head = Buffer.alloc(8);
    const bytes = readSync(fd, head, 0, head.length, 0);
    const magic = head.subarray(0, bytes).toString('hex');
    const expect = { png: '89504e47', jpg: 'ffd8ff', svg: '3c3f786d', pdf: '25504446', fig: '4d41544c' }[format];
    // svg 允许 <?xml 与 <svg 两种起始；拒绝 <html 等伪 SVG。
    const svgOk = format === 'svg' && magic.startsWith('3c737667');
    if (expect && !magic.startsWith(expect) && !svgOk) return { ok: false, reason: 'magic-mismatch:' + format + ':' + magic };
    return { ok: true, bytes: st.size };
  } catch (e) {
    return { ok: false, reason: String(e?.message ?? e) };
  } finally {
    if (fd !== null) { try { closeSync(fd); } catch { /* 忽略 */ }
    }
  }
}

async function handlePlot(args) {
  const out = outDirOrGuidance();
  if (out.error) return out;
  const built = uniqueBuild(args?.spec, out.dir, null, args?.dryRun !== true);
  if (!built.ok) return { error: 'invalid-spec', reason: built.reason };
  const { code, outFile, name, format, type } = built.value;
  if (args?.dryRun === true) {
    return { dryRun: true, type, name, format, outFile, code: truncateCode(code), codeLength: code.length, codeTruncated: code.length > DRYRUN_CODE_MAX, warnings: built.value.warnings ?? [] };
  }
  const scriptPath = scriptPathFor(out.dir, name);
  const startedAt = Date.now();
  let run;
  try {
    writeScript(scriptPath, code);
    run = await execScript(scriptPath, { outDir: out.dir });
  } finally {
    releaseName(out.dir, name);
  }
  if (run.error === 'matlab-not-found') return { error: 'matlab-not-found', guidance: run.guidance };
  if (run.timedOut) return { error: 'timeout', name, format, outFile, message: run.message, script: scriptPath };
  if (run.error) {
    return { error: run.error, name, format, outFile, mode: run.mode, message: run.message, mayHaveExecuted: run.mayHaveExecuted, script: scriptPath };
  }
  const res = run.result;
  if (res && res.ok === false) {
    const cls = classifyMatlabError(res.error ?? '');
    return { error: 'matlab-error', name, format, outFile, mode: run.mode, pattern: cls.id, cause: cls.cause, action: cls.action, matlabError: res.error, analyzer: res.analyzer ?? null, script: scriptPath };
  }
  if (!existsSync(outFile)) {
    const cls = classifyMatlabError(`${run.stdout}\n${run.stderr}`);
    return { error: 'no-output', name, format, outFile, mode: run.mode, pattern: cls.id, cause: cls.cause, action: cls.action, stderr: tailLines(run.stderr, 50).lines, script: scriptPath };
  }
  const st = statSync(outFile);
  // 产物新鲜度：文件必须是本次执行写入的（mtime 不早于开始时刻）。
  // 否则预置的同名文件会让"无 RESULT 的异常协议路径"被报成 ok:true（假成功）。
  if (st.mtimeMs < startedAt) {
    return { error: 'stale-output', name, format, outFile, mode: run.mode, reason: '输出文件未被本次执行更新（可能是预置文件）；请检查 MATLAB 执行结果', script: scriptPath };
  }
  const verified = verifyOutput(outFile, format);
  if (!verified.ok) {
    return { error: 'invalid-output', name, format, outFile, mode: run.mode, reason: verified.reason, script: scriptPath };
  }
  return { ok: true, type, name, format, file: outFile, bytes: verified.bytes, mode: run.mode, analyzer: res?.analyzer ?? null, warnings: built.value.warnings ?? [], script: scriptPath };
}

async function handleRun(args) {
  const out = outDirOrGuidance();
  if (out.error) return out;
  const code = typeof args?.code === 'string' ? args.code : '';
  if (!code.trim()) return { error: 'missing-arg: code' };
  if (code.length > MAX_CODE_CHARS) return { error: 'code-too-large', reason: `代码超过 ${MAX_CODE_CHARS} 字符上限` };
  // G3：默认 dry-run，confirm=true 才触达 MATLAB
  if (!isConfirmed(args?.confirm)) {
    return { dryRun: true, code, message: 'dry-run：以上 MATLAB 代码不会被执行。确认无误后以 confirm=true 重新调用（任意 MATLAB 代码等同本机代码执行，请先人工审阅）。' };
  }
  const scriptPath = scriptPathFor(out.dir, `run-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`);
  writeFileSync(scriptPath, code, 'utf8');
  const run = await runScript(scriptPath, { timeoutMs: args?.timeoutMs });
  if (run.error === 'matlab-not-found') return { error: 'matlab-not-found', guidance: run.guidance };
  if (run.timedOut) return { error: 'timeout', script: scriptPath, message: run.message };
  const stdout = tailLines(run.stdout, 200);
  const stderr = tailLines(run.stderr, 200);
  const payload = {
    exitCode: run.exitCode, script: scriptPath,
    stdout: stdout.lines, stdoutTruncated: stdout.truncated || Boolean(run.stdoutTruncated),
    stderr: stderr.lines, stderrTruncated: stderr.truncated || Boolean(run.stderrTruncated),
  };
  if (run.exitCode !== 0) {
    const cls = classifyMatlabError(`${run.stdout}\n${run.stderr}`);
    return { ...payload, error: 'matlab-error', pattern: cls.id, cause: cls.cause, action: cls.action };
  }
  return payload;
}

/** Prompt → .m 文件 → MATLAB 编辑器 → 预检/一次性执行 → 哈希与结果校验。 */
async function handleWriteCode(args) {
  const out = outDirOrGuidance();
  if (out.error) return out;
  const code = typeof args?.code === 'string' ? args.code : '';
  if (!code.trim()) return { error: 'missing-arg: code' };
  if (code.length > MAX_CODE_CHARS) return { error: 'code-too-large', reason: `代码超过 ${MAX_CODE_CHARS} 字符上限` };

  const written = writeProgram(out.dir, args?.name ?? 'program', code, { overwrite: args?.overwrite === true });
  if (!written.ok) return { error: 'invalid-program', reason: written.reason };
  const fileInfo = { file: written.file, name: written.name, bytes: written.bytes, sha256: written.sha256, overwritten: written.overwritten };
  const openEditor = args?.openEditor !== false;
  const runRequested = args?.run === true;
  const execute = runRequested && isConfirmed(args?.confirm);

  if (!openEditor && !execute) {
    return { ok: true, ...fileInfo, written: true, editorOpened: false, executed: false, ...(runRequested ? { requiresConfirmation: true, message: '代码已写入；执行需要 confirm=true' } : {}) };
  }

  const runnerCode = buildProgramRunner(written.file, { openEditor, run: execute });
  const runnerPath = scriptPathFor(out.dir, `program-run-${randomUUID()}`);
  writeFileSync(runnerPath, runnerCode, 'utf8');
  const run = await runScript(runnerPath, { timeoutMs: args?.timeoutMs });
  if (run.error === 'matlab-not-found') return { error: 'matlab-not-found', ...fileInfo, written: true, guidance: run.guidance };
  if (run.timedOut) return { error: 'timeout', ...fileInfo, written: true, script: runnerPath, message: run.message };

  const analyzerIssues = parseAnalyzerLine(run.stdout);
  const result = run.result;
  const stdout = tailLines(run.stdout, 200);
  const stderr = tailLines(run.stderr, 200);
  if (!result) {
    const cls = classifyMatlabError(`${run.stdout}\n${run.stderr}`);
    return { error: 'matlab-error', ...fileInfo, written: true, script: runnerPath, exitCode: run.exitCode, pattern: cls.id, cause: cls.cause, action: cls.action, matlabError: 'MATLAB 未返回结构化 RESULT（可能执行了 exit/quit 或进程异常退出）', stdout: stdout.lines, stderr: stderr.lines };
  }
  if (result.ok === false) {
    const cls = classifyMatlabError(result.error ?? `${run.stdout}\n${run.stderr}`);
    return { error: result.phase === 'preflight' ? 'preflight-error' : 'matlab-error', ...fileInfo, written: true, script: runnerPath, phase: result.phase ?? null, pattern: cls.id, cause: cls.cause, action: cls.action, matlabError: result.error ?? null, identifier: result.identifier ?? null, errorLine: result.errorLine ?? null, analyzerIssueCount: result.analyzerIssueCount ?? analyzerIssues.length, analyzerIssues: analyzerIssues.slice(0, 200), stdout: stdout.lines, stderr: stderr.lines };
  }
  if (execute && result.phase !== 'completed') {
    return { error: 'unexpected-result', ...fileInfo, written: true, script: runnerPath, phase: result.phase ?? null, reason: '执行请求未返回 completed 阶段结果' };
  }
  if (!execute && openEditor && result.phase !== 'editor-opened') {
    return { error: 'unexpected-result', ...fileInfo, written: true, script: runnerPath, phase: result.phase ?? null, reason: '打开编辑器请求未返回 editor-opened 阶段结果' };
  }

  const after = verifyProgramFile(written.file, written.sha256);
  if (!after.ok) return { error: 'program-changed', ...fileInfo, written: true, script: runnerPath, reason: after.reason };
  const output = tailLines(result.output ?? '', 200);
  return {
    ok: true,
    ...fileInfo,
    written: true,
    editorOpened: openEditor,
    executed: execute,
    ...(runRequested && !execute ? { requiresConfirmation: true, message: '代码已写入并打开；执行需要 confirm=true' } : {}),
    mode: 'oneshot',
    phase: result.phase ?? null,
    analyzerIssueCount: result.analyzerIssueCount ?? analyzerIssues.length,
    analyzerIssues: analyzerIssues.slice(0, 200),
    analyzerIssuesTruncated: analyzerIssues.length > 200,
    output: output.lines,
    outputTruncated: output.truncated || result.outputTruncated === true,
    script: runnerPath,
  };
}

/** 自主仿真：预览 → 确认 → 一次性执行 → 输出采集 → 断言校验 → 结构化结果。 */
async function handleSimulate(args) {
  const out = outDirOrGuidance();
  if (out.error) return out;
  const code = typeof args?.code === 'string' ? args.code : '';
  if (!code.trim()) return { error: 'missing-arg: code' };
  if (code.length > MAX_CODE_CHARS) return { error: 'code-too-large', reason: `代码超过 ${MAX_CODE_CHARS} 字符上限` };

  const outputs = assertOutputNames(args?.outputs);
  if (!outputs.ok) return { error: 'invalid-outputs', reason: outputs.reason };
  const checks = assertSimulationChecks(args?.checks);
  if (!checks.ok) return { error: 'invalid-checks', reason: checks.reason };
  if (!isConfirmed(args?.confirm)) {
    return {
      dryRun: true,
      code,
      outputs: outputs.value,
      checks: checks.value,
      message: 'dry-run：仿真脚本、输出变量和断言尚未执行。审阅后以 confirm=true 重新调用。',
    };
  }

  const written = writeProgram(out.dir, args?.name ?? 'simulation', code, { overwrite: args?.overwrite === true, subdir: 'simulations' });
  if (!written.ok) return { error: 'invalid-program', reason: written.reason };
  const fileInfo = { file: written.file, name: written.name, bytes: written.bytes, sha256: written.sha256, overwritten: written.overwritten };
  const runnerCode = buildSimulationRunner(written.file, { outputs: outputs.value, checks: checks.value });
  const runnerPath = scriptPathFor(out.dir, `simulation-run-${randomUUID()}`);
  writeFileSync(runnerPath, runnerCode, 'utf8');
  const run = await runScript(runnerPath, { timeoutMs: args?.timeoutMs });
  if (run.error === 'matlab-not-found') return { error: 'matlab-not-found', ...fileInfo, written: true, guidance: run.guidance };
  if (run.timedOut) return { error: 'timeout', ...fileInfo, written: true, script: runnerPath, message: run.message };

  const after = verifyProgramFile(written.file, written.sha256);
  if (!after.ok) return { error: 'program-changed', ...fileInfo, written: true, script: runnerPath, reason: after.reason };

  const analyzerIssues = parseAnalyzerLine(run.stdout);
  const result = run.result;
  const stdout = tailLines(run.stdout, 200);
  const stderr = tailLines(run.stderr, 200);
  if (!result) {
    const cls = classifyMatlabError(`${run.stdout}\n${run.stderr}`);
    return { error: 'matlab-error', ...fileInfo, written: true, script: runnerPath, exitCode: run.exitCode, pattern: cls.id, cause: cls.cause, action: cls.action, matlabError: 'MATLAB 未返回结构化 RESULT（可能执行了 exit/quit 或进程异常退出）', stdout: stdout.lines, stderr: stderr.lines };
  }
  if (result.ok === false) {
    const cls = classifyMatlabError(result.error ?? `${run.stdout}\n${run.stderr}`);
    const errorByPhase = {
      preflight: 'preflight-error',
      runtime: 'matlab-error',
      output: 'output-error',
      validation: 'validation-error',
    };
    return {
      error: errorByPhase[result.phase] ?? 'matlab-error',
      ...fileInfo,
      written: true,
      script: runnerPath,
      phase: result.phase ?? null,
      pattern: cls.id,
      cause: cls.cause,
      action: cls.action,
      matlabError: result.error ?? null,
      identifier: result.identifier ?? null,
      errorLine: result.errorLine ?? null,
      analyzerIssueCount: result.analyzerIssueCount ?? analyzerIssues.length,
      analyzerIssues: analyzerIssues.slice(0, 200),
      outputs: result.outputs ?? {},
      checks: result.checks ?? [],
      allChecksPassed: result.allChecksPassed === true,
      checksEvaluated: result.checksEvaluated === true,
      stdout: stdout.lines,
      stderr: stderr.lines,
    };
  }
  if (result.phase !== 'completed' || result.checksEvaluated !== true || result.allChecksPassed !== true) {
    return { error: 'unexpected-result', ...fileInfo, written: true, script: runnerPath, phase: result.phase ?? null, allChecksPassed: result.allChecksPassed === true, checksEvaluated: result.checksEvaluated === true, reason: '仿真未返回 completed 且全部断言通过的结果' };
  }

  const output = tailLines(result.output ?? '', 200);
  return {
    ok: true,
    ...fileInfo,
    written: true,
    executed: true,
    mode: 'oneshot',
    phase: result.phase,
    analyzerIssueCount: result.analyzerIssueCount ?? analyzerIssues.length,
    analyzerIssues: analyzerIssues.slice(0, 200),
    analyzerIssuesTruncated: analyzerIssues.length > 200,
    outputs: result.outputs ?? {},
    checks: result.checks ?? [],
    allChecksPassed: true,
    checksEvaluated: result.checksEvaluated === true,
    output: output.lines,
    outputTruncated: output.truncated || result.outputTruncated === true,
    script: runnerPath,
  };
}

/** 批量绘图：多张图合并为一次 MATLAB 执行（会话内一个作业 / 一次性一个 -batch） */
async function handlePlotMany(args) {
  const out = outDirOrGuidance();
  if (out.error) return out;
  const specs = args?.specs;
  if (!Array.isArray(specs) || specs.length === 0) return { error: 'missing-arg: specs' };
  if (specs.length > 20) return { error: 'too-many-specs', reason: '单批最多 20 张图' };
  const built = [];
  const taken = new Set();
  const reserve = args?.dryRun !== true;
  const releaseBuilt = () => { for (const b of built) releaseName(out.dir, b.name); };
  let totalCodeChars = 0;
  for (let i = 0; i < specs.length; i++) {
    const b = uniqueBuild(specs[i], out.dir, taken, reserve);
    if (!b.ok) { releaseBuilt(); return { error: 'invalid-spec', index: i, reason: b.reason }; }
    totalCodeChars += b.value.code.length;
    // 边生成边判定：超限立即返回，避免为超大批付完全部构建成本
    if (totalCodeChars > MAX_BATCH_CODE_CHARS) {
      releaseBuilt();
      return { error: 'batch-too-large', index: i, reason: `批量生成代码合计已超 ${MAX_BATCH_CODE_CHARS} 字符（第 ${i + 1} 张后 ${totalCodeChars}）；请分批调用` };
    }
    built.push(b.value);
  }
  if (args?.dryRun === true) {
    return { dryRun: true, figures: built.map((b) => ({ name: b.name, type: b.type, format: b.format, outFile: b.outFile, code: truncateCode(b.code), warnings: b.warnings ?? [] })) };
  }
  // 逐图写脚本（%SELF_PATH% 已替换），再合并为一次执行
  let scriptPaths = [];
  const combinedPath = scriptPathFor(out.dir, `batch-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`);
  const startedAt = Date.now();
  let run;
  try {
    scriptPaths = built.map((b) => {
      const p = scriptPathFor(out.dir, b.name);
      writeScript(p, b.code);
      return p;
    });
    const combined = scriptPaths
      .map((p) => `run('${p.replace(/\\/g, '/').replace(/'/g, "''")}');`)
      .join('\n');
    writeScript(combinedPath, combined);
    run = await execScript(combinedPath, { outDir: out.dir });
  } finally {
    releaseBuilt();
  }
  if (run.error === 'matlab-not-found') return { error: 'matlab-not-found', guidance: run.guidance };
  if (run.error && !run.timedOut) {
    return { mode: run.mode, error: run.error, message: run.message, mayHaveExecuted: run.mayHaveExecuted, okCount: 0, total: built.length };
  }
  // 逐图 sidecar 兜底：RESULT 行丢失时（如 daemon 输出缓冲）仍能拿到每图结果；
  // 超时路径也走同一汇总——已落盘的图照常汇报，不丢结果
  const collected = collectFigures(built, scriptPaths, run, startedAt);
  cleanupSidecars(scriptPaths);
  if (run.timedOut) {
    return { mode: run.mode, error: 'timeout', message: run.message, figures: collected.figures, okCount: collected.okCount, total: collected.total };
  }
  const { figures, okCount, total } = collected;
  return { mode: run.mode, figures, okCount: figures.filter((f) => f.ok).length, total: figures.length };
}

/** dryRun 代码截断：避免回传数 MB 代码（与 matlab_run 的 20 万字符上限对齐） */
function truncateCode(code) {
  if (code.length <= DRYRUN_CODE_MAX) return code;
  return `${code.slice(0, DRYRUN_CODE_MAX)}\n...[代码过长已截断，共 ${code.length} 字符；正式调用将完整执行]`;
}

/** 汇总逐图结果：RESULT 行 → sidecar 兜底 → 文件存在性；失败图带诊断与定位信息 */
function collectFigures(built, scriptPaths, run, startedAt = Date.now()) {
  const sidecarResults = new Map();
  for (const p of scriptPaths ?? []) {
    const sc = readSidecar(p);
    if (sc?.name) sidecarResults.set(sc.name, sc);
  }
  const jobError = run.result?.error ?? run.matlabError ?? run.error ?? null;
  const figures = [];
  built.forEach((b, bi) => {
    const res = (run.results ?? []).find((r) => r && r.name === b.name) ?? sidecarResults.get(b.name) ?? null;
    const script = scriptPaths?.[bi] ?? null;
    if (res && res.ok === false) {
      const cls = classifyMatlabError(res.error ?? '');
      figures.push({
        name: b.name, type: b.type, error: 'matlab-error',
        pattern: cls.id, cause: cls.cause, action: cls.action,
        matlabError: res.error, identifier: res.identifier ?? null,
        script, outFile: b.outFile,
      });
      return;
    }
    if (!existsSync(b.outFile)) {
      // 无逐图 RESULT：用作业级错误回填诊断，避免只给裸 no-output
      const cls = jobError ? classifyMatlabError(jobError) : null;
      figures.push({
        name: b.name, type: b.type, error: 'no-output', outFile: b.outFile, script,
        ...(cls ? { pattern: cls.id, cause: cls.cause, action: cls.action, matlabError: jobError } : {}),
      });
      return;
    }
    const verified = verifyOutput(b.outFile, b.format);
    if (!verified.ok) {
      figures.push({ name: b.name, type: b.type, error: 'invalid-output', outFile: b.outFile, reason: verified.reason, script });
      return;
    }
    let st;
    try { st = statSync(b.outFile); } catch { st = null; }
    if (!st || st.mtimeMs < startedAt) {
      figures.push({ name: b.name, type: b.type, error: 'stale-output', outFile: b.outFile, script, reason: '输出文件未被本次批量作业更新' });
      return;
    }
    figures.push({ name: b.name, type: b.type, ok: true, file: b.outFile, bytes: verified.bytes, analyzer: res?.analyzer ?? null, warnings: b.warnings ?? [] });
  });
  return { figures, okCount: figures.filter((f) => f.ok).length, total: figures.length };
}

async function handleCall(name, args) {
  switch (name) {
    case 'matlab_env':
      return matlabEnv({ timeoutMs: args?.timeoutMs });
    case 'matlab_plot_types': {
      const types = {};
      for (const [k, v] of Object.entries(PLOT_TYPES)) types[k] = { desc: v.desc, required: v.data, optional: v.opt };
      return { types, formats: ['png', 'pdf', 'svg', 'jpg', 'fig'] };
    }
    case 'matlab_plot':
      return handlePlot(args);
    case 'matlab_plot_many':
      return handlePlotMany(args);
    case 'matlab_run':
      return handleRun(args);
    case 'matlab_write_code':
      return handleWriteCode(args);
    case 'matlab_simulate':
      return handleSimulate(args);
    case 'matlab_figure_ls': {
      const out = outDirOrGuidance();
      if (out.error) return out;
      return listFigures(out.dir);
    }
    case 'matlab_figure_read': {
      const out = outDirOrGuidance();
      if (out.error) return out;
      const fig = await readFigureAsync(out.dir, args?.name);
      if (fig.error) return fig;
      if (fig.format === 'png' || fig.format === 'jpg' || fig.format === 'svg') {
        return { image: { file: fig.file, mimeType: fig.mimeType, data: fig.data, bytes: fig.bytes, width: fig.width ?? null, height: fig.height ?? null }, text: `图表 ${fig.file}（${fig.bytes} 字节${fig.width ? `，${fig.width}×${fig.height}` : ''}）` };
      }
      return { file: fig.file, format: fig.format, bytes: fig.bytes, note: `${fig.format} 为非位图格式，请用系统程序打开：${fig.file}` };
    }
    default:
      return null;
  }
}

const rl = createInterface({ input: process.stdin });
const MAX_INFLIGHT_CALLS = 32;
let inflightCalls = 0;
const send = (msg) => process.stdout.write(`${JSON.stringify(msg)}\n`);
const writeStdout = (text) => new Promise((resolveP) => {
  if (process.stdout.write(text)) resolveP();
  else process.stdout.once('drain', resolveP);
});

// server 退出时清理会话 daemon，避免残留 MATLAB 进程。
// 注意：resetSessions 是异步的（stop 文件 + taskkill 进程树），必须等它完成再退出，
// 否则 process.exit(0) 会抢先、taskkill 永不执行（孤儿只能靠 90s 看门狗兜底）。
const gracefulShutdown = () => {
  resetSessions().then(() => process.exit(0)).catch(() => process.exit(0));
  // 兜底：清理超过 5s 仍没结束也强制退出
  setTimeout(() => process.exit(0), 5000).unref();
};
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, gracefulShutdown);
}
process.on('exit', () => { stopAllSessionsSync(); });
// stdin EOF（host 关闭管道）时主动退出：会话 daemon 的管道句会拉住事件循环
rl.on('close', gracefulShutdown);

rl.on('line', async (line) => {
  if (!line.trim()) return;
  let req;
  try {
    req = JSON.parse(line);
  } catch {
    send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
    return;
  }
  if (!req || typeof req !== 'object' || Array.isArray(req)) {
    send({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } });
    return;
  }
  const hasId = Object.hasOwn(req, 'id');
  const id = req.id;
  const reply = (msg) => { if (hasId) send(msg); };
  const validId = id === undefined || id === null || typeof id === 'string' || typeof id === 'number';
  if (req.jsonrpc !== '2.0' || !validId || typeof req.method !== 'string' ||
      (req.params !== undefined && (req.params === null || typeof req.params !== 'object'))) {
    send({ jsonrpc: '2.0', id: validId ? id ?? null : null, error: { code: -32600, message: 'Invalid Request' } });
    return;
  }
  const { method, params } = req;
  if (method === 'initialize') {
    reply({ jsonrpc: '2.0', id, result: { protocolVersion: '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'step-matlab-plot', version: VERSION } } });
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
    if (inflightCalls >= MAX_INFLIGHT_CALLS) {
      reply({ jsonrpc: '2.0', id, error: { code: -32000, message: 'Server busy: too many inflight tool calls' } });
      return;
    }
    inflightCalls++;
    try {
      let result;
      try {
        result = await handleCall(params?.name, params?.arguments);
      } catch (err) {
        // 防御性兜底：任何未预期异常都不能打垮 server 进程
        reply({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: JSON.stringify({ error: 'internal-error', message: String(err?.message ?? err) }) }], isError: true } });
        return;
      }
      if (result === null) {
        reply({ jsonrpc: '2.0', id, error: { code: -32602, message: `Unknown tool: ${params?.name}` } });
        return;
      }
      if (result?.error === 'matlab-not-found') {
        reply({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: result.guidance ?? INSTALL_GUIDANCE }], isError: true } });
        return;
      }
      if (result?.image) {
        // 手工拼 JSON：base64 字符集 [A-Za-z0-9+/=] 与固定 mimeType 无需转义，
        // 省掉 JSON.stringify 对 35MB 串的整份复制（峰值内存 ~95MB → ~60MB）
        const img = result.image;
        const dim = img.width ? `,"width":${img.width},"height":${img.height}` : '';
        await writeStdout(`{"jsonrpc":"2.0","id":${JSON.stringify(id)},"result":{"content":[{"type":"image","data":"${img.data}","mimeType":"${img.mimeType}"},{"type":"text","text":${JSON.stringify(result.text)}}],"structuredContent":{"file":${JSON.stringify(img.file)},"format":"${img.mimeType}","bytes":${img.bytes}${dim}}}}\n`);
        return;
      }
      reply({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }], structuredContent: result } });
      return;
    } finally {
      inflightCalls--;
    }
  }
  reply({ jsonrpc: '2.0', id: id ?? null, error: { code: -32601, message: `Method not found: ${method}` } });
});
