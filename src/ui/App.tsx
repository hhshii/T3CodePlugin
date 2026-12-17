import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type {
  HudMode,
  LocalePreference,
  PluginHost,
  TpsEngineApi,
  TpsStoreLike,
} from "../core/types.ts";
import { MESSAGES } from "./i18n.ts";
import { ModelInlineBadge } from "./ModelInlineBadge.tsx";
import { SettingsPopover } from "./SettingsPopover.tsx";
import { ThreadDetailsCard } from "./ThreadDetailsCard.tsx";

const TAIL_UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface DetailsMountEntry {
  key: string;
  hostEl: HTMLDivElement;
  cardEl: Element;
  containerEl: Element;
  explicitThreadId: string | null;
}

interface InlineMountEntry {
  key: string;
  hostEl: HTMLSpanElement;
  pickerEl: Element;
  explicitThreadId: string | null;
}

export interface AppProps {
  host: PluginHost;
  engine: TpsEngineApi;
  store: TpsStoreLike;
}

function isElementVisible(el: Element | null): el is Element {
  if (!el || !el.isConnected) return false;
  if (el.getAttribute("aria-hidden") === "true" || el.hasAttribute("hidden")) return false;
  const style = window.getComputedStyle(el);
  if (style.display === "none" || style.visibility === "hidden") {
    return false;
  }
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function extractDetailsThreadId(card: Element): string | null {
  const focusHost = card.closest("[data-workspace-focus-key]");
  if (focusHost) {
    const key = focusHost.getAttribute("data-workspace-focus-key") || "";
    if (key.startsWith("details:")) {
      const rest = key.slice("details:".length);
      const uuidMatch = rest.match(TAIL_UUID_RE);
      if (uuidMatch) return uuidMatch[0];
      const lastColon = rest.lastIndexOf(":");
      if (lastColon !== -1 && lastColon < rest.length - 1) {
        return rest.slice(lastColon + 1);
      }
      if (rest) return rest;
    }
  }
  const sidePane = card.closest("[data-side-chat-pane]");
  if (sidePane) {
    const sideId = (sidePane.getAttribute("data-side-chat-pane") || "").trim();
    if (sideId) return sideId;
  }
  return null;
}

function extractModelPickerThreadId(picker: Element): string | null {
  const sidePane = picker.closest("[data-side-chat-pane]");
  if (sidePane) {
    const sideId = (sidePane.getAttribute("data-side-chat-pane") || "").trim();
    if (sideId) return sideId;
  }
  const mainDetails = document.querySelector(
    '[data-thread-details-panel="inline"][data-workspace-focus-key^="details:"]',
  );
  if (mainDetails) {
    const extracted = extractDetailsThreadId(mainDetails);
    if (extracted) return extracted;
  }
  return null;
}

function resolveDetailsContainer(card: Element): Element {
  const viewport =
    card.querySelector('[data-slot="scroll-area-viewport"]') ||
    card.querySelector("[data-base-ui-scroll-area-viewport]") ||
    card.querySelector("[data-scroll-area-viewport]");

  let container: Element =
    viewport && viewport.firstElementChild ? viewport.firstElementChild : card;

  if (
    viewport &&
    container instanceof HTMLElement &&
    (container.style.minWidth === "0px" ||
      container.getAttribute("data-slot") === "scroll-area-content")
  ) {
    const nonPluginChildren = Array.from(container.children).filter(
      (child): child is HTMLElement =>
        child instanceof HTMLElement && !child.hasAttribute("data-t3p-mount"),
    );
    if (nonPluginChildren.length === 1 && nonPluginChildren[0].tagName === "DIV") {
      container = nonPluginChildren[0];
    }
  }
  return container;
}

function collectVisibleModelPickers(): Element[] {
  const primary = Array.from(document.querySelectorAll("[data-chat-provider-model-picker]")).filter(
    isElementVisible,
  );
  const unavailable = Array.from(
    document.querySelectorAll('[data-chat-provider-unavailable="true"]'),
  ).filter(isElementVisible);

  const usedParents = new Set<Element>(
    primary.map((el) => el.parentElement).filter((p): p is HTMLElement => p !== null),
  );
  const combined: Element[] = [...primary];
  for (const el of unavailable) {
    if (el.parentElement && !usedParents.has(el.parentElement)) {
      combined.push(el);
      usedParents.add(el.parentElement);
    }
  }
  return combined;
}

export function App({ host, engine, store }: AppProps) {
  const [, setTick] = useState(0);
  const [hudMode, setHudMode] = useState<HudMode>(() => host.getHudMode());
  const [locale, setLocale] = useState<string>(() => host.getLocale());
  const [localePref, setLocalePref] = useState<LocalePreference>(() => host.getLocalePreference());
  const [detectedLocale, setDetectedLocale] = useState<string>(() => host.getDetectedLocale());
  const [mainThreadId, setMainThreadId] = useState<string | null>(() => host.getActiveThreadId());
  const [openSettingsKey, setOpenSettingsKey] = useState<string | null>(null);

  const [detailsMounts, setDetailsMounts] = useState<DetailsMountEntry[]>([]);
  const [inlineMounts, setInlineMounts] = useState<InlineMountEntry[]>([]);

  const detailsMapRef = useRef<Map<Element, DetailsMountEntry>>(new Map());
  const inlineMapRef = useRef<Map<Element, InlineMountEntry>>(new Map());
  const mountSeqRef = useRef(0);

  const t = useMemo(() => host.createTranslator(MESSAGES), [host, locale]);

  useEffect(() => {
    const bump = () => setTick((v) => v + 1);
    const unsubStore = store.subscribe(bump);
    const unsubMode = host.onHudModeChange((nextMode) => {
      setHudMode(nextMode);
      setOpenSettingsKey(null);
    });
    const unsubLocale = host.onLocaleChange((nextLocale, meta) => {
      setLocale(nextLocale);
      if (meta) {
        setLocalePref(meta.preference);
        setDetectedLocale(meta.detected);
      } else {
        setLocalePref(host.getLocalePreference());
        setDetectedLocale(host.getDetectedLocale());
      }
    });
    const unsubThread =
      typeof host.onThreadChange === "function"
        ? host.onThreadChange((nextThreadId) => setMainThreadId(nextThreadId))
        : () => {};

    return () => {
      unsubStore();
      unsubMode();
      unsubLocale();
      unsubThread();
    };
  }, [host, store]);

  useEffect(() => {
    let rafId: number | null = null;
    let cardResizeObserver: ResizeObserver | null = null;
    const observedCards = new Set<Element>();

    const scheduleSync = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        syncMounts();
      });
    };

    const syncObservedCards = (cards: Element[]) => {
      if (typeof ResizeObserver !== "function") return;
      if (!cardResizeObserver) {
        cardResizeObserver = new ResizeObserver(scheduleSync);
      }
      const nextSet = new Set(cards);
      for (const el of observedCards) {
        if (!nextSet.has(el)) {
          cardResizeObserver.unobserve(el);
          observedCards.delete(el);
        }
      }
      for (const el of nextSet) {
        if (!observedCards.has(el)) {
          cardResizeObserver.observe(el);
          observedCards.add(el);
        }
      }
    };

    const cleanupAllDetails = () => {
      if (cardResizeObserver) {
        cardResizeObserver.disconnect();
        cardResizeObserver = null;
      }
      observedCards.clear();
      if (detailsMapRef.current.size > 0) {
        for (const entry of detailsMapRef.current.values()) {
          entry.hostEl.remove();
        }
        detailsMapRef.current.clear();
        setDetailsMounts([]);
      }
    };

    const cleanupAllInline = () => {
      if (inlineMapRef.current.size > 0) {
        for (const entry of inlineMapRef.current.values()) {
          entry.hostEl.remove();
        }
        inlineMapRef.current.clear();
        setInlineMounts([]);
      }
    };

    const syncMounts = () => {
      if (hudMode === "thread-details") {
        cleanupAllInline();
        const allCards = Array.from(document.querySelectorAll("[data-thread-details-card]")).filter(
          (el) => el.isConnected,
        );
        syncObservedCards(allCards);

        const visibleCards = new Set(allCards.filter(isElementVisible));
        const map = detailsMapRef.current;
        let changed = false;

        for (const [cardEl, entry] of map.entries()) {
          if (!visibleCards.has(cardEl)) {
            entry.hostEl.remove();
            map.delete(cardEl);
            changed = true;
          }
        }

        for (const cardEl of visibleCards) {
          const containerEl = resolveDetailsContainer(cardEl);
          const explicitThreadId = extractDetailsThreadId(cardEl);
          const existing = map.get(cardEl);

          if (existing) {
            if (existing.hostEl.parentElement !== containerEl) {
              containerEl.appendChild(existing.hostEl);
              existing.containerEl = containerEl;
              changed = true;
            }
            if (existing.explicitThreadId !== explicitThreadId) {
              existing.explicitThreadId = explicitThreadId;
              changed = true;
            }
          } else {
            const key = `details-${++mountSeqRef.current}`;
            const hostEl = document.createElement("div");
            hostEl.setAttribute("data-t3p-mount", "thread-details");
            hostEl.className = "t3p-details-host";
            containerEl.appendChild(hostEl);
            map.set(cardEl, {
              key,
              hostEl,
              cardEl,
              containerEl,
              explicitThreadId,
            });
            changed = true;
          }
        }

        if (changed) {
          const nextList = Array.from(map.values()).map((e) => ({ ...e }));
          setDetailsMounts(nextList);
          setOpenSettingsKey((prev) =>
            prev && prev !== "fallback" && !nextList.some((m) => m.key === prev) ? null : prev,
          );
        }
      } else {
        cleanupAllDetails();
        const visiblePickers = new Set(collectVisibleModelPickers());
        const map = inlineMapRef.current;
        let changed = false;

        for (const [pickerEl, entry] of map.entries()) {
          if (!visiblePickers.has(pickerEl) || !pickerEl.parentElement) {
            entry.hostEl.remove();
            map.delete(pickerEl);
            changed = true;
          }
        }

        for (const pickerEl of visiblePickers) {
          if (!pickerEl.parentElement) continue;
          const explicitThreadId = extractModelPickerThreadId(pickerEl);
          const existing = map.get(pickerEl);

          if (existing) {
            if (
              existing.hostEl.parentElement !== pickerEl.parentElement ||
              existing.hostEl.nextElementSibling !== pickerEl
            ) {
              pickerEl.insertAdjacentElement("beforebegin", existing.hostEl);
              changed = true;
            }
            if (existing.explicitThreadId !== explicitThreadId) {
              existing.explicitThreadId = explicitThreadId;
              changed = true;
            }
          } else {
            const key = `inline-${++mountSeqRef.current}`;
            const hostEl = document.createElement("span");
            hostEl.setAttribute("data-t3p-mount", "model-inline");
            hostEl.className = "t3p-inline-host";
            pickerEl.insertAdjacentElement("beforebegin", hostEl);
            map.set(pickerEl, {
              key,
              hostEl,
              pickerEl,
              explicitThreadId,
            });
            changed = true;
          }
        }

        if (changed) {
          const nextList = Array.from(map.values()).map((e) => ({ ...e }));
          setInlineMounts(nextList);
          setOpenSettingsKey((prev) =>
            prev && prev !== "fallback" && !nextList.some((m) => m.key === prev) ? null : prev,
          );
        }
      }
    };

    syncMounts();

    const observer =
      typeof MutationObserver === "function" && document.body
        ? new MutationObserver(scheduleSync)
        : null;
    if (observer) {
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: [
          "hidden",
          "aria-hidden",
          "data-state",
          "style",
          "class",
          "data-workspace-focus-key",
          "data-side-chat-pane",
        ],
      });
    }

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      if (observer) observer.disconnect();
      cleanupAllDetails();
      cleanupAllInline();
    };
  }, [hudMode]);

  const fallbackThreadId = mainThreadId || store.activeThreadId || null;

  const resolvedDetails = detailsMounts.map((mount) => {
    const threadId = mount.explicitThreadId || fallbackThreadId;
    const summary = store.getThreadSummary(threadId);
    return { mount, threadId, turn: summary.currentTurn };
  });

  const resolvedInline = inlineMounts.map((mount) => {
    const threadId = mount.explicitThreadId || fallbackThreadId;
    const summary = store.getThreadSummary(threadId);
    const turn = summary.currentTurn;
    const isSettingsOpen = openSettingsKey === mount.key;
    return { mount, threadId, turn, isSettingsOpen };
  });

  const anyRunning =
    hudMode === "thread-details"
      ? resolvedDetails.some((item) => Boolean(item.turn && item.turn.isRunning))
      : resolvedInline.some((item) => Boolean(item.turn && item.turn.isRunning));

  useEffect(() => {
    if (!anyRunning) return;
    const timer = setInterval(() => setTick((v) => v + 1), 180);
    return () => clearInterval(timer);
  }, [anyRunning]);

  const activeMountsRef = useRef<Array<{ key: string }>>([]);
  activeMountsRef.current = hudMode === "thread-details" ? detailsMounts : inlineMounts;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && !e.metaKey && !e.ctrlKey && !e.shiftKey && e.code === "KeyT") {
        e.preventDefault();
        setOpenSettingsKey((prev) => {
          if (prev) return null;
          const mounts = activeMountsRef.current;
          return mounts.length > 0 ? mounts[0].key : "fallback";
        });
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  const leaderboard = store.getModelLeaderboard();

  const sharedSettingsBase = {
    hudMode,
    onSelectHudMode: (next: HudMode) => {
      host.setHudMode(next);
    },
    localePref,
    detectedLocale,
    onSelectLocale: (pref: LocalePreference) => host.setLocalePreference(pref),
    leaderboard,
    onClearHistory: () => store.clearHistory(),
    t,
    engine,
  };

  return (
    <>
      {hudMode === "thread-details" &&
        resolvedDetails.map(({ mount, turn }) =>
          createPortal(
            <ThreadDetailsCard
              turn={turn}
              {...sharedSettingsBase}
              settingsOpen={openSettingsKey === mount.key}
              onSettingsOpenChange={(open) => setOpenSettingsKey(open ? mount.key : null)}
            />,
            mount.hostEl,
            mount.key,
          ),
        )}

      {hudMode === "model-inline" &&
        resolvedInline.map(({ mount, turn, isSettingsOpen }) =>
          createPortal(
            <ModelInlineBadge
              turn={turn}
              {...sharedSettingsBase}
              settingsOpen={isSettingsOpen}
              onSettingsOpenChange={(open) => setOpenSettingsKey(open ? mount.key : null)}
            />,
            mount.hostEl,
            mount.key,
          ),
        )}

      {openSettingsKey === "fallback" && (
        <div className="t3p-fallback-anchor">
          <SettingsPopover
            open
            onOpenChange={(open) => setOpenSettingsKey(open ? "fallback" : null)}
            side="top"
            align="end"
            hudMode={hudMode}
            onSelectHudMode={(next) => {
              host.setHudMode(next);
            }}
            localePref={localePref}
            detectedLocale={detectedLocale}
            onSelectLocale={(pref) => host.setLocalePreference(pref)}
            leaderboard={leaderboard}
            onClearHistory={() => store.clearHistory()}
            t={t}
            formatTps={engine.formatTps}
            formatTtft={engine.formatTtft}
            trigger={<span className="t3p-fallback-trigger" />}
          />
        </div>
      )}
    </>
  );
}
