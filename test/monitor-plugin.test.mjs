import assert from "node:assert/strict";
import { describe, it } from "node:test";
import "../src/core/plugin-host.js";
import "../src/plugins/monitor/tps-engine.js";
import "../src/plugins/monitor/tool-profiler-engine.js";
import "../src/plugins/monitor/monitor-plugin.js";

const { createPluginHost } = globalThis.T3CodePluginHostFactory;
const { createMonitorPluginDefinition } = globalThis.T3MonitorPluginFactory;
const TpsEngine = globalThis.T3TpsEngine;
const ToolEngine = globalThis.T3ToolProfilerEngine;

function makeMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

describe("Unified T3 Monitor plugin dynamic module toggles", () => {
  it("dynamically enables/disables modules, updates HUD tabs/pills, and persists settings", () => {
    const storage = makeMemoryStorage();
    const host = createPluginHost({ storage, windowObj: null, documentObj: null });

    host.registerPlugin(createMonitorPluginDefinition(TpsEngine, ToolEngine));
    const monitor = globalThis.__T3_MONITOR__;

    // Initially both TPS and Tool Profiler are enabled + Settings tab
    assert.deepEqual(
      host.listHudTabs().map((t) => t.id),
      ["tps-thread", "tool-profiler", "tps-models", "monitor-settings"]
    );
    assert.deepEqual(
      host.listPillSegments().map((s) => s.id),
      ["tps", "tool-profiler", "monitor-standby"]
    );
    const standby = () => host.listPillSegments().find((s) => s.id === "monitor-standby").render();
    assert.equal(standby(), "");

    // Disable TPS module dynamically
    monitor.setModuleEnabled("tps", false);
    assert.deepEqual(
      host.listHudTabs().map((t) => t.id),
      ["tool-profiler", "monitor-settings"]
    );
    assert.deepEqual(
      host.listPillSegments().map((s) => s.id),
      ["tool-profiler", "monitor-standby"]
    );
    assert.equal(standby(), "");

    // Verify RPC frames do not reach disabled TPS store while active Tool Profiler receives them
    host.emitOutbound(
      JSON.stringify({
        _tag: "Request",
        id: "req-1",
        tag: "orchestration.subscribeThread",
        payload: { threadId: "thread-toggle" },
      })
    );
    host.emitInbound(
      JSON.stringify({
        _tag: "Chunk",
        requestId: "req-1",
        values: [
          {
            kind: "event",
            event: {
              type: "provider-turn.updated",
              payload: {
                id: "turn-1",
                threadId: "thread-toggle",
                ordinal: 1,
                status: "completed",
                model: "claude-opus-4-6",
                startedAt: "2026-12-16T10:00:00.000Z",
                completedAt: "2026-12-16T10:00:04.000Z",
                turnTokenUsage: { outputTokens: 200, inputTokens: 100, usageStatus: "complete", hasSubagents: false },
              },
            },
          },
          {
            kind: "event",
            event: {
              type: "turn-item.updated",
              payload: {
                id: "cmd-1",
                threadId: "thread-toggle",
                providerTurnId: "turn-1",
                type: "command_execution",
                status: "completed",
                input: "npm test",
                startedAt: "2026-12-16T10:00:01.000Z",
                completedAt: "2026-12-16T10:00:03.000Z",
              },
            },
          },
        ],
      })
    );

    assert.equal(monitor.tpsStore.getThreadSummary("thread-toggle").currentTurn, null);
    assert.equal(monitor.toolStore.getThreadAnalysis("thread-toggle").currentTurn.toolCallCount, 1);

    // Pill preference hides tool summary while keeping Tools tab active
    const toolPill = () => host.listPillSegments().find((s) => s.id === "tool-profiler").render();
    assert.ok(toolPill().includes("2.0s"));
    monitor.setPreference("pillShowTools", false);
    assert.equal(toolPill(), "");
    assert.ok(standby().includes("T3 Monitor"));

    // Disable Tool Profiler too -> only Settings tab remains, standby pill visible
    monitor.setModuleEnabled("toolProfiler", false);
    assert.deepEqual(
      host.listHudTabs().map((t) => t.id),
      ["monitor-settings"]
    );
    assert.ok(standby().includes("T3 Monitor"));

    // Persisted settings survive a fresh host reload
    const host2 = createPluginHost({ storage, windowObj: null, documentObj: null });
    host2.registerPlugin(createMonitorPluginDefinition(TpsEngine, ToolEngine));
    assert.deepEqual(
      host2.listHudTabs().map((t) => t.id),
      ["monitor-settings"]
    );
    assert.deepEqual(globalThis.__T3_MONITOR__.getSettings(), {
      modules: { tps: false, toolProfiler: false },
      pillShowTtft: true,
      pillShowTools: false,
    });

    // Re-enabling TPS restores its tabs and pill segment immediately
    globalThis.__T3_MONITOR__.setModuleEnabled("tps", true);
    assert.deepEqual(
      host2.listHudTabs().map((t) => t.id),
      ["tps-thread", "tps-models", "monitor-settings"]
    );
  });

  it("supports sidebar mode switching, batched storage writes, and cache invalidation", () => {
    const storage = makeMemoryStorage();
    let setItemCount = 0;
    const countingStorage = {
      getItem: (k) => storage.getItem(k),
      setItem: (k, v) => {
        setItemCount += 1;
        storage.setItem(k, v);
      },
      removeItem: (k) => storage.removeItem(k),
    };

    const host = createPluginHost({ storage: countingStorage, windowObj: null, documentObj: null });
    host.registerPlugin(createMonitorPluginDefinition(TpsEngine, ToolEngine));
    const monitor = globalThis.__T3_MONITOR__;

    // Toggle sidebar mode via host API
    assert.equal(host.getHudMode(), "floating");
    host.setHudMode("sidebar");
    assert.equal(host.getHudMode(), "sidebar");

    // Ingest a snapshot with 10 completed turns and 20 tool items -> should batch storage writes
    setItemCount = 0;
    const baseMs = Date.parse("2026-12-16T10:00:00.000Z");
    const turns = [];
    const items = [];
    for (let i = 0; i < 10; i++) {
      const s = baseMs + i * 10000;
      turns.push({
        id: `t-${i}`,
        threadId: "thread-batch",
        ordinal: i + 1,
        status: "completed",
        model: "claude-opus-4-6",
        startedAt: new Date(s).toISOString(),
        completedAt: new Date(s + 5000).toISOString(),
        turnTokenUsage: { outputTokens: 250, inputTokens: 100, usageStatus: "complete", hasSubagents: false },
      });
      for (let j = 0; j < 2; j++) {
        items.push({
          id: `it-${i}-${j}`,
          threadId: "thread-batch",
          providerTurnId: `t-${i}`,
          ordinal: j + 1,
          type: "command_execution",
          status: "completed",
          input: "echo ok",
          startedAt: new Date(s + 500 + j * 1000).toISOString(),
          completedAt: new Date(s + 1000 + j * 1000).toISOString(),
        });
      }
    }

    host.emitOutbound(
      JSON.stringify({
        _tag: "Request",
        id: "req-b",
        tag: "orchestration.subscribeThread",
        payload: { threadId: "thread-batch" },
      })
    );
    host.emitInbound(
      JSON.stringify({
        _tag: "Chunk",
        requestId: "req-b",
        values: [
          {
            kind: "snapshot",
            projection: {
              thread: { id: "thread-batch", title: "Batch Test" },
              providerTurns: turns,
              turnItems: items,
            },
          },
        ],
      })
    );

    // At most 2 writes (1 for TPS history, 1 for Tool Profiler history), not 30!
    assert.ok(setItemCount <= 2, `expected <= 2 batched writes, got ${setItemCount}`);
    assert.equal(monitor.tpsStore.hasActiveTurn("thread-batch"), false);
    assert.equal(monitor.toolStore.hasActiveActivity("thread-batch"), false);

    // Repeated reads return exact cached reference when idle
    const sum1 = monitor.tpsStore.getThreadSummary("thread-batch");
    const sum2 = monitor.tpsStore.getThreadSummary("thread-batch");
    assert.equal(sum1, sum2);

    const ana1 = monitor.toolStore.getThreadAnalysis("thread-batch");
    const ana2 = monitor.toolStore.getThreadAnalysis("thread-batch");
    assert.equal(ana1, ana2);
    assert.equal(ana1.threadTotals.toolCalls, 20);

    // New event invalidates cache accurately
    host.emitInbound(
      JSON.stringify({
        _tag: "Chunk",
        requestId: "req-b",
        values: [
          {
            kind: "event",
            event: {
              type: "turn-item.updated",
              payload: {
                id: "it-extra",
                threadId: "thread-batch",
                providerTurnId: "t-9",
                ordinal: 3,
                type: "command_execution",
                status: "completed",
                input: "npm test",
                startedAt: new Date(baseMs + 9 * 10000 + 3000).toISOString(),
                completedAt: new Date(baseMs + 9 * 10000 + 4000).toISOString(),
              },
            },
          },
        ],
      })
    );

    const ana3 = monitor.toolStore.getThreadAnalysis("thread-batch");
    assert.notEqual(ana3, ana1);
    assert.equal(ana3.threadTotals.toolCalls, 21);

    // Docked widget (Scheme B: Live Pulse & Split Strip) renders sparkline, split bar, and model
    const dockedWidgets = host.listDockedWidgets();
    assert.equal(dockedWidgets.length, 1);
    assert.equal(dockedWidgets[0].id, "monitor-pulse");
    const dockedHtml = dockedWidgets[0].render({ target: "thread-details" });
    assert.ok(dockedHtml.includes("t3-dock-b-spark"));
    assert.ok(dockedHtml.includes("t3-dock-b-stack"));
    assert.ok(dockedHtml.includes("claude-opus-4-6"));
    assert.ok(dockedHtml.includes("tok/s"));

    host.setEnabled("monitor", false);
    assert.equal(host.listDockedWidgets().length, 0);
  });
});
