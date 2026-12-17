/**
 * T3CodePlugin — Core Plugin Host.
 *
 * Provides shared infrastructure for all T3 Code Custom Frontend plugins:
 * - Single transparent WebSocket RPC tap (outbound + inbound JSON frames)
 * - Active thread navigation tracking (SPA history + subscribeThread RPC)
 * - T3-synced i18n locale tracking (`<html lang>` MutationObserver + translator helper)
 * - Plugin registration, lifecycle (setup / dispose), and enable/disable persistence
 */
(function initT3CodePluginHost(root) {
  "use strict";

  const ENABLED_STORAGE_KEY = "t3code-plugin:enabled:v1";
  const LOCALE_STORAGE_KEY = "t3code-plugin:locale:v1";
  const HUD_MODE_STORAGE_KEY = "t3code-plugin:hud:mode:v1";
  const VALID_HUD_MODES = new Set(["model-inline", "thread-details"]);
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  function isPlainObject(value) {
    return typeof value === "object" && value !== null && !Array.isArray(value);
  }

  /**
   * Decodes T3 Code's compact ID table (`ids` array) once per parsed frame so
   * multiple plugin consumers never re-walk or re-decode the same payload.
   */
  function decodeCompactIdsOnce(frame) {
    if (!isPlainObject(frame) || frame.__t3IdsDecoded || !Array.isArray(frame.ids)) return frame;
    const table = frame.ids;
    const tableLen = table.length;
    const hydrateObject = (obj) => {
      if (!isPlainObject(obj)) return;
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
        } else if (key === "item" && isPlainObject(val)) {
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
    frame.__t3IdsDecoded = true;
    return frame;
  }

  function parseJsonMessages(raw) {
    if (typeof raw !== "string") return [];
    const len = raw.length;
    if (len < 2) return [];
    let first = raw.charCodeAt(0);
    if (first <= 32) {
      const trimmed = raw.trim();
      if (!trimmed) return [];
      first = trimmed.charCodeAt(0);
      if (first !== 123 && first !== 91) return [];
      try {
        const parsed = JSON.parse(trimmed);
        return Array.isArray(parsed) ? parsed : [parsed];
      } catch {
        return [];
      }
    }
    if (first !== 123 && first !== 91) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [parsed];
    } catch {
      return [];
    }
  }

  /**
   * Fast O(n) C++ substring pre-check before JSON.parse on inbound frames so
   * high-volume unrelated frames (terminal output, git diffs, pings) are skipped
   * in nanoseconds without allocating or parsing JSON.
   */
  function isMonitorRelevantInbound(raw) {
    if (typeof raw !== "string" || raw.length < 16) return false;
    // Most frames are Chunk/Exit; fast-reject anything without relevant markers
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

  function isMonitorRelevantOutbound(raw) {
    if (typeof raw !== "string" || raw.length < 16) return false;
    return (
      raw.indexOf("subscribeThread") !== -1 ||
      raw.indexOf("getThreadProjection") !== -1 ||
      raw.indexOf('"Interrupt"') !== -1
    );
  }

  function hydrateInboundMessages(messages) {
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
      } else if (msg._tag === "Exit" && msg.exit && msg.exit._tag === "Success") {
        const val = msg.exit.value;
        if (isPlainObject(val) && Array.isArray(val.ids)) {
          decodeCompactIdsOnce(val);
        }
      }
    }
    return messages;
  }

  function normalizeLocaleTag(raw) {
    if (typeof raw !== "string") return "en";
    const cleaned = raw.trim().replaceAll("_", "-");
    if (!cleaned) return "en";
    return cleaned;
  }

  /**
   * Resolves a BCP-47 locale tag (e.g. "zh-Hans-CN", "zh-TW", "ja-JP", "en-US")
   * to the best matching key in `dictionaries`.
   */
  function resolveDictionaryLocale(rawLocale, dictionaries) {
    if (!dictionaries || typeof dictionaries !== "object") return "en";
    const keys = Object.keys(dictionaries);
    if (keys.length === 0) return "en";

    const lowerMap = new Map(keys.map((k) => [k.toLowerCase(), k]));
    const normalized = normalizeLocaleTag(rawLocale);
    const lower = normalized.toLowerCase();

    if (lowerMap.has(lower)) return lowerMap.get(lower);

    const parts = lower.split("-");
    const lang = parts[0];

    // Special-case Traditional vs Simplified Chinese
    if (lang === "zh") {
      const isTraditional =
        parts.includes("hant") ||
        parts.includes("tw") ||
        parts.includes("hk") ||
        parts.includes("mo");
      if (isTraditional && lowerMap.has("zh-tw")) return lowerMap.get("zh-tw");
      if (lowerMap.has("zh-cn")) return lowerMap.get("zh-cn");
      if (lowerMap.has("zh")) return lowerMap.get("zh");
    }

    // Try progressive subtag stripping (e.g. pt-br-x -> pt-br -> pt)
    for (let len = parts.length - 1; len >= 1; len--) {
      const candidate = parts.slice(0, len).join("-");
      if (lowerMap.has(candidate)) return lowerMap.get(candidate);
    }

    if (lowerMap.has("en")) return lowerMap.get("en");
    return keys[0];
  }

  function interpolate(template, params) {
    if (typeof template !== "string") return String(template ?? "");
    if (!params) return template;
    return template.replace(/\{(\w+)\}/g, (_match, key) =>
      Object.prototype.hasOwnProperty.call(params, key) && params[key] !== undefined
        ? String(params[key])
        : `{${key}}`
    );
  }

  function createPluginHost(options = {}) {
    const storage =
      options.storage !== undefined
        ? options.storage
        : typeof localStorage !== "undefined"
          ? localStorage
          : null;
    const win = options.windowObj !== undefined ? options.windowObj : typeof window !== "undefined" ? window : null;
    const doc = options.documentObj !== undefined ? options.documentObj : typeof document !== "undefined" ? document : null;

    const outboundListeners = new Set();
    const inboundListeners = new Set();
    const threadChangeListeners = new Set();
    const localeChangeListeners = new Set();
    const hudModeChangeListeners = new Set();
    const registryListeners = new Set();
    const hudListeners = new Set();
    const hudTabs = new Map();
    const pillSegments = new Map();
    const dockedWidgets = new Map();
    const plugins = new Map();
    const knownThreads = new Set();

    let activeThreadId = null;
    let enabledOverrides = {};
    let localePreference = "auto";
    let detectedLocale = "en";
    let currentLocale = "en";
    let hudMode = "thread-details";

    function loadPreferences() {
      if (!storage) return;
      try {
        const raw = storage.getItem(ENABLED_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
            enabledOverrides = parsed;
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
            hudMode = trimmed;
          } else if (trimmed === "floating" || trimmed === "sidebar") {
            hudMode = "thread-details";
          }
        }
      } catch {
        // Ignore storage error
      }
    }

    function saveHudMode() {
      if (!storage) return;
      try {
        storage.setItem(HUD_MODE_STORAGE_KEY, hudMode);
      } catch {
        // Ignore quota errors
      }
    }

    function setHudMode(nextMode) {
      const normalized = typeof nextMode === "string" ? nextMode.trim() : "";
      if (!VALID_HUD_MODES.has(normalized) || normalized === hudMode) return hudMode;
      hudMode = normalized;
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

    function saveEnabledOverrides() {
      if (!storage) return;
      try {
        storage.setItem(ENABLED_STORAGE_KEY, JSON.stringify(enabledOverrides));
      } catch {
        // Ignore quota errors
      }
    }

    function saveLocalePreference() {
      if (!storage) return;
      try {
        storage.setItem(LOCALE_STORAGE_KEY, localePreference);
      } catch {
        // Ignore quota errors
      }
    }

    function readHostLocaleFromDom() {
      const htmlLang = doc && doc.documentElement && typeof doc.documentElement.lang === "string"
        ? doc.documentElement.lang.trim()
        : "";
      if (htmlLang) return normalizeLocaleTag(htmlLang);
      const navLang = win && win.navigator && typeof win.navigator.language === "string"
        ? win.navigator.language.trim()
        : "";
      return navLang ? normalizeLocaleTag(navLang) : "en";
    }

    function computeEffectiveLocale() {
      return localePreference && localePreference !== "auto"
        ? normalizeLocaleTag(localePreference)
        : detectedLocale;
    }

    function notifyLocaleChange() {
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

    function syncLocaleFromHost() {
      const nextDetected = readHostLocaleFromDom();
      const changedDetected = nextDetected !== detectedLocale;
      detectedLocale = nextDetected;
      const prevEffective = currentLocale;
      notifyLocaleChange();
      if (changedDetected && prevEffective === currentLocale && localePreference === "auto") {
        // Keep listeners updated if detected changed
        for (const listener of localeChangeListeners) {
          try {
            listener(currentLocale, { preference: localePreference, detected: detectedLocale });
          } catch {
            // Isolate errors
          }
        }
      }
    }

    function setLocalePreference(pref) {
      const next = typeof pref === "string" && pref.trim() ? pref.trim() : "auto";
      if (next === localePreference) return;
      localePreference = next;
      saveLocalePreference();
      const prev = currentLocale;
      notifyLocaleChange();
      // Even if effective locale stayed the same (e.g. auto=zh -> explicit zh), notify UI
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

    function installLocaleObserver() {
      syncLocaleFromHost();
      if (!doc || !doc.documentElement) return null;
      const Observer = (win && win.MutationObserver) || (typeof MutationObserver !== "undefined" ? MutationObserver : null);
      if (typeof Observer !== "function") return null;
      if (doc.documentElement.__t3CodePluginLangObserved) return null;
      doc.documentElement.__t3CodePluginLangObserved = true;

      const observer = new Observer(() => {
        syncLocaleFromHost();
      });
      observer.observe(doc.documentElement, {
        attributes: true,
        attributeFilter: ["lang", "dir"],
      });
      return observer;
    }

    function createTranslator(dictionaries) {
      return function t(key, params) {
        const langKey = resolveDictionaryLocale(currentLocale, dictionaries);
        const dict = dictionaries[langKey] || dictionaries.en || {};
        const fallbackDict = dictionaries.en || {};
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

    function notifyRegistry() {
      for (const listener of registryListeners) {
        try {
          listener();
        } catch {
          // Isolate listener errors
        }
      }
    }

    function notifyHud(reason = "render") {
      for (const listener of hudListeners) {
        try {
          listener(reason);
        } catch {
          // Isolate HUD listener errors
        }
      }
    }

    function registerHudTab(def) {
      if (!def || typeof def.id !== "string" || !def.id.trim()) {
        throw new Error("HUD tab definition must include a non-empty string `id`.");
      }
      const entry = {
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

    function listHudTabs() {
      return [...hudTabs.values()].sort(
        (a, b) => (a.order ?? 100) - (b.order ?? 100) || a.id.localeCompare(b.id)
      );
    }

    function registerPillSegment(def) {
      if (!def || typeof def.id !== "string" || !def.id.trim()) {
        throw new Error("Pill segment definition must include a non-empty string `id`.");
      }
      const entry = {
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

    function listPillSegments() {
      return [...pillSegments.values()].sort(
        (a, b) => (a.order ?? 100) - (b.order ?? 100) || a.id.localeCompare(b.id)
      );
    }

    function registerDockedWidget(def) {
      if (!def || typeof def.id !== "string" || !def.id.trim()) {
        throw new Error("Docked widget definition must include a non-empty string `id`.");
      }
      const entry = {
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

    function listDockedWidgets() {
      return [...dockedWidgets.values()].sort(
        (a, b) => (a.order ?? 100) - (b.order ?? 100) || a.id.localeCompare(b.id)
      );
    }

    function requestHudRender() {
      notifyHud("render");
    }

    function subscribeHud(fn) {
      hudListeners.add(fn);
      return () => hudListeners.delete(fn);
    }

    function setActiveThreadId(threadId) {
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

    function emitOutbound(raw) {
      let messages = null;
      if (isMonitorRelevantOutbound(raw)) {
        messages = parseJsonMessages(raw);
        const urlThreadId = extractThreadIdFromLocation();
        for (let i = 0; i < messages.length; i++) {
          const msg = messages[i];
          if (
            msg &&
            msg._tag === "Request" &&
            msg.payload &&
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

    function emitInbound(raw) {
      if (inboundListeners.size === 0) return;
      let messages = null;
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

    function extractThreadIdFromLocation() {
      if (!win || !win.location) return null;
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

    function syncActiveThreadFromLocation() {
      const threadId = extractThreadIdFromLocation();
      if (threadId) {
        setActiveThreadId(threadId);
      }
    }

    function installWebSocketTap(targetGlobal = root) {
      const NativeWebSocket = targetGlobal.WebSocket;
      if (typeof NativeWebSocket !== "function" || NativeWebSocket.__t3CodePluginTapped) {
        return false;
      }

      class PluginHostWebSocket extends NativeWebSocket {
        constructor(url, protocols) {
          if (protocols !== undefined) {
            super(url, protocols);
          } else {
            super(url);
          }

          try {
            super.addEventListener("message", (event) => {
              if (typeof event.data === "string") {
                emitInbound(event.data);
              }
            });
          } catch {
            // Never interfere with host WebSocket flow
          }
        }

        send(data) {
          if (typeof data === "string") {
            emitOutbound(data);
          }
          return super.send(data);
        }
      }

      PluginHostWebSocket.__t3CodePluginTapped = true;
      targetGlobal.WebSocket = PluginHostWebSocket;
      return true;
    }

    function installNavigationTap() {
      if (!win || !win.history) return;
      if (win.__t3CodePluginNavTapped) return;
      win.__t3CodePluginNavTapped = true;

      const wrap = (method) => {
        const original = win.history[method];
        if (typeof original !== "function") return;
        win.history[method] = function wrappedHistory(...args) {
          const result = original.apply(this, args);
          queueMicrotask(syncActiveThreadFromLocation);
          return result;
        };
      };
      wrap("pushState");
      wrap("replaceState");
      win.addEventListener("popstate", syncActiveThreadFromLocation);
    }

    function onDomReady(callback) {
      if (!doc) {
        callback();
        return () => {};
      }
      if (doc.readyState !== "loading") {
        callback();
        return () => {};
      }
      let cancelled = false;
      const handler = () => {
        if (!cancelled) callback();
      };
      doc.addEventListener("DOMContentLoaded", handler, { once: true });
      return () => {
        cancelled = true;
        doc.removeEventListener("DOMContentLoaded", handler);
      };
    }

    function mountPlugin(record) {
      if (record.active || typeof record.def.setup !== "function") return;
      const disposers = [];
      let disposed = false;

      const ctx = {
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
        getActiveThreadId() {
          return activeThreadId;
        },
        onDomReady(fn) {
          const cancel = onDomReady(() => {
            if (!disposed) fn();
          });
          disposers.push(cancel);
          return cancel;
        },
        registerHudTab(def) {
          const unsub = registerHudTab({
            pluginId: record.def.id,
            ...def,
          });
          disposers.push(unsub);
          return unsub;
        },
        registerPillSegment(def) {
          const unsub = registerPillSegment({
            pluginId: record.def.id,
            ...def,
          });
          disposers.push(unsub);
          return unsub;
        },
        registerDockedWidget(def) {
          const unsub = registerDockedWidget({
            pluginId: record.def.id,
            ...def,
          });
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
            if (handle && typeof handle.dispose === "function") {
              handle.dispose();
            } else if (typeof handle === "function") {
              handle();
            }
          } finally {
            while (disposers.length > 0) {
              const fn = disposers.pop();
              try {
                fn();
              } catch {
                // Ignore disposer error
              }
            }
            record.active = false;
            record.dispose = null;
          }
        };
      } catch (err) {
        console.error(`[T3CodePlugin] Failed to mount plugin "${record.def.id}":`, err);
        while (disposers.length > 0) {
          try {
            disposers.pop()();
          } catch {
            // Ignore
          }
        }
      }
    }

    function unmountPlugin(record) {
      if (!record.active || !record.dispose) return;
      try {
        record.dispose();
      } catch (err) {
        console.error(`[T3CodePlugin] Failed to dispose plugin "${record.def.id}":`, err);
      }
    }

    function isEnabled(pluginId) {
      const record = plugins.get(pluginId);
      if (!record) return false;
      if (Object.prototype.hasOwnProperty.call(enabledOverrides, pluginId)) {
        return Boolean(enabledOverrides[pluginId]);
      }
      return record.def.defaultEnabled !== false;
    }

    function setEnabled(pluginId, enabled) {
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

    function registerPlugin(def) {
      if (!def || typeof def.id !== "string" || !def.id.trim()) {
        throw new Error("Plugin definition must include a non-empty string `id`.");
      }
      const existing = plugins.get(def.id);
      if (existing) {
        unmountPlugin(existing);
      }
      const record = {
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

    function listPlugins() {
      return [...plugins.values()].map((record) => ({
        id: record.def.id,
        name: record.def.name || record.def.id,
        description: record.def.description || "",
        version: record.def.version || "0.1.0",
        enabled: isEnabled(record.def.id),
        active: record.active,
      }));
    }

    const host = {
      version: "0.4.0",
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

  const globalHost = createPluginHost();
  if (typeof window !== "undefined") {
    globalHost.installWebSocketTap(root);
    globalHost.installNavigationTap();
    globalHost.installLocaleObserver();
    globalHost.syncActiveThreadFromLocation();
  }

  root.T3CodePlugin = globalHost;
  root.T3CodePluginHostFactory = {
    createPluginHost,
    resolveDictionaryLocale,
    interpolate,
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
