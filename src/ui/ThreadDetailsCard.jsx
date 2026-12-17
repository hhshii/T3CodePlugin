import React, { useState } from "react";
import { Settings2 } from "lucide-react";
import { TpsCurveChart } from "./TpsCurveChart.jsx";
import { SettingsPopover } from "./SettingsPopover.jsx";

export function ThreadDetailsCard({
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
  const [hoveredPoint, setHoveredPoint] = useState(null);

  const isRunning = Boolean(turn?.isRunning);
  const waitingOnTool = Boolean(turn?.waitingOnTool);
  const ttftPending = Boolean(turn?.ttftPending);

  const dotClass = waitingOnTool
    ? "is-tool"
    : isRunning
      ? "is-running"
      : "";

  const displayNumber = hoveredPoint
    ? hoveredPoint.phase === "tool" && hoveredPoint.tps <= 0.1
      ? "0.0"
      : engine.formatTps(hoveredPoint.tps)
    : turn && !ttftPending && turn.displayTps > 0
      ? `${turn.isEstimated ? "~" : ""}${engine.formatTps(turn.displayTps)}`
      : null;

  const ttftText =
    turn && turn.liveTtftMs !== null
      ? `TTFT ${engine.formatTtft(turn.liveTtftMs)}${ttftPending ? "…" : ""}`
      : null;

  const tokensText =
    turn && turn.outputTokens > 0
      ? `${turn.isEstimated ? "~" : ""}${engine.formatTokens(turn.outputTokens)} tok`
      : null;

  const durationText = turn && turn.genMs > 0 ? engine.formatDuration(turn.genMs) : null;

  return (
    <section className="t3p-card" aria-label={t("title")}>
      <div className="t3p-card-header">
        <div className="t3p-card-metric">
          <span className={`t3p-dot ${dotClass}`} aria-hidden="true" />
          {displayNumber !== null ? (
            <span className="t3p-speed-group t3p-mono">
              <span className="t3p-speed-value">{displayNumber}</span>
              <span className="t3p-speed-unit">tok/s</span>
            </span>
          ) : ttftPending ? (
            <span className="t3p-speed-group t3p-mono">
              <span className="t3p-speed-pending">{engine.formatTtft(turn.liveTtftMs)}…</span>
              <span className="t3p-speed-unit">{t("waitingFirstToken")}</span>
            </span>
          ) : (
            <span className="t3p-speed-group">
              <span className="t3p-speed-idle">{t("title")}</span>
            </span>
          )}
        </div>

        <div className="t3p-card-actions">
          {isRunning && !waitingOnTool && !ttftPending && (
            <span className="t3p-pill-tag is-live">{t("liveBadge")}</span>
          )}
          {waitingOnTool && (
            <span className="t3p-pill-tag is-tool">{t("toolWait")}</span>
          )}
          <SettingsPopover
            open={settingsOpen}
            onOpenChange={onSettingsOpenChange}
            side="top"
            align="end"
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
                className="t3p-icon-btn"
                aria-label={t("settings")}
                title={t("settings")}
              >
                <Settings2 className="t3p-icon-sm" />
              </button>
            }
          />
        </div>
      </div>

      <TpsCurveChart
        series={turn?.tpsSeries || []}
        avgTps={turn?.genTps || 0}
        isRunning={isRunning}
        t={t}
        formatTps={engine.formatTps}
        formatTokens={engine.formatTokens}
        onHoverPoint={setHoveredPoint}
      />

      {(ttftText || tokensText || durationText) && (
        <div className="t3p-card-footer t3p-mono">
          <span className="t3p-card-footer-left">
            {[ttftText, tokensText].filter(Boolean).join(" · ")}
          </span>
          {durationText && <span className="t3p-card-footer-right">{durationText}</span>}
        </div>
      )}
    </section>
  );
}
