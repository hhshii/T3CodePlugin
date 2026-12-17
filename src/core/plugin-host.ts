/**
 * T3HUD — Core Plugin Host (TypeScript).
 *
 * Provides shared infrastructure for all T3 Code Custom Frontend plugins:
 * - Single transparent WebSocket RPC tap (outbound + inbound JSON frames)
 * - Active thread navigation tracking (SPA history + subscribeThread RPC)
 * - T3-synced i18n locale tracking (`<html lang>` MutationObserver + translator helper)
 * - Plugin registration, lifecycle (setup / dispose), and enable/disable persistence
 */

import type {
  HudMode,
  HudRegistrationDef,
  LocaleChangeListener,
  LocalePreference,
  MessageDictionary,
  PluginContext,
  PluginDefinition,
  PluginHost,
  PluginInfo,
  PluginRecord,
  RpcListener,
  RpcMessage,
  StorageLike,
  TranslatorFn,
} from "./types.ts";

const ENABLED_STORAGE_KEY = "t3code-plugin:enabled:v1";
const LOCALE_STORAGE_KEY = "t3code-plugin:locale:v1";
const HUD_MODE_STORAGE_KEY = "t3code-plugin:hud:mode:v1";
const VALID_HUD_MODES = new Set<string>(["model-inline", "thread-details"]);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type PlainObject = Record<string, unknown>;

interface MinimalWindow {
  location?: { protocol?: string; pathname?: string };
  navigator?: { language?: string };
  history?: {
    pushState?: (...args: unknown[]) => unknown;
    replaceState?: (...args: unknown[]) => unknown;
  };
  MutationObserver?: typeof MutationObserver;
  addEventListener?: (type: string, listener: () => void) => void;
  __t3CodePluginNavTapped?: boolean;
}

interface MinimalDocument {
  readyState?: string;
  documentElement?: {
    lang?: string;
    __t3CodePluginLangObserved?: boolean;
  };
  addEventListener?: (type: string, listener: () => void, options?: { once?: boolean }) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

export interface CreatePluginHostOptions {
  storage?: StorageLike | null;
  windowObj?: MinimalWindow | null;
  documentObj?: MinimalDocument | null;
}

function isPlainObject(value: unknown): value is PlainObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Decodes T3 Code's compact ID table (`ids` array) once per parsed frame so
 * multiple plugin consumers never re-walk or re-decode the same payload.
 */
export function decodeCompactIdsOnce<T>(frame: T): T {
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

export function parseJsonMessages(raw: string): RpcMessage[] {
  if (typeof raw !== "string") return [];
  if (raw.length < 2) return [];
  let first = raw.charCodeAt(0);
  if (first <= 32) {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    first = trimmed.charCodeAt(0);
    if (first !== 123 && first !== 91) return [];
    try {
      const parsed: unknown = JSON.parse(trimmed);
      return Array.isArray(parsed) ? (parsed as RpcMessage[]) : [parsed as RpcMessage];
    } catch {
      return [];
    }
  }
  if (first !== 123 && first !== 91) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as RpcMessage[]) : [parsed as RpcMessage];
  } catch {
    return [];
  }
}

/**
 * Fast O(n) substring pre-check before JSON.parse on inbound frames so
 * high-volume unrelated frames (terminal output, git diffs, pings) are skipped
 * in nanoseconds without allocating or parsing JSON.
 */
function isMonitorRelevantInbound(raw: string): boolean {
  if (typeof raw !== "string" || raw.length < 16) return false;
  return (
    raw.indexOf('"text-delta"') !== -1 ||
    raw.indexOf('"provider-turn.updated"') !== -1 ||
    raw.indexOf('"turn-item.updated"') !== -1 ||
    raw.indexOf('"snapshot"') !== -1 ||
    raw.indexOf('"providerTurns"') !== -1 ||
    raw.indexOf('"turnItems"') !== -1 ||
    raw.indexOf('"visibleTurnItems"') !== -1 ||
    raw.indexOf('"thread.updated"') !== -1
  );
}

function isMonitorRelevantOutbound(raw: string): boolean {
  if (typeof raw !== "string" || raw.length < 16) return false;
  return (
    raw.indexOf("subscribeThread") !== -1 ||
    raw.indexOf("getThreadProjection") !== -1 ||
    raw.indexOf('"Interrupt"') !== -1
  );
}

function hydrateInboundMessages(messages: RpcMessage[]): RpcMessage[] {
  for (let i = 0; i < messages.length; i++) {
    const msg = messages[i];
    if (!isPlainObject(msg)) continue;
    if (msg._tag === "Chunk" && Array.isArray(msg.values)) {
      const vals = msg.values;
      for (let j = 0; j < vals.length; j++) {
        if (isPlainObject(vals[j]) && Array.isArray(vals[j].ids)) {
          decodeCompactIdsOnce(vals[j]);
        }
      }
    } else if (msg._tag === "Exit" && isPlainObject(msg.exit) && msg.exit._tag === "Success") {
      const val = msg.exit.value;
      if (isPlainObject(val) && Array.isArray(val.ids)) {
        decodeCompactIdsOnce(val);
      }
    }
  }
  return messages;
}

export function normalizeLocaleTag(raw: unknown): string {
  if (typeof raw !== "string") return "en";
  const cleaned = raw.trim().replaceAll("_", "-");
  return cleaned || "en";
}

/**
 * Resolves a BCP-47 locale tag (e.g. "zh-Hans-CN", "zh-TW", "ja-JP", "en-US")
 * to the best matching key in `dictionaries`.
 */
export function resolveDictionaryLocale(
  rawLocale: string,
  dictionaries: Record<string, unknown>,
): string {
  if (!dictionaries || typeof dictionaries !== "object") return "en";
  const keys = Object.keys(dictionaries);
  if (keys.length === 0) return "en";

  const lowerMap = new Map<string, string>(keys.map((k) => [k.toLowerCase(), k]));
  const normalized = normalizeLocaleTag(rawLocale);
  const lower = normalized.toLowerCase();

  const exact = lowerMap.get(lower);
  if (exact) return exact;

  const parts = lower.split("-");
  const lang = parts[0];

  if (lang === "zh") {
    const isTraditional =
      parts.includes("hant") ||
      parts.includes("tw") ||
      parts.includes("hk") ||
      parts.includes("mo");
    if (isTraditional && lowerMap.has("zh-tw")) return lowerMap.get("zh-tw")!;
    if (lowerMap.has("zh-cn")) return lowerMap.get("zh-cn")!;
    if (lowerMap.has("zh")) return lowerMap.get("zh")!;
  }

  for (let len = parts.length - 1; len >= 1; len--) {
    const candidate = parts.slice(0, len).join("-");
    const matched = lowerMap.get(candidate);
    if (matched) return matched;
  }

  return lowerMap.get("en") ?? keys[0];
}

function interpolate(
  template: unknown,
  params?: Record<string, string | number | undefined>,
): string {
  if (typeof template !== "string") return String(template ?? "");
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_match, key: string) =>
    Object.prototype.hasOwnProperty.call(params, key) && params[key] !== undefined
      ? String(params[key])
      : `{${key}}`,
  );
}

export function createPluginHost(options: CreatePluginHostOptions = {}): PluginHost {
  const storage: StorageLike | null =
    options.storage !== undefined
      ? options.storage
      : typeof localStorage !== "undefined"
        ? localStorage
        : null;
  const win: MinimalWindow | null =
    options.windowObj !== undefined
      ? options.windowObj
      : typeof window !== "undefined"
        ? (window as unknown as MinimalWindow)
        : null;
  const doc: MinimalDocument | null =
    options.documentObj !== undefined
      ? options.documentObj
      : typeof document !== "undefined"
        ? (document as unknown as MinimalDocument)
        : null;

  const outboundListeners = new Set<RpcListener>();
  const inboundListeners = new Set<RpcListener>();
  const threadChangeListeners = new Set<(threadId: string) => void>();
  const localeChangeListeners = new Set<LocaleChangeListener>();
  const hudModeChangeListeners = new Set<(mode: HudMode) => void>();
  const registryListeners = new Set<() => void>();
  const hudListeners = new Set<(reason: string) => void>();
  const hudTabs = new Map<string, HudRegistrationDef>();
  const pillSegments = new Map<string, HudRegistrationDef>();
  const dockedWidgets = new Map<string, HudRegistrationDef>();
  const plugins = new Map<string, PluginRecord>();
  const knownThreads = new Set<string>();

  let activeThreadId: string | null = null;
  let enabledOverrides: Record<string, boolean> = {};
  let localePreference: LocalePreference = "auto";
  let detectedLocale = "en";
  let currentLocale = "en";
  let hudMode: HudMode = "thread-details";

  function loadPreferences(): void {
    if (!storage) return;
    try {
      const raw = storage.getItem(ENABLED_STORAGE_KEY);
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (isPlainObject(parsed)) {
          enabledOverrides = parsed as Record<string, boolean>;
        }
      }
    } catch {
      // Ignore corrupted storage
    }
    try {
      const savedLocale = storage.getItem(LOCALE_STORAGE_KEY);
      if (typeof savedLocale === "string" && savedLocale.trim()) {
        localePreference = savedLocale.trim();
      }
    } catch {
      // Ignore storage error
    }
    try {
      const savedMode = storage.getItem(HUD_MODE_STORAGE_KEY);
      if (typeof savedMode === "string") {
        const trimmed = savedMode.trim();
        if (VALID_HUD_MODES.has(trimmed)) {
          hudMode = trimmed as HudMode;
        } else if (trimmed === "floating" || trimmed === "sidebar") {
          hudMode = "thread-details";
        }
      }
    } catch {
      // Ignore storage error
    }
  }

  function saveHudMode(): void {
    if (!storage) return;
    try {
      storage.setItem(HUD_MODE_STORAGE_KEY, hudMode);
    } catch {
      // Ignore quota errors
    }
  }

  function setHudMode(nextMode: string): HudMode {
    const normalized = typeof nextMode === "string" ? nextMode.trim() : "";
    if (!VALID_HUD_MODES.has(normalized) || normalized === hudMode) return hudMode;
    hudMode = normalized as HudMode;
    saveHudMode();
    for (const listener of hudModeChangeListeners) {
      try {
        listener(hudMode);
      } catch {
        // Isolate listener errors
      }
    }
    notifyHud("mode");
    return hudMode;
  }

  function saveEnabledOverrides(): void {
    if (!storage) return;
    try {
      storage.setItem(ENABLED_STORAGE_KEY, JSON.stringify(enabledOverrides));
    } catch {
      // Ignore quota errors
    }
  }

  function saveLocalePreference(): void {
    if (!storage) return;
    try {
      storage.setItem(LOCALE_STORAGE_KEY, localePreference);
    } catch {
      // Ignore quota errors
    }
  }

  function readHostLocaleFromDom(): string {
    const htmlLang =
      doc?.documentElement && typeof doc.documentElement.lang === "string"
        ? doc.documentElement.lang.trim()
        : "";
    if (htmlLang) return normalizeLocaleTag(htmlLang);
    const navLang =
      win?.navigator && typeof win.navigator.language === "string"
        ? win.navigator.language.trim()
        : "";
    return navLang ? normalizeLocaleTag(navLang) : "en";
  }

  function computeEffectiveLocale(): string {
    return localePreference && localePreference !== "auto"
      ? normalizeLocaleTag(localePreference)
      : detectedLocale;
  }

  function notifyLocaleChange(): void {
    const next = computeEffectiveLocale();
    if (next === currentLocale) return;
    currentLocale = next;
    for (const listener of localeChangeListeners) {
      try {
        listener(currentLocale, {
          preference: localePreference,
          detected: detectedLocale,
        });
      } catch {
        // Isolate plugin listener errors
      }
    }
  }

  function syncLocaleFromHost(): void {
    const nextDetected = readHostLocaleFromDom();
    const changedDetected = nextDetected !== detectedLocale;
    detectedLocale = nextDetected;
    const prevEffective = currentLocale;
    notifyLocaleChange();
    if (changedDetected && prevEffective === currentLocale && localePreference === "auto") {
      for (const listener of localeChangeListeners) {
        try {
          listener(currentLocale, { preference: localePreference, detected: detectedLocale });
        } catch {
          // Isolate errors
        }
      }
    }
  }

  function setLocalePreference(pref: string): void {
    const next = typeof pref === "string" && pref.trim() ? pref.trim() : "auto";
    if (next === localePreference) return;
    localePreference = next;
    saveLocalePreference();
    const prev = currentLocale;
    notifyLocaleChange();
    if (prev === currentLocale) {
      for (const listener of localeChangeListeners) {
        try {
          listener(currentLocale, { preference: localePreference, detected: detectedLocale });
        } catch {
          // Isolate errors
        }
      }
    }
  }

  function installLocaleObserver(): MutationObserver | null {
    syncLocaleFromHost();
    if (!doc?.documentElement) return null;
    const Observer =
      win?.MutationObserver ?? (typeof MutationObserver !== "undefined" ? MutationObserver : null);
    if (typeof Observer !== "function") return null;
    if (doc.documentElement.__t3CodePluginLangObserved) return null;
    doc.documentElement.__t3CodePluginLangObserved = true;

    const observer = new Observer(() => {
      syncLocaleFromHost();
    });
    observer.observe(doc.documentElement as unknown as Node, {
      attributes: true,
      attributeFilter: ["lang", "dir"],
    });
    return observer;
  }

  function createTranslator<K extends string>(dictionaries: MessageDictionary<K>): TranslatorFn<K> {
    return function t(key, params) {
      const langKey = resolveDictionaryLocale(currentLocale, dictionaries);
      const dict = dictionaries[langKey] ?? dictionaries.en ?? {};
      const fallbackDict = dictionaries.en ?? {};
      const raw = Object.prototype.hasOwnProperty.call(dict, key)
        ? dict[key]
        : Object.prototype.hasOwnProperty.call(fallbackDict, key)
          ? fallbackDict[key]
          : key;
      return interpolate(raw, params);
    };
  }

  loadPreferences();
  detectedLocale = readHostLocaleFromDom();
  currentLocale = computeEffectiveLocale();

  function notifyRegistry(): void {
    for (const listener of registryListeners) {
      try {
        listener();
      } catch {
        // Isolate listener errors
      }
    }
  }

  function notifyHud(reason = "render"): void {
    for (const listener of hudListeners) {
      try {
        listener(reason);
      } catch {
        // Isolate HUD listener errors
      }
    }
  }

  function registerHudTab(def: HudRegistrationDef): () => void {
    if (!def || typeof def.id !== "string" || !def.id.trim()) {
      throw new Error("HUD tab definition must include a non-empty string `id`.");
    }
    const entry: HudRegistrationDef = {
      order: 100,
      ...def,
      id: def.id.trim(),
    };
    hudTabs.set(entry.id, entry);
    notifyHud("tabs");
    return () => {
      if (hudTabs.get(entry.id) === entry) {
        hudTabs.delete(entry.id);
        notifyHud("tabs");
      }
    };
  }

  function listHudTabs(): HudRegistrationDef[] {
    return [...hudTabs.values()].sort(
      (a, b) => (a.order ?? 100) - (b.order ?? 100) || a.id.localeCompare(b.id),
    );
  }

  function registerPillSegment(def: HudRegistrationDef): () => void {
    if (!def || typeof def.id !== "string" || !def.id.trim()) {
      throw new Error("Pill segment definition must include a non-empty string `id`.");
    }
    const entry: HudRegistrationDef = {
      order: 100,
      ...def,
      id: def.id.trim(),
    };
    pillSegments.set(entry.id, entry);
    notifyHud("segments");
    return () => {
      if (pillSegments.get(entry.id) === entry) {
        pillSegments.delete(entry.id);
        notifyHud("segments");
      }
    };
  }

  function listPillSegments(): HudRegistrationDef[] {
    return [...pillSegments.values()].sort(
      (a, b) => (a.order ?? 100) - (b.order ?? 100) || a.id.localeCompare(b.id),
    );
  }

  function registerDockedWidget(def: HudRegistrationDef): () => void {
    if (!def || typeof def.id !== "string" || !def.id.trim()) {
      throw new Error("Docked widget definition must include a non-empty string `id`.");
    }
    const entry: HudRegistrationDef = {
      order: 100,
      ...def,
      id: def.id.trim(),
    };
    dockedWidgets.set(entry.id, entry);
    notifyHud("docked");
    return () => {
      if (dockedWidgets.get(entry.id) === entry) {
        dockedWidgets.delete(entry.id);
        notifyHud("docked");
      }
    };
  }

  function listDockedWidgets(): HudRegistrationDef[] {
    return [...dockedWidgets.values()].sort(
      (a, b) => (a.order ?? 100) - (b.order ?? 100) || a.id.localeCompare(b.id),
    );
  }

  function requestHudRender(): void {
    notifyHud("render");
  }

  function subscribeHud(fn: (reason: string) => void): () => void {
    hudListeners.add(fn);
    return () => hudListeners.delete(fn);
  }

  function setActiveThreadId(threadId: string): void {
    if (!threadId || typeof threadId !== "string") return;
    knownThreads.add(threadId);
    if (threadId === activeThreadId) return;
    activeThreadId = threadId;
    for (const listener of threadChangeListeners) {
      try {
        listener(activeThreadId);
      } catch {
        // Isolate listener errors
      }
    }
  }

  function extractThreadIdFromLocation(): string | null {
    if (!win?.location) return null;
    if (win.location.protocol === "file:") return null;
    try {
      const segments = (win.location.pathname || "")
        .split("/")
        .map((s) => decodeURIComponent(s))
        .filter(Boolean);
      for (let i = segments.length - 1; i >= 0; i--) {
        const seg = segments[i];
        if (knownThreads.has(seg) || UUID_RE.test(seg)) {
          return seg;
        }
      }
    } catch {
      // Ignore URL decode errors
    }
    return null;
  }

  function syncActiveThreadFromLocation(): void {
    const threadId = extractThreadIdFromLocation();
    if (threadId) {
      setActiveThreadId(threadId);
    }
  }

  function emitOutbound(raw: string): void {
    let messages: RpcMessage[] | null = null;
    if (isMonitorRelevantOutbound(raw)) {
      messages = parseJsonMessages(raw);
      const urlThreadId = extractThreadIdFromLocation();
      for (let i = 0; i < messages.length; i++) {
        const msg = messages[i];
        if (
          isPlainObject(msg) &&
          msg._tag === "Request" &&
          isPlainObject(msg.payload) &&
          typeof msg.payload.threadId === "string" &&
          (msg.tag === "orchestration.subscribeThread" || msg.tag === "peerLinks.subscribeThread")
        ) {
          const subThreadId = msg.payload.threadId;
          knownThreads.add(subThreadId);
          if (urlThreadId) {
            setActiveThreadId(urlThreadId);
          } else {
            setActiveThreadId(subThreadId);
          }
        }
      }
    }
    if (outboundListeners.size === 0) return;
    for (const listener of outboundListeners) {
      try {
        listener(raw, messages);
      } catch {
        // Isolate plugin errors
      }
    }
  }

  function emitInbound(raw: string): void {
    if (inboundListeners.size === 0) return;
    let messages: RpcMessage[] | null = null;
    if (isMonitorRelevantInbound(raw)) {
      messages = hydrateInboundMessages(parseJsonMessages(raw));
    }
    for (const listener of inboundListeners) {
      try {
        listener(raw, messages);
      } catch {
        // Isolate plugin errors
      }
    }
  }

  function installWebSocketTap(targetGlobal: typeof globalThis = globalThis): boolean {
    const NativeWebSocket = targetGlobal.WebSocket as
      | (typeof WebSocket & { __t3CodePluginTapped?: boolean })
      | undefined;
    if (typeof NativeWebSocket !== "function" || NativeWebSocket.__t3CodePluginTapped) {
      return false;
    }

    class PluginHostWebSocket extends NativeWebSocket {
      static __t3CodePluginTapped = true;

      constructor(url: string | URL, protocols?: string | string[]) {
        if (protocols !== undefined) {
          super(url, protocols);
        } else {
          super(url);
        }

        try {
          super.addEventListener("message", (event: MessageEvent) => {
            if (typeof event.data === "string") {
              emitInbound(event.data);
            }
          });
        } catch {
          // Never interfere with host WebSocket flow
        }
      }

      override send(data: Parameters<WebSocket["send"]>[0]): void {
        if (typeof data === "string") {
          emitOutbound(data);
        }
        super.send(data);
      }
    }

    targetGlobal.WebSocket = PluginHostWebSocket as unknown as typeof WebSocket;
    return true;
  }

  function installNavigationTap(): void {
    if (!win?.history) return;
    if (win.__t3CodePluginNavTapped) return;
    win.__t3CodePluginNavTapped = true;

    const wrap = (method: "pushState" | "replaceState"): void => {
      const original = win.history?.[method];
      if (typeof original !== "function" || !win.history) return;
      win.history[method] = function wrappedHistory(this: unknown, ...args: unknown[]) {
        const result = original.apply(this, args);
        queueMicrotask(syncActiveThreadFromLocation);
        return result;
      };
    };
    wrap("pushState");
    wrap("replaceState");
    win.addEventListener?.("popstate", syncActiveThreadFromLocation);
  }

  function onDomReady(callback: () => void): () => void {
    if (!doc || doc.readyState !== "loading") {
      callback();
      return () => {};
    }
    let cancelled = false;
    const handler = () => {
      if (!cancelled) callback();
    };
    doc.addEventListener?.("DOMContentLoaded", handler, { once: true });
    return () => {
      cancelled = true;
      doc.removeEventListener?.("DOMContentLoaded", handler);
    };
  }

  function mountPlugin(record: PluginRecord): void {
    if (record.active || typeof record.def.setup !== "function") return;
    const disposers: Array<() => void> = [];
    let disposed = false;

    const ctx: PluginContext = {
      host,
      storage,
      onRpcOutbound(fn) {
        outboundListeners.add(fn);
        const unsub = () => outboundListeners.delete(fn);
        disposers.push(unsub);
        return unsub;
      },
      onRpcInbound(fn) {
        inboundListeners.add(fn);
        const unsub = () => inboundListeners.delete(fn);
        disposers.push(unsub);
        return unsub;
      },
      onThreadChange(fn) {
        threadChangeListeners.add(fn);
        const unsub = () => threadChangeListeners.delete(fn);
        disposers.push(unsub);
        return unsub;
      },
      onLocaleChange(fn) {
        localeChangeListeners.add(fn);
        const unsub = () => localeChangeListeners.delete(fn);
        disposers.push(unsub);
        return unsub;
      },
      onHudModeChange(fn) {
        hudModeChangeListeners.add(fn);
        const unsub = () => hudModeChangeListeners.delete(fn);
        disposers.push(unsub);
        return unsub;
      },
      getHudMode: () => hudMode,
      setHudMode,
      getLocale: () => currentLocale,
      getLocalePreference: () => localePreference,
      getDetectedLocale: () => detectedLocale,
      setLocalePreference,
      createTranslator,
      getActiveThreadId: () => activeThreadId,
      onDomReady(fn) {
        const cancel = onDomReady(() => {
          if (!disposed) fn();
        });
        disposers.push(cancel);
        return cancel;
      },
      registerHudTab(def) {
        const unsub = registerHudTab({ pluginId: record.def.id, ...def });
        disposers.push(unsub);
        return unsub;
      },
      registerPillSegment(def) {
        const unsub = registerPillSegment({ pluginId: record.def.id, ...def });
        disposers.push(unsub);
        return unsub;
      },
      registerDockedWidget(def) {
        const unsub = registerDockedWidget({ pluginId: record.def.id, ...def });
        disposers.push(unsub);
        return unsub;
      },
      requestHudRender,
    };

    try {
      const handle = record.def.setup(ctx);
      record.active = true;
      record.dispose = () => {
        if (disposed) return;
        disposed = true;
        try {
          if (handle && typeof handle === "object" && typeof handle.dispose === "function") {
            handle.dispose();
          } else if (typeof handle === "function") {
            handle();
          }
        } finally {
          while (disposers.length > 0) {
            const fn = disposers.pop();
            try {
              fn?.();
            } catch {
              // Ignore disposer error
            }
          }
          record.active = false;
          record.dispose = null;
        }
      };
    } catch (err) {
      console.error(`[T3HUD] Failed to mount plugin "${record.def.id}":`, err);
      while (disposers.length > 0) {
        try {
          disposers.pop()?.();
        } catch {
          // Ignore
        }
      }
    }
  }

  function unmountPlugin(record: PluginRecord): void {
    if (!record.active || !record.dispose) return;
    try {
      record.dispose();
    } catch (err) {
      console.error(`[T3HUD] Failed to dispose plugin "${record.def.id}":`, err);
    }
  }

  function isEnabled(pluginId: string): boolean {
    const record = plugins.get(pluginId);
    if (!record) return false;
    if (Object.prototype.hasOwnProperty.call(enabledOverrides, pluginId)) {
      return Boolean(enabledOverrides[pluginId]);
    }
    return record.def.defaultEnabled !== false;
  }

  function setEnabled(pluginId: string, enabled: boolean): boolean {
    const record = plugins.get(pluginId);
    if (!record) return false;
    const next = Boolean(enabled);
    enabledOverrides[pluginId] = next;
    saveEnabledOverrides();
    if (next) mountPlugin(record);
    else unmountPlugin(record);
    notifyRegistry();
    return true;
  }

  function registerPlugin(def: PluginDefinition): PluginRecord {
    if (!def || typeof def.id !== "string" || !def.id.trim()) {
      throw new Error("Plugin definition must include a non-empty string `id`.");
    }
    const existing = plugins.get(def.id);
    if (existing) {
      unmountPlugin(existing);
    }
    const record: PluginRecord = {
      def: {
        defaultEnabled: true,
        ...def,
      },
      active: false,
      dispose: null,
    };
    plugins.set(def.id, record);
    if (isEnabled(def.id)) {
      mountPlugin(record);
    }
    notifyRegistry();
    return record;
  }

  function listPlugins(): PluginInfo[] {
    return [...plugins.values()].map((record) => ({
      id: record.def.id,
      name: record.def.name || record.def.id,
      description: record.def.description || "",
      version: record.def.version || "0.0.1",
      enabled: isEnabled(record.def.id),
      active: record.active,
    }));
  }

  const host: PluginHost = {
    version: "0.0.1",
    storage,
    registerPlugin,
    isEnabled,
    setEnabled,
    listPlugins,
    getActiveThreadId: () => activeThreadId,
    setActiveThreadId,
    onThreadChange(fn) {
      threadChangeListeners.add(fn);
      return () => threadChangeListeners.delete(fn);
    },
    getHudMode: () => hudMode,
    setHudMode,
    onHudModeChange(fn) {
      hudModeChangeListeners.add(fn);
      return () => hudModeChangeListeners.delete(fn);
    },
    getLocale: () => currentLocale,
    getDetectedLocale: () => detectedLocale,
    getLocalePreference: () => localePreference,
    setLocalePreference,
    syncLocaleFromHost,
    createTranslator,
    onDomReady,
    onLocaleChange(fn) {
      localeChangeListeners.add(fn);
      return () => localeChangeListeners.delete(fn);
    },
    subscribeRegistry(fn) {
      registryListeners.add(fn);
      return () => registryListeners.delete(fn);
    },
    registerHudTab,
    listHudTabs,
    registerPillSegment,
    listPillSegments,
    registerDockedWidget,
    listDockedWidgets,
    requestHudRender,
    subscribeHud,
    installWebSocketTap,
    installNavigationTap,
    installLocaleObserver,
    emitOutbound,
    emitInbound,
    syncActiveThreadFromLocation,
  };

  return host;
}

// Auto-install on globalThis in browser / script contexts
if (typeof globalThis !== "undefined") {
  globalThis.T3CodePluginHostFactory = {
    createPluginHost,
    resolveDictionaryLocale,
  };
  if (typeof window !== "undefined" && !globalThis.T3HUD && !globalThis.T3CodePlugin) {
    const globalHost = createPluginHost();
    globalHost.installWebSocketTap(globalThis);
    globalHost.installNavigationTap();
    globalHost.installLocaleObserver();
    globalHost.syncActiveThreadFromLocation();
    globalThis.T3HUD = globalHost;
    globalThis.T3CodePlugin = globalHost;
  }
}
