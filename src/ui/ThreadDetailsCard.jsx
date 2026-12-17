import React, { useMemo, useState } from "react";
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
  const series = turn?.tpsSeries || [];
  const hasCurve = series.length > 0;

  const peakTps = useMemo(() => {
    let max = turn?.genTps || 0;
    for (let i = 0; i < series.length; i++) {
      if (series[i].tps > max) max = series[i].tps;
    }
    return max;
  }, [series, turn?.genTps]);

  const dotClass = waitingOnTool ? "is-tool" : isRunning ? "is-running" : "";

  const displayNumber = hoveredPoint
    ? hoveredPoint.phase === "tool" && hoveredPoint.tps <= 0.1
      ? "0.0"
      : engine.formatTps(hoveredPoint.tps)
    : turn && !ttftPending && turn.displayTps > 0
      ? `${turn.isEstimated ? "~" : ""}${engine.formatTps(turn.displayTps)}`
      : null;

  const metaItems = [];
  if (turn && turn.liveTtftMs !== null) {
    metaItems.push(
      t("firstTokenLabel", {
        ttft: `${engine.formatTtft(turn.liveTtftMs)}${ttftPending ? "…" : ""}`,
      })
    );
  }
  if (turn && turn.outputTokens > 0) {
    metaItems.push(
      t("outputLabel", {
        tokens: `${turn.isEstimated ? "~" : ""}${engine.formatTokens(turn.outputTokens)}`,
      })
    );
  }
  if (peakTps > 0) {
    metaItems.push(t("peakLabel", { tps: engine.formatTps(peakTps) }));
  }

  return (
    <section
      className={`t3p-card${!hasCurve && !ttftPending ? " is-empty" : ""}`}
      aria-label={t("title")}
    >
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
              <span className="t3p-speed-unit">{t("emptyState")}</span>
            </span>
          )}
        </div>

        <div className="t3p-card-actions">
          {isRunning && !waitingOnTool && !ttftPending && (
            <span className="t3p-pill-tag is-live">{t("liveBadge")}</span>
          )}
          {waitingOnTool && <span className="t3p-pill-tag is-tool">{t("toolWait")}</span>}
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

      {metaItems.length > 0 && (
        <div className="t3p-card-footer t3p-mono">
          <span className="t3p-card-footer-left">{metaItems.join(" · ")}</span>
        </div>
      )}
    </section>
  );
}
