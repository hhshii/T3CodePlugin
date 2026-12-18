import type { ReactNode } from "react";
import type { SessionMetrics, TranslatorFn, TpsEngineApi } from "../core/types.ts";
import type { MessageKey } from "./i18n.ts";

export interface SessionDetailsProps {
  session: SessionMetrics | null;
  t: TranslatorFn<MessageKey>;
  engine: TpsEngineApi;
}

const fmtCost = ({ amount, currency }: NonNullable<SessionMetrics["cost"]>) => {
  const v = amount.toFixed(amount > 0 && amount < 0.01 ? 4 : 2);
  return currency.toUpperCase() === "USD" ? `$${v}` : `${v} ${currency}`;
};
const join = (xs: Array<string | false | null | undefined>) => xs.filter(Boolean).join(" · ");
const BAR_ARIA = { role: "progressbar", "aria-valuemin": 0, "aria-valuemax": 100 };

export const hasSessionDetails = (s: SessionMetrics | null): boolean =>
  Boolean(
    s &&
    (s.contextUsedTokens !== null ||
      s.cost !== null ||
      (s.durationMs ?? 0) > 0 ||
      s.totalTokens + s.inputTokens + s.outputTokens + s.turns + (s.toolUses ?? 0) + s.otherTokens >
        0),
  );

export function SessionDetails({ session: s, t, engine }: SessionDetailsProps) {
  if (!s || !hasSessionDetails(s)) return null;
  const f = engine.formatTokens;
  const {
    contextUsedTokens: cu,
    contextMaxTokens: cm,
    contextAutoCompactTokens: ca,
    contextUsedPercent: cp,
  } = s;
  const pct = cp !== null ? Math.round(Math.max(0, Math.min(100, cp))) : null;
  const auto = cm !== null && ca !== null && ca > 0 && ca < cm ? (ca / cm) * 100 : null;
  const tone = pct === null ? "" : pct >= 90 ? " is-danger" : pct >= 80 ? " is-warn" : "";
  const tip = auto !== null && ca !== null ? t("sessionAutoCompact", { tokens: f(ca) }) : undefined;
  const barCls = `t3p-session-bar${tone}`;
  const barProps = {
    ...BAR_ARIA,
    "aria-valuenow": pct ?? 0,
    "aria-label": t("sessionContext"),
    title: tip,
  };
  const bar = cm !== null && pct !== null && (
    <div className={barCls} {...barProps}>
      <div className="t3p-session-bar-track">
        <span className="t3p-session-bar-fill" style={{ width: `${pct}%` }} />
      </div>
      {auto !== null && (
        <span className="t3p-session-bar-tick" style={{ left: `${auto}%` }} aria-hidden="true" />
      )}
    </div>
  );
  const rows: Array<{ label: string; main?: string; sub?: string; extra?: ReactNode }> = [];
  const add = (key: MessageKey, main?: string, sub?: string, extra?: ReactNode) =>
    rows.push({ label: t(key), main, sub, extra });
  if (cu !== null) {
    const val = cm !== null ? `${f(cu)} / ${f(cm)}` : f(cu);
    add("sessionContext", `${val}${pct !== null ? ` · ${pct}%` : ""}`, undefined, bar);
  }
  if (s.totalTokens > 0 || s.inputTokens > 0 || s.outputTokens > 0) {
    const sub = join([
      s.inputTokens > 0 && t("sessionInput", { tokens: f(s.inputTokens) }),
      s.outputTokens > 0 && t("sessionOutput", { tokens: f(s.outputTokens) }),
      s.reasoningTokens > 0 && t("sessionReasoning", { tokens: f(s.reasoningTokens) }),
    ]);
    add("sessionTokens", t("sessionTotal", { tokens: f(s.totalTokens) }), sub);
  }
  if (s.inputTokens > 0 || s.cachedInputTokens > 0 || s.cacheCreationTokens > 0) {
    const hit = s.cacheHitRate !== null;
    const read = t("sessionCacheRead", { tokens: f(s.cachedInputTokens) });
    const main = hit ? t("sessionCached", { rate: Math.round(s.cacheHitRate! * 100) }) : read;
    const write =
      s.cacheCreationTokens > 0 && t("sessionCacheWrite", { tokens: f(s.cacheCreationTokens) });
    add("sessionCache", main, join([hit && read, write]));
  }
  const actMain = join([
    s.turns > 0 && t("sessionTurns", { turns: s.turns }),
    (s.toolUses ?? 0) > 0 && t("sessionTools", { tools: s.toolUses ?? 0 }),
  ]);
  const actSub = join([
    s.otherTokens > 0 && t("sessionOther", { tokens: f(s.otherTokens) }),
    (s.durationMs ?? 0) > 0 && engine.formatDuration(s.durationMs!),
    s.cost && fmtCost(s.cost),
  ]);
  if (actMain || actSub) add("sessionActivity", actMain || undefined, actSub);
  if (!rows.length) return null;
  return (
    <section className="t3p-session" aria-label={t("sessionTitle")}>
      <div className="t3p-session-head">
        <span className="t3p-session-title">{t("sessionTitle")}</span>
        {s.isPartial && <span className="t3p-pill-tag is-est">{t("sessionPartial")}</span>}
      </div>
      <div className="t3p-session-grid">
        {rows.map((r) => (
          <div key={r.label} className="t3p-session-row">
            <span className="t3p-session-label">{r.label}</span>
            <div className="t3p-session-value">
              {r.main && <span className="t3p-session-main t3p-mono">{r.main}</span>}
              {r.sub && <span className="t3p-session-sub t3p-mono">{r.sub}</span>}
              {r.extra}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
