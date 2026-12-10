# step-token-meter v1.3.3 — CSV 与遍历安全加固 / CSV and Traversal Hardening

> 发布日期 / Date: 2026-12-10（tag `step-token-meter-v1.3.3`）
> 范围 / Scope: CSV 导出、合并与会话文件遍历 / CSV export, merge and session traversal

---

## 中文

### 发布内容

- CSV 导出正确处理引号、逗号与换行，并中和 `=`、`+`、`-`、`@` 等电子表格公式前缀。
- 多机 CSV 合并支持带引号字段 round-trip，避免含逗号项目或模型名被错误拆分。
- 会话遍历跳过符号链接，并使用真实递归深度预算，防止越界读取和深层路径误判。
- 用量聚合、成本口径与纯本地零网络语义保持不变。

### 验证结果

| 检查 | 结果 |
| --- | --- |
| 插件规范门禁 | ALL PASS |
| 安全回归测试 | 10/10 通过 |
| doctor 诊断 | step-token-meter MCP 握手通过 |

### 升级方式

```text
/plugin marketplace add Neriah-Ado/stepcode-plugins
/plugin install step-token-meter
```

安装或更新后重启 Step Code。

## English

This patch hardens CSV export and merge behavior. Quoted commas, quotes and newlines round-trip correctly, spreadsheet formula prefixes are neutralized, and session traversal skips symlinks while using a true depth budget. Usage aggregation, cost estimates and local-only zero-network behavior remain unchanged.

Validation: **ALL PASS** for plugin gates, **10/10** security regressions, and the MCP diagnostics handshake passes.

Upgrade with `/plugin install step-token-meter` and restart Step Code.

---

*标签 / Tag: `step-token-meter-v1.3.3`*
