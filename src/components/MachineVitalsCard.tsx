import React from "react";
import { motion, useReducedMotion } from "motion/react";
import { Activity, HeartPulse } from "lucide-react";
import { CalmTone, Surface } from "./calm/Surface";
import { Pill, PillTone } from "./calm/Pill";

export type TriageLevel = "CRITICAL" | "SERIOUS" | "STABLE" | "RECOVERED";

export interface VitalItem {
  label: string;
  value: string;
  unit?: string;
  state: "normal" | "warning" | "critical" | "unknown";
  normalRange?: string;
}

export interface MachineVitalsCardProps {
  machineId: string;
  machineName: string;
  bay: string;
  triage: TriageLevel;
  alarmLabel: string | null;
  sourceLabel: string;
  vitals: VitalItem[];
}

const TRIAGE_MAP: Record<TriageLevel, { surfaceTone: CalmTone; pillTone: PillTone; pulse: boolean }> = {
  CRITICAL: { surfaceTone: "danger", pillTone: "danger", pulse: true },
  SERIOUS: { surfaceTone: "caution", pillTone: "caution", pulse: false },
  STABLE: { surfaceTone: "accent", pillTone: "accent", pulse: false },
  RECOVERED: { surfaceTone: "safe", pillTone: "safe", pulse: true },
};

function MiniEcgTrace({ state }: { state: VitalItem["state"] }) {
  const color =
    state === "critical"
      ? "var(--triage-critical)"
      : state === "warning"
      ? "var(--triage-serious)"
      : state === "normal"
      ? "var(--vital-teal)"
      : "var(--calm-text-muted)";

  if (state === "unknown") {
    return (
      <svg viewBox="0 0 64 18" className="w-12 h-4 opacity-40 shrink-0" aria-hidden="true">
        <line
          x1="2"
          y1="9"
          x2="62"
          y2="9"
          stroke={color}
          strokeWidth="1.4"
          strokeDasharray="3 3"
        />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 64 18" className="w-12 h-4 shrink-0 overflow-hidden" aria-hidden="true">
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="1.65"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={
          state === "critical"
            ? "2,9 12,9 17,2 21,16 26,3 30,15 35,9 46,9 51,3 55,15 60,9 62,9"
            : state === "warning"
            ? "2,10 14,10 19,4 25,14 30,7 36,10 48,10 54,5 59,13 62,10"
            : "2,10 16,10 21,6 25,13 30,4 34,13 39,10 52,10 56,7 60,10 62,10"
        }
      />
    </svg>
  );
}

export const MachineVitalsCard: React.FC<MachineVitalsCardProps> = ({
  machineId,
  machineName,
  bay,
  triage,
  alarmLabel,
  sourceLabel,
  vitals,
}) => {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const style = TRIAGE_MAP[triage];

  return (
    <motion.div
      initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22 }}
    >
      <Surface
        as="section"
        tone={style.surfaceTone}
        padding="md"
        aria-label="Machine Vitals Monitor"
        className="space-y-3"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-xs font-mono text-[var(--calm-text-muted)]">
              <HeartPulse className="w-3.5 h-3.5 text-[#22D3EE] shrink-0" />
              <span>{machineId}</span>
            </div>
            <h2 className="text-sm sm:text-base font-semibold leading-snug line-clamp-2 break-words mt-0.5 text-[var(--calm-text)]">
              {machineName}
            </h2>
            <div className="text-xs font-mono text-[var(--calm-text-muted)] flex items-center gap-1.5 flex-wrap mt-1">
              <span>{bay}</span>
              <span aria-hidden="true">·</span>
              <span>{sourceLabel}</span>
              {alarmLabel && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#F59E0B] font-semibold">{alarmLabel}</span>
                </>
              )}
            </div>
          </div>

          <Pill tone={style.pillTone} dot pulse={style.pulse} mono>
            {triage}
          </Pill>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          {vitals.map((v) => {
            const valColor =
              v.state === "critical"
                ? "text-[#EF4444]"
                : v.state === "warning"
                ? "text-[#F59E0B]"
                : v.state === "normal"
                ? "text-[#22D3EE]"
                : "text-[var(--calm-text-muted)]";

            return (
              <div
                key={v.label}
                className="rounded-2xl border border-[var(--calm-border)] bg-[var(--calm-surface-subtle)] px-3 py-2.5 flex flex-col justify-between gap-1.5"
              >
                <div className="text-[11px] font-medium text-[var(--calm-text-muted)] leading-snug break-words">
                  {v.label}
                </div>

                <div className="flex items-center justify-between gap-1.5">
                  <span className={`text-base font-mono font-semibold tabular-nums leading-none ${valColor}`}>
                    {v.value}
                    {v.unit && v.value !== "—" ? (
                      <span className="text-xs font-normal ml-0.5">{v.unit}</span>
                    ) : null}
                  </span>
                  <MiniEcgTrace state={v.state} />
                </div>

                {v.normalRange && (
                  <div className="text-[10px] font-mono text-[var(--calm-text-muted)] leading-tight">
                    {v.normalRange}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5 text-[11px] text-[var(--calm-text-muted)] pt-0.5">
          <Activity className="w-3.5 h-3.5 text-[#22D3EE] shrink-0" />
          <span>{sourceLabel}</span>
        </div>
      </Surface>
    </motion.div>
  );
};
