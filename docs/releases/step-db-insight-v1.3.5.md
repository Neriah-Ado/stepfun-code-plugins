# step-db-insight v1.3.5 — 只读边界加固 / Read-only Boundary Hardening

> 发布日期 / Date: 2026-12-10（tag `step-db-insight-v1.3.5`）
> 范围 / Scope: PostgreSQL 只读守卫与凭据解析 / PostgreSQL read-only guards and credential parsing

---

## 中文

### 发布内容

- 只读守卫拒绝 `nextval`、`setval`、`pg_read_file`、`pg_terminate_backend`、`set_config` 等副作用或宿主文件访问函数。
- 只读查询通过 `PGOPTIONS=-c default_transaction_read_only=on` 增加数据库会话级保护。
- `DATABASE_URL` 中非法百分号编码返回明确凭据错误，不再抛出未处理 `URIError`。
- 受控写入、标识符白名单与连接串环境变量注入语义保持不变。

### 验证结果

| 检查 | 结果 |
| --- | --- |
| 插件规范门禁 | ALL PASS |
| 安全回归测试 | 10/10 通过 |
| doctor 诊断 | step-db-insight MCP 握手通过 |

### 升级方式

```text
/plugin marketplace add Neriah-Ado/stepcode-plugins
/plugin install step-db-insight
```

安装或更新后重启 Step Code。只读账号仍应是最终安全边界。

## English

This patch blocks side-effecting or host-file-access PostgreSQL functions in read-only mode and enables `default_transaction_read_only` for read-only sessions. Malformed percent encoding in `DATABASE_URL` now returns a clear credential error instead of an uncaught `URIError`. Controlled writes, identifier allow-lists and environment-only credential injection remain unchanged.

Validation: **ALL PASS** for plugin gates, **10/10** security regressions, and the MCP diagnostics handshake passes.

Upgrade with `/plugin install step-db-insight`, restart Step Code, and continue using a read-only database role as the final boundary.

---

*标签 / Tag: `step-db-insight-v1.3.5`*
