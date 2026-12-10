# step-api-forge v1.3.4 — OpenAPI 容错修复 / OpenAPI Robustness Fixes

> 发布日期 / Date: 2026-12-10（tag `step-api-forge-v1.3.4`）
> 范围 / Scope: mock 生成与畸形规格校验 / Mock generation and malformed-spec validation

---

## 中文

### 发布内容

- OpenAPI `default` 与通配响应码在 express/MSW mock 中回退为 HTTP 200，避免生成不可运行代码。
- 畸形 `paths`、path item、operation、`parameters` 与 `responses` 容器返回结构化校验错误，不再触发未处理迭代异常。
- 既有 path、参数名、`operationId`、响应码、URL、注释与 HTML 转义安全规则保持不变。

### 验证结果

| 检查 | 结果 |
| --- | --- |
| 插件规范门禁 | ALL PASS |
| 安全回归测试 | 10/10 通过 |
| doctor 诊断 | step-api-forge MCP 握手通过 |

### 升级方式

```text
/plugin marketplace add Neriah-Ado/stepcode-plugins
/plugin install step-api-forge
```

安装或更新后重启 Step Code。

## English

This patch makes mock generation valid for `default` and wildcard OpenAPI response codes by falling back to HTTP 200. Malformed path, operation, parameter and response containers now produce structured validation errors instead of uncaught iteration failures. Existing generator escaping and allow-list rules remain unchanged.

Validation: **ALL PASS** for plugin gates, **10/10** security regressions, and the MCP diagnostics handshake passes.

Upgrade with `/plugin install step-api-forge` and restart Step Code.

---

*标签 / Tag: `step-api-forge-v1.3.4`*
