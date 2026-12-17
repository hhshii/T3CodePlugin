/**
 * Repeatable performance benchmark for T3CodePlugin (RPC ingestion,
 * snapshot batching, streaming text-delta throughput, and time-series summary reads).
 *
 * Usage:
 *   vp run bench
 */

import { createPluginHost } from "../src/core/plugin-host.ts";
import { TpsStore } from "../src/core/tps-engine.ts";
import type { StorageLike } from "../src/core/types.ts";

interface Workload {
  subFrame: string;
  snapFrame: string;
  deltaFrames: string[];
  noiseFrame: string;
}

function buildWorkload(): Workload {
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
  const deltaFrames: string[] = [];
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
      }),
    );
  }
  const noiseFrame = JSON.stringify({
    _tag: "Chunk",
    requestId: "req-term",
    values: [{ kind: "terminal-output", data: "x".repeat(4096) }],
  });

  return { subFrame, snapFrame, deltaFrames, noiseFrame };
}

function runTrial(workload: Workload) {
  const map = new Map<string, string>();
  let storageWrites = 0;
  const storage: StorageLike = {
    getItem: (k) => (map.has(k) ? map.get(k)! : null),
    setItem: (k, v) => {
      storageWrites += 1;
      map.set(k, String(v));
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };

  const host = createPluginHost({ storage, windowObj: null, documentObj: null });
  const store = new TpsStore({ storage });
  host.registerPlugin({
    id: "bench-tps",
    name: "Bench TPS",
    setup(ctx) {
      ctx.onRpcOutbound((raw, parsed) => {
        if (parsed !== null) store.handleOutboundMessage(raw, parsed);
        else store.handleOutboundMessage(raw);
      });
      ctx.onRpcInbound((raw, parsed) => {
        if (parsed !== null) store.handleInboundMessage(raw, parsed);
        else store.handleInboundMessage(raw);
      });
    },
  });

  const t0 = performance.now();
  host.emitOutbound(workload.subFrame);
  host.emitInbound(workload.snapFrame);
  const tSnap = performance.now() - t0;

  const t1 = performance.now();
  for (let i = 0; i < 1000; i++) host.emitInbound(workload.noiseFrame);
  const tNoise = performance.now() - t1;

  const t2 = performance.now();
  for (const frame of workload.deltaFrames) host.emitInbound(frame);
  const tDeltas = performance.now() - t2;

  const t3 = performance.now();
  for (let i = 0; i < 100; i++) {
    store.getThreadSummary();
    store.getModelLeaderboard();
  }
  const tReads = performance.now() - t3;

  return { tSnap, tNoise, tDeltas, tReads, storageWrites };
}

const workload = buildWorkload();
runTrial(workload);
const trials = 5;
const acc = { tSnap: 0, tNoise: 0, tDeltas: 0, tReads: 0, storageWrites: 0 };
for (let i = 0; i < trials; i++) {
  const r = runTrial(workload);
  acc.tSnap += r.tSnap;
  acc.tNoise += r.tNoise;
  acc.tDeltas += r.tDeltas;
  acc.tReads += r.tReads;
  acc.storageWrites = r.storageWrites;
}

console.log(
  JSON.stringify(
    {
      snapshot40Turns600ItemsMs: Number((acc.tSnap / trials).toFixed(2)),
      noise1000FramesMs: Number((acc.tNoise / trials).toFixed(2)),
      streaming300DeltasMs: Number((acc.tDeltas / trials).toFixed(2)),
      reads100xMs: Number((acc.tReads / trials).toFixed(2)),
      snapshotStorageWrites: acc.storageWrites,
    },
    null,
    2,
  ),
);
