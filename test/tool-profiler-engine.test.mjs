import assert from "node:assert/strict";
import { describe, it } from "node:test";
import "../src/plugins/tool-profiler/tool-profiler-engine.js";

const {
  ToolProfilerStore,
  classifyTurnItem,
  resolveItemOutcome,
  formatDuration,
  formatPct,
} = globalThis.T3ToolProfilerEngine;

function makeMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

describe("ToolProfilerEngine classification & outcomes", () => {
  it("classifies shell, file, search, MCP dynamic tools, subagents, and human waits", () => {
    assert.equal(classifyTurnItem({ type: "assistant_message" }), null);
    assert.equal(classifyTurnItem({ type: "reasoning" }), null);
    assert.equal(classifyTurnItem({ type: "compaction" }), null);

    const shell = classifyTurnItem({
      type: "command_execution",
      input: "npm test\necho done",
    });
    assert.deepEqual(shell, {
      kind: "tool",
      category: "shell",
      toolKey: "Shell",
      detail: "npm test",
    });

    const file = classifyTurnItem({
      type: "file_change",
      fileName: "/repo/src/core/plugin-host.js",
      additions: 14,
      deletions: 3,
    });
    assert.deepEqual(file, {
      kind: "tool",
      category: "file",
      toolKey: "File Edit",
      detail: "core/plugin-host.js (+14/-3)",
    });

    const mcp = classifyTurnItem({
      type: "dynamic_tool",
      toolName: "mcp__github__list_pull_requests",
      input: { query: "is:open" },
    });
    assert.deepEqual(mcp, {
      kind: "tool",
      category: "mcp",
      toolKey: "github/list_pull_requests",
      detail: "is:open",
    });

    const approval = classifyTurnItem({
      type: "approval_request",
      appName: "Terminal",
      requestKind: "command",
    });
    assert.deepEqual(approval, {
      kind: "human_wait",
      category: "human",
      toolKey: "Approval",
      detail: "Terminal",
    });
  });

  it("detects running, completed, failed (exitCode/flag), declined, and stopped outcomes", () => {
    assert.equal(resolveItemOutcome({ status: "running", completedAt: null }), "running");
    assert.equal(resolveItemOutcome({ status: "completed", exitCode: 0 }), "completed");
    assert.equal(resolveItemOutcome({ status: "completed", exitCode: 1 }), "failed");
    assert.equal(resolveItemOutcome({ status: "completed", outputIndicatesFailure: true }), "failed");
    assert.equal(resolveItemOutcome({ status: "failed" }), "failed");
    assert.equal(resolveItemOutcome({ status: "cancelled", toolNonExecutionKind: "declined" }), "declined");
    assert.equal(resolveItemOutcome({ status: "interrupted" }), "stopped");
  });

  it("formats durations and percentages cleanly", () => {
    assert.equal(formatDuration(420), "420ms");
    assert.equal(formatDuration(3450), "3.5s");
    assert.equal(formatDuration(125000), "2m 5s");
    assert.equal(formatPct(0.4), "<1%");
    assert.equal(formatPct(42.6), "43%");
  });
});

describe("ToolProfilerStore end-to-end RPC flow", () => {
  it("computes parallel savings, human-wait split, waterfall offsets, and rankings", () => {
    const storage = makeMemoryStorage();
    let clock = Date.parse("2026-12-16T10:00:00.000Z");
    const store = new ToolProfilerStore({ now: () => clock, storage });

    // Subscribe to thread
    store.handleOutboundMessage(
      JSON.stringify({
        _tag: "Request",
        id: "req-1",
        tag: "orchestration.subscribeThread",
        payload: { threadId: "thread-1" },
      })
    );

    // 10-second turn:
    // - [0s, 1s]: model thinking
    // - [1s, 4s]: Shell command #1 (3s, ok)
    // - [2s, 5s]: File Search (3s, overlaps with Shell #1 -> merged tool span [1s, 5s] = 4s, cumulative = 6s, parallelSaved = 2s)
    // - [5s, 7s]: Approval request waiting on human (2s)
    // - [7s, 9s]: Shell command #2 (2s, failed exitCode=2)
    // - [7s, 7s]: Declined command (0s, excluded from execution duration)
    // - [9s, 10s]: model final answer
    // Totals: wall=10s, humanWait=2s, toolExec=6s ([1,5] + [7,9]), model=2s ([0,1] + [9,10])
    store.handleInboundMessage(
      JSON.stringify({
        _tag: "Chunk",
        requestId: "req-1",
        values: [
          {
            kind: "snapshot",
            ids: ["thread-1", "turn-1", "cmd-1", "search-1", "appr-1", "cmd-2", "cmd-declined"],
            projection: {
              thread: { id: 0, title: "Profiling Demo" },
              providerTurns: [
                {
                  id: 1,
                  threadId: 0,
                  ordinal: 1,
                  status: "completed",
                  model: "anthropic/claude-opus-4-6",
                  startedAt: "2026-12-16T10:00:00.000Z",
                  completedAt: "2026-12-16T10:00:10.000Z",
                },
              ],
              turnItems: [
                {
                  id: 2,
                  threadId: 0,
                  providerTurnId: 1,
                  ordinal: 1,
                  type: "command_execution",
                  status: "completed",
                  input: "npm run build",
                  exitCode: 0,
                  startedAt: "2026-12-16T10:00:01.000Z",
                  completedAt: "2026-12-16T10:00:04.000Z",
                },
                {
                  id: 3,
                  threadId: 0,
                  providerTurnId: 1,
                  ordinal: 2,
                  type: "file_search",
                  status: "completed",
                  pattern: "plugin-host",
                  results: [{ fileName: "a.js" }, { fileName: "b.js" }],
                  startedAt: "2026-12-16T10:00:02.000Z",
                  completedAt: "2026-12-16T10:00:05.000Z",
                },
                {
                  id: 4,
                  threadId: 0,
                  providerTurnId: 1,
                  ordinal: 3,
                  type: "approval_request",
                  status: "completed",
                  appName: "git push",
                  startedAt: "2026-12-16T10:00:05.000Z",
                  completedAt: "2026-12-16T10:00:07.000Z",
                },
                {
                  id: 5,
                  threadId: 0,
                  providerTurnId: 1,
                  ordinal: 4,
                  type: "command_execution",
                  status: "completed",
                  input: "npm test",
                  exitCode: 2,
                  startedAt: "2026-12-16T10:00:07.000Z",
                  completedAt: "2026-12-16T10:00:09.000Z",
                },
                {
                  id: 6,
                  threadId: 0,
                  providerTurnId: 1,
                  ordinal: 5,
                  type: "command_execution",
                  status: "cancelled",
                  toolNonExecutionKind: "declined",
                  input: "rm -rf /",
                  startedAt: "2026-12-16T10:00:07.000Z",
                  completedAt: "2026-12-16T10:00:08.000Z",
                },
              ],
            },
          },
        ],
      })
    );

    const analysis = store.getThreadAnalysis();
    const turn = analysis.currentTurn;
    assert.ok(turn);
    assert.equal(turn.wallMs, 10000);
    assert.equal(turn.toolExecMs, 6000);
    assert.equal(turn.humanWaitMs, 2000);
    assert.equal(turn.modelMs, 2000);
    assert.equal(turn.cumulativeToolMs, 8000); // 3s + 3s + 2s
    assert.equal(turn.parallelSavedMs, 2000); // 8s - 6s
    assert.equal(turn.toolCallCount, 4); // includes declined call in count
    assert.equal(turn.failedCount, 1);
    assert.equal(turn.declinedCount, 1);
    assert.equal(turn.humanWaitCount, 1);
    assert.equal(turn.slowestTool.id, "cmd-1");
    assert.equal(turn.slowestTool.durationMs, 3000);

    // Waterfall offsets
    assert.equal(turn.waterfall.length, 5);
    assert.equal(turn.waterfall[0].offsetPct, 10);
    assert.equal(turn.waterfall[0].widthPct, 30);
    assert.equal(turn.waterfall[2].toolKey, "Approval");
    assert.equal(turn.waterfall[2].offsetPct, 50);
    assert.equal(turn.waterfall[2].widthPct, 20);

    // Breakdown ranking: Shell (5s, 3 calls incl. 1 declined, 1 failed) > File Search (3s, 1 call)
    assert.equal(turn.breakdown.length, 2);
    assert.equal(turn.breakdown[0].toolKey, "Shell");
    assert.equal(turn.breakdown[0].totalMs, 5000);
    assert.equal(turn.breakdown[0].failedCount, 1);
    assert.equal(turn.breakdown[0].avgMs, 2500); // 5000 / 2 executed calls
    assert.equal(turn.breakdown[1].toolKey, "File Search");
    assert.equal(turn.breakdown[1].totalMs, 3000);

    // Cross-session persistence (declined and approval are excluded from tool history)
    const hist = store.getHistoryAnalysis();
    assert.equal(hist.totals.calls, 3);
    assert.equal(hist.totals.totalDurationMs, 8000);
    assert.equal(hist.totals.failedCount, 1);

    // Reloading into a new store preserves persisted history
    const reloaded = new ToolProfilerStore({ now: () => clock, storage });
    assert.equal(reloaded.getHistoryAnalysis().totals.calls, 3);
    reloaded.clearHistory();
    assert.equal(reloaded.getHistoryAnalysis().totals.calls, 0);
  });

  it("tracks live running tool and human-wait timers before completion", () => {
    let clock = Date.parse("2026-12-16T11:00:00.000Z");
    const store = new ToolProfilerStore({ now: () => clock });

    store.handleOutboundMessage(
      JSON.stringify({
        _tag: "Request",
        id: "req-2",
        tag: "orchestration.subscribeThread",
        payload: { threadId: "thread-live" },
      })
    );

    store.handleInboundMessage(
      JSON.stringify({
        _tag: "Chunk",
        requestId: "req-2",
        values: [
          {
            kind: "event",
            event: {
              type: "provider-turn.updated",
              payload: {
                id: "turn-live",
                threadId: "thread-live",
                ordinal: 1,
                status: "running",
                startedAt: "2026-12-16T11:00:00.000Z",
              },
            },
          },
          {
            kind: "event",
            event: {
              type: "turn-item.updated",
              payload: {
                id: "mcp-1",
                threadId: "thread-live",
                providerTurnId: "turn-live",
                type: "dynamic_tool",
                toolName: "mcp__linear__search_issues",
                status: "running",
                startedAt: "2026-12-16T11:00:01.000Z",
              },
            },
          },
        ],
      })
    );

    clock += 3500;
    const live = store.getThreadAnalysis().currentTurn;
    assert.equal(live.isRunning, true);
    assert.equal(live.activeToolCount, 1);
    assert.equal(live.toolExecMs, 2500);
    assert.equal(live.modelMs, 1000);
    assert.equal(live.waterfall[0].toolKey, "linear/search_issues");
    assert.equal(live.waterfall[0].outcome, "running");
  });
});
