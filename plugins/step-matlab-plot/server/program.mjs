/**
 * step-matlab-plot 用户程序写入与执行辅助。
 * 用户代码与生成脚本分离：programs/ 保存可编辑 .m，.scripts/ 保存一次性 runner。
 */
import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ensureDir } from './figures.mjs';
import { FILE_NAME_RE, MAX_CODE_CHARS, matlabStr } from './validate.mjs';

const WIN_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
export const PROGRAM_RUNNER_HEADER = '% stepcode-matlab-program-runner';

function fail(reason) { return { ok: false, reason }; }
function sha256(buf) { return createHash('sha256').update(buf).digest('hex'); }

export function programDir(outDir, subdir = 'programs') {
  if (!['programs', 'simulations'].includes(subdir)) return null;
  return ensureDir(join(outDir, subdir));
}

export function assertProgramName(name) {
  let value = typeof name === 'string' ? name.trim() : '';
  if (value.toLowerCase().endsWith('.m')) value = value.slice(0, -2);
  if (!FILE_NAME_RE.test(value)) {
    return fail('程序名仅允许 [A-Za-z0-9][A-Za-z0-9_.-]{0,127}，不能含路径分隔符或以 - 开头');
  }
  const stem = value.replace(/\.[^.]*$/, '');
  if (WIN_RESERVED.test(stem) || WIN_RESERVED.test(stem.split('.')[0])) {
    return fail(`程序名不能使用 Windows 保留设备名：${value}`);
  }
  return { ok: true, value };
}

function existingFileState(file) {
  try {
    const lst = lstatSync(file);
    if (lst.isSymbolicLink()) return { kind: 'symlink' };
    const st = statSync(file);
    if (!st.isFile()) return { kind: 'not-file' };
    if (st.nlink > 1) return { kind: 'hardlink' };
    return { kind: 'file', bytes: st.size };
  } catch (err) {
    if (err?.code === 'ENOENT') return { kind: 'missing' };
    throw err;
  }
}

/** 写入用户程序并回读校验；默认防覆盖，overwrite=true 也拒绝链接文件。 */
export function writeProgram(outDir, name, code, { overwrite = false, subdir = 'programs' } = {}) {
  const checked = assertProgramName(name);
  if (!checked.ok) return checked;
  if (typeof code !== 'string' || !code.trim()) return fail('code 必须是非空 MATLAB 代码字符串');
  if (code.length > MAX_CODE_CHARS) return fail(`代码超过 ${MAX_CODE_CHARS} 字符上限`);
  if (code.includes('\0')) return fail('代码含有 NUL 控制字符');

  const dir = programDir(outDir, subdir);
  if (!dir) return fail('不支持的产物子目录');
  let chosen = null;
  let chosenName = null;
  let prior = null;
  for (let i = 1; i <= 99; i++) {
    const candidate = i === 1 ? checked.value : `${checked.value}-${i}`;
    const valid = assertProgramName(candidate);
    if (!valid.ok) break;
    chosenName = valid.value;
    const file = join(dir, `${valid.value}.m`);
    let state;
    try { state = existingFileState(file); } catch (err) { return fail(`无法检查程序文件：${err?.message ?? err}`); }
    if (state.kind === 'missing') { chosen = file; prior = null; break; }
    if (state.kind !== 'file') return fail(`目标程序文件不是可安全覆盖的普通文件：${file}`);
    if (overwrite && i === 1) { chosen = file; prior = state; break; }
  }
  if (!chosen) return fail(`程序文件 ${checked.value}.m 及 -2…-99 均已存在；请改名或显式 overwrite=true`);

  try {
    writeFileSync(chosen, code, { encoding: 'utf8', flag: overwrite && prior ? 'w' : 'wx' });
  } catch (err) {
    if (err?.code === 'EEXIST') return fail(`程序文件已被其他进程创建，请重试：${chosen}`);
    return fail(`写入程序文件失败：${err?.message ?? err}`);
  }
  const verified = verifyProgramFile(chosen);
  if (!verified.ok) return verified;
  return {
    ok: true,
    file: chosen,
    name: `${chosenName}.m`,
    bytes: verified.bytes,
    sha256: verified.sha256,
    overwritten: Boolean(overwrite && prior),
  };
}

export function parseAnalyzerLine(stdout) {
  const lines = String(stdout ?? '').split('\n');
  for (let i = lines.length - 1; i >= 0; i--) {
    const idx = lines[i].indexOf('STEPCODE_MATLAB_ANALYZER:');
    if (idx === -1) continue;
    try {
      const parsed = JSON.parse(lines[i].slice(idx + 'STEPCODE_MATLAB_ANALYZER:'.length).trim());
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

export function verifyProgramFile(file, expectedSha256 = null) {
  try {
    const lst = lstatSync(file);
    if (lst.isSymbolicLink()) return fail('程序文件是符号链接，拒绝读取');
    const st = statSync(file);
    if (!st.isFile()) return fail('程序路径不是普通文件');
    if (st.nlink > 1) return fail('程序文件是硬链接，拒绝读取');
    const buf = readFileSync(file);
    const actual = sha256(buf);
    if (expectedSha256 && actual !== expectedSha256) return fail('程序文件回读哈希不一致，写入可能不完整');
    return { ok: true, bytes: buf.length, sha256: actual };
  } catch (err) {
    return fail(`回读程序文件失败：${err?.message ?? err}`);
  }
}

/** 生成一次性 runner：Code Analyzer → 可选打开编辑器 → 可选执行 → 结构化 RESULT。 */
export function buildProgramRunner(programPath, { openEditor = false, run = false } = {}) {
  const p = String(programPath).replace(/\\/g, '/').replace(/'/g, "''");
  const runStmt = `run('${p}')`;
  const runInBase = `evalin('base', ${matlabStr(runStmt)})`;
  return `${PROGRAM_RUNNER_HEADER}
scpProgramPath = ${matlabStr(String(programPath).replace(/\\/g, '/'))};
scpOpenEditor = ${openEditor ? 'true' : 'false'};
scpRunRequested = ${run ? 'true' : 'false'};
scpResult = scpRunProgram(scpProgramPath, scpOpenEditor, scpRunRequested);

function scpResult = scpRunProgram(scpProgramPath, scpOpenEditor, scpRunRequested)
scpIssueData = {};
scpIssueCount = 0;
scpOutput = '';
scpOutputTruncated = false;
scpOk = true;
scpPhase = 'completed';
scpError = '';
scpIdentifier = '';
scpErrorLine = [];
try
  scpIssues = checkcode(scpProgramPath, '-id');
  scpIssueCount = numel(scpIssues);
  for scpI = 1:scpIssueCount
    scpIssueData{scpI} = struct('id', scpIssues(scpI).id, ...
      'message', scpIssues(scpI).message, 'line', scpIssues(scpI).line);
  end
catch scpErrInfo
  scpOk = false;
  scpPhase = 'preflight';
  scpError = scpErrInfo.message;
  scpIdentifier = scpErrInfo.identifier;
end
scpAnalyzerData = scpIssueData(1:min(200, end));
fprintf('STEPCODE_MATLAB_ANALYZER:%s\\n', jsonencode(scpAnalyzerData));
if scpOk && scpOpenEditor
  try
    if ispc
      winopen(scpProgramPath);
    else
      edit(scpProgramPath);
    end
    if ~scpRunRequested, scpPhase = 'editor-opened'; end
  catch scpErrInfo
    scpOk = false;
    scpPhase = 'editor-open';
    scpError = scpErrInfo.message;
    scpIdentifier = scpErrInfo.identifier;
  end
end
if scpOk && scpRunRequested
  scpSyntaxError = false;
  for scpI = 1:scpIssueCount
    if startsWith(scpIssues(scpI).id, 'SYN') || startsWith(scpIssues(scpI).id, 'STRIN'), scpSyntaxError = true; end
  end
  if scpSyntaxError
    scpOk = false;
    scpPhase = 'preflight';
    scpError = 'Code Analyzer 检测到 MATLAB 语法错误，已阻止执行';
  else
    try
      scpOutput = evalc(${matlabStr(runInBase)});
      [scpOutput, scpOutputTruncated] = scpLimitOutput(scpOutput);
    catch scpErrInfo
      scpOk = false;
      scpPhase = 'runtime';
      scpError = scpErrInfo.message;
      scpIdentifier = scpErrInfo.identifier;
      if ~isempty(scpErrInfo.stack), scpErrorLine = scpErrInfo.stack(1).line; end
    end
  end
end
scpResult = struct('ok', scpOk, 'phase', scpPhase, ...
  'program', scpProgramPath, 'analyzerIssueCount', scpIssueCount, ...
  'output', scpOutput, 'outputTruncated', scpOutputTruncated);
if ~scpOk
  scpResult.error = scpError;
  scpResult.identifier = scpIdentifier;
  scpResult.errorLine = scpErrorLine;
end
scpEncodedResult = jsonencode(scpResult);
if numel(unicode2native(scpEncodedResult, 'UTF-8')) > 7500000
  scpResult = struct('ok', false, 'phase', 'runtime', ...
    'program', scpProgramPath, 'analyzerIssueCount', scpIssueCount, ...
    'output', scpOutput, 'outputTruncated', scpOutputTruncated, ...
    'error', '程序结果超过 7500000 字节传输上限', 'identifier', '', 'errorLine', []);
  scpEncodedResult = jsonencode(scpResult);
end
fprintf('STEPCODE_MATLAB_RESULT:%s\\n', scpEncodedResult);
end

function [scpText, scpTruncated] = scpLimitOutput(scpText)
scpTruncated = numel(scpText) > 200000;
if scpTruncated
  scpText = scpText(end - 199999:end);
end
end
`;
}
