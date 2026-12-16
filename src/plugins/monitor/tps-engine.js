/**
 * T3CodeTps - Core TPS (Tokens Per Second) calculation & state engine.
 *
 * Pure, dependency-free module usable both in the browser (attaches to
 * `globalThis.T3TpsEngine`) and in Node.js (via module exports / VM).
 */
(function initT3TpsEngine(root) {
  "use strict";

  const NON_TOOL_ITEM_TYPES = new Set([
    "user_message",
    "assistant_message",
    "reasoning",
    "proposed_plan",
    "todo_list",
    "notification",
    "context_handoff",
    "system_notice",
  ]);

  const MODEL_OUTPUT_ITEM_TYPES = new Set([
    "assistant_message",
    "reasoning",
    "proposed_plan",
  ]);

  const ACTIVE_ITEM_STATUSES = new Set([
    "pending",
    "running",
    "in_progress",
    "started",
    "waiting",
  ]);

  const TERMINAL_TURN_STATUSES = new Set([
    "completed",
    "interrupted",
    "failed",
    "cancelled",
  ]);

  const STORAGE_KEY = "t3code-tps:model-history:v1";
  const MAX_HISTORY_TURNS = 200;
  const ROLLING_WINDOW_MS = 3000;

  function parseTimestampMs(value) {
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string" && value.length > 0) {
      const parsed = Date.parse(value);
      return Number.isFinite(parsed) ? parsed : null;
    }
    return null;
  }

  function isPlainObject(value) {
    return typeof value === "object" && value !== null && !Array.isArray(value);
  }

  /**
   * Decodes T3 Code's compact ID table (`ids` array) on a parsed JSON frame.
   * Mirrors `MDe` / `PDe` from T3 Code's client schema.
   */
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

  /**
   * CJK-aware token count estimator for live text-delta chunks before the
   * backend emits authoritative `tokenUsage` / `turnTokenUsage` numbers.
   *
   * Heuristic:
   * - CJK Unified Ideographs / Kana / Hangul / fullwidth punctuation: ~1.5 chars/token
   * - ASCII / Latin / code: ~4 chars/token
   */
  function estimateTokensFromText(text) {
    if (typeof text !== "string" || text.length === 0) return 0;
    let cjkChars = 0;
    let otherChars = 0;
    for (let i = 0; i < text.length; i++) {
      const code = text.charCodeAt(i);
      const isCjk =
        (code >= 0x4e00 && code <= 0x9fff) ||
        (code >= 0x3400 && code <= 0x4dbf) ||
        (code >= 0x3000 && code <= 0x30ff) ||
        (code >= 0xac00 && code <= 0xd7af) ||
        (code >= 0xff00 && code <= 0xffef);
      if (isCjk) cjkChars += 1;
      else otherChars += 1;
    }
    return cjkChars / 1.5 + otherChars / 4;
  }

  /**
   * Merges overlapping [startMs, endMs] intervals clipped to [clipStart, clipEnd],
   * returning total covered milliseconds.
   */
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

  function isToolItem(item) {
    if (!isPlainObject(item) || typeof item.type !== "string") return false;
    if (NON_TOOL_ITEM_TYPES.has(item.type)) return false;
    if (item.toolNonExecutionKind) return false;
    return true;
  }

  function formatModelName(model) {
    if (!model || typeof model !== "string") return "Unknown Model";
    const trimmed = model.trim();
    if (!trimmed) return "Unknown Model";
    // Strip provider prefixes like "openai/gpt-5" or "anthropic/claude-..."
    const slashIdx = trimmed.lastIndexOf("/");
    return slashIdx >= 0 && slashIdx < trimmed.length - 1
      ? trimmed.slice(slashIdx + 1)
      : trimmed;
  }

  function formatDuration(ms) {
    if (!Number.isFinite(ms) || ms < 0) return "0.0s";
    const totalSeconds = ms / 1000;
    if (totalSeconds < 60) {
      return `${totalSeconds.toFixed(1)}s`;
    }
    const mins = Math.floor(totalSeconds / 60);
    const secs = Math.floor(totalSeconds % 60);
    return `${mins}m ${secs}s`;
  }

  function formatTtft(ms) {
    if (!Number.isFinite(ms) || ms < 0) return "--";
    if (ms < 1000) {
      return `${Math.round(ms)}ms`;
    }
    return formatDuration(ms);
  }

  function formatTokens(count) {
    if (!Number.isFinite(count) || count < 0) return "0";
    return Math.round(count).toLocaleString("en-US");
  }

  function formatTps(tps) {
    if (!Number.isFinite(tps) || tps <= 0) return "--";
    if (tps >= 1000) return `${Math.round(tps)}`;
    return tps.toFixed(1);
  }

  /**
   * Computes TPS metrics for a single turn given its state, associated tool
   * items, and current clock `nowMs`.
   */
  function computeTurnMetrics(turn, toolItems, nowMs) {
    const startMs = parseTimestampMs(turn.startedAt) ?? turn.firstSeenAtMs ?? nowMs;
    const isRunning = turn.status === "running" || turn.status === "pending";
    const endMs = isRunning
      ? Math.max(nowMs, startMs)
      : (parseTimestampMs(turn.completedAt) ?? turn.lastUpdatedAtMs ?? Math.max(nowMs, startMs));

    const wallMs = Math.max(0, endMs - startMs);

    const toolIntervals = [];
    let activeToolCount = 0;
    let firstTokenAtMs =
      typeof turn.firstTokenAtMs === "number" && Number.isFinite(turn.firstTokenAtMs)
        ? turn.firstTokenAtMs
        : null;

    for (const item of toolItems) {
      if (!isPlainObject(item)) continue;
      const itemStart = parseTimestampMs(item.startedAt);
      if (
        itemStart !== null &&
        itemStart >= startMs &&
        (MODEL_OUTPUT_ITEM_TYPES.has(item.type) || isToolItem(item))
      ) {
        if (firstTokenAtMs === null || itemStart < firstTokenAtMs) {
          firstTokenAtMs = itemStart;
        }
      }

      if (!isToolItem(item)) continue;
      const tStart = itemStart ?? parseTimestampMs(item.updatedAt);
      if (tStart === null) continue;
      const itemActive = ACTIVE_ITEM_STATUSES.has(item.status) && !item.completedAt;
      if (itemActive && isRunning) activeToolCount += 1;
      const tEnd = parseTimestampMs(item.completedAt) ?? (itemActive ? nowMs : parseTimestampMs(item.updatedAt));
      if (tEnd !== null && tEnd > tStart) {
        toolIntervals.push({ startMs: tStart, endMs: tEnd });
      }
    }

    if (firstTokenAtMs !== null) {
      if (firstTokenAtMs < startMs) firstTokenAtMs = startMs;
      if (firstTokenAtMs > endMs) firstTokenAtMs = endMs;
    }

    const ttftPending = isRunning && firstTokenAtMs === null;
    const ttftMs = firstTokenAtMs !== null ? Math.max(0, firstTokenAtMs - startMs) : null;
    const liveTtftMs = ttftPending ? Math.max(0, nowMs - startMs) : ttftMs;

    const toolWaitMs = sumMergedIntervals(toolIntervals, startMs, endMs);
    let genMs = Math.max(0, wallMs - toolWaitMs);
    let toolExcluded = toolWaitMs > 0;
    if (genMs < 200 && wallMs >= 200) {
      genMs = wallMs;
      toolExcluded = false;
    }

    let decodeMs = null;
    if (firstTokenAtMs !== null) {
      const toolWaitAfterFirst = sumMergedIntervals(toolIntervals, firstTokenAtMs, endMs);
      decodeMs = Math.max(0, endMs - firstTokenAtMs - toolWaitAfterFirst);
    }

    // Determine output token count and whether it is exact or estimated
    const exactTurnOutput =
      typeof turn.turnTokenUsage?.outputTokens === "number" &&
      Number.isFinite(turn.turnTokenUsage.outputTokens)
        ? turn.turnTokenUsage.outputTokens
        : null;

    const exactLiveOutput =
      typeof turn.accumulatedExactOutput === "number" &&
      Number.isFinite(turn.accumulatedExactOutput) &&
      turn.accumulatedExactOutput > 0
        ? turn.accumulatedExactOutput
        : typeof turn.tokenUsage?.outputTokens === "number" &&
            Number.isFinite(turn.tokenUsage.outputTokens)
          ? turn.tokenUsage.outputTokens
          : null;

    const estOutput = turn.estimatedTokens > 0 ? turn.estimatedTokens : 0;

    let outputTokens = 0;
    let isEstimated = false;
    let tokenSource = "none";

    if (exactTurnOutput !== null && exactTurnOutput > 0) {
      outputTokens = exactTurnOutput;
      isEstimated = turn.turnTokenUsage?.usageStatus === "partial";
      tokenSource = "turnTokenUsage";
    } else if (!isRunning && exactLiveOutput !== null && exactLiveOutput > 0) {
      outputTokens = exactLiveOutput;
      isEstimated = false;
      tokenSource = "tokenUsage";
    } else if (isRunning) {
      if (exactLiveOutput !== null && exactLiveOutput >= estOutput) {
        outputTokens = exactLiveOutput;
        isEstimated = true;
        tokenSource = "liveTokenUsage";
      } else if (estOutput > 0) {
        outputTokens = estOutput;
        isEstimated = true;
        tokenSource = "textDeltaEstimate";
      } else if (exactLiveOutput !== null) {
        outputTokens = exactLiveOutput;
        isEstimated = true;
        tokenSource = "liveTokenUsage";
      }
    } else if (estOutput > 0) {
      outputTokens = estOutput;
      isEstimated = true;
      tokenSource = "textDeltaEstimate";
    }

    const reasoningTokens =
      turn.turnTokenUsage?.reasoningTokens ??
      turn.tokenUsage?.reasoningOutputTokens ??
      null;

    const minDurationMs = 150;
    const genTps = genMs >= minDurationMs && outputTokens > 0 ? outputTokens / (genMs / 1000) : 0;
    const wallTps = wallMs >= minDurationMs && outputTokens > 0 ? outputTokens / (wallMs / 1000) : 0;
    const decodeTps =
      decodeMs !== null && decodeMs >= minDurationMs && outputTokens > 0
        ? outputTokens / (decodeMs / 1000)
        : 0;

    // Rolling TPS over recent text-delta samples when running
    let rollingTps = 0;
    if (isRunning && Array.isArray(turn.samples) && turn.samples.length > 0) {
      const cutoff = nowMs - ROLLING_WINDOW_MS;
      let windowTokens = 0;
      let earliestMs = nowMs;
      for (let i = turn.samples.length - 1; i >= 0; i--) {
        const s = turn.samples[i];
        if (s.atMs < cutoff) break;
        windowTokens += s.tokens;
        if (s.atMs < earliestMs) earliestMs = s.atMs;
      }
      const spanMs = Math.max(400, nowMs - earliestMs);
      if (windowTokens > 0) {
        rollingTps = windowTokens / (spanMs / 1000);
      }
    }

    // Prefer genTps for completed turns; for running turns use genTps or rollingTps
    const displayTps = isRunning
      ? (activeToolCount > 0 ? genTps : rollingTps > 0 && tokenSource === "textDeltaEstimate" ? rollingTps : genTps || rollingTps)
      : genTps;

    return {
      turnId: turn.id,
      threadId: turn.threadId,
      ordinal: turn.ordinal ?? 0,
      model: formatModelName(turn.model),
      rawModel: turn.model || null,
      status: turn.status,
      isRunning,
      waitingOnTool: isRunning && activeToolCount > 0,
      activeToolCount,
      outputTokens: Math.round(outputTokens),
      reasoningTokens: typeof reasoningTokens === "number" ? Math.round(reasoningTokens) : null,
      isEstimated,
      tokenSource,
      wallMs,
      toolWaitMs,
      genMs,
      decodeMs,
      ttftMs,
      liveTtftMs,
      ttftPending,
      toolExcluded,
      genTps,
      decodeTps,
      wallTps,
      rollingTps,
      displayTps,
      startedAtMs: startMs,
      firstTokenAtMs,
      completedAtMs: isRunning ? null : endMs,
    };
  }

  /**
   * Stateful tracker consuming decoded T3 Code WebSocket RPC messages.
   */
  class TpsStore {
    constructor(options = {}) {
      this.now = typeof options.now === "function" ? options.now : () => Date.now();
      this.storage = options.storage !== undefined ? options.storage : null;
      this.threads = new Map();
      this.requestToThread = new Map();
      this.activeThreadId = null;
      this.listeners = new Set();
      this.history = [];
      this.recordedTurnIds = new Set();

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
          // Isolate UI listener errors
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
          this.history = parsed.slice(-MAX_HISTORY_TURNS);
          for (const entry of this.history) {
            if (entry && entry.turnId) this.recordedTurnIds.add(entry.turnId);
          }
        }
      } catch {
        // Ignore corrupted storage
      }
    }

    _saveHistory() {
      if (!this.storage) return;
      try {
        this.storage.setItem(STORAGE_KEY, JSON.stringify(this.history.slice(-MAX_HISTORY_TURNS)));
      } catch {
        // Ignore quota errors
      }
    }

    clearHistory() {
      this.history = [];
      this.recordedTurnIds.clear();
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
          model: null,
          turns: new Map(),
          items: new Map(),
          messageToTurn: new Map(),
          lastUpdatedAtMs: this.now(),
        };
        this.threads.set(threadId, state);
      }
      return state;
    }

    _upsertTurn(threadState, rawTurn) {
      if (!isPlainObject(rawTurn) || !rawTurn.id) return null;
      const nowMs = this.now();
      let existing = threadState.turns.get(rawTurn.id);
      if (!existing) {
        existing = {
          id: rawTurn.id,
          threadId: threadState.threadId,
          providerThreadId: rawTurn.providerThreadId || null,
          ordinal: rawTurn.ordinal ?? 0,
          status: rawTurn.status || "running",
          model: rawTurn.model || threadState.model || null,
          startedAt: rawTurn.startedAt || null,
          completedAt: rawTurn.completedAt || null,
          tokenUsage: null,
          turnTokenUsage: null,
          estimatedTokens: 0,
          accumulatedExactOutput: 0,
          lastSeenStepOutput: 0,
          lastSeenUsageUpdatedAt: null,
          samples: [],
          firstTokenAtMs: null,
          firstSeenAtMs: nowMs,
          lastUpdatedAtMs: nowMs,
        };
        threadState.turns.set(rawTurn.id, existing);
      }

      if (rawTurn.providerThreadId) existing.providerThreadId = rawTurn.providerThreadId;
      if (typeof rawTurn.ordinal === "number") existing.ordinal = rawTurn.ordinal;
      if (rawTurn.status) existing.status = rawTurn.status;
      if (rawTurn.model) {
        existing.model = rawTurn.model;
        threadState.model = rawTurn.model;
      } else if (!existing.model && threadState.model) {
        existing.model = threadState.model;
      }
      if (rawTurn.startedAt) existing.startedAt = rawTurn.startedAt;
      if (rawTurn.completedAt) existing.completedAt = rawTurn.completedAt;

      if (isPlainObject(rawTurn.tokenUsage)) {
        const nextOut = rawTurn.tokenUsage.outputTokens;
        const nextUpdatedAt = rawTurn.tokenUsage.updatedAt || null;
        if (typeof nextOut === "number" && Number.isFinite(nextOut) && nextOut > 0) {
          if (nextUpdatedAt && nextUpdatedAt !== existing.lastSeenUsageUpdatedAt) {
            if (nextOut >= existing.lastSeenStepOutput) {
              existing.accumulatedExactOutput += nextOut - existing.lastSeenStepOutput;
            } else {
              // New step inside the same turn reset per-step outputTokens
              existing.accumulatedExactOutput += nextOut;
            }
            existing.lastSeenStepOutput = nextOut;
            existing.lastSeenUsageUpdatedAt = nextUpdatedAt;
          } else if (existing.accumulatedExactOutput === 0) {
            existing.accumulatedExactOutput = nextOut;
            existing.lastSeenStepOutput = nextOut;
            existing.lastSeenUsageUpdatedAt = nextUpdatedAt;
          }
        }
        existing.tokenUsage = rawTurn.tokenUsage;
      }

      if (isPlainObject(rawTurn.turnTokenUsage)) {
        existing.turnTokenUsage = rawTurn.turnTokenUsage;
      }

      existing.lastUpdatedAtMs = nowMs;
      threadState.lastUpdatedAtMs = nowMs;

      // Record into persistent model speed history once turn reaches terminal state with exact or valid tokens
      if (TERMINAL_TURN_STATUSES.has(existing.status) && !this.recordedTurnIds.has(existing.id)) {
        const toolItems = this._getTurnItems(threadState, existing.id);
        const metrics = computeTurnMetrics(existing, toolItems, nowMs);
        if (metrics.outputTokens > 0 && metrics.genTps > 0 && metrics.genMs >= 150) {
          this.recordedTurnIds.add(existing.id);
          this.history.push({
            turnId: metrics.turnId,
            threadId: metrics.threadId,
            model: metrics.model,
            outputTokens: metrics.outputTokens,
            genMs: metrics.genMs,
            wallMs: metrics.wallMs,
            toolWaitMs: metrics.toolWaitMs,
            ttftMs: metrics.ttftMs,
            genTps: Number(metrics.genTps.toFixed(2)),
            wallTps: Number(metrics.wallTps.toFixed(2)),
            isEstimated: metrics.isEstimated,
            completedAtMs: metrics.completedAtMs || nowMs,
          });
          if (this.history.length > MAX_HISTORY_TURNS) {
            this.history = this.history.slice(-MAX_HISTORY_TURNS);
          }
          this._saveHistory();
        }
      }

      return existing;
    }

    _upsertItem(threadState, rawItem) {
      if (!isPlainObject(rawItem)) return;
      const item = isPlainObject(rawItem.item) ? rawItem.item : rawItem;
      if (!item.id) return;

      const existing = threadState.items.get(item.id) || {};
      const merged = {
        ...existing,
        id: item.id,
        type: item.type || existing.type || null,
        status: item.status || existing.status || null,
        providerTurnId: item.providerTurnId || existing.providerTurnId || null,
        messageId: item.messageId || existing.messageId || null,
        toolNonExecutionKind: item.toolNonExecutionKind ?? existing.toolNonExecutionKind ?? null,
        startedAt: item.startedAt || existing.startedAt || null,
        completedAt: item.completedAt || existing.completedAt || null,
        updatedAt: item.updatedAt || existing.updatedAt || null,
      };
      threadState.items.set(item.id, merged);

      if (merged.messageId && merged.providerTurnId) {
        threadState.messageToTurn.set(merged.messageId, merged.providerTurnId);
      }
      if (merged.id && merged.providerTurnId) {
        threadState.messageToTurn.set(merged.id, merged.providerTurnId);
      }
    }

    _getTurnItems(threadState, turnId) {
      const result = [];
      for (const item of threadState.items.values()) {
        if (item.providerTurnId === turnId) result.push(item);
      }
      return result;
    }

    _findRunningTurn(threadState) {
      let latest = null;
      for (const turn of threadState.turns.values()) {
        if (turn.status === "running" || turn.status === "pending") {
          if (!latest || (turn.ordinal ?? 0) >= (latest.ordinal ?? 0)) {
            latest = turn;
          }
        }
      }
      return latest;
    }

    _applyTextDelta(threadState, frame) {
      const chunk = typeof frame.chunk === "string" ? frame.chunk : "";
      if (!chunk) return;
      const est = estimateTokensFromText(chunk);
      if (est <= 0) return;

      const mappedTurnId =
        (frame.mirrorItemId && threadState.messageToTurn.get(frame.mirrorItemId)) ||
        (frame.id && threadState.messageToTurn.get(frame.id)) ||
        null;

      const turn =
        (mappedTurnId && threadState.turns.get(mappedTurnId)) ||
        this._findRunningTurn(threadState);

      if (!turn) return;

      const atMs = parseTimestampMs(frame.occurredAt) ?? this.now();
      if (turn.firstTokenAtMs === null || atMs < turn.firstTokenAtMs) {
        turn.firstTokenAtMs = atMs;
      }
      turn.estimatedTokens += est;
      turn.samples.push({ atMs, tokens: est });
      // Prune samples older than 2x rolling window
      const pruneCutoff = atMs - ROLLING_WINDOW_MS * 2;
      while (turn.samples.length > 0 && turn.samples[0].atMs < pruneCutoff) {
        turn.samples.shift();
      }
      turn.lastUpdatedAtMs = atMs;
      threadState.lastUpdatedAtMs = atMs;
    }

    _ingestProjection(threadId, projection) {
      if (!isPlainObject(projection)) return;
      const resolvedThreadId = projection.thread?.id || threadId;
      if (!resolvedThreadId) return;

      const threadState = this._getOrCreateThread(resolvedThreadId);
      if (projection.thread?.title) threadState.title = projection.thread.title;
      const selectionModel = projection.thread?.modelSelection?.model;
      if (selectionModel) threadState.model = selectionModel;

      // Ingest turnItems before turns so tool wait intervals are ready for completed turns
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
      if (Array.isArray(projection.providerTurns)) {
        for (const turn of projection.providerTurns) {
          this._upsertTurn(threadState, turn);
        }
      }

      if (!this.activeThreadId) {
        this.activeThreadId = resolvedThreadId;
      }
    }

    _ingestEvent(threadId, event) {
      if (!isPlainObject(event) || typeof event.type !== "string") return;
      const payload = event.payload;
      const resolvedThreadId =
        threadId || event.threadId || (isPlainObject(payload) ? payload.threadId : null);
      if (!resolvedThreadId) return;

      const threadState = this._getOrCreateThread(resolvedThreadId);
      if (event.type === "provider-turn.updated") {
        this._upsertTurn(threadState, payload);
      } else if (event.type === "turn-item.updated") {
        this._upsertItem(threadState, payload);
      } else if (event.type === "thread.updated" && isPlainObject(payload)) {
        if (payload.title) threadState.title = payload.title;
        if (payload.modelSelection?.model) threadState.model = payload.modelSelection.model;
      }
    }

    _ingestSubscribeFrame(threadId, frame) {
      if (!isPlainObject(frame)) return;
      decodeCompactIds(frame);

      if (frame.kind === "snapshot" && isPlainObject(frame.projection)) {
        this._ingestProjection(threadId, frame.projection);
        return true;
      }
      if (frame.kind === "event" && isPlainObject(frame.event)) {
        this._ingestEvent(threadId, frame.event);
        return true;
      }
      if (frame.kind === "text-delta") {
        const resolvedThreadId = threadId || this.activeThreadId;
        if (resolvedThreadId) {
          const threadState = this._getOrCreateThread(resolvedThreadId);
          this._applyTextDelta(threadState, frame);
          return true;
        }
      }
      return false;
    }

    /**
     * Handles an outbound JSON message sent by T3 Code over WebSocket.
     */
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

    /**
     * Handles an inbound JSON message received by T3 Code over WebSocket.
     */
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
            } else if (Array.isArray(val.providerTurns)) {
              this._ingestProjection(threadId, val);
              changed = true;
            }
          }
          if (reqId) this.requestToThread.delete(reqId);
        }
      }

      if (changed) this._emit();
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

    /**
     * Returns computed metrics for the active thread (or a specific threadId).
     */
    getThreadSummary(threadId = this.activeThreadId) {
      const nowMs = this.now();
      const targetId = threadId || this.activeThreadId;
      const threadState = targetId ? this.threads.get(targetId) : null;

      if (!threadState) {
        return {
          threadId: targetId || null,
          title: "",
          model: null,
          currentTurn: null,
          turns: [],
        };
      }

      const sortedTurns = [...threadState.turns.values()].sort(
        (a, b) => (a.ordinal ?? 0) - (b.ordinal ?? 0) || a.firstSeenAtMs - b.firstSeenAtMs
      );

      const computedTurns = sortedTurns.map((turn) =>
        computeTurnMetrics(turn, this._getTurnItems(threadState, turn.id), nowMs)
      );

      const runningTurn = [...computedTurns].reverse().find((t) => t.isRunning) || null;
      const latestCompleted =
        [...computedTurns].reverse().find((t) => t.outputTokens > 0) ||
        computedTurns[computedTurns.length - 1] ||
        null;

      return {
        threadId: threadState.threadId,
        title: threadState.title,
        model: formatModelName(runningTurn?.rawModel || latestCompleted?.rawModel || threadState.model),
        currentTurn: runningTurn || latestCompleted,
        turns: computedTurns.reverse(),
      };
    }

    /**
     * Aggregates per-model speed statistics across recorded history.
     */
    getModelLeaderboard() {
      const byModel = new Map();
      for (const entry of this.history) {
        if (!entry || !entry.model || !Number.isFinite(entry.genTps) || entry.genTps <= 0) continue;
        let agg = byModel.get(entry.model);
        if (!agg) {
          agg = {
            model: entry.model,
            turns: 0,
            totalTokens: 0,
            totalGenMs: 0,
            totalTtftMs: 0,
            ttftCount: 0,
            peakTps: 0,
            lastSeenAtMs: 0,
          };
          byModel.set(entry.model, agg);
        }
        agg.turns += 1;
        agg.totalTokens += entry.outputTokens || 0;
        agg.totalGenMs += entry.genMs || 0;
        if (typeof entry.ttftMs === "number" && Number.isFinite(entry.ttftMs)) {
          agg.totalTtftMs += entry.ttftMs;
          agg.ttftCount += 1;
        }
        if (entry.genTps > agg.peakTps) agg.peakTps = entry.genTps;
        if ((entry.completedAtMs || 0) > agg.lastSeenAtMs) {
          agg.lastSeenAtMs = entry.completedAtMs || 0;
        }
      }

      return [...byModel.values()]
        .map((agg) => ({
          ...agg,
          avgTps: agg.totalGenMs > 0 ? agg.totalTokens / (agg.totalGenMs / 1000) : 0,
          avgTtftMs: agg.ttftCount > 0 ? agg.totalTtftMs / agg.ttftCount : null,
        }))
        .sort((a, b) => b.avgTps - a.avgTps);
    }
  }

  const api = {
    TpsStore,
    computeTurnMetrics,
    decodeCompactIds,
    estimateTokensFromText,
    sumMergedIntervals,
    formatModelName,
    formatDuration,
    formatTtft,
    formatTokens,
    formatTps,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  root.T3TpsEngine = api;
})(typeof globalThis !== "undefined" ? globalThis : window);
