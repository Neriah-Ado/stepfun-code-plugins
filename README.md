# stepcode-plugins — Step Code 第三方插件集合

[![License: AGPL-3.0-only](https://img.shields.io/badge/license-AGPL--3.0--only-blue.svg)](./LICENSE)
[![Step Code](https://img.shields.io/badge/Step%20Code-plugin%20collection-111111.svg)](https://github.com/stepfun-ai/Step-Code)

为 [Step Code](https://github.com/stepfun-ai/Step-Code)（阶跃星辰终端 AI Agent）提供 27 个可组合的插件：从提交、测试、CI 到容器、数据库、安全、文档、上下文压缩、MATLAB 绘图、许可合规与仓库认知。

> **语言策略**：对外文档统一使用简体中文，不提供 `README.en.md`。插件命令、技能提示词与目标用户均以中文为主；发布说明单独采用「中文 + English」双语，避免维护两套容易漂移的并列 README。英文读者可通过发布说明的 English 段与各插件的命令/工具表获取关键信息。

## 简介

全部插件为声明式形态：`step.plugin.json` 清单 + `commands/` `skills/` Markdown 资源；需要进程能力的插件附带零依赖 MCP server（stdio JSON-RPC）。各插件当前版本以下表为准；本轮已按 Step Code 客户端规范完成安全边界、异常兜底与元数据一致性复核。[context-compaction](./plugins/context-compaction) 与 [step-matlab-plot](./plugins/step-matlab-plot) 从独立仓库以完整历史并入，社区贡献的 [step-context-archive](./plugins/step-context-archive) 持续维护。

## 插件索引

| 插件 | 版本 | 一句话定位 | 命令 / 工具入口 |
| --- | --- | --- | --- |
| [step-commit](./plugins/step-commit) | ![v1.3.1](https://img.shields.io/badge/version-1.3.1-blue) | Git 提交工作流套件 | `/commit` · `/commit-push-pr` · `/changelog` · `/release-pr` |
| [step-test-guard](./plugins/step-test-guard) | ![v1.3.1](https://img.shields.io/badge/version-1.3.1-blue) | 测试守护循环 | `/test` · `/nightly-test` · `/bisect` · `/flaky` |
| [step-context-archive](./plugins/step-context-archive) | ![v1.0.1](https://img.shields.io/badge/version-1.0.1-blue) | 上下文归档与召回：`/archive` 把已完成任务块原文落盘、`/recall` 按 stamp 取回；对话只留三点摘要索引 | `/archive` · `/recall` |
| [context-compaction](./plugins/context-compaction) | ![v1.1.3](https://img.shields.io/badge/version-1.1.3-blue) | 上下文自动压缩：长会话生成结构化快照与机械压缩素材，新会话一句话续接 | `/compact` |
| [step-matlab-plot](./plugins/step-matlab-plot) | ![v1.2.0](https://img.shields.io/badge/version-1.2.0-blue) | MATLAB 绘图、程序编写与自主仿真：16 类图表、持久会话、视觉读回、Prompt 代码写入编辑器、仿真输出采集与断言校验 | `/matlab-plot` · MCP `matlab_plot` · `matlab_write_code` · `matlab_simulate` |
| [step-qwenwork-proxy](./plugins/step-qwenwork-proxy) | ![v1.0.2](https://img.shields.io/badge/version-1.0.2-blue) | 通过 EasyCLIProxyAPI 转发 14 个 QwenWork 客户端别名模型 | `/qwenwork` · MCP `qwenwork_chat` |
| [step-plugin-market](./plugins/step-plugin-market) | ![v1.0.1](https://img.shields.io/badge/version-1.0.1-blue) | Step Code 插件市场：发现、搜索、兼容性、安装管理、收藏分组、备份与诊断 | `/find-plugin` · MCP `catalog_search` |
| [step-token-meter](./plugins/step-token-meter) | ![v1.3.3](https://img.shields.io/badge/version-1.3.3-blue) | 本地 Token 用量统计：聚合与成本粗估、HTML 报告，纯本地零网络 | `/usage` · MCP `get_usage` |
| [step-docker-mate](./plugins/step-docker-mate) | ![v1.3.3](https://img.shields.io/badge/version-1.3.3-blue) | Docker/Compose 运维：MCP 查询/编排、崩溃归因、镜像瘦身，危险操作默认确认 | MCP `docker_ps` 等 · `/docker-health` |
| [step-ci-fixer](./plugins/step-ci-fixer) | ![v1.3.5](https://img.shields.io/badge/version-1.3.5-blue) | CI 失败修复：日志抓取、失败分类、重跑闭环，支持挂机与 PR 评论交互 | `/ci-fix` · `/ci-watch` |
| [step-fe-kit](./plugins/step-fe-kit) | ![v1.3.1](https://img.shields.io/badge/version-1.3.1-blue) | 前端套件：dev server 管理、视觉验证、一键发布 | `/dev` · `/publish` |
| [step-sec-scan](./plugins/step-sec-scan) | ![v1.3.5](https://img.shields.io/badge/version-1.3.5-blue) | 安全审计：secret 扫描 + 依赖漏洞、基线与 SBOM、CI 卡点 | `/audit` · MCP `scan_secrets` |
| [step-api-forge](./plugins/step-api-forge) | ![v1.3.4](https://img.shields.io/badge/version-1.3.4-blue) | OpenAPI 全链路：校验、TS/Python 客户端、mock、文档页、breaking diff | `/api-forge` · MCP `validate_spec` |
| [step-db-insight](./plugins/step-db-insight) | ![v1.3.5](https://img.shields.io/badge/version-1.3.5-blue) | 数据库只读助手：schema 浏览、EXPLAIN 解读、受控写入 | `/db-insight` · MCP `read_query` |
| [step-doc-gen](./plugins/step-doc-gen) | ![v1.3.1](https://img.shields.io/badge/version-1.3.1-blue) | 文档生成：README、API 参考、中文排版、站点骨架、一致性守护 | `/readme` · `/api-docs` · `/i18n-docs` · `/site-scaffold` · `/doc-guard` |
| [step-cron-recipes](./plugins/step-cron-recipes) | ![v1.3.1](https://img.shields.io/badge/version-1.3.1-blue) | 定时任务模板库：6 模板 + 向导 + 变量系统 + 社区规范 | `/cron-recipe init` |
| [step-marketplace-cc](./plugins/step-marketplace-cc) | ![v1.3.0](https://img.shields.io/badge/version-1.3.0-blue) | Claude Code 插件市场桥：兼容性检查/修补/收录目录 | 兼容性检查 · `catalog.json` |
| [step-shell-safety](./plugins/step-shell-safety) | ![v1.0.1](https://img.shields.io/badge/version-1.0.1-blue) | Shell 命令安全预检：副作用解释与风险分级、更安全替代、项目风险白名单 | `/shell-check` · `/risk-baseline` |
| [step-env-vault](./plugins/step-env-vault) | ![v1.0.1](https://img.shields.io/badge/version-1.0.1-blue) | .env 管理：缺漏对比（值脱敏）、生成可入库的 `.env.example` | `/env-diff` · `/env-example` |
| [step-log-lens](./plugins/step-log-lens) | ![v1.0.1](https://img.shields.io/badge/version-1.0.1-blue) | 日志透视：错误聚类与时间线、截断喂模型、报告落盘、凭据脱敏 | `/log-analyze` · `/log-tail` |
| [step-regex-lab](./plugins/step-regex-lab) | ![v1.0.1](https://img.shields.io/badge/version-1.0.1-blue) | 正则实验台：逐段解释、正反用例表、ReDoS 风险检测、样例归纳 | `/regex-check` · `/regex-gen` |
| [step-license-guard](./plugins/step-license-guard) | ![v1.0.1](https://img.shields.io/badge/version-1.0.1-blue) | 依赖许可合规：SPDX 分级审计、报告落盘、源文件 SPDX 头维护 | `/license-audit` · `/license-header` |
| [step-a11y-check](./plugins/step-a11y-check) | ![v1.0.1](https://img.shields.io/badge/version-1.0.1-blue) | 无障碍静态审计：七类反模式映射 WCAG、定点最小 diff 修复 | `/a11y-audit` · `/a11y-fix` |
| [step-workspace](./plugins/step-workspace) | ![v1.0.1](https://img.shields.io/badge/version-1.0.1-blue) | monorepo 视角：依赖闭包算受影响包、依赖图与环检测 | `/affected` · `/workspace-graph` |
| [step-todo-flow](./plugins/step-todo-flow) | ![v1.0.1](https://img.shields.io/badge/version-1.0.1-blue) | TODO 工作流：TODO.md 增删改查（写盘先 diff）、需求拆分带验收标准 | `/todo` · `/todo-plan` |
| [step-mock-data](./plugins/step-mock-data) | ![v1.0.1](https://img.shields.io/badge/version-1.0.1-blue) | 测试数据：按 schema 生成虚构数据、真实样例格式保持脱敏 | `/mock-data` · `/mask-data` |
| [step-repo-map](./plugins/step-repo-map) | ![v1.0.1](https://img.shields.io/badge/version-1.0.1-blue) | 仓库认知：目录树+职责+热点导图、新人上手路径（标注验证状态） | `/repo-map` · `/onboard` |

## 仓库结构（monorepo）

本仓库除 `plugins/` 下的声明式插件外，还以 git subtree 形式收纳了独立应用与主题（历史完整保留，来源仓库已归档）：

| 路径 | 来源仓库 | 说明 |
| --- | --- | --- |
| [plugins/](./plugins/) | — | 26 个可安装插件 + 1 个市场桥接工具（`step.plugin.json` + `commands/` + `skills/`） |
| [apps/stepfun-code-gui](./apps/stepfun-code-gui/) | `Neriah-Ado/stepfun-code-gui` | 子代理编排可视化面板（gateway + web，独立应用） |
| [apps/stepfun-usage-monitor](./apps/stepfun-usage-monitor/) | `Neriah-Ado/stepfun-usage-monitor` | 会话级 Token 实时速率监控（Electron 大屏，独立应用） |
| [themes/dsh-resident-theme](./themes/dsh-resident-theme/) | `Neriah-Ado/dsh-resident-theme` | DeepSeek Harness 红后主题插件（开屏动画/界面主题/品牌标识） |

`plugins/context-compaction` 与 `plugins/step-matlab-plot` 分别从同名独立仓库以 git subtree 完整并入，源仓库保留为归档记录。

子目录应用保持各自的构建与发布流程；GitHub Actions 只识别根目录 `.github/workflows/`。根目录已提供：

- `validate.yml`：插件规范、提交历史与 CHANGELOG 门禁；
- `apps.yml`：GUI、Token Monitor 与主题的测试；
- `release-usage-monitor.yml`：推送 `usage-monitor-v*` 标签时构建并发布 Token Monitor 桌面端。

子目录中的历史 workflow 仅作为来源记录，不再由 GitHub Actions 执行。

## 安装

```bash
# 在 Step Code 会话中，把本仓库添加为插件市场源
/plugin marketplace add Neriah-Ado/stepcode-plugins

# 安装具体插件
/plugin install step-commit
/plugin install context-compaction
/plugin install step-matlab-plot
```

也可以直接克隆本仓库后用本地路径安装：`/plugin marketplace add <本地路径>`。

安装或卸载包含 MCP 的插件后，需重启 Step Code，并用 `/mcp` 确认 server 已加载。macOS 安装、Homebrew 依赖、MATLAB App 自动发现与排障见 [macOS 实机使用指南](./docs/macos.md)。

## 验证

每个插件的可脚本化门禁检查集中在 `tests/validate.mjs`（清单规范、Conventional Commits 校验、安全规则存在性等），零依赖：

```bash
node tests/validate.mjs
node --test tests/optimization.test.mjs
node --test tests/plugin-market.test.mjs
node --test tests/security-hardening.test.mjs
python -m unittest discover -s tests -p "test_*.py"
node scripts/doctor.mjs
```

其中 `optimization.test.mjs` 覆盖 MCP 协议存活、token-meter 原型安全、数据库超长 SQL、代理流式超时与超大响应取消等回归场景；`plugin-market.test.mjs` 覆盖目录、状态、备份与本地安装；`security-hardening.test.mjs` 覆盖本次审计发现的路径穿越、符号链接逃逸、secret 漏报、CSV 注入、只读边界与输出预算问题；Python 测试覆盖上下文压缩的流式解析与输出边界；`doctor.mjs` 会校验全部清单并实际启动 9 个 MCP server 完成握手。六个门禁同时由 GitHub Actions 在 push / PR 时于 ubuntu、windows 与 macos 三平台运行（[`.github/workflows/validate.yml`](./.github/workflows/validate.yml)）。

## 安全边界（MCP）

9 个 MCP server（step-token-meter / step-docker-mate / step-ci-fixer / step-sec-scan / step-api-forge / step-db-insight / step-matlab-plot / step-qwenwork-proxy / step-plugin-market）均为 **stdio JSON-RPC、零第三方依赖**：

- **无认证、无审计日志**：stdio 继承宿主信任，安全边界就是启动它的 Step Code 进程；不要在不可信工作区安装/启用。
- **仅限本机**：不要将 stdio 桥接为网络/tcp 服务，也不要把这些 server 暴露到公网（它们没有监听端口，也按设计不打算有）。
- **工具调用 ≠ 用户授权**：危险操作（删容器、写库、push、生成并运行产物）必须由人类在宿主侧确认；插件里的 `confirm` 参数只是显式语义，不是权限系统。

## 发布说明

全部发布说明已同步发布到 [GitHub Releases](https://github.com/Neriah-Ado/stepcode-plugins/releases)；以下为文本源文件。

| 版本 | 主题 | 文档 |
| --- | --- | --- |
| v1.0.0 | MVP 全量首发 / Full MVP Launch | [v1.0.0](./docs/releases/v1.0.0.md) |
| v1.1.0 | 提交质量与生态扩展 / Quality & Ecosystem | [v1.1.0](./docs/releases/v1.1.0.md) |
| v1.2.0 | 自动化与可视化 / Automation & Visualization | [v1.2.0](./docs/releases/v1.2.0.md) |
| v1.3.0 | 深水区与收官 / Deep Water & Wrap-up | [v1.3.0](./docs/releases/v1.3.0.md) |
| v1.4.0 | 官方规格复核与安全加固 / Spec Audit & Security Hardening | [v1.4.0](./docs/releases/v1.4.0.md) |
| step-plugin-market v1.0.1 | 路径与符号链接安全加固 / Path and Symlink Hardening | [发布说明](./docs/releases/step-plugin-market-v1.0.1.md) |
| step-sec-scan v1.3.5 | 多密钥命中修复 / Multi-secret Detection Fix | [发布说明](./docs/releases/step-sec-scan-v1.3.5.md) |
| step-api-forge v1.3.4 | OpenAPI 容错修复 / OpenAPI Robustness Fixes | [发布说明](./docs/releases/step-api-forge-v1.3.4.md) |
| step-db-insight v1.3.5 | 只读边界加固 / Read-only Boundary Hardening | [发布说明](./docs/releases/step-db-insight-v1.3.5.md) |
| step-ci-fixer v1.3.5 | PR 评论输出有界化 / Bounded PR Comment Output | [发布说明](./docs/releases/step-ci-fixer-v1.3.5.md) |
| step-token-meter v1.3.3 | CSV 与遍历安全加固 / CSV and Traversal Hardening | [发布说明](./docs/releases/step-token-meter-v1.3.3.md) |
| step-context-archive v1.0.0 | 首个社区贡献插件发布 / First Community Plugin Release | [发布说明](./docs/releases/step-context-archive-v1.0.0.md) |
| step-matlab-plot v1.0.8 | 稳定性与资源治理加固 / Stability & Resource Hardening | [发布说明](./docs/releases/step-matlab-plot-v1.0.8.md) |
| step-qwenwork-proxy v1.0.0 | QwenWork 别名反代 / QwenWork Alias Proxy | [发布说明](./docs/releases/step-qwenwork-proxy-v1.0.0.md) |
| context-compaction v1.1.3 | 跨平台临时目录 / Cross-platform Temporary Paths | [发布说明](./docs/releases/context-compaction-v1.1.3.md) |
| step-ci-fixer v1.3.4 | macOS 依赖指引 / macOS Dependency Guidance | [发布说明](./docs/releases/step-ci-fixer-v1.3.4.md) |
| step-db-insight v1.3.4 | macOS libpq 指引 / macOS libpq Guidance | [发布说明](./docs/releases/step-db-insight-v1.3.4.md) |
| step-matlab-plot v1.0.10 | macOS 适配 / macOS Support | [发布说明](./docs/releases/step-matlab-plot-v1.0.10.md) |
| step-sec-scan v1.3.4 | 跨平台临时目录 / Cross-platform Temporary Paths | [发布说明](./docs/releases/step-sec-scan-v1.3.4.md) |
| step-plugin-market v1.0.0 | DSH Market 等价能力移植 / DSH Market Feature Port | [发布说明](./docs/releases/step-plugin-market-v1.0.0.md) |
| 社区贡献与维护 | 自 PR #1 合并起 / From PR #1 Merge Onward（滚动更新） | [发布说明](./docs/releases/community-merge.md) |
| 第二批插件 v1.0.0 | 10 个新插件批量发布 / Second Batch: 10 New Plugins | [发布说明](./docs/releases/batch2-v1.0.0.md) |

## 文档约定

- **对外文档**：本 README、各插件 `README.md`、插件 `CHANGELOG.md` 与 `docs/releases/`；只描述用户可见能力与边界。
- **内部规范**：开发流程、版本门禁与任务编号见 [AGENTS.md](./AGENTS.md)，不进入对外文档。
- **文档规范**：[DOCS-STYLE](https://github.com/Neriah-Ado/Neriah-Ado/blob/main/docs/DOCS-STYLE.md)。

## 许可证

[AGPL-3.0-only](./LICENSE) · © 2026 Neriah-Ado

子目录 `plugins/context-compaction/` 保留其 AGPL-3.0 / MIT 双许可文件；`plugins/step-matlab-plot/` 保留其 MIT 许可与 NOTICE。各子目录许可证优先适用于对应代码。
