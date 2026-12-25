<p align="center">
  <h1>Step MATLAB Plot</h1>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-1.2.1-blue" alt="Version 1.2.1">
  <a href="https://github.com/Neriah-Ado/stepfun-code-plugins/releases/tag/step-matlab-plot-v1.2.1"><img src="https://img.shields.io/badge/release-1.2.1-blue" alt="Release"></a>
  <img src="https://img.shields.io/badge/MATLAB-R2019a%2B-orange" alt="MATLAB R2019a+">
  <img src="https://img.shields.io/badge/Node.js-18%2B-green" alt="Node.js 18+">
  <img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license">
</p>

<p align="center">
  为 <a href="https://github.com/stepfun-ai/Step-Code">Step Code</a> 提供 MATLAB 绘图、程序编写与自主仿真能力。
</p>

Step MATLAB Plot 把结构化图表规格编译为 MATLAB 脚本，通过本机 MATLAB 执行并导出出版级图片；也能把 Prompt 生成的代码写入独立 `.m` 文件、打开 MATLAB 编辑器，或在确认后执行自主仿真并采集输出变量与断言结果。插件采用零依赖 Node.js MCP（Model Context Protocol）server，支持持久化 MATLAB 会话、16 类图形、5 种导出格式和图片读回验证。

## 功能

- 16 类图形：`line`、`scatter`、`bar`、`barh`、`histogram`、`area`、`pie`、`stem`、`stairs`、`errorbar`、`loglog`、`semilogx`、`semilogy`、`boxplot`、`surf`、`heatmap`。
- 导出格式：`png`、`jpg`、`svg`、`pdf`、`fig`。
- 持久化 MATLAB 会话：一次冷启动后复用，批量绘图合并为一次执行。
- Code Analyzer 预检、结构化错误分类和产物新鲜度校验。
- `matlab_figure_read` 支持图片读回，便于检查坐标轴、标签、图例和配色。
- `matlab_run` 执行自定义 MATLAB 代码，默认 dry-run，确认后执行。
- `matlab_write_code` 将 Prompt 代码写入 `programs/*.m` 并打开 MATLAB 编辑器，支持 Code Analyzer 预检、确认后一次性执行和 SHA-256 校验。
- `matlab_simulate` 执行 Prompt 生成的仿真脚本，采集 `outputs`、逐项求值 `checks`，支持 `preflight`/`runtime`/`output`/`validation` 分层诊断和最多 3 轮自主修复。

## 环境要求

- MATLAB R2019a 或更新版本。
- Node.js 18 或更新版本。
- MATLAB 已加入 `PATH`，或通过 `MATLAB_MATE_BIN` / `MATLAB_MATE_ROOT` 指定。
- macOS 会自动发现 `/Applications/MATLAB_R*.app`；多版本并存时选择版本号最高者。

## 安装

在 Step Code 会话中添加插件市场并安装：

```text
/plugin marketplace add Neriah-Ado/stepfun-code-plugins
/plugin install step-matlab-plot
```

也可以使用发行 ZIP，在 Step Code 客户端打开 **Plugins → New → Import plugin** 后导入。安装或卸载 MCP 插件后，请重启 Step Code 并执行 `/mcp` 确认 server 已加载。

## 快速开始

在新对话中选择 `/matlab-plot` 命令或 `matlab-plot` skill，然后输入：

> 调用 matlab_env 检查 MATLAB，然后用 line 图绘制 x=[1,2,3]、y=[1,4,9]，先 dryRun 预览，再正式出图并读回检查。

手动调用时，先把 [`examples/line-demo.json`](examples/line-demo.json) 的内容作为 `spec` 传给 `matlab_plot`，并设置 `dryRun: true`。确认生成的脚本后，去掉 `dryRun` 正式出图，再调用 `matlab_figure_read` 做视觉检查。

## Prompt 编写 MATLAB 程序

直接描述需求，例如：

> 请在 MATLAB 中写一个脚本：生成 1 到 10 的平方，绘制曲线，并把结果保存为 CSV。先打开编辑器让我确认，暂时不要运行。

Agent 会生成完整代码并调用 `matlab_write_code`。代码默认写入 `<输出目录>/programs/<name>.m`，同名自动追加 `-2`，Windows 通过 `winopen` 在 MATLAB 编辑器中打开。只有显式传 `run: true` 且 `confirm: true` 才执行；执行前运行 Code Analyzer，语法错误在 `preflight` 阶段阻止，运行期错误返回 `runtime` 诊断。

## 自主仿真

直接描述仿真目标，例如：

> 请仿真一阶衰减系统 y' = -y，初始值 y(0)=1，时间范围 0 到 1。使用 Euler 法，采集最终值和最大误差，并验证最终值接近 exp(-1)、最大误差小于 1e-3。先预览，确认后运行。

Agent 会生成 MATLAB 脚本、输出变量和断言，并调用 `matlab_simulate`：

```json
{
  "name": "decay_simulation",
  "code": "...",
  "outputs": ["finalValue", "maxError"],
  "checks": [
    { "name": "final_close", "expression": "abs(finalValue - exp(-1)) < 1e-3" },
    { "name": "error_bounded", "expression": "maxError < 1e-3" }
  ],
  "confirm": true
}
```

默认不传 `confirm` 时只返回 dry-run 预览。确认后工具将脚本写入 `<输出目录>/simulations/<name>.m`，一次性执行并返回：

- `outputs`：采集到的 MATLAB 变量；
- `checks`：每条断言的 `passed` 状态；
- `allChecksPassed`：全部断言是否通过；
- `checksEvaluated`：断言是否已执行；预检、运行或输出采集失败时为 `false`；
- `phase`：`completed`、`preflight`、`runtime`、`output` 或 `validation`；
- SHA-256、Code Analyzer 诊断、`outputTruncated` 和截断后的 MATLAB 输出。

断言失败或运行异常时，Agent 可根据结构化诊断修复脚本并重新仿真，最多 3 轮；每轮执行仍需 `confirm: true`。完整示例见 [`examples/simulation-demo.m`](examples/simulation-demo.m)。

## MCP 工具

| 工具 | 说明 |
| --- | --- |
| `matlab_env` | 探测 MATLAB 可用性、版本和工具箱清单 |
| `matlab_plot_types` | 列出 16 类图形及数据字段 |
| `matlab_plot` | 按 spec 生成图表并导出；`dryRun: true` 只返回脚本 |
| `matlab_plot_many` | 批量绘图，单批最多 20 张 |
| `matlab_run` | 执行任意 MATLAB 代码；默认 dry-run，`confirm: true` 才执行 |
| `matlab_write_code` | 写入 `.m` 并打开编辑器；可选预检与确认后一次性执行，返回哈希和诊断 |
| `matlab_simulate` | 默认 dry-run；确认后执行仿真、采集输出、校验断言并返回分层诊断 |
| `matlab_figure_ls` | 列出输出目录中的图表 |
| `matlab_figure_read` | 读回 png/jpg/svg 图片，用于视觉验证 |

`data.csv` / `data.json` 仅用于消费 `yData` 的 12 类图形；`errorbar`、`boxplot`、`surf`、`heatmap` 请使用内联数据，避免文件模式缺少 `err`、`groups` 或 `z`。

## 配置

| 环境变量 | 默认值 | 作用 |
| --- | --- | --- |
| `MATLAB_MATE_BIN` | `PATH` 探测 | 指定 MATLAB 可执行文件 |
| `MATLAB_MATE_ROOT` | — | 指定 MATLAB 安装根目录 |
| `MATLAB_MATE_OUTDIR` | `<插件>/figures` | 输出目录，必须为绝对路径 |
| `MATLAB_MATE_SESSION` | `auto` | `auto` 会话优先；`always` 强制会话；`never` 一次性执行 |
| `MATLAB_MATE_SESSION_IDLE_MS` | `300000` | 会话空闲回收时间，默认 5 分钟 |
| `MATLAB_MATE_FAKE` | — | 无 MATLAB 环境下的测试缝 |

清单声明 `tool_timeout_sec: 660`，覆盖插件最长 600 秒的执行超时，并为结果返回预留时间。

图表、用户程序、仿真脚本、生成脚本和会话文件分别写入 `figures/`、`figures/programs/`、`figures/simulations/`、`figures/.scripts/` 与 `figures/.session/`。

## 安全边界

- 任意 MATLAB 代码等同本机代码执行。`matlab_run` 默认只预览，`confirm: true` 才执行；`matlab_write_code` 默认只写入并打开编辑器，`run: true` 仍必须 `confirm: true`；`matlab_simulate` 默认 dry-run，`confirm: true` 才执行。
- 用户代码不进入绘图持久会话，避免变量、路径和图窗污染；执行前后校验 SHA-256，缺少结构化 RESULT 时不报告成功。仿真只有全部断言通过才返回 `ok: true`。
- `figures/.session/` 属于本地信任边界；多用户或不可信进程可写的输出目录不应启用会话模式。
- MCP server 使用 stdio JSON-RPC，不监听网络端口；安全边界是启动它的 Step Code 进程。

## 开发

在插件目录运行：

```bash
node --test server/lib.test.mjs
node server/smoke.mjs
node server/real-check.mjs line
node server/real-optimization-check.mjs
node server/program-real-check.mjs
node server/simulation-real-check.mjs
```

无 MATLAB 环境时，可通过 fake 缝验证完整协议：

```bash
MATLAB_MATE_FAKE="$PWD/server/fake-matlab.mjs" node server/smoke.mjs
```

更多实现细节见 [docs/OPTIMIZATION.md](docs/OPTIMIZATION.md)。

## 项目结构

```text
step-matlab-plot/
├── step.plugin.json         # 插件清单
├── plugin.yaml              # 元数据与版本记录
├── server/                  # MCP server、执行层、会话、仿真与测试
├── commands/matlab-plot.md   # /matlab-plot 命令
├── skills/matlab-plot/       # matlab-plot skill
├── docs/OPTIMIZATION.md     # 优化设计说明
├── examples/                # 图表 spec 与仿真实例
└── figures/                 # 本地输出目录
```

## 已知限制

- Code Analyzer 只能发现可静态诊断的问题，不能保证任意脚本逻辑正确；仿真断言也只覆盖显式声明的条件。
- 仿真输出仅支持可 JSON 化且有限的数据类型；复杂对象需先在脚本内转换为数值、字符、cell 或结构体。
- 程序和仿真的 MATLAB 输出在写入 RESULT 前保留尾部 200000 字符；完整结果超过 7500000 字节时返回明确的 `output`/`runtime` 诊断。
- 无桌面环境可能无法打开图形窗口；插件仍可导出图片文件。
- 会话 daemon 以文件队列通信，同一输出目录同一时刻应只运行一个 server 实例。
- 含中文的 SVG 可能将文字转为路径；需要可搜索文本时请导出 PDF。

## 许可证

[MIT](LICENSE)
