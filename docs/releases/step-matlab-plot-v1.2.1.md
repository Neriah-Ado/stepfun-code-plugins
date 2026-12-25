# step-matlab-plot v1.2.1 — 执行正确性与发布门禁 / Execution Correctness

> 发布日期 / Date: 2026-12-25（tag `step-matlab-plot-v1.2.1`）
> 范围 / Scope: 重复执行、仿真隔离、大输出、文件覆盖、数据通道、会话错误与 CI / Retry safety, simulation isolation, bounded results, overwrite safety, file inputs, session errors and CI

---

## 中文

### 修复内容

- 使用独立的 `-batch` 能力探测，用户脚本输出不再参与回退判断，避免重复执行；旧版 MATLAB 仍支持 `-r`。
- 用户程序与 runner 控制状态隔离，仿真脚本不能通过 `scpCheckExpressions` 等变量跳过断言。
- 仿真新增 `checksEvaluated`；预检、运行或输出采集失败不再误报“全部断言通过”。
- MATLAB 输出在 RESULT 序列化前截断，9 MB 输出仍返回结构化结果；超大结果返回明确错误。
- `overwrite: true` 不再覆盖批量自动编号的既有文件。
- CSV/JSON 文件通道按图形类型显式校验，拒绝会生成未定义变量的组合。
- MCP 工具层保留会话错误及 `mayHaveExecuted` 语义；仿真成功强制要求 `checksEvaluated: true`，每次执行只发送一条 RESULT。
- 清单声明 660 秒宿主调用超时；CI 覆盖 Node.js 18/22 和 Windows/macOS/Linux。

### 验证结果

| 检查 | 结果 |
| --- | --- |
| 单元测试 | 104/104 通过 |
| fake MCP 冒烟 | 23/23 通过 |
| 真实 MATLAB 程序专项 | 7/7 通过 |
| 真实 MATLAB 仿真专项 | 11/11 通过 |
| 真实 MATLAB 优化专项 | 8/8 通过 |

真实 MATLAB 环境：Windows + MATLAB R2026a Update 5。

### 升级方式

```text
/plugin marketplace add Neriah-Ado/stepfun-code-plugins
/plugin install step-matlab-plot
```

也可下载本 Release 的 `step-matlab-plot-1.2.1.zip`，通过 **Plugins → New → Import plugin** 导入，并使用同名 `.sha256` 文件校验。更新后重启 Step Code 并执行 `/mcp` 检查加载状态。

### 已知限制

- macOS/Linux 使用 fake MATLAB CI；真实 MATLAB 专项仍需在相应系统上执行。
- 完整 RESULT 超过 7500000 字节时返回结构化 `output`/`runtime` 错误，不传输超大结果。
- 会话目录仍是本地信任边界，不应位于不可信用户可写目录。

## English

This patch prevents ordinary MATLAB runtime errors from retrying the entire script, isolates simulation runner state from user variables, bounds output before RESULT serialization, protects auto-numbered files from overwrite, validates CSV/JSON support by plot type, preserves session failure semantics, and adds three-platform Node.js 18/22 CI.

Validation: **104/104 unit tests, 23/23 fake MCP smoke checks, 7/7 real-MATLAB program checks, 11/11 simulation checks, and 8/8 optimization checks** on Windows with MATLAB R2026a Update 5.

Install through the marketplace or import `step-matlab-plot-1.2.1.zip`; verify it with the accompanying `.sha256` asset. Restart Step Code and confirm the server with `/mcp`.

---

*标签 / Tag: `step-matlab-plot-v1.2.1`*
