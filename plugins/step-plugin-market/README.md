# step-plugin-market — Step Code 插件市场

移植 [dsh-market](https://github.com/dsh-market/dsh-market) 的目录发现与管理理念，但遵循 Step Code 官方声明式插件规范：不依赖 DSH 的 Cordis loader、Web UI 或 pnpm profile。

## 能力

| 工具 | 说明 |
| --- | --- |
| `catalog_search` | 搜索 14,000+ DSH 社区条目，支持分类、分页和关键词 |
| `plugin_detail` | 查看来源、描述、能力披露和 Step Code 兼容性 |
| `compatibility_check` | 浅克隆仓库并检查 Step Code 清单，默认 dry-run |
| `install_plan` | 生成 Step Code 安装命令，不执行安装 |
| `marketplace_install` / `marketplace_uninstall` | 从本地市场安装或卸载，默认 dry-run |
| `list_installed` / `diagnostics` | 已安装插件、MCP 声明、资源与重复项诊断 |
| `favorite_set` / `group_set` / `note_set` / `library_list` | 收藏、分组、备注 |
| `backup_create` / `backup_restore` | 备份恢复市场状态，不包含凭据 |
| `updates_check` | 对比已安装版本与目录版本 |

## 安装

```text
/plugin marketplace add Neriah-Ado/stepcode-plugins
/plugin install step-plugin-market
```

安装后重启 Step Code，并执行 `/mcp` 确认 `step-plugin-market` 已加载。

## 使用

```text
/find-plugin docker
```

或直接调用 MCP：

```json
{"query":"docker","limit":10}
```

## 性能设计

- 目录响应流式读取，64 MB 硬上限。
- ETag/Last-Modified 条件请求；304 时复用已验证缓存。
- 搜索分页，默认 20 条、最多 100 条，只返回摘要。
- 兼容性检查使用 `git clone --depth 1 --filter=blob:none --sparse`，完成后立即清理临时目录。
- 状态文件原子写入，权限 `0600`；备份限制 2 MB。

## 安全边界

- 社区目录是第三方数据，不构成背书。
- DSH 插件不等于 Step Code 插件；安装前必须验证仓库内存在 `step.plugin.json` 或 `.claude-plugin/plugin.json`。
- 不执行目录中的任意 `install` 命令，不把 DSH/Cordis 包直接复制进 Step Code 插件目录。
- 安装、卸载、恢复、联网克隆默认 dry-run，只有 `confirm === true` 才执行。
- 收藏、分组、备注和备份不写入 API Key；备份路径必须位于插件市场备份目录内。
- 仓库 `subpath`、安装源与备份路径均做真实路径 containment 校验，拒绝路径穿越和越界符号链接。
- MCP server 走 stdio JSON-RPC，安全边界是启动它的 Step Code 宿主进程。

## 环境变量

| 变量 | 默认 | 作用 |
| --- | --- | --- |
| `STEP_PLUGIN_MARKET_CATALOG_URL` | `https://awesome-dsh-plugin.com/plugins.json` | 目录地址 |
| `STEP_PLUGIN_MARKET_PLUGINS_DIR` | `~/.stepcode/plugins` | 已安装插件目录 |
| `STEP_PLUGIN_MARKET_PROJECT_DIR` | — | 项目插件目录 |
| `STEP_PLUGIN_MARKET_MARKETPLACES` | 全局与项目市场目录 | 本地市场根，Windows 使用分号分隔 |
| `STEPCODE_STORAGE_ROOT_DIR` | `~/.stepcode` | Step Code 状态根目录 |

## 许可证

AGPL-3.0-only。功能设计参考 MIT 许可的 dsh-market；未复制其 UI 或 DSH 专属运行时源码。
