import React, { useState } from "react";
import {
  AlertTriangle,
  Check,
  KeyRound,
  Lock,
  Mic,
  OctagonAlert,
  PowerOff,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";
import type { LotoChecklist, SessionStage } from "../../types";
import type { UiStrings } from "../../i18n/strings";

export interface SafetyRailProps {
  activeMachine: string;
  checklist: LotoChecklist;
  lotoConfirmed: boolean;
  stage: SessionStage;
  escalatedOverlay: boolean;
  stages: SessionStage[];
  ui: UiStrings;
  htmlLang: string;
  errorMsg: string | null;
  warningMsg: string | null;
  textOnlyMode: boolean;
  connected: boolean;
  connecting: boolean;
  needsAccessCode: boolean;
  accessCodeDraft: string;
  onAccessCodeChange: (v: string) => void;
  onSubmitAccessCode: () => void;
  onToggleLoto: (key: keyof LotoChecklist) => void;
  onSelectStage: (st: SessionStage) => void;
  onRetrySession: () => void;
  onRetryMic: () => void;
  onDismissError: () => void;
  onDismissWarning: () => void;
}

export const SafetyRail: React.FC<SafetyRailProps> = ({
  activeMachine,
  checklist,
  lotoConfirmed,
  stage,
  escalatedOverlay,
  stages,
  ui,
  htmlLang,
  errorMsg,
  warningMsg,
  textOnlyMode,
  connected,
  connecting,
  needsAccessCode,
  accessCodeDraft,
  onAccessCodeChange,
  onSubmitAccessCode,
  onToggleLoto,
  onSelectStage,
  onRetrySession,
  onRetryMic,
  onDismissError,
  onDismissWarning,
}) => {
  const [hoveredStep, setHoveredStep] = useState<string | null>(null);
  const completedCount =
    (checklist.estop ? 1 : 0) +
    (checklist.isolatorOff ? 1 : 0) +
    (checklist.lockAndTag ? 1 : 0);

  const lotoItems: Array<{
    key: keyof LotoChecklist;
    label: string;
    Icon: typeof OctagonAlert;
  }> = [
    { key: "estop", label: ui.lotoSteps[0], Icon: OctagonAlert },
    { key: "isolatorOff", label: ui.lotoSteps[1], Icon: PowerOff },
    { key: "lockAndTag", label: ui.lotoSteps[2], Icon: Lock },
  ];

  const activeStageIdx = Math.max(0, stages.indexOf(stage === "ESCALATE" ? "DIAGNOSE" : stage));

  return (
    <div className="sticky top-16 z-30 space-y-2.5 pt-2">
      {/* Main Compact Safety Rail (Always full contrast, never hidden by animations/overlays) */}
      <div
        lang={htmlLang}
        className={`safety-priority-surface rounded-[20px] border px-3.5 py-2.5 shadow-lg ${
          lotoConfirmed ? "border-[#22C55E]/65" : "border-[#F59E0B]/70"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {/* Status & Machine ID */}
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                lotoConfirmed
                  ? "bg-[#22C55E]/15 text-[#22C55E]"
                  : "bg-[#F59E0B]/15 text-[#F59E0B]"
              }`}
            >
              {lotoConfirmed ? (
                <ShieldCheck className="w-5 h-5" />
              ) : (
                <ShieldAlert className="w-5 h-5" />
              )}
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-mono font-semibold text-[var(--calm-text)]">
                  {activeMachine}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-xs font-mono font-bold tabular-nums ${
                    lotoConfirmed
                      ? "bg-[#22C55E]/15 text-[#22C55E] border border-[#22C55E]/40"
                      : "bg-[#F59E0B]/15 text-[#F59E0B] border border-[#F59E0B]/45"
                  }`}
                >
                  {completedCount}/3
                </span>
              </div>
              <p className="text-xs text-[var(--calm-text-secondary)] truncate max-w-[260px] sm:max-w-md">
                {hoveredStep || (lotoConfirmed ? ui.lotoConfirmedBanner : ui.lotoLockedBanner)}
              </p>
            </div>
          </div>

          {/* 3 Glove-Friendly (>= 56px) LOTO Lock Toggles */}
          <div className="flex items-center gap-2" role="group" aria-label={ui.lotoTitle}>
            {lotoItems.map(({ key, label, Icon }, idx) => {
              const checked = checklist[key];
              return (
                <button
                  key={key}
                  type="button"
                  role="checkbox"
                  aria-checked={checked}
                  aria-label={label}
                  title={label}
                  onMouseEnter={() => setHoveredStep(label)}
                  onMouseLeave={() => setHoveredStep(null)}
                  onFocus={() => setHoveredStep(label)}
                  onBlur={() => setHoveredStep(null)}
                  onClick={() => {
                    setHoveredStep(label);
                    onToggleLoto(key);
                  }}
                  className={`calm-btn min-h-[56px] min-w-[56px] px-3 rounded-2xl border inline-flex items-center justify-center gap-1.5 text-xs font-medium ${
                    checked
                      ? "border-[#22C55E] bg-[#22C55E]/18 text-[#22C55E]"
                      : "border-[#F59E0B]/55 bg-[var(--calm-chip-bg)] text-[var(--calm-text)] hover:border-[#F59E0B]"
                  }`}
                >
                  {checked ? (
                    <Check className="w-4 h-4 stroke-[2.5] shrink-0" />
                  ) : (
                    <Icon className="w-4 h-4 text-[#F59E0B] shrink-0" />
                  )}
                  <span className="font-mono font-semibold">{idx + 1}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Thin Workflow Stage Stepper (DIAGNOSE -> FIX -> CLOSEOUT -> DEBRIEF) */}
        <div className="mt-2.5 pt-2.5 border-t border-[var(--calm-border)] flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {stages.map((st, idx) => {
            const isCurrent = stage === st;
            const isDone = idx < activeStageIdx;
            const locked = !lotoConfirmed && (st === "FIX" || st === "CLOSEOUT" || st === "DEBRIEF");
            return (
              <React.Fragment key={st}>
                <button
                  type="button"
                  disabled={locked}
                  onClick={() => onSelectStage(st)}
                  title={locked ? ui.lotoLockedBanner : st}
                  className={`calm-btn min-h-[40px] px-3 py-1 rounded-full border text-[11px] font-mono inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                    locked
                      ? "opacity-55 cursor-not-allowed border-[var(--calm-border)] text-[var(--calm-text-muted)]"
                      : isCurrent
                      ? "border-[#22D3EE] bg-[#22D3EE]/14 text-[#22D3EE] font-semibold"
                      : isDone
                      ? "border-[#22C55E]/40 bg-[#22C55E]/10 text-[#22C55E]"
                      : "border-[var(--calm-border)] bg-[var(--calm-chip-bg)] text-[var(--calm-text-secondary)] hover:text-[var(--calm-text)]"
                  }`}
                >
                  {locked ? (
                    <Lock className="w-3 h-3 text-[#F59E0B]" />
                  ) : isDone ? (
                    <Check className="w-3 h-3" />
                  ) : null}
                  <span>{st}</span>
                </button>
                {idx < stages.length - 1 && (
                  <span className="text-[var(--calm-text-muted)] text-xs select-none" aria-hidden="true">
                    →
                  </span>
                )}
              </React.Fragment>
            );
          })}

          {escalatedOverlay && (
            <span className="ml-auto px-2.5 py-1 rounded-full border border-[#EF4444]/60 bg-[#EF4444]/18 text-[#EF4444] text-[11px] font-mono font-bold shrink-0">
              ESCALATE
            </span>
          )}
        </div>
      </div>

      {/* High-Contrast Safety / Refusal / Mic / Access Banners (ALWAYS on top) */}
      <div aria-live="polite" className="space-y-2">
        {needsAccessCode && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onSubmitAccessCode();
            }}
            className="safety-priority-surface rounded-[20px] p-3.5 border border-[#F59E0B] flex flex-wrap items-center gap-3"
          >
            <KeyRound className="w-5 h-5 text-[#F59E0B] shrink-0" />
            <input
              type="password"
              value={accessCodeDraft}
              onChange={(e) => onAccessCodeChange(e.target.value)}
              placeholder="DEMO_ACCESS_CODE"
              aria-label="DEMO_ACCESS_CODE"
              className="flex-1 min-w-[160px] min-h-[56px] px-3.5 rounded-2xl border border-[var(--calm-border-strong)] bg-[var(--calm-input-bg)] text-sm font-mono text-[var(--calm-text)]"
            />
            <button
              type="submit"
              className="calm-btn min-h-[56px] px-5 rounded-2xl bg-[#22D3EE] text-[#0B0D10] text-sm font-semibold"
            >
              {ui.sendBtn}
            </button>
          </form>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="safety-priority-surface rounded-[20px] px-4 py-3 border-2 border-[#EF4444] flex flex-wrap items-center justify-between gap-3 text-sm"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <AlertTriangle className="w-5 h-5 text-[#EF4444] shrink-0" />
              <span className="font-semibold text-[var(--calm-text)] break-words">{errorMsg}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onRetrySession}
                className="calm-btn min-h-[56px] px-4 rounded-2xl bg-[#EF4444] text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <RefreshCw className="w-4 h-4" />
                <span>{ui.retryMic}</span>
              </button>
              <button
                type="button"
                onClick={onDismissError}
                aria-label="Dismiss"
                className="calm-btn min-h-[56px] min-w-[56px] rounded-2xl border border-[var(--calm-border)] flex items-center justify-center text-[var(--calm-text-secondary)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {warningMsg && (
          <div
            role="alert"
            className="safety-priority-surface rounded-[20px] px-4 py-3 border-2 border-[#F59E0B] flex flex-wrap items-center justify-between gap-3 text-sm"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <ShieldAlert className="w-5 h-5 text-[#F59E0B] shrink-0" />
              <span className="font-semibold text-[var(--calm-text)] break-words">{warningMsg}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {textOnlyMode && (
                <button
                  type="button"
                  onClick={() => {
                    if (connected || connecting) onRetryMic();
                    else onRetrySession();
                  }}
                  className="calm-btn min-h-[56px] px-4 rounded-2xl bg-[#F59E0B] text-[#0B0D10] text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Mic className="w-4 h-4" />
                  <span>{ui.retryMic}</span>
                </button>
              )}
              <button
                type="button"
                onClick={onDismissWarning}
                aria-label="Dismiss"
                className="calm-btn min-h-[56px] min-w-[56px] rounded-2xl border border-[var(--calm-border)] flex items-center justify-center text-[var(--calm-text-secondary)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
