/**
 * T3CodePlugin — Tool Profiler calculation & state engine.
 *
 * Pure, dependency-free module usable both in the browser (attaches to
 * `globalThis.T3ToolProfilerEngine`) and in Node.js (via module exports).
 *
 * Tracks T3 Code `turnItems` and `providerTurns` over WebSocket RPC to compute:
 * - Per-turn Model vs. Tool vs. Human-Wait time breakdown (merging parallel intervals)
 * - Parallelism savings (cumulative tool time minus merged wall time)
 * - Waterfall timeline entries with category, detail preview, and outcome
 * - Per-tool aggregated rankings across Turn, Thread, and persistent cross-session History
 */
(function initT3ToolProfilerEngine(root) {
  "use strict";

  const IGNORED_ITEM_TYPES = new Set([
    "user_message",
    "assistant_message",
    "reasoning",
    "proposed_plan",
    "todo_list",
    "notification",
    "context_handoff",
    "system_notice",
    "checkpoint",
    "fork",
    "compaction",
    "error",
    "run_interrupt_request",
    "run_interrupt_result",
    "thread_created",
  ]);

  const HUMAN_WAIT_ITEM_TYPES = new Set([
    "approval_request",
    "user_input_request",
    "secret_request",
    "handoff_request",
    "link_request",
  ]);

  const ACTIVE_STATUSES = new Set([
    "pending",
    "running",
    "in_progress",
    "started",
    "waiting",
  ]);

  const TERMINAL_STATUSES = new Set([
    "completed",
    "failed",
    "cancelled",
    "interrupted",
  ]);

  const STORAGE_KEY = "t3code-plugin:tool-profiler:history:v1";
  const MAX_HISTORY_ITEMS = 500;

  function isPlainObject(value) {
    return typeof value === "object" && value !== null && !Array.isArray(value);
  }

  function parseTimestampMs(value) {
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string" && value.length > 0) {
      const parsed = Date.parse(value);
      return Number.isFinite(parsed) ? parsed : null;
    }
    return null;
  }

  function truncate(text, maxLen = 58) {
    if (typeof text !== "string") return "";
    const singleLine = text.replace(/\s+/g, " ").trim();
    if (!singleLine) return "";
    if (singleLine.length <= maxLen) return singleLine;
    return `${singleLine.slice(0, maxLen - 1)}…`;
  }

  function shortFilePath(filePath) {
    if (typeof filePath !== "string" || !filePath.trim()) return "";
    const parts = filePath.trim().replaceAll("\\", "/").split("/").filter(Boolean);
    if (parts.length <= 2) return parts.join("/");
    return `${parts[parts.length - 2]}/${parts[parts.length - 1]}`;
  }

  function decodeCompactIds(frame) {
    if (!isPlainObject(frame) || !Array.isArray(frame.ids)) return frame;
    const table = frame.ids;
    const isIdKey = (key) => key === "id" || key.endsWith("Id");
    const isIdArrayKey = (key) => key.endsWith("Ids");

    const hydrateObject = (obj) => {
      if (!isPlainObject(obj)) return;
      for (const key of Object.keys(obj)) {
        const val = obj[key];
        if (typeof val === "number" && isIdKey(key) && val >= 0 && val < table.length) {
          obj[key] = table[val];
        } else if (Array.isArray(val) && isIdArrayKey(key)) {
          for (let i = 0; i < val.length; i++) {
            if (typeof val[i] === "number" && val[i] >= 0 && val[i] < table.length) {
              val[i] = table[i];
            }
          }
        } else if (key === "item" && isPlainObject(val)) {
          hydrateObject(val);
        }
      }
    };

    const target = isPlainObject(frame.projection) ? frame.projection : frame;
    for (const key of Object.keys(target)) {
      const val = target[key];
      if (Array.isArray(val)) {
        for (const entry of val) {
          if (isPlainObject(entry)) hydrateObject(entry);
        }
      } else if (isPlainObject(val)) {
        hydrateObject(val);
      }
    }
    return frame;
  }

  function sumMergedIntervals(intervals, clipStart, clipEnd) {
    if (!Array.isArray(intervals) || intervals.length === 0) return 0;
    if (!Number.isFinite(clipStart) || !Number.isFinite(clipEnd) || clipEnd <= clipStart) {
      return 0;
    }

    const clipped = [];
    for (const interval of intervals) {
      const s = Math.max(clipStart, interval.startMs);
      const e = Math.min(clipEnd, interval.endMs);
      if (Number.isFinite(s) && Number.isFinite(e) && e > s) {
        clipped.push([s, e]);
      }
    }
    if (clipped.length === 0) return 0;

    clipped.sort((a, b) => a[0] - b[0]);
    let total = 0;
    let curStart = clipped[0][0];
    let curEnd = clipped[0][1];

    for (let i = 1; i < clipped.length; i++) {
      const [s, e] = clipped[i];
      if (s <= curEnd) {
        if (e > curEnd) curEnd = e;
      } else {
        total += curEnd - curStart;
        curStart = s;
        curEnd = e;
      }
    }
    total += curEnd - curStart;
    return total;
  }

  function normalizeDynamicToolName(rawName) {
    if (typeof rawName !== "string" || !rawName.trim()) return "Dynamic Tool";
    const cleaned = rawName.trim();
    // Common MCP naming: mcp__server__tool or mcp__server_name__action
    if (cleaned.startsWith("mcp__")) {
      const rest = cleaned.slice(5);
      const sepIdx = rest.indexOf("__");
      if (sepIdx > 0 && sepIdx < rest.length - 2) {
        return `${rest.slice(0, sepIdx)}/${rest.slice(sepIdx + 2)}`;
      }
      return rest;
    }
    return cleaned;
  }

  function extractInputPreview(input) {
    if (typeof input === "string") return truncate(input, 56);
    if (!isPlainObject(input)) return "";
    const preferredKeys = [
      "command",
      "cmd",
      "path",
      "filePath",
      "file_path",
      "pattern",
      "query",
      "url",
      "description",
      "prompt",
      "name",
    ];
    for (const key of preferredKeys) {
      if (typeof input[key] === "string" && input[key].trim()) {
        return truncate(input[key], 56);
      }
    }
    return "";
  }

  /**
   * Classifies a T3 Code turn item into either `null` (ignored),
   * `kind: "human_wait"`, or `kind: "tool"`.
   */
  function classifyTurnItem(item) {
    if (!isPlainObject(item) || typeof item.type !== "string") return null;
    if (IGNORED_ITEM_TYPES.has(item.type)) return null;

    if (HUMAN_WAIT_ITEM_TYPES.has(item.type)) {
      let toolKey = "Human Wait";
      let detail = "";
      if (item.type === "approval_request") {
        toolKey = "Approval";
        detail = truncate(item.appName || item.title || item.prompt || item.requestKind || "");
      } else if (item.type === "user_input_request") {
        toolKey = "User Input";
        const firstQ = Array.isArray(item.questions) && item.questions[0]
          ? item.questions[0].header || item.questions[0].question || ""
          : "";
        detail = truncate(item.title || firstQ);
      } else if (item.type === "secret_request") {
        toolKey = "Secret";
        detail = truncate(item.label || item.reason || item.title || "");
      } else if (item.type === "handoff_request") {
        toolKey = "Handoff";
        detail = truncate(item.label || item.title || "");
      } else if (item.type === "link_request") {
        toolKey = "Link";
        detail = truncate(item.label || item.title || item.url || "");
      }
      return {
        kind: "human_wait",
        category: "human",
        toolKey,
        detail,
      };
    }

    if (item.type === "command_execution") {
      const cmdLine = typeof item.input === "string"
        ? item.input.split(/\r?\n/).find((l) => l.trim().length > 0) || ""
        : "";
      return {
        kind: "tool",
        category: "shell",
        toolKey: "Shell",
        detail: truncate(cmdLine || item.title || ""),
      };
    }

    if (item.type === "file_change") {
      const filePart = shortFilePath(item.fileName || "") || truncate(item.title || "");
      const hasDiffCounts = typeof item.additions === "number" || typeof item.deletions === "number";
      const diffPart = hasDiffCounts
        ? ` (+${item.additions || 0}/-${item.deletions || 0})`
        : "";
      return {
        kind: "tool",
        category: "file",
        toolKey: "File Edit",
        detail: truncate(`${filePart}${diffPart}`),
      };
    }

    if (item.type === "file_search") {
      const count = Array.isArray(item.results) ? ` (${item.results.length})` : "";
      return {
        kind: "tool",
        category: "search",
        toolKey: "File Search",
        detail: truncate(`${item.pattern || item.title || ""}${count}`),
      };
    }

    if (item.type === "web_search") {
      const firstPattern = Array.isArray(item.patterns) && item.patterns[0] ? item.patterns[0] : "";
      const count = Array.isArray(item.results) ? ` (${item.results.length})` : "";
      return {
        kind: "tool",
        category: "search",
        toolKey: "Web Search",
        detail: truncate(`${firstPattern || item.title || ""}${count}`),
      };
    }

    if (item.type === "subagent" || item.type === "collab_agent_tool_call") {
      return {
        kind: "tool",
        category: "subagent",
        toolKey: "Subagent",
        detail: truncate(item.title || item.prompt || ""),
      };
    }

    if (item.type === "dynamic_tool" || item.type === "mcp_tool_call" || item.type === "dynamic_tool_call") {
      const rawName = item.toolName || item.name || item.title || item.type;
      const toolKey = normalizeDynamicToolName(rawName);
      const isMcpLike =
        item.type === "mcp_tool_call" ||
        (typeof rawName === "string" && (rawName.startsWith("mcp__") || rawName.includes("/") || rawName.includes(":")));
      const category = isMcpLike
        ? "mcp"
        : item.toolSurface === "browser" || item.toolSurface === "computer"
          ? "mcp"
          : "tool";
      const rawDetail =
        (item.title && item.title !== rawName && item.title !== toolKey ? item.title : "") ||
        (item.viewedImagePath ? shortFilePath(item.viewedImagePath) : "") ||
        extractInputPreview(item.input);
      return {
        kind: "tool",
        category,
        toolKey,
        detail: truncate(rawDetail),
      };
    }

    if (item.type === "image_view") {
      return {
        kind: "tool",
        category: "file",
        toolKey: "Image View",
        detail: shortFilePath(item.viewedImagePath || item.title || ""),
      };
    }

    return {
      kind: "tool",
      category: "tool",
      toolKey: truncate(item.toolName || item.type, 32),
      detail: truncate(item.title || ""),
    };
  }

  function resolveItemOutcome(item) {
    if (item.toolNonExecutionKind === "declined") return "declined";
    const isActive = ACTIVE_STATUSES.has(item.status) && !item.completedAt;
    if (isActive) return "running";
    if (item.status === "failed") return "failed";
    if (typeof item.exitCode === "number" && item.exitCode !== 0) return "failed";
    if (item.outputIndicatesFailure === true) return "failed";
    if (item.status === "cancelled" || item.status === "interrupted") return "stopped";
    return "completed";
  }

  function formatDuration(ms) {
    if (!Number.isFinite(ms) || ms < 0) return "0ms";
    if (ms < 1000) return `${Math.round(ms)}ms`;
    const totalSeconds = ms / 1000;
    if (totalSeconds < 60) return `${totalSeconds.toFixed(1)}s`;
    const mins = Math.floor(totalSeconds / 60);
    const secs = Math.floor(totalSeconds % 60);
    return `${mins}m ${secs}s`;
  }

  function formatPct(value) {
    if (!Number.isFinite(value) || value <= 0) return "0%";
    if (value < 1) return "<1%";
    return `${Math.round(value)}%`;
  }

  /**
   * Aggregates an array of tool/human entries by `toolKey`.
   */
  function aggregateToolEntries(entries) {
    const byKey = new Map();
    let totalDurationMs = 0;

    for (const entry of entries) {
      if (!entry || !entry.toolKey) continue;
      let agg = byKey.get(entry.toolKey);
      if (!agg) {
        agg = {
          toolKey: entry.toolKey,
          category: entry.category || "tool",
          kind: entry.kind || "tool",
          calls: 0,
          totalMs: 0,
          maxMs: 0,
          failedCount: 0,
          declinedCount: 0,
          runningCount: 0,
        };
        byKey.set(entry.toolKey, agg);
      }
      agg.calls += 1;
      const dur = entry.outcome === "declined" ? 0 : Math.max(0, entry.durationMs || 0);
      agg.totalMs += dur;
      totalDurationMs += dur;
      if (dur > agg.maxMs) agg.maxMs = dur;
      if (entry.outcome === "failed") agg.failedCount += 1;
      if (entry.outcome === "declined") agg.declinedCount += 1;
      if (entry.outcome === "running") agg.runningCount += 1;
    }

    return [...byKey.values()]
      .map((agg) => {
        const executedCalls = Math.max(0, agg.calls - agg.declinedCount);
        return {
          ...agg,
          avgMs: executedCalls > 0 ? agg.totalMs / executedCalls : 0,
          failureRate: executedCalls > 0 ? agg.failedCount / executedCalls : 0,
          sharePct: totalDurationMs > 0 ? (agg.totalMs / totalDurationMs) * 100 : 0,
        };
      })
      .sort((a, b) => b.totalMs - a.totalMs || b.calls - a.calls || a.toolKey.localeCompare(b.toolKey));
  }

  /**
   * Analyzes a single turn's tool calls, human waits, concurrency savings, and waterfall bars.
   */
  function analyzeTurnTools(turn, rawItems, nowMs) {
    const isRunning = turn.status === "running" || turn.status === "pending";
    const parsedItems = [];
    let earliestItemStart = null;
    let latestItemEnd = null;

    for (const item of rawItems) {
      const classified = classifyTurnItem(item);
      if (!classified) continue;

      const outcome = resolveItemOutcome(item);
      const startMs = parseTimestampMs(item.startedAt) ?? parseTimestampMs(item.updatedAt);
      if (startMs === null) continue;

      const endMs =
        outcome === "declined"
          ? startMs
          : parseTimestampMs(item.completedAt) ??
            (outcome === "running" ? Math.max(nowMs, startMs) : parseTimestampMs(item.updatedAt) ?? startMs);

      const safeEndMs = Math.max(startMs, endMs);
      if (earliestItemStart === null || startMs < earliestItemStart) earliestItemStart = startMs;
      if (latestItemEnd === null || safeEndMs > latestItemEnd) latestItemEnd = safeEndMs;

      parsedItems.push({
        id: item.id,
        ordinal: item.ordinal ?? 0,
        turnId: turn.id,
        threadId: turn.threadId,
        type: item.type,
        kind: classified.kind,
        category: classified.category,
        toolKey: classified.toolKey,
        detail: classified.detail,
        outcome,
        exitCode: typeof item.exitCode === "number" ? item.exitCode : null,
        startedAtMs: startMs,
        completedAtMs: outcome === "running" ? null : safeEndMs,
        endMs: safeEndMs,
        durationMs: outcome === "declined" ? 0 : Math.max(0, safeEndMs - startMs),
      });
    }

    const startMs =
      parseTimestampMs(turn.startedAt) ?? turn.firstSeenAtMs ?? earliestItemStart ?? nowMs;
    const endMs = isRunning
      ? Math.max(nowMs, startMs, latestItemEnd ?? startMs)
      : Math.max(
          startMs,
          parseTimestampMs(turn.completedAt) ?? latestItemEnd ?? turn.lastUpdatedAtMs ?? startMs
        );
    const wallMs = Math.max(0, endMs - startMs);

    const toolIntervals = [];
    const humanIntervals = [];
    let cumulativeToolMs = 0;
    let activeToolCount = 0;
    let activeHumanCount = 0;
    let failedCount = 0;
    let declinedCount = 0;
    let toolCallCount = 0;
    let humanWaitCount = 0;
    let slowestTool = null;

    for (const entry of parsedItems) {
      if (entry.outcome === "failed") failedCount += 1;
      if (entry.outcome === "declined") declinedCount += 1;

      if (entry.kind === "human_wait") {
        humanWaitCount += 1;
        if (entry.outcome === "running") activeHumanCount += 1;
        if (entry.outcome !== "declined" && entry.endMs > entry.startedAtMs) {
          humanIntervals.push({ startMs: entry.startedAtMs, endMs: entry.endMs });
        }
      } else {
        toolCallCount += 1;
        if (entry.outcome === "running") activeToolCount += 1;
        if (entry.outcome !== "declined" && entry.endMs > entry.startedAtMs) {
          toolIntervals.push({ startMs: entry.startedAtMs, endMs: entry.endMs });
          cumulativeToolMs += entry.durationMs;
          if (!slowestTool || entry.durationMs > slowestTool.durationMs) {
            slowestTool = entry;
          }
        }
      }
    }

    const humanWaitMs = sumMergedIntervals(humanIntervals, startMs, endMs);
    const rawToolWallMs = sumMergedIntervals(toolIntervals, startMs, endMs);
    const combinedNonModelMs = sumMergedIntervals([...toolIntervals, ...humanIntervals], startMs, endMs);
    const toolExecMs = Math.max(0, combinedNonModelMs - humanWaitMs);
    const modelMs = Math.max(0, wallMs - combinedNonModelMs);
    const parallelSavedMs = Math.max(0, cumulativeToolMs - rawToolWallMs);

    const modelPct = wallMs > 0 ? (modelMs / wallMs) * 100 : 0;
    const toolPct = wallMs > 0 ? (toolExecMs / wallMs) * 100 : 0;
    const humanPct = wallMs > 0 ? (humanWaitMs / wallMs) * 100 : 0;

    parsedItems.sort(
      (a, b) => a.startedAtMs - b.startedAtMs || a.ordinal - b.ordinal || a.id.localeCompare(b.id)
    );

    const waterfall = parsedItems.map((entry) => {
      const clampedStart = Math.max(startMs, Math.min(endMs, entry.startedAtMs));
      const clampedEnd = Math.max(clampedStart, Math.min(endMs, entry.endMs));
      const offsetPct = wallMs > 0 ? ((clampedStart - startMs) / wallMs) * 100 : 0;
      const rawWidthPct = wallMs > 0 ? ((clampedEnd - clampedStart) / wallMs) * 100 : 0;
      const widthPct =
        entry.outcome === "declined"
          ? 0
          : Math.min(100 - offsetPct, Math.max(1.5, rawWidthPct));

      return {
        ...entry,
        offsetPct,
        widthPct,
      };
    });

    const toolOnlyEntries = waterfall.filter((e) => e.kind === "tool");
    const breakdown = aggregateToolEntries(toolOnlyEntries);

    return {
      turnId: turn.id,
      threadId: turn.threadId,
      ordinal: turn.ordinal ?? 0,
      model: turn.model || null,
      status: turn.status,
      isRunning,
      startedAtMs: startMs,
      completedAtMs: isRunning ? null : endMs,
      wallMs,
      modelMs,
      toolExecMs,
      rawToolWallMs,
      humanWaitMs,
      cumulativeToolMs,
      parallelSavedMs,
      modelPct,
      toolPct,
      humanPct,
      toolCallCount,
      humanWaitCount,
      activeToolCount,
      activeHumanCount,
      failedCount,
      declinedCount,
      slowestTool,
      waterfall,
      breakdown,
    };
  }

  /**
   * Stateful tracker consuming T3 Code WebSocket RPC messages for tool profiling.
   */
  class ToolProfilerStore {
    constructor(options = {}) {
      this.now = typeof options.now === "function" ? options.now : () => Date.now();
      this.storage = options.storage !== undefined ? options.storage : null;
      this.threads = new Map();
      this.requestToThread = new Map();
      this.activeThreadId = null;
      this.listeners = new Set();
      this.history = [];
      this.recordedItemIds = new Set();

      this._loadHistory();
    }

    subscribe(listener) {
      this.listeners.add(listener);
      return () => this.listeners.delete(listener);
    }

    _emit() {
      for (const listener of this.listeners) {
        try {
          listener();
        } catch {
          // Isolate listener errors
        }
      }
    }

    _loadHistory() {
      if (!this.storage) return;
      try {
        const raw = this.storage.getItem(STORAGE_KEY);
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          this.history = parsed.slice(-MAX_HISTORY_ITEMS);
          for (const entry of this.history) {
            if (entry && entry.id) this.recordedItemIds.add(entry.id);
          }
        }
      } catch {
        // Ignore corrupted storage
      }
    }

    _saveHistory() {
      if (!this.storage) return;
      try {
        this.storage.setItem(STORAGE_KEY, JSON.stringify(this.history.slice(-MAX_HISTORY_ITEMS)));
      } catch {
        // Ignore quota errors
      }
    }

    clearHistory() {
      this.history = [];
      this.recordedItemIds.clear();
      this._saveHistory();
      this._emit();
    }

    setActiveThreadId(threadId) {
      if (!threadId || threadId === this.activeThreadId) return;
      this.activeThreadId = threadId;
      this._emit();
    }

    _getOrCreateThread(threadId) {
      let state = this.threads.get(threadId);
      if (!state) {
        state = {
          threadId,
          title: "",
          turns: new Map(),
          items: new Map(),
          lastUpdatedAtMs: this.now(),
        };
        this.threads.set(threadId, state);
      }
      return state;
    }

    _upsertTurn(threadState, rawTurn) {
      if (!isPlainObject(rawTurn) || !rawTurn.id) return;
      const nowMs = this.now();
      let existing = threadState.turns.get(rawTurn.id);
      if (!existing) {
        existing = {
          id: rawTurn.id,
          threadId: threadState.threadId,
          ordinal: rawTurn.ordinal ?? 0,
          status: rawTurn.status || "running",
          model: rawTurn.model || null,
          startedAt: rawTurn.startedAt || null,
          completedAt: rawTurn.completedAt || null,
          firstSeenAtMs: nowMs,
          lastUpdatedAtMs: nowMs,
        };
        threadState.turns.set(rawTurn.id, existing);
      }

      if (typeof rawTurn.ordinal === "number") existing.ordinal = rawTurn.ordinal;
      if (rawTurn.status) existing.status = rawTurn.status;
      if (rawTurn.model) existing.model = rawTurn.model;
      if (rawTurn.startedAt) existing.startedAt = rawTurn.startedAt;
      if (rawTurn.completedAt) existing.completedAt = rawTurn.completedAt;
      existing.lastUpdatedAtMs = nowMs;
      threadState.lastUpdatedAtMs = nowMs;
    }

    _upsertItem(threadState, rawItem) {
      if (!isPlainObject(rawItem)) return;
      const item = isPlainObject(rawItem.item) ? rawItem.item : rawItem;
      if (!item.id) return;

      const existing = threadState.items.get(item.id) || {};
      const merged = {
        ...existing,
        ...item,
        id: item.id,
        type: item.type || existing.type || null,
        status: item.status || existing.status || null,
        providerTurnId: item.providerTurnId || existing.providerTurnId || null,
        ordinal: typeof item.ordinal === "number" ? item.ordinal : existing.ordinal ?? 0,
        startedAt: item.startedAt || existing.startedAt || null,
        completedAt: item.completedAt || existing.completedAt || null,
        updatedAt: item.updatedAt || existing.updatedAt || null,
      };
      threadState.items.set(item.id, merged);
      threadState.lastUpdatedAtMs = this.now();

      // Record terminal tool calls into persistent cross-session history
      if (
        TERMINAL_STATUSES.has(merged.status) &&
        !this.recordedItemIds.has(merged.id)
      ) {
        const classified = classifyTurnItem(merged);
        if (classified && classified.kind === "tool") {
          const outcome = resolveItemOutcome(merged);
          const startMs = parseTimestampMs(merged.startedAt);
          const endMs = parseTimestampMs(merged.completedAt) ?? parseTimestampMs(merged.updatedAt);
          if (outcome !== "declined" && startMs !== null && endMs !== null && endMs >= startMs) {
            this.recordedItemIds.add(merged.id);
            this.history.push({
              id: merged.id,
              threadId: threadState.threadId,
              turnId: merged.providerTurnId || null,
              toolKey: classified.toolKey,
              category: classified.category,
              kind: classified.kind,
              detail: classified.detail,
              outcome,
              exitCode: typeof merged.exitCode === "number" ? merged.exitCode : null,
              durationMs: Math.max(0, endMs - startMs),
              completedAtMs: endMs,
            });
            if (this.history.length > MAX_HISTORY_ITEMS) {
              this.history = this.history.slice(-MAX_HISTORY_ITEMS);
            }
            this._saveHistory();
          }
        }
      }
    }

    _getTurnItems(threadState, turnId) {
      const result = [];
      for (const item of threadState.items.values()) {
        if (item.providerTurnId === turnId) result.push(item);
      }
      return result;
    }

    _ingestProjection(threadId, projection) {
      if (!isPlainObject(projection)) return;
      const resolvedThreadId = projection.thread?.id || threadId;
      if (!resolvedThreadId) return;

      const threadState = this._getOrCreateThread(resolvedThreadId);
      if (projection.thread?.title) threadState.title = projection.thread.title;

      if (Array.isArray(projection.providerTurns)) {
        for (const turn of projection.providerTurns) {
          this._upsertTurn(threadState, turn);
        }
      }
      if (Array.isArray(projection.turnItems)) {
        for (const item of projection.turnItems) {
          this._upsertItem(threadState, item);
        }
      }
      if (Array.isArray(projection.visibleTurnItems)) {
        for (const entry of projection.visibleTurnItems) {
          this._upsertItem(threadState, entry);
        }
      }

      if (!this.activeThreadId) {
        this.activeThreadId = resolvedThreadId;
      }
    }

    _ingestEvent(threadId, event) {
      if (!isPlainObject(event) || typeof event.type !== "string") return false;
      const payload = event.payload;
      const resolvedThreadId =
        threadId || event.threadId || (isPlainObject(payload) ? payload.threadId : null);
      if (!resolvedThreadId) return false;

      const threadState = this._getOrCreateThread(resolvedThreadId);
      if (event.type === "provider-turn.updated") {
        this._upsertTurn(threadState, payload);
        return true;
      }
      if (event.type === "turn-item.updated") {
        this._upsertItem(threadState, payload);
        return true;
      }
      if (event.type === "thread.updated" && isPlainObject(payload) && payload.title) {
        threadState.title = payload.title;
        return true;
      }
      return false;
    }

    _ingestSubscribeFrame(threadId, frame) {
      if (!isPlainObject(frame)) return false;
      decodeCompactIds(frame);

      if (frame.kind === "snapshot" && isPlainObject(frame.projection)) {
        this._ingestProjection(threadId, frame.projection);
        return true;
      }
      if (frame.kind === "event" && isPlainObject(frame.event)) {
        return this._ingestEvent(threadId, frame.event);
      }
      return false;
    }

    _parseRpcMessages(raw) {
      if (typeof raw !== "string") return [];
      const trimmed = raw.trim();
      if (!trimmed || (trimmed[0] !== "{" && trimmed[0] !== "[")) return [];
      try {
        const parsed = JSON.parse(trimmed);
        return Array.isArray(parsed) ? parsed : [parsed];
      } catch {
        return [];
      }
    }

    handleOutboundMessage(raw) {
      const messages = this._parseRpcMessages(raw);
      for (const msg of messages) {
        if (!isPlainObject(msg)) continue;
        if (msg._tag === "Request" && msg.id !== undefined) {
          const tag = msg.tag;
          const threadId = msg.payload?.threadId;
          if (
            threadId &&
            (tag === "orchestration.subscribeThread" ||
              tag === "orchestration.getThreadProjection" ||
              tag === "peerLinks.subscribeThread")
          ) {
            this.requestToThread.set(String(msg.id), threadId);
            if (tag === "orchestration.subscribeThread" || tag === "peerLinks.subscribeThread") {
              this.activeThreadId = threadId;
              this._emit();
            }
          }
        } else if (msg._tag === "Interrupt" && msg.requestId !== undefined) {
          this.requestToThread.delete(String(msg.requestId));
        }
      }
    }

    handleInboundMessage(raw) {
      const messages = this._parseRpcMessages(raw);
      let changed = false;

      for (const msg of messages) {
        if (!isPlainObject(msg)) continue;
        const reqId = msg.requestId !== undefined ? String(msg.requestId) : null;
        const threadId = reqId ? this.requestToThread.get(reqId) || null : null;

        if (msg._tag === "Chunk" && Array.isArray(msg.values)) {
          for (const value of msg.values) {
            if (this._ingestSubscribeFrame(threadId, value)) {
              changed = true;
            }
          }
        } else if (msg._tag === "Exit" && msg.exit?._tag === "Success") {
          const val = msg.exit.value;
          if (isPlainObject(val)) {
            decodeCompactIds(val);
            if (isPlainObject(val.projection)) {
              this._ingestProjection(threadId, val.projection);
              changed = true;
            } else if (Array.isArray(val.providerTurns) || Array.isArray(val.turnItems)) {
              this._ingestProjection(threadId, val);
              changed = true;
            }
          }
          if (reqId) this.requestToThread.delete(reqId);
        }
      }

      if (changed) this._emit();
    }

    getThreadAnalysis(threadId = this.activeThreadId) {
      const nowMs = this.now();
      const targetId = threadId || this.activeThreadId;
      const threadState = targetId ? this.threads.get(targetId) : null;

      if (!threadState) {
        return {
          threadId: targetId || null,
          title: "",
          currentTurn: null,
          turns: [],
          threadTotals: {
            toolCalls: 0,
            toolExecMs: 0,
            cumulativeToolMs: 0,
            parallelSavedMs: 0,
            humanWaitMs: 0,
            failedCount: 0,
            slowestTool: null,
          },
          threadBreakdown: [],
          threadSlowestCalls: [],
        };
      }

      const sortedTurns = [...threadState.turns.values()].sort(
        (a, b) => (a.ordinal ?? 0) - (b.ordinal ?? 0) || a.firstSeenAtMs - b.firstSeenAtMs
      );

      const analyzedTurns = sortedTurns.map((turn) =>
        analyzeTurnTools(turn, this._getTurnItems(threadState, turn.id), nowMs)
      );

      const runningTurn = [...analyzedTurns].reverse().find((t) => t.isRunning) || null;
      const latestWithTools =
        [...analyzedTurns].reverse().find((t) => t.toolCallCount > 0 || t.humanWaitCount > 0) ||
        analyzedTurns[analyzedTurns.length - 1] ||
        null;

      const allToolEntries = [];
      let totalToolExecMs = 0;
      let totalCumulativeToolMs = 0;
      let totalParallelSavedMs = 0;
      let totalHumanWaitMs = 0;
      let totalFailedCount = 0;

      for (const turn of analyzedTurns) {
        totalToolExecMs += turn.toolExecMs;
        totalCumulativeToolMs += turn.cumulativeToolMs;
        totalParallelSavedMs += turn.parallelSavedMs;
        totalHumanWaitMs += turn.humanWaitMs;
        totalFailedCount += turn.failedCount;
        for (const entry of turn.waterfall) {
          if (entry.kind === "tool") allToolEntries.push(entry);
        }
      }

      const threadBreakdown = aggregateToolEntries(allToolEntries);
      const threadSlowestCalls = allToolEntries
        .filter((e) => e.outcome !== "declined" && e.durationMs > 0)
        .sort((a, b) => b.durationMs - a.durationMs)
        .slice(0, 8);

      return {
        threadId: threadState.threadId,
        title: threadState.title,
        currentTurn: runningTurn || latestWithTools,
        turns: [...analyzedTurns].reverse(),
        threadTotals: {
          toolCalls: allToolEntries.length,
          toolExecMs: totalToolExecMs,
          cumulativeToolMs: totalCumulativeToolMs,
          parallelSavedMs: totalParallelSavedMs,
          humanWaitMs: totalHumanWaitMs,
          failedCount: totalFailedCount,
          slowestTool: threadSlowestCalls[0] || null,
        },
        threadBreakdown,
        threadSlowestCalls,
      };
    }

    getHistoryAnalysis() {
      const breakdown = aggregateToolEntries(this.history);
      let totalDurationMs = 0;
      let failedCount = 0;
      for (const entry of this.history) {
        totalDurationMs += entry.durationMs || 0;
        if (entry.outcome === "failed") failedCount += 1;
      }
      const slowestCalls = [...this.history]
        .filter((e) => e.durationMs > 0)
        .sort((a, b) => b.durationMs - a.durationMs)
        .slice(0, 8);

      return {
        totals: {
          calls: this.history.length,
          totalDurationMs,
          failedCount,
          failureRate: this.history.length > 0 ? failedCount / this.history.length : 0,
          slowestCall: slowestCalls[0] || null,
        },
        breakdown,
        slowestCalls,
      };
    }
  }

  const api = {
    ToolProfilerStore,
    analyzeTurnTools,
    aggregateToolEntries,
    classifyTurnItem,
    resolveItemOutcome,
    decodeCompactIds,
    sumMergedIntervals,
    formatDuration,
    formatPct,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  root.T3ToolProfilerEngine = api;
})(typeof globalThis !== "undefined" ? globalThis : window);
