/**
 * step-matlab-plot 自主仿真辅助：校验输出变量与断言，生成一次性仿真 runner。
 */
import { matlabStr } from './validate.mjs';

export const SIMULATION_RUNNER_HEADER = '% stepcode-matlab-simulation-runner';
const OUTPUT_NAME_RE = /^[A-Za-z][A-Za-z0-9_]*$/;
const MAX_OUTPUTS = 64;
const MAX_CHECKS = 64;
const MAX_EXPRESSION_CHARS = 4000;
const MAX_OUTPUT_JSON_CHARS = 1000000;
const MAX_TOTAL_OUTPUT_JSON_CHARS = 8000000;

function fail(reason) { return { ok: false, reason }; }

export function assertOutputNames(outputs) {
  if (outputs === undefined) return { ok: true, value: [] };
  if (!Array.isArray(outputs)) return fail('outputs 必须是 MATLAB 变量名数组');
  if (outputs.length > MAX_OUTPUTS) return fail(`outputs 最多 ${MAX_OUTPUTS} 项`);
  const seen = new Set();
  for (const name of outputs) {
    if (typeof name !== 'string' || !OUTPUT_NAME_RE.test(name)) {
      return fail(`非法 MATLAB 输出变量名：${String(name)}`);
    }
    if (/^scp_/.test(name) || name === 'ans') return fail(`输出变量名保留给 runner：${name}`);
    if (seen.has(name)) return fail(`重复的输出变量名：${name}`);
    seen.add(name);
  }
  return { ok: true, value: [...outputs] };
}

export function assertSimulationChecks(checks) {
  if (checks === undefined) return { ok: true, value: [] };
  if (!Array.isArray(checks)) return fail('checks 必须是断言数组');
  if (checks.length > MAX_CHECKS) return fail(`checks 最多 ${MAX_CHECKS} 项`);
  const normalized = [];
  for (let i = 0; i < checks.length; i++) {
    const check = checks[i];
    if (!check || typeof check !== 'object' || Array.isArray(check)) return fail(`checks[${i}] 必须是对象`);
    const name = typeof check.name === 'string' && check.name.trim() ? check.name.trim() : `check_${i + 1}`;
    if (name.length > 128 || /[\r\n\t\u0000-\u001f]/.test(name)) return fail(`checks[${i}].name 含控制字符或超过 128 字符`);
    if (typeof check.expression !== 'string' || !check.expression.trim()) return fail(`checks[${i}].expression 必须是非空 MATLAB 逻辑表达式`);
    if (check.expression.length > MAX_EXPRESSION_CHARS) return fail(`checks[${i}].expression 超过 ${MAX_EXPRESSION_CHARS} 字符`);
    if (check.expression.includes('\0')) return fail(`checks[${i}].expression 含有 NUL 控制字符`);
    normalized.push({ name, expression: check.expression });
  }
  return { ok: true, value: normalized };
}

function matlabCellStr(values) {
  return `{${values.map((v) => matlabStr(v)).join(', ')}}`;
}

/** 生成仿真 runner：预检 → 执行 → 采集 outputs → 逐项求值 checks → 结构化 RESULT。 */
export function buildSimulationRunner(programPath, { outputs = [], checks = [] } = {}) {
  const p = String(programPath).replace(/\\/g, '/').replace(/'/g, "''");
  const runStmt = `run('${p}')`;
  const checkNames = checks.map((c) => c.name);
  const checkExpressions = checks.map((c) => c.expression);
  return `${SIMULATION_RUNNER_HEADER}
scpProgramPath = ${matlabStr(String(programPath).replace(/\\/g, '/'))};
scpOutputNames = ${matlabCellStr(outputs)};
scpCheckNames = ${matlabCellStr(checkNames)};
scpCheckExpressions = ${matlabCellStr(checkExpressions)};
scpIssueData = {};
scpIssueCount = 0;
scpOutput = '';
scpOutputData = struct();
scpTotalOutputChars = 0;
scpCheckData = {};
scpAllChecksPassed = true;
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
fprintf('STEPCODE_MATLAB_ANALYZER:%s\\n', jsonencode(scpIssueData));
if scpOk
  scpSyntaxError = false;
  for scpI = 1:scpIssueCount
    if startsWith(scpIssues(scpI).id, 'SYN') || startsWith(scpIssues(scpI).id, 'STRIN'), scpSyntaxError = true; end
  end
  if scpSyntaxError
    scpOk = false;
    scpPhase = 'preflight';
    scpError = 'Code Analyzer 检测到 MATLAB 语法错误，已阻止执行';
  end
end
if scpOk
  try
    scpOutput = evalc(${matlabStr(runStmt)});
  catch scpErrInfo
    scpOk = false;
    scpPhase = 'runtime';
    scpError = scpErrInfo.message;
    scpIdentifier = scpErrInfo.identifier;
    if ~isempty(scpErrInfo.stack), scpErrorLine = scpErrInfo.stack(1).line; end
  end
end
if scpOk
  try
    for scpI = 1:numel(scpOutputNames)
      scpName = scpOutputNames{scpI};
      if ~exist(scpName, 'var'), error('缺少输出变量：%s', scpName); end
      scpValue = eval(scpName);
      if ~scpFiniteJsonValue(scpValue), error('输出变量 %s 含有 NaN/Inf 或不受支持类型', scpName); end
      scpEncoded = jsonencode(scpValue);
      if numel(scpEncoded) > ${MAX_OUTPUT_JSON_CHARS}, error('输出变量 %s 的 JSON 表示超过 %d 字符', scpName, ${MAX_OUTPUT_JSON_CHARS}); end
      scpTotalOutputChars = scpTotalOutputChars + numel(scpEncoded);
      if scpTotalOutputChars > ${MAX_TOTAL_OUTPUT_JSON_CHARS}, error('输出变量 JSON 总量超过 %d 字符', ${MAX_TOTAL_OUTPUT_JSON_CHARS}); end
      scpOutputData.(scpName) = scpValue;
    end
  catch scpErrInfo
    scpOk = false;
    scpPhase = 'output';
    scpError = scpErrInfo.message;
    scpIdentifier = scpErrInfo.identifier;
  end
end
if scpOk
  for scpI = 1:numel(scpCheckExpressions)
    scpCheckName = scpCheckNames{scpI};
    try
      scpCheckValue = eval(scpCheckExpressions{scpI});
      if ~isscalar(scpCheckValue) || ~(islogical(scpCheckValue) || (isnumeric(scpCheckValue) && isfinite(scpCheckValue) && ismember(scpCheckValue, [0 1])))
        error('断言必须返回标量逻辑值或 0/1');
      end
      scpPassed = logical(scpCheckValue);
      scpCheckData{end+1} = struct('name', scpCheckName, 'passed', scpPassed);
      if ~scpPassed, scpAllChecksPassed = false; end
    catch scpErrInfo
      scpAllChecksPassed = false;
      scpCheckData{end+1} = struct('name', scpCheckName, 'passed', false, ...
        'error', scpErrInfo.message, 'identifier', scpErrInfo.identifier);
    end
  end
  if ~scpAllChecksPassed
    scpOk = false;
    scpPhase = 'validation';
    scpError = '一项或多项仿真断言未通过';
  end
end
scpResult = struct('ok', scpOk, 'phase', scpPhase, ...
  'program', scpProgramPath, 'analyzerIssueCount', scpIssueCount, ...
  'output', scpOutput, 'allChecksPassed', scpAllChecksPassed);
scpResult.outputs = scpOutputData;
scpResult.checks = scpCheckData;
if ~scpOk
  scpResult.error = scpError;
  scpResult.identifier = scpIdentifier;
  scpResult.errorLine = scpErrorLine;
end
fprintf('STEPCODE_MATLAB_RESULT:%s\\n', jsonencode(scpResult));

function tf = scpFiniteJsonValue(value)
tf = false;
if isnumeric(value)
  tf = all(isfinite(value(:)));
elseif islogical(value) || ischar(value) || isstring(value)
  tf = true;
elseif iscell(value)
  tf = true;
  for scpI = 1:numel(value)
    if ~scpFiniteJsonValue(value{scpI}), tf = false; return; end
  end
elseif isstruct(value)
  tf = true;
  scpFields = fieldnames(value);
  for scpI = 1:numel(value)
    for scpJ = 1:numel(scpFields)
      if ~scpFiniteJsonValue(value(scpI).(scpFields{scpJ})), tf = false; return; end
    end
  end
else
  tf = false;
end
end
`;
}
