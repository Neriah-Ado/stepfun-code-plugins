# Changelog — step-api-forge

## [1.3.4] - 2026-12-10

### 修复

- OpenAPI `default` / 通配响应码在生成 express/MSW mock 时回退为 HTTP 200，避免产出不可运行代码。
- 畸形 `paths`、path item、operation、`parameters` 与 `responses` 容器返回结构化校验错误，不再抛出迭代异常。

## [1.3.3] - 2026-12-06

### 修复

- OpenAPI diff 参数比较改为 Map 索引，并增强 JSON-RPC 请求校验与异常隔离。

## [1.3.2] - 2026-12-06

### 修复

- 工具级异常兜底，畸形 OpenAPI 输入不再终止 MCP 进程。

遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/) 风格，版本号遵循 semver。

## [1.3.1] - 2026-10-22

### 安全

- 生成器对 OpenAPI 输入做白名单与转义：path 仅允许 URL 安全字符、path 参数名/operationId/响应码校验、`servers[].url` 以 JSON 字符串字面量输出、TS 注释与文档页 HTML 全量转义；恶意 spec 不再能注入可执行代码，合法 spec 输出不变。

## [1.3.0] - 2026-09-27

### 新增

- Python requests SDK 生成；反向生成走提示词辅助模式

## [1.2.0] - 2026-09-27

### 新增

- `diff_spec` breaking change 检测与兼容性摘要

## [1.1.0] - 2026-09-27

### 新增

- mock server 与文档页生成

## [1.0.0] - 2026-09-27

### 新增

- api-forge 校验与 TS 客户端生成
