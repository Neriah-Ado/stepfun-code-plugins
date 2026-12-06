---
description: 在 Step Code 中查找并准备安装社区插件
---

# /find-plugin

1. 调用 `catalog_search` 搜索目录，只读取前 20 条摘要。
2. 对最相关的 1–3 个插件调用 `plugin_detail`。
3. 调用 `compatibility_check`（先 dry-run，用户确认后 `confirm=true`）验证仓库是否含 Step Code 清单。
4. 调用 `install_plan` 输出安装命令；不要执行目录中的 DSH `install` 字符串。
5. 若用户要求安装，使用已配置的本地市场并调用 `marketplace_install`，默认 dry-run，确认后才写入。
6. 安装或卸载后提醒重启 Step Code，并执行 `/mcp` 检查 MCP server。

结果卡片至少包含：插件名、来源仓库、功能说明、能力披露、兼容性结论、安装命令和风险提示。
