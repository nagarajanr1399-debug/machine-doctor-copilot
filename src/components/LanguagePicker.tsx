import React from "react";
import { Check, Languages, Sparkles } from "lucide-react";
import {
  LanguageCode,
  LanguagePreference,
  SUPPORTED_LANGUAGES,
} from "../i18n/languages";

interface ListProps {
  value: LanguagePreference;
  detectedAutoLang?: LanguageCode | null;
  onSelect: (lang: LanguagePreference) => void;
  compact?: boolean;
}

export const LanguageOptionsList: React.FC<ListProps> = ({
  value,
  detectedAutoLang,
  onSelect,
  compact = false,
}) => {
  const isAuto = value === "auto";
  const detectedMeta = detectedAutoLang
    ? SUPPORTED_LANGUAGES.find((l) => l.code === detectedAutoLang)
    : null;

  return (
    <div className="space-y-1.5">
      {/* Auto Option */}
      <button
        type="button"
        onClick={() => onSelect("auto")}
        aria-pressed={isAuto}
        className={`w-full ${
          compact ? "min-h-[44px] px-3 py-2" : "min-h-[50px] px-3.5 py-2.5"
        } rounded-xl border text-left flex items-center justify-between gap-2 transition-colors ${
          isAuto
            ? "border-[#22D3EE] bg-[#22D3EE]/15 text-[var(--hud-text)]"
            : "border-[var(--hud-border)] bg-[var(--hud-surface-subtle)] hover:border-[#22D3EE]/45"
        }`}
      >
        <div className="min-w-0 flex items-center gap-2.5">
          <Sparkles className="w-4 h-4 text-[#22D3EE] shrink-0" />
          <div className="min-w-0">
            <div className="text-sm font-semibold flex items-center gap-2">
              <span>Auto</span>
              {isAuto && detectedMeta && (
                <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-[#22D3EE]/20 text-[#22D3EE]">
                  Detected: {detectedMeta.englishName}
                </span>
              )}
            </div>
            <div className="text-[11px] text-[var(--hud-text-muted)] truncate">
              Mirror technician spoken or typed script
            </div>
          </div>
        </div>
        {isAuto && <Check className="w-4 h-4 text-[#22D3EE] shrink-0" />}
      </button>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
        {SUPPORTED_LANGUAGES.map((lang) => {
          const active = value === lang.code;
          return (
            <button
              key={lang.code}
              type="button"
              onClick={() => onSelect(lang.code)}
              aria-pressed={active}
              className={`w-full ${
                compact ? "min-h-[46px] px-3 py-2" : "min-h-[52px] px-3.5 py-2.5"
              } rounded-xl border text-left flex items-center justify-between gap-2 transition-colors ${
                active
                  ? "border-[#A78BFA] bg-[#A78BFA]/18 text-[var(--hud-text)]"
                  : "border-[var(--hud-border)] bg-[var(--hud-surface-subtle)] hover:border-[#A78BFA]/45"
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span lang={lang.htmlLang} className="text-sm font-bold leading-tight">
                    {lang.nativeLabel}
                  </span>
                  <span className="text-[11px] text-[var(--hud-text-muted)]">
                    {lang.englishName}
                  </span>
                </div>
                <div className="mt-0.5 flex items-center gap-1.5">
                  <span
                    className={`inline-block text-[10px] font-mono px-1.5 py-0.2 rounded ${
                      lang.tier === "beta"
                        ? "bg-[#F59E0B]/18 text-[#F59E0B] border border-[#F59E0B]/40"
                        : lang.tier === "core"
                        ? "bg-[#22C55E]/15 text-[#22C55E]"
                        : "bg-[#22D3EE]/15 text-[#22D3EE]"
                    }`}
                  >
                    {lang.betaWarning || lang.tierLabel}
                  </span>
                </div>
              </div>
              {active && <Check className="w-4 h-4 text-[#A78BFA] shrink-0" />}
            </button>
          );
        })}
      </div>
    </div>
  );
};

interface PickerButtonProps {
  value: LanguagePreference;
  detectedAutoLang: LanguageCode | null;
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  onSelect: (lang: LanguagePreference) => void;
}

export const HeaderLanguagePicker: React.FC<PickerButtonProps> = ({
  value,
  detectedAutoLang,
  open,
  onToggle,
  onClose,
  onSelect,
}) => {
  const displayMeta =
    value === "auto"
      ? detectedAutoLang
        ? SUPPORTED_LANGUAGES.find((l) => l.code === detectedAutoLang)
        : null
      : SUPPORTED_LANGUAGES.find((l) => l.code === value);

  const buttonLabel =
    value === "auto"
      ? displayMeta
        ? `Auto · ${displayMeta.nativeLabel}`
        : "Auto"
      : displayMeta?.nativeLabel || "Tanglish";

  return (
    <div className="relative">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label="Choose technician language"
        className="hud-btn min-h-[38px] px-2.5 sm:px-3 py-1.5 rounded-xl border border-[#A78BFA]/55 bg-[#A78BFA]/15 text-[var(--hud-text)] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
      >
        <Languages className="w-3.5 h-3.5 text-[#A78BFA] shrink-0" />
        <span lang={displayMeta?.htmlLang || "en"}>{buttonLabel}</span>
        <span aria-hidden="true" className="text-[10px] opacity-80">
          ▾
        </span>
      </button>

      {open && (
        <>
          {/* Mobile backdrop + Bottom Sheet (<768px) */}
          <div
            className="md:hidden fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end"
            onClick={onClose}
            role="dialog"
            aria-modal="true"
            aria-label="Choose language"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-h-[82vh] overflow-y-auto rounded-t-3xl border-t border-[var(--hud-border-strong)] bg-[var(--hud-bg-elevated)] p-4 pb-7 space-y-3 shadow-2xl"
            >
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--hud-border)]">
                <div>
                  <h2 className="text-sm font-bold">Select Technician Language</h2>
                  <p className="text-[11px] text-[var(--hud-text-muted)]">
                    Voice, quick chips &amp; safety guard adapt immediately
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[36px] px-3 rounded-lg border border-[var(--hud-border)] text-xs font-medium"
                >
                  Done
                </button>
              </div>
              <LanguageOptionsList
                value={value}
                detectedAutoLang={detectedAutoLang}
                onSelect={(lang) => {
                  onSelect(lang);
                  onClose();
                }}
              />
            </div>
          </div>

          {/* Desktop Popover (>=768px) */}
          <div
            role="dialog"
            aria-label="Choose language"
            className="hidden md:block absolute right-0 mt-2 w-[430px] max-h-[78vh] overflow-y-auto thin-scrollbar rounded-2xl border border-[var(--hud-border-strong)] bg-[var(--hud-bg-elevated)] p-3.5 space-y-2.5 shadow-2xl z-50"
          >
            <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[var(--hud-border)]">
              <span className="text-xs font-bold">Technician Language (10 modes + Auto)</span>
              <span className="text-[11px] font-mono text-[var(--hud-text-muted)]">
                Records stay EN
              </span>
            </div>
            <LanguageOptionsList
              compact
              value={value}
              detectedAutoLang={detectedAutoLang}
              onSelect={(lang) => {
                onSelect(lang);
                onClose();
              }}
            />
          </div>
        </>
      )}
    </div>
  );
};
