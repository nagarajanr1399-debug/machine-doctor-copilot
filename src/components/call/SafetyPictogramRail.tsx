import React from "react";
import {
  AlertTriangle,
  BookOpen,
  Check,
  ClipboardCheck,
  KeyRound,
  Lock,
  Mic,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Wrench,
  X,
} from "lucide-react";
import type { UiStrings } from "../../i18n/strings";
import type { LotoChecklist, SessionStage } from "../../types";

export interface SafetyPictogramRailProps {
  activeMachine: string;
  checklist: LotoChecklist;
  lotoConfirmed: boolean;
  safetyBlocked: boolean;
  stage: SessionStage;
  escalatedOverlay: boolean;
  stages: SessionStage[];
  ui: UiStrings;
  htmlLang: string;
  errorMsg: string | null;
  warningMsg: string | null;
  reconnectLabel: string | null;
  textOnlyMode: boolean;
  connected: boolean;
  connecting: boolean;
  needsAccessCode: boolean;
  accessCodeDraft: string;
  onAccessCodeChange: (v: string) => void;
  onSubmitAccessCode: () => void;
  onToggleLoto: (key: keyof LotoChecklist) => void;
  onSelectStage: (stage: SessionStage) => void;
  onRetrySession: () => void;
  onRetryMic: () => void;
  onDismissError: () => void;
  onDismissWarning: () => void;
}

function EstopPictogram({ checked }: { checked: boolean }) {
  return (
    <svg viewBox="0 0 40 40" className="w-8 h-8 shrink-0" aria-hidden="true">
      <rect
        x="3"
        y="3"
        width="34"
        height="34"
        rx="8"
        fill={checked ? "#14532D" : "#FACC15"}
        stroke={checked ? "#22C55E" : "#CA8A04"}
        strokeWidth="2.4"
      />
      <circle cx="20" cy="20" r="11" fill={checked ? "#22C55E" : "#DC2626"} />
      <circle cx="20" cy="20" r="7.2" fill={checked ? "#4ADE80" : "#EF4444"} />
      {checked ? (
        <path
          d="M 15.5 20.5 L 18.8 23.8 L 25 16.5"
          fill="none"
          stroke="#052E16"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : (
        <circle cx="17.5" cy="17.5" r="2.2" fill="#FCA5A5" fillOpacity="0.8" />
      )}
    </svg>
  );
}

function IsolatorPictogram({ checked }: { checked: boolean }) {
  return (
    <svg viewBox="0 0 40 40" className="w-8 h-8 shrink-0" aria-hidden="true">
      <rect
        x="4"
        y="4"
        width="32"
        height="32"
        rx="7"
        fill={checked ? "#14532D" : "#1E293B"}
        stroke={checked ? "#22C55E" : "#F59E0B"}
        strokeWidth="2.4"
      />
      <circle
        cx="20"
        cy="20"
        r="10"
        fill="none"
        stroke={checked ? "#4ADE80" : "#94A3B8"}
        strokeWidth="2"
      />
      {/* Rotary switch handle: vertical when ON, horizontal OFF when checked */}
      <rect
        x={checked ? "11" : "17.5"}
        y={checked ? "17.5" : "11"}
        width={checked ? "18" : "5"}
        height={checked ? "5" : "18"}
        rx="2.5"
        fill={checked ? "#22C55E" : "#EF4444"}
      />
      <circle cx="20" cy="20" r="2.2" fill="#F8FAFC" />
    </svg>
  );
}

function PadlockTagPictogram({ checked }: { checked: boolean }) {
  return (
    <svg viewBox="0 0 40 40" className="w-8 h-8 shrink-0" aria-hidden="true">
      {/* Shackle */}
      <path
        d="M 12 18 V 12 A 6 6 0 0 1 24 12 V 18"
        fill="none"
        stroke={checked ? "#4ADE80" : "#CBD5E1"}
        strokeWidth="3"
        strokeLinecap="round"
      />
      {/* Padlock Body */}
      <rect
        x="9"
        y="17"
        width="18"
        height="16"
        rx="4"
        fill={checked ? "#22C55E" : "#F59E0B"}
        stroke={checked ? "#14532D" : "#78350F"}
        strokeWidth="2"
      />
      {checked ? (
        <path
          d="M 14 25 L 17 28 L 23 22"
          fill="none"
          stroke="#052E16"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : (
        <circle cx="18" cy="24.5" r="2.3" fill="#0F172A" />
      )}
      {/* Danger Tag attached */}
      <polygon
        points="27,19 35,19 37,23 35,34 27,34"
        fill={checked ? "#15803D" : "#DC2626"}
        stroke="#FFFFFF"
        strokeWidth="1.4"
      />
      <line x1="29.5" y1="25" x2="34.5" y2="25" stroke="#FFFFFF" strokeWidth="1.8" />
      <line x1="29.5" y1="29" x2="33.5" y2="29" stroke="#FFFFFF" strokeWidth="1.8" />
    </svg>
  );
}

const STAGE_ICONS: Record<SessionStage, typeof Search> = {
  DIAGNOSE: Search,
  FIX: Wrench,
  CLOSEOUT: ClipboardCheck,
  DEBRIEF: BookOpen,
  ESCALATE: AlertTriangle,
};

export const SafetyPictogramRail: React.FC<SafetyPictogramRailProps> = ({
  activeMachine,
  checklist,
  lotoConfirmed,
  safetyBlocked,
  stage,
  escalatedOverlay,
  stages,
  ui,
  htmlLang,
  errorMsg,
  warningMsg,
  reconnectLabel,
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
  const completedCount =
    (checklist.estop ? 1 : 0) +
    (checklist.isolatorOff ? 1 : 0) +
    (checklist.lockAndTag ? 1 : 0);

  const lotoItems: Array<{
    key: keyof LotoChecklist;
    label: string;
    checked: boolean;
    renderIcon: (c: boolean) => React.ReactNode;
  }> = [
    {
      key: "estop",
      label: ui.lotoSteps[0],
      checked: checklist.estop,
      renderIcon: (c) => <EstopPictogram checked={c} />,
    },
    {
      key: "isolatorOff",
      label: ui.lotoSteps[1],
      checked: checklist.isolatorOff,
      renderIcon: (c) => <IsolatorPictogram checked={c} />,
    },
    {
      key: "lockAndTag",
      label: ui.lotoSteps[2],
      checked: checklist.lockAndTag,
      renderIcon: (c) => <PadlockTagPictogram checked={c} />,
    },
  ];

  const borderTone =
    safetyBlocked || errorMsg
      ? "border-[#EF4444]"
      : lotoConfirmed
      ? "border-[#22C55E]"
      : "border-[#F59E0B]";

  return (
    <section
      aria-label="Safety LOTO controls"
      className={`safety-priority-surface sticky top-16 z-30 rounded-[22px] border-2 ${borderTone} p-2.5 sm:p-3.5 space-y-2.5`}
    >
      {/* Top Row: Machine ID + LOTO 0/3-3/3 + Icon Workflow Stepper */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              safetyBlocked
                ? "bg-[#EF4444] text-white"
                : lotoConfirmed
                ? "bg-[#22C55E] text-[#052E16]"
                : "bg-[#F59E0B] text-[#0B0D10]"
            }`}
          >
            {lotoConfirmed ? (
              <ShieldCheck className="w-6 h-6" strokeWidth={2.4} />
            ) : (
              <ShieldAlert className="w-6 h-6" strokeWidth={2.4} />
            )}
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-mono text-sm sm:text-base font-extrabold tracking-tight text-[var(--calm-text)]">
              {activeMachine}
            </span>
            <span
              className={`px-2.5 py-0.5 rounded-full font-mono text-xs font-extrabold tabular-nums ${
                lotoConfirmed
                  ? "bg-[#22C55E]/20 text-[#22C55E] border border-[#22C55E]/50"
                  : "bg-[#F59E0B]/20 text-[#F59E0B] border border-[#F59E0B]/50"
              }`}
            >
              LOTO {completedCount}/3
            </span>
          </div>
        </div>

        {/* Icon-First Workflow Stage Stepper */}
        <div
          role="group"
          aria-label="Workflow stage"
          className="flex items-center gap-1 overflow-x-auto no-scrollbar"
        >
          {stages.map((st, idx) => {
            const Icon = STAGE_ICONS[st] || Search;
            const active = stage === st && !escalatedOverlay;
            const locked =
              !lotoConfirmed && (st === "FIX" || st === "CLOSEOUT" || st === "DEBRIEF");
            return (
              <React.Fragment key={st}>
                <button
                  type="button"
                  disabled={locked}
                  onClick={() => onSelectStage(st)}
                  title={st}
                  aria-label={`${st}${locked ? " (locked)" : ""}`}
                  aria-pressed={active}
                  className={`calm-btn relative min-h-[44px] min-w-[44px] px-2.5 rounded-xl border text-[11px] font-mono font-bold inline-flex items-center justify-center gap-1.5 ${
                    active
                      ? "bg-[#22D3EE]/20 border-[#22D3EE] text-[#22D3EE]"
                      : locked
                      ? "bg-[var(--calm-surface-subtle)] border-[var(--calm-border)] text-[var(--calm-text-muted)] opacity-55 cursor-not-allowed"
                      : "bg-[var(--calm-chip-bg)] border-[var(--calm-border)] text-[var(--calm-text-secondary)] hover:border-[var(--calm-border-strong)]"
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="hidden md:inline">{st}</span>
                  {locked && <Lock className="w-3 h-3 shrink-0 text-[#F59E0B]" />}
                </button>
                {idx < stages.length - 1 && (
                  <span className="text-[var(--calm-text-muted)] text-[10px] select-none" aria-hidden="true">
                    →
                  </span>
                )}
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {/* 3 Large >= 64px LOTO Pictogram Buttons */}
      <div className="grid grid-cols-3 gap-2">
        {lotoItems.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => onToggleLoto(item.key)}
            aria-pressed={item.checked}
            className={`calm-btn min-h-[64px] px-2 sm:px-3 py-2 rounded-2xl border-2 flex flex-col sm:flex-row items-center justify-center sm:justify-start gap-1.5 sm:gap-2.5 text-center sm:text-left transition-colors ${
              item.checked
                ? "bg-[#22C55E]/22 border-[#22C55E] text-[var(--calm-text)] shadow-sm"
                : "bg-[#F59E0B]/10 border-[#F59E0B]/60 text-[var(--calm-text)] hover:bg-[#F59E0B]/18"
            }`}
          >
            {item.renderIcon(item.checked)}
            <span
              lang={htmlLang}
              className="text-[11px] sm:text-xs font-bold leading-tight line-clamp-2"
            >
              {item.label}
            </span>
            {item.checked && (
              <span className="hidden sm:inline-flex ml-auto w-6 h-6 rounded-full bg-[#22C55E] text-[#052E16] items-center justify-center shrink-0">
                <Check className="w-4 h-4" strokeWidth={3} />
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Safety Block Full-Width Banner */}
      {safetyBlocked && !lotoConfirmed && (
        <div
          role="alert"
          className="rounded-2xl border-2 border-[#EF4444] bg-[#EF4444]/20 px-3.5 py-2.5 flex items-center gap-3"
        >
          <ShieldAlert className="w-6 h-6 text-[#EF4444] shrink-0" />
          <div className="font-mono text-xs sm:text-sm font-extrabold text-[var(--calm-text)]">
            STOP · LOTO {completedCount}/3 · {activeMachine}
          </div>
        </div>
      )}

      {/* Reconnecting Banner */}
      {reconnectLabel && (
        <div
          role="status"
          className="rounded-2xl border-2 border-[#F59E0B] bg-[#F59E0B]/18 px-3.5 py-2.5 flex items-center gap-2.5 text-xs font-mono font-bold text-[var(--calm-text)]"
        >
          <RefreshCw className="w-4 h-4 text-[#F59E0B] animate-spin shrink-0" />
          <span>{reconnectLabel}</span>
        </div>
      )}

      {/* Warning / Mic Fallback Banner */}
      {warningMsg && (
        <div
          role="status"
          className="rounded-2xl border-2 border-[#F59E0B] bg-[#F59E0B]/15 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--calm-text)]"
        >
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <AlertTriangle className="w-5 h-5 text-[#F59E0B] shrink-0" />
            <span className="font-medium leading-snug">{warningMsg}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {(textOnlyMode || connected) && (
              <button
                type="button"
                onClick={onRetryMic}
                className="calm-btn min-h-[48px] px-3 rounded-xl bg-[#F59E0B] text-[#0B0D10] font-bold text-xs inline-flex items-center gap-1.5"
              >
                <Mic className="w-4 h-4" />
                <span>Mic</span>
              </button>
            )}
            <button
              type="button"
              onClick={onDismissWarning}
              aria-label="Dismiss"
              className="calm-btn min-h-[44px] min-w-[44px] rounded-xl border border-[var(--calm-border)] inline-flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Error Banner with Retry */}
      {errorMsg && (
        <div
          role="alert"
          className="rounded-2xl border-2 border-[#EF4444] bg-[#EF4444]/18 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--calm-text)]"
        >
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <AlertTriangle className="w-5 h-5 text-[#EF4444] shrink-0" />
            <span className="font-semibold leading-snug">{errorMsg}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {!connecting && (
              <button
                type="button"
                onClick={onRetrySession}
                className="calm-btn min-h-[48px] px-3.5 rounded-xl bg-[#EF4444] text-white font-bold text-xs inline-flex items-center gap-1.5"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Retry</span>
              </button>
            )}
            <button
              type="button"
              onClick={onDismissError}
              aria-label="Dismiss"
              className="calm-btn min-h-[44px] min-w-[44px] rounded-xl border border-[var(--calm-border)] inline-flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Access Code Prompt when DEMO_ACCESS_CODE is active */}
      {needsAccessCode && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSubmitAccessCode();
          }}
          className="rounded-2xl border-2 border-[#22D3EE] bg-[#22D3EE]/12 p-2.5 flex items-center gap-2"
        >
          <KeyRound className="w-5 h-5 text-[#22D3EE] shrink-0" />
          <input
            type="password"
            value={accessCodeDraft}
            onChange={(e) => onAccessCodeChange(e.target.value)}
            placeholder="Code"
            aria-label="Access code"
            className="flex-1 min-w-0 min-h-[48px] px-3 rounded-xl bg-[var(--calm-input-bg)] border border-[var(--calm-border-strong)] text-sm text-[var(--calm-text)]"
          />
          <button
            type="submit"
            className="calm-btn min-h-[48px] min-w-[64px] px-4 rounded-xl bg-[#22D3EE] text-[#0B0D10] font-bold text-sm"
          >
            OK
          </button>
        </form>
      )}
    </section>
  );
};
