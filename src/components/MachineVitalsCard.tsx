import React from "react";
import { motion, useReducedMotion } from "motion/react";
import { Activity, HeartPulse } from "lucide-react";
import { HoloPanel, HoloTone } from "./ui";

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

const TRIAGE_STYLES: Record<
  TriageLevel,
  { badge: string; dot: string; pulse: boolean; tone: HoloTone }
> = {
  CRITICAL: {
    badge: "bg-[#EF4444]/18 border-[#EF4444]/65 text-[var(--triage-critical)]",
    dot: "bg-[#EF4444]",
    pulse: true,
    tone: "red",
  },
  SERIOUS: {
    badge: "bg-[#F59E0B]/18 border-[#F59E0B]/65 text-[var(--triage-serious)]",
    dot: "bg-[#F59E0B]",
    pulse: false,
    tone: "amber",
  },
  STABLE: {
    badge: "bg-[#22D3EE]/16 border-[#22D3EE]/55 text-[var(--triage-stable)]",
    dot: "bg-[#22D3EE]",
    pulse: false,
    tone: "cyan",
  },
  RECOVERED: {
    badge: "bg-[#22C55E]/18 border-[#22C55E]/65 text-[var(--triage-recovered)]",
    dot: "bg-[#22C55E]",
    pulse: true,
    tone: "emerald",
  },
};

function MiniEcgTrace({ state }: { state: VitalItem["state"] }) {
  const color =
    state === "critical"
      ? "var(--triage-critical)"
      : state === "warning"
      ? "var(--triage-serious)"
      : state === "normal"
      ? "var(--vital-teal)"
      : "var(--hud-text-muted)";

  if (state === "unknown") {
    return (
      <svg viewBox="0 0 64 18" className="w-14 h-4 opacity-40 shrink-0" aria-hidden="true">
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
    <svg viewBox="0 0 64 18" className="w-14 h-4 shrink-0 overflow-hidden" aria-hidden="true">
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="1.65"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={state === "critical" ? "mini-ecg-alert" : "mini-ecg-pulse"}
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
  const triageStyle = TRIAGE_STYLES[triage];

  return (
    <motion.div
      initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 260, damping: 24 }}
    >
      <HoloPanel
        as="section"
        tone={triageStyle.tone}
        edgeGlow
        aria-label="Machine Vitals Monitor"
        className="space-y-3"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-[0.14em] text-[var(--vital-teal)]">
              <HeartPulse className="w-3.5 h-3.5 shrink-0" />
              <span>Machine Vitals · {machineId}</span>
            </div>
            {/* Machine name allowed to wrap cleanly up to 2 lines (no single-line truncation) */}
            <h2 className="text-sm sm:text-base font-display font-bold leading-snug line-clamp-2 break-words mt-0.5">
              {machineName}
            </h2>
            <div className="text-[11px] font-mono text-[var(--hud-text-muted)] flex items-center gap-1.5 flex-wrap mt-1">
              <span>{bay}</span>
              <span aria-hidden="true">·</span>
              <span>{sourceLabel}</span>
              {alarmLabel && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[var(--triage-serious)] font-semibold">{alarmLabel}</span>
                </>
              )}
            </div>
          </div>

          {/* Triage Badge */}
          <span
            className={`px-2.5 py-1 rounded-full border text-[11px] font-mono font-bold inline-flex items-center gap-1.5 shrink-0 ${triageStyle.badge} ${
              triage === "RECOVERED" ? "triage-recovered-pulse" : ""
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${triageStyle.dot} ${
                triageStyle.pulse ? "animate-pulse" : ""
              }`}
            />
            <span>{triage}</span>
          </span>
        </div>

        {/* 4 Vitals Tiles — Full-word labels with zero truncation */}
        <div className="grid grid-cols-2 gap-2.5">
          {vitals.map((v) => {
            const valColor =
              v.state === "critical"
                ? "text-[var(--triage-critical)]"
                : v.state === "warning"
                ? "text-[var(--triage-serious)]"
                : v.state === "normal"
                ? "text-[var(--vital-teal)]"
                : "text-[var(--hud-text-muted)]";

            return (
              <div
                key={v.label}
                className="rounded-xl border border-[var(--hud-border)] bg-[var(--hud-surface-subtle)] px-3 py-2.5 flex flex-col justify-between gap-1.5"
              >
                {/* Full-width label row so words never clip */}
                <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--hud-text-muted)] leading-snug break-words">
                  {v.label}
                </div>

                <div className="flex items-center justify-between gap-1.5">
                  <span className={`text-base sm:text-lg font-mono font-bold tabular-nums leading-none ${valColor}`}>
                    {v.value}
                    {v.unit && v.value !== "—" ? (
                      <span className="text-xs font-normal ml-0.5">{v.unit}</span>
                    ) : null}
                  </span>
                  <MiniEcgTrace state={v.state} />
                </div>

                {v.normalRange && (
                  <div className="text-[10px] font-mono text-[var(--hud-text-muted)] leading-tight">
                    {v.normalRange}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="flex items-center justify-between text-[10px] font-mono text-[var(--hud-text-muted)] pt-0.5">
          <span className="inline-flex items-center gap-1.5">
            <Activity className="w-3 h-3 text-[var(--vital-teal)] shrink-0" />
            <span>Values reflect HMI / vision / doc telemetry only (&quot;—&quot; when unknown)</span>
          </span>
        </div>
      </HoloPanel>
    </motion.div>
  );
};
