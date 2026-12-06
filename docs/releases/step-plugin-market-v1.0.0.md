# step-plugin-market v1.0.0 — DSH Market 等价能力移植 / DSH Market Feature Port

> 发布日期 / Date: 2026-12-06（tag `step-plugin-market-v1.0.0`）
> 范围 / Scope: 将 DSH Market 的目录发现与管理能力移植为 Step Code 声明式 MCP 插件 / Port DSH Market discovery and management capabilities as a Step Code declarative MCP plugin
> 参考 / Reference: https://github.com/dsh-market/dsh-market（MIT）

---

## 中文

### 发布内容

本版本不复制 DSH 的 Cordis UI、loader 或 pnpm profile，而是按 Step Code 官方插件规范移植等价能力：

- **目录发现**：接入 14,000+ 社区条目，支持关键词、分类、分页搜索与详情。
- **兼容性门禁**：浅克隆 GitHub 仓库，检查 `step.plugin.json` 或 `.claude-plugin/plugin.json`；DSH/Cordis 包不会被误装为 Step Code 插件。
- **安装管理**：生成安装计划；从本地已配置市场安装/卸载，所有写操作默认 dry-run。
- **个人库**：收藏、分组、备注。
- **备份恢复**：导出插件清单与市场状态，不包含 API Key；恢复路径限制在备份目录内。
- **更新与诊断**：版本对比、已安装插件清单/资源/重复项诊断。
- **命令与技能**：`/find-plugin` 与 `plugin-market` skill。

### 性能设计

| 指标 | 实测 |
| --- | ---: |
| 真实目录大小 | 21.1 MB |
| 原始条目 | 14,730 |
| 规范化索引 | 约 14,600（去重、跳过非法名称） |
| JSON 解析 | 约 39 ms |
| 规范化 | 约 33 ms |
| 6 组关键词分页搜索 | 约 103 ms |
| MCP initialize | 约 38 ms |
| 首次真实目录搜索 | 约 988 ms |
| 缓存后搜索 | 约 4 ms |
| 磁盘缓存 | 约 14 MB |

实现采用流式响应读取、64 MB 硬上限、ETag/Last-Modified 条件请求、分页摘要、缓存复用和稀疏浅克隆，与仓库现有 MCP 插件保持同一资源边界。

### 验证结果

| 检查 | 结果 |
| --- | --- |
| 插件规范门禁 | ALL PASS |
| 插件市场单元测试 | 7/7 通过 |
| 现有优化回归 | 12/12 通过 |
| Python 单元测试 | 2/2 通过 |
| doctor 诊断 | 26 个插件、9 个 MCP Server 全部通过 |
| 三平台 CI | Ubuntu / Windows / macOS |

### 升级方式

```text
/plugin marketplace add Neriah-Ado/stepcode-plugins
/plugin install step-plugin-market
```

安装后重启 Step Code，执行 `/mcp` 确认 `step-plugin-market` 已加载。

### 已知限制

- 社区目录主要面向 DSH/Cordis，目录收录不等于 Step Code 兼容。
- 未移植 DSH 的 Web UI、评论 iframe、主题系统和宿主重启能力；这些依赖 DSH 专属运行时。
- AI 搜索未直接调用模型 API，由 Step Code 模型通过 `/find-plugin` 技能按需发起搜索与筛选。
- 安装写操作只读取本地市场 source，不执行目录中的任意安装命令。

## English

This release ports the equivalent discovery and management capabilities of DSH Market into the Step Code declarative plugin model. It does not copy DSH's Cordis UI, loader or pnpm profile.

Highlights:

- Search and paginate a 14,000+ community catalog with category filters and details.
- Gate compatibility by sparse-cloning GitHub repositories and checking for Step Code manifests.
- Generate install plans and install/uninstall from configured local marketplaces with dry-run defaults.
- Favorites, groups, notes, backup/restore, update checks and diagnostics.
- `/find-plugin` command and `plugin-market` skill.

Measured on the real 21.1 MB catalog: about **39 ms parse**, **33 ms normalization**, **103 ms for six paginated searches**, **38 ms MCP initialize**, **988 ms first live search**, **4 ms cached search**, and a **14 MB disk cache**.

Validation: **ALL PASS** for plugin gates, **7/7** market tests, **12/12** optimization tests, **2/2** Python tests, and **26 plugins / 9 MCP servers** passing diagnostics. Ubuntu, Windows and macOS CI are included.

Upgrade with `/plugin install step-plugin-market`, restart Step Code, and verify with `/mcp`.

Limitations: the community catalog primarily targets DSH/Cordis; inclusion does not imply Step Code compatibility. DSH-specific Web UI, comments, themes and host restart behavior were not ported. Install operations only read local marketplace sources and never execute arbitrary catalog install commands.

---

*标签 / Tag: `step-plugin-market-v1.0.0`*
