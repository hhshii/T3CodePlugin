import React from "react";
import { Activity } from "lucide-react";
import { SettingsPopover } from "./SettingsPopover.jsx";

/**
 * Mode 1: Minimal inline TPS readout placed to the left of T3 Code's
 * Model Selector (`[data-chat-provider-model-picker]`).
 *
 * Shows a subtle icon + "-" when idle so settings stay 1-click accessible,
 * and switches to live tok/s (with pulsing status dot) while generating.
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

  const label = !hasLiveReadout
    ? "-"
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
          className={`t3p-inline-badge t3p-mono${hasLiveReadout ? " is-live" : " is-idle"}`}
          title={t("inlineTooltip")}
          aria-label={t("inlineTooltip")}
        >
          {hasLiveReadout ? (
            <span className={`t3p-dot ${dotClass}`} aria-hidden="true" />
          ) : (
            <Activity className="t3p-inline-icon" aria-hidden="true" />
          )}
          <span className="t3p-inline-text">{label}</span>
        </button>
      }
    />
  );
}
