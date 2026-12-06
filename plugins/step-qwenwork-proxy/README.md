<p align="center">
  <img src="assets/logo.png" width="96" height="96" alt="Step QwenWork Proxy logo">
</p>

<h1 align="center">Step QwenWork Proxy</h1>

<p align="center">
  QwenWork client-prefixed model aliases for
  <a href="https://github.com/stepfun-ai/Step-Code">Step Code</a>
  through <a href="https://github.com/router-for-me/CLIProxyAPI">EasyCLIProxyAPI</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Step%20Code-plugin-111111" alt="Step Code plugin">
  <img src="https://img.shields.io/badge/EasyCLIProxyAPI-local%20only-4f46e5" alt="EasyCLIProxyAPI local only">
  <img src="https://img.shields.io/badge/license-AGPL--3.0--only-blue" alt="AGPL-3.0-only license">
</p>

<p align="center">
  <a href="README.md">English</a> · <a href="README.zh-CN.md">简体中文</a>
</p>

Step QwenWork Proxy exposes the same 14 `qwenwork--*` aliases as the OMC QwenWork Alias Router through a Step Code MCP server. It maps each alias to its real `qwenwork/<model>` source and forwards the request to a local EasyCLIProxyAPI instance.

The plugin does not start a network listener, store OAuth credentials, or bypass QwenWork authentication. It uses the existing EasyCLIProxyAPI QwenWork provider.

## Tools

| Tool | Purpose |
| --- | --- |
| `qwenwork_models` | List all 14 aliases and source models |
| `qwenwork_status` | Check EasyCLIProxyAPI connectivity and alias visibility |
| `qwenwork_chat` | Forward a non-streaming chat completion using an alias |

## Requirements

- Step Code with declarative plugin and MCP support.
- Node.js 20+.
- A running EasyCLIProxyAPI instance with an active QwenWork OAuth provider.
- `EASYCLIPROXYAPI_API_KEY` set to a valid local API key.

Optional environment variables:

```bash
EASYCLIPROXYAPI_BASE_URL=http://127.0.0.1:8317/v1
EASYCLIPROXYAPI_TIMEOUT_MS=120000
```

## Installation

```bash
/plugin marketplace add Neriah-Ado/stepcode-plugins
/plugin install step-qwenwork-proxy
```

Then set `EASYCLIPROXYAPI_API_KEY` in the environment that launches Step Code.

## Trial

In a new conversation:

```text
/qwenwork 使用 qwenwork--flash 回复：插件验证成功
```

Expected result: the MCP tool returns the QwenWork model response and a summary containing the requested alias and source model.

## Alias format

| Alias | Source model |
| --- | --- |
| `qwenwork--flash` | `qwenwork/flash` |
| `qwenwork--pro` | `qwenwork/pro` |
| `qwenwork--glm-5.3` | `qwenwork/glm-5.3` |
| `qwenwork--step-5-preview` | `qwenwork/step-5-preview` |

The full catalog is available from `qwenwork_models`.

## Security boundary

- The MCP server uses stdio JSON-RPC and does not listen on TCP.
- API keys are read only from environment variables.
- The server never logs request headers, tokens, or credential files.
- Tool calls do not grant permission to exceed the user's EasyCLIProxyAPI or QwenWork account limits.

## License

[AGPL-3.0-only](../../LICENSE)

## Step Code 兼容性

本插件遵循 Step Code 声明式插件规范：仅使用受支持的清单字段与资源目录，不依赖 `entry`、`hooks` 或 `lspServers`。安装后请在 Step Code 的插件管理中导入；外部依赖或凭据缺失时会给出明确指引。
