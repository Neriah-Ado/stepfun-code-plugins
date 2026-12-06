# step-db-insight v1.3.4 — macOS libpq 指引 / macOS libpq Guidance

> 发布日期 / Date: 2026-12-06（tag `step-db-insight-v1.3.4`）
> 范围 / Scope: macOS PostgreSQL 客户端安装与连接串注入 / PostgreSQL client setup and connection-string injection on macOS

---

## 中文

### 发布内容

- 凭据缺失指引增加 macOS/Linux 的 `export DATABASE_URL=...` 示例。
- 明确 macOS 使用 `brew install libpq`，并分别说明 Apple Silicon 与 Intel 的 Homebrew `PATH` 前缀。
- README 增加 macOS 前置条件，连接串继续仅经环境变量注入，不进入 argv、源码或日志。

### 验证结果

| 检查 | 结果 |
| --- | --- |
| 插件规范门禁 | ALL PASS |
| 数据库安全回归 | 超长 SQL 拒绝、只读守卫等通过 |
| doctor 诊断 | step-db-insight MCP 握手通过 |

### 升级方式

```text
/plugin marketplace add Neriah-Ado/stepcode-plugins
/plugin install step-db-insight
```

macOS 配置示例：

```bash
brew install libpq
export PATH="/opt/homebrew/opt/libpq/bin:$PATH"
export DATABASE_URL="postgres://user:pass@host:5432/db"
```

Intel Mac 请将 Homebrew 前缀替换为 `/usr/local`。安装或更新插件后重启 Step Code。

## English

This release adds macOS/Linux environment-variable examples and explicit `libpq` setup instructions. Apple Silicon and Intel Homebrew prefixes are documented separately. `DATABASE_URL` remains environment-only and is never placed in command arguments, source code or logs.

Validation: **ALL PASS** for plugin gates and database safety regressions; the MCP server passes the diagnostics handshake.

Upgrade with `/plugin install step-db-insight`, restart Step Code, and verify the server with `/mcp`.

---

*标签 / Tag: `step-db-insight-v1.3.4`*
