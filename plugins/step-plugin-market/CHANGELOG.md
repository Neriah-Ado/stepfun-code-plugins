# Changelog — step-plugin-market

## [1.0.0] - 2026-12-06

### 新增

- 移植 DSH Market 的目录发现、关键词/分类分页搜索、插件详情与能力披露。
- 增加 GitHub 仓库 Step Code 清单兼容性检查、安装计划、本地市场安装/卸载。
- 增加已安装插件诊断、收藏、分组、备注、备份恢复和更新检查。
- 目录读取设置 64 MB 上限，支持 ETag/Last-Modified 条件请求；搜索默认 20 条、最多 100 条。
- 所有安装、卸载、恢复和联网克隆默认 dry-run，严格 `confirm === true` 才执行。
- 提供 `/find-plugin` 命令与 `plugin-market` 技能。

### 安全

- 不执行社区目录中的任意安装命令，不将 DSH/Cordis 包直接复制到 Step Code 插件目录。
- 备份不包含凭据，恢复路径限制在市场备份目录内。
