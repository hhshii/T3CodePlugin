import React, { useEffect, useState } from "react";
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
  const [draftMode, setDraftMode] = useState(hudMode);
  const [draftLocale, setDraftLocale] = useState(localePref);

  // Reset draft values whenever the popover opens or external prefs change while closed
  useEffect(() => {
    if (open) {
      setDraftMode(hudMode);
      setDraftLocale(localePref);
    }
  }, [open, hudMode, localePref]);

  const hasChanges = draftMode !== hudMode || draftLocale !== localePref;

  const handleSave = () => {
    if (draftLocale !== localePref) {
      onSelectLocale(draftLocale);
    }
    if (draftMode !== hudMode) {
      onSelectHudMode(draftMode);
    }
    onOpenChange?.(false);
  };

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
            <div className="t3p-row-between">
              <label className="t3p-field-label" htmlFor="t3p-mode-select">
                {t("displayMode")}
              </label>
              <select
                id="t3p-mode-select"
                className="t3p-select"
                value={draftMode}
                onChange={(e) => setDraftMode(e.target.value)}
              >
                <option value="thread-details">{t("modeThreadDetails")}</option>
                <option value="model-inline">{t("modeModelInline")}</option>
              </select>
            </div>
            <p className="t3p-field-hint">
              {draftMode === "model-inline"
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
              value={draftLocale}
              onChange={(e) => setDraftLocale(e.target.value)}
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
            <span className="t3p-shortcut-note">{t("shortcutHint")}</span>
            <div className="t3p-footer-actions">
              <button
                type="button"
                className="t3p-save-btn"
                disabled={!hasChanges}
                onClick={handleSave}
              >
                {t("save")}
              </button>
            </div>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
