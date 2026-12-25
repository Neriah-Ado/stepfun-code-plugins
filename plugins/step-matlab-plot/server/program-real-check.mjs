#!/usr/bin/env node
/** matlab_write_code 真机专项验收：正常执行、语法预检、运行期错误、编辑器打开、哈希一致。 */
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { writeProgram, buildProgramRunner, verifyProgramFile, parseAnalyzerLine } from './program.mjs';
import { runScript } from './exec.mjs';
import { scriptPathFor } from './figures.mjs';

const outDir = mkdtempSync(join(tmpdir(), 'matlab-write-code-real-'));
const results = [];

async function runCase(name, code, { openEditor = false, run = true } = {}) {
  const written = writeProgram(outDir, name, code);
  if (!written.ok) throw new Error(`${name}: ${written.reason}`);
  const runner = scriptPathFor(outDir, `runner-${name}`);
  writeFileSync(runner, buildProgramRunner(written.file, { openEditor, run }), 'utf8');
  const executed = await runScript(runner, { timeoutMs: 120000 });
  const hash = verifyProgramFile(written.file, written.sha256);
  return {
    name,
    exitCode: executed.exitCode,
    result: executed.result,
    analyzer: parseAnalyzerLine(executed.stdout),
    resultLineCount: (executed.stdout.match(/STEPCODE_MATLAB_RESULT:/g) ?? []).length,
    hashOk: hash.ok,
    stderr: executed.stderr,
  };
}

results.push(await runCase('valid_program', 'x = 1:3; y = x.^2; disp(sum(y));\n'));
results.push(await runCase('syntax_program', 'x = ;\n'));
results.push(await runCase('runtime_program', "error('intentional runtime failure');\n"));
results.push(await runCase('editor_program', "disp('opened in MATLAB editor');\n", { openEditor: true, run: false }));
results.push(await runCase('large_output_program', "fprintf('%s', repmat('x',1,9000000));\n"));

const checks = [
  ['正常执行返回 completed 与输出 14', results[0].result?.ok === true && results[0].result.phase === 'completed' && String(results[0].result.output).includes('14')],
  ['语法错误在 preflight 被阻止', results[1].result?.ok === false && results[1].result.phase === 'preflight' && results[1].analyzer.length > 0],
  ['运行期错误返回 runtime 诊断', results[2].result?.ok === false && results[2].result.phase === 'runtime' && String(results[2].result.error).includes('intentional runtime failure')],
  ['MATLAB 编辑器打开返回 editor-opened', results[3].result?.ok === true && results[3].result.phase === 'editor-opened'],
  ['所有程序执行前后哈希一致', results.every((r) => r.hashOk)],
  ['大输出仍返回 completed 且在序列化前截断', results[4].result?.ok === true && results[4].result.phase === 'completed' && results[4].result.outputTruncated === true && results[4].result.output.length <= 200000],
  ['每次执行恰好一条 RESULT', results.every((r) => r.resultLineCount === 1)],
];

for (const [name, pass] of checks) console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}`);
console.log(JSON.stringify(results, null, 2));
process.exit(checks.every(([, pass]) => pass) ? 0 : 1);
