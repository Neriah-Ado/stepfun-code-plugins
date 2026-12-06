---
name: plugin-market
description: 发现、搜索、检查兼容性并管理 Step Code 插件；移植 DSH Market 的目录、收藏、分组、备份与诊断能力，安装写操作默认 dry-run。
---

# Plugin Market

## 目标

在不修改宿主插件加载器的前提下，为 Step Code 提供 DSH Market 的等价发现与管理能力。所有安装、卸载、恢复与联网克隆默认 `dry-run`，必须显式 `confirm=true`。

## 关键决策

- 目录来自 `https://awesome-dsh-plugin.com/plugins.json`，使用 ETag/Last-Modified 重新验证，失败时不把陈旧缓存冒充实时目录。
- 目录按需流式读取并设 64 MB 上限；搜索只返回摘要和分页，避免把 14,000+ 条目塞入上下文。
- DSH 插件不等于 Step Code 插件；安装前必须检查目标仓库是否存在 `step.plugin.json` 或 `.claude-plugin/plugin.json`。
- 收藏、分组、备注与备份位于 `~/.stepcode/plugin-market/`，不包含 API Key。
- 安装仅从本地已配置市场读取 source，不执行目录中任意 `install` 命令。

## 是否完成

- 目录搜索、详情、兼容性检查、安装计划、本地市场安装/卸载、已安装列表、收藏、分组、备注、备份恢复、更新检查、诊断。
- 性能：有界响应读取、分页搜索、缓存复用、浅克隆稀疏检出；与现有零依赖 Node MCP server 保持同一资源边界。

## 使用

1. 调用 `catalog_search`，例如 `{"query":"docker","limit":10}`。
2. 对候选插件调用 `plugin_detail` 和 `compatibility_check`。
3. 确认兼容后调用 `install_plan` 获取命令，或在已配置本地市场后用 `marketplace_install` 并显式确认。
4. 安装/卸载后重启 Step Code，执行 `/mcp` 验证。
