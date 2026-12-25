/**
 * step-matlab-plot 单元测试：node --test server/lib.test.mjs
 * 覆盖：输入校验白名单、16 类图形代码生成、转义、错误分类、fake 缝端到端。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, existsSync, mkdirSync, readFileSync, readdirSync, utimesSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  PLOT_TYPES, buildPlotScript, validateSpec,
  parseResultLine, classifyMatlabError, runScript, execScript, execInSession, readFigure, readFigureAsync, listFigures, readSidecar,
  stopSession, sessionStatus,
  assertFigureName, assertFormat, matlabStr, toNumVector, toNumMatrix, toStrVector,
  resolveDataFile, resolveOutDir, scriptPathFor,
  assertProgramName, writeProgram, verifyProgramFile, buildProgramRunner, parseAnalyzerLine,
  assertOutputNames, assertSimulationChecks, buildSimulationRunner,
} from './lib.mjs';
import { countInlineNumbers } from './validate.mjs';
import { MAX_CAPTURE_BYTES } from './exec.mjs';

const OUT = join(mkdtempSync(join(tmpdir(), 'matlab-plot-test-')), 'figures');
const TEST_DIR = fileURLToPath(new URL('.', import.meta.url));
process.env.MATLAB_MATE_FAKE = join(TEST_DIR, 'fake-matlab.mjs');

// ---------- 校验 ----------
test('assertFigureName：合法名/穿越/前导横线/扩展名剥离', () => {
  assert.equal(assertFigureName('demo', 'png').value, 'demo');
  assert.equal(assertFigureName('demo.png', 'png').value, 'demo');
  assert.equal(assertFigureName('a.b-c_1', 'svg').value, 'a.b-c_1');
  assert.equal(assertFigureName('../evil', 'png').ok, false);
  assert.equal(assertFigureName('-flag', 'png').ok, false);
  assert.equal(assertFigureName('a/b', 'png').ok, false);
  assert.equal(assertFigureName('a'.repeat(200), 'png').ok, false);
  assert.equal(assertFigureName('', 'png').ok, false);
});

test('assertFormat 仅接受白名单格式', () => {
  assert.equal(assertFormat('png').value, 'png');
  assert.equal(assertFormat('SVG').value, 'svg');
  assert.equal(assertFormat('exe').ok, false);
  assert.equal(assertFormat(undefined).value, 'png');
});

test('matlabStr 单引号成倍转义', () => {
  assert.equal(matlabStr("a'b"), "'a''b'");
  assert.equal(matlabStr('x'), "'x'");
});

test('toNumVector 拒绝 NaN/Infinity/非数字与超限', () => {
  assert.deepEqual(toNumVector([1, -2.5, 0]).value, [1, -2.5, 0]);
  assert.equal(toNumVector([NaN]).ok, false);
  assert.equal(toNumVector([Infinity]).ok, false);
  assert.equal(toNumVector(['1']).ok, false);
  assert.equal(toNumVector([]).ok, false);
  assert.equal(toNumVector(new Array(200001).fill(1)).ok, false);
});

test('toNumMatrix 拒绝 ragged 与空行', () => {
  assert.deepEqual(toNumMatrix([[1, 2], [3, 4]]).value, [[1, 2], [3, 4]]);
  assert.equal(toNumMatrix([[1, 2], [3]]).ok, false);
  assert.equal(toNumMatrix([[], []]).ok, false);
});

test('toStrVector 拒绝非字符串', () => {
  assert.deepEqual(toStrVector(['a', 'b']).value, ['a', 'b']);
  assert.equal(toStrVector(['a', 1]).ok, false);
});

test('resolveDataFile：不存在/非文件/超限均拒绝', () => {
  assert.equal(resolveDataFile('no-such-file.csv').ok, false);
  const tmp = join(mkdtempSync(join(tmpdir(), 'mp-')), 'x.csv');
  writeFileSync(tmp, '1,2\n3,4\n');
  assert.equal(resolveDataFile(tmp).value, tmp);
});

test('resolveOutDir：相对路径拒绝，缺省回落', () => {
  assert.equal(resolveOutDir({ MATLAB_MATE_OUTDIR: 'rel/dir' }, '/fallback').ok, false);
  const absolute = process.platform === 'win32' ? 'D:\\abs' : '/tmp/abs';
  assert.equal(resolveOutDir({ MATLAB_MATE_OUTDIR: absolute }, '/fallback').value, absolute);
  assert.equal(resolveOutDir({}, '/fallback').value, '/fallback');
});

// ---------- Prompt 程序写入 ----------
test('assertProgramName：合法名/扩展名/穿越/保留设备名', () => {
  assert.equal(assertProgramName('demo').value, 'demo');
  assert.equal(assertProgramName('demo.m').value, 'demo');
  assert.equal(assertProgramName('a.b-c_1').value, 'a.b-c_1');
  for (const bad of ['../evil', '-flag', 'a/b', 'a\\b', '', 'CON', 'nul.m', 'a'.repeat(200)]) {
    assert.equal(assertProgramName(bad).ok, false, `name=${bad} 应被拒`);
  }
});

test('writeProgram：回读哈希、默认防覆盖与显式覆盖', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mp-program-'));
  const code = "x = 1:3;\ndisp(sum(x));\n";
  const first = writeProgram(dir, 'demo', code);
  assert.equal(first.ok, true, first.reason);
  assert.equal(first.name, 'demo.m');
  assert.equal(first.bytes, Buffer.byteLength(code));
  assert.match(first.sha256, /^[a-f0-9]{64}$/);
  assert.equal(readFileSync(first.file, 'utf8'), code);
  assert.equal(verifyProgramFile(first.file, first.sha256).ok, true);
  assert.equal(verifyProgramFile(first.file, '0'.repeat(64)).ok, false);

  const second = writeProgram(dir, 'demo.m', 'disp(2);');
  assert.equal(second.ok, true, second.reason);
  assert.equal(second.name, 'demo-2.m');
  assert.equal(second.overwritten, false);

  const replaced = writeProgram(dir, 'demo', 'disp(3);', { overwrite: true });
  assert.equal(replaced.ok, true, replaced.reason);
  assert.equal(replaced.overwritten, true);
  assert.equal(readFileSync(replaced.file, 'utf8'), 'disp(3);');
});

test('writeProgram：拒绝空代码、NUL 与超限代码', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mp-program-bad-'));
  assert.equal(writeProgram(dir, 'x', '   ').ok, false);
  assert.equal(writeProgram(dir, 'x', 'disp(1);\0').ok, false);
  assert.equal(writeProgram(dir, 'x', 'a'.repeat(200001)).ok, false);
});

test('buildProgramRunner：路径转义、编辑器/执行标记与结构化结果', () => {
  const code = buildProgramRunner("C:/tmp/a'b/program.m", { openEditor: true, run: true });
  assert.match(code, /^% stepcode-matlab-program-runner/);
  assert.match(code, /scpProgramPath = 'C:\/tmp\/a''b\/program.m';/);
  assert.match(code, /scpOpenEditor = true;/);
  assert.match(code, /scpRunRequested = true;/);
  assert.match(code, /winopen\(scpProgramPath\)/);
  assert.match(code, /checkcode\(scpProgramPath, '-id'\)/);
  assert.match(code, /STEPCODE_MATLAB_RESULT/);
  assert.doesNotMatch(code, /exit\(/);
});

test('parseAnalyzerLine：提取末行 JSON 并容忍坏行', () => {
  assert.deepEqual(parseAnalyzerLine('noise\nSTEPCODE_MATLAB_ANALYZER:[{"id":"SYN","line":1}]'), [{ id: 'SYN', line: 1 }]);
  assert.deepEqual(parseAnalyzerLine('STEPCODE_MATLAB_ANALYZER:{bad json'), []);
  assert.deepEqual(parseAnalyzerLine('nothing'), []);
});

test('fake 缝：程序写入→打开/执行 runner→哈希保持一致', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mp-program-fake-'));
  const written = writeProgram(dir, 'fake_program', 'disp(14);');
  assert.equal(written.ok, true, written.reason);
  const runner = scriptPathFor(dir, 'program-run-fake-test');
  writeFileSync(runner, buildProgramRunner(written.file, { openEditor: true, run: true }), 'utf8');
  const run = await runScript(runner, { timeoutMs: 30000 });
  assert.equal(run.exitCode, 0, JSON.stringify(run));
  assert.equal(run.result?.ok, true);
  assert.equal(run.result?.phase, 'completed');
  assert.equal(verifyProgramFile(written.file, written.sha256).ok, true);
});

test('fake 缝：程序执行失败返回结构化错误', async () => {
  process.env.FAKE_MATLAB_FAIL = '1';
  try {
    const dir = mkdtempSync(join(tmpdir(), 'mp-program-fail-'));
    const written = writeProgram(dir, 'fake_fail', "error('intentional');");
    const runner = scriptPathFor(dir, 'program-run-fake-fail');
    writeFileSync(runner, buildProgramRunner(written.file, { openEditor: false, run: true }), 'utf8');
    const run = await runScript(runner, { timeoutMs: 30000 });
    assert.equal(run.exitCode, 1);
    assert.equal(run.result?.ok, false);
  } finally {
    delete process.env.FAKE_MATLAB_FAIL;
  }
});

// ---------- 自主仿真 ----------
test('assertOutputNames：合法变量名、重复与非法名', () => {
  assert.deepEqual(assertOutputNames(['result', 'errorMax']).value, ['result', 'errorMax']);
  assert.deepEqual(assertOutputNames(undefined).value, []);
  assert.equal(assertOutputNames('result').ok, false);
  assert.equal(assertOutputNames(['1bad']).ok, false);
  assert.equal(assertOutputNames(['scp_ok']).ok, false);
  assert.equal(assertOutputNames(['scpOutput']).ok, false);
  assert.equal(assertOutputNames(['a'.repeat(64)]).ok, false);
  assert.equal(assertOutputNames(['for']).ok, false);
  assert.equal(assertOutputNames(['ans']).ok, false);
  assert.equal(assertOutputNames(['x', 'x']).ok, false);
  assert.equal(assertOutputNames(Array.from({ length: 65 }, (_, i) => `v${i}`)).ok, false);
});

test('assertSimulationChecks：默认名、控制字符与表达式校验', () => {
  const ok = assertSimulationChecks([{ expression: 'result == 14' }]);
  assert.equal(ok.ok, true);
  assert.equal(ok.value[0].name, 'check_1');
  assert.equal(assertSimulationChecks([{ name: 'bad\nname', expression: 'true' }]).ok, false);
  assert.equal(assertSimulationChecks([{ name: 'x', expression: '' }]).ok, false);
  assert.equal(assertSimulationChecks([{ name: 'x', expression: 'true\0' }]).ok, false);
  assert.equal(assertSimulationChecks([{ name: 'x', expression: 'true\n' }]).ok, false);
});

test('buildSimulationRunner：输出采集、断言与路径转义', () => {
  const code = buildSimulationRunner("C:/tmp/a'b/sim.m", {
    outputs: ['result'],
    checks: [{ name: 'sum_is_14', expression: 'result == 14' }],
  });
  assert.match(code, /^% stepcode-matlab-simulation-runner/);
  assert.match(code, /scpProgramPath = 'C:\/tmp\/a''b\/sim.m';/);
  assert.match(code, /scpOutputNames = \{'result'\};/);
  assert.match(code, /scpCheckExpressions = \{'result == 14'\};/);
  assert.match(code, /evalin\('base', 'whos'\)/);
  assert.match(code, /evalin\('base', scpCheckExpressions\{scpI\}\)/);
  assert.match(code, /scpAllChecksPassed/);
  assert.match(code, /STEPCODE_MATLAB_RESULT/);
  assert.doesNotMatch(code, /exit\(/);
});

test('fake 缝：自主仿真采集输出并通过断言', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mp-sim-fake-'));
  const written = writeProgram(dir, 'fake_sim', 'result = sum((1:3).^2);', { subdir: 'simulations' });
  assert.equal(written.ok, true, written.reason);
  const runner = scriptPathFor(dir, 'simulation-run-fake');
  writeFileSync(runner, buildSimulationRunner(written.file, {
    outputs: ['result'],
    checks: [{ name: 'sum_is_14', expression: 'result == 14' }],
  }), 'utf8');
  const run = await runScript(runner, { timeoutMs: 30000 });
  assert.equal(run.result?.ok, true, JSON.stringify(run));
  assert.equal(run.result?.outputs?.result, 14);
  assert.equal(run.result?.allChecksPassed, true);
  assert.equal(run.result?.checks?.[0]?.passed, true);
});

test('fake 缝：仿真断言失败返回 validation 阶段', async () => {
  process.env.FAKE_MATLAB_CHECK_FAIL = '1';
  try {
    const dir = mkdtempSync(join(tmpdir(), 'mp-sim-fail-'));
    const written = writeProgram(dir, 'fake_sim_fail', 'result = 14;', { subdir: 'simulations' });
    const runner = scriptPathFor(dir, 'simulation-run-fake-fail');
    writeFileSync(runner, buildSimulationRunner(written.file, {
      outputs: ['result'],
      checks: [{ name: 'wrong', expression: 'result == 15' }],
    }), 'utf8');
    const run = await runScript(runner, { timeoutMs: 30000 });
    assert.equal(run.result?.ok, false);
    assert.equal(run.result?.phase, 'validation');
    assert.equal(run.result?.allChecksPassed, false);
  } finally {
    delete process.env.FAKE_MATLAB_CHECK_FAIL;
  }
});

// ---------- 代码生成 ----------
const CASES = [
  ['line', { type: 'line', data: { x: [1, 2, 3], y: [[1, 2, 3], [2, 4, 6]] } }, 'plot(xData, yData)'],
  ['scatter', { type: 'scatter', data: { x: [1, 2, 3], y: [2, 3, 5] } }, 'scatter(xNumeric'],
  ['bar', { type: 'bar', data: { x: ['a', 'b'], y: [3, 5] } }, 'bar(xData, yData)'],
  ['barh', { type: 'barh', data: { y: [3, 5] } }, 'barh(xData, yData)'],
  ['histogram', { type: 'histogram', data: { y: [1, 2, 2, 3], binCount: 4 } }, "histogram(yData, 'NumBins', 4)"],
  ['area', { type: 'area', data: { x: [1, 2], y: [[1, 2]] } }, 'area(xData, yData)'],
  ['pie', { type: 'pie', data: { y: [30, 50, 20], labels: ['a', 'b', 'c'] } }, "pie(yData, {'a', 'b', 'c'})"],
  ['stem', { type: 'stem', data: { x: [1, 2], y: [1, 4] } }, 'stem(xData, yData)'],
  ['stairs', { type: 'stairs', data: { y: [1, 4] } }, 'stairs(xData, yData)'],
  ['errorbar', { type: 'errorbar', data: { x: [1, 2], y: [2, 4], err: [0.5, 0.5] } }, 'errorbar(xNumeric'],
  ['loglog', { type: 'loglog', data: { x: [1, 10], y: [1, 100] } }, 'loglog(xData, yData)'],
  ['semilogx', { type: 'semilogx', data: { x: [1, 10], y: [1, 100] } }, 'semilogx(xData, yData)'],
  ['semilogy', { type: 'semilogy', data: { x: [1, 10], y: [1, 100] } }, 'semilogy(xData, yData)'],
  ['boxplot', { type: 'boxplot', data: { groups: [[1, 2, 3], [4, 5, 6, 7]] } }, 'boxplot(groupData, groupIdx)'],
  ['surf', { type: 'surf', data: { z: [[1, 2], [3, 4]], x: [0, 1], y: [0, 1] } }, 'meshgrid(xData, yNumeric)'],
  ['heatmap', { type: 'heatmap', data: { z: [[1, 2], [3, 4]], x: ['a', 'b'], y: ['c', 'd'] } }, "heatmap({'a', 'b'}, {'c', 'd'}, zData)"],
];

for (const [name, spec, expect] of CASES) {
  test(`代码生成：${name}`, () => {
    const r = buildPlotScript(spec, OUT);
    assert.equal(r.ok, true, r.reason);
    assert.match(r.value.code, new RegExp(expect.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    assert.match(r.value.code, /STEPCODE_MATLAB_RESULT/);
    assert.match(r.value.code, /^% stepcode-matlab-plot/);
    assert.equal(r.value.outFile.endsWith('.png'), true);
  });
}

test('代码生成：所有注册类型都有用例', () => {
  const covered = new Set(CASES.map(([n]) => n));
  for (const t of Object.keys(PLOT_TYPES)) assert.equal(covered.has(t), true, `缺少 ${t} 用例`);
});

test('代码生成：标题/标签单引号转义进 MATLAB 字面量', () => {
  const r = buildPlotScript({ type: 'line', title: "Bob's chart", xlabel: 'x (m)', data: { x: [1], y: [1] } }, OUT);
  assert.equal(r.ok, true, r.reason);
  assert.match(r.value.code, /title\('Bob''s chart'\)/);
  assert.match(r.value.code, /xlabel\('x \(m\)'\)/);
});

test('代码生成：非法规格全部被拒', () => {
  assert.equal(buildPlotScript({ type: 'nope', data: { y: [1] } }, OUT).ok, false);
  assert.equal(buildPlotScript({ type: 'line', data: {} }, OUT).ok, false);           // 缺 y
  assert.equal(buildPlotScript({ type: 'line', format: 'exe', data: { y: [1] } }, OUT).ok, false);
  assert.equal(buildPlotScript({ type: 'pie', data: { y: [[1, 2]] } }, OUT).ok, false); // 嵌套 y
  assert.equal(buildPlotScript({ type: 'line', name: '../x', data: { y: [1] } }, OUT).ok, false);
  assert.equal(buildPlotScript({ type: 'errorbar', data: { x: [1], y: [1] } }, OUT).ok, false); // 缺 err
  assert.equal(buildPlotScript({ type: 'surf', data: { x: [1] } }, OUT).ok, false);   // 缺 z
  assert.equal(buildPlotScript({ type: 'line', style: { lineWidth: 99 }, data: { y: [1] } }, OUT).ok, false);
  assert.equal(buildPlotScript({ type: 'line', legend: 5, data: { y: [1] } }, OUT).ok, false);
});

test('代码生成：csv 数据源透传为 readmatrix', () => {
  const r = buildPlotScript({ type: 'line', data: { csv: 'C:/data/x.csv' } }, OUT);
  // 文件不存在 → 拒绝（resolveDataFile 生效）
  assert.equal(r.ok, false);
});

test('validateSpec 独立可用（dryRun 前置校验）', () => {
  const v = validateSpec({ type: 'bar', data: { y: [1] } });
  assert.equal(v.ok, true);
  assert.equal(v.value.format, 'png');
  assert.equal(v.value.name, 'figure');
});

// ---------- 回归：子代理验证发现的缺陷 ----------
test('回归：颜色字段拒绝注入载荷（引号/分号/system）', () => {
  for (const bad of ["x'); system('calc'); ('", "red'); delete('a'); %", 'a\'b', "red'", '', 'a'.repeat(30)]) {
    const r = buildPlotScript({ type: 'line', style: { color: bad }, data: { y: [1] } }, OUT);
    assert.equal(r.ok, false, `style.color 应被拒绝：${bad}`);
  }
  const r2 = buildPlotScript({ type: 'line', series: [{ color: "x'); system('calc'); ('" }], data: { y: [1] } }, OUT);
  assert.equal(r2.ok, false);
  // 合法颜色名与 RGB 仍被接受
  assert.equal(buildPlotScript({ type: 'line', style: { color: 'red' }, data: { y: [1] } }, OUT).ok, true);
  assert.equal(buildPlotScript({ type: 'line', style: { color: [0.2, 0.4, 0.8] }, data: { y: [1] } }, OUT).ok, true);
  assert.equal(buildPlotScript({ type: 'line', style: { color: [5, -1, 0.5] }, data: { y: [1] } }, OUT).ok, false);
});

test('回归：grid:false 不再吞掉 legend 指令', () => {
  const r = buildPlotScript({ type: 'line', grid: false, legend: 'none', data: { y: [1] } }, OUT);
  assert.equal(r.ok, true, r.reason);
  assert.match(r.value.code, /legend\('off'\);/);
  assert.match(r.value.code, /grid off;/);
  const r2 = buildPlotScript({ type: 'line', grid: false, legend: ['a', 'b'], data: { y: [[1, 2], [3, 4]] } }, OUT);
  assert.match(r2.value.code, /legend\(\{'a', 'b'\}\);/);
});

test('回归：形状交叉校验', () => {
  assert.equal(buildPlotScript({ type: 'line', data: { x: [1, 2, 3, 4], y: [1, 2, 3] } }, OUT).ok, false);
  assert.equal(buildPlotScript({ type: 'errorbar', data: { x: [1, 2], y: [[1, 2]], err: [1, 2, 3] } }, OUT).ok, false);
  assert.equal(buildPlotScript({ type: 'heatmap', data: { z: [[1, 2, 3]], x: ['a', 'b'] } }, OUT).ok, false);
  assert.equal(buildPlotScript({ type: 'surf', data: { z: [[1, 2]], x: [1, 2, 3] } }, OUT).ok, false);
  assert.equal(buildPlotScript({ type: 'loglog', data: { x: ['a', 'b'], y: [1, 2] } }, OUT).ok, false);
  assert.equal(buildPlotScript({ type: 'pie', data: { y: [1, 2, 3], labels: ['a', 'b'] } }, OUT).ok, false);
  assert.equal(buildPlotScript({ type: 'pie', data: { y: [1, -2, 3] } }, OUT).ok, false);
  assert.equal(buildPlotScript({ type: 'boxplot', data: { groups: [[1, 2], [3, 4]], labels: ['only-one'] } }, OUT).ok, false);
  assert.equal(buildPlotScript({ type: 'line', legend: ['a', 'b', 'c'], data: { y: [[1, 2], [3, 4]] } }, OUT).ok, false);
  assert.equal(buildPlotScript({ type: 'histogram', data: { y: [1, 2], binCount: 0 } }, OUT).ok, false);
  assert.equal(buildPlotScript({ type: 'histogram', data: { y: [1, 2], binCount: 2.5 } }, OUT).ok, false);
  assert.equal(buildPlotScript({ type: 'line', data: { csv: 'C:/x.csv', x: [1] } }, OUT).ok, false);
  assert.equal(buildPlotScript({ type: 'line', title: 'a'.repeat(3000), data: { y: [1] } }, OUT).ok, false);
});

test('回归：样式按图形类型分派（scatter→MarkerFaceColor，bar→FaceColor）', () => {
  const sc = buildPlotScript({ type: 'scatter', series: [{ name: 's', color: 'red' }], data: { x: [1, 2], y: [1, 2] } }, OUT);
  assert.equal(sc.ok, true, sc.reason);
  assert.match(sc.value.code, /chartHandles\(1\)\.MarkerFaceColor = 'red';/);
  assert.doesNotMatch(sc.value.code, /chartHandles\(1\)\.Color/);
  const bar = buildPlotScript({ type: 'bar', series: [{ color: 'blue' }], data: { y: [1, 2] } }, OUT);
  assert.match(bar.value.code, /chartHandles\(1\)\.FaceColor = 'blue';/);
  const area = buildPlotScript({ type: 'area', style: { color: 'cyan' }, data: { x: [1, 2], y: [[1, 2]] } }, OUT);
  assert.match(area.value.code, /set\(chartHandles, 'FaceColor', 'cyan'\)/);
  const pie = buildPlotScript({ type: 'pie', style: { color: 'red' }, data: { y: [1, 2] } }, OUT);
  assert.equal(pie.value.warnings.length > 0, true);
  assert.doesNotMatch(pie.value.code, /\.Color = |set\(chartHandles, 'Color'/);
  const hm = buildPlotScript({ type: 'heatmap', zlabel: 'z', data: { z: [[1, 2]] } }, OUT);
  assert.doesNotMatch(hm.value.code, /zlabel/);
  assert.equal(hm.value.warnings.some((w) => w.includes('zlabel')), true);
});

test('回归：boxplot 生成数据+分组向量（cell 首参已被现代 MATLAB 拒绝）', () => {
  const r = buildPlotScript({ type: 'boxplot', name: 'bp', data: { groups: [[1, 2, 3], [4, 5]] } }, OUT);
  assert.equal(r.ok, true, r.reason);
  assert.match(r.value.code, /groupData = \[1, 2, 3, 4, 5\];/);
  assert.match(r.value.code, /groupIdx = \[1, 1, 1, 2, 2\];/);
  assert.match(r.value.code, /boxplot\(groupData, groupIdx\)/);
});

test('回归：会话目标脚本不得含 exit(1)（否则杀死整个 daemon）', () => {
  const r = buildPlotScript({ type: 'line', name: 'no-exit', data: { y: [1] } }, OUT);
  assert.equal(r.ok, true, r.reason);
  assert.doesNotMatch(r.value.code, /exit\(1\)/);
  // 显式 standalone=true 才允许 exit
  const s = buildPlotScript({ type: 'line', name: 'with-exit', data: { y: [1] } }, OUT, { standalone: true });
  assert.match(s.value.code, /exit\(1\);/);
  // 预检行是多行 try/catch，不给 checkcode 留把柄
  assert.match(r.value.code, /analyzerIssueCount = numel\(checkcode\('/);
  assert.doesNotMatch(r.value.code, /try, analyzerIssueCount/);
});

test('回归：控制字符与 series 数量校验', () => {
  assert.equal(buildPlotScript({ type: 'line', title: 'bad\ntitle', data: { y: [1] } }, OUT).ok, false);
  assert.equal(buildPlotScript({ type: 'line', xlabel: 'a\tb', data: { y: [1] } }, OUT).ok, false);
  assert.equal(buildPlotScript({ type: 'line', series: [{ name: 'a' }, { name: 'b' }], data: { y: [[1, 2]] } }, OUT).ok, false);
  assert.equal(buildPlotScript({ type: 'line', series: [{ name: 'a' }], data: { y: [[1, 2]] } }, OUT).ok, true);
});

test('回归：并发冷启动单飞（延迟首心跳下不起多个 daemon、不互杀）', async () => {
  process.env.FAKE_MATLAB_IDLE_MS = '120000';
  process.env.FAKE_MATLAB_SLEEP_MS = '2500'; // 模拟冷启动延迟：放大竞态窗口
  await stopSession(OUT);
  const writeOne = (name) => {
    const built = buildPlotScript({ type: 'line', name, data: { y: [1, 2] } }, OUT);
    const p = scriptPathFor(OUT, name);
    writeFileSync(p, built.value.code.replace(/%SELF_PATH%/g, p.replace(/\\/g, '/')), 'utf8');
    return p;
  };
  const paths = ['cc-a', 'cc-b', 'cc-c', 'cc-d'].map(writeOne);
  const rs = await Promise.all(paths.map((p) => execScript(p, { outDir: OUT, timeoutMs: 60000 })));
  assert.deepEqual(rs.map((r) => r.mode), ['session', 'session', 'session', 'session'], JSON.stringify(rs.map((r) => r.mode)));
  assert.deepEqual(rs.map((r) => r.result?.ok === true), [true, true, true, true]);
  await stopSession(OUT);
  delete process.env.FAKE_MATLAB_SLEEP_MS;
  delete process.env.FAKE_MATLAB_IDLE_MS;
});

test('回归：OUTDIR 注入被转义（%SELF_PATH% 不做裸拼接）', () => {
  const evilOut = `${OUT}'); system('calc`;
  const built = buildPlotScript({ type: 'line', name: 'inj-out', data: { y: [1] } }, evilOut);
  const p = scriptPathFor(evilOut, 'inj-out');
  const selfPath = p.replace(/\\/g, '/').replace(/'/g, "''");
  const code = built.value.code.replace(/%SELF_PATH%/g, selfPath);
  assert.doesNotMatch(code, /fopen\('[^']*\); system/);
  assert.match(code, /system\(''calc/);
});

test('回归：colormap 白名单 / catch 带 name / print 精确导出 / 句柄预分配', () => {
  const ok = buildPlotScript({ type: 'surf', colormap: 'parula', data: { z: [[1, 2]] } }, OUT);
  assert.equal(ok.ok, true);
  assert.match(ok.value.code, /colormap\('parula'\);/);
  assert.equal(buildPlotScript({ type: 'surf', colormap: 'nosuchmap', data: { z: [[1, 2]] } }, OUT).ok, false);
  assert.match(ok.value.code, /struct\('ok', false, 'type', 'surf', 'name', 'figure'/);
  assert.match(ok.value.code, /-dpng', '-r96'/);
  const sc = buildPlotScript({ type: 'scatter', data: { x: [1, 2], y: [[1, 2]] } }, OUT);
  assert.match(sc.value.code, /chartHandles = gobjects\(1, size\(yData, 2\)\);/);
  const st = buildPlotScript({ type: 'stem', name: 'stem-ok', data: { x: [1, 2], y: [1, 4] } }, OUT);
  assert.match(st.value.code, /chartHandles = stem\(xData, yData\);/);
});

test('回归：陈旧 sidecar 在投递前被清理（不再冒领）', async () => {
  const built = buildPlotScript({ type: 'line', name: 'stale-sidecar', data: { y: [1, 2] } }, OUT);
  const p = scriptPathFor(OUT, 'stale-sidecar');
  writeFileSync(p, built.value.code.replace(/%SELF_PATH%/g, p.replace(/\\/g, '/')), 'utf8');
  // 预置一个 name 错误的陈旧 sidecar
  writeFileSync(`${p}.result.json`, JSON.stringify({ ok: true, name: 'WRONG-NAME' }), 'utf8');
  const r = await execScript(p, { outDir: OUT, timeoutMs: 30000 });
  // 结果必须来自本次执行（name 正确），且 sidecar 已被读取清理
  assert.equal(r.result?.name, 'stale-sidecar', JSON.stringify(r.result)?.slice(0, 200));
  assert.equal(existsSync(`${p}.result.json`), false, 'sidecar 应被读取后清理');
});

test('回归：dryRun 截断字段与保留名多段检查', () => {
  const big = buildPlotScript({ type: 'line', name: 'trunc', data: { y: new Array(200000).fill(1) } }, OUT);
  assert.equal(big.ok, true);
  assert.equal(big.value.code.length > 50000, true);
  // handlePlot 的 dryRun 走 truncateCode：直接验证函数行为（经 index 导出不可达，复刻判定）
  const truncate = (code) => (code.length <= 50000 ? code : `${code.slice(0, 50000)}\n...[代码过长已截断，共 ${code.length} 字符；正式调用将完整执行]`);
  const t = truncate(big.value.code);
  assert.equal(t.length < big.value.code.length, true);
  assert.match(t, /代码过长已截断，共 \d+ 字符/);
  // 多段保留名
  assert.equal(buildPlotScript({ type: 'line', name: 'nul.a.b', data: { y: [1] } }, OUT).ok, false);
  assert.equal(buildPlotScript({ type: 'line', name: 'aux.foo.bar', data: { y: [1] } }, OUT).ok, false);
  assert.equal(buildPlotScript({ type: 'line', name: 'data.nul', data: { y: [1] } }, OUT).ok, true);
});

test('回归：fake 缝坏 job 快速失败（id 回填）', async () => {
  process.env.FAKE_MATLAB_IDLE_MS = '60000';
  const { writeFileSync: w, mkdirSync: mk, readFileSync: rf, existsSync: ex } = await import('node:fs');
  const queueDir = join(OUT, '.session', 'queue');
  const resultsDir = join(OUT, '.session', 'results');
  mk(queueDir, { recursive: true });
  mk(resultsDir, { recursive: true });
  // 先起一个 fake daemon 会话
  const built = buildPlotScript({ type: 'line', name: 'fake-bad-warm', data: { y: [1] } }, OUT);
  const p = scriptPathFor(OUT, 'fake-bad-warm');
  w(p, built.value.code.replace(/%SELF_PATH%/g, p.replace(/\\/g, '/')), 'utf8');
  await execScript(p, { outDir: OUT, timeoutMs: 30000 });
  // 投放坏 job
  const badId = `j${process.pid}_badjob_1`;
  w(join(queueDir, `${badId}.job`), '{ not valid json !!!', 'utf8');
  // 等 daemon 处理
  const deadline = Date.now() + 15000;
  let parsed = null;
  while (Date.now() < deadline) {
    const resFile = join(resultsDir, `${badId}.res`);
    if (ex(resFile)) {
      try { parsed = JSON.parse(rf(resFile, 'utf8')); break; } catch { /* 继续等 */ }
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.ok(parsed, '坏 job 应在 15s 内产生结果');
  assert.equal(parsed.id, badId, `id 应回填为 ${badId}，实际 ${parsed.id}`);
  assert.equal(parsed.ok, false);
  await stopSession(OUT);
  delete process.env.FAKE_MATLAB_IDLE_MS;
});

test('回归：会话投递后死亡时重建重试一次（垂死窗口）', async () => {
  process.env.FAKE_MATLAB_IDLE_MS = '120000';
  // 先建会话
  const warm = buildPlotScript({ type: 'line', name: 'retry-warm', data: { y: [1] } }, OUT);
  const pw = scriptPathFor(OUT, 'retry-warm');
  writeFileSync(pw, warm.value.code.replace(/%SELF_PATH%/g, pw.replace(/\\/g, '/')), 'utf8');
  const rWarm = await execScript(pw, { outDir: OUT, timeoutMs: 30000 });
  assert.equal(rWarm.mode, 'session');
  // 杀掉 fake daemon：制造「投递后死亡」场景
  const st = sessionStatus(OUT);
  assert.equal(st.mode, 'session');
  try { process.kill(st.pid, 'SIGKILL'); } catch { /* 已退出则忽略 */ }
  // execScript 应重建会话并成功（而非直接回落一次性）
  const built = buildPlotScript({ type: 'line', name: 'retry-after-death', data: { y: [1, 2] } }, OUT);
  const p = scriptPathFor(OUT, 'retry-after-death');
  writeFileSync(p, built.value.code.replace(/%SELF_PATH%/g, p.replace(/\\/g, '/')), 'utf8');
  const r = await execScript(p, { outDir: OUT, timeoutMs: 30000 });
  assert.equal(r.mode, 'session', JSON.stringify(r).slice(0, 200));
  assert.equal(r.result?.ok, true);
  await stopSession(OUT);
  delete process.env.FAKE_MATLAB_IDLE_MS;
});

// ---------- V1.0.3 修复回归 ----------
test('V1.0.3：JSON 数据通道方向与上限', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mp-json-'));
  writeFileSync(join(dir, 'flat.json'), '{"y":[1,2,3]}', 'utf8');
  writeFileSync(join(dir, 'nested.json'), '{"y":[[1,2,3],[4,5,6]]}', 'utf8');
  for (const f of ['flat.json', 'nested.json']) {
    const r = buildPlotScript({ type: 'line', name: 'j', data: { json: join(dir, f) } }, dir);
    assert.equal(r.ok, true, r.reason);
    assert.match(r.value.code, /iscell\(jsonPayload\.y\)/);
    assert.match(r.value.code, /cell2mat\(cellfun/);
    assert.match(r.value.code, /tooManyPoints/);
    assert.doesNotMatch(r.value.code, /v\(:\)\.'/);
  }
});

test('V1.0.3：单点 marker 覆盖多系列', () => {
  const single = buildPlotScript({ type: 'line', name: 'm1', data: { y: [5] } }, OUT);
  assert.match(single.value.code, /plot\(xData, yData, 'Marker', 'o'\)/);
  const multi = buildPlotScript({ type: 'line', name: 'm2', data: { y: [[5], [3]] } }, OUT);
  assert.match(multi.value.code, /plot\(xData, yData, 'Marker', 'o'\)/, '多系列各 1 点也应补 marker');
  const two = buildPlotScript({ type: 'line', name: 'm3', data: { y: [1, 2] } }, OUT);
  assert.doesNotMatch(two.value.code, /Marker/);
});

test('V1.0.3：分类标签空串/重复生成期拒绝', () => {
  assert.equal(buildPlotScript({ type: 'bar', data: { x: ['', 'b'], y: [1, 2] } }, OUT).ok, false);
  assert.equal(buildPlotScript({ type: 'bar', data: { x: ['a', 'a', 'b'], y: [1, 2, 3] } }, OUT).ok, false);
  assert.equal(buildPlotScript({ type: 'bar', data: { x: ['a', 'b'], y: [1, 2] } }, OUT).ok, true);
});

test('V1.0.3：groot 白底默认值', () => {
  const r = buildPlotScript({ type: 'line', name: 'g', data: { y: [1] } }, OUT);
  assert.match(r.value.code, /set\(groot, 'DefaultAxesColor', 'w'/);
});

test('V1.0.3：exec 不再对 mayHaveExecuted 静默重跑', () => {
  const src = readFileSync(join(TEST_DIR, 'exec.mjs'), 'utf8');
  assert.match(src, /matlab-session-died-after-claim/);
  assert.match(src, /可能已执行；按配置不重试不回退/);
});
test('回归：控制字符标准对齐（toStrVector 与 validateText 一致）', () => {
  assert.equal(buildPlotScript({ type: 'pie', data: { y: [1, 2], labels: ['a\nb'] } }, OUT).ok, false);
  assert.equal(buildPlotScript({ type: 'line', legend: ['a\rb'], data: { y: [1] } }, OUT).ok, false);
  assert.equal(buildPlotScript({ type: 'line', data: { x: ['a\tb', 'c'], y: [1, 2] } }, OUT).ok, false);
  assert.equal(buildPlotScript({ type: 'heatmap', data: { z: [[1]], x: ['a b'] } }, OUT).ok, false);
  // 合法标签不受影响
  assert.equal(buildPlotScript({ type: 'pie', data: { y: [1, 2], labels: ['甲', '乙'] } }, OUT).ok, true);
});

test('回归：Windows 保留设备名与 OUTDIR 校验', () => {
  for (const bad of ['CON', 'con.png', 'NUL', 'aux.svg', 'COM1', 'lpt3.pdf']) {
    assert.equal(buildPlotScript({ type: 'line', name: bad, data: { y: [1] } }, OUT).ok, false, `name=${bad} 应被拒`);
  }
  assert.equal(buildPlotScript({ type: 'line', name: 'console', data: { y: [1] } }, OUT).ok, true);
  assert.equal(resolveOutDir({ MATLAB_MATE_OUTDIR: 'C:/a\nb' }, '/fb').ok, false);
  assert.equal(resolveOutDir({ MATLAB_MATE_OUTDIR: 42 }, '/fb').value, '/fb'); // 非字符串回落
  const absolute = process.platform === 'win32' ? 'D:/ok' : '/tmp/ok';
  assert.equal(resolveOutDir({ MATLAB_MATE_OUTDIR: absolute }, '/fb').value, absolute);
});

test('回归：writeScript 的替换串语义（$& 不被吞）', () => {
  const evilOut = `${OUT}$&`;
  const built = buildPlotScript({ type: 'line', name: 'dollar', data: { y: [1] } }, evilOut);
  const p = scriptPathFor(evilOut, 'dollar');
  const selfPath = p.replace(/\\/g, '/').replace(/'/g, "''");
  const code = built.value.code.replace(/%SELF_PATH%/g, () => selfPath);
  assert.match(code, new RegExp(`checkcode\\('${selfPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}'\\)`));
});

test('回归：会话超时不杀会话（放弃本作业，后续调用仍走会话）', async () => {
  process.env.FAKE_MATLAB_IDLE_MS = '120000';
  process.env.FAKE_MATLAB_SLEEP_MS = '2500';
  const first = await execInSession(OUT, "disp('slow');", { timeoutMs: 400 });
  assert.equal(first?.timeout, true, JSON.stringify(first));
  delete process.env.FAKE_MATLAB_SLEEP_MS;
  // 会话应仍存活：下一个作业正常完成且仍是 session 模式
  const built = buildPlotScript({ type: 'line', name: 'after-timeout', data: { y: [1, 2] } }, OUT);
  const p = scriptPathFor(OUT, 'after-timeout');
  writeFileSync(p, built.value.code.replace(/%SELF_PATH%/g, p.replace(/\\/g, '/')), 'utf8');
  const r = await execScript(p, { outDir: OUT, timeoutMs: 30000 });
  assert.equal(r.mode, 'session', JSON.stringify(r).slice(0, 300));
  assert.equal(r.result?.ok, true);
  await stopSession(OUT);
  delete process.env.FAKE_MATLAB_IDLE_MS;
});

test('回归：结果 id 不匹配时不被冒领（防伪造/串话）', async () => {
  process.env.FAKE_MATLAB_IDLE_MS = '120000';
  const built = buildPlotScript({ type: 'line', name: 'idcheck', data: { y: [1, 2] } }, OUT);
  const p = scriptPathFor(OUT, 'idcheck');
  writeFileSync(p, built.value.code.replace(/%SELF_PATH%/g, p.replace(/\\/g, '/')), 'utf8');
  // 预投一个伪造结果（id 与 server 将生成的完全不同）
  const resultsDir = join(OUT, '.session', 'results');
  mkdirSync(resultsDir, { recursive: true });
  const forged = join(resultsDir, `j${process.pid}_forged_0.res`);
  writeFileSync(forged, JSON.stringify({ id: 'SPOOFED-ID', ok: true, output: '', exitCode: 0, error: '' }), 'utf8');
  const r = await execScript(p, { outDir: OUT, timeoutMs: 30000 });
  assert.equal(r.result?.name, 'idcheck', JSON.stringify(r.result));
  // 伪造文件应原样保留（未被消费）
  assert.equal(existsSync(forged), true);
  await stopSession(OUT);
});

test('回归：原型链属性名不能冒充图形类型', () => {
  for (const bad of ['constructor', 'toString', 'valueOf', 'hasOwnProperty', '__proto__', 'isPrototypeOf']) {
    const r = buildPlotScript({ type: bad, data: { y: [1] } }, OUT);
    assert.equal(r.ok, false, `type=${bad} 应被拒`);
    assert.match(r.reason, /不支持的图形类型/);
  }
});

test('回归：数值字段拒绝可强转的非数字', () => {
  assert.equal(buildPlotScript({ type: 'line', style: { lineWidth: '5' }, data: { y: [1] } }, OUT).ok, false);
  assert.equal(buildPlotScript({ type: 'line', style: { lineWidth: [5] }, data: { y: [1] } }, OUT).ok, false);
  assert.equal(buildPlotScript({ type: 'scatter', style: { markerSize: '36' }, data: { y: [1] } }, OUT).ok, false);
  assert.equal(buildPlotScript({ type: 'line', size: { width: '960' }, data: { y: [1] } }, OUT).ok, false);
  assert.equal(buildPlotScript({ type: 'line', series: [{ lineWidth: true }], data: { y: [1] } }, OUT).ok, false);
});

test('回归：内联数字总量与字符串单项上限', () => {
  assert.equal(buildPlotScript({ type: 'line', data: { y: [new Array(200001).fill(1), new Array(200001).fill(2), new Array(100001).fill(3)] } }, OUT).ok, false);
  assert.equal(buildPlotScript({ type: 'pie', data: { y: [1, 2], labels: ['a'.repeat(501)] } }, OUT).ok, false);
  assert.equal(buildPlotScript({ type: 'line', legend: ['a'.repeat(501)], data: { y: [1] } }, OUT).ok, false);
});

test('回归：csv 数据入口端到端（真实临时文件）', async () => {
  const csvPath = join(mkdtempSync(join(tmpdir(), 'mp-csv-')), 'data.csv');
  writeFileSync(csvPath, '1,2\n2,4\n3,9\n');
  const built = buildPlotScript({ type: 'line', name: 'csv-line', data: { csv: csvPath } }, OUT);
  assert.equal(built.ok, true, built.reason);
  assert.match(built.value.code, /readmatrix\(/);
  const scriptPath = scriptPathFor(OUT, 'csv-line');
  writeFileSync(scriptPath, built.value.code, 'utf8');
  const run = await runScript(scriptPath, {});
  assert.equal(run.result?.ok, true, JSON.stringify(run));
  assert.equal(existsSync(built.value.outFile), true);
  const fig = readFigure(OUT, 'csv-line.png');
  assert.equal(fig.mimeType, 'image/png');
});

// ---------- exec 纯函数 ----------
test('parseResultLine 提取末行 JSON', () => {
  assert.deepEqual(parseResultLine('noise\nSTEPCODE_MATLAB_RESULT:{"ok":true}'), { ok: true });
  assert.equal(parseResultLine('nothing'), null);
  assert.equal(parseResultLine('STEPCODE_MATLAB_RESULT:{bad json'), null);
});

test('classifyMatlabError 覆盖六大类', () => {
  assert.equal(classifyMatlabError('License checkout failed').id, 'license');
  assert.equal(classifyMatlabError('Undefined function foo').id, 'toolbox-missing');
  assert.equal(classifyMatlabError("函数或变量 'z' 无法识别").id, 'toolbox-missing');
  assert.equal(classifyMatlabError('Dimensions of matrices being concatenated').id, 'invalid-input');
  assert.equal(classifyMatlabError('输入参数的数目不足').id, 'invalid-input');
  assert.equal(classifyMatlabError('Out of memory').id, 'out-of-memory');
  assert.equal(classifyMatlabError('unrecognized option -batch').id, 'cli-unsupported');
  assert.equal(classifyMatlabError('Unable to open file').id, 'file-io');
  assert.equal(classifyMatlabError('boom').id, 'matlab-error');
});

// ---------- fake 缝端到端 ----------
test('fake 缝：line 图生成→落盘→读回', async () => {
  const built = buildPlotScript({ type: 'line', name: 'unit-line', data: { x: [1, 2, 3], y: [[1, 2, 3]] } }, OUT);
  assert.equal(built.ok, true, built.reason);
  const scriptPath = scriptPathFor(OUT, 'unit-line');
  writeFileSync(scriptPath, built.value.code, 'utf8');
  const run = await runScript(scriptPath, {});
  assert.equal(run.result?.ok, true, JSON.stringify(run));
  assert.equal(existsSync(built.value.outFile), true);
  const fig = readFigure(OUT, 'unit-line.png');
  assert.equal(fig.error, undefined);
  assert.equal(fig.mimeType, 'image/png');
  assert.ok(fig.data.length > 100);
});

test('fake 缝：surf svg 导出', async () => {
  const built = buildPlotScript({ type: 'surf', name: 'unit-surf', format: 'svg', data: { z: [[1, 2], [3, 4]] } }, OUT);
  assert.equal(built.ok, true, built.reason);
  const scriptPath = scriptPathFor(OUT, 'unit-surf');
  writeFileSync(scriptPath, built.value.code, 'utf8');
  await runScript(scriptPath, {});
  assert.equal(existsSync(built.value.outFile), true);
  const fig = readFigure(OUT, 'unit-surf.svg');
  assert.equal(fig.mimeType, 'image/svg+xml');
});

test('fake 缝：FAKE_MATLAB_FAIL 时返回结构化错误', async () => {
  process.env.FAKE_MATLAB_FAIL = '1';
  const built = buildPlotScript({ type: 'line', name: 'unit-fail', data: { y: [1] } }, OUT);
  const scriptPath = scriptPathFor(OUT, 'unit-fail');
  writeFileSync(scriptPath, built.value.code, 'utf8');
  const run = await runScript(scriptPath, {});
  delete process.env.FAKE_MATLAB_FAIL;
  assert.equal(run.exitCode, 1);
  assert.equal(run.result?.ok, false);
});

test('fake 缝：超时被捕获', async () => {
  process.env.FAKE_MATLAB_SLEEP_MS = '3000';
  const built = buildPlotScript({ type: 'line', name: 'unit-slow', data: { y: [1] } }, OUT);
  const scriptPath = scriptPathFor(OUT, 'unit-slow');
  writeFileSync(scriptPath, built.value.code, 'utf8');
  const run = await runScript(scriptPath, { timeoutMs: 500 });
  delete process.env.FAKE_MATLAB_SLEEP_MS;
  assert.equal(run.timedOut, true);
  assert.equal(run.error, 'timeout');
});

test('figures：列清单 + 非法名拒绝', () => {
  const ls = listFigures(OUT);
  assert.ok(ls.figures.some((f) => f.name === 'unit-line.png'));
  assert.equal(readFigure(OUT, '../secret.png').error, 'invalid-identifier');
  assert.equal(readFigure(OUT, 'missing.png').error, 'not-found');
  assert.equal(readFigure(OUT, 'unit-line.exe').error, 'unsupported-format');
});

test('fake 缝：matlab_env 探测', async () => {
  const { matlabEnv } = await import('./lib.mjs');
  const env = await matlabEnv({ timeoutMs: 10000 });
  assert.equal(env.available, true);
  assert.equal(env.release, 'R2023b');
  assert.ok(env.toolboxes.includes('MATLAB'));
});

// ---------- 持久化会话 ----------
test('会话：execScript 走会话模式、跨调用复用、sidecar 清理', async () => {
  process.env.FAKE_MATLAB_IDLE_MS = '120000';
  const writeOne = (spec, name) => {
    const built = buildPlotScript(spec, OUT);
    assert.equal(built.ok, true, built.reason);
    const p = scriptPathFor(OUT, name);
    writeFileSync(p, built.value.code.replace(/%SELF_PATH%/g, p.replace(/\\/g, '/')), 'utf8');
    return { p, outFile: built.value.outFile };
  };
  const a = writeOne({ type: 'line', name: 'sess-line', data: { x: [1, 2, 3], y: [[1, 2, 3]] } }, 'sess-line');
  const r1 = await execScript(a.p, { outDir: OUT, timeoutMs: 30000 });
  assert.equal(r1.mode, 'session', JSON.stringify(r1).slice(0, 300));
  assert.equal(r1.result?.ok, true, JSON.stringify(r1).slice(0, 300));
  assert.equal(existsSync(a.outFile), true);

  const b = writeOne({ type: 'bar', name: 'sess-bar', data: { y: [1, 2, 3] } }, 'sess-bar');
  const r2 = await execScript(b.p, { outDir: OUT, timeoutMs: 30000 });
  assert.equal(r2.mode, 'session');
  assert.equal(r2.result?.ok, true);
  assert.equal(existsSync(b.outFile), true);

  const st = sessionStatus(OUT);
  assert.equal(st.mode, 'session');
  assert.equal(existsSync(`${a.p}.result.json`), false, 'sidecar 应被读取后清理');
  await stopSession(OUT);
  assert.equal(sessionStatus(OUT).mode, 'none');
  delete process.env.FAKE_MATLAB_IDLE_MS;
});

test('会话：MATLAB_MATE_SESSION=never 时走一次性模式', async () => {
  const prev = process.env.MATLAB_MATE_SESSION;
  process.env.MATLAB_MATE_SESSION = 'never';
  const built = buildPlotScript({ type: 'line', name: 'oneshot-line', data: { y: [1, 2] } }, OUT);
  const p = scriptPathFor(OUT, 'oneshot-line');
  writeFileSync(p, built.value.code.replace(/%SELF_PATH%/g, p.replace(/\\/g, '/')), 'utf8');
  const r = await execScript(p, { outDir: OUT, timeoutMs: 30000 });
  assert.equal(r.mode, 'oneshot', JSON.stringify(r).slice(0, 300));
  assert.equal(r.result?.ok, true);
  process.env.MATLAB_MATE_SESSION = prev;
});

test('会话：批量合并执行返回逐图结果', async () => {
  process.env.FAKE_MATLAB_IDLE_MS = '120000';
  const writeOne = (spec, name) => {
    const built = buildPlotScript(spec, OUT);
    const p = scriptPathFor(OUT, name);
    writeFileSync(p, built.value.code.replace(/%SELF_PATH%/g, p.replace(/\\/g, '/')), 'utf8');
    return { p, outFile: built.value.outFile, name };
  };
  const a = writeOne({ type: 'line', name: 'batch-a', data: { y: [1, 2] } }, 'batch-a');
  const b = writeOne({ type: 'pie', name: 'batch-b', data: { y: [1, 2, 3] } }, 'batch-b');
  const combinedPath = scriptPathFor(OUT, `batch-test-${Date.now().toString(36)}`);
  writeFileSync(combinedPath, [a.p, b.p].map((p) => `run('${p.replace(/\\/g, '/')}');`).join('\n'), 'utf8');
  const r = await execScript(combinedPath, { outDir: OUT, timeoutMs: 30000 });
  assert.equal(r.mode, 'session');
  const names = (r.results ?? []).map((x) => x?.name).sort();
  assert.deepEqual(names, ['batch-a', 'batch-b']);
  assert.equal(existsSync(a.outFile), true);
  assert.equal(existsSync(b.outFile), true);
  await stopSession(OUT);
  delete process.env.FAKE_MATLAB_IDLE_MS;
});

// ---------- V1.0.7 优化回归 ----------
function startMcp(outDir, extraEnv = {}) {
  const child = spawn(process.execPath, [join(TEST_DIR, 'index.mjs')], {
    env: {
      ...process.env,
      MATLAB_MATE_FAKE: join(TEST_DIR, 'fake-matlab.mjs'),
      MATLAB_MATE_SESSION: 'never',
      MATLAB_MATE_OUTDIR: outDir,
      ...extraEnv,
    },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  const messages = [];
  const waiters = [];
  let buffer = '';
  child.stdout.on('data', (chunk) => {
    buffer += chunk.toString('utf8');
    let idx;
    while ((idx = buffer.indexOf('\n')) !== -1) {
      const line = buffer.slice(0, idx).trim();
      buffer = buffer.slice(idx + 1);
      if (!line) continue;
      let msg;
      try { msg = JSON.parse(line); } catch { continue; }
      messages.push(msg);
      for (let i = waiters.length - 1; i >= 0; i--) {
        if (waiters[i].pred(msg)) { waiters.splice(i, 1)[0].resolve(msg); }
      }
    }
  });
  let nextId = 1;
  const rpc = (method, params) => new Promise((resolveP, reject) => {
    const id = nextId++;
    const timer = setTimeout(() => reject(new Error(`RPC timeout: ${method}`)), 15000);
    const pred = (msg) => msg.id === id;
    const waiter = { pred, resolve: (msg) => { clearTimeout(timer); resolveP(msg); } };
    waiters.push(waiter);
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
  });
  const waitFor = (pred, timeoutMs = 5000) => new Promise((resolveP, reject) => {
    const found = messages.find(pred);
    if (found) { resolveP(found); return; }
    const timer = setTimeout(() => reject(new Error('waitFor timeout')), timeoutMs);
    waiters.push({ pred, resolve: (msg) => { clearTimeout(timer); resolveP(msg); } });
  });
  const waitForNew = async (pred, timeoutMs = 5000) => {
    const start = messages.length;
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
      const found = messages.slice(start).find(pred);
      if (found) return found;
      await new Promise((r) => setTimeout(r, 10));
    }
    throw new Error('waitForNew timeout');
  };
  const close = async () => {
    child.stdin.end();
    await Promise.race([new Promise((r) => child.on('exit', r)), new Promise((r) => setTimeout(r, 5000))]);
    if (child.exitCode === null) child.kill();
  };
  return { child, rpc, waitFor, waitForNew, close, messages };
}

test('回归：CSV vector 归一化为列向量并限制系列数', () => {
  mkdirSync(OUT, { recursive: true });
  const csv = join(OUT, 'vector-100.csv');
  writeFileSync(csv, Array.from({ length: 100 }, (_, i) => `${i + 1},${(i + 1) * 2}`).join('\n'), 'utf8');
  const r = buildPlotScript({ type: 'line', data: { csv } }, OUT);
  assert.equal(r.ok, true, r.reason);
  assert.match(r.value.code, /yData = fileData\(:\);/);
  assert.match(r.value.code, /size\(yData, 2\) > 64/);
});

test('回归：heatmap/surf 矩阵行数与系列数解耦', () => {
  const z = Array.from({ length: 100 }, (_, r) => Array.from({ length: 100 }, (_, c) => r + c));
  assert.equal(buildPlotScript({ type: 'heatmap', data: { z } }, OUT).ok, true);
  assert.equal(buildPlotScript({ type: 'surf', data: { z } }, OUT).ok, true);
});

test('回归：深层内联数字迭代计数不溢出', () => {
  let deep = 1;
  for (let i = 0; i < 10000; i++) deep = [deep];
  assert.equal(countInlineNumbers(deep), 1);
});

test('回归：一次性输出有界并标记截断', async () => {
  process.env.FAKE_MATLAB_OUTPUT_BYTES = String(MAX_CAPTURE_BYTES + 1024);
  const p = join(OUT, 'bounded-output.m');
  writeFileSync(p, "disp('ok');\n", 'utf8');
  const r = await runScript(p, { timeoutMs: 30000 });
  delete process.env.FAKE_MATLAB_OUTPUT_BYTES;
  assert.equal(r.stdoutTruncated, true);
  assert.ok(r.stdout.length <= MAX_CAPTURE_BYTES + 1024);
});

test('回归：JSON-RPC envelope 严格校验且 notification 不回复', async () => {
  const out = mkdtempSync(join(tmpdir(), 'mp-protocol-'));
  const m = startMcp(out);
  await m.rpc('initialize', {});
  const invalid = [
    'null',
    JSON.stringify({ jsonrpc: '2.0', id: 'bad-method', method: 7, params: {} }),
    JSON.stringify({ id: 'missing-version', method: 'ping', params: {} }),
    JSON.stringify({ jsonrpc: '1.0', id: 'old-version', method: 'ping', params: {} }),
    JSON.stringify({ jsonrpc: '2.0', id: { bad: true }, method: 'ping', params: {} }),
    JSON.stringify({ jsonrpc: '2.0', id: 'bad-params', method: 'ping', params: 7 }),
    JSON.stringify({ method: 'ping', params: {} }),
    JSON.stringify({ jsonrpc: '1.0', method: 'ping', params: {} }),
    JSON.stringify({ jsonrpc: '2.0', method: 7, params: {} }),
    JSON.stringify({ jsonrpc: '2.0', method: 'ping', params: 7 }),
  ];
  try {
    for (const raw of invalid) {
      m.child.stdin.write(raw + '\n');
      await m.waitForNew((msg) => msg.error?.code === -32600);
    }
    const before = m.messages.length;
    m.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'ping', params: {} })}\n`);
    m.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/unknown', params: {} })}\n`);
    await new Promise((r) => setTimeout(r, 100));
    assert.equal(m.messages.length, before, 'notification 不应产生响应');
    const ping = await m.rpc('ping', {});
    assert.ok(ping.result);
  } finally {
    await m.close();
  }
  assert.equal(m.child.exitCode, 0);
});

test('回归：单图与批量均拒绝陈旧产物', async () => {
  const out = mkdtempSync(join(tmpdir(), 'mp-stale-'));
  const file = join(out, 'stale.png');
  writeFileSync(file, Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'));
  const old = Date.now() - 3600000;
  utimesSync(file, old / 1000, old / 1000);
  const m = startMcp(out, { FAKE_MATLAB_STALE: '1' });
  await m.rpc('initialize', {});
  const spec = { type: 'line', name: 'stale', overwrite: true, data: { y: [1, 2] } };
  const one = await m.rpc('tools/call', { name: 'matlab_plot', arguments: { spec } });
  const oneJson = one.result.structuredContent;
  assert.equal(oneJson.error, 'stale-output');
  const many = await m.rpc('tools/call', { name: 'matlab_plot_many', arguments: { specs: [spec] } });
  const manyJson = many.result.structuredContent;
  assert.equal(manyJson.figures[0].error, 'stale-output');
  const recent = join(out, 'recent.png');
  writeFileSync(recent, Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'));
  const recentTime = Date.now() - 500;
  utimesSync(recent, recentTime / 1000, recentTime / 1000);
  const recentSpec = { type: 'line', name: 'recent', overwrite: true, data: { y: [1, 2] } };
  const recentOne = await m.rpc('tools/call', { name: 'matlab_plot', arguments: { spec: recentSpec } });
  assert.equal(recentOne.result.structuredContent.error, 'stale-output');
  const recentMany = await m.rpc('tools/call', { name: 'matlab_plot_many', arguments: { specs: [recentSpec] } });
  assert.equal(recentMany.result.structuredContent.figures[0].error, 'stale-output');
  await m.close();
});

test('回归：会话启动清理 OUT/.scripts 过期脚本', async () => {
  const out = mkdtempSync(join(tmpdir(), 'mp-ttl-'));
  mkdirSync(join(out, '.scripts'), { recursive: true });
  const oldScript = join(out, '.scripts', 'old.m');
  writeFileSync(oldScript, '% old\n', 'utf8');
  const old = Date.now() - 2 * 3600000;
  utimesSync(oldScript, old / 1000, old / 1000);
  const built = buildPlotScript({ type: 'line', name: 'ttl-new', data: { y: [1, 2] } }, out);
  const p = scriptPathFor(out, 'ttl-new');
  writeFileSync(p, built.value.code.replace(/%SELF_PATH%/g, p.replace(/\\/g, '/')), 'utf8');
  const r = await execScript(p, { outDir: out, timeoutMs: 30000 });
  assert.equal(r.result?.ok, true);
  assert.equal(existsSync(oldScript), false);
  await stopSession(out);
});

test('回归：fake daemon 支持 cancel 与 .run 认领标记', async () => {
  const out = mkdtempSync(join(tmpdir(), 'mp-fake-claim-'));
  const prevSession = process.env.MATLAB_MATE_SESSION;
  delete process.env.MATLAB_MATE_SESSION;
  process.env.FAKE_MATLAB_JOB_SLEEP_MS = '1500';
  process.env.FAKE_MATLAB_IDLE_MS = '120000';
  const long = execInSession(out, "disp('long');", { timeoutMs: 10000 });
  await new Promise((r) => setTimeout(r, 250));
  const queue = join(out, '.session', 'queue');
  assert.ok(readdirSync(queue).some((f) => f.endsWith('.run')));
  const queued = await execInSession(out, "disp('queued');", { timeoutMs: 100 });
  assert.equal(queued.timeout, true);
  await long;
  await new Promise((r) => setTimeout(r, 400));
  const left = readdirSync(queue);
  assert.equal(left.some((f) => /\.(job|run|cancel)$/.test(f)), false, JSON.stringify(left));
  await stopSession(out);
  delete process.env.FAKE_MATLAB_JOB_SLEEP_MS;
  delete process.env.FAKE_MATLAB_IDLE_MS;
  if (prevSession !== undefined) process.env.MATLAB_MATE_SESSION = prevSession;
});

test('回归：异步图片读回支持并发', async () => {
  const built = buildPlotScript({ type: 'line', name: 'async-read', data: { y: [1, 2, 3] } }, OUT);
  const p = scriptPathFor(OUT, 'async-read');
  writeFileSync(p, built.value.code.replace(/%SELF_PATH%/g, p.replace(/\\/g, '/')), 'utf8');
  await runScript(p, {});
  const figs = await Promise.all(Array.from({ length: 8 }, () => readFigureAsync(OUT, 'async-read.png')));
  assert.ok(figs.every((f) => f.mimeType === 'image/png' && f.width === 320 && f.height === 240));
  const afterBurst = await Promise.all(Array.from({ length: 4 }, () => readFigureAsync(OUT, 'async-read.png')));
  assert.ok(afterBurst.every((f) => f.mimeType === 'image/png'));
});

test('回归：深层非法内联输入返回 invalid-spec 而非抛异常', async () => {
  let deep = 1;
  for (let i = 0; i < 10000; i++) deep = [deep];
  const specs = [
    { type: 'line', data: { y: deep } },
    { type: 'errorbar', data: { y: [1], err: deep } },
    { type: 'heatmap', data: { z: deep } },
    { type: 'boxplot', data: { groups: [deep] } },
  ];
  for (const spec of specs) {
    let result;
    assert.doesNotThrow(() => { result = buildPlotScript(spec, OUT); });
    assert.equal(result.ok, false);
  }
  const out = mkdtempSync(join(tmpdir(), 'mp-deep-mcp-'));
  const m = startMcp(out);
  try {
    await m.rpc('initialize', {});
    const deepJson = '['.repeat(10000) + '1' + ']'.repeat(10000);
    const raw = `{"jsonrpc":"2.0","id":99,"method":"tools/call","params":{"name":"matlab_plot","arguments":{"spec":{"type":"line","data":{"y":${deepJson}}},"dryRun":true}}}`;
    m.child.stdin.write(raw + '\n');
    const r = await m.waitForNew((msg) => msg.id === 99);
    assert.equal(r.result.structuredContent.error, 'invalid-spec');
  } finally {
    await m.close();
  }
});

test('回归：会话 stdout 同样有界并标记截断', async () => {
  process.env.FAKE_MATLAB_SESSION_OUTPUT_BYTES = String(MAX_CAPTURE_BYTES + 1024);
  process.env.FAKE_MATLAB_IDLE_MS = '120000';
  const built = buildPlotScript({ type: 'line', name: 'session-bounded', data: { y: [1, 2] } }, OUT);
  const p = scriptPathFor(OUT, 'session-bounded');
  writeFileSync(p, built.value.code.replace(/%SELF_PATH%/g, p.replace(/\\/g, '/')), 'utf8');
  const r = await execScript(p, { outDir: OUT, timeoutMs: 30000 });
  assert.equal(r.mode, 'session');
  assert.equal(r.stdoutTruncated, true);
  assert.ok(r.stdout.length <= MAX_CAPTURE_BYTES + 1024);
  await stopSession(OUT);
  delete process.env.FAKE_MATLAB_SESSION_OUTPUT_BYTES;
  delete process.env.FAKE_MATLAB_IDLE_MS;
});

test('回归：超大会话结果在读取前被拒绝', async () => {
  process.env.FAKE_MATLAB_SESSION_OUTPUT_BYTES = String(16 * 1024 * 1024);
  process.env.FAKE_MATLAB_IDLE_MS = '120000';
  const r = await execInSession(OUT, "disp('too-large');", { timeoutMs: 30000 });
  assert.equal(r.error, 'session-output-too-large');
  assert.equal(r.outputTruncated, true);
  assert.equal(r.output.length, 0);
  await stopSession(OUT);
  delete process.env.FAKE_MATLAB_SESSION_OUTPUT_BYTES;
  delete process.env.FAKE_MATLAB_IDLE_MS;
});

test('回归：JSON 多维矩阵保持点数×系列方向', () => {
  mkdirSync(OUT, { recursive: true });
  const json = join(OUT, 'nested-matrix.json');
  writeFileSync(json, JSON.stringify({ y: [[1, 2, 3], [4, 5, 6]] }), 'utf8');
  const r = buildPlotScript({ type: 'line', data: { json } }, OUT);
  assert.equal(r.ok, true, r.reason);
  assert.match(r.value.code, /yData = double\(jsonPayload\.y\);/);
  assert.doesNotMatch(r.value.code, /jsonPayload\.y\(:\)/);
});

test('回归：并发同名调用自动分配不同名称', async () => {
  const out = mkdtempSync(join(tmpdir(), 'mp-same-name-'));
  const m = startMcp(out, { MATLAB_MATE_SESSION: 'always', FAKE_MATLAB_IDLE_MS: '120000' });
  try {
    await m.rpc('initialize', {});
    const a = { type: 'line', name: 'same', title: 'FIRST_SPEC', data: { y: [1, 2, 3] } };
    const b = { type: 'line', name: 'same', title: 'SECOND_SPEC', data: { y: [3, 2, 1] } };
    const [ra, rb] = await Promise.all([
      m.rpc('tools/call', { name: 'matlab_plot', arguments: { spec: a } }),
      m.rpc('tools/call', { name: 'matlab_plot', arguments: { spec: b } }),
    ]);
    const names = [ra.result.structuredContent.name, rb.result.structuredContent.name].sort();
    assert.deepEqual(names, ['same', 'same-2']);
    const scripts = readdirSync(join(out, '.scripts')).filter((f) => f.endsWith('.m')).map((f) => readFileSync(join(out, '.scripts', f), 'utf8'));
    assert.ok(scripts.some((s) => s.includes('FIRST_SPEC')));
    assert.ok(scripts.some((s) => s.includes('SECOND_SPEC')));
  } finally {
    await m.close();
  }
});

test('回归：SVG 完整性校验拒绝 HTML 伪文件', async () => {
  const out = mkdtempSync(join(tmpdir(), 'mp-bad-svg-'));
  const m = startMcp(out, { FAKE_MATLAB_BAD_SVG: '1', MATLAB_MATE_SESSION: 'never' });
  try {
    await m.rpc('initialize', {});
    const r = await m.rpc('tools/call', { name: 'matlab_plot', arguments: { spec: { type: 'line', name: 'bad-svg', format: 'svg', data: { y: [1, 2] } } } });
    assert.equal(r.result.structuredContent.error, 'invalid-output');
  } finally {
    await m.close();
  }
});

test('回归：一次性模式同样清理过期脚本', async () => {
  const out = mkdtempSync(join(tmpdir(), 'mp-oneshot-ttl-'));
  mkdirSync(join(out, '.scripts'), { recursive: true });
  const old = join(out, '.scripts', 'old.m');
  writeFileSync(old, '% old\n', 'utf8');
  const t = Date.now() - 2 * 3600000;
  utimesSync(old, t / 1000, t / 1000);
  const m = startMcp(out, { MATLAB_MATE_SESSION: 'never' });
  try {
    await m.rpc('initialize', {});
    await m.rpc('tools/call', { name: 'matlab_plot', arguments: { spec: { type: 'line', name: 'new', data: { y: [1, 2] } } } });
    assert.equal(existsSync(old), false);
  } finally {
    await m.close();
  }
});

test('回归：超大 sidecar 不被全量读取', () => {
  const p = scriptPathFor(OUT, 'huge-sidecar');
  writeFileSync(`${p}.result.json`, 'x'.repeat(1024 * 1024 + 1), 'utf8');
  assert.equal(readSidecar(p), null);
});

// ---------- V1.2.1 正确性回归 ----------
test('回归：-batch 能力探测不受用户输出影响，旧 CLI 选项错误仍回退', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mp-batch-fallback-'));
  const fake = join(dir, 'fake-cli.mjs');
  const log = join(dir, 'calls.jsonl');
  writeFileSync(fake, `import { appendFileSync } from 'node:fs';
appendFileSync(process.env.AUDIT_LOG, JSON.stringify(process.argv.slice(2)) + '\\n');
const isRun = process.argv.slice(2).some((arg) => arg.includes("run('"));
if (process.argv.includes('-batch') && (isRun || process.env.FAKE_MATLAB_PROBE_FAIL === '1')) {
  console.error(process.env.FAKE_MATLAB_ERROR);
  process.exit(1);
}
process.exit(0);
`, 'utf8');
  const script = join(dir, 'case.m');
  writeFileSync(script, 'disp(1);\n', 'utf8');
  const runWith = async (message, probeFail = false) => {
    writeFileSync(log, '', 'utf8');
    const result = await runScript(script, {
      timeoutMs: 5000,
      env: { ...process.env, MATLAB_MATE_FAKE: fake, AUDIT_LOG: log, FAKE_MATLAB_ERROR: message, FAKE_MATLAB_PROBE_FAIL: probeFail ? '1' : '0' },
    });
    const calls = readFileSync(log, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));
    return { result, calls };
  };
  const runtime = await runWith("Unrecognized function or variable 'missing'");
  assert.equal(runtime.calls.length, 2);
  assert.equal(runtime.calls.filter((args) => args.some((arg) => arg.includes("run('"))).length, 1);
  assert.equal(runtime.result.exitCode, 1);
  const mimic = await runWith('unrecognized option: -batch');
  assert.equal(mimic.calls.length, 2);
  assert.equal(mimic.calls[1][0], '-batch');
  const legacy = await runWith('unrecognized option: -batch', true);
  assert.equal(legacy.calls.length, 2);
  assert.deepEqual(legacy.calls[1].slice(0, 3), ['-nodisplay', '-nosplash', '-r']);
});

test('回归：文件数据通道按图形类型显式支持或拒绝', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mp-file-type-matrix-'));
  const csv = join(dir, 'data.csv');
  const json = join(dir, 'data.json');
  writeFileSync(csv, '1,2\n3,4\n', 'utf8');
  writeFileSync(json, '{"y":[1,2]}', 'utf8');
  const supported = ['line', 'scatter', 'bar', 'barh', 'histogram', 'area', 'pie', 'stem', 'stairs', 'loglog', 'semilogx', 'semilogy'];
  for (const file of [csv, json]) {
    for (const type of supported) {
      const r = buildPlotScript({ type, data: { [file.endsWith('.csv') ? 'csv' : 'json']: file } }, dir);
      assert.equal(r.ok, true, `${type} 应支持文件数据：${r.reason ?? ''}`);
    }
  }
  const rejected = [
    { type: 'errorbar', data: { y: [1, 2], err: [0.1, 0.1], csv } },
    { type: 'heatmap', data: { z: [[1, 2], [3, 4]], csv } },
    { type: 'surf', data: { z: [[1, 2], [3, 4]], json } },
    { type: 'boxplot', data: { groups: [[1, 2], [3, 4]], csv } },
  ];
  for (const spec of rejected) assert.equal(buildPlotScript(spec, dir).ok, false, `${spec.type} 应拒绝文件数据`);
});

test('回归：runner 使用 base 工作区隔离并在序列化前限制输出', () => {
  const program = buildProgramRunner(join(OUT, 'isolated.m'), { run: true });
  const simulation = buildSimulationRunner(join(OUT, 'isolated-simulation.m'), {
    outputs: ['result'], checks: [{ name: 'must_fail', expression: 'result == 2' }],
  });
  for (const code of [program, simulation]) {
    assert.match(code, /evalin\(''base''/);
    assert.match(code, /scpLimitOutput/);
    assert.match(code, /7500000/);
    assert.equal((code.match(/STEPCODE_MATLAB_RESULT/g) ?? []).length, 1);
  }
  assert.match(simulation, /scpChecksEvaluated/);
});

test('回归：批量 overwrite 不覆盖自动编号的既有文件', async () => {
  const out = mkdtempSync(join(tmpdir(), 'mp-overwrite-suffix-'));
  const existing = join(out, 'same-2.png');
  writeFileSync(existing, 'keep-existing', 'utf8');
  const m = startMcp(out, { MATLAB_MATE_SESSION: 'always', FAKE_MATLAB_IDLE_MS: '120000' });
  try {
    await m.rpc('initialize', {});
    const spec = { type: 'line', name: 'same', overwrite: true, data: { y: [1, 2, 3] } };
    const response = await m.rpc('tools/call', { name: 'matlab_plot_many', arguments: { specs: [spec, spec] } });
    const payload = response.result.structuredContent;
    assert.equal(payload.okCount, 2, JSON.stringify(payload));
    assert.deepEqual(payload.figures.map((f) => f.name), ['same', 'same-3']);
    assert.equal(readFileSync(existing, 'utf8'), 'keep-existing');
  } finally {
    await m.close();
  }
});

test('回归：MCP 工具层透传 session-unavailable', async () => {
  const out = mkdtempSync(join(tmpdir(), 'mp-session-error-'));
  const m = startMcp(out, { MATLAB_MATE_SESSION: 'always', MATLAB_MATE_FAKE: join(out, 'missing-fake.mjs') });
  try {
    await m.rpc('initialize', {});
    const response = await m.rpc('tools/call', {
      name: 'matlab_plot', arguments: { spec: { type: 'line', name: 'forced', data: { y: [1, 2] } } },
    });
    assert.equal(response.result.structuredContent.error, 'session-unavailable');
  } finally {
    await m.close();
  }
});

test('回归：MCP 工具层保留认领后死亡的 mayHaveExecuted', async () => {
  const out = mkdtempSync(join(tmpdir(), 'mp-session-after-claim-'));
  const m = startMcp(out, { MATLAB_MATE_SESSION: 'always', FAKE_MATLAB_DIE_AFTER_CLAIM: '1', FAKE_MATLAB_IDLE_MS: '120000' });
  try {
    await m.rpc('initialize', {});
    const response = await m.rpc('tools/call', {
      name: 'matlab_plot', arguments: { spec: { type: 'line', name: 'after-claim', data: { y: [1, 2] } } },
    });
    const payload = response.result.structuredContent;
    assert.equal(payload.error, 'matlab-session-died-after-claim');
    assert.equal(payload.mayHaveExecuted, true);
  } finally {
    await m.close();
  }
});

test('回归：checksEvaluated 缺失或 false 时仿真不得成功', async () => {
  for (const mode of ['0', 'missing']) {
    const out = mkdtempSync(join(tmpdir(), `mp-checks-evaluated-${mode}-`));
    const m = startMcp(out, { FAKE_MATLAB_CHECKS_EVALUATED: mode });
    try {
      await m.rpc('initialize', {});
      const response = await m.rpc('tools/call', {
        name: 'matlab_simulate',
        arguments: { code: 'result = 14;', outputs: ['result'], checks: [{ expression: 'result == 14' }], confirm: true },
      });
      const payload = response.result.structuredContent;
      assert.equal(payload.error, 'unexpected-result', mode);
      assert.equal(payload.checksEvaluated, false, mode);
    } finally {
      await m.close();
    }
  }
});
