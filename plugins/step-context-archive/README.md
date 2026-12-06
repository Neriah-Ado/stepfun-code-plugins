# step-context-archive — 长会话上下文归档与召回

把已完成任务块的原文写进项目内的归档文件，对话里只保留一行带三点摘要的 `#STAMP` 索引；需要细节时按 stamp 取回全文。

## 它解决什么

长会话里真正吃掉窗口的，往往是**早期任务的大段细节**——报错堆栈、命令输出、被改动的完整代码。
这些内容：

- 当下不需要（当前任务用不到）；
- 但将来可能要引用（「上次那个报错的完整堆栈是什么」）；
- 全留在对话里会持续占用窗口。

本插件把它们**移出对话、写入文件**，并在原地留一行索引。于是窗口里承载的是
「有哪些历史块、各自讲什么、完成没完成」，而逐字原文按需取回。

## 使用

| 命令 | 作用 |
| --- | --- |
| `/archive` | 归档已完成任务块，产出 `#STAMP` 索引行并汇报完成状态 |
| `/recall <id>` | 按 stamp 取回归档原文 |

归档目录默认为项目内 `.stepcode/context-archive/`；`stamp-<id>.md` 的内容是该块**归档前的原文**。
索引行记录**项目相对路径**（跨机器/移动仓库仍可解析）；`<id>` 优先为 12 位小写十六进制
（无法计算哈希时退化为 `b` 前缀短 id）。

配套技能 `skills/context-archive/SKILL.md` 说明 `#STAMP` 语义、三点摘要协议与召回纪律。

### 工作机制

```text
/archive
  1. 挑出已完成、且细节当前不需要的任务块
  2. 每块生成三点摘要：目标 / 关键决策 / 是否完成
  3. 块原文 → .stepcode/context-archive/stamp-<id>.md
  4. 对话里留下索引行：
     #STAMP <id> → .stepcode/context-archive/stamp-<id>.md — 目标：…；关键决策：…；是否完成：…
  5. 明确汇报每个任务的完成状态（已完成 / 部分完成 / 未完成）

/recall <id>
  读取 stamp-<id>.md 原文 → 基于原文回答（而不是凭摘要或记忆复述）
```

设计原则：**摘要用于导航，原文用于引用**。摘要可能失真，一切以归档文件为准。

## 安装

```bash
# 把本集合添加为插件市场源
/plugin marketplace add Neriah-Ado/stepcode-plugins

# 安装本插件
/plugin install step-context-archive
```

## 验证

在仓库根目录运行：

```bash
node tests/validate.mjs
```

该门禁包含本插件的规则块、frontmatter、安全红线与状态一致性检查。

## 边界与限制

### 声明式实现

本目录只有清单 + 命令文本 + 技能提示词，**不包含可执行扩展代码**，因此不需要 `entry` 字段（Step Code 当前也只记录不加载 `entry`）。归档动作由模型使用宿主的读/写文件工具完成。

### 宿主加载状态

上游已修复声明式资源的装载通道（[`bda152e074`](https://github.com/stepfun-ai/Step-Code/commit/bda152e074)）：
已安装插件的 `skills/` 与 `commands/` 经 `resources_discover` 通道装载（会话内安装的插件在下一次资源重载时生效，项目插件根需项目 trust 门控）。
[`be4d5f4d81`](https://github.com/stepfun-ai/Step-Code/commit/be4d5f4d81) 把清单内联 stdio MCP server 的工作目录锚定到插件根（相对 `args` 由此可解析）。
**在 ≥ 2026-09-30 的 Step Code 构建上**，`/archive`、`/recall` 与技能会正常装载；更早的宿主（≤ v0.1.1）仍只交付 `mcpServers` 与 `provision`，Markdown 资源不会变成斜杠命令或技能（当时的实测与源码证据见 [PR #1 评论](https://github.com/Neriah-Ado/stepcode-plugins/pull/1#issuecomment-5848605757)）。

### 已知限制

- **依赖模型自觉执行**：声明式形态没有代码级强制，归档时机由模型判断；需要「到阈值自动触发」的场景请使用代码版参考实现。
- **摘要非事实**：摘要仅作导航，引用细节一律走 `/recall`。
- **归档不做压缩**：本插件只做「移出对话 + 索引 + 按需取回」，不改变归档文件内容本身。
- **参考实现**：[uos1231234/step-context-archive](https://github.com/uos1231234/step-context-archive) 是独立的 TypeScript 代码版扩展，提供按 token 阈值自动介入、压缩前自动接管归档、工具结果去重、stamp 自动写入与 `recall_by_stamp` 工具注册等能力。两者共享同一套 `#STAMP` 索引格式与三点摘要协议，可分别独立使用。

## 许可证

- **本仓库中的声明式内容**（`step.plugin.json` 清单、`commands/*.md` 命令文本、`skills/context-archive/SKILL.md` 技能提示词）：随本集合以 [AGPL-3.0-only](../../LICENSE) 分发。
- **参考实现**（TypeScript 代码版）：[uos1231234/step-context-archive](https://github.com/uos1231234/step-context-archive) 属独立项目，同样以 [AGPL-3.0-only](https://github.com/uos1231234/step-context-archive/blob/main/LICENSE) 授权（已于 `0e0ce9f` 切至 AGPL-3.0-only，与本集合口径一致）。本仓库**不包含**其任何代码或文本。

## Step Code 兼容性

本插件遵循 Step Code 声明式插件规范：仅使用受支持的清单字段与资源目录，不依赖 `entry`、`hooks` 或 `lspServers`。安装后请在 Step Code 的插件管理中导入；外部依赖或凭据缺失时会给出明确指引。
