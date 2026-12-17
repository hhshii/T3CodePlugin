import React from "react";
import { EcgIcon } from "./EcgIcon.jsx";
import { SettingsPopover } from "./SettingsPopover.jsx";

/**
 * Mode 1: Minimal inline TPS readout placed to the left of T3 Code's
 * Model Selector (`[data-chat-provider-model-picker]`).
 *
 * Uses the unified ECG icon:
 * - Static gray ECG + "-" when idle or waiting for first token (no output yet)
 * - Animated green ECG + live tok/s once tokens are streaming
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
  const waitingOnTool = Boolean(turn && turn.waitingOnTool);
  const ttftPending = Boolean(turn && turn.ttftPending);
  const hasOutputSpeed = isLive && !ttftPending && turn.displayTps > 0;

  const iconState = hasOutputSpeed ? (waitingOnTool ? "tool" : "live") : "idle";
  const label = hasOutputSpeed ? `${engine.formatTps(turn.displayTps)} tok/s` : "-";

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
          className={`t3p-inline-badge t3p-mono${hasOutputSpeed ? " is-live" : " is-idle"}`}
          title={t("inlineTooltip")}
          aria-label={t("inlineTooltip")}
        >
          <EcgIcon state={iconState} size={13} />
          <span className="t3p-inline-text">{label}</span>
        </button>
      }
    />
  );
}
