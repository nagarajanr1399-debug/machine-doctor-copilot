import React from "react";
import { ChevronLeft, ChevronRight, Stethoscope } from "lucide-react";
import type { TokenBreakdown } from "../../types";
import type { DiagnosisReportData } from "../DiagnosisReportModal";
import { MachineVitalsCard, TriageLevel, VitalItem } from "../MachineVitalsCard";
import { PrimaryButton } from "./Buttons";
import { Surface } from "./Surface";

export interface MachineContextPanelProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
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

export const MachineContextPanel: React.FC<MachineContextPanelProps> = ({
  collapsed,
  onToggleCollapse,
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
  if (collapsed) {
    return (
      <div className="hidden xl:flex flex-col items-center">
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label={machineId}
          title={machineId}
          className="calm-btn min-h-[56px] min-w-[56px] rounded-2xl border border-[var(--calm-border)] bg-[var(--calm-surface)] flex items-center justify-center text-[var(--calm-text-secondary)] hover:text-[var(--calm-text)]"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
      </div>
    );
  }

  return (
    <aside className="hidden xl:flex flex-col gap-3.5 w-[310px] shrink-0">
      <div className="flex items-center justify-end">
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label="Collapse"
          className="calm-btn min-h-[40px] px-3 rounded-xl border border-[var(--calm-border)] bg-[var(--calm-chip-bg)] text-xs font-mono text-[var(--calm-text-muted)] hover:text-[var(--calm-text)] inline-flex items-center gap-1"
        >
          <span>{machineId}</span>
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      <MachineVitalsCard
        machineId={machineId}
        machineName={machineName}
        bay={bay}
        triage={triage}
        alarmLabel={alarmLabel}
        sourceLabel={sourceLabel}
        vitals={vitals}
      />

      <Surface padding="sm" className="flex items-center justify-between gap-3 text-xs font-mono">
        <span className="text-[var(--calm-text-muted)]">₹</span>
        <span className="text-sm font-semibold tabular-nums text-[var(--calm-text)]">
          ₹{tokens ? tokens.costInr.toFixed(2) : "0.00"}
        </span>
        <span className="text-[var(--calm-text-muted)] tabular-nums">
          {tokens ? `${tokens.totalTokens} tok` : "0 tok"}
        </span>
      </Surface>

      {rxReport && (
        <PrimaryButton variant="secondary" fullWidth onClick={onOpenRx}>
          <Stethoscope className="w-4 h-4 text-[#22D3EE]" />
          <span>Rx · {rxReport.machineId}</span>
        </PrimaryButton>
      )}
    </aside>
  );
};
