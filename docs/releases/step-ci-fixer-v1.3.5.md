# step-ci-fixer v1.3.5 — PR 评论输出有界化 / Bounded PR Comment Output

> 发布日期 / Date: 2026-12-10（tag `step-ci-fixer-v1.3.5`）
> 范围 / Scope: PR 评论读取的上下文与资源边界 / Context and resource bounds for PR comment reads

---

## 中文

### 发布内容

- PR 评论的结构化结果与文本结果统一受字节预算约束，默认 8 KB，可配置范围 1–64 KB。
- 单条评论正文最多保留 1000 字符，一次最多返回 100 条，并返回 `totalCount` 与 `truncated`。
- 日志抓取、失败分类、工作流重跑和 push 确认语义保持不变。

### 验证结果

| 检查 | 结果 |
| --- | --- |
| 插件规范门禁 | ALL PASS |
| 安全回归测试 | 10/10 通过 |
| doctor 诊断 | step-ci-fixer MCP 握手通过 |

### 升级方式

```text
/plugin marketplace add Neriah-Ado/stepcode-plugins
/plugin install step-ci-fixer
```

安装或更新后重启 Step Code。

## English

This patch bounds both structured and rendered PR comment output. The default budget is 8 KB with a configurable 1–64 KB range; individual bodies are capped at 1000 characters and at most 100 comments are returned, with `totalCount` and `truncated` metadata. Log retrieval, failure classification, workflow rerun and push-confirmation behavior remain unchanged.

Validation: **ALL PASS** for plugin gates, **10/10** security regressions, and the MCP diagnostics handshake passes.

Upgrade with `/plugin install step-ci-fixer` and restart Step Code.

---

*标签 / Tag: `step-ci-fixer-v1.3.5`*
