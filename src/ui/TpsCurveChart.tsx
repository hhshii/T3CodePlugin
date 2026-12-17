import { useEffect, useMemo, useRef, useState } from "react";
import type { PointerEvent } from "react";
import type { TpsSeriesPoint, TranslatorFn } from "../core/types.ts";
import type { MessageKey } from "./i18n.ts";

interface ChartCoord {
  x: number;
  y: number;
  point: TpsSeriesPoint;
}

interface ChartGeometry {
  coords: ChartCoord[];
  linePath: string;
  areaPath: string;
  avgY: number | null;
  peakY: number;
  minSec: number;
  maxSec: number;
  peakTps: number;
  baselineY: number;
}

export interface TpsCurveChartProps {
  series: TpsSeriesPoint[];
  avgTps: number;
  isRunning: boolean;
  t: TranslatorFn<MessageKey>;
  formatTps: (tps: number) => string;
  formatTokens: (count: number) => string;
  onHoverPoint?: (point: TpsSeriesPoint | null) => void;
}

/**
 * Builds a silky smooth Catmull-Rom cubic Bezier curve clamped to
 * [p1.x, p2.x] horizontally and [minY, maxY] vertically so it always reads
 * as a fluid curve without ever overshooting or hooking backwards.
 */
function buildSmoothCurvePath(
  coords: ChartCoord[],
  minY: number,
  maxY: number,
  tension = 0.22,
): string {
  const n = coords.length;
  if (n === 0) return "";
  if (n === 1) return `M ${coords[0].x.toFixed(2)} ${coords[0].y.toFixed(2)}`;
  if (n === 2) {
    const p0 = coords[0];
    const p1 = coords[1];
    const dx = (p1.x - p0.x) * 0.45;
    return `M ${p0.x.toFixed(2)} ${p0.y.toFixed(2)} C ${(p0.x + dx).toFixed(2)} ${p0.y.toFixed(2)}, ${(p1.x - dx).toFixed(2)} ${p1.y.toFixed(2)}, ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`;
  }

  const clampY = (y: number): number => Math.max(minY, Math.min(maxY, y));
  let d = `M ${coords[0].x.toFixed(2)} ${coords[0].y.toFixed(2)}`;

  for (let i = 0; i < n - 1; i++) {
    const p0 = coords[Math.max(0, i - 1)];
    const p1 = coords[i];
    const p2 = coords[i + 1];
    const p3 = coords[Math.min(n - 1, i + 2)];

    const minX = Math.min(p1.x, p2.x);
    const maxX = Math.max(p1.x, p2.x);
    const cp1x = Math.max(minX, Math.min(maxX, p1.x + (p2.x - p0.x) * tension));
    const cp1y = clampY(p1.y + (p2.y - p0.y) * tension);
    const cp2x = Math.max(minX, Math.min(maxX, p2.x - (p3.x - p1.x) * tension));
    const cp2y = clampY(p2.y - (p3.y - p1.y) * tension);

    d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }

  return d;
}

function formatSec(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0s";
  if (sec < 60) return `${sec.toFixed(1)}s`;
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}m ${s}s`;
}

export function TpsCurveChart({
  series,
  avgTps,
  isRunning,
  t,
  formatTps,
  formatTokens,
  onHoverPoint,
}: TpsCurveChartProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [plotCanvasWidth, setPlotCanvasWidth] = useState(196);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof ResizeObserver !== "function") return;
    const update = () => {
      const w = Math.round(el.getBoundingClientRect().width);
      if (w > 40) setPlotCanvasWidth(w);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const width = plotCanvasWidth;
  const height = 82;
  const padTop = 9;
  const padBottom = 6;
  const padX = 2;
  const plotW = Math.max(20, width - padX * 2);
  const plotH = height - padTop - padBottom;

  const chart = useMemo<ChartGeometry | null>(() => {
    if (!Array.isArray(series) || series.length === 0) return null;

    let peakTps = avgTps || 0;
    for (let i = 0; i < series.length; i++) {
      if (series[i].tps > peakTps) peakTps = series[i].tps;
    }

    const minSec = Math.max(0, series[0].elapsedSec || 0);
    const maxSec = Math.max(minSec + 0.5, series[series.length - 1].elapsedSec || minSec + 0.5);
    const spanSec = Math.max(0.5, maxSec - minSec);
    const yMax = Math.max(10, peakTps * 1.12);
    const baselineY = padTop + plotH;
    const peakY = padTop + (1 - Math.max(0, Math.min(1, peakTps / yMax))) * plotH;

    const coords: ChartCoord[] = series.map((pt, idx) => {
      const ratioX =
        series.length === 1
          ? 0.5
          : spanSec > 0
            ? Math.max(0, Math.min(1, (pt.elapsedSec - minSec) / spanSec))
            : idx / (series.length - 1);
      const ratioY = Math.max(0, Math.min(1, pt.tps / yMax));
      return {
        x: padX + ratioX * plotW,
        y: padTop + (1 - ratioY) * plotH,
        point: pt,
      };
    });

    const linePath = buildSmoothCurvePath(coords, padTop, baselineY, 0.22);
    const first = coords[0];
    const last = coords[coords.length - 1];
    const areaPath = `${linePath} L ${last.x.toFixed(2)} ${baselineY.toFixed(2)} L ${first.x.toFixed(2)} ${baselineY.toFixed(2)} Z`;

    const avgY = avgTps > 0 ? padTop + (1 - Math.max(0, Math.min(1, avgTps / yMax))) * plotH : null;

    return {
      coords,
      linePath,
      areaPath,
      avgY,
      peakY,
      minSec,
      maxSec,
      peakTps,
      baselineY,
    };
  }, [series, avgTps, plotW, plotH]);

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!chart || !wrapRef.current) return;
    const rect = wrapRef.current.getBoundingClientRect();
    if (rect.width <= 0) return;
    const relX = ((e.clientX - rect.left) / rect.width) * width;
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < chart.coords.length; i++) {
      const dist = Math.abs(chart.coords[i].x - relX);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
    setHoverIdx(bestIdx);
    onHoverPoint?.(chart.coords[bestIdx].point);
  };

  const handlePointerLeave = () => {
    setHoverIdx(null);
    onHoverPoint?.(null);
  };

  if (!chart) {
    return null;
  }

  const active = hoverIdx !== null && chart.coords[hoverIdx] ? chart.coords[hoverIdx] : null;
  const activePctX = active ? (active.x / width) * 100 : 0;
  const tooltipSide = activePctX > 52 ? "left" : "right";
  const gradId = isRunning ? "t3p-grad-live" : "t3p-grad-done";

  return (
    <div className="t3p-chart-block">
      <div className="t3p-chart-row">
        <div className="t3p-chart-yaxis t3p-mono" aria-hidden="true">
          <span style={{ top: `${(chart.peakY / height) * 100}%` }}>
            {formatTps(chart.peakTps)}
          </span>
          <span style={{ top: `${(chart.baselineY / height) * 100}%` }}>0</span>
        </div>

        <div
          ref={wrapRef}
          className={`t3p-chart-canvas${isRunning ? " is-live" : ""}`}
          onPointerMove={handlePointerMove}
          onPointerLeave={handlePointerLeave}
        >
          <svg viewBox={`0 0 ${width} ${height}`} className="t3p-chart-svg" aria-hidden="true">
            <defs>
              <linearGradient id="t3p-grad-live" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--t3p-live-accent)" stopOpacity="0.26" />
                <stop offset="100%" stopColor="var(--t3p-live-accent)" stopOpacity="0" />
              </linearGradient>
              <linearGradient id="t3p-grad-done" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--t3p-done-accent)" stopOpacity="0.16" />
                <stop offset="100%" stopColor="var(--t3p-done-accent)" stopOpacity="0" />
              </linearGradient>
            </defs>

            <line
              x1={padX}
              y1={chart.peakY}
              x2={width - padX}
              y2={chart.peakY}
              className="t3p-chart-peak-line"
            />

            {chart.avgY !== null && Math.abs(chart.avgY - chart.peakY) > 10 && (
              <line
                x1={padX}
                y1={chart.avgY}
                x2={width - padX}
                y2={chart.avgY}
                className="t3p-chart-avg-line"
              />
            )}

            <path d={chart.areaPath} fill={`url(#${gradId})`} className="t3p-chart-area" />
            <path d={chart.linePath} className="t3p-chart-line" />

            {active && (
              <line
                x1={active.x}
                y1={padTop - 2}
                x2={active.x}
                y2={chart.baselineY}
                className="t3p-chart-crosshair"
              />
            )}
          </svg>

          {active && (
            <span
              className={`t3p-chart-dot${active.point.phase === "tool" ? " is-tool" : ""}`}
              style={{
                left: `${(active.x / width) * 100}%`,
                top: `${(active.y / height) * 100}%`,
              }}
            />
          )}

          {active && (
            <div className={`t3p-chart-tooltip is-dock-${tooltipSide}`} role="status">
              <span className="t3p-chart-tooltip-tps t3p-mono">
                {active.point.phase === "tool" && active.point.tps <= 0.1
                  ? t("toolWait")
                  : `${formatTps(active.point.tps)} tok/s`}
              </span>
              <span className="t3p-chart-tooltip-meta t3p-mono">
                {formatSec(active.point.elapsedSec)}
                {active.point.cumulativeTokens > 0
                  ? ` · ${formatTokens(active.point.cumulativeTokens)} tok`
                  : ""}
              </span>
            </div>
          )}
        </div>
      </div>

      <div className="t3p-chart-axis t3p-mono">
        <span>{chart.minSec < 0.05 ? "0s" : formatSec(chart.minSec)}</span>
        <span>{formatSec(chart.maxSec)}</span>
      </div>
    </div>
  );
}
