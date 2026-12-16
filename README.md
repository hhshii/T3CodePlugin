# T3CodePlugin

A modular **T3 Code Custom Frontend plugin suite** — provides a shared plugin host (`WebSocket` RPC tap, active-thread tracking, enable/disable lifecycle) and pluggable modules under `src/plugins/`, built cleanly on top of your installed T3 Code desktop app without modifying T3 Code's backend, database, or app bundle.

## Built-in Plugins

### 1. TPS Monitor (`src/plugins/tps`)
- **Real-time TPS while streaming**: Intercepts T3 Code's WebSocket RPC stream (`orchestration.subscribeThread`), estimating live speed from `text-delta` chunks (CJK-aware) and live `tokenUsage` ticks (`~` / `est`).
- **Exact post-turn TPS**: Switches to exact `turnTokenUsage.outputTokens` when a turn completes.
- **Excludes tool wait time**: Merges overlapping tool execution intervals (`command_execution`, `file_change`, `mcp_tool_call`, etc.) and reports both pure generation TPS and wall-clock TPS.
- **TTFT (Time To First Token) & Decode Speed**: Measures time to first token live while waiting (`TTFT 850ms…`), locks it on first output, reports pure decode speed (excluding both TTFT and tool wait), and tracks per-model average TTFT.
- **Per-model speed history**: Aggregates average TPS, peak TPS, average TTFT, turns, and output tokens per model in `localStorage`.
- **Native theme & i18n integration**: Uses T3 Code's CSS variables (`--card`, `--popover`, `--foreground`, `--border`, `--font-mono`), automatically follows T3 Code's UI language (`<html lang>` with `en` / `zh` / `zh-TW` / `ja` / `ko` support and optional manual override), draggable floating pill, and `Option+T` (`Alt+T`) visibility toggle.

## Quick Start

```bash
# Build the custom frontend into ./dist (auto-extracts bundled UI from installed T3 Code)
npm run build
```

1. Open **T3 Code Desktop**.
2. Go to **View → Use Custom Frontend…**
3. Enter the absolute path to the built `dist` folder (e.g. `/path/to/T3CodePlugin/dist`) or click **Browse…**.
4. Click **Trust and Use** (restore anytime via **View → Restore Bundled Frontend**).

## Adding a New Plugin

Create a folder under `src/plugins/<your-plugin>/` containing a `manifest.json`:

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

Register in `my-plugin.js` via `globalThis.T3CodePlugin.registerPlugin({ id, name, setup(ctx) { ... } })`. `scripts/build.mjs` auto-discovers and injects every plugin manifest on `npm run build` / `npm run dev`.

## Development

```bash
# Run unit tests
npm test

# Watch src/ and auto-rebuild dist/ (T3 Code reloads automatically)
npm run dev

# Re-extract bundled frontend after upgrading T3 Code
node scripts/build.mjs --clean
```

## Project Structure

- `src/core/plugin-host.js` — Shared plugin host (single WebSocket RPC tap, thread navigation tracking, plugin registry & lifecycle).
- `src/plugins/tps/` — Built-in TPS Monitor plugin (`manifest.json`, `tps-engine.js`, `tps-plugin.js`, `tps-plugin.css`).
- `scripts/build.mjs` — Zero-dependency ASAR extractor & plugin injector with incremental caching and watch mode.
- `test/` — Unit tests for the plugin host and TPS engine.
