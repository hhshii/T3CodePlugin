<p align="center">
  <img src="assets/icon.png" width="112" height="112" alt="T3HUD icon">
</p>

<h1 align="center">T3HUD</h1>

<p align="center">Minimalist HUD &amp; plugin kit for T3 Code Desktop.</p>

<p align="center">
  <strong>English</strong> · <a href="README.zh-CN.md" lang="zh-CN">简体中文</a>
</p>

<p align="center">
  T3 Code Desktop (macOS) · Vite+ · TypeScript · React + Radix UI
</p>

## About

T3HUD adds a clean, native-feeling HUD &amp; extensible plugin runtime to your installed T3 Code Desktop via **View → Use Custom Frontend…** (starting with real-time Decode TPS monitoring). It taps T3 Code's native WebSocket RPC stream in read-only mode, leaving the backend, database, and app bundle untouched.

## Two Focused Modes

- **Thread Details (default).** Embeds a minimalist card inside T3 Code's scrollable Thread Details panel, showing Decode `tok/s` with an animated ECG indicator, TTFT and cumulative output tokens, a 1-second quantized TPS curve with a dashed peak line and hover tooltip, and a dedicated settings popover.
- **Composer.** Places a compact live `tok/s` badge to the left of T3 Code's model selector (including independent Side Chat panes) so composer controls never shift horizontally, showing a subtle icon + `-` when idle for one-click settings access. Press `Option+T` (`Alt+T`) anytime to open settings.

## Highlights

- **Industry-standard Decode TPS + exact post-turn usage.** Measures generation speed excluding TTFT and tool-execution wait time across reasoning, assistant text, and tool call inputs while streaming, then locks onto server-reported `turnTokenUsage.outputTokens` when a turn finishes.
- **1-second quantized curve.** Renders a 100-second FIFO rolling curve updated cleanly once per second, with a dashed peak reference line and interactive crosshair tooltip.
- **Multi-instance thread isolation.** Tracks main chat and side chat threads independently via T3 Code's DOM focus keys and side-chat pane bindings.
- **Native theme & language sync.** Reuses T3 Code's CSS variables for light, dark, and custom themes, and watches `<html lang>` to follow T3 Code's language automatically (`en`, `zh`, `zh-TW`, `ja`, `ko`).

## Quick Start

1. Clone this repository, install dependencies, and build into `dist/`:

```sh
git clone https://github.com/hhshii/T3HUD.git
cd T3HUD
npm install
npm run build
```

2. Open **T3 Code Desktop** and choose **View → Use Custom Frontend…**.
3. Enter the absolute path to the generated `dist` folder (for example, `/path/to/T3HUD/dist`) or click **Browse…**.
4. Click **Trust and Use**.

To return to the stock UI at any time, choose **View → Restore Bundled Frontend**. After upgrading T3 Code Desktop, run `npm run build:clean` to re-extract the latest bundled client.

## Privacy

T3HUD runs entirely locally inside your T3 Code Desktop window. It makes no external network requests, never writes to T3 Code's database or `.app` bundle, and stores only your model speed history and display preferences in browser `localStorage`.

## Development

```sh
# Format & lint (Vite+ Oxfmt + Oxlint)
npm run check

# TypeScript type check
npm run typecheck

# Run unit tests (Vitest via Vite+)
npm test

# Run ingestion & rendering benchmark
npm run bench

# Watch src/ and rebuild dist/ automatically
npm run dev

# Re-extract bundled frontend from installed T3 Code app.asar
npm run build:clean
```

### Project Structure

- `src/core/plugin-host.ts` — Shared WebSocket RPC tap, thread tracking, T3-synced i18n, and display mode persistence.
- `src/core/tps-engine.ts` — Decode TPS, TTFT, tool-wait exclusion, 1-second FIFO time-series engine, and model leaderboard.
- `src/ui/` — React + TypeScript + Radix UI components (`App`, `ThreadDetailsCard`, `TpsCurveChart`, `ModelInlineBadge`, `SettingsPopover`, `EcgIcon`, `i18n`).
- `scripts/t3-asar-plugin.ts` & `vite.config.ts` — Vite+ build configuration, ASAR extractor, cache-busted HTML injector.
- `test/` — Vitest unit tests for the plugin host and TPS engine.

## Feedback

For bug reports or ideas, open an issue on [GitHub Issues](https://github.com/hhshii/T3HUD/issues).
