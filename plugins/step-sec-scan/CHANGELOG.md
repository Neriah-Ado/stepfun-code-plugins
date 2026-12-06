# Changelog — step-sec-scan

## [1.3.4] - 2026-12-06

### 修复

- git 历史扫描临时文件改为项目内 .stepcode/tmp，避免硬编码 /tmp。

## [1.3.3] - 2026-12-06

### 修复

- 扫描器增加超时与 32 MB 输出上限；安全报告在最终输出边界再次脱敏；MCP 请求校验规范化。

## [1.3.2] - 2026-12-06

### 修复

- secret 扫描证据统一脱敏并仅返回稳定指纹，避免原始密钥进入会话、日志或报告。

遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/) 风格，版本号遵循 semver。

## [1.3.1] - 2026-10-22

### 安全

- secret 规则收紧与降噪修正：补齐 Slack/Stripe/OpenAI 风格前缀与 PGP 私钥块，generic key 值门槛 24→20；测试/示例/文档路径不再整体忽略，仅占位值忽略，非占位值降级为 low 并标注 noise；文档补充「历史扫描需显式传入 `git log -p --all` 输出」的实现范围说明。

## [1.3.0] - 2026-09-27

### 新增

- `upgrade_plan` 自动修复升级清单与 `ci_gate` CI 卡点

## [1.2.0] - 2026-09-27

### 新增

- 基线对比与 CycloneDX SBOM 生成

## [1.1.0] - 2026-09-27

### 新增

- pip-audit / cargo audit 解析接入

## [1.0.0] - 2026-09-27

### 新增

- sec-scan MCP server 与 `/audit` 审计工作流
