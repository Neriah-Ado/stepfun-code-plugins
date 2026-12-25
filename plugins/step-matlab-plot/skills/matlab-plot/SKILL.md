---
name: matlab-plot
description: MATLAB 画图、程序编写与自主仿真方法论：结构化规格生成出版级图表、Prompt 代码写入 MATLAB 编辑器、仿真输出采集与断言校验、Code Analyzer 预检、确认后执行、结果与哈希校验。涉及 MATLAB 绘图、数据可视化、程序编写、仿真或 figures 目录管理时使用。
---

# matlab-plot — MATLAB 画图、程序编写与自主仿真方法论

工具：MCP server `step-matlab-plot`（matlab_env / matlab_plot_types / matlab_plot / matlab_plot_many / matlab_run / matlab_write_code / matlab_simulate / matlab_figure_ls / matlab_figure_read）。

## 危险操作确认（G3 红线）

<!-- DANGEROUS-OPS-START -->
```json
{
  "dangerous": ["matlab_run", "matlab_write_code(run=true)", "matlab_simulate(confirm=true)", "system(", "delete(", "eval("],
  "rule": "matlab_run 与 matlab_simulate 默认 dry-run；matlab_write_code 默认只写入并打开编辑器。任意 MATLAB 代码只有 confirm: true 才可执行，执行前必须人工审阅代码全文",
  "context": "matlab_plot 非 dryRun 时会落盘并执行由 spec 编译出的 MATLAB 脚本（spec 全数据化、无用户代码注入面）；matlab_write_code 用于 Prompt 生成程序，run=true 仍必须 confirm=true；matlab_simulate 每轮执行都必须 confirm=true，不得在循环里批量确认"
}
```
<!-- DANGEROUS-OPS-END -->

## Prompt 写程序流程（需求 → `.m` → 编辑器 → 预检/执行）

1. 把用户需求转成完整 MATLAB 脚本或函数代码；先用 `matlab_env` 确认 MATLAB 可用。
2. 调用 `matlab_write_code`，传 `code`、`name`、`openEditor: true`、`run: false`。工具把代码写入 `<outDir>/programs/<name>.m`，Windows 用 `winopen` 打开 MATLAB 编辑器，并返回路径、字节数和 SHA-256。
3. 向用户展示代码要点和文件路径，等待审阅。不要因为用户说“写代码”就自动执行。
4. 用户明确确认运行后，重新调用 `matlab_write_code`（同名默认生成 `-2`，避免覆盖已审阅版本），传 `run: true`、`confirm: true`。Code Analyzer 语法错误会在 `preflight` 阶段阻止执行；运行期错误返回 `runtime` 诊断。
5. 只有结果 `ok: true`、`phase: completed` 且哈希校验通过时才报告运行成功；`analyzerIssues` 非空要如实说明。用户程序始终走一次性 MATLAB 进程，不进入绘图持久会话。

## 自主仿真流程（需求 → 脚本 → 仿真 → 断言 → 最多 3 轮修复）

1. 先用 `matlab_env` 确认 MATLAB 可用；把用户需求转成完整仿真脚本，并明确需要采集的 `outputs` 与验证条件的 `checks`。
2. 调用 `matlab_simulate`，不传 `confirm`，获得 dry-run 预览。向用户展示模型、脚本要点、输出变量和断言，等待执行确认。
3. 用户确认后，以 `confirm: true` 调用 `matlab_simulate`。只有 `ok: true`、`phase: completed`、`allChecksPassed: true` 且哈希校验通过时才报告仿真成功。
4. 只有 `ok: true`、`phase: completed`、`checksEvaluated: true` 且 `allChecksPassed: true` 才报告仿真成功。若返回 `preflight`、`runtime`、`output` 或 `validation`，读取 `matlabError`、`identifier`、`errorLine`、`outputs` 与 `checks`，修复脚本或断言后重新预览并执行，最多 3 轮。
5. 每轮执行都必须重新传 `confirm: true`，不得批量确认。最终汇报仿真文件路径、SHA-256、采集变量、逐条断言状态和诊断信息。

## 标准流程（规格 → 出图 → 视觉验证）

1. `matlab_env` 确认 MATLAB 可用（版本/工具箱）；不可用时按返回的 guidance 安装或配置 `MATLAB_MATE_BIN`。
2. `matlab_plot_types` 查看 16 类图形与各自必需/可选字段，选型：
   - 趋势/时序 → line；相关性 → scatter；分类对比 → bar/barh；分布 → histogram/boxplot；
   - 占比 → pie；构成趋势 → area；离散信号 → stem/stairs；带误差 → errorbar；
   - 跨数量级 → loglog/semilogx/semilogy（仅数值 x）；二元函数 → surf；矩阵/混淆矩阵 → heatmap。
3. `matlab_plot` 传 spec（先 `dryRun: true` 审查生成的 .m 代码），成功后返回文件路径与字节数；结果里的 `warnings` 会列出被忽略的样式属性。多张图用 `matlab_plot_many`：`{ specs: [<spec>, ...], dryRun }`，单批 ≤ 20 张，批内同名自动追加 `-2`。
4. `matlab_figure_read` 读回图片**亲眼检查**：坐标轴范围、标签、图例、中文是否乱码、配色；不达标就改 spec 重画（同名会自动追加 `-2` 避免覆盖，或显式 `overwrite: true`）。
5. 汇报：图表文件路径 + 规格摘要 + 视觉检查结论。

## spec 速查

```jsonc
{
  "type": "line",                 // 16 类之一，见 matlab_plot_types
  "name": "figure",               // 图表名（白名单字符；自动防覆盖）
  "format": "png",                // png|jpg|svg|pdf|fig
  "data": {
    "x": [1, 2, 3],               // 可选；字符串数组=分类轴（log 族不支持）；缺省 1:n
    "y": [[1, 2, 3], [2, 4, 6]],  // 必需；一维=单系列，二维=多系列（行=系列）；长度须与 x 一致
    "err": [0.1, 0.1, 0.1],       // errorbar 必需；形状须与 y 一致
    "z": [[1, 2], [3, 4]],        // surf/heatmap 必需（矩阵）
    "groups": [[1, 2], [3, 4, 5]],  // boxplot 必需（各组长度可不同）
    "labels": ["A", "B"],         // pie/boxplot 可选标签；数量须与 y 长度/分组数一致
    "csv": "data/x.csv",          // 或 data.json；与内联数据二选一（此模式下不支持内联 x/err）
    "binCount": 20                // histogram 可选（正整数，编译为 NumBins）
  },
  "title": "标题", "xlabel": "x", "ylabel": "y", "zlabel": "z",  // zlabel 仅 surf 生效
  "legend": "auto",               // auto|none|字符串数组（数量须与系列数一致）
  "grid": true, "colormap": "parula", "colorbar": true,
  "series": [{ "name": "sin(t)", "color": [0.2, 0.4, 0.8], "lineStyle": "--" }],
  "style": { "lineWidth": 1.6, "markerSize": 36 },
  "size": { "width": 960, "height": 600 },
  "overwrite": false
}
```

`data.csv` / `data.json` 仅支持 line、scatter、bar/barh、histogram、area、pie、stem/stairs 和 log 族；errorbar、boxplot、surf、heatmap 必须使用内联数据。

## 样式属性支持矩阵

不同图形的句柄属性不同，生成期按矩阵分派；不支持的属性**忽略并在 `warnings` 告警**（不会报错）。`style.markerSize` 仅对 scatter 生效，用于其他图形会告警忽略：

| 图形族 | color 映射 | lineStyle | marker | lineWidth |
| --- | --- | --- | --- | --- |
| line/stem/stairs/errorbar/loglog/semilogx/semilogy | `Color` | ✅ | ✅ | ✅ |
| scatter | `MarkerFaceColor` | ❌ | ✅ | ✅ |
| bar/barh | `FaceColor` | ❌ | ❌ | ✅ |
| area | `FaceColor` | ✅ | ❌ | ✅ |
| histogram | `FaceColor` | ❌ | ❌ | ✅ |
| pie/boxplot/surf/heatmap | 整族不支持系列样式 | ❌ | ❌ | ❌ |

颜色：颜色名仅允许字母（red/blue/none…）或 `[r,g,b]`（0-1）——白名单是为堵住注入面，不是随意限制。

## 报错归因（与 classifyMatlabError 一致，含中文 MATLAB 报错）

| 症状 | 归因 | 处置 |
| --- | --- | --- |
| License checkout failed / 未许可 | 许可证缺失或未激活 | 激活 MATLAB；工具箱需对应 license |
| Undefined function 'xxx' / 无法识别 | 缺工具箱或函数名错误 | 安装 Toolbox 或换基础函数 |
| 矩阵维度不一致 / 参数无效 / 数目不足 | spec 数据维度不匹配 | x/y 等长；多系列用二维数组；surf 的 z 是矩阵 |
| Out of memory / 内存不足 | 数据量超限 | 降采样或走 data.csv（单系列上限 20 万点） |
| 无法打开/写入文件 | 输出目录或输入路径问题 | 检查 figures 目录权限与 data.csv 路径 |
| unrecognized option -batch / 不支持 | MATLAB 早于 R2019a | 已自动回退 `-nodisplay -r`；仍失败则升级 |

## 环境与输出

- 输出目录：`MATLAB_MATE_OUTDIR`（须绝对路径）覆盖，默认 `<插件目录>/figures`；脚本存于 `figures/.scripts/`，会话 spool 在 `figures/.session/`。
- **持久化会话**（默认 auto）：首个调用冷启动 MATLAB 常驻 daemon，其后作业经文件队列复用；连续多图用 `matlab_plot_many` 合并为一次执行。真机基准：3 图 4.1 s vs 一次性 61.5 s。需要旧行为时设 `MATLAB_MATE_SESSION=never`。
- 无 MATLAB 环境（CI/验收）：设 `MATLAB_MATE_FAKE=<插件目录>/server/fake-matlab.mjs` 走测试缝（含 daemon 协议模拟），端到端仍可验证（图片为占位图）。
- 中文 Windows 上 MATLAB 按 GBK 输出，exec 层已做 UTF-8→GBK 回退解码；图表内中文由 MATLAB 字体决定，缺字形时改用英文标签。
- 超时：默认 300 s（冷启动 20-90 s，会话模式下仅首次），`timeoutMs` 最大 600 s；长输出只回传尾部 200 行。
- **信任边界**：`figures/.session/`（queue/results/scripts）属本地信任边界——对该目录有写权限等同本机代码执行（daemon 会执行其中 job 代码）。多用户/不受信进程可写的输出目录请设 `MATLAB_MATE_SESSION=never`。
- **结果字段**：`mode`（session/oneshot）、`analyzer`（Code Analyzer 问题计数，执行前预检）、`bytes`（产物字节数）、`warnings`（被忽略的样式属性）。程序/仿真另有 `outputTruncated`；仿真另有 `checksEvaluated`，早期失败时不得把它当作“断言已执行”。

## 与视觉验证闭环

`matlab_figure_read` 对 png/jpg/svg 返回图片 content——画完必须读回检查，再交付；不要仅凭退出码 0 判定图表可用。
