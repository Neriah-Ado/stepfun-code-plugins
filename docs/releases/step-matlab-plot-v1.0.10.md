# step-matlab-plot v1.0.10 — macOS 适配 / macOS Support

> 发布日期 / Date: 2026-12-06（tag `step-matlab-plot-v1.0.10`）
> 范围 / Scope: macOS MATLAB 自动发现、Apple Silicon 说明与进程树清理 / macOS MATLAB discovery, Apple Silicon guidance and process-tree cleanup

---

## 中文

### 发布内容

- 自动发现 `/Applications/MATLAB_R*.app/bin/matlab`，多个 MATLAB 版本并存时按版本号从新到旧选择。
- 保留 `MATLAB_MATE_BIN` 与 `MATLAB_MATE_ROOT` 显式覆盖能力。
- macOS/Linux 会话 daemon 以独立进程组启动；停止会话时优先清理整个进程组，降低 MATLAB worker 遗留风险。
- 安装指引补充 macOS、Linux 路径，README 增加 Apple Silicon 与 Rosetta 2 说明。
- 新增 macOS App 发现与版本排序回归测试。

### 验证结果

| 检查 | 结果 |
| --- | --- |
| 插件规范门禁 | ALL PASS |
| 优化回归测试 | 12/12 通过 |
| MATLAB App 发现测试 | 通过 |
| doctor 诊断 | step-matlab-plot MCP 握手通过 |
| macOS CI | 由 `macos-latest` 执行三平台门禁 |

### 升级方式

```text
/plugin marketplace add Neriah-Ado/stepcode-plugins
/plugin install step-matlab-plot
```

macOS 通常无需额外配置；如需指定版本：

```bash
export MATLAB_MATE_BIN="/Applications/MATLAB_R2024b.app/bin/matlab"
```

安装或更新插件后重启 Step Code，并用 `/mcp` 确认 MCP server 已加载。

### 已知限制

- 当前提交环境为 Windows，macOS 真机 MATLAB 执行需在 macOS CI 或用户本机进一步验证。
- Apple Silicon 应使用 MathWorks 原生安装包；旧版本可能需要 Rosetta 2。
- 会话目录仍属于本地信任边界，不要放在多用户共享目录。

## English

This release adds automatic discovery of `/Applications/MATLAB_R*.app/bin/matlab`, newest-version-first selection, and explicit Apple Silicon/Rosetta guidance. On macOS/Linux, session daemons now run in a dedicated process group so stopping a session can clean up the full process tree.

Validation: **ALL PASS** for plugin gates, **12/12** optimization tests, MATLAB app discovery, and the MCP diagnostics handshake. The new `macos-latest` CI job runs the full three-platform gate.

Upgrade with `/plugin install step-matlab-plot`, restart Step Code, and verify with `/mcp`.

Limitations: the authoring environment is Windows; real macOS MATLAB execution still requires macOS CI or user-side validation. Session directories remain a local trust boundary and must not be shared with untrusted users.

---

*标签 / Tag: `step-matlab-plot-v1.0.10`*
