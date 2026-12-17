#!/usr/bin/env node
/**
 * Builds the T3CodePlugin Custom Frontend directory (`dist/`) by:
 * 1. Extracting the official bundled client from the installed T3 Code desktop
 *    app's `app.asar` (incrementally cached via `.t3-base-meta.json`).
 * 2. Copying the synchronous WebSocket tap + TPS engine (`src/core/*`).
 * 3. Bundling the React + Radix UI frontend (`src/ui/index.jsx`) via esbuild.
 * 4. Injecting styles & scripts into `dist/index.html` right before T3 boots.
 *
 * Usage:
 *   node scripts/build.mjs           # Build once (incremental if app.asar unchanged)
 *   node scripts/build.mjs --clean   # Force full re-extraction from app.asar
 *   node scripts/build.mjs --watch   # Watch src/ and auto-rebuild dist/
 */

import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, "..");
const SRC_DIR = path.join(PROJECT_ROOT, "src");
const CORE_DIR = path.join(SRC_DIR, "core");
const UI_ENTRY = path.join(SRC_DIR, "ui", "index.jsx");
const DIST_DIR = path.join(PROJECT_ROOT, "dist");
const PLUGIN_OUT_DIR = path.join(DIST_DIR, "t3-plugin");
const BASE_META_PATH = path.join(DIST_DIR, ".t3-base-meta.json");
const BASE_HTML_PATH = path.join(DIST_DIR, ".index.base.html");

const CORE_SCRIPTS = ["plugin-host.js", "tps-engine.js"];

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

async function bundleAndInject({ cacheBust = "", minify = true } = {}) {
  fs.rmSync(PLUGIN_OUT_DIR, { recursive: true, force: true });
  fs.rmSync(path.join(DIST_DIR, "t3-tps"), { recursive: true, force: true });

  const coreOutDir = path.join(PLUGIN_OUT_DIR, "core");
  const uiOutDir = path.join(PLUGIN_OUT_DIR, "ui");
  fs.mkdirSync(coreOutDir, { recursive: true });
  fs.mkdirSync(uiOutDir, { recursive: true });

  const hash = crypto.createHash("sha1");
  const coreTags = [];
  for (const script of CORE_SCRIPTS) {
    const srcPath = path.join(CORE_DIR, script);
    const buf = fs.readFileSync(srcPath);
    hash.update(buf);
    fs.copyFileSync(srcPath, path.join(coreOutDir, script));
    coreTags.push(script);
  }

  await esbuild.build({
    entryPoints: [UI_ENTRY],
    bundle: true,
    minify,
    format: "iife",
    target: ["es2022"],
    jsx: "automatic",
    outfile: path.join(uiOutDir, "t3-plugin-ui.js"),
    define: {
      "process.env.NODE_ENV": minify ? '"production"' : '"development"',
    },
  });

  const uiJsPath = path.join(uiOutDir, "t3-plugin-ui.js");
  const uiCssPath = path.join(uiOutDir, "t3-plugin-ui.css");
  if (fs.existsSync(uiJsPath)) hash.update(fs.readFileSync(uiJsPath));
  if (fs.existsSync(uiCssPath)) hash.update(fs.readFileSync(uiCssPath));

  const buildTag = cacheBust || hash.digest("hex").slice(0, 10);
  const suffix = `?v=${buildTag}`;
  const tags = ["    <!-- T3CodePlugin Host & React UI (injected before app bootstrap) -->"];

  for (const script of coreTags) {
    tags.push(`    <script src="/t3-plugin/core/${script}${suffix}"></script>`);
  }

  if (fs.existsSync(uiCssPath)) {
    tags.push(`    <link rel="stylesheet" href="/t3-plugin/ui/t3-plugin-ui.css${suffix}" />`);
  }
  tags.push(`    <script defer src="/t3-plugin/ui/t3-plugin-ui.js${suffix}"></script>`);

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
}

async function build({ forceClean = false, cacheBust = "", minify = true } = {}) {
  const start = Date.now();
  ensureBaseFrontendExtracted({ forceClean });
  await bundleAndInject({ cacheBust, minify });
  const elapsed = Date.now() - start;
  console.log(`[T3CodePlugin] Built custom frontend (React + Radix UI) in ${elapsed}ms -> ${DIST_DIR}`);
}

const args = new Set(process.argv.slice(2));
const forceClean = args.has("--clean");
const watch = args.has("--watch");

await build({ forceClean, cacheBust: watch ? String(Date.now()) : "", minify: !watch });

if (watch) {
  console.log(`[T3CodePlugin] Watching ${SRC_DIR} for changes (T3 Code reloads automatically)...`);
  let timer = null;
  fs.watch(SRC_DIR, { recursive: true }, (_eventType, filename) => {
    if (!filename) return;
    clearTimeout(timer);
    timer = setTimeout(async () => {
      try {
        await build({ forceClean: false, cacheBust: String(Date.now()), minify: false });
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
