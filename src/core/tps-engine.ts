/**
 * T3CodePlugin — Core TPS (Tokens Per Second) calculation & state engine (TypeScript).
 *
 * Pure, dependency-free module usable both in the browser (attaches to
 * `globalThis.T3TpsEngine`) and in Vitest / Node.js via typed ESM exports.
 */

import type {
  HistoryTurnEntry,
  ModelLeaderboardEntry,
  RpcMessage,
  StorageLike,
  ThreadSummary,
  TimeInterval,
  TokenSource,
  TpsEngineApi,
  TpsSeriesPoint,
  TpsStoreLike,
  TpsStoreOptions,
  TurnMetrics,
} from "./types.ts";

const NON_TOOL_ITEM_TYPES = new Set([
  "user_message",
  "assistant_message",
  "reasoning",
  "proposed_plan",
  "todo_list",
  "notification",
  "context_handoff",
  "system_notice",
  "checkpoint",
  "compaction",
  "handoff",
  "fork",
  "thread_created",
  "run_interrupt_request",
  "run_interrupt_result",
  "error",
  "approval_request",
  "user_input_request",
]);

const MODEL_OUTPUT_ITEM_TYPES = new Set(["assistant_message", "reasoning", "proposed_plan"]);

const ACTIVE_ITEM_STATUSES = new Set(["pending", "running", "in_progress", "started", "waiting"]);

const TERMINAL_TURN_STATUSES = new Set(["completed", "interrupted", "failed", "cancelled"]);

const STORAGE_KEY = "t3code-tps:model-history:v1";
const MAX_HISTORY_TURNS = 200;
const ROLLING_WINDOW_MS = 3000;
const SPARK_BUCKET_MS = 350;
const SPARK_MAX_BINS = 12;
const SERIES_BASE_BUCKET_MS = 1000;
const SERIES_MAX_BINS = 100;

type PlainObject = Record<string, unknown>;

interface OutputSample {
  atMs: number;
  tokens: number;
  durationMs: number;
}

interface SparkBin {
  bucketId: number;
  tokens: number;
}

interface SeriesBin {
  bucketId: number;
  atMs: number;
  tokens: number;
  cumulativeTokens: number;
}

interface RawTokenUsage {
  outputTokens?: number;
  reasoningOutputTokens?: number;
  updatedAt?: string;
}

interface RawTurnTokenUsage {
  outputTokens?: number;
  reasoningTokens?: number;
  usageStatus?: string;
}

interface TurnRecord {
  id: string;
  threadId: string;
  providerThreadId: string | null;
  ordinal: number;
  status: string;
  model: string | null;
  startedAt: string | null;
  startedAtMs: number | null;
  completedAt: string | null;
  completedAtMs: number | null;
  tokenUsage: RawTokenUsage | null;
  turnTokenUsage: RawTurnTokenUsage | null;
  estimatedTokens: number;
  accumulatedExactOutput: number;
  lastSeenStepOutput: number;
  lastSeenUsageUpdatedAt: string | null;
  samples: OutputSample[];
  samplesHead: number;
  sparkBins: SparkBin[];
  seriesBins: SeriesBin[];
  seriesBucketMs: number;
  seriesTrimmed: boolean;
  firstTokenAtMs: number | null;
  lastOutputAtMs: number | null;
  firstSeenAtMs: number;
  lastUpdatedAtMs: number;
  version: number;
  cachedMetrics: TurnMetrics | null;
  cachedMetricsVersion: number;
}

interface TurnItemRecord {
  id: string;
  type: string | null;
  status: string | null;
  providerTurnId: string | null;
  messageId: string | null;
  toolNonExecutionKind: unknown;
  startedAt: string | null;
  startedAtMs: number | null;
  completedAt: string | null;
  completedAtMs: number | null;
  updatedAt: string | null;
  updatedAtMs: number | null;
  observedTextLen: number;
  observedInputLen: number;
  _isTool: boolean;
}

interface ThreadState {
  threadId: string;
  title: string;
  model: string | null;
  turns: Map<string, TurnRecord>;
  sortedTurnsCache: TurnRecord[] | null;
  turnsOrderDirty: boolean;
  items: Map<string, TurnItemRecord>;
  itemsByTurn: Map<string, Map<string, TurnItemRecord>>;
  runningTurnIds: Set<string>;
  messageToTurn: Map<string, string>;
  version: number;
  cachedSummary: ThreadSummary | null;
  cachedSummaryVersion: number;
  cachedSummaryNowMs: number;
  lastUpdatedAtMs: number;
}

function parseTimestampMs(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.length > 0) {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function isPlainObject(value: unknown): value is PlainObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Decodes T3 Code's compact ID table (`ids` array) on a parsed JSON frame.
 */
export function decodeCompactIds<T>(frame: T): T {
  if (!isPlainObject(frame) || frame.__t3IdsDecoded || !Array.isArray(frame.ids)) {
    return frame;
  }
  const table = frame.ids;
  const tableLen = table.length;

  const hydrateObject = (obj: PlainObject): void => {
    for (const key in obj) {
      if (!Object.prototype.hasOwnProperty.call(obj, key)) continue;
      const val = obj[key];
      if (typeof val === "number") {
        if ((key === "id" || key.endsWith("Id")) && val >= 0 && val < tableLen) {
          obj[key] = table[val];
        }
      } else if (Array.isArray(val) && key.endsWith("Ids")) {
        for (let i = 0; i < val.length; i++) {
          const idx = val[i];
          if (typeof idx === "number" && idx >= 0 && idx < tableLen) {
            val[i] = table[idx];
          }
        }
      } else if ((key === "item" || key === "payload") && isPlainObject(val)) {
        hydrateObject(val);
      }
    }
  };

  const target = isPlainObject(frame.projection) ? frame.projection : frame;
  for (const key in target) {
    if (!Object.prototype.hasOwnProperty.call(target, key)) continue;
    const val = target[key];
    if (Array.isArray(val)) {
      for (let i = 0; i < val.length; i++) {
        if (isPlainObject(val[i])) hydrateObject(val[i]);
      }
    } else if (isPlainObject(val)) {
      hydrateObject(val);
    }
  }
  (frame as PlainObject).__t3IdsDecoded = true;
  return frame;
}

/**
 * CJK-aware token count estimator for live text-delta chunks before the
 * backend emits authoritative `tokenUsage` / `turnTokenUsage` numbers.
 */
export function estimateTokensFromText(text: string): number {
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
export function sumMergedIntervals(
  intervals: TimeInterval[],
  clipStart: number,
  clipEnd: number,
): number {
  if (!Array.isArray(intervals) || intervals.length === 0) return 0;
  if (!Number.isFinite(clipStart) || !Number.isFinite(clipEnd) || clipEnd <= clipStart) {
    return 0;
  }

  const clipped: Array<[number, number]> = [];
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

function extractModelText(item: PlainObject): string {
  if (typeof item.type !== "string" || !MODEL_OUTPUT_ITEM_TYPES.has(item.type)) return "";
  if (typeof item.text === "string") return item.text;
  if (typeof item.markdown === "string") return item.markdown;
  return "";
}

function extractToolInputText(item: PlainObject): string {
  if (typeof item.type !== "string" || MODEL_OUTPUT_ITEM_TYPES.has(item.type)) return "";
  if (NON_TOOL_ITEM_TYPES.has(item.type)) return "";
  if (item.type === "command_execution") {
    return typeof item.input === "string" ? item.input : "";
  }
  if (item.type === "file_change") {
    if (typeof item.newStr === "string" && item.newStr.length > 0) return item.newStr;
    if (typeof item.diffStr === "string" && item.diffStr.length > 0) return item.diffStr;
    return typeof item.fileName === "string" ? item.fileName : "";
  }
  if (item.type === "file_search") {
    return typeof item.pattern === "string" ? item.pattern : "";
  }
  if (item.type === "web_search") {
    if (typeof item.query === "string" && item.query.length > 0) return item.query;
    if (Array.isArray(item.patterns)) {
      return item.patterns.filter((p): p is string => typeof p === "string").join(" ");
    }
    return "";
  }
  if (item.type === "subagent") {
    return typeof item.prompt === "string" ? item.prompt : "";
  }
  if (
    item.type === "dynamic_tool" ||
    item.type === "dynamic_tool_call" ||
    item.type === "mcp_tool_call"
  ) {
    if (typeof item.input === "string" && item.input.length > 0) return item.input;
    if (typeof item.arguments === "string" && item.arguments.length > 0) return item.arguments;
    if (isPlainObject(item.input) || Array.isArray(item.input)) {
      try {
        return JSON.stringify(item.input);
      } catch {
        return "";
      }
    }
    if (isPlainObject(item.arguments)) {
      try {
        return JSON.stringify(item.arguments);
      } catch {
        return "";
      }
    }
    if (typeof item.viewedImagePath === "string") return item.viewedImagePath;
  }
  return "";
}

function isToolItem(item: TurnItemRecord): boolean {
  if (typeof item.type !== "string") return false;
  if (NON_TOOL_ITEM_TYPES.has(item.type)) return false;
  if (item.toolNonExecutionKind) return false;
  return true;
}

export function formatModelName(model: string | null | undefined): string {
  if (!model || typeof model !== "string") return "Unknown Model";
  const trimmed = model.trim();
  if (!trimmed) return "Unknown Model";
  const slashIdx = trimmed.lastIndexOf("/");
  return slashIdx >= 0 && slashIdx < trimmed.length - 1 ? trimmed.slice(slashIdx + 1) : trimmed;
}

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "0.0s";
  const totalSeconds = ms / 1000;
  if (totalSeconds < 60) {
    return `${totalSeconds.toFixed(1)}s`;
  }
  const mins = Math.floor(totalSeconds / 60);
  const secs = Math.floor(totalSeconds % 60);
  return `${mins}m ${secs}s`;
}

export function formatTtft(ms: number | null | undefined): string {
  if (typeof ms !== "number" || !Number.isFinite(ms) || ms < 0) return "—";
  if (ms < 1000) return `${Math.round(ms)}ms`;
  if (ms < 10000) return `${(ms / 1000).toFixed(1)}s`;
  return formatDuration(ms);
}

export function formatTokens(count: number): string {
  if (!Number.isFinite(count) || count <= 0) return "0";
  if (count >= 100000) return `${(count / 1000).toFixed(0)}k`;
  if (count >= 10000) return `${(count / 1000).toFixed(1)}k`;
  return Math.round(count).toLocaleString();
}

export function formatTps(tps: number): string {
  if (!Number.isFinite(tps) || tps <= 0) return "0.0";
  if (tps >= 1000) return tps.toFixed(0);
  return tps.toFixed(1);
}

function mergeIntervals(
  intervals: TimeInterval[],
  clipStart: number,
  clipEnd: number,
): Array<[number, number]> {
  if (!Array.isArray(intervals) || intervals.length === 0) return [];
  if (!Number.isFinite(clipStart) || !Number.isFinite(clipEnd) || clipEnd <= clipStart) {
    return [];
  }
  const clipped: Array<[number, number]> = [];
  for (const interval of intervals) {
    const s = Math.max(clipStart, interval.startMs);
    const e = Math.min(clipEnd, interval.endMs);
    if (Number.isFinite(s) && Number.isFinite(e) && e > s) {
      clipped.push([s, e]);
    }
  }
  if (clipped.length === 0) return [];
  clipped.sort((a, b) => a[0] - b[0]);
  const merged: Array<[number, number]> = [clipped[0]];
  for (let i = 1; i < clipped.length; i++) {
    const prev = merged[merged.length - 1];
    const [s, e] = clipped[i];
    if (s <= prev[1]) {
      if (e > prev[1]) prev[1] = e;
    } else {
      merged.push([s, e]);
    }
  }
  return merged;
}

interface BuildSeriesParams {
  turn: TurnRecord;
  startMs: number;
  endMs: number;
  firstTokenAtMs: number | null;
  toolIntervals: TimeInterval[];
  outputTokens: number;
  genTps: number;
  decodeTps: number;
  isRunning: boolean;
}

function buildTpsSeries({
  turn,
  startMs,
  endMs,
  firstTokenAtMs,
  toolIntervals,
  outputTokens,
  genTps,
  decodeTps,
  isRunning,
}: BuildSeriesParams): TpsSeriesPoint[] {
  const wallMs = Math.max(0, endMs - startMs);
  if (wallMs < 150) return [];

  const mergedTools = mergeIntervals(toolIntervals, startMs, endMs);
  const inToolAt = (atMs: number): boolean => {
    for (let i = 0; i < mergedTools.length; i++) {
      if (atMs >= mergedTools[i][0] && atMs <= mergedTools[i][1]) return true;
    }
    return false;
  };

  const rawBins = turn.seriesBins;
  const bucketMs = turn.seriesBucketMs || SERIES_BASE_BUCKET_MS;

  if (rawBins.length > 0) {
    // While running, quantize the chart strictly to completed 1-second buckets so
    // the curve updates once per second without sub-second burst jitter.
    const liveBucketId = Math.floor(endMs / bucketMs);
    const effectiveEndMs = isRunning ? Math.max(startMs, liveBucketId * bucketMs) : endMs;
    const activeBins = isRunning ? rawBins.filter((b) => b.bucketId < liveBucketId) : rawBins;

    if (activeBins.length === 0) {
      return [];
    }

    const estTotal = turn.estimatedTokens > 0 ? turn.estimatedTokens : 0;
    const scale =
      !isRunning &&
      estTotal > 0 &&
      outputTokens > 0 &&
      typeof turn.turnTokenUsage?.outputTokens === "number" &&
      turn.turnTokenUsage.outputTokens > 0
        ? outputTokens / estTotal
        : 1;

    const points: TpsSeriesPoint[] = [];
    const firstBinAt = Math.max(startMs, activeBins[0].atMs);
    const joinedMidTurn =
      firstBinAt - startMs > 12000 ||
      (firstTokenAtMs !== null && firstBinAt - firstTokenAtMs > 3000);
    if (!turn.seriesTrimmed && !joinedMidTurn && firstBinAt - startMs >= 200) {
      points.push({
        elapsedSec: 0,
        tps: 0,
        cumulativeTokens: 0,
        phase: "gen",
      });
    }

    const rawRates = activeBins.map((bin, idx) => {
      const isFinalPartial = !isRunning && idx === activeBins.length - 1;
      const binStartMs = bin.bucketId * bucketMs;
      const spanMs = isFinalPartial
        ? Math.max(200, Math.min(bucketMs, Math.max(effectiveEndMs, bin.atMs) - binStartMs))
        : bucketMs;
      return (bin.tokens * scale) / (spanMs / 1000);
    });

    for (let i = 0; i < activeBins.length; i++) {
      const bin = activeBins[i];
      const prevRate = i > 0 ? rawRates[i - 1] : rawRates[i];
      const nextRate = i < activeBins.length - 1 ? rawRates[i + 1] : rawRates[i];
      const smoothed = prevRate * 0.2 + rawRates[i] * 0.6 + nextRate * 0.2;
      const binDisplayAt = isRunning ? (bin.bucketId + 1) * bucketMs : bin.atMs;
      const clampedAt = Math.max(startMs, Math.min(effectiveEndMs, binDisplayAt));
      points.push({
        elapsedSec: Number(((clampedAt - startMs) / 1000).toFixed(2)),
        tps: Number(smoothed.toFixed(1)),
        cumulativeTokens: Math.round(bin.cumulativeTokens * scale),
        phase: inToolAt(clampedAt) ? "tool" : "gen",
      });

      if (i < activeBins.length - 1) {
        const nextAt = isRunning
          ? (activeBins[i + 1].bucketId + 1) * bucketMs
          : activeBins[i + 1].atMs;
        for (let j = 0; j < mergedTools.length; j++) {
          const [ts, te] = mergedTools[j];
          if (ts > clampedAt && te < nextAt && te - ts >= 300) {
            const mid = (ts + te) / 2;
            points.push({
              elapsedSec: Number(((mid - startMs) / 1000).toFixed(2)),
              tps: 0,
              cumulativeTokens: Math.round(bin.cumulativeTokens * scale),
              phase: "tool",
            });
          }
        }
      }
    }

    if (isRunning) {
      const lastBucketId = activeBins[activeBins.length - 1].bucketId;
      const missingBuckets = Math.min(SERIES_MAX_BINS, liveBucketId - 1 - lastBucketId);
      if (missingBuckets > 0) {
        const lastTps = points.length > 0 ? points[points.length - 1].tps : 0;
        for (let step = 1; step <= missingBuckets; step++) {
          const stepAt = Math.max(
            startMs,
            Math.min(effectiveEndMs, (lastBucketId + step + 1) * bucketMs),
          );
          const phase: "gen" | "tool" = inToolAt(stepAt) ? "tool" : "gen";
          const decayedTps =
            phase === "tool" ? 0 : step === 1 ? Number((lastTps * 0.35).toFixed(1)) : 0;
          points.push({
            elapsedSec: Number(((stepAt - startMs) / 1000).toFixed(2)),
            tps: decayedTps,
            cumulativeTokens: Math.round(outputTokens),
            phase,
          });
        }
      }
    }

    points.sort((a, b) => a.elapsedSec - b.elapsedSec);
    const monotonic: TpsSeriesPoint[] = [];
    for (let i = 0; i < points.length; i++) {
      const pt = points[i];
      if (
        monotonic.length > 0 &&
        pt.elapsedSec - monotonic[monotonic.length - 1].elapsedSec < 0.01
      ) {
        monotonic[monotonic.length - 1] = pt;
      } else {
        monotonic.push(pt);
      }
    }

    if (monotonic.length === 1) {
      const only = monotonic[0];
      const anchorSec = joinedMidTurn ? Math.max(0, Number((only.elapsedSec - 1).toFixed(2))) : 0;
      monotonic.unshift({
        elapsedSec: anchorSec,
        tps: !joinedMidTurn && only.elapsedSec > 0.25 ? 0 : only.tps,
        cumulativeTokens: joinedMidTurn ? only.cumulativeTokens : 0,
        phase: "gen",
      });
    }

    if (monotonic.length > SERIES_MAX_BINS) {
      return monotonic.slice(monotonic.length - SERIES_MAX_BINS);
    }

    return monotonic;
  }

  const steadyRate = decodeTps > 0 ? decodeTps : genTps;
  if (outputTokens <= 0 || steadyRate <= 0) return [];

  const pts: TpsSeriesPoint[] = [];
  const hasRealisticTtft =
    firstTokenAtMs !== null && firstTokenAtMs > startMs && firstTokenAtMs - startMs <= 30000;
  const ttftEnd = hasRealisticTtft ? Math.max(startMs, Math.min(endMs, firstTokenAtMs)) : startMs;
  const rate = Number(steadyRate.toFixed(1));
  const genSpanMs = Math.max(1, wallMs - sumMergedIntervals(toolIntervals, startMs, endMs));

  const addPoint = (atMs: number, tpsVal: number, phase: "gen" | "tool"): void => {
    const clamped = Math.max(startMs, Math.min(endMs, atMs));
    const elapsedSec = Number(((clamped - startMs) / 1000).toFixed(2));
    const genSoFar = Math.max(
      0,
      clamped - startMs - sumMergedIntervals(toolIntervals, startMs, clamped),
    );
    const cumulativeTokens = Math.min(
      Math.round(outputTokens),
      Math.round((genSoFar / genSpanMs) * outputTokens),
    );
    pts.push({ elapsedSec, tps: tpsVal, cumulativeTokens, phase });
  };

  if (ttftEnd - startMs >= 200) {
    addPoint(startMs, 0, "gen");
    addPoint(ttftEnd, rate, "gen");
  } else {
    addPoint(startMs, rate, "gen");
  }

  for (const [ts, te] of mergedTools) {
    if (te - ts < 250 || te <= ttftEnd) continue;
    const effStart = Math.max(ts, ttftEnd);
    if (effStart > ttftEnd) addPoint(effStart, rate, "gen");
    const dipIn = effStart + Math.min(100, (te - effStart) * 0.2);
    const dipOut = te - Math.min(100, (te - effStart) * 0.2);
    addPoint(dipIn, 0, "tool");
    if (dipOut > dipIn + 20) addPoint(dipOut, 0, "tool");
    if (te < endMs) addPoint(te, rate, "gen");
  }

  addPoint(endMs, inToolAt(endMs) ? 0 : rate, inToolAt(endMs) ? "tool" : "gen");

  // Strictly sort & deduplicate by ascending elapsedSec so snapshot curves can never loop backwards
  pts.sort((a, b) => a.elapsedSec - b.elapsedSec);
  const monotonicPts: TpsSeriesPoint[] = [];
  for (let i = 0; i < pts.length; i++) {
    const pt = pts[i];
    if (
      monotonicPts.length > 0 &&
      pt.elapsedSec - monotonicPts[monotonicPts.length - 1].elapsedSec < 0.02
    ) {
      monotonicPts[monotonicPts.length - 1] = pt;
    } else {
      monotonicPts.push(pt);
    }
  }
  return monotonicPts;
}

function computeTurnMetrics(
  turn: TurnRecord,
  toolItems: Iterable<TurnItemRecord> | null,
  nowMs: number,
): TurnMetrics {
  const startMs =
    (typeof turn.startedAtMs === "number" ? turn.startedAtMs : parseTimestampMs(turn.startedAt)) ??
    turn.firstSeenAtMs ??
    nowMs;
  const isRunning = turn.status === "running" || turn.status === "pending";
  const endMs = isRunning
    ? Math.max(nowMs, startMs)
    : ((typeof turn.completedAtMs === "number"
        ? turn.completedAtMs
        : parseTimestampMs(turn.completedAt)) ??
      turn.lastUpdatedAtMs ??
      Math.max(nowMs, startMs));

  const wallMs = Math.max(0, endMs - startMs);

  const toolIntervals: TimeInterval[] = [];
  let activeToolCount = 0;
  const liveObservedFirstToken = typeof turn.firstTokenAtMs === "number";
  let firstTokenAtMs = liveObservedFirstToken ? turn.firstTokenAtMs : null;

  if (toolItems) {
    for (const item of toolItems) {
      if (!item) continue;
      const itemStart =
        typeof item.startedAtMs === "number" ? item.startedAtMs : parseTimestampMs(item.startedAt);

      const hasObservedOutput = item.observedTextLen > 0 || item.observedInputLen > 0;
      if (
        itemStart !== null &&
        itemStart >= startMs &&
        ((item.type && MODEL_OUTPUT_ITEM_TYPES.has(item.type)) || item._isTool) &&
        (!isRunning || hasObservedOutput) &&
        (firstTokenAtMs === null || itemStart < firstTokenAtMs)
      ) {
        firstTokenAtMs = itemStart;
      }

      if (!item._isTool) continue;
      const itemUpdated =
        typeof item.updatedAtMs === "number" ? item.updatedAtMs : parseTimestampMs(item.updatedAt);
      const tStart = itemStart ?? itemUpdated;
      if (tStart === null) continue;
      const itemCompleted =
        typeof item.completedAtMs === "number"
          ? item.completedAtMs
          : parseTimestampMs(item.completedAt);
      const itemActive =
        item.status !== null && ACTIVE_ITEM_STATUSES.has(item.status) && itemCompleted === null;
      if (itemActive && isRunning) activeToolCount += 1;
      const tEnd = itemCompleted ?? (itemActive ? nowMs : itemUpdated);
      if (tEnd !== null && tEnd > tStart) {
        toolIntervals.push({ startMs: tStart, endMs: tEnd });
      }
    }
  }

  if (firstTokenAtMs !== null) {
    if (firstTokenAtMs < startMs) firstTokenAtMs = startMs;
    if (firstTokenAtMs > endMs) firstTokenAtMs = endMs;
  }

  // Guard against partial snapshots (visibleTurnItems omitting early items of a long turn)
  if (!liveObservedFirstToken && !isRunning && firstTokenAtMs !== null) {
    const derivedTtft = firstTokenAtMs - startMs;
    const tailMs = Math.max(1, endMs - firstTokenAtMs);
    const exactOut = turn.turnTokenUsage?.outputTokens ?? turn.tokenUsage?.outputTokens ?? 0;
    const impliedTailTps = exactOut > 0 ? exactOut / (tailMs / 1000) : 0;
    if (derivedTtft > 30000 && (impliedTailTps > 800 || derivedTtft > wallMs * 0.5)) {
      firstTokenAtMs = null;
    }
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

  let decodeMs: number | null = null;
  if (firstTokenAtMs !== null) {
    const toolWaitAfterFirst = sumMergedIntervals(toolIntervals, firstTokenAtMs, endMs);
    decodeMs = Math.max(0, endMs - firstTokenAtMs - toolWaitAfterFirst);
  }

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
  let tokenSource: TokenSource = "none";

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
    turn.turnTokenUsage?.reasoningTokens ?? turn.tokenUsage?.reasoningOutputTokens ?? null;

  const minDurationMs = 150;
  const genTps = genMs >= minDurationMs && outputTokens > 0 ? outputTokens / (genMs / 1000) : 0;
  const wallTps = wallMs >= minDurationMs && outputTokens > 0 ? outputTokens / (wallMs / 1000) : 0;
  const decodeTps =
    decodeMs !== null && decodeMs >= minDurationMs && outputTokens > 0
      ? outputTokens / (decodeMs / 1000)
      : 0;

  let rollingTps = 0;
  const samplesHead = turn.samplesHead || 0;
  if (isRunning && turn.samples.length > samplesHead) {
    const cutoff = nowMs - ROLLING_WINDOW_MS;
    let windowTokens = 0;
    let earliestMs = nowMs;
    for (let i = turn.samples.length - 1; i >= samplesHead; i--) {
      const s = turn.samples[i];
      if (s.atMs < cutoff) break;
      windowTokens += s.tokens;
      const sampleStart = s.atMs - (s.durationMs || 0);
      if (sampleStart < earliestMs) earliestMs = sampleStart;
    }
    const spanMs = Math.max(400, nowMs - earliestMs);
    if (windowTokens > 0) {
      rollingTps = windowTokens / (spanMs / 1000);
    }
  }

  // Use industry-standard Decode TPS (excluding TTFT & tool wait) as the primary metric,
  // falling back to genTps when decodeMs is not yet established (<150ms or omitted TTFT).
  const displayTps = decodeTps > 0 ? decodeTps : genTps;

  let sparkBars: number[] | null = null;
  if (turn.sparkBins.length > 0) {
    let maxTok = 0;
    for (let i = 0; i < turn.sparkBins.length; i++) {
      if (turn.sparkBins[i].tokens > maxTok) maxTok = turn.sparkBins[i].tokens;
    }
    if (maxTok > 0) {
      sparkBars = turn.sparkBins.map((b) =>
        Math.max(18, Math.min(100, Math.round((b.tokens / maxTok) * 100))),
      );
    }
  }

  const tpsSeries = buildTpsSeries({
    turn,
    startMs,
    endMs,
    firstTokenAtMs,
    toolIntervals,
    outputTokens,
    genTps,
    decodeTps,
    isRunning,
  });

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
    sparkBars,
    tpsSeries,
    startedAtMs: startMs,
    firstTokenAtMs,
    completedAtMs: isRunning ? null : endMs,
  };
}

/**
 * Stateful tracker consuming decoded T3 Code WebSocket RPC messages.
 */
export class TpsStore implements TpsStoreLike {
  now: () => number;
  storage: StorageLike | null;
  autoSwitchOnSubscribe: boolean;
  threads: Map<string, ThreadState>;
  requestToThread: Map<string, string>;
  activeThreadId: string | null;
  listeners: Set<() => void>;
  history: HistoryTurnEntry[];
  recordedTurnIds: Set<string>;
  historyVersion: number;
  private _cachedLeaderboard: ModelLeaderboardEntry[] | null;
  private _cachedLeaderboardVersion: number;
  private _batchDepth: number;
  private _historyDirty: boolean;

  constructor(options: TpsStoreOptions = {}) {
    this.now = typeof options.now === "function" ? options.now : () => Date.now();
    this.storage = options.storage !== undefined ? options.storage : null;
    this.autoSwitchOnSubscribe = options.autoSwitchOnSubscribe !== false;
    this.threads = new Map();
    this.requestToThread = new Map();
    this.activeThreadId = null;
    this.listeners = new Set();
    this.history = [];
    this.recordedTurnIds = new Set();
    this.historyVersion = 0;
    this._cachedLeaderboard = null;
    this._cachedLeaderboardVersion = -1;
    this._batchDepth = 0;
    this._historyDirty = false;

    this._loadHistory();
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private _emit(): void {
    for (const listener of this.listeners) {
      try {
        listener();
      } catch {
        // Isolate UI listener errors
      }
    }
  }

  private _loadHistory(): void {
    if (!this.storage) return;
    try {
      const raw = this.storage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        this.history = (parsed as HistoryTurnEntry[]).slice(-MAX_HISTORY_TURNS);
        for (const entry of this.history) {
          if (entry && entry.turnId) this.recordedTurnIds.add(entry.turnId);
        }
      }
    } catch {
      // Ignore corrupted storage
    }
  }

  private _saveHistory(): void {
    if (!this.storage) return;
    if (this._batchDepth > 0) {
      this._historyDirty = true;
      return;
    }
    this._historyDirty = false;
    try {
      this.storage.setItem(STORAGE_KEY, JSON.stringify(this.history.slice(-MAX_HISTORY_TURNS)));
    } catch {
      // Ignore quota errors
    }
  }

  private _flushBatch(): void {
    if (this._batchDepth === 0 && this._historyDirty) {
      this._saveHistory();
    }
  }

  clearHistory(): void {
    this.history = [];
    this.recordedTurnIds.clear();
    this.historyVersion += 1;
    this._cachedLeaderboard = null;
    this._saveHistory();
    this._emit();
  }

  getHistoryVersion(): number {
    return this.historyVersion;
  }

  getThreadVersion(threadId: string | null = this.activeThreadId): number {
    const targetId = threadId || this.activeThreadId;
    const state = targetId ? this.threads.get(targetId) : null;
    return state ? state.version : 0;
  }

  hasActiveTurn(threadId: string | null = this.activeThreadId): boolean {
    const targetId = threadId || this.activeThreadId;
    const state = targetId ? this.threads.get(targetId) : null;
    return Boolean(state && state.runningTurnIds.size > 0);
  }

  setActiveThreadId(threadId: string | null): void {
    if (!threadId || threadId === this.activeThreadId) return;
    this.activeThreadId = threadId;
    this._emit();
  }

  private _getOrCreateThread(threadId: string): ThreadState {
    let state = this.threads.get(threadId);
    if (!state) {
      state = {
        threadId,
        title: "",
        model: null,
        turns: new Map(),
        sortedTurnsCache: null,
        turnsOrderDirty: true,
        items: new Map(),
        itemsByTurn: new Map(),
        runningTurnIds: new Set(),
        messageToTurn: new Map(),
        version: 0,
        cachedSummary: null,
        cachedSummaryVersion: -1,
        cachedSummaryNowMs: -1,
        lastUpdatedAtMs: this.now(),
      };
      this.threads.set(threadId, state);
    }
    return state;
  }

  private _upsertTurn(threadState: ThreadState, rawTurn: unknown): TurnRecord | null {
    if (!isPlainObject(rawTurn) || typeof rawTurn.id !== "string" || !rawTurn.id) return null;
    const nowMs = this.now();
    let existing = threadState.turns.get(rawTurn.id);
    if (!existing) {
      const startedAt = typeof rawTurn.startedAt === "string" ? rawTurn.startedAt : null;
      const completedAt = typeof rawTurn.completedAt === "string" ? rawTurn.completedAt : null;
      existing = {
        id: rawTurn.id,
        threadId: threadState.threadId,
        providerThreadId:
          typeof rawTurn.providerThreadId === "string" ? rawTurn.providerThreadId : null,
        ordinal: typeof rawTurn.ordinal === "number" ? rawTurn.ordinal : 0,
        status: typeof rawTurn.status === "string" ? rawTurn.status : "running",
        model:
          (typeof rawTurn.model === "string" ? rawTurn.model : null) || threadState.model || null,
        startedAt,
        startedAtMs: parseTimestampMs(startedAt),
        completedAt,
        completedAtMs: parseTimestampMs(completedAt),
        tokenUsage: null,
        turnTokenUsage: null,
        estimatedTokens: 0,
        accumulatedExactOutput: 0,
        lastSeenStepOutput: 0,
        lastSeenUsageUpdatedAt: null,
        samples: [],
        samplesHead: 0,
        sparkBins: [],
        seriesBins: [],
        seriesBucketMs: SERIES_BASE_BUCKET_MS,
        seriesTrimmed: false,
        firstTokenAtMs: null,
        lastOutputAtMs: null,
        firstSeenAtMs: nowMs,
        lastUpdatedAtMs: nowMs,
        version: 0,
        cachedMetrics: null,
        cachedMetricsVersion: -1,
      };
      threadState.turns.set(rawTurn.id, existing);
      threadState.turnsOrderDirty = true;
    }

    if (typeof rawTurn.providerThreadId === "string") {
      existing.providerThreadId = rawTurn.providerThreadId;
    }
    if (typeof rawTurn.ordinal === "number" && rawTurn.ordinal !== existing.ordinal) {
      existing.ordinal = rawTurn.ordinal;
      threadState.turnsOrderDirty = true;
    }
    if (typeof rawTurn.status === "string") {
      existing.status = rawTurn.status;
    }
    if (existing.status === "running" || existing.status === "pending") {
      threadState.runningTurnIds.add(existing.id);
    } else {
      threadState.runningTurnIds.delete(existing.id);
    }
    if (typeof rawTurn.model === "string" && rawTurn.model) existing.model = rawTurn.model;
    if (typeof rawTurn.startedAt === "string" && rawTurn.startedAt !== existing.startedAt) {
      existing.startedAt = rawTurn.startedAt;
      existing.startedAtMs = parseTimestampMs(rawTurn.startedAt);
    }
    if (typeof rawTurn.completedAt === "string" && rawTurn.completedAt !== existing.completedAt) {
      existing.completedAt = rawTurn.completedAt;
      existing.completedAtMs = parseTimestampMs(rawTurn.completedAt);
    }

    if (isPlainObject(rawTurn.tokenUsage)) {
      const tu = rawTurn.tokenUsage as RawTokenUsage;
      const nextOut = tu.outputTokens;
      const nextUpdatedAt = tu.updatedAt ?? null;
      if (typeof nextOut === "number" && Number.isFinite(nextOut) && nextOut > 0) {
        if (nextUpdatedAt && nextUpdatedAt !== existing.lastSeenUsageUpdatedAt) {
          if (nextOut >= existing.lastSeenStepOutput) {
            existing.accumulatedExactOutput += nextOut - existing.lastSeenStepOutput;
          } else {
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
      existing.tokenUsage = tu;
    }

    if (isPlainObject(rawTurn.turnTokenUsage)) {
      existing.turnTokenUsage = rawTurn.turnTokenUsage as RawTurnTokenUsage;
    }

    existing.lastUpdatedAtMs = nowMs;
    existing.version += 1;
    existing.cachedMetrics = null;
    threadState.lastUpdatedAtMs = nowMs;
    threadState.version += 1;

    if (TERMINAL_TURN_STATUSES.has(existing.status) && !this.recordedTurnIds.has(existing.id)) {
      const metrics = this._getTurnMetrics(threadState, existing, nowMs);
      if (metrics.outputTokens > 0 && metrics.displayTps > 0 && metrics.genMs >= 150) {
        this.recordedTurnIds.add(existing.id);
        this.history.push({
          turnId: metrics.turnId,
          threadId: metrics.threadId,
          model: metrics.model,
          outputTokens: metrics.outputTokens,
          genMs: metrics.genMs,
          decodeMs: metrics.decodeMs,
          wallMs: metrics.wallMs,
          toolWaitMs: metrics.toolWaitMs,
          ttftMs: metrics.ttftMs,
          genTps: Number(metrics.genTps.toFixed(2)),
          decodeTps: Number(metrics.decodeTps.toFixed(2)),
          wallTps: Number(metrics.wallTps.toFixed(2)),
          isEstimated: metrics.isEstimated,
          completedAtMs: metrics.completedAtMs || nowMs,
        });
        if (this.history.length > MAX_HISTORY_TURNS) {
          this.history = this.history.slice(-MAX_HISTORY_TURNS);
        }
        this.historyVersion += 1;
        this._cachedLeaderboard = null;
        this._saveHistory();
      }
    }

    return existing;
  }

  private _upsertItem(
    threadState: ThreadState,
    rawItem: unknown,
    options: { fromSnapshot?: boolean } = {},
  ): void {
    if (!isPlainObject(rawItem)) return;
    const item = isPlainObject(rawItem.item) ? rawItem.item : rawItem;
    if (typeof item.id !== "string" || !item.id) return;

    const existing = threadState.items.get(item.id);
    const prevTurnId = existing ? existing.providerTurnId : null;
    const fromSnapshot = Boolean(options.fromSnapshot);

    const startedAt =
      (typeof item.startedAt === "string" ? item.startedAt : null) ||
      (existing ? existing.startedAt : null) ||
      null;
    const completedAt =
      (typeof item.completedAt === "string" ? item.completedAt : null) ||
      (existing ? existing.completedAt : null) ||
      null;
    const updatedAt =
      (typeof item.updatedAt === "string" ? item.updatedAt : null) ||
      (existing ? existing.updatedAt : null) ||
      null;

    const modelText = extractModelText(item);
    const toolInputText = extractToolInputText(item);
    const prevObservedTextLen = existing ? existing.observedTextLen : 0;
    const prevObservedInputLen = existing ? existing.observedInputLen : 0;

    const merged: TurnItemRecord = {
      id: item.id,
      type: (typeof item.type === "string" ? item.type : null) || (existing ? existing.type : null),
      status:
        (typeof item.status === "string" ? item.status : null) ||
        (existing ? existing.status : null),
      providerTurnId:
        (typeof item.providerTurnId === "string" ? item.providerTurnId : null) || prevTurnId,
      messageId:
        (typeof item.messageId === "string" ? item.messageId : null) ||
        (existing ? existing.messageId : null),
      toolNonExecutionKind:
        item.toolNonExecutionKind ?? (existing ? existing.toolNonExecutionKind : null) ?? null,
      startedAt,
      startedAtMs:
        existing && existing.startedAt === startedAt
          ? existing.startedAtMs
          : parseTimestampMs(startedAt),
      completedAt,
      completedAtMs:
        existing && existing.completedAt === completedAt
          ? existing.completedAtMs
          : parseTimestampMs(completedAt),
      updatedAt,
      updatedAtMs:
        existing && existing.updatedAt === updatedAt
          ? existing.updatedAtMs
          : parseTimestampMs(updatedAt),
      observedTextLen: Math.max(prevObservedTextLen, modelText.length),
      observedInputLen: Math.max(prevObservedInputLen, toolInputText.length),
      _isTool: false,
    };
    merged._isTool = isToolItem(merged);
    threadState.items.set(item.id, merged);

    const nextTurnId = merged.providerTurnId;
    if (prevTurnId && prevTurnId !== nextTurnId) {
      const oldBucket = threadState.itemsByTurn.get(prevTurnId);
      if (oldBucket) oldBucket.delete(item.id);
      const oldTurn = threadState.turns.get(prevTurnId);
      if (oldTurn) {
        oldTurn.version += 1;
        oldTurn.cachedMetrics = null;
      }
    }
    if (nextTurnId) {
      let bucket = threadState.itemsByTurn.get(nextTurnId);
      if (!bucket) {
        bucket = new Map();
        threadState.itemsByTurn.set(nextTurnId, bucket);
      }
      bucket.set(item.id, merged);
      const turn = threadState.turns.get(nextTurnId);
      if (turn) {
        turn.version += 1;
        turn.cachedMetrics = null;
      }
    }

    if (merged.messageId && nextTurnId) {
      threadState.messageToTurn.set(merged.messageId, nextTurnId);
    }
    if (merged.id && nextTurnId) {
      threadState.messageToTurn.set(merged.id, nextTurnId);
    }

    const turn = fromSnapshot
      ? nextTurnId
        ? threadState.turns.get(nextTurnId) || null
        : null
      : (nextTurnId ? threadState.turns.get(nextTurnId) : null) ||
        this._findRunningTurn(threadState);
    if (turn && (turn.status === "running" || turn.status === "pending")) {
      const textDelta =
        modelText.length > prevObservedTextLen ? modelText.slice(prevObservedTextLen) : "";
      const inputDelta =
        toolInputText.length > prevObservedInputLen
          ? toolInputText.slice(prevObservedInputLen)
          : "";
      const est = estimateTokensFromText(textDelta) + estimateTokensFromText(inputDelta);
      if (est > 0) {
        const atMs =
          merged.updatedAtMs ??
          merged.startedAtMs ??
          (fromSnapshot ? turn.startedAtMs : null) ??
          this.now();
        const prevRefMs =
          (existing && existing.updatedAtMs) ||
          merged.startedAtMs ||
          turn.lastOutputAtMs ||
          turn.startedAtMs ||
          atMs - SERIES_BASE_BUCKET_MS;
        const spanMs = Math.max(
          SERIES_BASE_BUCKET_MS,
          Math.min(4000, Math.max(0, atMs - prevRefMs) || SERIES_BASE_BUCKET_MS),
        );
        this._recordOutputTokens(threadState, turn, est, atMs, spanMs);
      }
    }

    threadState.version += 1;
  }

  private _getTurnItems(threadState: ThreadState, turnId: string): Iterable<TurnItemRecord> | null {
    const bucket = threadState.itemsByTurn.get(turnId);
    return bucket ? bucket.values() : null;
  }

  private _getTurnMetrics(threadState: ThreadState, turn: TurnRecord, nowMs: number): TurnMetrics {
    const isRunning = turn.status === "running" || turn.status === "pending";
    if (!isRunning && turn.cachedMetrics && turn.cachedMetricsVersion === turn.version) {
      return turn.cachedMetrics;
    }
    const metrics = computeTurnMetrics(turn, this._getTurnItems(threadState, turn.id), nowMs);
    if (!isRunning) {
      turn.cachedMetrics = metrics;
      turn.cachedMetricsVersion = turn.version;
    }
    return metrics;
  }

  private _findRunningTurn(threadState: ThreadState): TurnRecord | null {
    if (threadState.runningTurnIds.size === 0) return null;
    let latest: TurnRecord | null = null;
    for (const turnId of threadState.runningTurnIds) {
      const turn = threadState.turns.get(turnId);
      if (!turn) continue;
      if (!latest || (turn.ordinal ?? 0) >= (latest.ordinal ?? 0)) {
        latest = turn;
      }
    }
    return latest;
  }

  private _recordOutputTokens(
    threadState: ThreadState,
    turn: TurnRecord,
    est: number,
    atMs: number,
    batchSpanMs = 0,
  ): void {
    if (est <= 0) return;
    const firstAt = batchSpanMs > 0 ? Math.max(turn.startedAtMs ?? 0, atMs - batchSpanMs) : atMs;
    if (turn.firstTokenAtMs === null || firstAt < turn.firstTokenAtMs) {
      turn.firstTokenAtMs = firstAt;
    }
    turn.lastOutputAtMs = Math.max(turn.lastOutputAtMs || 0, atMs);
    turn.estimatedTokens += est;
    turn.samples.push({ atMs, tokens: est, durationMs: batchSpanMs });

    const bucketId = Math.floor(atMs / SPARK_BUCKET_MS);
    const bins = turn.sparkBins;
    if (bins.length > 0 && bins[bins.length - 1].bucketId === bucketId) {
      bins[bins.length - 1].tokens += est;
    } else {
      bins.push({ bucketId, tokens: est });
      if (bins.length > SPARK_MAX_BINS) {
        bins.splice(0, bins.length - SPARK_MAX_BINS);
      }
    }

    const sBucketMs = turn.seriesBucketMs || SERIES_BASE_BUCKET_MS;
    const sBins = turn.seriesBins;
    const sliceCount =
      batchSpanMs > sBucketMs ? Math.max(1, Math.min(8, Math.round(batchSpanMs / sBucketMs))) : 1;
    const tokensPerSlice = est / sliceCount;
    const startCumulative = turn.estimatedTokens - est;

    for (let s = 0; s < sliceCount; s++) {
      const sliceAt =
        batchSpanMs > 0
          ? Math.round(atMs - batchSpanMs + ((s + 0.5) / sliceCount) * batchSpanMs)
          : atMs;
      const sBucketId = Math.floor(sliceAt / sBucketMs);
      const sliceCum = startCumulative + tokensPerSlice * (s + 1);
      if (sBins.length > 0 && sBucketId <= sBins[sBins.length - 1].bucketId) {
        const last = sBins[sBins.length - 1];
        last.tokens += tokensPerSlice;
        last.atMs = Math.max(last.atMs, sliceAt);
        last.cumulativeTokens = Math.max(last.cumulativeTokens, sliceCum);
      } else {
        sBins.push({
          bucketId: sBucketId,
          atMs: sliceAt,
          tokens: tokensPerSlice,
          cumulativeTokens: sliceCum,
        });
        if (sBins.length > SERIES_MAX_BINS + 1) {
          sBins.splice(0, sBins.length - (SERIES_MAX_BINS + 1));
          turn.seriesTrimmed = true;
        }
      }
    }

    const pruneCutoff = atMs - ROLLING_WINDOW_MS * 2;
    while (
      turn.samplesHead < turn.samples.length &&
      turn.samples[turn.samplesHead].atMs < pruneCutoff
    ) {
      turn.samplesHead += 1;
    }
    if (turn.samplesHead > 64 && turn.samplesHead * 2 >= turn.samples.length) {
      turn.samples = turn.samples.slice(turn.samplesHead);
      turn.samplesHead = 0;
    }
    turn.lastUpdatedAtMs = atMs;
    turn.version += 1;
    turn.cachedMetrics = null;
    threadState.lastUpdatedAtMs = atMs;
    threadState.version += 1;
  }

  private _applyTextDelta(threadState: ThreadState, frame: PlainObject): void {
    const chunk = typeof frame.chunk === "string" ? frame.chunk : "";
    if (!chunk) return;

    const mirrorItemId = typeof frame.mirrorItemId === "string" ? frame.mirrorItemId : null;
    const frameId = typeof frame.id === "string" ? frame.id : null;
    const itemId = mirrorItemId || (frame.target === "turn-item" ? frameId : null);
    if (itemId) {
      const trackedItem = threadState.items.get(itemId);
      if (trackedItem) {
        const nextLen =
          typeof frame.offset === "number"
            ? frame.offset + chunk.length
            : trackedItem.observedTextLen + chunk.length;
        if (nextLen > trackedItem.observedTextLen) {
          trackedItem.observedTextLen = nextLen;
        }
      }
    }

    const est = estimateTokensFromText(chunk);
    if (est <= 0) return;

    const mappedTurnId =
      (mirrorItemId && threadState.messageToTurn.get(mirrorItemId)) ||
      (frameId && threadState.messageToTurn.get(frameId)) ||
      null;

    const turn =
      (mappedTurnId && threadState.turns.get(mappedTurnId)) || this._findRunningTurn(threadState);

    if (!turn) return;

    const atMs = parseTimestampMs(frame.occurredAt) ?? this.now();
    this._recordOutputTokens(threadState, turn, est, atMs, 0);
  }

  private _ingestProjection(threadId: string | null, projection: unknown): void {
    if (!isPlainObject(projection)) return;
    const threadObj = isPlainObject(projection.thread) ? projection.thread : null;
    const resolvedThreadId =
      (threadObj && typeof threadObj.id === "string" ? threadObj.id : null) || threadId;
    if (!resolvedThreadId) return;

    const threadState = this._getOrCreateThread(resolvedThreadId);
    if (threadObj && typeof threadObj.title === "string") {
      threadState.title = threadObj.title;
    }
    const modelSelection =
      threadObj && isPlainObject(threadObj.modelSelection) ? threadObj.modelSelection : null;
    if (modelSelection && typeof modelSelection.model === "string") {
      threadState.model = modelSelection.model;
    }

    if (Array.isArray(projection.providerTurns)) {
      for (const turn of projection.providerTurns) {
        this._upsertTurn(threadState, turn);
      }
    }
    if (Array.isArray(projection.turnItems)) {
      for (const item of projection.turnItems) {
        this._upsertItem(threadState, item, { fromSnapshot: true });
      }
    }
    if (Array.isArray(projection.visibleTurnItems)) {
      for (const entry of projection.visibleTurnItems) {
        this._upsertItem(threadState, entry, { fromSnapshot: true });
      }
    }

    if (!this.activeThreadId) {
      this.activeThreadId = resolvedThreadId;
    }
  }

  private _ingestEvent(threadId: string | null, event: unknown): void {
    if (!isPlainObject(event) || typeof event.type !== "string") return;
    const payload = event.payload;
    const resolvedThreadId =
      threadId ||
      (typeof event.threadId === "string" ? event.threadId : null) ||
      (isPlainObject(payload) && typeof payload.threadId === "string" ? payload.threadId : null);
    if (!resolvedThreadId) return;

    const threadState = this._getOrCreateThread(resolvedThreadId);
    if (event.type === "provider-turn.updated") {
      this._upsertTurn(threadState, payload);
    } else if (event.type === "turn-item.updated") {
      this._upsertItem(threadState, payload);
    } else if (event.type === "thread.updated" && isPlainObject(payload)) {
      if (typeof payload.title === "string") threadState.title = payload.title;
      if (
        isPlainObject(payload.modelSelection) &&
        typeof payload.modelSelection.model === "string"
      ) {
        threadState.model = payload.modelSelection.model;
      }
    }
  }

  private _ingestSubscribeFrame(threadId: string | null, frame: unknown): boolean {
    if (!isPlainObject(frame)) return false;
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

  handleOutboundMessage(raw: string, parsedMessages?: RpcMessage[] | null): void {
    const messages = parsedMessages !== undefined ? parsedMessages : this._parseRpcMessages(raw);
    if (!messages || messages.length === 0) return;
    for (let i = 0; i < messages.length; i++) {
      const msg = messages[i];
      if (!isPlainObject(msg)) continue;
      if (msg._tag === "Request" && msg.id !== undefined) {
        const tag = msg.tag;
        const threadId =
          isPlainObject(msg.payload) && typeof msg.payload.threadId === "string"
            ? msg.payload.threadId
            : null;
        if (
          threadId &&
          (tag === "orchestration.subscribeThread" ||
            tag === "orchestration.getThreadProjection" ||
            tag === "peerLinks.subscribeThread")
        ) {
          this.requestToThread.set(String(msg.id), threadId);
          if (
            (tag === "orchestration.subscribeThread" || tag === "peerLinks.subscribeThread") &&
            (this.autoSwitchOnSubscribe || !this.activeThreadId)
          ) {
            this.activeThreadId = threadId;
            this._emit();
          }
        }
      } else if (msg._tag === "Interrupt" && msg.requestId !== undefined) {
        this.requestToThread.delete(String(msg.requestId));
      }
    }
  }

  handleInboundMessage(raw: string, parsedMessages?: RpcMessage[] | null): void {
    const messages = parsedMessages !== undefined ? parsedMessages : this._parseRpcMessages(raw);
    if (!messages || messages.length === 0) return;
    let changed = false;

    this._batchDepth += 1;
    try {
      for (let i = 0; i < messages.length; i++) {
        const msg = messages[i];
        if (!isPlainObject(msg)) continue;
        const reqId = msg.requestId !== undefined ? String(msg.requestId) : null;
        const threadId = reqId ? this.requestToThread.get(reqId) || null : null;

        if (msg._tag === "Chunk" && Array.isArray(msg.values)) {
          const vals = msg.values;
          for (let j = 0; j < vals.length; j++) {
            if (this._ingestSubscribeFrame(threadId, vals[j])) {
              changed = true;
            }
          }
        } else if (msg._tag === "Exit" && isPlainObject(msg.exit) && msg.exit._tag === "Success") {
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
    } finally {
      this._batchDepth -= 1;
      this._flushBatch();
    }

    if (changed) this._emit();
  }

  private _parseRpcMessages(raw: string): RpcMessage[] {
    if (typeof raw !== "string" || raw.length < 2) return [];
    const first = raw.charCodeAt(0);
    if (first !== 123 && first !== 91) {
      const trimmed = raw.trim();
      if (!trimmed || (trimmed[0] !== "{" && trimmed[0] !== "[")) return [];
      try {
        const parsed: unknown = JSON.parse(trimmed);
        return Array.isArray(parsed) ? (parsed as RpcMessage[]) : [parsed as RpcMessage];
      } catch {
        return [];
      }
    }
    try {
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as RpcMessage[]) : [parsed as RpcMessage];
    } catch {
      return [];
    }
  }

  getThreadSummary(threadId: string | null = this.activeThreadId): ThreadSummary {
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

    const hasRunning = threadState.runningTurnIds.size > 0;
    const nowMs = this.now();
    if (
      threadState.cachedSummary &&
      threadState.cachedSummaryVersion === threadState.version &&
      (!hasRunning || threadState.cachedSummaryNowMs === nowMs)
    ) {
      return threadState.cachedSummary;
    }

    let sortedTurns = threadState.sortedTurnsCache;
    if (threadState.turnsOrderDirty || !sortedTurns) {
      sortedTurns = [...threadState.turns.values()].sort(
        (a, b) => (a.ordinal ?? 0) - (b.ordinal ?? 0) || a.firstSeenAtMs - b.firstSeenAtMs,
      );
      threadState.sortedTurnsCache = sortedTurns;
      threadState.turnsOrderDirty = false;
    }

    const len = sortedTurns.length;
    const computedTurns: TurnMetrics[] = [];
    let runningTurn: TurnMetrics | null = null;
    let latestWithTokens: TurnMetrics | null = null;
    for (let i = 0; i < len; i++) {
      const m = this._getTurnMetrics(threadState, sortedTurns[i], nowMs);
      computedTurns.push(m);
      if (m.isRunning) runningTurn = m;
      if (m.outputTokens > 0) latestWithTokens = m;
    }
    computedTurns.reverse();

    const latestCompleted = latestWithTokens || computedTurns[0] || null;

    const summary: ThreadSummary = {
      threadId: threadState.threadId,
      title: threadState.title,
      model: formatModelName(
        runningTurn?.rawModel || latestCompleted?.rawModel || threadState.model,
      ),
      currentTurn: runningTurn || latestCompleted,
      turns: computedTurns,
    };
    threadState.cachedSummary = summary;
    threadState.cachedSummaryVersion = threadState.version;
    threadState.cachedSummaryNowMs = nowMs;
    return summary;
  }

  getModelLeaderboard(): ModelLeaderboardEntry[] {
    if (this._cachedLeaderboard && this._cachedLeaderboardVersion === this.historyVersion) {
      return this._cachedLeaderboard;
    }
    const byModel = new Map<
      string,
      {
        model: string;
        turns: number;
        totalTokens: number;
        totalGenMs: number;
        totalTtftMs: number;
        ttftCount: number;
        peakTps: number;
        lastSeenAtMs: number;
      }
    >();
    for (let i = 0; i < this.history.length; i++) {
      const entry = this.history[i];
      const entryTps =
        typeof entry?.decodeTps === "number" &&
        Number.isFinite(entry.decodeTps) &&
        entry.decodeTps > 0
          ? entry.decodeTps
          : entry?.genTps;
      const entryMs =
        typeof entry?.decodeMs === "number" &&
        Number.isFinite(entry.decodeMs) &&
        entry.decodeMs >= 150
          ? entry.decodeMs
          : entry?.genMs;
      if (!entry || !entry.model || !Number.isFinite(entryTps) || entryTps <= 0) continue;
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
      agg.totalGenMs += entryMs || 0;
      if (typeof entry.ttftMs === "number" && Number.isFinite(entry.ttftMs)) {
        agg.totalTtftMs += entry.ttftMs;
        agg.ttftCount += 1;
      }
      if (entryTps > agg.peakTps) agg.peakTps = entryTps;
      if ((entry.completedAtMs || 0) > agg.lastSeenAtMs) {
        agg.lastSeenAtMs = entry.completedAtMs || 0;
      }
    }

    const result: ModelLeaderboardEntry[] = [...byModel.values()]
      .map((agg) => ({
        ...agg,
        avgTps: agg.totalGenMs > 0 ? agg.totalTokens / (agg.totalGenMs / 1000) : 0,
        avgTtftMs: agg.ttftCount > 0 ? agg.totalTtftMs / agg.ttftCount : null,
      }))
      .sort((a, b) => b.avgTps - a.avgTps);
    this._cachedLeaderboard = result;
    this._cachedLeaderboardVersion = this.historyVersion;
    return result;
  }
}

export const tpsEngineApi: TpsEngineApi = {
  TpsStore,
  decodeCompactIds,
  estimateTokensFromText,
  sumMergedIntervals,
  formatModelName,
  formatDuration,
  formatTtft,
  formatTokens,
  formatTps,
};

if (typeof globalThis !== "undefined") {
  globalThis.T3TpsEngine = tpsEngineApi;
}
