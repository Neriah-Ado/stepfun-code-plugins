#!/usr/bin/env node
/** matlab_simulate 真机专项验收：正常仿真、断言失败、缺少输出、运行期错误、语法错误、非有限输出。 */
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { writeProgram, verifyProgramFile, parseAnalyzerLine } from './program.mjs';
import { buildSimulationRunner } from './simulation.mjs';
import { runScript } from './exec.mjs';
import { scriptPathFor } from './figures.mjs';

const outDir = mkdtempSync(join(tmpdir(), 'matlab-simulate-real-'));
const results = [];

async function runCase(name, code, { outputs = [], checks = [] } = {}) {
  const written = writeProgram(outDir, name, code, { subdir: 'simulations' });
  if (!written.ok) throw new Error(`${name}: ${written.reason}`);
  const runner = scriptPathFor(outDir, `simulation-run-${name}`);
  writeFileSync(runner, buildSimulationRunner(written.file, { outputs, checks }), 'utf8');
  const executed = await runScript(runner, { timeoutMs: 120000 });
  return {
    name,
    exitCode: executed.exitCode,
    result: executed.result,
    analyzer: parseAnalyzerLine(executed.stdout),
    resultLineCount: (executed.stdout.match(/STEPCODE_MATLAB_RESULT:/g) ?? []).length,
    hashOk: verifyProgramFile(written.file, written.sha256).ok,
    stderr: executed.stderr,
  };
}

results.push(await runCase('decay_simulation', `dt = 0.001;
t = 0:dt:1;
y = zeros(size(t));
y(1) = 1;
for i = 1:numel(t)-1
  y(i+1) = y(i) - dt*y(i);
end
finalValue = y(end);
maxError = max(abs(y - exp(-t)));
`, {
  outputs: ['finalValue', 'maxError'],
  checks: [{ name: 'final_close', expression: 'abs(finalValue - exp(-1)) < 1e-3' }, { name: 'error_bounded', expression: 'maxError < 1e-3' }],
}));
results.push(await runCase('assertion_failure', 'result = 14;\n', {
  outputs: ['result'],
  checks: [{ name: 'wrong_expectation', expression: 'result == 15' }],
}));
results.push(await runCase('missing_output', 'result = 14;\n', { outputs: ['missing'] }));
results.push(await runCase('runtime_failure', "error('intentional simulation failure');\n"));
results.push(await runCase('syntax_failure', 'result = ;\n'));
results.push(await runCase('nonfinite_output', 'result = Inf;\n', { outputs: ['result'] }));
results.push(await runCase('nested_nonfinite_output', "result = struct('x', [1 NaN]);\n", { outputs: ['result'] }));
results.push(await runCase('runner_state_collision', 'result = 1;\nscpCheckExpressions = {};\nscpOutputNames = {};\n', {
  outputs: ['result'], checks: [{ name: 'must_fail', expression: 'result == 2' }],
}));
results.push(await runCase('large_output_simulation', "fprintf('%s', repmat('x',1,9000000));\nresult = 14;\n", {
  outputs: ['result'], checks: [{ name: 'result_is_14', expression: 'result == 14' }],
}));

const checks = [
  ['衰减仿真返回 completed、输出合理且断言通过', results[0].result?.ok === true && results[0].result.phase === 'completed' && Math.abs(results[0].result.outputs?.finalValue - Math.exp(-1)) < 1e-3 && results[0].result.outputs?.maxError < 1e-3 && results[0].result.allChecksPassed === true],
  ['断言失败返回 validation 且保留输出', results[1].result?.ok === false && results[1].result.phase === 'validation' && results[1].result.outputs?.result === 14 && results[1].result.allChecksPassed === false],
  ['缺少输出变量返回 output 阶段', results[2].result?.ok === false && results[2].result.phase === 'output'],
  ['运行期错误返回 runtime 诊断', results[3].result?.ok === false && results[3].result.phase === 'runtime' && String(results[3].result.error).includes('intentional simulation failure')],
  ['语法错误在 preflight 被阻止', results[4].result?.ok === false && results[4].result.phase === 'preflight' && results[4].analyzer.length > 0],
  ['NaN/Inf 输出被拒绝', results[5].result?.ok === false && results[5].result.phase === 'output'],
  ['嵌套 NaN/Inf 输出被拒绝', results[6].result?.ok === false && results[6].result.phase === 'output'],
  ['所有仿真文件执行前后哈希一致', results.every((r) => r.hashOk)],
  ['用户变量不能覆盖 runner 断言状态', results[7].result?.ok === false && results[7].result.phase === 'validation' && results[7].result.allChecksPassed === false && results[7].result.checksEvaluated === true && results[7].result.checks?.length === 1 && results[7].result.checks[0].passed === false],
  ['大输出仿真仍返回结构化 completed 结果', results[8].result?.ok === true && results[8].result.phase === 'completed' && results[8].result.outputTruncated === true && results[8].result.output.length <= 200000],
  ['每次执行恰好一条 RESULT', results.every((r) => r.resultLineCount === 1)],
];

for (const [name, pass] of checks) console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}`);
console.log(JSON.stringify(results, null, 2));
process.exit(checks.every(([, pass]) => pass) ? 0 : 1);
