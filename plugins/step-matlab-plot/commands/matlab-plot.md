---
description: 用 MATLAB 画图、编写程序或自主仿真：生成图表并视觉验证，写入 .m 并打开编辑器，或执行仿真、采集输出并在确认后校验断言
argument-hint: [图形类型] [数据描述]
---

# /matlab-plot — MATLAB 出图命令

按以下步骤执行（详见 skill `matlab-plot`）。如果用户要求编写 MATLAB 程序而不是画图，直接跳到「用户要求编写 MATLAB 程序时」；如果要求仿真，跳到「用户要求自主仿真时」。

1. **探测环境**：调用 `matlab_env`。若 `available: false`，把返回的安装指引原样转达用户并停止，不要尝试其他画图路径。
2. **选型**：调用 `matlab_plot_types`，结合用户数据特征选图形类型：
   - 趋势/时序 → `line`；相关性 → `scatter`；分类对比 → `bar`/`barh`；分布 → `histogram`/`boxplot`；
   - 占比 → `pie`；构成趋势 → `area`；离散 → `stem`/`stairs`；带误差 → `errorbar`；
   - 跨数量级 → `loglog`/`semilogx`/`semilogy`；二元函数 → `surf`；矩阵 → `heatmap`。
   用户未指定类型时按上表默认推荐并说明理由。
3. **组 spec**：把用户数据整理成 spec（字段速查见 skill）。数据量大（>1 万点）时建议先写入 CSV 再用 `data.csv`。
4. **预览**：首次调用 `matlab_plot` 带 `dryRun: true`，把生成的 MATLAB 代码要点告诉用户；用户无异议再正式出图（去掉 dryRun）。
5. **视觉验证**：调用 `matlab_figure_read` 读回图片**亲眼检查**（轴范围、标签、图例、中文、配色），不达标则改 spec 重画。
6. **汇报**：给出图表绝对路径、格式、字节数、规格摘要。

## 用户要求编写 MATLAB 程序时

1. 生成完整 `.m` 代码并调用 `matlab_write_code`：`openEditor: true`、`run: false`。
2. 汇报程序文件路径、SHA-256 和代码要点，等待用户审阅。
3. 用户确认运行后，再调用 `matlab_write_code`：`run: true`、`confirm: true`。
4. 检查 `ok`、`phase`、`analyzerIssues` 和哈希校验结果；`preflight`/`runtime` 失败必须如实报告，不得只凭退出码宣称成功。

## 用户要求自主仿真时

1. 生成完整仿真脚本，明确 `outputs` 与 `checks`，先调用 `matlab_simulate` 获取 dry-run 预览。
2. 展示模型、脚本要点、输出变量和断言，等待用户确认执行。
3. 确认后调用 `matlab_simulate`：`confirm: true`。
4. 只有 `ok: true`、`phase: completed`、`checksEvaluated: true`、`allChecksPassed: true` 才报告成功；否则根据 `preflight`/`runtime`/`output`/`validation` 诊断修复并重新预览，最多 3 轮。
5. 每轮执行都必须重新确认，最终汇报文件路径、SHA-256、采集变量和逐条断言状态。

## 红线

- `matlab_run`（任意 MATLAB 代码）**不在绘图流程内**；用户明确要求执行自定义 MATLAB 代码时，先 dry-run 展示代码全文，用户确认后才可 `confirm: true`。`matlab_write_code` 默认只写入并打开编辑器，`run: true` 仍必须 `confirm: true`；`matlab_simulate` 默认 dry-run，每轮执行都必须 `confirm: true`。
- 不修改用户既有图表：同名自动追加 `-2` 后缀；用户要求覆盖时才传 `overwrite: true`。
- 输出目录默认 `<插件>/figures`，可用 `MATLAB_MATE_OUTDIR`（绝对路径）覆盖。

## 无 MATLAB 环境

设置 `MATLAB_MATE_FAKE=<插件>/server/fake-matlab.mjs` 后走测试缝（图片为占位图），用于流程演练与 CI 验收；真机出图需去掉该变量。
