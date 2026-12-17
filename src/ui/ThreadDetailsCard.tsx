import { Settings2 } from "lucide-react";
import type {
  HudMode,
  LocalePreference,
  ModelLeaderboardEntry,
  TpsEngineApi,
  TranslatorFn,
  TurnMetrics,
} from "../core/types.ts";
import { EcgIcon } from "./EcgIcon.tsx";
import type { EcgState } from "./EcgIcon.tsx";
import type { MessageKey } from "./i18n.ts";
import { SettingsPopover } from "./SettingsPopover.tsx";
import { TpsCurveChart } from "./TpsCurveChart.tsx";

export interface ThreadDetailsCardProps {
  turn: TurnMetrics | null;
  hudMode: HudMode;
  onSelectHudMode: (mode: HudMode) => void;
  localePref: LocalePreference;
  detectedLocale: string;
  onSelectLocale: (pref: LocalePreference) => void;
  leaderboard: ModelLeaderboardEntry[];
  onClearHistory: () => void;
  settingsOpen: boolean;
  onSettingsOpenChange: (open: boolean) => void;
  t: TranslatorFn<MessageKey>;
  engine: TpsEngineApi;
}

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
}: ThreadDetailsCardProps) {
  const isRunning = Boolean(turn?.isRunning);
  const waitingOnTool = Boolean(turn?.waitingOnTool);
  const ttftPending = Boolean(turn?.ttftPending);
  const series = turn?.tpsSeries ?? [];
  const hasCurve = series.length > 0;

  const iconState: EcgState = waitingOnTool
    ? "tool"
    : isRunning && !ttftPending && (turn?.displayTps ?? 0) > 0
      ? "live"
      : "idle";

  const displayNumber =
    turn && !ttftPending && turn.displayTps > 0 ? engine.formatTps(turn.displayTps) : null;
  const showRunningElapsed = Boolean(isRunning && turn && displayNumber === null);

  const subItems: string[] = [];
  if (turn && !ttftPending && !showRunningElapsed && turn.liveTtftMs !== null) {
    subItems.push(
      t("firstTokenLabel", {
        ttft: engine.formatTtft(turn.liveTtftMs),
      }),
    );
  }
  if (turn && turn.outputTokens > 0) {
    subItems.push(
      t("outputLabel", {
        tokens: engine.formatTokens(turn.outputTokens),
      }),
    );
  }

  return (
    <section
      className={`t3p-card${!hasCurve && !showRunningElapsed ? " is-empty" : ""}`}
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
            ) : showRunningElapsed && turn ? (
              <span className="t3p-speed-group t3p-mono">
                <span className="t3p-speed-pending">
                  {engine.formatTtft(
                    waitingOnTool ? turn.wallMs : (turn.liveTtftMs ?? turn.wallMs),
                  )}
                </span>
                {!waitingOnTool && <span className="t3p-speed-unit">{t("waitingFirstToken")}</span>}
              </span>
            ) : (
              <span className="t3p-speed-group">
                <span className="t3p-speed-idle">{t("title")}</span>
                <span className="t3p-speed-unit">{t("emptyState")}</span>
              </span>
            )}
            {isRunning && !waitingOnTool && displayNumber !== null && (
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
          avgTps={turn?.displayTps ?? 0}
          isRunning={isRunning}
          t={t}
          formatTps={engine.formatTps}
          formatTokens={engine.formatTokens}
        />
      )}
    </section>
  );
}
