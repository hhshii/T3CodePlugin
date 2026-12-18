export type EcgState = "idle" | "live" | "tool";
export interface EcgIconProps {
  state?: EcgState;
  size?: number;
  className?: string;
}

const ECG_PATH = "M2 12h4l3-9 6 18 3-9h4";
const BASE = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2.1 };
const CAP = { strokeLinecap: "round" as const, strokeLinejoin: "round" as const };

export function EcgIcon({ state = "idle", size = 14, className = "" }: EcgIconProps) {
  const cls = `t3p-ecg is-${state}${className ? ` ${className}` : ""}`;
  return (
    <svg {...BASE} {...CAP} width={size} height={size} className={cls} aria-hidden="true">
      <path d={ECG_PATH} pathLength={100} className="t3p-ecg-track" />
      {state === "live" && <path d={ECG_PATH} pathLength={100} className="t3p-ecg-pulse" />}
    </svg>
  );
}
