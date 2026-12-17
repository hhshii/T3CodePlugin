import React from "react";
import { SettingsPopover } from "./SettingsPopover.jsx";

/**
 * Mode 1: Ultra-minimal live TPS readout placed right beside T3 Code's
 * Model Selector (`[data-chat-provider-model-picker]`).
 *
 * Strictly renders ONLY when real-time generation is active; hidden (null)
 * when idle so the composer stays completely clean.
 */
export function ModelInlineBadge({
  turn,
  hudMode,
  onSelectHudMode,
  localePref,
  detectedLocale,
  onSelectLocale,
  leaderboard,
  onClearHistory,
  settingsOpen,
  onSettingsOpenChange,
  t,
  engine,
}) {
  const isLive = Boolean(turn && turn.isRunning);
  const hasLiveReadout = isLive && (turn.displayTps > 0 || turn.ttftPending);

  if (!hasLiveReadout && !settingsOpen) {
    return null;
  }

  const label = !hasLiveReadout
    ? "TPS"
    : turn.ttftPending
      ? `${engine.formatTtft(turn.liveTtftMs)}…`
      : `${engine.formatTps(turn.displayTps)} tok/s`;

  const dotClass = turn?.waitingOnTool ? "is-tool" : isLive ? "is-running" : "";

  return (
    <SettingsPopover
      open={settingsOpen}
      onOpenChange={onSettingsOpenChange}
      side="top"
      align="center"
      hudMode={hudMode}
      onSelectHudMode={onSelectHudMode}
      localePref={localePref}
      detectedLocale={detectedLocale}
      onSelectLocale={onSelectLocale}
      leaderboard={leaderboard}
      onClearHistory={onClearHistory}
      t={t}
      formatTps={engine.formatTps}
      formatTtft={engine.formatTtft}
      trigger={
        <button
          type="button"
          className={`t3p-inline-badge t3p-mono${hasLiveReadout ? " is-visible" : ""}`}
          title={t("inlineTooltip")}
          aria-label={t("inlineTooltip")}
        >
          <span className={`t3p-dot ${dotClass}`} aria-hidden="true" />
          <span className="t3p-inline-text">{label}</span>
        </button>
      }
    />
  );
}
