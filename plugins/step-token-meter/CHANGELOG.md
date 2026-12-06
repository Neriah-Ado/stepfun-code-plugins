# Changelog — step-token-meter

## [1.3.2] - 2026-12-06

### 修复

- 会话解析去除重复 JSON 解析，聚合改用 Map 防止原型污染；遍历增加文件数、深度和字节预算。

## [1.3.1] - 2026-12-06

### 修复

- 完成 Step Code 声明式插件规范、安全边界与文档兼容性复核。

遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/) 风格，版本号遵循 semver。

## [1.3.0] - 2026-09-27

### 新增

- 预算告警（ok/warn/exceed 三态）、多机数据合并、schema migration 适配层

## [1.2.0] - 2026-09-27

### 新增

- 本地 HTML 报告与 `/cron` 周报规则

## [1.1.0] - 2026-09-27

### 新增

- 零依赖 MCP server 化，提供 `get_usage` / `get_usage_by_model` 工具
- 清单注册 mcpServers 并新增 MCP 冒烟校验

## [1.0.0] - 2026-09-27

### 新增

- CSV 导出与容错解析层
- 实现 `/usage` 聚合与成本粗估命令
- 逆向会话存储格式并建立容错策略文档
