<p align="center">
  <img src="assets/icon.png" width="112" height="112" alt="T3CodePlugin 图标">
</p>

<h1 align="center">T3CodePlugin</h1>

<p align="center">适用于 T3 Code 桌面端的极简实时 TPS 监控插件。</p>

<p align="center">
  <a href="README.md" lang="en">English</a> · <strong>简体中文</strong>
</p>

<p align="center">
  支持 T3 Code 桌面端（macOS） · Node.js 20+ · React + Radix UI
</p>

## 关于 T3CodePlugin

T3CodePlugin 通过 T3 Code 官方的 **View → Use Custom Frontend…** 入口，在本机已安装的官方前端之上叠加极简、原生的 TPS 监控视图。它仅以只读方式监听原生 WebSocket RPC 事件流，不修改后端服务、数据库或 `.app` 安装包。

## 两种专注模式

- **会话详情曲线（默认）**。原生嵌入 T3 Code 右侧「会话详情」滚动区域内部，顶部展示实时/最终 `tok/s` 与独立设置按钮，中间为可悬浮查看的 TPS 时间曲线（带十字准星与悬浮读数），底部精简展示 TTFT、输出 Token 与纯生成耗时。
- **模型选择旁**。仅在模型实时生成时，于输入框模型选择器旁显示极简的实时 `tok/s`，空闲时自动完全隐藏。任意界面按 `Option+T`（`Alt+T`）可随时打开设置面板。

## 核心特点

- **实时曲线 + 结束精确值**。流式阶段按时间桶平滑绘制实时 TPS 曲线（标有 `~`），轮次结束后自动切换为服务端精确上报的 `turnTokenUsage.outputTokens`，并在曲线上真实反映工具调用暂停。
- **主题与多语言自动同步**。复用 T3 Code CSS 变量实时适配浅色、深色与自定义主题；监听 `<html lang>` 自动跟随 T3 界面语言（支持简体中文、繁體中文、English、日本語、한국어）。
- **克制的交互与动效**。基于 React、Radix UI Popover 与 Lucide 图标构建，采用 `cubic-bezier(0.23, 1, 0.32, 1)` 可中断弹层动效、分段滑块、GPU 合成脉冲与 `prefers-reduced-motion` 支持。

## 快速上手

1. 克隆仓库、安装构建依赖并将自定义前端构建到 `dist/` 目录：

```sh
git clone https://github.com/hhshii/T3CodePlugin.git
cd T3CodePlugin
npm install
npm run build
```

2. 打开 **T3 Code 桌面端**，在菜单栏选择 **View → Use Custom Frontend…**。
3. 填入生成的 `dist` 目录绝对路径（例如 `/path/to/T3CodePlugin/dist`），或点击 **Browse…** 选择目录。
4. 点击 **Trust and Use** 即可生效。

随时可通过 **View → Restore Bundled Frontend** 一键恢复官方界面。升级 T3 Code 桌面端后，执行 `node scripts/build.mjs --clean` 即可重新提取最新版官方前端。

## 隐私与安全

T3CodePlugin 完全在你的本机 T3 Code 桌面窗口内运行，不发起任何外部网络请求，不改写 T3 Code 数据库或应用本体；模型速度历史和展示偏好仅保存在本地 `localStorage` 中。

## 本地开发

```sh
# 运行单元测试
npm test

# 运行性能基准测试
npm run bench

# 监听 src/ 变动并自动重建 dist/（T3 Code 会自动热刷新）
npm run dev

# 从本机 T3 Code app.asar 重新提取官方前端
node scripts/build.mjs --clean
```

### 目录结构

- `src/core/plugin-host.js` — 公共 WebSocket RPC 监听、线程追踪、语言同步与展示模式持久化。
- `src/core/tps-engine.js` — 实时与精确 TPS、TTFT、工具耗时排除及 TPS 时间序列曲线引擎。
- `src/ui/` — React + Radix UI 组件（`ThreadDetailsCard`、`TpsCurveChart`、`ModelInlineBadge`、`SettingsPopover`）。
- `scripts/build.mjs` — ASAR 解包 + esbuild 打包与 HTML 注入脚本。
- `test/` — 插件宿主与 TPS 引擎单元测试。

## 反馈与交流

如有问题或新功能建议，欢迎前往 [GitHub Issues](https://github.com/hhshii/T3CodePlugin/issues) 提出。
