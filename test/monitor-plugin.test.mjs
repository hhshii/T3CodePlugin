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
});
