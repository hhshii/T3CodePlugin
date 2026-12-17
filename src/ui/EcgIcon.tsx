export type EcgState = "idle" | "live" | "tool";

export interface EcgIconProps {
  state?: EcgState;
  size?: number;
  className?: string;
}

const ECG_PATH = "M2 12h4l3-9 6 18 3-9h4";

/**
 * Unified ECG pulse icon used across both Thread Details and Composer modes.
 * - "idle": calm static gray ECG wave (no tokens / idle / waiting for first token / done)
 * - "live": emerald green with a continuous left-to-right ECG heartbeat sweep
 * - "tool": amber static trace while waiting on tool execution
 */
export function EcgIcon({ state = "idle", size = 14, className = "" }: EcgIconProps) {
  const isLive = state === "live";
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`t3p-ecg is-${state}${className ? ` ${className}` : ""}`}
      aria-hidden="true"
    >
      <path d={ECG_PATH} pathLength={100} className="t3p-ecg-track" />
      {isLive && <path d={ECG_PATH} pathLength={100} className="t3p-ecg-pulse" />}
    </svg>
  );
}
