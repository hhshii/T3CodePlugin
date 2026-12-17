export type HudMode = "thread-details" | "model-inline";

export type LocalePreference = "auto" | "zh" | "zh-TW" | "en" | "ja" | "ko" | (string & {});

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

export type RpcMessage = Record<string, unknown>;

export type RpcListener = (raw: string, parsed: RpcMessage[] | null) => void;

export interface LocaleMeta {
  preference: LocalePreference;
  detected: string;
}

export type LocaleChangeListener = (locale: string, meta: LocaleMeta) => void;

export type TranslatorFn<K extends string = string> = (
  key: K,
  params?: Record<string, string | number | undefined>,
) => string;

export type MessageDictionary<K extends string = string> = Record<
  string,
  Partial<Record<K, string>>
>;

export interface HudRegistrationDef {
  id: string;
  order?: number;
  pluginId?: string;
  label?: string;
  render?: () => unknown;
  [key: string]: unknown;
}

export interface PluginInfo {
  id: string;
  name: string;
  description: string;
  version: string;
  enabled: boolean;
  active: boolean;
}

export interface PluginContext {
  host: PluginHost;
  storage: StorageLike | null;
  onRpcOutbound(fn: RpcListener): () => void;
  onRpcInbound(fn: RpcListener): () => void;
  onThreadChange(fn: (threadId: string) => void): () => void;
  onLocaleChange(fn: LocaleChangeListener): () => void;
  onHudModeChange(fn: (mode: HudMode) => void): () => void;
  getHudMode(): HudMode;
  setHudMode(mode: string): HudMode;
  getLocale(): string;
  getLocalePreference(): LocalePreference;
  getDetectedLocale(): string;
  setLocalePreference(pref: string): void;
  createTranslator<K extends string>(dictionaries: MessageDictionary<K>): TranslatorFn<K>;
  getActiveThreadId(): string | null;
  onDomReady(fn: () => void): () => void;
  registerHudTab(def: HudRegistrationDef): () => void;
  registerPillSegment(def: HudRegistrationDef): () => void;
  registerDockedWidget(def: HudRegistrationDef): () => void;
  requestHudRender(): void;
}

export type PluginDisposeResult = void | (() => void) | { dispose?: () => void };

export interface PluginDefinition {
  id: string;
  name?: string;
  description?: string;
  version?: string;
  defaultEnabled?: boolean;
  setup?: (ctx: PluginContext) => PluginDisposeResult;
}

export interface PluginRecord {
  def: PluginDefinition;
  active: boolean;
  dispose: (() => void) | null;
}

export interface PluginHost {
  version: string;
  storage: StorageLike | null;
  registerPlugin(def: PluginDefinition): PluginRecord;
  isEnabled(pluginId: string): boolean;
  setEnabled(pluginId: string, enabled: boolean): boolean;
  listPlugins(): PluginInfo[];
  getActiveThreadId(): string | null;
  setActiveThreadId(threadId: string): void;
  onThreadChange(fn: (threadId: string) => void): () => void;
  getHudMode(): HudMode;
  setHudMode(mode: string): HudMode;
  onHudModeChange(fn: (mode: HudMode) => void): () => void;
  getLocale(): string;
  getDetectedLocale(): string;
  getLocalePreference(): LocalePreference;
  setLocalePreference(pref: string): void;
  syncLocaleFromHost(): void;
  createTranslator<K extends string>(dictionaries: MessageDictionary<K>): TranslatorFn<K>;
  onDomReady(callback: () => void): () => void;
  onLocaleChange(fn: LocaleChangeListener): () => void;
  subscribeRegistry(fn: () => void): () => void;
  registerHudTab(def: HudRegistrationDef): () => void;
  listHudTabs(): HudRegistrationDef[];
  registerPillSegment(def: HudRegistrationDef): () => void;
  listPillSegments(): HudRegistrationDef[];
  registerDockedWidget(def: HudRegistrationDef): () => void;
  listDockedWidgets(): HudRegistrationDef[];
  requestHudRender(): void;
  subscribeHud(fn: (reason: string) => void): () => void;
  installWebSocketTap(targetGlobal?: typeof globalThis): boolean;
  installNavigationTap(): void;
  installLocaleObserver(): MutationObserver | null;
  emitOutbound(raw: string): void;
  emitInbound(raw: string): void;
  syncActiveThreadFromLocation(): void;
}

export interface TimeInterval {
  startMs: number;
  endMs: number;
}

export interface TpsSeriesPoint {
  elapsedSec: number;
  tps: number;
  cumulativeTokens: number;
  phase: "gen" | "tool";
}

export type TokenSource =
  | "none"
  | "turnTokenUsage"
  | "tokenUsage"
  | "liveTokenUsage"
  | "textDeltaEstimate";

export interface TurnMetrics {
  turnId: string;
  threadId: string;
  ordinal: number;
  model: string;
  rawModel: string | null;
  status: string;
  isRunning: boolean;
  waitingOnTool: boolean;
  activeToolCount: number;
  outputTokens: number;
  reasoningTokens: number | null;
  isEstimated: boolean;
  tokenSource: TokenSource;
  wallMs: number;
  toolWaitMs: number;
  genMs: number;
  decodeMs: number | null;
  ttftMs: number | null;
  liveTtftMs: number | null;
  ttftPending: boolean;
  toolExcluded: boolean;
  genTps: number;
  decodeTps: number;
  wallTps: number;
  rollingTps: number;
  displayTps: number;
  sparkBars: number[] | null;
  tpsSeries: TpsSeriesPoint[];
  startedAtMs: number;
  firstTokenAtMs: number | null;
  completedAtMs: number | null;
}

export interface ThreadSummary {
  threadId: string | null;
  title: string;
  model: string | null;
  currentTurn: TurnMetrics | null;
  turns: TurnMetrics[];
}

export interface HistoryTurnEntry {
  turnId: string;
  threadId: string;
  model: string;
  outputTokens: number;
  genMs: number;
  decodeMs?: number | null;
  wallMs: number;
  toolWaitMs: number;
  ttftMs: number | null;
  genTps: number;
  decodeTps?: number;
  wallTps: number;
  isEstimated: boolean;
  completedAtMs: number;
}

export interface ModelLeaderboardEntry {
  model: string;
  turns: number;
  totalTokens: number;
  totalGenMs: number;
  totalTtftMs: number;
  ttftCount: number;
  peakTps: number;
  lastSeenAtMs: number;
  avgTps: number;
  avgTtftMs: number | null;
}

export interface TpsStoreOptions {
  now?: () => number;
  storage?: StorageLike | null;
  autoSwitchOnSubscribe?: boolean;
}

export interface TpsStoreLike {
  activeThreadId: string | null;
  subscribe(listener: () => void): () => void;
  clearHistory(): void;
  getHistoryVersion(): number;
  getThreadVersion(threadId?: string | null): number;
  hasActiveTurn(threadId?: string | null): boolean;
  setActiveThreadId(threadId: string | null): void;
  handleOutboundMessage(raw: string, parsedMessages?: RpcMessage[] | null): void;
  handleInboundMessage(raw: string, parsedMessages?: RpcMessage[] | null): void;
  getThreadSummary(threadId?: string | null): ThreadSummary;
  getModelLeaderboard(): ModelLeaderboardEntry[];
}

export interface TpsEngineApi {
  TpsStore: new (options?: TpsStoreOptions) => TpsStoreLike;
  decodeCompactIds<T>(frame: T): T;
  estimateTokensFromText(text: string): number;
  sumMergedIntervals(intervals: TimeInterval[], clipStart: number, clipEnd: number): number;
  formatModelName(model: string | null | undefined): string;
  formatDuration(ms: number): string;
  formatTtft(ms: number | null | undefined): string;
  formatTokens(count: number): string;
  formatTps(tps: number): string;
}

export interface GlobalT3TpsDebug {
  store: TpsStoreLike;
  engine: TpsEngineApi;
  host: PluginHost;
  getSummary(threadId?: string | null): ThreadSummary;
  getLeaderboard(): ModelLeaderboardEntry[];
  getMode(): HudMode;
  setMode(mode: string): HudMode;
}

declare global {
  var T3HUD: PluginHost | undefined;
  var T3CodePlugin: PluginHost | undefined;
  var T3CodePluginHostFactory:
    | {
        createPluginHost: (options?: Record<string, unknown>) => PluginHost;
        resolveDictionaryLocale: (
          rawLocale: string,
          dictionaries: Record<string, unknown>,
        ) => string;
      }
    | undefined;
  var T3TpsEngine: TpsEngineApi | undefined;
  var __T3_TPS__: GlobalT3TpsDebug | undefined;
}
