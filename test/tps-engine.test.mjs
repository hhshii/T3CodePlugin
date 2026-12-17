import assert from "node:assert/strict";
import { describe, it } from "node:test";
import "../src/core/tps-engine.js";

const {
  TpsStore,
  decodeCompactIds,
  estimateTokensFromText,
  sumMergedIntervals,
  formatDuration,
  formatTtft,
  formatModelName,
} = globalThis.T3TpsEngine;

describe("estimateTokensFromText", () => {
  it("estimates English and CJK text differently", () => {
    assert.equal(estimateTokensFromText(""), 0);
    assert.equal(estimateTokensFromText("abcdefgh"), 2); // 8 / 4
    assert.equal(estimateTokensFromText("你好世界你好"), 4); // 6 / 1.5
  });
});

describe("sumMergedIntervals", () => {
  it("merges overlapping tool intervals and clips to turn bounds", () => {
    const total = sumMergedIntervals(
      [
        { startMs: 900, endMs: 2500 },
        { startMs: 2000, endMs: 4000 },
        { startMs: 6000, endMs: 8500 },
      ],
      1000,
      8000
    );
    // [1000, 4000] = 3000ms + [6000, 8000] = 2000ms
    assert.equal(total, 5000);
  });
});

describe("decodeCompactIds", () => {
  it("hydrates compact numeric IDs in snapshot projections", () => {
    const frame = {
      kind: "snapshot",
      ids: ["thread-1", "turn-1", "item-1"],
      projection: {
        thread: { id: 0, title: "Demo" },
        providerTurns: [{ id: 1, threadId: 0, status: "completed" }],
        turnItems: [{ id: 2, threadId: 0, providerTurnId: 1, type: "command_execution" }],
      },
    };
    decodeCompactIds(frame);
    assert.equal(frame.projection.thread.id, "thread-1");
    assert.equal(frame.projection.providerTurns[0].id, "turn-1");
    assert.equal(frame.projection.turnItems[0].providerTurnId, "turn-1");
  });
});

describe("TpsStore end-to-end RPC flow", () => {
  it("computes live estimated TPS during streaming and exact tool-excluded TPS on completion", () => {
    let clock = Date.parse("2026-12-16T10:00:00.000Z");
    const store = new TpsStore({ now: () => clock });

    // 1. Client subscribes to thread
    store.handleOutboundMessage(
      JSON.stringify({
        _tag: "Request",
        id: "req-1",
        tag: "orchestration.subscribeThread",
        payload: { threadId: "thread-abc" },
      })
    );

    // 2. Turn starts
    store.handleInboundMessage(
      JSON.stringify({
        _tag: "Chunk",
        requestId: "req-1",
        values: [
          {
            kind: "event",
            sequence: 1,
            event: {
              type: "provider-turn.updated",
              payload: {
                id: "turn-1",
                threadId: "thread-abc",
                ordinal: 1,
                status: "running",
                model: "openai/gpt-6.3-astra",
                startedAt: "2026-12-16T10:00:00.000Z",
                completedAt: null,
              },
            },
          },
        ],
      })
    );

    // 3. Streaming text-delta chunks arrive over 2 seconds (400 ASCII chars -> ~100 tokens)
    clock += 1000;
    store.handleInboundMessage(
      JSON.stringify({
        _tag: "Chunk",
        requestId: "req-1",
        values: [
          {
            kind: "text-delta",
            sequence: 2,
            target: "message",
            id: "msg-1",
            chunk: "a".repeat(200),
            occurredAt: new Date(clock).toISOString(),
          },
        ],
      })
    );
    clock += 1000;
    store.handleInboundMessage(
      JSON.stringify({
        _tag: "Chunk",
        requestId: "req-1",
        values: [
          {
            kind: "text-delta",
            sequence: 3,
            target: "message",
            id: "msg-1",
            chunk: "b".repeat(200),
            occurredAt: new Date(clock).toISOString(),
          },
        ],
      })
    );

    const liveSummary = store.getThreadSummary();
    assert.equal(liveSummary.currentTurn.isRunning, true);
    assert.equal(liveSummary.currentTurn.isEstimated, true);
    assert.equal(liveSummary.currentTurn.model, "gpt-6.3-astra");
    assert.equal(liveSummary.currentTurn.outputTokens, 100);
    assert.equal(liveSummary.currentTurn.ttftMs, 1000);
    assert.equal(liveSummary.currentTurn.ttftPending, false);
    assert.ok(liveSummary.currentTurn.displayTps > 40);

    // 4. A tool executes for 6 seconds (from +2s to +8s)
    store.handleInboundMessage(
      JSON.stringify({
        _tag: "Chunk",
        requestId: "req-1",
        values: [
          {
            kind: "event",
            sequence: 4,
            event: {
              type: "turn-item.updated",
              payload: {
                id: "cmd-1",
                threadId: "thread-abc",
                providerTurnId: "turn-1",
                type: "command_execution",
                status: "completed",
                startedAt: "2026-12-16T10:00:02.000Z",
                completedAt: "2026-12-16T10:00:08.000Z",
              },
            },
          },
        ],
      })
    );

    // 5. Turn completes at +10s with 400 exact output tokens -> 10s wall, 6s tool, 4s gen => 100 tok/s gen TPS, 40 tok/s wall TPS
    clock = Date.parse("2026-12-16T10:00:10.000Z");
    store.handleInboundMessage(
      JSON.stringify({
        _tag: "Chunk",
        requestId: "req-1",
        values: [
          {
            kind: "event",
            sequence: 5,
            event: {
              type: "provider-turn.updated",
              payload: {
                id: "turn-1",
                threadId: "thread-abc",
                ordinal: 1,
                status: "completed",
                model: "openai/gpt-6.3-astra",
                startedAt: "2026-12-16T10:00:00.000Z",
                completedAt: "2026-12-16T10:00:10.000Z",
                turnTokenUsage: {
                  usageScope: "main_agent",
                  usageStatus: "complete",
                  inputTokens: 1200,
                  outputTokens: 400,
                  reasoningTokens: 120,
                  hasSubagents: false,
                },
              },
            },
          },
        ],
      })
    );

    const doneSummary = store.getThreadSummary();
    assert.equal(doneSummary.currentTurn.isRunning, false);
    assert.equal(doneSummary.currentTurn.isEstimated, false);
    assert.equal(doneSummary.currentTurn.outputTokens, 400);
    assert.equal(doneSummary.currentTurn.reasoningTokens, 120);
    assert.equal(doneSummary.currentTurn.wallMs, 10000);
    assert.equal(doneSummary.currentTurn.toolWaitMs, 6000);
    assert.equal(doneSummary.currentTurn.genMs, 4000);
    assert.equal(doneSummary.currentTurn.ttftMs, 1000);
    // Decode time = (10s - 1s TTFT) - 6s tool wait = 3s -> 400 / 3 = 133.33 tok/s
    assert.equal(doneSummary.currentTurn.decodeMs, 3000);
    assert.ok(Math.abs(doneSummary.currentTurn.decodeTps - 400 / 3) < 0.01);
    assert.equal(doneSummary.currentTurn.genTps, 100);
    assert.equal(doneSummary.currentTurn.wallTps, 40);
    assert.ok(Array.isArray(doneSummary.currentTurn.tpsSeries));
    assert.ok(doneSummary.currentTurn.tpsSeries.length >= 2);
    assert.ok(doneSummary.currentTurn.tpsSeries.every((p) => Number.isFinite(p.elapsedSec) && Number.isFinite(p.tps)));

    const leaderboard = store.getModelLeaderboard();
    assert.equal(leaderboard.length, 1);
    assert.equal(leaderboard[0].model, "gpt-6.3-astra");
    assert.equal(leaderboard[0].avgTps, 100);
    assert.equal(leaderboard[0].avgTtftMs, 1000);
    assert.equal(leaderboard[0].turns, 1);
  });

  it("tracks pending TTFT live before first token arrives and derives TTFT from snapshot items", () => {
    let clock = Date.parse("2026-12-16T11:00:00.000Z");
    const store = new TpsStore({ now: () => clock });

    store.handleOutboundMessage(
      JSON.stringify({
        _tag: "Request",
        id: "req-2",
        tag: "orchestration.subscribeThread",
        payload: { threadId: "thread-ttft" },
      })
    );

    // Running turn with no text-delta yet
    store.handleInboundMessage(
      JSON.stringify({
        _tag: "Chunk",
        requestId: "req-2",
        values: [
          {
            kind: "event",
            sequence: 1,
            event: {
              type: "provider-turn.updated",
              payload: {
                id: "turn-pending",
                threadId: "thread-ttft",
                ordinal: 1,
                status: "running",
                model: "claude-opus-4-6",
                startedAt: "2026-12-16T11:00:00.000Z",
                completedAt: null,
              },
            },
          },
        ],
      })
    );

    clock += 850;
    const waiting = store.getThreadSummary();
    assert.equal(waiting.currentTurn.ttftPending, true);
    assert.equal(waiting.currentTurn.ttftMs, null);
    assert.equal(waiting.currentTurn.liveTtftMs, 850);
    assert.equal(formatTtft(850), "850ms");
    assert.equal(formatTtft(1460), "1.5s");

    // Snapshot with an assistant_message item starting 620ms after turn start
    store.handleInboundMessage(
      JSON.stringify({
        _tag: "Chunk",
        requestId: "req-2",
        values: [
          {
            kind: "snapshot",
            snapshotSequence: 10,
            projection: {
              thread: { id: "thread-snap", title: "Snap" },
              turnItems: [
                {
                  id: "item-a",
                  threadId: "thread-snap",
                  providerTurnId: "turn-snap",
                  type: "assistant_message",
                  status: "completed",
                  startedAt: "2026-12-16T12:00:00.620Z",
                  completedAt: "2026-12-16T12:00:03.620Z",
                },
              ],
              providerTurns: [
                {
                  id: "turn-snap",
                  threadId: "thread-snap",
                  ordinal: 1,
                  status: "completed",
                  model: "claude-opus-4-6",
                  startedAt: "2026-12-16T12:00:00.000Z",
                  completedAt: "2026-12-16T12:00:03.620Z",
                  turnTokenUsage: {
                    usageScope: "main_agent",
                    usageStatus: "complete",
                    inputTokens: 500,
                    outputTokens: 300,
                    hasSubagents: false,
                  },
                },
              ],
            },
          },
        ],
      })
    );

    const snapSummary = store.getThreadSummary("thread-snap");
    assert.equal(snapSummary.currentTurn.ttftMs, 620);
    assert.equal(snapSummary.currentTurn.decodeMs, 3000);
    assert.equal(snapSummary.currentTurn.decodeTps, 100);
    assert.ok(Array.isArray(snapSummary.currentTurn.tpsSeries));
    assert.ok(snapSummary.currentTurn.tpsSeries.length >= 3);
    assert.equal(snapSummary.currentTurn.tpsSeries[0].elapsedSec, 0);
    assert.equal(snapSummary.currentTurn.tpsSeries[0].tps, 0);
  });

  it("formats durations and model names cleanly", () => {
    assert.equal(formatDuration(98000), "1m 38s");
    assert.equal(formatDuration(4250), "4.3s");
    assert.equal(formatModelName("anthropic/claude-opus-4-6"), "claude-opus-4-6");
  });

  it("maintains a 100-point FIFO sliding window and isolates main vs side chat threads", () => {
    let clock = Date.parse("2026-12-16T13:00:00.000Z");
    const store = new TpsStore({ now: () => clock, autoSwitchOnSubscribe: false });
    store.setActiveThreadId("thread-main");

    // Subscribe main chat and side chat concurrently
    store.handleOutboundMessage(
      JSON.stringify({
        _tag: "Request",
        id: "req-main",
        tag: "orchestration.subscribeThread",
        payload: { threadId: "thread-main" },
      })
    );
    store.handleOutboundMessage(
      JSON.stringify({
        _tag: "Request",
        id: "req-side",
        tag: "orchestration.subscribeThread",
        payload: { threadId: "thread-side" },
      })
    );
    // Side chat subscription must not hijack activeThreadId
    assert.equal(store.activeThreadId, "thread-main");

    // Start turns on both threads
    store.handleInboundMessage(
      JSON.stringify({
        _tag: "Chunk",
        requestId: "req-main",
        values: [
          {
            kind: "event",
            sequence: 1,
            event: {
              type: "provider-turn.updated",
              payload: {
                id: "turn-main-1",
                threadId: "thread-main",
                ordinal: 1,
                status: "running",
                model: "google/gemini-4-neon",
                startedAt: new Date(clock).toISOString(),
              },
            },
          },
        ],
      })
    );
    store.handleInboundMessage(
      JSON.stringify({
        _tag: "Chunk",
        requestId: "req-side",
        values: [
          {
            kind: "event",
            sequence: 1,
            event: {
              type: "provider-turn.updated",
              payload: {
                id: "turn-side-1",
                threadId: "thread-side",
                ordinal: 1,
                status: "running",
                model: "anthropic/claude-sonnet-4-6",
                startedAt: new Date(clock).toISOString(),
              },
            },
          },
        ],
      })
    );

    // Emit 120 buckets (500ms apart = 60s) on main thread, and 3 buckets on side thread
    for (let i = 1; i <= 120; i++) {
      clock += 500;
      store.handleInboundMessage(
        JSON.stringify({
          _tag: "Chunk",
          requestId: "req-main",
          values: [
            {
              kind: "text-delta",
              sequence: i + 1,
              target: "message",
              id: "msg-main",
              chunk: "a".repeat(80),
              occurredAt: new Date(clock).toISOString(),
            },
          ],
        })
      );
      if (i <= 3) {
        store.handleInboundMessage(
          JSON.stringify({
            _tag: "Chunk",
            requestId: "req-side",
            values: [
              {
                kind: "text-delta",
                sequence: i + 1,
                target: "message",
                id: "msg-side",
                chunk: "b".repeat(200),
                occurredAt: new Date(clock).toISOString(),
              },
            ],
          })
        );
      }
    }

    const mainSummary = store.getThreadSummary("thread-main");
    const sideSummary = store.getThreadSummary("thread-side");
    assert.equal(mainSummary.currentTurn.model, "gemini-4-neon");
    assert.equal(sideSummary.currentTurn.model, "claude-sonnet-4-6");
    // Sliding window capped at 100 points and oldest bins evicted
    assert.equal(mainSummary.currentTurn.tpsSeries.length, 100);
    assert.ok(mainSummary.currentTurn.tpsSeries[0].elapsedSec >= 9);
    assert.ok(mainSummary.currentTurn.tpsSeries[99].elapsedSec >= 59);
    // Side chat retains its own independent token count
    assert.equal(sideSummary.currentTurn.outputTokens, 150);
  });

  it("avoids fake 0s ramp when joining mid-turn and keeps series strictly monotonic on out-of-order timestamps", () => {
    const turnStart = Date.parse("2026-12-16T14:00:00.000Z");
    let clock = turnStart + 115000; // Reloaded 115s into a running turn
    const store = new TpsStore({ now: () => clock });

    store.handleOutboundMessage(
      JSON.stringify({
        _tag: "Request",
        id: "req-mid",
        tag: "orchestration.subscribeThread",
        payload: { threadId: "thread-mid" },
      })
    );
    store.handleInboundMessage(
      JSON.stringify({
        _tag: "Chunk",
        requestId: "req-mid",
        values: [
          {
            kind: "event",
            sequence: 1,
            event: {
              type: "provider-turn.updated",
              payload: {
                id: "turn-mid",
                threadId: "thread-mid",
                ordinal: 1,
                status: "running",
                model: "google/gemini-4-neon",
                startedAt: new Date(turnStart).toISOString(),
              },
            },
          },
        ],
      })
    );

    // Emit live chunks starting at +115s, including an out-of-order timestamp (+114s after +116s)
    const offsets = [115000, 116000, 114000, 117000, 118000];
    offsets.forEach((off, idx) => {
      clock = Math.max(clock, turnStart + off);
      store.handleInboundMessage(
        JSON.stringify({
          _tag: "Chunk",
          requestId: "req-mid",
          values: [
            {
              kind: "text-delta",
              sequence: idx + 2,
              target: "message",
              id: "m-mid",
              chunk: "x".repeat(200),
              occurredAt: new Date(turnStart + off).toISOString(),
            },
          ],
        })
      );
    });

    const summary = store.getThreadSummary("thread-mid");
    const pts = summary.currentTurn.tpsSeries;
    assert.ok(pts.length >= 2);
    // Must NOT connect back to 0s when joined 115s into the turn
    assert.ok(pts[0].elapsedSec >= 110);
    // Strictly increasing X-axis (no backward hook)
    for (let i = 1; i < pts.length; i++) {
      assert.ok(pts[i].elapsedSec > pts[i - 1].elapsedSec);
    }
  });

  it("tracks live TPS immediately from turn-item.updated reasoning text and tool call inputs without double-counting text-delta", () => {
    const start = Date.parse("2026-12-16T15:00:00.000Z");
    let clock = start;
    const store = new TpsStore({ now: () => clock });

    store.handleOutboundMessage(
      JSON.stringify({
        _tag: "Request",
        id: "req-reas",
        tag: "orchestration.subscribeThread",
        payload: { threadId: "thread-reas" },
      })
    );
    store.handleInboundMessage(
      JSON.stringify({
        _tag: "Chunk",
        requestId: "req-reas",
        values: [
          {
            kind: "event",
            sequence: 1,
            event: {
              type: "provider-turn.updated",
              payload: {
                id: "turn-reas",
                threadId: "thread-reas",
                ordinal: 1,
                status: "running",
                model: "google/gemini-4-neon",
                startedAt: new Date(start).toISOString(),
              },
            },
          },
        ],
      })
    );

    // 1. Reasoning arrives via turn-item.updated (no text-delta!) at +2s
    clock = start + 2000;
    store.handleInboundMessage(
      JSON.stringify({
        _tag: "Chunk",
        requestId: "req-reas",
        values: [
          {
            kind: "event",
            sequence: 2,
            event: {
              type: "turn-item.updated",
              payload: {
                id: "reas-1",
                threadId: "thread-reas",
                providerTurnId: "turn-reas",
                type: "reasoning",
                status: "running",
                text: "a".repeat(400), // ~100 tokens
                startedAt: new Date(start + 1000).toISOString(),
                updatedAt: new Date(clock).toISOString(),
              },
            },
          },
        ],
      })
    );

    const afterReas = store.getThreadSummary("thread-reas").currentTurn;
    assert.equal(afterReas.ttftPending, false);
    assert.equal(afterReas.outputTokens, 100);
    assert.ok(afterReas.displayTps > 50);
    assert.ok(afterReas.tpsSeries.length >= 2);

    // 2. Command execution tool call input arrives via turn-item.updated at +3s
    clock = start + 3000;
    store.handleInboundMessage(
      JSON.stringify({
        _tag: "Chunk",
        requestId: "req-reas",
        values: [
          {
            kind: "event",
            sequence: 3,
            event: {
              type: "turn-item.updated",
              payload: {
                id: "cmd-1",
                threadId: "thread-reas",
                providerTurnId: "turn-reas",
                type: "command_execution",
                status: "completed",
                input: "b".repeat(400), // ~100 tokens of model-generated command
                output: "c".repeat(4000), // tool output must NOT be counted as model output
                startedAt: new Date(start + 2500).toISOString(),
                completedAt: new Date(clock).toISOString(),
                updatedAt: new Date(clock).toISOString(),
              },
            },
          },
        ],
      })
    );

    const afterCmd = store.getThreadSummary("thread-reas").currentTurn;
    assert.equal(afterCmd.outputTokens, 200);

    // 3. Streaming text-delta followed by turn-item.updated carrying the same text must NOT double-count
    clock = start + 4000;
    store.handleInboundMessage(
      JSON.stringify({
        _tag: "Chunk",
        requestId: "req-reas",
        values: [
          {
            kind: "event",
            sequence: 4,
            event: {
              type: "turn-item.updated",
              payload: {
                id: "msg-item-1",
                threadId: "thread-reas",
                providerTurnId: "turn-reas",
                type: "assistant_message",
                status: "running",
                text: "",
                startedAt: new Date(clock).toISOString(),
                updatedAt: new Date(clock).toISOString(),
              },
            },
          },
          {
            kind: "text-delta",
            sequence: 5,
            target: "message",
            id: "m1",
            mirrorItemId: "msg-item-1",
            offset: 0,
            chunk: "d".repeat(200), // +50 tokens
            occurredAt: new Date(clock).toISOString(),
          },
          {
            kind: "event",
            sequence: 6,
            event: {
              type: "turn-item.updated",
              payload: {
                id: "msg-item-1",
                threadId: "thread-reas",
                providerTurnId: "turn-reas",
                type: "assistant_message",
                status: "completed",
                text: "d".repeat(200), // already observed via text-delta
                startedAt: new Date(clock).toISOString(),
                completedAt: new Date(clock).toISOString(),
                updatedAt: new Date(clock).toISOString(),
              },
            },
          },
        ],
      })
    );

    const afterDedup = store.getThreadSummary("thread-reas").currentTurn;
    assert.equal(afterDedup.outputTokens, 250);
  });
});
