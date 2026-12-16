<p align="center">
  <img src="assets/icon.png" width="96" height="96" alt="T3CodePlugin" />
</p>

<h1 align="center">T3CodePlugin</h1>

<p align="center">A modular custom frontend plugin suite for T3 Code Desktop.</p>

<p align="center">
  <strong>English</strong> · <a href="README.zh-CN.md" lang="zh-CN">简体中文</a>
</p>

<p align="center">
  T3 Code Desktop (macOS) · Node.js 20+ · Zero npm dependencies
</p>

## About

T3CodePlugin layers a lightweight plugin host and pluggable UI modules on top of your installed T3 Code Desktop frontend via **View → Use Custom Frontend…**. It taps T3 Code's native WebSocket RPC stream in read-only mode, leaving the backend, database, and app bundle untouched.

## Built-in Plugin: T3 Monitor (`src/plugins/monitor`)

TPS Monitor and Tool Profiler are bundled into a single **T3 Monitor** plugin with an in-panel **Settings** tab so you can dynamically toggle each module and pill option on or off at runtime (persisted in `localStorage`).

### TPS Monitor Module

- **Live and exact TPS.** Streams real-time tokens/sec estimates (`~`) as text deltas arrive, then switches to exact server-reported `turnTokenUsage.outputTokens` as soon as a turn completes.
- **TTFT and decode speed.** Tracks Time To First Token live while waiting (`TTFT 850ms…`), locks in first-token latency on output, and reports pure decode speed alongside generation speed.
- **Tool-wait exclusion.** Merges overlapping tool execution intervals (`command_execution`, `file_change`, `mcp_tool_call`, etc.) to separate pure model generation speed (**Gen Speed**) from end-to-end throughput (**Wall Speed**).
- **Per-model speed history.** Aggregates average TPS, peak TPS, average TTFT, turn counts, and total output tokens per model across sessions.

### Tool Profiler Module

- **Model vs. Tool vs. Human-Wait split.** Separates pure model time, tool execution wall time (merging parallel calls), and human approval/input wait time (`approval_request`, `user_input_request`, `secret_request`) into a stacked bar per turn.
- **Concurrent waterfall timeline.** Visualizes every shell command, file edit, search, MCP/dynamic tool, subagent, and approval prompt on a relative `0 → wall` timeline, highlighting running, failed (including non-zero `exitCode`), declined, and interrupted calls plus parallelism time saved.
- **Slowest tool rankings.** Aggregates call counts, total/average/max latency, and failure rate per tool across **Turn**, **Thread**, and persistent cross-session **History**.

### In-Panel Settings & Shared HUD

- **Dynamic module toggles.** Turn **TPS Monitor** or **Tool Profiler** on/off anytime inside the **Settings** tab—disabling a module unmounts its tabs, pill segment, timers, and RPC listeners cleanly with zero overhead.
- **Floating pill preferences.** Independently toggle TTFT and tool summary visibility in the floating pill, plus `Esc` to close and `Option+T` (`Alt+T`) to show/hide.
- **Native theme and language sync.** Reuses T3 Code's CSS variables to follow light, dark, and custom themes, and watches `<html lang>` to follow T3 Code's UI language (`en`, `zh`, `zh-TW`, `ja`, `ko`) with an optional manual override.

## Quick Start

1. Clone this repository and build the custom frontend into `dist/`:

```sh
git clone https://github.com/hhshii/T3CodePlugin.git
cd T3CodePlugin
npm run build
```

2. Open **T3 Code Desktop** and choose **View → Use Custom Frontend…**.
3. Enter the absolute path to the generated `dist` folder (for example, `/path/to/T3CodePlugin/dist`) or click **Browse…**.
4. Click **Trust and Use**.

To switch back to the stock UI at any time, choose **View → Restore Bundled Frontend**. After upgrading T3 Code Desktop, run `node scripts/build.mjs --clean` to re-extract the latest bundled client.

## Privacy

T3CodePlugin runs entirely locally inside your T3 Code Desktop window. It makes no external network requests, never writes to T3 Code's database or `.app` bundle, and stores only your model speed history, pill position, and plugin preferences in browser `localStorage`.

## Adding a Plugin

Create a directory under `src/plugins/<your-plugin>/` with a `manifest.json`:

```json
{
  "id": "my-plugin",
  "name": "My Plugin",
  "version": "0.1.0",
  "description": "What this plugin does.",
  "styles": ["my-plugin.css"],
  "scripts": ["my-plugin.js"]
}
```

Register your module via `globalThis.T3CodePlugin.registerPlugin({ id, name, setup(ctx) { ... } })`. The shared host provides `onRpcOutbound`, `onRpcInbound`, `onThreadChange`, `onLocaleChange`, `createTranslator`, `registerHudTab`, `registerPillSegment`, `requestHudRender`, and automatic lifecycle disposal. `scripts/build.mjs` auto-discovers every plugin manifest under `src/plugins/`.

## Development

```sh
# Run unit tests
npm test

# Watch src/ and rebuild dist/ automatically (T3 Code reloads on change)
npm run dev

# Re-extract bundled frontend from installed T3 Code app.asar
node scripts/build.mjs --clean
```

### Project Structure

- `src/core/plugin-host.js` — Shared plugin host (WebSocket RPC tap, thread tracking, T3-synced i18n, HUD slot registry, plugin lifecycle).
- `src/core/plugin-hud.js` & `plugin-hud.css` — Shared draggable HUD shell, pill segments, popover tabs, and toggle switch styles.
- `src/plugins/monitor/` — Unified **T3 Monitor** plugin (`manifest.json`, `tps-engine.js`, `tool-profiler-engine.js`, `monitor-plugin.js`, `monitor-plugin.css`).
- `scripts/build.mjs` — Zero-dependency ASAR extractor and plugin injector with incremental caching and watch mode.
- `test/` — Unit tests for the plugin host, TPS engine, Tool Profiler engine, and dynamic module settings.

## Feedback

For bug reports or plugin ideas, open an issue on [GitHub Issues](https://github.com/hhshii/T3CodePlugin/issues).
