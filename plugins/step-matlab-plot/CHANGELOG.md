# CHANGELOG

## [1.2.1] - 2026-12-25

### Fixed

- 使用与用户代码无关的 `-batch` 能力探测并缓存结果，普通运行期错误或伪装 CLI 错误的用户输出不再导致重复执行。
- 一次性程序/仿真 runner 改用局部函数保存控制状态，用户代码在 `base` 工作区执行，避免 `scpCheckExpressions` 等变量覆盖断言和结果。
- 仿真新增 `checksEvaluated`，区分断言未执行与执行后失败；输出变量保留前缀、63 字符长度和 MATLAB 关键字校验与 runner 对齐。
- MATLAB 输出在 RESULT 序列化前保留尾部 200000 字符，Analyzer 最多返回 200 条；完整 RESULT 超过 7500000 字节时返回结构化错误。
- `overwrite: true` 只覆盖用户指定的原始文件名，不再覆盖批量自动分配的 `name-2` 等既有文件。
- `data.csv` / `data.json` 按图形类型显式支持或拒绝，避免 errorbar 无可用输入以及 heatmap/surf/boxplot 引用未赋值变量。
- MCP 工具层透传 `session-unavailable`、`matlab-session-died-after-claim` 等会话错误和 `mayHaveExecuted` 语义；仿真成功门禁强制要求 `checksEvaluated: true`。

### Changed

- 清单声明 `tool_timeout_sec: 660`，与最长 600 秒执行超时对齐。
- CI 在 Windows/macOS/Linux、Node.js 18/22 上运行插件单测和 fake MCP 冒烟。

### Verification

- `node --test server/lib.test.mjs`：104/104 通过。
- `node server/smoke.mjs`：23/23 通过（fake 缝，9 个 MCP 工具）。
- `node server/program-real-check.mjs`：7/7 通过（MATLAB R2026a Update 5）。
- `node server/simulation-real-check.mjs`：11/11 通过（MATLAB R2026a Update 5）。
- `node server/real-optimization-check.mjs`：8/8 通过（MATLAB R2026a Update 5）。

## [1.2.0] - 2026-12-11

### Added

- 新增 `matlab_simulate`：将 Prompt 需求转换为 MATLAB 仿真脚本，默认 dry-run，`confirm: true` 后一次性执行。
- 采集 `outputs` 变量并逐项求值 `checks` 断言；只有全部断言通过才返回 `ok: true`。
- 支持 `preflight`、`runtime`、`output`、`validation` 四类结构化诊断，便于 Agent 自主修复并最多迭代 3 轮。
- 递归拒绝 NaN/Inf 和不受支持的输出类型，限制单变量与总 JSON 输出体量。
- 仿真脚本保存到 `simulations/`，执行前后校验 SHA-256；新增 `server/simulation-real-check.mjs` 真机专项。

### Verification

- `node --test server/lib.test.mjs`：97/97 通过。
- `node server/smoke.mjs`：23/23 通过（fake 缝，9 个 MCP 工具）。
- `node server/simulation-real-check.mjs`：8/8 通过（MATLAB R2026a Update 5）。

## [1.1.0] - 2026-12-09

### Added

- 新增 `matlab_write_code`：将 Prompt 生成的代码写入独立 `programs/*.m`，Windows 通过 `winopen` 打开 MATLAB 编辑器，其他平台调用 `edit`。
- 程序文件默认防覆盖，写入后回读并返回 SHA-256；执行后再次校验，文件被篡改时不报告成功。
- 执行前运行 Code Analyzer，语法错误在 `preflight` 阶段阻止；运行期错误返回 `runtime` 结构化诊断。
- 用户程序始终走一次性 MATLAB 进程，不进入绘图持久会话；缺少结构化 RESULT 时明确报错。
- 新增 `server/program-real-check.mjs` 真机专项验收。

### Verification

- `node --test server/lib.test.mjs`：92/92 通过。
- `node server/smoke.mjs`：21/21 通过（fake 缝，8 个 MCP 工具）。
- `node server/program-real-check.mjs`：5/5 通过（MATLAB R2026a Update 5）。

## [Unreleased]

### 文档

- 清理文档中的本机绝对路径与过度具体的环境描述。
- 按统一项目文档结构重构 README，补充版本徽章并同步当前安装与开发命令。

## [1.0.10] - 2026-12-06

### 修复

- 新增 macOS /Applications/MATLAB_R*.app 自动发现与多版本排序；会话 daemon 使用独立进程组并在 macOS/Linux 清理整棵进程树。

## [1.0.9] - 2026-12-06

### 修复

- 完成 Step Code 声明式插件规范、安全边界与文档兼容性复核。

本插件遵循语义化版本。所有破坏性变更在 major 中说明。

## [1.0.8] - 2026-12-02

> 残余数据正确性与并发问题修正版。

### Fixed

- JSON 多维 `y` 矩阵保持点数×系列方向，不再被 `(:)` 展平为单系列。
- MCP 并发同名绘图通过名称预留自动分配 `-2/-3`，避免脚本互相覆盖。
- SVG 完整性校验拒绝 `<html>` 等伪文件。
- 一次性模式同样执行 `.scripts` 1 小时 TTL 清理。
- sidecar 读取增加 1 MiB 上限；图表列表与读回处理文件消失竞态。
- `matlab_run` 与批量脚本名增加随机后缀，避免同毫秒并发碰撞。

### Verification

- 单元测试 85/85、fake 冒烟 17/17 通过。
- 真实 MATLAB 优化专项 8/8，通过 JSON 多维矩阵出图。
- 残余审计探针 4/4 通过。

## [1.0.7] - 2026-12-02

> MATLAB 调用稳定性与资源治理优化版。

### Fixed

- CSV vector 统一归一化为列向量，并限制点数、系列数和总量；修复单系列 CSV 被截断为空白图的问题。
- 一次性执行超时改为终止整个进程树，避免 MATLAB worker 在超时后继续执行并产生副作用。
- JSON-RPC 严格校验 `jsonrpc`、`id`、`method`、`params`；非法请求返回 `-32600`，合法 notification 不再回复。
- 单图与批量绘图强制校验产物新鲜度，拒绝近期预置的陈旧文件。
- heatmap/surf 矩阵行数上限与系列数解耦，支持到 4096 行。
- 深层非法内联输入返回结构化 `invalid-spec`，不再触发 `JSON.stringify` 栈溢出。
- 一次性与会话 stdout/stderr 均实施字节上限和截断标记；超大会话结果在读取前拒绝。
- `OUT/.scripts` 纳入 1 小时 TTL 清理；daemon 日志限制为 16 MiB。
- 异步图片读回限制并发为 2、等待队列为 32，修复信号量许可泄漏并增加 stdout背压。
- fake MATLAB 补齐 cancel 与 `.run` 认领契约。

### Verification

- 单元测试 80/80、fake 冒烟 17/17 通过。
- 真实 MATLAB 优化专项 7/7、12 类仿真抽样 12/12 通过。
- 3 个子代理交叉验证数据正确性、协议/进程稳定性和资源治理，最终全部 PASS。

## [1.0.6] - 2026-11-28

> StepCode declarative plugin 规范化版。

### Changed

- 插件显示名统一为 `Step MATLAB Plot`。
- 命令 frontmatter 移除客户端命令示例不支持的 `allowed-tools` 字段；工具调用约束继续保留在命令正文与 skill 中。
- README 增加标准 ZIP 导入流程、插件管理检查项和新对话试用任务。

### Verification

- `step.plugin.json` 可解析，`id`、目录名和语义版本一致。
- `commands`、`skills`、`mcpServers` 声明路径均存在且位于插件包内。
- MCP `initialize` 返回版本 `1.0.6`，`tools/list` 返回 7 个工具。

## [1.0.5] - 2026-11-25

> 120 轮真实 MATLAB 复杂仿真与绘图 + 6 个子代理交叉验证版。

### Added

- `server/real-120-sim-check.mjs`：在持久 MATLAB 会话中直接执行 12 类复杂仿真并绘制图形，包括 FFT、阻尼振子、Lorenz、二维热传导、随机游走、Monte Carlo、Logistic 映射、波动方程、SIR、FIR 滤波和参数曲面。
- 每轮保存 MATLAB 仿真脚本、CSV/JSON 数据、绘图 spec、生成脚本、PNG 快照、逐轮 JSONL 与汇总统计。

### Fixed

- Lorenz 高 ρ 参数幅值判据改为随 ρ 缩放。
- 热方程初始与最终边界显式保持零 Dirichlet 条件。
- 波动方程改用零边界与离散能量守恒判据。
- FIR 滤波改用 80 Hz 分量幅度衰减，而非整段方差比。
- Monte Carlo 积分修正为四分之一圆面积估计。
- `real-mcp-check.mjs` 改为自动读取清单版本，避免版本升级后硬编码验收失败。

### Verification

- MATLAB R2026a Update 5，116 个工具箱；120/120 轮真实仿真与绘图通过，12 类各 10 轮。
- 全局仿真 p50 313.31 ms、p95 374.01 ms；绘图 p50 1840.36 ms、p95 2521.91 ms。
- 6 个子代理交叉验证：指标、数值正确性、独立 12 轮实机样本、850 文件/240 PNG 完整性、68/68 单测与 17/17 冒烟、修复追溯，全部通过。
- 全程唯一会话 PID；测试结束后 queue/results/sidecar 均为 0，无对应存活进程。

### Scope

- 本版本新增复杂仿真验证能力，并修正测试仿真模型与判据；不改变插件绘图或会话协议。

## [1.0.4] - 2026-11-25

> 110 轮真实 MATLAB 性能轮询 + 4 个子代理交叉验证 + MCP 真机出图验收版。

### Added

- `server/real-110-check.mjs`：持久会话下轮转 16 类图形，逐轮记录绘图耗时、daemon PID、心跳年龄、RESULT、输出字节数、PNG 魔数与尺寸，并输出 JSONL 与汇总 JSON。
- `server/real-mcp-check.mjs`：通过 MCP `matlab_env`、`matlab_plot`、`matlab_figure_ls`、`matlab_figure_read` 端到端调用本地 MATLAB，校验读回字节数与 SHA-256。

### Fixed

- `AUDIT_POLL_MS=0` 现在表示零轮询间隔，不再因 `Number(0) || 20` 回落为 20 ms。

### Verification

- MATLAB R2026a Update 5 环境验证通过，命令行调用正常。
- 110 轮真实绘图：**110/110 通过**；16 类图形全覆盖；唯一 daemon PID，110 轮均为 session 模式。
- 冷启动首图 8.432 s；热路径 p50 2.041 s、p95 2.476 s；最大心跳年龄 1.046 s。
- 4 个子代理交叉验证：指标复核、独立 16 轮真机样本、稳定性与清理、110 个 PNG 完整性，全部通过。
- MCP 真机验收：**11/11 通过**；输出 960×600 PNG，`matlab_figure_read` 读回字节数和 SHA-256 与文件一致，视觉检查正确。
- 单元测试 68/68、fake 冒烟 17/17 通过；测试结束后 queue/results/sidecar 均为 0，无对应存活进程。

### Scope

- 本版本新增验证与发布元数据，不改变绘图或会话协议。
- 性能数字依赖当前 Windows 主机与 MATLAB 版本，未作为跨平台 SLA；本轮未执行长期 soak，也不宣称修复既往审计报告中的 P0/P1 项。

## [1.0.3] - 2026-11-17

> 92 个真机测试循环（稳定性/安全性/结果准确性）+ 9 个子代理三轮交叉验证后的问题修复版。

### Fixed

**结果准确性（数据保真）**

- **分类轴顺序被静默重排**：`categorical({...})` 默认按码点升序，「甲乙丙」渲染成「丙乙甲」——影响 bar/barh/scatter/errorbar 的有序语义。改为双参数 `categorical(values, values)` 显式指定顺序；空串/重复标签生成期前置拒绝（原运行期硬报错）。
- **导出图绘图区近黑背景**：R2026a 无头环境 `FactoryAxesColor` 为 #121212（尽管 `axes.Color` 读作白色）。生成脚本显式 `set(groot, 'DefaultAxesColor', 'w', ...)` 白底黑字（实测验证：16 类全部白底）。
- **单点 line 图为空白**：`plot` 单点不成线且无 marker。单点数据（含多系列各 1 点）自动补 `'Marker', 'o'`。
- **data.json 通道方向错误且无上限**：旧实现 `v(:).'` 横向拼接，1×N 被 64 列截断后全部画在 x=1（30 万点静默失真且报成功）。改为点数×系列方向（嵌套每组成一列、平坦转列向量），并补点数/总量上限（与内联同阈值）。

**会话稳定性**

- **重试的静默双重执行**：`sessionDied` 后盲目重投，而 daemon 可能已取走作业并执行——副作用作业实测计数器=2。新增作业认领标记（daemon 取走时 `<id>.job`→`<id>.run`）；`mayHaveExecuted` 时绝不重跑也不回退一次性（两者都会重跑同一脚本），返回可区分的 `matlab-session-died-after-claim` 错误。
- **看门狗垂死窗口**：daemon 触发看门狗后 MATLAB 退出需 ~4.6s，期间 server 认为会话健康。认领标记 + 未认领才重试的语义彻底覆盖该窗口（含 `always` 模式）。
- **队列投毒致 daemon 忙转与作业饿死**：非空目录冒充 `*.job` 时 delete 失败→作业永不消失→100% CPU 忙转。daemon 过滤 `isdir`、作业分支加退避、坏作业删除包 try/catch。
- **`.run` 认领标记泄漏**：会话死亡分支只删 `<id>.job`（已被改名）。补充删除 `<id>.run`。
- **cancel 协议命名错配**：客户端写 `<id>.job.cancel` 而 daemon 检查 `<id>.cancel`——「缓解队头阻塞」实际是死代码。客户端改为 `<id>.cancel`，daemon 兼容两种命名。

**安全**

- **hardlink 绕过 symlink 防护**：`mklink /H`（无需管理员）可让输出目录内名字指向目录外文件，经 `matlab_figure_read` 完整泄漏。`readFigure` 拒绝 `nlink > 1` 并增加位图魔数嗅探（扩展名可伪造）；`fig` 格式补魔数校验。
- **0 字节假成功**：双 daemon 竞争可产出 0 字节文件却报 `ok:true`。`matlab_plot`/`matlab_plot_many` 汇报前校验产物非空且魔数与格式相符（`invalid-output`）。
- **data.json 无点数上限**（见上）：9.8MB/200 万点 JSON 曾绕过内联上限。
- **数字开头图表名运行期必败**：`scriptPathFor` 生成的 `.m` 以数字开头时 `run()` 当乘法表达式求值（`2024sales`→报错）。加 `f_` 前缀。

### Added

- `server/cycle-runner.mjs`：真机循环测试运行器，51 个循环（稳定性 10 / 安全性 10 / 准确性 21 / 修复专项 10），每循环一个完整场景执行与判定。
- `server/visual-check.mjs`：修复的视觉验证脚本。

### Verification

- `node --test server/lib.test.mjs`：68/68 通过（新增 JSON 方向/上限、多系列单点 marker、分类标签预检、groot 白底、mayHaveExecuted 语义等回归）。
- `node server/smoke.mjs`：17/17 通过。
- 真机循环：stability 10/10、security 10/10、accuracy 21/21、fix 10/10（合计 51）。
- 真机视觉确认：分类顺序（甲乙丙→柱高 3/5/2）、白底、单点 marker。
- 9 个子代理三轮交叉验证（稳定性/安全性/准确性）发现的问题全部修复并回归。

### Known limitations

- **位图尺寸 ±1px**：`print -r96` 取整导致部分宽度 +1（如 100→101、103→104）；默认 960×600 与 1280×720 实测精确。
- **SVG 中文转路径**：含中文的 SVG 无可提取 `<text>`（文字全部转为 path）；需要可搜索/复制文本请用 PDF。
- **20 万浮点内联受限**：`MAX_SCRIPT_CHARS=2MB` 使 20 万长小数（约 3.8MB 脚本）被拒；20 万整数可用，或改用 data.csv。
- **groot 默认值进程级**：白底黑字设置对同一会话内 `matlab_run` 的用户代码同样生效（需要深色图的用户自行 `set(groot, ...)`）。
- `matlab_run` 为任意代码执行，确认闸是唯一边界；请受信环境使用。
- Windows 信号 kill 不执行 JS 清理，孤儿 daemon 由 90 s 看门狗回收。
- 单 outDir 的 daemon 严格串行：客户端超时只取消**排队中**的作业，已在执行的作业会跑完。
- 同一输出目录同一时刻只应一个 server 实例使用会话模式；`figures/.session/` 属本地信任边界。

---

## 预发布历史（内部迭代）

### [1.0.2] - 2026-11-16

会话判活（陈旧 server-alive/heartbeat、长作业阈值、代际保护、慢启动保护、单飞扩展）、作业协议（坏 job id 回填、cancel 文件）、假成功防护（sidecar 清理 + 产物新鲜度）、校验与安全（控制字符、保留名、`$&`、错误分类、TOCTOU）、资源治理（异步一次性执行、uniqueBuild 探测优先、批量聚合上限、dryRun 截断、图片手工序列化、轮询退避、clear variables、spool TTL、空闲回收 5min）。

### [1.0.1] - 2026-11-15（内部号）

`matlab_env` 探测、histogram `NumBins`、boxplot 数据+分组向量、样式属性矩阵、形状交叉校验、颜色注入、中文报错分类。

### [1.0.0] - 2026-11-16

首次公开发布：MCP server 7 工具、16 类图形、持久化 MATLAB 会话（真机提速 93.4%）、批量绘图、checkcode 预检、产物自验证、完整安全体系。
