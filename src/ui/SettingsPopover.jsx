import React from "react";
import * as Popover from "@radix-ui/react-popover";
import { Settings2, Trash2 } from "lucide-react";
import { LOCALE_OPTIONS } from "./i18n.js";

export function SettingsPopover({
  open,
  onOpenChange,
  trigger,
  side = "left",
  align = "end",
  hudMode,
  onSelectHudMode,
  localePref,
  detectedLocale,
  onSelectLocale,
  leaderboard,
  onClearHistory,
  t,
  formatTps,
  formatTtft,
}) {
  return (
    <Popover.Root open={open} onOpenChange={onOpenChange}>
      {trigger && <Popover.Trigger asChild>{trigger}</Popover.Trigger>}
      <Popover.Portal>
        <Popover.Content
          side={side}
          align={align}
          sideOffset={8}
          collisionPadding={12}
          className="t3p-popover"
          onOpenAutoFocus={(e) => e.preventDefault()}
        >
          <div className="t3p-popover-header">
            <div className="t3p-popover-title-row">
              <Settings2 className="t3p-icon-sm" />
              <span className="t3p-popover-title">{t("settings")}</span>
            </div>
            <span className="t3p-popover-sub">{t("settingsDesc")}</span>
          </div>

          <div className="t3p-popover-section">
            <div className="t3p-field-label">{t("displayMode")}</div>
            <div className="t3p-segmented" role="radiogroup" aria-label={t("displayMode")}>
              <span
                className="t3p-segmented-thumb"
                style={{
                  transform:
                    hudMode === "model-inline"
                      ? "translate3d(100%, 0, 0)"
                      : "translate3d(0%, 0, 0)",
                }}
                aria-hidden="true"
              />
              <button
                type="button"
                role="radio"
                aria-checked={hudMode === "thread-details"}
                className={`t3p-segmented-btn${hudMode === "thread-details" ? " is-active" : ""}`}
                onClick={() => onSelectHudMode("thread-details")}
              >
                {t("modeThreadDetails")}
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={hudMode === "model-inline"}
                className={`t3p-segmented-btn${hudMode === "model-inline" ? " is-active" : ""}`}
                onClick={() => onSelectHudMode("model-inline")}
              >
                {t("modeModelInline")}
              </button>
            </div>
            <p className="t3p-field-hint">
              {hudMode === "model-inline"
                ? t("modeModelInlineHint")
                : t("modeThreadDetailsHint")}
            </p>
          </div>

          <div className="t3p-popover-section t3p-row-between">
            <label className="t3p-field-label" htmlFor="t3p-locale-select">
              {t("language")}
            </label>
            <select
              id="t3p-locale-select"
              className="t3p-select"
              value={localePref}
              onChange={(e) => onSelectLocale(e.target.value)}
            >
              {LOCALE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.labelKey ? t(opt.labelKey, { locale: detectedLocale }) : opt.label}
                </option>
              ))}
            </select>
          </div>

          {leaderboard && leaderboard.length > 0 && (
            <div className="t3p-popover-section">
              <div className="t3p-row-between t3p-section-head">
                <span className="t3p-field-label">{t("modelHistory")}</span>
                <button
                  type="button"
                  className="t3p-ghost-btn"
                  onClick={onClearHistory}
                  title={t("clear")}
                >
                  <Trash2 className="t3p-icon-xs" />
                  <span>{t("clear")}</span>
                </button>
              </div>
              <div className="t3p-history-list">
                {leaderboard.slice(0, 4).map((item) => (
                  <div key={item.model} className="t3p-history-row">
                    <div className="t3p-history-left">
                      <span className="t3p-history-model" title={item.model}>
                        {item.model}
                      </span>
                      <span className="t3p-history-meta t3p-mono">
                        {item.avgTtftMs !== null
                          ? t("turnsMeta", {
                              turns: item.turns,
                              ttft: formatTtft(item.avgTtftMs),
                            })
                          : t("turnsMetaNoTtft", { turns: item.turns })}
                      </span>
                    </div>
                    <span className="t3p-history-tps t3p-mono">
                      {formatTps(item.avgTps)} tok/s
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="t3p-popover-footer">
            <span>{t("shortcutHint")}</span>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
