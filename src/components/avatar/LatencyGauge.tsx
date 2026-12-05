import React, { useMemo } from "react";
import { motion, useReducedMotion } from "motion/react";
import { AudioLines, Factory, MicOff, Volume2, VolumeX } from "lucide-react";

interface Props {
  lastLatencyMs: number | null;
  samplesMs: number[];
  pulseKey: number;
  rnnoiseOn: boolean;
  rnnoiseReady: boolean | null;
  noiseOn: boolean;
  rnnoiseTitle: string;
  factoryNoiseLabel: string;
  onToggleRnnoise: () => void;
  onToggleNoise: () => void;
}

function computeClientP50(samples: number[]): number | null {
  if (samples.length === 0) return null;
  const sorted = [...samples].sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) * 0.5)] ?? null;
}

export const LatencyGauge: React.FC<Props> = ({
  lastLatencyMs,
  samplesMs,
  pulseKey,
  rnnoiseOn,
  rnnoiseReady,
  noiseOn,
  rnnoiseTitle,
  factoryNoiseLabel,
  onToggleRnnoise,
  onToggleNoise,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const sessionP50Ms = useMemo(() => computeClientP50(samplesMs), [samplesMs]);

  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const hasSample = lastLatencyMs !== null;
  const progress = !hasSample ? 0 : Math.max(0.06, Math.min(1, lastLatencyMs / 2000));
  const strokeDashoffset = circumference * (1 - progress);

  const gaugeColor = !hasSample
    ? "#22D3EE"
    : lastLatencyMs < 1000
    ? "#22C55E"
    : lastLatencyMs <= 1500
    ? "#F59E0B"
    : "#EF4444";

  const formattedLast = hasSample ? `${(lastLatencyMs / 1000).toFixed(2)} s` : "1.0 s";
  const formattedP50 = sessionP50Ms !== null ? `${(sessionP50Ms / 1000).toFixed(2)} s` : "—";

  const rnnoiseActive = rnnoiseOn && rnnoiseReady !== false;

  return (
    <div className="holo-glass w-full sm:w-[164px] shrink-0 rounded-2xl border border-[#22D3EE]/30 p-3 flex flex-row sm:flex-col items-center justify-between sm:justify-center gap-3 select-none shadow-[0_0_20px_rgba(34,211,238,0.08)]">
      {/* Circular SVG Reply-Latency Gauge with 1.0 s target tick & dashed idle ring */}
      <div className="flex flex-col items-center gap-1.5 shrink-0">
        <div className="relative w-28 h-28 flex items-center justify-center">
          {pulseKey > 0 && !prefersReducedMotion && (
            <motion.div
              key={pulseKey}
              initial={{ opacity: 0.78, scale: 0.88 }}
              animate={{ opacity: 0, scale: 1.2 }}
              transition={{ duration: 0.65, ease: "easeOut" }}
              className="absolute inset-0 rounded-full pointer-events-none"
              style={{
                boxShadow: `0 0 24px ${gaugeColor}`,
                border: `2px solid ${gaugeColor}`,
              }}
              aria-hidden="true"
            />
          )}

          <svg viewBox="0 0 120 120" className="w-full h-full" aria-hidden="true">
            {/* Base track: crisp dashed ring when awaiting samples, solid hairline track when live */}
            <circle
              cx="60"
              cy="60"
              r={radius}
              fill="none"
              stroke={hasSample ? "var(--hud-border)" : "rgba(34, 211, 238, 0.35)"}
              strokeWidth={hasSample ? "7" : "3"}
              strokeDasharray={hasSample ? undefined : "6 6"}
            />

            {/* Active latency progress arc (starts at 12 o'clock) */}
            {hasSample && (
              <motion.circle
                cx="60"
                cy="60"
                r={radius}
                fill="none"
                stroke={gaugeColor}
                strokeWidth="7.5"
                strokeLinecap="round"
                strokeDasharray={circumference}
                transform="rotate(-90 60 60)"
                initial={false}
                animate={{ strokeDashoffset }}
                transition={
                  prefersReducedMotion
                    ? { duration: 0 }
                    : { type: "spring", stiffness: 180, damping: 22 }
                }
                style={{
                  filter: `drop-shadow(0 0 6px ${gaugeColor}66)`,
                }}
              />
            )}

            {/* 1.0 s Target Tick Mark at 6 o'clock (50% of 2.0 s full circle) */}
            <line
              x1="60"
              y1="97"
              x2="60"
              y2="111"
              stroke="#22C55E"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <circle cx="60" cy="104" r="2.2" fill="#22C55E" />
          </svg>

          <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-2">
            <span
              className="text-base font-mono font-bold tabular-nums leading-none"
              style={{ color: hasSample ? gaugeColor : "#22C55E" }}
            >
              {formattedLast}
            </span>
            <span className="mt-1 text-[10px] font-mono tabular-nums text-[var(--hud-text-muted)] leading-none">
              p50 {formattedP50}
            </span>
          </div>
        </div>
      </div>

      {/* Divider */}
      <div className="hidden sm:block w-full h-px bg-[var(--hud-border)]" aria-hidden="true" />

      {/* Vertical Audio / Noise Control Buttons (>= 56px tap targets, icons + status dot only) */}
      <div className="flex sm:flex-col items-center gap-2 flex-1 sm:w-full justify-end">
        <button
          type="button"
          onClick={onToggleRnnoise}
          aria-pressed={rnnoiseOn}
          aria-label={`RNNoise ${rnnoiseReady === false ? "N/A" : rnnoiseOn ? "ON" : "OFF"}`}
          title={rnnoiseTitle}
          className={`hud-btn min-h-[56px] min-w-[56px] sm:w-full px-3 rounded-xl border flex items-center justify-center sm:justify-between gap-2 transition-colors ${
            rnnoiseActive
              ? "border-[#22C55E]/70 bg-[#22C55E]/15 text-[#22C55E]"
              : "border-[var(--hud-border-strong)] bg-[var(--hud-chip-bg)] text-[var(--hud-text-muted)]"
          }`}
        >
          {rnnoiseActive ? (
            <AudioLines className="w-5 h-5 shrink-0" />
          ) : (
            <MicOff className="w-5 h-5 shrink-0" />
          )}
          <span className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-mono font-semibold">
            <span
              className={`w-2 h-2 rounded-full ${
                rnnoiseActive ? "bg-[#22C55E]" : "bg-slate-500"
              }`}
            />
            <span>{rnnoiseReady === false ? "N/A" : rnnoiseActive ? "ON" : "OFF"}</span>
          </span>
        </button>

        <button
          type="button"
          onClick={onToggleNoise}
          aria-pressed={noiseOn}
          aria-label={`${factoryNoiseLabel} ${noiseOn ? "ON" : "OFF"}`}
          title={`${factoryNoiseLabel} ${noiseOn ? "ON" : "OFF"}`}
          className={`hud-btn min-h-[56px] min-w-[56px] sm:w-full px-3 rounded-xl border flex items-center justify-center sm:justify-between gap-2 transition-colors ${
            noiseOn
              ? "border-[#F59E0B]/80 bg-[#F59E0B]/18 text-[#F59E0B]"
              : "border-[var(--hud-border-strong)] bg-[var(--hud-chip-bg)] text-[var(--hud-text-muted)]"
          }`}
        >
          <span className="inline-flex items-center gap-1 shrink-0">
            <Factory className="w-4 h-4 shrink-0" />
            {noiseOn ? (
              <Volume2 className="w-4 h-4 shrink-0" />
            ) : (
              <VolumeX className="w-4 h-4 shrink-0" />
            )}
          </span>
          <span className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-mono font-semibold">
            <span
              className={`w-2 h-2 rounded-full ${noiseOn ? "bg-[#F59E0B]" : "bg-slate-500"}`}
            />
            <span>{noiseOn ? "ON" : "OFF"}</span>
          </span>
        </button>
      </div>
    </div>
  );
};
