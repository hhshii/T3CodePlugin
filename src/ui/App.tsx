import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { HudMode, LocaleMeta, LocalePreference } from "../core/types.ts";
import type { PluginHost, TpsEngineApi, TpsStoreLike } from "../core/types.ts";
import { MESSAGES } from "./i18n.ts";
import { ModelInlineBadge } from "./ModelInlineBadge.tsx";
import { SettingsPopover } from "./SettingsPopover.tsx";
import { ThreadDetailsCard } from "./ThreadDetailsCard.tsx";

const TAIL_UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAIN_SEL = '[data-thread-details-panel="inline"][data-workspace-focus-key^="details:"]';
const ATTRS =
  "hidden aria-hidden data-state style class data-workspace-focus-key data-side-chat-pane";
const MO = { childList: true, subtree: true, attributes: true, attributeFilter: ATTRS.split(" ") };
const q = (s: string) => [...document.querySelectorAll(s)];
const closestAttr = (el: Element | null, a: string) => el?.closest(`[${a}]`)?.getAttribute(a);
const getLoc = (host: PluginHost, locale = host.getLocale(), m?: LocaleMeta) => ({
  locale,
  pref: m?.preference ?? host.getLocalePreference(),
  detected: m?.detected ?? host.getDetectedLocale(),
});
type Mount = { key: string; mode: HudMode; hostEl: HTMLElement; tid: string | null };
export interface AppProps {
  host: PluginHost;
  engine: TpsEngineApi;
  store: TpsStoreLike;
}
function isVisible(el: Element | null): el is Element {
  if (!el?.isConnected || el.getAttribute("aria-hidden") === "true" || el.hasAttribute("hidden"))
    return false;
  const { display, visibility } = window.getComputedStyle(el);
  const r = el.getBoundingClientRect();
  return display !== "none" && visibility !== "hidden" && r.width > 0 && r.height > 0;
}
function extractThreadId(el: Element, isDetails: boolean): string | null {
  const pane = (n: Element) => closestAttr(n, "data-side-chat-pane")?.trim() || null;
  const target = isDetails ? el : pane(el) ? null : document.querySelector(MAIN_SEL);
  if (!target) return pane(el);
  const key = closestAttr(target, "data-workspace-focus-key");
  const rest = key?.startsWith("details:") ? key.slice(8) : "";
  if (rest) return rest.match(TAIL_UUID_RE)?.[0] ?? (rest.slice(rest.lastIndexOf(":") + 1) || rest);
  return pane(target);
}
function resolveDetailsContainer(card: Element): Element {
  const vp =
    card.querySelector('[data-slot="scroll-area-viewport"]') ??
    card.querySelector("[data-base-ui-scroll-area-viewport]") ??
    card.querySelector("[data-scroll-area-viewport]");
  const box = vp?.firstElementChild ?? card;
  if (!vp || !(box instanceof HTMLElement)) return box;
  if (box.style.minWidth !== "0px" && box.dataset.slot !== "scroll-area-content") return box;
  const kids = [...box.children].filter((c) => c instanceof HTMLElement && !c.dataset.t3pMount);
  return kids.length === 1 && kids[0].tagName === "DIV" ? kids[0] : box;
}
function collectVisiblePickers(): Element[] {
  const list = q("[data-chat-provider-model-picker]").filter(isVisible);
  const seen = new Set(list.map((e) => e.parentElement));
  for (const el of q('[data-chat-provider-unavailable="true"]')) {
    if (isVisible(el) && el.parentElement && !seen.has(el.parentElement)) {
      list.push(el);
      seen.add(el.parentElement);
    }
  }
  return list;
}

export function App({ host, engine, store }: AppProps) {
  const [, bump] = useReducer((v: number) => v + 1, 0);
  const [hudMode, setHudMode] = useState<HudMode>(() => host.getHudMode());
  const [loc, setLoc] = useState(() => getLoc(host));
  const [mainTid, setMainTid] = useState<string | null>(() => host.getActiveThreadId());
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [mounts, setMounts] = useState<Mount[]>([]);
  const mapRef = useRef(new Map<Element, Mount>());
  const seqRef = useRef(0);
  const activeRef = useRef<Mount[]>([]);
  const t = useMemo(() => host.createTranslator(MESSAGES), [host, loc.locale]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey && !e.metaKey && !e.ctrlKey && !e.shiftKey && e.code === "KeyT") {
        e.preventDefault();
        setOpenKey((p) => (p ? null : (activeRef.current[0]?.key ?? "fallback")));
      }
    };
    document.addEventListener("keydown", onKey);
    const unsubs = [
      () => document.removeEventListener("keydown", onKey),
      store.subscribe(bump),
      host.onHudModeChange((next) => {
        setHudMode(next);
        setOpenKey(null);
      }),
      host.onLocaleChange((next, meta) => setLoc(getLoc(host, next, meta))),
      typeof host.onThreadChange === "function" ? host.onThreadChange(setMainTid) : () => {},
    ];
    return () => unsubs.forEach((fn) => fn());
  }, [host, store]);

  useEffect(() => {
    let rafId: number | null = null;
    let ro: ResizeObserver | null = null;
    let observed = new Set<Element>();
    const map = mapRef.current;
    const isDetails = hudMode === "thread-details";
    const schedule = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        reconcile();
      });
    };
    const syncObserved = (cards: Element[]) => {
      if (typeof ResizeObserver !== "function") return;
      ro ??= new ResizeObserver(schedule);
      const next = new Set(cards);
      for (const el of observed) if (!next.has(el)) ro.unobserve(el);
      for (const el of next) if (!observed.has(el)) ro.observe(el);
      observed = next;
    };
    const attach = (target: Element, hostEl: HTMLElement): boolean => {
      if (isDetails) {
        const box = resolveDetailsContainer(target);
        if (hostEl.parentElement === box) return false;
        box.appendChild(hostEl);
        return true;
      }
      if (hostEl.parentElement === target.parentElement && hostEl.nextElementSibling === target)
        return false;
      target.insertAdjacentElement("beforebegin", hostEl);
      return true;
    };
    const reconcile = () => {
      const cards = isDetails ? q("[data-thread-details-card]").filter((e) => e.isConnected) : [];
      if (isDetails) syncObserved(cards);
      const targets = isDetails
        ? cards.filter(isVisible)
        : collectVisiblePickers().filter((e) => e.parentElement);
      const visible = new Set(targets);
      let changed = false;
      for (const [el, entry] of map) {
        if (visible.has(el)) continue;
        entry.hostEl.remove();
        map.delete(el);
        changed = true;
      }
      for (const el of visible) {
        const tid = extractThreadId(el, isDetails);
        let entry = map.get(el);
        if (!entry) {
          const hostEl = document.createElement(isDetails ? "div" : "span");
          hostEl.dataset.t3pMount = hudMode;
          hostEl.className = isDetails ? "t3p-details-host" : "t3p-inline-host";
          const key = `${isDetails ? "details" : "inline"}-${++seqRef.current}`;
          entry = { key, mode: hudMode, hostEl, tid };
          map.set(el, entry);
          changed = true;
        }
        changed = attach(el, entry.hostEl) || changed;
        if (entry.tid !== tid) {
          entry.tid = tid;
          changed = true;
        }
      }
      if (!changed) return;
      const next = Array.from(map.values(), (e) => ({ ...e }));
      setMounts(next);
      setOpenKey((p) => (p && p !== "fallback" && !next.some((m) => m.key === p) ? null : p));
    };

    reconcile();
    const b = document.body;
    const mo = b && typeof MutationObserver === "function" ? new MutationObserver(schedule) : null;
    mo?.observe(b, MO);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      mo?.disconnect();
      ro?.disconnect();
      observed.clear();
      if (!map.size) return;
      for (const e of map.values()) e.hostEl.remove();
      map.clear();
      setMounts([]);
    };
  }, [hudMode]);
  const activeMounts = mounts.filter((m) => m.mode === hudMode);
  activeRef.current = activeMounts;
  const fallbackTid = mainTid || store.activeThreadId || null;
  const resolved = activeMounts.map((mount) => {
    const threadId = mount.tid || fallbackTid;
    const { currentTurn: turn, session } = store.getThreadSummary(threadId);
    const needFb =
      hudMode === "thread-details" && (!turn || (!turn.isRunning && turn.displayTps <= 0));
    return {
      mount,
      item: {
        threadId,
        turn,
        fallbackTurn: needFb ? store.getLatestHistoryTurn(threadId) : null,
        session,
      },
    };
  });
  const anyRunning = resolved.some((r) => Boolean(r.item.turn?.isRunning));
  useEffect(() => {
    if (!anyRunning) return;
    const id = setInterval(bump, 180);
    return () => clearInterval(id);
  }, [anyRunning]);
  const sharedSettingsBase = {
    hudMode,
    onSelectHudMode: (next: HudMode) => void host.setHudMode(next),
    localePref: loc.pref,
    detectedLocale: loc.detected,
    onSelectLocale: (pref: LocalePreference) => host.setLocalePreference(pref),
    leaderboard: store.getModelLeaderboard(),
    onClearHistory: () => store.clearHistory(),
    t,
  };
  const cardProps = { ...sharedSettingsBase, engine };
  const openProps = (k: string) => ({
    settingsOpen: openKey === k,
    onSettingsOpenChange: (o: boolean) => setOpenKey(o ? k : null),
  });
  const fb = {
    ...sharedSettingsBase,
    open: true,
    onOpenChange: openProps("fallback").onSettingsOpenChange,
    formatTps: engine.formatTps,
    formatTtft: engine.formatTtft,
    side: "top" as const,
    align: "end" as const,
  };
  return (
    <>
      {resolved.map(({ mount, item }) =>
        createPortal(
          hudMode === "thread-details" ? (
            <ThreadDetailsCard {...cardProps} {...openProps(mount.key)} {...item} />
          ) : (
            <ModelInlineBadge {...cardProps} {...openProps(mount.key)} turn={item.turn} />
          ),
          mount.hostEl,
          mount.key,
        ),
      )}
      {openKey === "fallback" && (
        <div className="t3p-fallback-anchor">
          <SettingsPopover {...fb} trigger={<span className="t3p-fallback-trigger" />} />
        </div>
      )}
    </>
  );
}
