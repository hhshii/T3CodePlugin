import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MESSAGES } from "./i18n.js";
import { ThreadDetailsCard } from "./ThreadDetailsCard.jsx";
import { ModelInlineBadge } from "./ModelInlineBadge.jsx";
import { SettingsPopover } from "./SettingsPopover.jsx";

function isElementVisible(el) {
  if (!el || !el.isConnected) return false;
  if (el.offsetWidth <= 0 || el.offsetHeight <= 0) return false;
  if (el.getAttribute("aria-hidden") === "true" || el.hasAttribute("hidden")) return false;
  const style = window.getComputedStyle(el);
  if (style.display === "none" || style.visibility === "hidden") {
    return false;
  }
  return true;
}

function findVisibleElement(selector) {
  const nodes = document.querySelectorAll(selector);
  for (const el of nodes) {
    if (isElementVisible(el)) return el;
  }
  return null;
}

function findThreadDetailsTarget() {
  const cards = document.querySelectorAll("[data-thread-details-card]");
  let hiddenCard = null;
  let card = null;
  for (const el of cards) {
    if (isElementVisible(el)) {
      card = el;
      break;
    }
    if (!hiddenCard && el.isConnected) {
      hiddenCard = el;
    }
  }
  if (!card) {
    return hiddenCard ? { card: hiddenCard, container: null, visible: false } : null;
  }

  const viewport =
    card.querySelector('[data-slot="scroll-area-viewport"]') ||
    card.querySelector("[data-base-ui-scroll-area-viewport]") ||
    card.querySelector("[data-scroll-area-viewport]");

  let container = viewport && viewport.firstElementChild ? viewport.firstElementChild : card;

  // Step past Base UI ScrollArea.Content wrapper so we append into T3 Code's measured content div
  if (
    viewport &&
    container instanceof HTMLElement &&
    (container.style.minWidth === "0px" ||
      container.getAttribute("data-slot") === "scroll-area-content")
  ) {
    const nonPluginChildren = Array.from(container.children).filter(
      (child) => child instanceof HTMLElement && !child.hasAttribute("data-t3p-mount")
    );
    if (nonPluginChildren.length === 1 && nonPluginChildren[0].tagName === "DIV") {
      container = nonPluginChildren[0];
    }
  }
  return { card, container, visible: true };
}

function findModelPickerElement() {
  return (
    findVisibleElement("[data-chat-provider-model-picker]") ||
    findVisibleElement('[data-chat-provider-unavailable="true"]')
  );
}

export function App({ host, engine, store }) {
  const [tick, setTick] = useState(0);
  const [hudMode, setHudMode] = useState(() => host.getHudMode());
  const [locale, setLocale] = useState(() => host.getLocale());
  const [localePref, setLocalePref] = useState(() => host.getLocalePreference());
  const [detectedLocale, setDetectedLocale] = useState(() => host.getDetectedLocale());
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [detailsMount, setDetailsMount] = useState(null);
  const [inlineMount, setInlineMount] = useState(null);
  const detailsMountRef = useRef(null);
  const inlineMountRef = useRef(null);

  const t = useMemo(() => host.createTranslator(MESSAGES), [host, locale]);

  // Subscribe to store, locale, and HUD mode updates
  useEffect(() => {
    const bump = () => setTick((v) => v + 1);
    const unsubStore = store.subscribe(bump);
    const unsubMode = host.onHudModeChange((nextMode) => {
      setHudMode(nextMode);
      setSettingsOpen(false);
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
    return () => {
      unsubStore();
      unsubMode();
      unsubLocale();
    };
  }, [host, store]);

  const summary = store.getThreadSummary();
  const turn = summary.currentTurn;
  const isRunning = Boolean(turn && turn.isRunning);
  const leaderboard = store.getModelLeaderboard();

  // Live 180ms tick while generating so elapsed time, TTFT, and curve stay silky
  useEffect(() => {
    if (!isRunning) return;
    const timer = setInterval(() => setTick((v) => v + 1), 180);
    return () => clearInterval(timer);
  }, [isRunning]);

  // Option+T (Alt+T) opens Settings from anywhere (critical when model-inline is idle/hidden)
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.altKey && !e.metaKey && !e.ctrlKey && !e.shiftKey && e.code === "KeyT") {
        e.preventDefault();
        setSettingsOpen((prev) => !prev);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  // Manage portal mount target in T3 Code's DOM depending on active mode
  useEffect(() => {
    let rafId = null;
    let observedCard = null;
    let cardResizeObserver = null;

    const disconnectCardObserver = () => {
      if (cardResizeObserver) {
        cardResizeObserver.disconnect();
        cardResizeObserver = null;
      }
      observedCard = null;
    };

    const cleanupDetailsMount = () => {
      disconnectCardObserver();
      if (detailsMountRef.current) {
        detailsMountRef.current.remove();
        detailsMountRef.current = null;
        setDetailsMount(null);
      }
    };

    const cleanupInlineMount = () => {
      if (inlineMountRef.current) {
        inlineMountRef.current.remove();
        inlineMountRef.current = null;
        setInlineMount(null);
      }
    };

    const scheduleSync = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        syncMount();
      });
    };

    const observeDetailsCard = (card) => {
      if (observedCard === card) return;
      disconnectCardObserver();
      if (!card || typeof ResizeObserver !== "function") return;
      observedCard = card;
      cardResizeObserver = new ResizeObserver(scheduleSync);
      cardResizeObserver.observe(card);
    };

    const syncMount = () => {
      if (hudMode === "thread-details") {
        cleanupInlineMount();
        const target = findThreadDetailsTarget();
        if (!target) {
          if (detailsMountRef.current || observedCard) {
            cleanupDetailsMount();
            setSettingsOpen(false);
          }
          return;
        }
        observeDetailsCard(target.card);
        if (!target.visible || !target.container) {
          if (detailsMountRef.current) {
            detailsMountRef.current.remove();
            detailsMountRef.current = null;
            setDetailsMount(null);
            setSettingsOpen(false);
          }
          return;
        }
        if (detailsMountRef.current && detailsMountRef.current.parentElement === target.container) {
          return;
        }
        cleanupDetailsMount();
        observeDetailsCard(target.card);
        const hostEl = document.createElement("div");
        hostEl.setAttribute("data-t3p-mount", "thread-details");
        hostEl.className = "t3p-details-host";
        target.container.appendChild(hostEl);
        detailsMountRef.current = hostEl;
        setDetailsMount(hostEl);
      } else {
        cleanupDetailsMount();
        const picker = findModelPickerElement();
        if (!picker || !picker.parentElement) {
          if (inlineMountRef.current) {
            cleanupInlineMount();
          }
          return;
        }
        if (
          inlineMountRef.current &&
          inlineMountRef.current.parentElement === picker.parentElement &&
          inlineMountRef.current.previousElementSibling === picker
        ) {
          return;
        }
        cleanupInlineMount();
        const hostEl = document.createElement("span");
        hostEl.setAttribute("data-t3p-mount", "model-inline");
        hostEl.className = "t3p-inline-host";
        picker.insertAdjacentElement("afterend", hostEl);
        inlineMountRef.current = hostEl;
        setInlineMount(hostEl);
      }
    };

    syncMount();

    const observer =
      typeof MutationObserver === "function" && document.body
        ? new MutationObserver(scheduleSync)
        : null;
    if (observer) {
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["hidden", "aria-hidden", "data-state", "style", "class"],
      });
    }

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      if (observer) observer.disconnect();
      cleanupDetailsMount();
      cleanupInlineMount();
    };
  }, [hudMode]);

  // Hide inline mount completely (0px width + 0px flex gap) when idle in model-inline mode
  const inlineHasContent =
    hudMode === "model-inline" &&
    (Boolean(turn && turn.isRunning && (turn.displayTps > 0 || turn.ttftPending)) || settingsOpen);

  useEffect(() => {
    if (!inlineMountRef.current) return;
    inlineMountRef.current.style.display = inlineHasContent ? "inline-flex" : "none";
  }, [inlineHasContent, inlineMount]);

  const sharedSettingsProps = {
    hudMode,
    onSelectHudMode: (next) => host.setHudMode(next),
    localePref,
    detectedLocale,
    onSelectLocale: (pref) => host.setLocalePreference(pref),
    leaderboard,
    onClearHistory: () => store.clearHistory(),
    settingsOpen,
    onSettingsOpenChange: setSettingsOpen,
    t,
    engine,
  };

  // Fallback anchor when user presses Option+T while neither target is mounted on screen
  const hasActiveAnchor =
    (hudMode === "thread-details" && Boolean(detailsMount)) ||
    (hudMode === "model-inline" && Boolean(inlineMount));

  return (
    <>
      {hudMode === "thread-details" &&
        detailsMount &&
        createPortal(<ThreadDetailsCard turn={turn} {...sharedSettingsProps} />, detailsMount)}

      {hudMode === "model-inline" &&
        inlineMount &&
        createPortal(<ModelInlineBadge turn={turn} {...sharedSettingsProps} />, inlineMount)}

      {!hasActiveAnchor && settingsOpen && (
        <div className="t3p-fallback-anchor">
          <SettingsPopover
            open={settingsOpen}
            onOpenChange={setSettingsOpen}
            side="top"
            align="end"
            hudMode={hudMode}
            onSelectHudMode={(next) => host.setHudMode(next)}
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
