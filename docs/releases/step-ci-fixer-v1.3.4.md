# step-ci-fixer v1.3.4 — macOS 依赖指引 / macOS Dependency Guidance

> 发布日期 / Date: 2026-12-06（tag `step-ci-fixer-v1.3.4`）
> 范围 / Scope: GitHub CLI 在 macOS 上的安装与认证体验 / GitHub CLI installation and authentication experience on macOS

---

## 中文

### 发布内容

- `check_gh` 的缺失依赖指引明确 macOS 使用 `brew install gh`，并说明 Apple Silicon 与 Intel 均适用。
- 保留 Windows、Linux 现有安装路径和 `GITHUB_TOKEN` 认证方式。
- README 增加 macOS 安装与认证说明。

### 验证结果

| 检查 | 结果 |
| --- | --- |
| 插件规范门禁 | ALL PASS |
| MCP 协议回归 | 12/12 通过 |
| doctor 诊断 | step-ci-fixer MCP 握手通过 |

### 升级方式

```text
/plugin marketplace add Neriah-Ado/stepcode-plugins
/plugin install step-ci-fixer
```

macOS 首次使用前执行：

```bash
brew install gh
gh auth login
```

安装或更新插件后重启 Step Code，并用 `/mcp` 确认 MCP server 已加载。

## English

This release makes the macOS setup path explicit: install GitHub CLI with `brew install gh`, then authenticate with `gh auth login`. The guidance applies to both Apple Silicon and Intel Macs. Existing Windows/Linux installation paths and `GITHUB_TOKEN` authentication remain unchanged.

Validation: **ALL PASS** for plugin gates and optimization tests; the `step-ci-fixer` MCP server passes the diagnostics handshake.

Upgrade with `/plugin install step-ci-fixer`, restart Step Code, and verify the server with `/mcp`.

---

*标签 / Tag: `step-ci-fixer-v1.3.4`*
