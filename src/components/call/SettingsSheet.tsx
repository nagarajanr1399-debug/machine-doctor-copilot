import React from "react";
import { AudioWaveform, FileText, Gauge, Volume2, VolumeX } from "lucide-react";
import { Sheet } from "../calm/Sheet";
import { MachineVitalsCard, TriageLevel, VitalItem } from "../MachineVitalsCard";
import type { DiagnosisReportData } from "../DiagnosisReportModal";
import type { TokenBreakdown } from "../../types";

export interface SettingsSheetProps {
  open: boolean;
  onClose: () => void;
  lastLatencyMs: number | null;
  p50LatencyMs: number | null;
  rnnoiseOn: boolean;
  rnnoiseReady: boolean | null;
  noiseOn: boolean;
  onToggleRnnoise: () => void;
  onToggleNoise: () => void;
  machineId: string;
  machineName: string;
  bay: string;
  triage: TriageLevel;
  alarmLabel: string | null;
  sourceLabel: string;
  vitals: VitalItem[];
  tokens: TokenBreakdown | null;
  rxReport: DiagnosisReportData | null;
  onOpenRx: () => void;
}

export const SettingsSheet: React.FC<SettingsSheetProps> = ({
  open,
  onClose,
  lastLatencyMs,
  p50LatencyMs,
  rnnoiseOn,
  rnnoiseReady,
  noiseOn,
  onToggleRnnoise,
  onToggleNoise,
  machineId,
  machineName,
  bay,
  triage,
  alarmLabel,
  sourceLabel,
  vitals,
  tokens,
  rxReport,
  onOpenRx,
}) => {
  const latencyChipTone =
    lastLatencyMs === null
      ? "border-[var(--calm-border)] bg-[var(--calm-chip-bg)] text-[var(--calm-text-muted)]"
      : lastLatencyMs < 1000
      ? "border-[#22C55E]/50 bg-[#22C55E]/15 text-[#22C55E]"
      : lastLatencyMs < 1500
      ? "border-[#F59E0B]/50 bg-[#F59E0B]/15 text-[#F59E0B]"
      : "border-[#EF4444]/50 bg-[#EF4444]/15 text-[#EF4444]";

  return (
    <Sheet open={open} onClose={onClose} title={machineId} subtitle={machineName}>
      <div className="space-y-4">
        {/* Latency Chip (seconds: green <1.0, amber <1.5, red >=1.5) */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--calm-border)] bg-[var(--calm-surface-subtle)] p-3.5">
          <div className="flex items-center gap-2.5">
            <Gauge className="w-5 h-5 text-[#22D3EE]" />
            <span className={`px-3 py-1 rounded-full border font-mono text-sm font-extrabold tabular-nums ${latencyChipTone}`}>
              {lastLatencyMs !== null ? `${(lastLatencyMs / 1000).toFixed(2)}s` : "—"}
            </span>
          </div>
          <div className="font-mono text-xs text-[var(--calm-text-muted)] tabular-nums">
            p50 {p50LatencyMs !== null ? `${(p50LatencyMs / 1000).toFixed(2)}s` : "—"}
            {tokens ? ` · ₹${tokens.costInr.toFixed(2)}` : ""}
          </div>
        </div>

        {/* Audio toggles: RNNoise & Factory-noise */}
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onToggleRnnoise}
            aria-pressed={rnnoiseOn}
            className={`calm-btn min-h-[64px] px-3 rounded-2xl border-2 font-mono text-xs font-bold flex items-center justify-center gap-2 ${
              rnnoiseOn
                ? "border-[#22C55E] bg-[#22C55E]/15 text-[#22C55E]"
                : "border-[var(--calm-border)] bg-[var(--calm-chip-bg)] text-[var(--calm-text-secondary)]"
            }`}
          >
            <AudioWaveform className="w-5 h-5 shrink-0" />
            <span>
              RNNoise {rnnoiseOn ? (rnnoiseReady === false ? "!" : "ON") : "OFF"}
            </span>
          </button>

          <button
            type="button"
            onClick={onToggleNoise}
            aria-pressed={noiseOn}
            className={`calm-btn min-h-[64px] px-3 rounded-2xl border-2 font-mono text-xs font-bold flex items-center justify-center gap-2 ${
              noiseOn
                ? "border-[#F59E0B] bg-[#F59E0B]/15 text-[#F59E0B]"
                : "border-[var(--calm-border)] bg-[var(--calm-chip-bg)] text-[var(--calm-text-secondary)]"
            }`}
          >
            {noiseOn ? <Volume2 className="w-5 h-5 shrink-0" /> : <VolumeX className="w-5 h-5 shrink-0" />}
            <span>95dB {noiseOn ? "ON" : "OFF"}</span>
          </button>
        </div>

        {/* Machine Vitals */}
        <MachineVitalsCard
          machineId={machineId}
          machineName={machineName}
          bay={bay}
          triage={triage}
          alarmLabel={alarmLabel}
          sourceLabel={sourceLabel}
          vitals={vitals}
        />

        {rxReport && (
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenRx();
            }}
            className="calm-btn w-full min-h-[64px] rounded-2xl bg-[#22D3EE] text-[#0B0D10] font-mono text-sm font-extrabold inline-flex items-center justify-center gap-2"
          >
            <FileText className="w-5 h-5" />
            <span>Rx · {rxReport.woId}</span>
          </button>
        )}
      </div>
    </Sheet>
  );
};
