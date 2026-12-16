<p align="center">
  <img src="assets/icon.png" width="96" height="96" alt="T3CodePlugin" />
</p>

<h1 align="center">T3CodePlugin</h1>

<p align="center">适用于 T3 Code 桌面端的模块化自定义前端插件套件。</p>

<p align="center">
  <a href="README.md" lang="en">English</a> · <strong>简体中文</strong>
</p>

<p align="center">
  支持 T3 Code 桌面端（macOS） · Node.js 20+ · 零 npm 依赖
</p>

## 关于 T3CodePlugin

T3CodePlugin 通过 T3 Code 官方的 **View → Use Custom Frontend…** 入口，在本机已安装的官方前端之上叠加一层轻量插件宿主与可扩展模块。它仅以只读方式监听 T3 Code 的原生 WebSocket RPC 事件流，不修改后端服务、数据库或 `.app` 安装包。

## 内置一体化插件：T3 监控 (`src/plugins/monitor`)

TPS 监控与工具耗时分析已合并为单一 **T3 Monitor** 插件，内置 **设置（Settings）** 标签页，可随时动态开启或关闭任意功能模块及悬浮条显示项（设置自动保存在 `localStorage`）。

### TPS 监控模块

- **实时与精确 TPS**。流式吐字阶段按中英文差异实时估算输出速度（标有 `~` / 估算），轮次结束后自动切换为服务端上报的精确 `turnTokenUsage.outputTokens`。
- **首字耗时（TTFT）与纯解码速度**。等待首个 Token 期间实时计时（`TTFT 850ms…`），首字到达后锁定延迟，并同步展示扣除首字与工具等待后的纯解码速度。
- **排除工具等待时间**。自动合并重叠的工具执行区间（终端命令、文件修改、MCP 调用等），将模型纯生成速度（**纯生成速度**）与端到端整体吞吐（**总速度**）清晰分开。
- **模型速度历史**。跨会话按模型聚合平均 TPS、峰值 TPS、平均 TTFT、轮次数与累计输出 Token。

### 工具耗时分析模块

- **模型 / 工具 / 人工等待占比拆分**。自动合并并发工具区间，并把人工审批/输入等待（`approval_request`、`user_input_request`、`secret_request`）与工具本身耗时独立统计，一眼看清本轮慢在哪里。
- **并发执行瀑布时间轴**。按相对时间轴展示终端命令、文件修改、搜索、MCP/动态工具、子代理与审批请求的起止与并行重叠，标注并行节省时长、运行中状态、失败（含非零 `exitCode`）与拒绝状态。
- **慢工具与失败率排行**。支持按 **本轮 / 本会话 / 跨会话历史** 聚合工具调用次数、累计耗时、平均耗时、最慢单次与失败率。

### 内置设置与统一浮窗

- **模块动态开关**。在 **设置** 页中通过开关实时启停 **TPS 监控** 或 **工具耗时分析**；关闭模块会同步卸载其标签页、悬浮条分段、定时器与 RPC 监听，无多余开销。
- **悬浮条显示偏好**。可独立开关悬浮条中的 TTFT 与工具耗时摘要；支持拖拽定位、`Esc` 收起与 `Option+T`（`Alt+T`）一键显隐。
- **主题与多语言自动同步**。直接复用 T3 Code 的 CSS 变量，实时跟随浅色、深色及自定义配色主题；通过监听 `<html lang>` 自动跟随 T3 界面语言（支持简体中文、繁體中文、English、日本語、한국어），也支持在设置页手动切换。

## 快速上手

1. 克隆仓库并将自定义前端构建到 `dist/` 目录：

```sh
git clone https://github.com/hhshii/T3CodePlugin.git
cd T3CodePlugin
npm run build
```

2. 打开 **T3 Code 桌面端**，在菜单栏选择 **View → Use Custom Frontend…**。
3. 填入生成的 `dist` 目录绝对路径（例如 `/path/to/T3CodePlugin/dist`），或点击 **Browse…** 选择目录。
4. 点击 **Trust and Use** 即可生效。

随时可通过 **View → Restore Bundled Frontend** 一键恢复官方界面。升级 T3 Code 桌面端后，执行 `node scripts/build.mjs --clean` 即可重新提取最新版官方前端。

## 隐私与安全

T3CodePlugin 完全在你的本机 T3 Code 桌面窗口内运行，不发起任何外部网络请求，不改写 T3 Code 数据库或应用本体；模型速度历史、悬浮条位置和插件开关仅保存在本地 `localStorage` 中。

## 编写新插件

在 `src/plugins/<你的插件>/` 下新建目录并添加 `manifest.json`：

```json
{
  "id": "my-plugin",
  "name": "My Plugin",
  "version": "0.1.0",
  "description": "插件功能简介。",
  "styles": ["my-plugin.css"],
  "scripts": ["my-plugin.js"]
}
```

在脚本中通过 `globalThis.T3CodePlugin.registerPlugin({ id, name, setup(ctx) { ... } })` 注册插件。宿主层统一提供 `onRpcOutbound`、`onRpcInbound`、`onThreadChange`、`onLocaleChange`、`createTranslator`、`registerHudTab`、`registerPillSegment`、`requestHudRender` 与启停生命周期管理，`scripts/build.mjs` 会自动发现并注入 `src/plugins/` 下的所有插件。

## 本地开发

```sh
# 运行单元测试
npm test

# 监听 src/ 变动并自动重建 dist/（T3 Code 会自动热刷新）
npm run dev

# 从本机 T3 Code app.asar 重新提取官方前端
node scripts/build.mjs --clean
```

### 目录结构

- `src/core/plugin-host.js` — 公共插件宿主（WebSocket RPC 监听、线程追踪、语言同步、HUD 插槽注册与插件生命周期）。
- `src/core/plugin-hud.js` & `plugin-hud.css` — 统一悬浮胶囊与面板底座、多插件标签栏与开关样式。
- `src/plugins/monitor/` — 一体化 **T3 Monitor** 插件（`manifest.json`、`tps-engine.js`、`tool-profiler-engine.js`、`monitor-plugin.js`、`monitor-plugin.css`）。
- `scripts/build.mjs` — 零依赖 ASAR 解包与插件注入构建脚本，支持增量缓存与 watch 模式。
- `test/` — 插件宿主、TPS 引擎、工具耗时分析引擎与动态模块设置单元测试。

## 反馈与交流

如有问题或新插件建议，欢迎前往 [GitHub Issues](https://github.com/hhshii/T3CodePlugin/issues) 提出。
