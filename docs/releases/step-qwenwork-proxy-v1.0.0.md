# step-qwenwork-proxy v1.0.0 — QwenWork 别名反代 / QwenWork Alias Proxy

> 发布日期 / Date: 2026-12-05（tag `step-qwenwork-proxy-v1.0.0`）
> 范围 / Scope: 通过 EasyCLIProxyAPI 将 14 个 QwenWork 客户端别名模型接入 Step Code / Expose 14 client-prefixed QwenWork model aliases to Step Code through EasyCLIProxyAPI
> 门禁 / Gate: 单元测试、MCP 握手、真实代理最小请求均通过 / Unit tests, MCP handshake, and live proxy smoke request passed

---

## 中文

### 发布内容

- 新增 `qwenwork_models`、`qwenwork_status`、`qwenwork_chat` 三个 MCP 工具。
- 提供与 OMC QwenWork Alias Router 一致的 14 个 `qwenwork--*` 别名。
- 别名直接映射到 `qwenwork/<model>`，由现有 QwenWork OAuth provider 执行。
- 支持非流式对话转发、请求超时、响应大小限制和上游错误分类。
- API Key 仅从 `EASYCLIPROXYAPI_API_KEY` 读取，不写入插件包。

### 验证结果

| 检查 | 结果 |
| --- | --- |
| Node 单元测试 | 5/5 通过 |
| MCP 握手与工具列表 | 通过 |
| EasyCLIProxyAPI 状态 | 14/14 个别名可见 |
| `qwenwork--flash` 真实请求 | HTTP 200，返回“StepCode插件验证成功” |
| 仓库门禁 | 新插件相关检查通过；仓库历史仍有 2 个既存提交格式失败 |

### 安装

```text
/plugin marketplace add Neriah-Ado/stepfun-code-plugins
/plugin install step-qwenwork-proxy
```

随后在启动 Step Code 的环境中配置 `EASYCLIPROXYAPI_API_KEY`。

### 已知限制

- 仅支持非流式对话。
- 需要本机 EasyCLIProxyAPI 已配置有效 QwenWork OAuth provider。
- 未改变 Step Code 的主模型路由；本插件通过 MCP 工具提供 QwenWork 调用能力。

## English

This release adds a stdio MCP reverse proxy for QwenWork model aliases:

- `qwenwork_models`, `qwenwork_status`, and `qwenwork_chat`.
- 14 `qwenwork--*` aliases matching the OMC QwenWork Alias Router.
- Direct alias-to-source mapping to `qwenwork/<model>`.
- Non-streaming chat forwarding with timeout, response-size limits, and safe upstream error classification.
- API keys are read only from `EASYCLIPROXYAPI_API_KEY`.

Validation: **5/5 unit tests, MCP handshake/tools-list passed, 14/14 aliases visible, and a live `qwenwork--flash` request returned HTTP 200**.

Install with `/plugin install step-qwenwork-proxy` after adding `Neriah-Ado/stepfun-code-plugins`.

Limitations: non-streaming only; requires an existing QwenWork OAuth provider in EasyCLIProxyAPI; does not replace Step Code's primary model router.

---

*标签 / Tag: `step-qwenwork-proxy-v1.0.0`*
