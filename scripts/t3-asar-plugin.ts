import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { build } from "vite-plus";
import type { Plugin } from "vite-plus";

interface AsarNode {
  files?: Record<string, AsarNode>;
  size?: number;
  offset?: string;
  unpacked?: boolean;
}

interface BaseMeta {
  asarPath: string;
  asarMtimeMs: number;
  asarSize: number;
}

export interface T3AsarPluginOptions {
  projectRoot: string;
  distDir: string;
  forceClean?: boolean;
}

const CORE_ENTRIES = [
  { name: "plugin-host", src: "src/core/plugin-host.ts", out: "plugin-host.js" },
  { name: "tps-engine", src: "src/core/tps-engine.ts", out: "tps-engine.js" },
] as const;

function findT3Asar(): string {
  const candidates: string[] = [];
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
    path.join(os.homedir(), "Applications/T3 Code.app/Contents/Resources/app.asar"),
  );

  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) {
      return candidate;
    }
  }

  throw new Error(
    `Could not locate T3 Code app.asar. Checked:\n${candidates.map((c) => `  - ${c}`).join("\n")}\nSet T3_CODE_APP or T3_CODE_ASAR to specify the installed T3 Code path.`,
  );
}

function readAsarHeader(fd: number): { header: AsarNode; dataOffset: number } {
  const preamble = Buffer.alloc(16);
  fs.readSync(fd, preamble, 0, 16, 0);
  const headerPickleSize = preamble.readUInt32LE(4);
  const headerStringLength = preamble.readUInt32LE(12);
  const headerBuf = Buffer.alloc(headerStringLength);
  fs.readSync(fd, headerBuf, 0, headerStringLength, 16);
  const header = JSON.parse(headerBuf.toString("utf8")) as AsarNode;
  const dataOffset = 8 + headerPickleSize;
  return { header, dataOffset };
}

function getAsarNode(header: AsarNode, relPath: string): AsarNode | null {
  let node: AsarNode | undefined = header;
  for (const segment of relPath.split("/").filter(Boolean)) {
    if (!node || !node.files || !node.files[segment]) {
      return null;
    }
    node = node.files[segment];
  }
  return node ?? null;
}

function extractAsarDirectory(
  fd: number,
  dataOffset: number,
  node: AsarNode,
  destDir: string,
): number {
  fs.mkdirSync(destDir, { recursive: true });
  let fileCount = 0;

  for (const [name, entry] of Object.entries(node.files ?? {})) {
    const targetPath = path.join(destDir, name);
    if (entry.files) {
      fileCount += extractAsarDirectory(fd, dataOffset, entry, targetPath);
    } else if (!entry.unpacked) {
      const size = Number(entry.size ?? 0);
      const offset = dataOffset + Number(entry.offset ?? 0);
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

function ensureBaseFrontendExtracted(distDir: string, forceClean: boolean): void {
  const baseMetaPath = path.join(distDir, ".t3-base-meta.json");
  const baseHtmlPath = path.join(distDir, ".index.base.html");

  const asarPath = findT3Asar();
  const stat = fs.statSync(asarPath);
  const expectedMeta: BaseMeta = {
    asarPath,
    asarMtimeMs: stat.mtimeMs,
    asarSize: stat.size,
  };

  if (!forceClean && fs.existsSync(baseMetaPath) && fs.existsSync(baseHtmlPath)) {
    try {
      const prev = JSON.parse(fs.readFileSync(baseMetaPath, "utf8")) as BaseMeta;
      if (
        prev.asarPath === expectedMeta.asarPath &&
        prev.asarMtimeMs === expectedMeta.asarMtimeMs &&
        prev.asarSize === expectedMeta.asarSize
      ) {
        return;
      }
    } catch {
      // Re-extract if metadata is unreadable
    }
  }

  if (forceClean && fs.existsSync(distDir)) {
    fs.rmSync(distDir, { recursive: true, force: true });
  }
  fs.mkdirSync(distDir, { recursive: true });

  const fd = fs.openSync(asarPath, "r");
  try {
    const { header, dataOffset } = readAsarHeader(fd);
    const clientNode = getAsarNode(header, "apps/server/dist/client");
    if (!clientNode || !clientNode.files) {
      throw new Error(`apps/server/dist/client not found inside ${asarPath}`);
    }
    const count = extractAsarDirectory(fd, dataOffset, clientNode, distDir);
    const baseHtml = fs.readFileSync(path.join(distDir, "index.html"), "utf8");
    fs.writeFileSync(baseHtmlPath, baseHtml, "utf8");
    fs.writeFileSync(baseMetaPath, JSON.stringify(expectedMeta, null, 2), "utf8");
    console.log(`[T3CodePlugin] Extracted ${count} bundled frontend files from:\n  ${asarPath}`);
  } finally {
    fs.closeSync(fd);
  }
}

export function t3CustomFrontendPlugin(options: T3AsarPluginOptions): Plugin {
  const { projectRoot, distDir, forceClean = false } = options;
  let buildStartedAt = 0;
  let isWatch = false;

  return {
    name: "t3-code-custom-frontend",
    apply: "build",

    configResolved(config) {
      isWatch = Boolean(config.build.watch);
    },

    buildStart() {
      buildStartedAt = Date.now();
      ensureBaseFrontendExtracted(distDir, forceClean || process.env.T3_CLEAN === "1");
      // Watch core TS files in watch mode so edits trigger full rebuild + re-injection
      if (isWatch) {
        for (const entry of CORE_ENTRIES) {
          this.addWatchFile(path.join(projectRoot, entry.src));
        }
        this.addWatchFile(path.join(projectRoot, "src/core/types.ts"));
      }
    },

    async closeBundle() {
      const coreOutDir = path.join(distDir, "t3-plugin", "core");
      const uiOutDir = path.join(distDir, "t3-plugin", "ui");
      fs.mkdirSync(coreOutDir, { recursive: true });

      // Bundle synchronous pre-bootstrap core scripts as standalone IIFEs via Vite+
      for (const entry of CORE_ENTRIES) {
        await build({
          configFile: false,
          logLevel: "silent",
          build: {
            emptyOutDir: false,
            outDir: coreOutDir,
            minify: !isWatch,
            target: "es2022",
            lib: {
              entry: path.join(projectRoot, entry.src),
              formats: ["iife"],
              name: entry.name === "plugin-host" ? "__T3PluginHostBundle" : "__T3TpsEngineBundle",
              fileName: () => entry.out,
            },
          },
        });
      }

      // Compute content hash across all plugin assets for Electron t3code:// cache busting
      const hash = crypto.createHash("sha1");
      for (const entry of CORE_ENTRIES) {
        const outPath = path.join(coreOutDir, entry.out);
        if (fs.existsSync(outPath)) hash.update(fs.readFileSync(outPath));
      }
      const uiJsPath = path.join(uiOutDir, "t3-plugin-ui.js");
      const uiCssPath = path.join(uiOutDir, "t3-plugin-ui.css");
      if (fs.existsSync(uiJsPath)) hash.update(fs.readFileSync(uiJsPath));
      if (fs.existsSync(uiCssPath)) hash.update(fs.readFileSync(uiCssPath));

      const buildTag = hash.digest("hex").slice(0, 10);
      const suffix = `?v=${buildTag}`;
      const tags = ["    <!-- T3CodePlugin Host & React UI (built with Vite+ & TypeScript) -->"];

      for (const entry of CORE_ENTRIES) {
        tags.push(`    <script src="/t3-plugin/core/${entry.out}${suffix}"></script>`);
      }
      if (fs.existsSync(uiCssPath)) {
        tags.push(`    <link rel="stylesheet" href="/t3-plugin/ui/t3-plugin-ui.css${suffix}" />`);
      }
      tags.push(`    <script defer src="/t3-plugin/ui/t3-plugin-ui.js${suffix}"></script>`);

      const baseHtmlPath = path.join(distDir, ".index.base.html");
      const baseHtml = fs.readFileSync(baseHtmlPath, "utf8");
      const injection = tags.join("\n");
      const moduleScriptPattern = /([ \t]*<script\s+type="module"(?=[\s>]))/;

      let patchedHtml: string;
      if (moduleScriptPattern.test(baseHtml)) {
        patchedHtml = baseHtml.replace(moduleScriptPattern, `${injection}\n$1`);
      } else if (baseHtml.includes("</head>")) {
        patchedHtml = baseHtml.replace("</head>", `${injection}\n  </head>`);
      } else {
        throw new Error('Could not find <script type="module"> or </head> in base index.html');
      }

      fs.writeFileSync(path.join(distDir, "index.html"), patchedHtml, "utf8");
      const elapsed = Date.now() - buildStartedAt;
      console.log(
        `[T3CodePlugin] Built custom frontend (Vite+ · React · TypeScript) in ${elapsed}ms -> ${distDir}`,
      );
    },
  };
}
