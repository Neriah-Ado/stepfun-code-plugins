# CHANGELOG

## [1.0.2] - 2026-12-06

### 修复

- 上游响应改为流式读取并在 2 MB 字节上限处主动取消；MCP 请求校验与通知语义规范化。

## [1.0.1] - 2026-12-06

### 修复

- 完成 Step Code 声明式插件规范、安全边界与文档兼容性复核。

本插件遵循语义化版本。

## [1.0.0] - 2026-12-05

### Added

- 新增 `qwenwork_models`、`qwenwork_status`、`qwenwork_chat` MCP 工具。
- 支持 14 个 `qwenwork--*` 别名到 `qwenwork/<model>` 的直接映射。
- 通过本机 EasyCLIProxyAPI 转发非流式对话请求。
- 密钥仅从 `EASYCLIPROXYAPI_API_KEY` 读取。

### Verification

- Node 单元测试 5/5 通过。
- MCP initialize、tools/list 和 tools/call 冒烟通过。
- EasyCLIProxyAPI  status 显示 14/14 个别名可见。
- `qwenwork--flash` 真实最小请求返回 HTTP 200。
