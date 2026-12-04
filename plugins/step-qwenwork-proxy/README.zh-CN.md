<p align="center">
  <img src="assets/logo.png" width="96" height="96" alt="Step QwenWork Proxy 标识">
</p>

<h1 align="center">Step QwenWork Proxy</h1>

<p align="center">
  通过 <a href="https://github.com/router-for-me/CLIProxyAPI">EasyCLIProxyAPI</a>
  为 <a href="https://github.com/stepfun-ai/Step-Code">Step Code</a> 提供带客户端前缀的 QwenWork 模型别名
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Step%20Code-plugin-111111" alt="Step Code plugin">
  <img src="https://img.shields.io/badge/EasyCLIProxyAPI-local%20only-4f46e5" alt="EasyCLIProxyAPI local only">
  <img src="https://img.shields.io/badge/license-AGPL--3.0--only-blue" alt="AGPL-3.0-only license">
</p>

<p align="center">
  <a href="README.md">English</a> · <a href="README.zh-CN.md">简体中文</a>
</p>

Step QwenWork Proxy 通过 Step Code MCP server 暴露与 OMC QwenWork Alias Router 相同的 14 个 `qwenwork--*` 别名。插件把每个别名映射到真实 `qwenwork/<model>` 源模型，再转发到本机 EasyCLIProxyAPI。

插件不监听网络端口，不保存 OAuth 凭据，也不绕过 QwenWork 认证，只复用现有 EasyCLIProxyAPI QwenWork provider。

## MCP 工具

| 工具 | 用途 |
| --- | --- |
| `qwenwork_models` | 列出 14 个别名及源模型 |
| `qwenwork_status` | 检查 EasyCLIProxyAPI 连通性和别名可见性 |
| `qwenwork_chat` | 使用别名转发非流式对话请求 |

## 环境要求

- 支持声明式插件和 MCP 的 Step Code。
- Node.js 20+。
- 已运行且配置有效 QwenWork OAuth provider 的 EasyCLIProxyAPI。
- 在环境中设置 `EASYCLIPROXYAPI_API_KEY`。

可选环境变量：

```bash
EASYCLIPROXYAPI_BASE_URL=http://127.0.0.1:8317/v1
EASYCLIPROXYAPI_TIMEOUT_MS=120000
```

## 安装

```bash
/plugin marketplace add Neriah-Ado/stepcode-plugins
/plugin install step-qwenwork-proxy
```

随后在启动 Step Code 的环境中配置 `EASYCLIPROXYAPI_API_KEY`。

## 试用手令

在新会话中输入：

```text
/qwenwork 使用 qwenwork--flash 回复：插件验证成功
```

预期结果：MCP 工具返回 QwenWork 模型回答，并给出请求别名和源模型摘要。

## 别名格式

| 别名 | 源模型 |
| --- | --- |
| `qwenwork--flash` | `qwenwork/flash` |
| `qwenwork--pro` | `qwenwork/pro` |
| `qwenwork--glm-5.3` | `qwenwork/glm-5.3` |
| `qwenwork--step-5-preview` | `qwenwork/step-5-preview` |

完整目录可通过 `qwenwork_models` 查询。

## 安全边界

- MCP server 使用 stdio JSON-RPC，不监听 TCP。
- API Key 仅从环境变量读取。
- 不记录请求头、令牌或凭据文件。
- 工具调用不代表可以超出 EasyCLIProxyAPI 或 QwenWork 账号的权限与额度。

## 许可证

[AGPL-3.0-only](../../LICENSE)
