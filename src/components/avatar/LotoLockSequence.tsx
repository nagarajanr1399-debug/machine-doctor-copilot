import React from "react";
import { motion, useReducedMotion } from "motion/react";
import { Lock, OctagonAlert, PowerOff, ShieldAlert, ShieldCheck, Tag, Unlock } from "lucide-react";
import { LotoChecklist } from "../../types";

interface Props {
  title: string;
  confirmedBanner: string;
  lockedBanner: string;
  activeMachine: string;
  steps: [string, string, string];
  checklist: LotoChecklist;
  lotoConfirmed: boolean;
  lotoJustBurst: boolean;
  htmlLang: string;
  onToggle: (key: keyof LotoChecklist) => void;
}

function AnimatedPadlock({ locked, reducedMotion }: { locked: boolean; reducedMotion: boolean }) {
  return (
    <svg viewBox="0 0 36 36" className="w-8 h-8 shrink-0" aria-hidden="true">
      {/* Shackle: raised + tilted when unlocked/unconfirmed; clicks down flush when confirmed */}
      <motion.path
        d="M11 16 V11.5 A7 7 0 0 1 25 11.5 V16"
        fill="none"
        stroke={locked ? "#22C55E" : "#F59E0B"}
        strokeWidth="2.8"
        strokeLinecap="round"
        initial={false}
        animate={
          locked
            ? { y: 0, rotate: 0, originX: "25px", originY: "16px" }
            : { y: -4.5, rotate: -14, originX: "25px", originY: "16px" }
        }
        transition={
          reducedMotion
            ? { duration: 0 }
            : { type: "spring", stiffness: 420, damping: 18 }
        }
      />
      {/* Lock body */}
      <rect
        x="7.5"
        y="15.5"
        width="21"
        height="15"
        rx="4"
        fill={locked ? "rgba(34,197,94,0.2)" : "rgba(245,158,11,0.14)"}
        stroke={locked ? "#22C55E" : "#F59E0B"}
        strokeWidth="2.2"
      />
      {/* Keyhole dot */}
      <circle cx="18" cy="22.5" r="2.2" fill={locked ? "#22C55E" : "#F59E0B"} />
      <line
        x1="18"
        y1="23.5"
        x2="18"
        y2="27"
        stroke={locked ? "#22C55E" : "#F59E0B"}
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export const LotoLockSequence: React.FC<Props> = ({
  title,
  confirmedBanner,
  lockedBanner,
  activeMachine,
  steps,
  checklist,
  lotoConfirmed,
  lotoJustBurst,
  htmlLang,
  onToggle,
}) => {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const count =
    (checklist.estop ? 1 : 0) +
    (checklist.isolatorOff ? 1 : 0) +
    (checklist.lockAndTag ? 1 : 0);

  const ringRadius = 22;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - count / 3);

  const items = [
    { key: "estop" as const, label: steps[0], Icon: OctagonAlert },
    { key: "isolatorOff" as const, label: steps[1], Icon: PowerOff },
    { key: "lockAndTag" as const, label: steps[2], Icon: Tag },
  ];

  return (
    <section
      aria-label={title}
      className={`safety-priority-surface rounded-[20px] p-[3px] transition-all duration-300 ${
        lotoConfirmed ? "bg-[#22C55E]/50" : "hazard-stripes"
      }`}
    >
      <div className="rounded-[17px] border border-[var(--hud-border-strong)] p-3.5 sm:p-4 space-y-3 bg-[var(--hud-bg-elevated)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Left: Progress Ring (0/3 -> 3/3) + Safety Title */}
          <div className="flex items-center gap-3 relative">
            {lotoJustBurst && !prefersReducedMotion && (
              <span className="absolute -inset-2 rounded-full border-2 border-[#22C55E] animate-ring-burst pointer-events-none" />
            )}

            <div className="relative w-14 h-14 flex items-center justify-center shrink-0">
              <svg viewBox="0 0 56 56" className="w-full h-full -rotate-90" aria-hidden="true">
                <circle
                  cx="28"
                  cy="28"
                  r={ringRadius}
                  fill="none"
                  stroke="var(--hud-border)"
                  strokeWidth="4.5"
                />
                <motion.circle
                  cx="28"
                  cy="28"
                  r={ringRadius}
                  fill="none"
                  stroke={lotoConfirmed ? "#22C55E" : "#F59E0B"}
                  strokeWidth="4.5"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  initial={false}
                  animate={{ strokeDashoffset: ringOffset }}
                  transition={
                    prefersReducedMotion
                      ? { duration: 0 }
                      : { type: "spring", stiffness: 220, damping: 24 }
                  }
                />
              </svg>
              <span
                className={`absolute inset-0 flex items-center justify-center text-xs font-mono font-bold tabular-nums ${
                  lotoConfirmed ? "text-[#22C55E]" : "text-[#F59E0B]"
                }`}
              >
                {count}/3
              </span>
            </div>

            <div lang={htmlLang}>
              <h2 className="text-sm sm:text-base font-bold leading-tight flex items-center gap-2">
                {lotoConfirmed ? (
                  <ShieldCheck className="w-5 h-5 text-[#22C55E] shrink-0" />
                ) : (
                  <ShieldAlert className="w-5 h-5 text-[#F59E0B] shrink-0" />
                )}
                <span>{title}</span>
              </h2>
              <p
                className={`text-xs font-mono mt-0.5 flex items-center gap-1 ${
                  lotoConfirmed ? "text-[#22C55E]" : "text-[#F59E0B]"
                }`}
              >
                {lotoConfirmed ? (
                  <>
                    <Unlock className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {confirmedBanner} · {activeMachine}
                    </span>
                  </>
                ) : (
                  <>
                    <Lock className="w-3.5 h-3.5 shrink-0" />
                    <span>{lockedBanner}</span>
                  </>
                )}
              </p>
            </div>
          </div>
        </div>

        {/* 3 Large Glove-Friendly LOTO Sequence Cards (row on md+, stacked on mobile) */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5" lang={htmlLang}>
          {items.map((item) => {
            const checked = checklist[item.key];
            const StepIcon = item.Icon;
            return (
              <motion.button
                key={item.key}
                type="button"
                onClick={() => onToggle(item.key)}
                aria-pressed={checked}
                whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
                animate={
                  checked && !prefersReducedMotion
                    ? { scale: [1, 1.025, 1] }
                    : { scale: 1 }
                }
                transition={{ duration: 0.24 }}
                className={`hud-btn w-full min-h-[64px] px-4 py-3 rounded-2xl border-2 flex items-center justify-between gap-3 text-left transition-colors ${
                  checked
                    ? "bg-[#22C55E]/16 border-[#22C55E] text-[var(--hud-text)]"
                    : "bg-[#F59E0B]/10 border-[#F59E0B]/60 hover:border-[#F59E0B] text-[var(--hud-text)]"
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                      checked
                        ? "bg-[#22C55E]/20 border-[#22C55E]/60 text-[#22C55E]"
                        : "bg-[#F59E0B]/18 border-[#F59E0B]/60 text-[#F59E0B]"
                    }`}
                  >
                    <StepIcon className="w-5 h-5" />
                  </div>
                  <span className="text-sm font-semibold leading-snug">{item.label}</span>
                </div>

                <AnimatedPadlock locked={checked} reducedMotion={prefersReducedMotion} />
              </motion.button>
            );
          })}
        </div>
      </div>
    </section>
  );
};
