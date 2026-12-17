#!/usr/bin/env node
/**
 * Repeatable performance benchmark for T3CodePlugin (RPC ingestion,
 * snapshot batching, streaming text-delta throughput, and summary/analysis reads).
 *
 * Usage:
 *   npm run bench
 */

import "../src/core/plugin-host.js";
import "../src/plugins/monitor/tps-engine.js";
import "../src/plugins/monitor/tool-profiler-engine.js";
import "../src/plugins/monitor/monitor-plugin.js";

const { createPluginHost } = globalThis.T3CodePluginHostFactory;
const { createMonitorPluginDefinition } = globalThis.T3MonitorPluginFactory;
const TpsEngine = globalThis.T3TpsEngine;
const ToolEngine = globalThis.T3ToolProfilerEngine;

function buildWorkload() {
  const baseMs = Date.parse("2026-12-16T10:00:00.000Z");
  const turns = [];
  const items = [];
  for (let t = 0; t < 40; t++) {
    const tStart = baseMs + t * 20000;
    const tEnd = tStart + 15000;
    turns.push({
      id: `turn-${t}`,
      threadId: "thread-bench",
      ordinal: t + 1,
      status: t === 39 ? "running" : "completed",
      model: "anthropic/claude-opus-4-6",
      startedAt: new Date(tStart).toISOString(),
      completedAt: t === 39 ? null : new Date(tEnd).toISOString(),
      turnTokenUsage:
        t === 39
          ? undefined
          : { outputTokens: 800, inputTokens: 2000, usageStatus: "complete", hasSubagents: false },
    });
    for (let i = 0; i < 15; i++) {
      const iStart = tStart + 1000 + i * 700;
      const iEnd = iStart + 500;
      items.push({
        id: `item-${t}-${i}`,
        threadId: "thread-bench",
        providerTurnId: `turn-${t}`,
        ordinal: i + 1,
        type: i % 3 === 0 ? "command_execution" : i % 3 === 1 ? "file_change" : "dynamic_tool",
        toolName: i % 3 === 2 ? "mcp__github__search" : undefined,
        fileName: i % 3 === 1 ? "/repo/src/core/file.js" : undefined,
        input: i % 3 === 0 ? "npm test" : { query: "foo" },
        status: "completed",
        startedAt: new Date(iStart).toISOString(),
        completedAt: new Date(iEnd).toISOString(),
      });
    }
  }

  const subFrame = JSON.stringify({
    _tag: "Request",
    id: "req-1",
    tag: "orchestration.subscribeThread",
    payload: { threadId: "thread-bench" },
  });
  const snapFrame = JSON.stringify({
    _tag: "Chunk",
    requestId: "req-1",
    values: [
      {
        kind: "snapshot",
        projection: {
          thread: { id: "thread-bench", title: "Bench" },
          providerTurns: turns,
          turnItems: items,
        },
      },
    ],
  });
  const deltaFrames = [];
  for (let d = 0; d < 300; d++) {
    deltaFrames.push(
      JSON.stringify({
        _tag: "Chunk",
        requestId: "req-1",
        values: [
          {
            kind: "text-delta",
            target: "message",
            id: "msg-live",
            chunk: "const value = compute(x, y); // streaming chunk\n",
            occurredAt: new Date(baseMs + 39 * 20000 + 500 + d * 20).toISOString(),
          },
        ],
      })
    );
  }
  const noiseFrame = JSON.stringify({
    _tag: "Chunk",
    requestId: "req-term",
    values: [{ kind: "terminal-output", data: "x".repeat(4096) }],
  });

  return { subFrame, snapFrame, deltaFrames, noiseFrame };
}

function runTrial(workload) {
  const map = new Map();
  let storageWrites = 0;
  const storage = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => {
      storageWrites += 1;
      map.set(k, String(v));
    },
    removeItem: (k) => map.delete(k),
  };

  const host = createPluginHost({ storage, windowObj: null, documentObj: null });
  host.registerPlugin(createMonitorPluginDefinition(TpsEngine, ToolEngine));
  const monitor = globalThis.__T3_MONITOR__;

  const t0 = performance.now();
  host.emitOutbound(workload.subFrame);
  host.emitInbound(workload.snapFrame);
  const tSnap = performance.now();

  for (let i = 0; i < workload.deltaFrames.length; i++) {
    host.emitInbound(workload.deltaFrames[i]);
    if (i % 2 === 0) host.emitInbound(workload.noiseFrame);
    monitor.tpsStore.getThreadSummary();
    monitor.tpsStore.getThreadSummary();
    monitor.toolStore.getThreadAnalysis();
    monitor.toolStore.getThreadAnalysis();
  }
  const tEnd = performance.now();
  host.setEnabled("monitor", false);

  return {
    snapshotMs: tSnap - t0,
    streamAndReadMs: tEnd - tSnap,
    totalMs: tEnd - t0,
    storageWrites,
  };
}

const workload = buildWorkload();
// Warmup V8 JIT
runTrial(workload);
runTrial(workload);

const trials = [];
for (let i = 0; i < 5; i++) {
  trials.push(runTrial(workload));
}
trials.sort((a, b) => a.totalMs - b.totalMs);
const median = trials[Math.floor(trials.length / 2)];

console.log(
  JSON.stringify(
    {
      workload: "40 turns, 600 items snapshot + 300 text-deltas + 150 noise frames + 1200 reads",
      medianSnapshotMs: Number(median.snapshotMs.toFixed(2)),
      medianStreamAndReadMs: Number(median.streamAndReadMs.toFixed(2)),
      medianTotalMs: Number(median.totalMs.toFixed(2)),
      storageWrites: median.storageWrites,
    },
    null,
    2
  )
);
