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

export interface ModelInlineBadgeProps {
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

/**
 * Mode 1: Minimal inline TPS readout placed to the left of T3 Code's
 * Model Selector (`[data-chat-provider-model-picker]`).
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
}: ModelInlineBadgeProps) {
  const isLive = Boolean(turn && turn.isRunning);
  const waitingOnTool = Boolean(turn && turn.waitingOnTool);
  const ttftPending = Boolean(turn && turn.ttftPending);
  const hasOutputSpeed = isLive && !ttftPending && Boolean(turn && turn.displayTps > 0);

  const iconState: EcgState = hasOutputSpeed ? (waitingOnTool ? "tool" : "live") : "idle";
  const label = hasOutputSpeed && turn ? `${engine.formatTps(turn.displayTps)} tok/s` : "-";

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
