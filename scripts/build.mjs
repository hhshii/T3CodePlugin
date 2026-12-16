#!/usr/bin/env node
/**
 * Builds the T3CodePlugin Custom Frontend directory (`dist/`) by extracting
 * the official bundled client from the installed T3 Code desktop app's
 * `app.asar` and injecting the core plugin host + every plugin discovered
 * under `src/plugins/<name>/manifest.json`.
 *
 * Usage:
 *   node scripts/build.mjs           # Build once (incremental if app.asar unchanged)
 *   node scripts/build.mjs --clean   # Force full re-extraction from app.asar
 *   node scripts/build.mjs --watch   # Watch src/ and auto-rebuild dist/
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, "..");
const SRC_DIR = path.join(PROJECT_ROOT, "src");
const CORE_DIR = path.join(SRC_DIR, "core");
const PLUGINS_DIR = path.join(SRC_DIR, "plugins");
const DIST_DIR = path.join(PROJECT_ROOT, "dist");
const PLUGIN_OUT_DIR = path.join(DIST_DIR, "t3-plugin");
const BASE_META_PATH = path.join(DIST_DIR, ".t3-base-meta.json");
const BASE_HTML_PATH = path.join(DIST_DIR, ".index.base.html");

const CORE_STYLES = ["plugin-hud.css"];
const CORE_SCRIPTS = ["plugin-host.js", "plugin-hud.js"];

function findT3Asar() {
  const candidates = [];
  if (process.env.T3_CODE_ASAR) {
    candidates.push(process.env.T3_CODE_ASAR);
  }
  if (process.env.T3_CODE_APP) {
    candidates.push(path.join(process.env.T3_CODE_APP, "Contents/Resources/app.asar"));
  }
  candidates.push(
    "/Applications/T3 Code (Beta).app/Contents/Resources/app.asar",
    "/Applications/T3 Code.app/Contents/Resources/app.asar",
    path.join(os.homedir(), "Applications/T3 Code (Beta).app/Contents/Resources/app.asar"),
    path.join(os.homedir(), "Applications/T3 Code.app/Contents/Resources/app.asar")
  );

  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) {
      return candidate;
    }
  }

  throw new Error(
    `Could not locate T3 Code app.asar. Checked:\n${candidates.map((c) => `  - ${c}`).join("\n")}\nSet T3_CODE_APP or T3_CODE_ASAR to specify the installed T3 Code path.`
  );
}

/**
 * Pure-JS ASAR reader (zero dependencies).
 * ASAR header format: Chromium Pickle wrapping header JSON string.
 */
function readAsarHeader(fd) {
  const preamble = Buffer.alloc(16);
  fs.readSync(fd, preamble, 0, 16, 0);
  const headerPickleSize = preamble.readUInt32LE(4);
  const headerStringLength = preamble.readUInt32LE(12);
  const headerBuf = Buffer.alloc(headerStringLength);
  fs.readSync(fd, headerBuf, 0, headerStringLength, 16);
  const header = JSON.parse(headerBuf.toString("utf8"));
  const dataOffset = 8 + headerPickleSize;
  return { header, dataOffset };
}

function getAsarNode(header, relPath) {
  let node = header;
  for (const segment of relPath.split("/").filter(Boolean)) {
    if (!node || !node.files || !node.files[segment]) {
      return null;
    }
    node = node.files[segment];
  }
  return node;
}

function extractAsarDirectory(fd, dataOffset, node, destDir) {
  fs.mkdirSync(destDir, { recursive: true });
  let fileCount = 0;

  for (const [name, entry] of Object.entries(node.files || {})) {
    const targetPath = path.join(destDir, name);
    if (entry.files) {
      fileCount += extractAsarDirectory(fd, dataOffset, entry, targetPath);
    } else if (!entry.unpacked) {
      const size = Number(entry.size || 0);
      const offset = dataOffset + Number(entry.offset || 0);
      const buf = Buffer.alloc(size);
      if (size > 0) {
        fs.readSync(fd, buf, 0, size, offset);
      }
      fs.writeFileSync(targetPath, buf);
      fileCount += 1;
    }
  }

  return fileCount;
}

function ensureBaseFrontendExtracted({ forceClean = false } = {}) {
  const asarPath = findT3Asar();
  const stat = fs.statSync(asarPath);
  const expectedMeta = {
    asarPath,
    asarMtimeMs: stat.mtimeMs,
    asarSize: stat.size,
  };

  if (!forceClean && fs.existsSync(BASE_META_PATH) && fs.existsSync(BASE_HTML_PATH)) {
    try {
      const prev = JSON.parse(fs.readFileSync(BASE_META_PATH, "utf8"));
      if (
        prev.asarPath === expectedMeta.asarPath &&
        prev.asarMtimeMs === expectedMeta.asarMtimeMs &&
        prev.asarSize === expectedMeta.asarSize
      ) {
        return { extracted: false, asarPath };
      }
    } catch {
      // Re-extract if metadata is unreadable
    }
  }

  if (forceClean && fs.existsSync(DIST_DIR)) {
    fs.rmSync(DIST_DIR, { recursive: true, force: true });
  }
  fs.mkdirSync(DIST_DIR, { recursive: true });

  const fd = fs.openSync(asarPath, "r");
  try {
    const { header, dataOffset } = readAsarHeader(fd);
    const clientNode = getAsarNode(header, "apps/server/dist/client");
    if (!clientNode || !clientNode.files) {
      throw new Error(`apps/server/dist/client not found inside ${asarPath}`);
    }
    const count = extractAsarDirectory(fd, dataOffset, clientNode, DIST_DIR);
    const baseHtml = fs.readFileSync(path.join(DIST_DIR, "index.html"), "utf8");
    fs.writeFileSync(BASE_HTML_PATH, baseHtml, "utf8");
    fs.writeFileSync(BASE_META_PATH, JSON.stringify(expectedMeta, null, 2), "utf8");
    console.log(`[T3CodePlugin] Extracted ${count} bundled frontend files from:\n  ${asarPath}`);
    return { extracted: true, asarPath };
  } finally {
    fs.closeSync(fd);
  }
}

function discoverPlugins() {
  if (!fs.existsSync(PLUGINS_DIR)) return [];
  const entries = fs.readdirSync(PLUGINS_DIR, { withFileTypes: true });
  const discovered = [];

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const pluginDir = path.join(PLUGINS_DIR, entry.name);
    const manifestPath = path.join(pluginDir, "manifest.json");
    if (!fs.existsSync(manifestPath)) continue;
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    discovered.push({
      dirName: entry.name,
      dirPath: pluginDir,
      id: manifest.id || entry.name,
      name: manifest.name || entry.name,
      styles: Array.isArray(manifest.styles) ? manifest.styles : [],
      scripts: Array.isArray(manifest.scripts) ? manifest.scripts : [],
    });
  }

  return discovered.sort((a, b) => a.id.localeCompare(b.id));
}

function injectPlugins({ cacheBust = "" } = {}) {
  // Clean previous plugin output directory (and any legacy t3-tps directory)
  fs.rmSync(PLUGIN_OUT_DIR, { recursive: true, force: true });
  fs.rmSync(path.join(DIST_DIR, "t3-tps"), { recursive: true, force: true });

  const coreOutDir = path.join(PLUGIN_OUT_DIR, "core");
  fs.mkdirSync(coreOutDir, { recursive: true });

  const suffix = cacheBust ? `?v=${cacheBust}` : "";
  const tags = ["    <!-- T3CodePlugin Host & Modules (injected before app bootstrap) -->"];

  for (const style of CORE_STYLES) {
    fs.copyFileSync(path.join(CORE_DIR, style), path.join(coreOutDir, style));
    tags.push(`    <link rel="stylesheet" href="/t3-plugin/core/${style}${suffix}" />`);
  }
  for (const script of CORE_SCRIPTS) {
    fs.copyFileSync(path.join(CORE_DIR, script), path.join(coreOutDir, script));
    tags.push(`    <script src="/t3-plugin/core/${script}${suffix}"></script>`);
  }

  const plugins = discoverPlugins();
  for (const plugin of plugins) {
    const outDir = path.join(PLUGIN_OUT_DIR, "plugins", plugin.dirName);
    fs.mkdirSync(outDir, { recursive: true });

    for (const style of plugin.styles) {
      fs.copyFileSync(path.join(plugin.dirPath, style), path.join(outDir, style));
      tags.push(
        `    <link rel="stylesheet" href="/t3-plugin/plugins/${plugin.dirName}/${style}${suffix}" />`
      );
    }
    for (const script of plugin.scripts) {
      fs.copyFileSync(path.join(plugin.dirPath, script), path.join(outDir, script));
      tags.push(
        `    <script src="/t3-plugin/plugins/${plugin.dirName}/${script}${suffix}"></script>`
      );
    }
  }

  const baseHtml = fs.readFileSync(BASE_HTML_PATH, "utf8");
  const injection = tags.join("\n");
  const moduleScriptPattern = /([ \t]*<script\s+type="module"(?=[\s>]))/;

  let patchedHtml;
  if (moduleScriptPattern.test(baseHtml)) {
    patchedHtml = baseHtml.replace(moduleScriptPattern, `${injection}\n$1`);
  } else if (baseHtml.includes("</head>")) {
    patchedHtml = baseHtml.replace("</head>", `${injection}\n  </head>`);
  } else {
    throw new Error('Could not find <script type="module"> or </head> in base index.html');
  }

  fs.writeFileSync(path.join(DIST_DIR, "index.html"), patchedHtml, "utf8");
  return plugins;
}

function build({ forceClean = false, cacheBust = "" } = {}) {
  const start = Date.now();
  ensureBaseFrontendExtracted({ forceClean });
  const plugins = injectPlugins({ cacheBust });
  const elapsed = Date.now() - start;
  const pluginNames = plugins.map((p) => p.id).join(", ") || "none";
  console.log(
    `[T3CodePlugin] Built custom frontend (${plugins.length} plugin(s): ${pluginNames}) in ${elapsed}ms -> ${DIST_DIR}`
  );
}

const args = new Set(process.argv.slice(2));
const forceClean = args.has("--clean");
const watch = args.has("--watch");

build({ forceClean, cacheBust: watch ? String(Date.now()) : "" });

if (watch) {
  console.log(`[T3CodePlugin] Watching ${SRC_DIR} for changes (T3 Code reloads automatically)...`);
  let timer = null;
  fs.watch(SRC_DIR, { recursive: true }, (_eventType, filename) => {
    if (!filename) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      try {
        build({ forceClean: false, cacheBust: String(Date.now()) });
      } catch (err) {
        console.error("[T3CodePlugin] Rebuild failed:", err);
      }
    }, 120);
  });
} else {
  console.log("");
  console.log("To enable in T3 Code Desktop:");
  console.log("  1. Menu bar: View -> Use Custom Frontend...");
  console.log(`  2. Enter folder path: ${DIST_DIR}`);
  console.log("  3. Click Trust and Use (restore anytime via View -> Restore Bundled Frontend)");
}
