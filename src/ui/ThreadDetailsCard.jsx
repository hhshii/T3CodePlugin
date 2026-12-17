import React, { useState } from "react";
import { Settings2 } from "lucide-react";
import { EcgIcon } from "./EcgIcon.jsx";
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
  const series = turn?.tpsSeries || [];
  const hasCurve = series.length > 0;

  const iconState = waitingOnTool
    ? "tool"
    : isRunning && !ttftPending && turn?.displayTps > 0
      ? "live"
      : "idle";

  const displayNumber = hoveredPoint
    ? hoveredPoint.phase === "tool" && hoveredPoint.tps <= 0.1
      ? "0.0"
      : engine.formatTps(hoveredPoint.tps)
    : turn && !ttftPending && turn.displayTps > 0
      ? engine.formatTps(turn.displayTps)
      : null;

  const subItems = [];
  if (turn && !ttftPending && turn.liveTtftMs !== null) {
    subItems.push(
      t("firstTokenLabel", {
        ttft: engine.formatTtft(turn.liveTtftMs),
      })
    );
  }
  if (turn && turn.outputTokens > 0) {
    subItems.push(
      t("outputLabel", {
        tokens: engine.formatTokens(turn.outputTokens),
      })
    );
  }

  return (
    <section
      className={`t3p-card${!hasCurve && !ttftPending ? " is-empty" : ""}`}
      aria-label={t("title")}
    >
      <div className={`t3p-card-head${subItems.length === 0 ? " is-single-row" : ""}`}>
        <div className="t3p-card-head-left">
          <div className="t3p-card-metric">
            <EcgIcon state={iconState} size={14} />
            {displayNumber !== null ? (
              <span className="t3p-speed-group t3p-mono">
                <span className="t3p-speed-value">{displayNumber}</span>
                <span className="t3p-speed-unit">tok/s</span>
              </span>
            ) : ttftPending ? (
              <span className="t3p-speed-group t3p-mono">
                <span className="t3p-speed-pending">{engine.formatTtft(turn.liveTtftMs)}</span>
                <span className="t3p-speed-unit">{t("waitingFirstToken")}</span>
              </span>
            ) : (
              <span className="t3p-speed-group">
                <span className="t3p-speed-idle">{t("title")}</span>
                <span className="t3p-speed-unit">{t("emptyState")}</span>
              </span>
            )}
            {isRunning && !waitingOnTool && !ttftPending && (
              <span className="t3p-pill-tag is-live">{t("liveBadge")}</span>
            )}
            {waitingOnTool && <span className="t3p-pill-tag is-tool">{t("toolWait")}</span>}
          </div>

          {subItems.length > 0 && (
            <div className="t3p-card-sub t3p-mono">{subItems.join(" · ")}</div>
          )}
        </div>

        <div className="t3p-card-actions">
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

      {hasCurve && (
        <TpsCurveChart
          series={series}
          avgTps={turn?.genTps || 0}
          isRunning={isRunning}
          t={t}
          formatTps={engine.formatTps}
          formatTokens={engine.formatTokens}
          onHoverPoint={setHoveredPoint}
        />
      )}
    </section>
  );
}
