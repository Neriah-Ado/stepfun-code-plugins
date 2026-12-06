# step-sec-scan v1.3.4 — 跨平台临时目录 / Cross-platform Temporary Paths

> 发布日期 / Date: 2026-12-06（tag `step-sec-scan-v1.3.4`）
> 范围 / Scope: git 历史扫描临时文件路径兼容性 / Temporary-path compatibility for git history scans

---

## 中文

### 发布内容

- 将 `/audit` 命令与安全技能中的历史扫描输出路径从 `/tmp/history.diff` 统一改为 `.stepcode/tmp/history.diff`。
- 避免 macOS/Linux 与 Windows 路径语义差异导致的示例命令失效。
- 扫描范围、secret 脱敏和基线语义保持不变。

### 验证结果

| 检查 | 结果 |
| --- | --- |
| 插件规范门禁 | ALL PASS |
| 优化回归测试 | 12/12 通过 |
| doctor 诊断 | step-sec-scan MCP 握手通过 |

### 升级方式

```text
/plugin marketplace add Neriah-Ado/stepcode-plugins
/plugin install step-sec-scan
```

历史扫描前创建项目内临时目录：

```bash
mkdir -p .stepcode/tmp
git log -p --all > .stepcode/tmp/history.diff
```

安装或更新插件后重启 Step Code。

## English

This patch release moves the documented git history scan output from `/tmp/history.diff` to `.stepcode/tmp/history.diff`. The change makes examples consistent across macOS, Linux and Windows without altering scan scope, secret redaction or baseline behavior.

Validation: **ALL PASS** for plugin gates and optimization tests; the MCP server passes the diagnostics handshake.

Upgrade with `/plugin install step-sec-scan` and restart Step Code.

---

*标签 / Tag: `step-sec-scan-v1.3.4`*
