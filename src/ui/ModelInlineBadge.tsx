import type { TpsEngineApi, TurnMetrics } from "../core/types.ts";
import { EcgIcon, type EcgState } from "./EcgIcon.tsx";
import { SettingsPopover, type SettingsSharedProps } from "./SettingsPopover.tsx";

export interface ModelInlineBadgeProps extends SettingsSharedProps {
  turn: TurnMetrics | null;
  settingsOpen: boolean;
  onSettingsOpenChange: (open: boolean) => void;
  engine: TpsEngineApi;
}
export function ModelInlineBadge(props: ModelInlineBadgeProps) {
  const { turn, settingsOpen, onSettingsOpenChange, engine, ...settings } = props;
  const live = Boolean(turn?.isRunning && !turn.ttftPending && turn.displayTps > 0);
  const state: EcgState = live ? (turn?.waitingOnTool ? "tool" : "live") : "idle";
  const tip = settings.t("inlineTooltip");
  const cls = `t3p-inline-badge t3p-mono is-${live ? "live" : "idle"}`;
  const text = live && turn ? `${engine.formatTps(turn.displayTps)} tok/s` : "-";
  const trigger = (
    <button type="button" className={cls} title={tip} aria-label={tip}>
      <EcgIcon state={state} size={13} />
      <span className="t3p-inline-text">{text}</span>
    </button>
  );
  const pop = {
    open: settingsOpen,
    onOpenChange: onSettingsOpenChange,
    formatTps: engine.formatTps,
    formatTtft: engine.formatTtft,
  };
  return <SettingsPopover {...settings} {...pop} side="top" align="center" trigger={trigger} />;
}
