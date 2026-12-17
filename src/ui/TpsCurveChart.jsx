import React, { useMemo, useRef, useState } from "react";

/**
 * Builds a monotone cubic Hermite spline path so the TPS curve is smooth
 * without ever overshooting below 0 or inventing false peaks.
 */
function buildMonotonePath(coords) {
  const n = coords.length;
  if (n === 0) return "";
  if (n === 1) return `M ${coords[0].x.toFixed(2)} ${coords[0].y.toFixed(2)}`;
  if (n === 2) {
    return `M ${coords[0].x.toFixed(2)} ${coords[0].y.toFixed(2)} L ${coords[1].x.toFixed(2)} ${coords[1].y.toFixed(2)}`;
  }

  const dx = new Array(n - 1);
  const dy = new Array(n - 1);
  const slope = new Array(n - 1);
  for (let i = 0; i < n - 1; i++) {
    dx[i] = Math.max(0.001, coords[i + 1].x - coords[i].x);
    dy[i] = coords[i + 1].y - coords[i].y;
    slope[i] = dy[i] / dx[i];
  }

  const tangents = new Array(n);
  tangents[0] = slope[0];
  tangents[n - 1] = slope[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (slope[i - 1] * slope[i] <= 0) {
      tangents[i] = 0;
    } else {
      const w1 = 2 * dx[i] + dx[i - 1];
      const w2 = dx[i] + 2 * dx[i - 1];
      tangents[i] = (w1 + w2) / (w1 / slope[i - 1] + w2 / slope[i]);
    }
  }

  let d = `M ${coords[0].x.toFixed(2)} ${coords[0].y.toFixed(2)}`;
  for (let i = 0; i < n - 1; i++) {
    const p0 = coords[i];
    const p1 = coords[i + 1];
    const h = dx[i] / 3;
    const cp1x = p0.x + h;
    const cp1y = p0.y + tangents[i] * h;
    const cp2x = p1.x - h;
    const cp2y = p1.y - tangents[i + 1] * h;
    d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`;
  }
  return d;
}

function formatSec(sec) {
  if (!Number.isFinite(sec) || sec < 0) return "0s";
  if (sec < 60) return `${sec.toFixed(1)}s`;
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}m ${s}s`;
}

export function TpsCurveChart({ series, avgTps, isRunning, t, formatTps, formatTokens, onHoverPoint }) {
  const wrapRef = useRef(null);
  const [hoverIdx, setHoverIdx] = useState(null);

  const width = 260;
  const height = 78;
  const padTop = 8;
  const padBottom = 6;
  const padX = 3;
  const plotW = width - padX * 2;
  const plotH = height - padTop - padBottom;

  const chart = useMemo(() => {
    if (!Array.isArray(series) || series.length === 0) return null;
    const maxSec = Math.max(0.5, series[series.length - 1].elapsedSec || 0.5);
    let peakTps = avgTps || 0;
    for (let i = 0; i < series.length; i++) {
      if (series[i].tps > peakTps) peakTps = series[i].tps;
    }
    const yMax = Math.max(10, peakTps * 1.16);

    const coords = series.map((pt, idx) => {
      const ratioX =
        series.length === 1
          ? 0.5
          : maxSec > 0
            ? Math.max(0, Math.min(1, pt.elapsedSec / maxSec))
            : idx / (series.length - 1);
      const ratioY = Math.max(0, Math.min(1, pt.tps / yMax));
      return {
        x: padX + ratioX * plotW,
        y: padTop + (1 - ratioY) * plotH,
        point: pt,
      };
    });

    const linePath = buildMonotonePath(coords);
    const baselineY = padTop + plotH;
    const first = coords[0];
    const last = coords[coords.length - 1];
    const areaPath = `${linePath} L ${last.x.toFixed(2)} ${baselineY.toFixed(2)} L ${first.x.toFixed(2)} ${baselineY.toFixed(2)} Z`;

    const avgY =
      avgTps > 0 ? padTop + (1 - Math.max(0, Math.min(1, avgTps / yMax))) * plotH : null;

    return {
      coords,
      linePath,
      areaPath,
      avgY,
      maxSec,
      peakTps,
      baselineY,
    };
  }, [series, avgTps]);

  const handlePointerMove = (e) => {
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
    return (
      <div className="t3p-chart-empty" aria-label={t("emptyCurve")}>
        <svg viewBox={`0 0 ${width} ${height}`} className="t3p-chart-svg" preserveAspectRatio="none">
          <line
            x1={padX}
            y1={padTop + plotH - 6}
            x2={width - padX}
            y2={padTop + plotH - 6}
            className="t3p-chart-idle-line"
          />
        </svg>
        <span className="t3p-chart-empty-label">{t("emptyCurve")}</span>
      </div>
    );
  }

  const active = hoverIdx !== null && chart.coords[hoverIdx] ? chart.coords[hoverIdx] : null;
  const activePctX = active ? (active.x / width) * 100 : 0;
  // Place tooltip on the opposite half inside the chart canvas so it never clips or covers the header
  const tooltipSide = activePctX > 52 ? "left" : "right";
  const gradId = isRunning ? "t3p-grad-live" : "t3p-grad-done";

  return (
    <div className="t3p-chart-block">
      <div
        ref={wrapRef}
        className={`t3p-chart-canvas${isRunning ? " is-live" : ""}`}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
      >
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="t3p-chart-svg"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="t3p-grad-live" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--t3p-live-accent)" stopOpacity="0.26" />
              <stop offset="100%" stopColor="var(--t3p-live-accent)" stopOpacity="0.01" />
            </linearGradient>
            <linearGradient id="t3p-grad-done" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--t3p-done-accent)" stopOpacity="0.18" />
              <stop offset="100%" stopColor="var(--t3p-done-accent)" stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {chart.avgY !== null && (
            <line
              x1={padX}
              y1={chart.avgY}
              x2={width - padX}
              y2={chart.avgY}
              className="t3p-chart-avg-line"
            />
          )}

          <path d={chart.areaPath} fill={`url(#${gradId})`} className="t3p-chart-area" />
          <path d={chart.linePath} className="t3p-chart-line" vectorEffect="non-scaling-stroke" />

          {active && (
            <line
              x1={active.x}
              y1={padTop - 2}
              x2={active.x}
              y2={chart.baselineY}
              className="t3p-chart-crosshair"
              vectorEffect="non-scaling-stroke"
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

      <div className="t3p-chart-axis t3p-mono">
        <span>0s</span>
        <span>{t("peakLabel", { tps: formatTps(chart.peakTps) })}</span>
        <span>{formatSec(chart.maxSec)}</span>
      </div>
    </div>
  );
}
