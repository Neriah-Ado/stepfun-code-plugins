# step-plugin-market v1.0.1 — 路径与符号链接安全加固 / Path and Symlink Hardening

> 发布日期 / Date: 2026-12-10（tag `step-plugin-market-v1.0.1`）
> 范围 / Scope: 仓库兼容性检查、本地市场安装与备份恢复的路径安全 / Path safety for repository checks, local installs and backup restore

---

## 中文

### 发布内容

- 兼容性检查在联网前拒绝仓库 `subpath` 路径穿越、绝对路径、Windows 盘符路径和非法 Git 引用。
- 本地市场安装使用真实路径 containment，拒绝逃逸市场目录的 source 与越界符号链接。
- 已安装插件诊断对 `skills`、`commands`、`agents`、`entry` 与 `mcpServers` 声明增加真实路径校验。
- 备份恢复限制真实路径、文件类型与 2 MB 大小上限，避免通过符号链接读取目录外文件。

### 验证结果

| 检查 | 结果 |
| --- | --- |
| 插件规范门禁 | ALL PASS |
| 插件市场单元测试 | 7/7 通过 |
| 安全回归测试 | 10/10 通过 |
| doctor 诊断 | 26 个插件、9 个 MCP Server 全部通过 |

### 升级方式

```text
/plugin marketplace add Neriah-Ado/stepcode-plugins
/plugin install step-plugin-market
```

安装或更新后重启 Step Code，并执行 `/mcp` 确认 `step-plugin-market` 已加载。

## English

This patch hardens path handling across repository compatibility checks, local marketplace installs, installed-plugin diagnostics and backup restore. Traversal paths, absolute paths, invalid Git refs and escaping symlinks are rejected before network or filesystem writes.

Validation: **ALL PASS** for plugin gates, **7/7** market tests, **10/10** security regressions, and **26 plugins / 9 MCP servers** passing diagnostics.

Upgrade with `/plugin install step-plugin-market`, restart Step Code, and verify with `/mcp`.

---

*标签 / Tag: `step-plugin-market-v1.0.1`*
