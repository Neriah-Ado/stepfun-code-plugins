# macOS 实机使用指南

本仓库的 25 个可安装插件均支持 macOS（Apple Silicon 与 Intel）。纯 Markdown 插件无需额外运行时；8 个 MCP 插件使用 Node.js stdio，不依赖操作系统专属 Shell。

## 1. 环境要求

- macOS 13 或更高版本。
- Node.js 20 或更高版本。
- Step Code 已安装并完成登录。
- 可选外部依赖：`gh`、Docker Desktop、PostgreSQL 客户端、MATLAB。

推荐使用 Homebrew 安装通用依赖：

```bash
brew install node gh libpq
```

如果使用 Docker：

```bash
brew install --cask docker
```

安装后启动 Docker Desktop，并确认：

```bash
node --version
gh --version
docker version
psql --version
```

## 2. 安装插件

在 Step Code 会话中执行：

```text
/plugin marketplace add Neriah-Ado/stepcode-plugins
/plugin install step-commit
/plugin install step-token-meter
/plugin install step-matlab-plot
```

安装或卸载包含 MCP 的插件后，**重启 Step Code**，然后执行：

```text
/mcp
```

确认对应 MCP server 已加载。若未加载，先检查 Node.js 是否在当前 Shell 的 `PATH` 中。

## 3. MATLAB 插件

`step-matlab-plot` 会自动发现以下位置中的 MATLAB：

```text
/Applications/MATLAB_R2024a.app
/Applications/MATLAB_R2024b.app
/Applications/MATLAB_R2025a.app
```

多个版本并存时默认选择版本号最高者。也可以显式指定：

```bash
export MATLAB_MATE_BIN="/Applications/MATLAB_R2024b.app/bin/matlab"
# 或
export MATLAB_MATE_ROOT="/Applications/MATLAB_R2024b.app"
```

Apple Silicon 注意事项：

- 使用 MathWorks 提供的原生 Apple Silicon 安装包；旧版本可能要求 Rosetta 2。
- 如果 MATLAB 在 Terminal 可以运行，但 Step Code 中不可用，优先检查 GUI 应用启动的 Step Code 是否继承了相同的 `PATH` 和环境变量。
- 会话模式会启动常驻 MATLAB daemon；不要将会话输出目录放在多用户共享目录。

## 4. 数据库插件

`step-db-insight` 需要 PostgreSQL 客户端和 `DATABASE_URL`：

```bash
brew install libpq
echo 'export PATH="/opt/homebrew/opt/libpq/bin:$PATH"' >> ~/.zshrc
export DATABASE_URL="postgres://user:pass@host:5432/db"
```

Intel Mac 的 Homebrew 前缀通常是 `/usr/local`，请按实际安装路径调整。连接串只注入当前会话，不要写入仓库或提交到 Git。

## 5. CI 插件

`step-ci-fixer` 使用 GitHub CLI：

```bash
brew install gh
gh auth login
```

也可使用 `GITHUB_TOKEN` 环境变量。插件不会把 Token 写入源码、日志或报告。

## 6. 实机诊断

在仓库根目录执行：

```bash
node scripts/doctor.mjs
```

该命令会：

1. 校验全部插件的 `step.plugin.json`、版本和资源路径。
2. 启动全部 MCP server，完成 `initialize` 与 `tools/list` 握手。
3. 输出平台、架构、Node 版本和每个 MCP server 的工具数量。
4. 任一清单或 MCP 握手失败时返回非零退出码。

需要机器可读输出时：

```bash
node scripts/doctor.mjs --json
```

## 7. 常见问题

### `node: command not found`

Step Code 的 GUI 启动环境可能没有继承 Terminal 的 `PATH`。将 Node.js 安装到稳定路径，并在 Step Code 启动环境中配置：

```bash
export PATH="/opt/homebrew/bin:$PATH"
```

Intel Mac 使用 `/usr/local/bin`。

### MCP server 已安装但未加载

安装或卸载 MCP 插件后必须重启 Step Code，再执行 `/mcp` 检查。

### MATLAB 自动发现失败

显式设置 `MATLAB_MATE_BIN`，并确认该路径存在且可执行。不要只设置 `MATLAB_MATE_ROOT` 到 `.app` 内部的 `bin` 目录。

### Docker context 指向远程主机

插件通过当前 Docker context 工作。请先执行 `docker context ls` 和 `docker context show` 确认目标主机，避免在错误环境执行写操作。

## 8. 官方参考

- [Step Code 安装要求](https://platform.stepfun.com/docs/zh/step-code/installation)
- [Step Code 插件规范](https://platform.stepfun.com/docs/zh/step-code/customization/plugins)
- [Step Code MCP 配置](https://platform.stepfun.com/docs/zh/step-code/customization/mcp)
