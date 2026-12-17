<p align="center">
  <img src="assets/icon.png" width="112" height="112" alt="T3CodePlugin 图标">
</p>

<h1 align="center">T3CodePlugin</h1>

<p align="center">适用于 T3 Code 桌面端的极简实时 TPS 监控插件。</p>

<p align="center">
  <a href="README.md" lang="en">English</a> · <strong>简体中文</strong>
</p>

<p align="center">
  支持 T3 Code 桌面端（macOS） · Vite+ · TypeScript · React + Radix UI
</p>

## 关于 T3CodePlugin

T3CodePlugin 通过 T3 Code 官方的 **View → Use Custom Frontend…** 入口，在本机已安装的官方前端之上叠加极简、原生的 TPS 监控视图。它仅以只读方式监听原生 WebSocket RPC 事件流，不修改后端服务、数据库或 `.app` 安装包。

## 两种专注模式

- **会话详情（默认）**。原生嵌入 T3 Code 右侧「会话详情」滚动区域内部，顶部展示 Decode `tok/s`、心电图动态状态图标、首字耗时与累计输出 Token 及设置入口；下方为每秒更新一次的平滑 TPS 曲线（带虚线峰值参考线与悬浮十字准星读数）。
- **输入框**。在输入框模型选择器左侧展示紧凑的实时 `tok/s`（支持主聊与侧聊独立展示），空闲时显示极简图标 + `-` 方便一键打开设置，数字跳动时不影响右侧控件位置。任意界面按 `Option+T`（`Alt+T`）也可打开设置。

## 核心特点

- **行业标准 Decode TPS + 结束精确值**。扣除首字等待（TTFT）与工具执行耗时，流式阶段实时纳入思考内容、正文与工具入参估算；轮次结束后自动切换为服务端精确上报的 `turnTokenUsage.outputTokens`。
- **1 秒定型曲线**。100 点滑动窗口覆盖最近 100 秒，运行中按整秒边界更新，平滑展示速率波动、停顿回落与工具等待区间，配虚线峰值标记。
- **主聊 / 侧聊独立隔离**。基于 T3 Code 原生 DOM 线程焦点键与侧聊容器绑定，不同会话互不串数据。
- **主题与多语言自动同步**。复用 T3 Code CSS 变量实时适配浅色、深色与自定义主题；监听 `<html lang>` 自动跟随 T3 界面语言（支持简体中文、繁體中文、English、日本語、한국어）。

## 快速上手

1. 克隆仓库、安装依赖并将自定义前端构建到 `dist/` 目录：

```sh
git clone https://github.com/hhshii/T3CodePlugin.git
cd T3CodePlugin
npm install
npm run build
```

2. 打开 **T3 Code 桌面端**，在菜单栏选择 **View → Use Custom Frontend…**。
3. 填入生成的 `dist` 目录绝对路径（例如 `/path/to/T3CodePlugin/dist`），或点击 **Browse…** 选择目录。
4. 点击 **Trust and Use** 即可生效。

随时可通过 **View → Restore Bundled Frontend** 一键恢复官方界面。升级 T3 Code 桌面端后，执行 `npm run build:clean` 即可重新提取最新版官方前端。

## 隐私与安全

T3CodePlugin 完全在你的本机 T3 Code 桌面窗口内运行，不发起任何外部网络请求，不改写 T3 Code 数据库或应用本体；模型速度历史和展示偏好仅保存在本地 `localStorage` 中。

## 本地开发

```sh
# 格式化与代码检查（Vite+ Oxfmt + Oxlint）
npm run check

# TypeScript 类型检查
npm run typecheck

# 运行单元测试（Vite+ Vitest）
npm test

# 运行性能基准测试
npm run bench

# 监听 src/ 变动并自动重建 dist/
npm run dev

# 从本机 T3 Code app.asar 重新提取官方前端
npm run build:clean
```

### 目录结构

- `src/core/plugin-host.ts` — 公共 WebSocket RPC 监听、线程追踪、语言同步与展示模式持久化。
- `src/core/tps-engine.ts` — Decode TPS、TTFT、工具耗时排除、1 秒滑动曲线引擎与模型排行。
- `src/ui/` — React + TypeScript + Radix UI 组件（`App`、`ThreadDetailsCard`、`TpsCurveChart`、`ModelInlineBadge`、`SettingsPopover`、`EcgIcon`、`i18n`）。
- `scripts/t3-asar-plugin.ts` & `vite.config.ts` — Vite+ 构建配置、ASAR 解包与带缓存指纹的 HTML 注入插件。
- `test/` — 插件宿主与 TPS 引擎单元测试。

## 反馈与交流

如有问题或新功能建议，欢迎前往 [GitHub Issues](https://github.com/hhshii/T3CodePlugin/issues) 提出。
