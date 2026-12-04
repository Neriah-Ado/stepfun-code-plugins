# step-matlab-plot v1.0.8 — 稳定性与资源治理加固 / Stability & Resource Hardening

> 发布日期 / Date: 2026-12-02（tag `step-matlab-plot-v1.0.8` / tagged 2026-12-02）
> 范围 / Scope: StepCode MATLAB 绘图插件的稳定性、数据正确性与资源治理优化 / Stability, data correctness and resource hardening for the StepCode MATLAB plotting plugin
> 门禁 / Gate: ALL PASS（85 项单元测试、17 项冒烟、8 项真实 MATLAB 专项、4 项残余探针 / 85 unit tests, 17 smoke checks, 8 real-MATLAB checks, 4 residual probes）

---

## 中文

### 发布内容

本版本累计完成 v1.0.6–v1.0.8 的规范化与加固，重点包括：

- **数据正确性**：修复单系列 CSV 被截断为空白图、JSON 多维矩阵被展平、heatmap/surf 行数误限等问题。
- **进程与协议稳定性**：一次性超时改为终止整个 MATLAB 进程树；严格校验 JSON-RPC envelope；合法 notification 不再回复。
- **结果可信度**：单图与批量绘图强制校验产物新鲜度，拒绝陈旧文件；SVG 校验拒绝 HTML 伪文件。
- **资源治理**：一次性与会话输出实施字节上限；超大会话结果在读取前拒绝；图片读回限制并发与等待队列；修复信号量许可泄漏。
- **并发安全**：同名并发绘图自动分配 `-2/-3`；脚本名增加随机后缀，避免同毫秒碰撞。
- **测试基础设施**：fake MATLAB 补齐 cancel 与 `.run` 认领契约；新增真实 MATLAB 优化专项脚本。

### 验证结果

| 检查 | 结果 |
| --- | --- |
| 单元测试 | 85/85 通过 |
| fake MATLAB 冒烟 | 17/17 通过 |
| 真实 MATLAB 优化专项 | 8/8 通过 |
| 12 类复杂仿真抽样 | 12/12 通过 |
| 残余审计探针 | 4/4 通过 |
| 子代理交叉验证 | 3 路全部 PASS |

真实 MATLAB 环境：Windows + MATLAB R2026a Update 5，116 个工具箱。

### 升级方式

已添加插件市场的用户：

```text
/plugin marketplace add Neriah-Ado/stepfun-code-plugins
/plugin install step-matlab-plot
```

也可以下载 `step-matlab-plot-1.0.8.zip`，在 StepCode 客户端通过 **Plugins → New → Import plugin** 导入。

### 已知限制

- 本轮未执行长期 soak、跨操作系统或其他 MATLAB 版本验证。
- 性能数字依赖当前 Windows 主机与 MATLAB R2026a Update 5，不作为跨平台 SLA。
- 插件通过 stdio MCP 运行，安全边界是启动它的 StepCode 宿主进程；不要在不可信工作区启用。

## English

This release accumulates the v1.0.6–v1.0.8 normalization and hardening work:

- Correct CSV vector and JSON matrix handling; decouple heatmap/surf matrix rows from series limits.
- Kill the full MATLAB process tree on one-shot timeout; enforce JSON-RPC envelope validation and notification semantics.
- Reject stale outputs in single and batch plotting; reject HTML masquerading as SVG.
- Bound one-shot and session output, cap session result reads, limit concurrent figure reads, and fix semaphore permit leaks.
- Reserve names for concurrent same-name plots and randomize script names to avoid same-millisecond collisions.
- Align the fake MATLAB daemon with cancel and `.run` claim contracts.

Validation: **85/85 unit tests, 17/17 fake smoke checks, 8/8 real-MATLAB optimization checks, 12/12 simulation samples, 4/4 residual probes, and 3 passing sub-agent cross-reviews**.

Upgrade via `/plugin install step-matlab-plot` after adding `Neriah-Ado/stepfun-code-plugins`, or import `step-matlab-plot-1.0.8.zip` through **Plugins → New → Import plugin**.

Limitations: no long soak, cross-OS or other MATLAB-version validation was performed. Performance numbers are specific to Windows and MATLAB R2026a Update 5. The stdio MCP server inherits the trust boundary of its StepCode host.

---

*标签 / Tag: `step-matlab-plot-v1.0.8` · 提交 / Commit: `72b149dd3461162eb9fa79845fbb5a5185c295ee`*
