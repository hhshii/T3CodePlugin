<p align="center">
  <img src="assets/icon.png" width="112" height="112" alt="T3CodePlugin icon">
</p>

<h1 align="center">T3CodePlugin</h1>

<p align="center">Minimalist real-time TPS monitoring for T3 Code Desktop.</p>

<p align="center">
  <strong>English</strong> · <a href="README.zh-CN.md" lang="zh-CN">简体中文</a>
</p>

<p align="center">
  T3 Code Desktop (macOS) · Node.js 20+ · React + Radix UI
</p>

## About

T3CodePlugin adds clean, native-feeling TPS monitoring to your installed T3 Code Desktop via **View → Use Custom Frontend…**. It taps T3 Code's native WebSocket RPC stream in read-only mode, leaving the backend, database, and app bundle untouched.

## Two Focused Modes

- **Thread Details curve (default).** Embeds a minimalist card directly inside T3 Code's scrollable Thread Details panel, showing live/final `tok/s` at the top, a smooth interactive TPS-over-time curve with hover crosshair & tooltip, TTFT, output tokens, and a dedicated settings icon button.
- **Model selector inline.** Shows a minimal live `tok/s` readout right beside T3 Code's model picker while generating, and hides itself completely when idle. Press `Option+T` (`Alt+T`) anytime to open settings.

## Highlights

- **Real-time curve + exact post-turn TPS.** Streams smooth time-series TPS buckets (`~` estimate while live) and switches to exact server-reported `turnTokenUsage.outputTokens` when a turn completes, with tool-execution pauses reflected cleanly on the curve.
- **Native theme and language sync.** Uses T3 Code's CSS variables for light, dark, and custom themes, and watches `<html lang>` to sync automatically with T3 Code's UI language (`en`, `zh`, `zh-TW`, `ja`, `ko`).
- **Tactile micro-interactions.** Built with React, Radix UI Popover, and Lucide icons, tuned with interruptible `cubic-bezier(0.23, 1, 0.32, 1)` motion, sliding segmented controls, GPU-composited status pulses, and `prefers-reduced-motion` support.

## Quick Start

1. Clone this repository, install build dependencies, and build into `dist/`:

```sh
git clone https://github.com/hhshii/T3CodePlugin.git
cd T3CodePlugin
npm install
npm run build
```

2. Open **T3 Code Desktop** and choose **View → Use Custom Frontend…**.
3. Enter the absolute path to the generated `dist` folder (for example, `/path/to/T3CodePlugin/dist`) or click **Browse…**.
4. Click **Trust and Use**.

To return to the stock UI at any time, choose **View → Restore Bundled Frontend**. After upgrading T3 Code Desktop, run `node scripts/build.mjs --clean` to re-extract the latest bundled client.

## Privacy

T3CodePlugin runs entirely locally inside your T3 Code Desktop window. It makes no external network requests, never writes to T3 Code's database or `.app` bundle, and stores only your model speed history and display preferences in browser `localStorage`.

## Development

```sh
# Run unit tests
npm test

# Run ingestion & rendering benchmark
npm run bench

# Watch src/ and rebuild dist/ automatically (T3 Code reloads on change)
npm run dev

# Re-extract bundled frontend from installed T3 Code app.asar
node scripts/build.mjs --clean
```

### Project Structure

- `src/core/plugin-host.js` — Shared WebSocket RPC tap, thread tracking, T3-synced i18n, and display mode persistence.
- `src/core/tps-engine.js` — Real-time & exact TPS, TTFT, tool-wait exclusion, and TPS time-series curve engine.
- `src/ui/` — React + Radix UI components (`ThreadDetailsCard`, `TpsCurveChart`, `ModelInlineBadge`, `SettingsPopover`).
- `scripts/build.mjs` — ASAR extractor + esbuild bundler and HTML injector.
- `test/` — Unit tests for the plugin host and TPS engine.

## Feedback

For bug reports or ideas, open an issue on [GitHub Issues](https://github.com/hhshii/T3CodePlugin/issues).
