# Changelog

## [1.1.3] - 2026-12-06

### 修复

- 临时目录示例改为项目内 .stepcode/tmp，兼容 macOS/Linux/Windows。

## [1.1.2] - 2026-12-06

### 修复

- 压缩脚本增加输入、消息数和输出上限，工具输出仅规范化有界前缀以降低内存峰值。

## [1.1.1] - 2026-12-06

### 修复

- 完成 Step Code 声明式插件规范、安全边界与文档兼容性复核。

本文件记录 stepfun-code-context-compaction 插件的所有版本变更。格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循 [SemVer](https://semver.org/lang/zh-CN/)。

## [1.1.0] - 2026-10-23

### 新增

- **并入通用版 `context-compaction-skill`** 作为 `skill/` 子目录（subtree merge，保留完整 git 历史），便于在同一仓库内对照 Step Code 专向插件与通用 Agent 技能实现
- 仓库名统一为 `stepfun-code-context-compaction`，符合 StepFun 项目命名规范

### 变更

- 仓库由 `step-code-context-compaction` 更名为 `stepfun-code-context-compaction`（GitHub 自动重定向旧 URL）

## [1.0.0] - 2026-09-27

### 新增

- **Step Code 专向适配版**（源自通用版 [context-compaction-skill](https://github.com/Neriah-Ado/context-compaction-skill) v1.0.1，工程结构参照 stepfun-usage-monitor 的 ZCode 插件方案）
- 插件化布局：`step.plugin.json` 清单（skills/commands 声明，依据 Step Code 插件加载器源码规则）+ `.step-plugin/marketplace.json`（本仓库即市场 `compaction-marketplace`）+ `.claude-plugin/marketplace.json` 双市场兼容
- 快照路径适配 Step Code 项目资源目录：`.stepcode/context-snapshot.md`
- 新增 `/compact` 斜杠命令（手动触发压缩，可选参数指定侧重）
- SKILL.md 新增 Step Code 能力边界说明：无 hooks / entry 仅记录不加载，自动触发依赖技能元数据每轮注入
- StepFun 模型窗口阈值表（step-2-16k 至 Step 3.7 Flash，2026-09 核实）+ 未列出模型保守规则
- 机械压缩脚本 `compress_session.py`（JSONL/纯文本双格式，标准库零依赖）
- 合规校验脚本 `tests/validate_plugin.py`（清单 schema / 双市场一致 / SKILL 规则 / 专有引用残留检查）
