# step-sec-scan v1.3.5 — 多密钥命中修复 / Multi-secret Detection Fix

> 发布日期 / Date: 2026-12-10（tag `step-sec-scan-v1.3.5`）
> 范围 / Scope: secret 扫描完整性与去重 / Secret scan completeness and deduplication

---

## 中文

### 发布内容

- 同一行出现多个不同 secret 时分别报告，不再只保留首个命中。
- 按文件、行号与稳定指纹去重，避免同一密钥被多条规则重复计数。
- 证据继续统一脱敏，扫描范围、严重度与测试路径降噪语义保持不变。

### 验证结果

| 检查 | 结果 |
| --- | --- |
| 插件规范门禁 | ALL PASS |
| 安全回归测试 | 10/10 通过 |
| doctor 诊断 | step-sec-scan MCP 握手通过 |

### 升级方式

```text
/plugin marketplace add Neriah-Ado/stepcode-plugins
/plugin install step-sec-scan
```

安装或更新后重启 Step Code。

## English

This patch fixes under-reporting when multiple distinct secrets appear on the same line. Findings are deduplicated by file, line and stable fingerprint, while evidence redaction, severity handling and noise-path behavior remain unchanged.

Validation: **ALL PASS** for plugin gates, **10/10** security regressions, and the MCP diagnostics handshake passes.

Upgrade with `/plugin install step-sec-scan` and restart Step Code.

---

*标签 / Tag: `step-sec-scan-v1.3.5`*
