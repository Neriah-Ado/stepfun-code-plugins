# context-compaction v1.1.3 — 跨平台临时目录 / Cross-platform Temporary Paths

> 发布日期 / Date: 2026-12-06（tag `context-compaction-v1.1.3`）
> 范围 / Scope: macOS、Linux 与 Windows 的临时路径示例兼容性 / Temporary-path example compatibility across macOS, Linux and Windows

---

## 中文

### 发布内容

- 将 README 与技能文档中的 `/tmp/out.md`、`/tmp/out2.md` 示例统一改为项目内 `.stepcode/tmp/`。
- 避免 macOS/Linux 与 Windows 路径语义差异导致的示例命令失效。
- 同步更新清单版本、CHANGELOG、plugin.yaml 与 roadmap。

### 验证结果

| 检查 | 结果 |
| --- | --- |
| 插件规范门禁 | ALL PASS |
| 优化回归测试 | 12/12 通过 |
| Python 单元测试 | 2/2 通过 |
| MCP 实机诊断 | 25 个插件、8 个 MCP Server 全部通过 |

### 升级方式

```text
/plugin marketplace add Neriah-Ado/stepcode-plugins
/plugin install context-compaction
```

安装后重启 Step Code，并确认 `/compact` 命令可用。

## English

This patch release moves temporary output examples from `/tmp` to the project-local `.stepcode/tmp/` directory, making the documented commands consistent across macOS, Linux and Windows. Manifest, changelog, plugin metadata and roadmap were updated together.

Validation: **ALL PASS** for plugin gates, **12/12** optimization tests, **2/2** Python tests, and **25 plugins / 8 MCP servers** passing the diagnostics handshake.

Upgrade with `/plugin install context-compaction` after adding `Neriah-Ado/stepcode-plugins`, then restart Step Code.

---

*标签 / Tag: `context-compaction-v1.1.3`*
