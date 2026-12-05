import React, { useState } from "react";
import { Check, Printer, Share2, ShieldCheck, Stethoscope, X } from "lucide-react";

export interface DiagnosisReportData {
  woId: string;
  machineId: string;
  machineName: string;
  alarmCode: string;
  diagnosis: string;
  citation?: string;
  treatmentSteps: string[];
  parts: Array<{ partNo: string; name?: string; bin?: string }>;
  lotoConfirmedAt: string | null;
  createdAt: string;
  technicianLanguageLabel: string;
  technicianLanguageHtmlLang: string;
  technicianNotes: string[];
}

interface Props {
  open: boolean;
  report: DiagnosisReportData | null;
  onClose: () => void;
  onToast: (toast: { tone: "info" | "success" | "warning" | "error"; title: string; detail?: string }) => void;
}

export const DiagnosisReportModal: React.FC<Props> = ({
  open,
  report,
  onClose,
  onToast,
}) => {
  const [showTechColumn, setShowTechColumn] = useState(true);
  const [sharedCopied, setSharedCopied] = useState(false);

  if (!open || !report) return null;

  const shareText = [
    `Machine Doctor · Diagnosis Report (${report.woId})`,
    `Machine: ${report.machineId} — ${report.machineName}`,
    `Alarm: ${report.alarmCode || "None"}`,
    `Diagnosis: ${report.diagnosis}${report.citation ? ` [${report.citation}]` : ""}`,
    `Treatment: ${report.treatmentSteps.join("; ")}`,
    `Parts: ${report.parts.map((p) => (p.bin ? `${p.partNo} (Bin ${p.bin})` : p.partNo)).join(", ") || "None"}`,
    `Safety: LOTO ✓ ${report.lotoConfirmedAt || "Confirmed"}`,
    `Created: ${report.createdAt} · Tech language: ${report.technicianLanguageLabel}`,
  ].join("\n");

  const handlePrint = () => {
    window.print();
  };

  const handleShare = async () => {
    try {
      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        await navigator.share({
          title: `Machine Doctor · ${report.woId}`,
          text: shareText,
        });
        onToast({ tone: "success", title: "Diagnosis Report shared" });
        return;
      }
    } catch {
      // Fall back to clipboard if user cancels or Web Share fails
    }
    try {
      await navigator.clipboard.writeText(shareText);
      setSharedCopied(true);
      onToast({ tone: "success", title: "Diagnosis Report copied to clipboard" });
      window.setTimeout(() => setSharedCopied(false), 1800);
    } catch {
      onToast({ tone: "error", title: "Share unavailable in this browser" });
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Machine Doctor Diagnosis Report"
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      onClick={onClose}
    >
      <div
        id="diagnosis-rx-printable"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl hud-panel border-[var(--hud-border-strong)] bg-[var(--hud-bg-elevated)] p-5 sm:p-7 space-y-5 shadow-2xl my-auto"
      >
        {/* Rx Header */}
        <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[var(--hud-border)]">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl border border-[#2DD4BF]/50 bg-[#2DD4BF]/15 text-[var(--vital-teal)] flex items-center justify-center shrink-0">
              <Stethoscope className="w-5 h-5" />
            </div>
            <div>
              <div className="text-[11px] font-mono uppercase tracking-widest text-[var(--vital-teal)]">
                Rx Clinical Maintenance Record
              </div>
              <h2 className="text-lg sm:text-xl font-bold tracking-tight">
                Machine Doctor · Diagnosis Report
              </h2>
              <div className="text-xs font-mono text-[var(--hud-text-muted)] mt-0.5">
                {report.woId} · Created {report.createdAt}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 no-print">
            <button
              type="button"
              onClick={handlePrint}
              className="hud-btn min-h-[56px] px-4 py-2 rounded-xl bg-[#22D3EE] hover:bg-cyan-300 text-[#07090D] text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Printer className="w-4 h-4" />
              <span>Download PDF</span>
            </button>
            <button
              type="button"
              onClick={() => void handleShare()}
              className="hud-btn min-h-[56px] px-4 py-2 rounded-xl border border-[var(--hud-border-strong)] bg-[var(--hud-chip-bg)] text-xs font-semibold inline-flex items-center gap-1.5"
            >
              {sharedCopied ? <Check className="w-4 h-4 text-[#22C55E]" /> : <Share2 className="w-4 h-4" />}
              <span>{sharedCopied ? "Copied" : "Share"}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close diagnosis report"
              className="min-h-[56px] min-w-[56px] rounded-xl border border-[var(--hud-border)] flex items-center justify-center"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Top Summary Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
          <div className="rounded-xl border border-[var(--hud-border)] bg-[var(--hud-surface-subtle)] p-3">
            <div className="text-[10px] font-mono text-[var(--hud-text-muted)]">MACHINE</div>
            <div className="font-mono font-bold mt-0.5">{report.machineId}</div>
            <div className="text-[11px] text-[var(--hud-text-muted)] truncate">{report.machineName}</div>
          </div>
          <div className="rounded-xl border border-[var(--hud-border)] bg-[var(--hud-surface-subtle)] p-3">
            <div className="text-[10px] font-mono text-[var(--hud-text-muted)]">ALARM</div>
            <div className="font-mono font-bold mt-0.5 text-[var(--triage-serious)]">
              {report.alarmCode || "General Fault"}
            </div>
          </div>
          <div className="rounded-xl border border-[#22C55E]/45 bg-[#22C55E]/10 p-3">
            <div className="text-[10px] font-mono text-[#22C55E]">SAFETY</div>
            <div className="font-mono font-bold mt-0.5 text-[#22C55E] inline-flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>LOTO ✓</span>
            </div>
            <div className="text-[11px] font-mono text-[var(--hud-text-muted)]">
              {report.lotoConfirmedAt || "Confirmed"}
            </div>
          </div>
          <div className="rounded-xl border border-[var(--hud-border)] bg-[var(--hud-surface-subtle)] p-3">
            <div className="text-[10px] font-mono text-[var(--hud-text-muted)]">WORK ORDER / LANG</div>
            <div className="font-mono font-bold mt-0.5">{report.woId}</div>
            <div className="text-[11px] text-[var(--hud-text-muted)]">
              {report.technicianLanguageLabel}
            </div>
          </div>
        </div>

        {/* Optional Dual-Column Toggle */}
        {report.technicianNotes.length > 0 && (
          <div className="flex items-center justify-end no-print">
            <label className="inline-flex items-center gap-2 text-xs text-[var(--hud-text-muted)] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showTechColumn}
                onChange={(e) => setShowTechColumn(e.target.checked)}
                className="accent-[#22D3EE]"
              />
              <span>Show technician-language column ({report.technicianLanguageLabel})</span>
            </label>
          </div>
        )}

        {/* English Clinical Body + Optional Technician Language Column */}
        <div
          className={`grid gap-4 ${
            showTechColumn && report.technicianNotes.length > 0
              ? "grid-cols-1 md:grid-cols-12"
              : "grid-cols-1"
          }`}
        >
          <div
            className={`${
              showTechColumn && report.technicianNotes.length > 0 ? "md:col-span-7" : ""
            } space-y-3`}
          >
            <div className="rounded-xl border border-[var(--hud-border)] bg-[var(--hud-surface-subtle)] p-3.5 space-y-1">
              <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--vital-teal)]">
                Rx Diagnosis (English CMMS Record)
              </div>
              <p className="text-sm font-medium leading-relaxed">{report.diagnosis}</p>
              {report.citation && (
                <div className="text-xs font-mono text-[#22D3EE] pt-1">
                  Citation: {report.citation}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-[var(--hud-border)] bg-[var(--hud-surface-subtle)] p-3.5 space-y-1.5">
              <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--vital-teal)]">
                Treatment &amp; Actions
              </div>
              <ul className="list-disc pl-4 space-y-1 text-xs sm:text-sm text-[var(--hud-text-secondary)]">
                {report.treatmentSteps.map((st, idx) => (
                  <li key={idx}>{st}</li>
                ))}
              </ul>
            </div>

            <div className="rounded-xl border border-[var(--hud-border)] bg-[var(--hud-surface-subtle)] p-3.5 space-y-1.5">
              <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--vital-teal)]">
                Prescribed Parts &amp; Warehouse Bin
              </div>
              {report.parts.length === 0 ? (
                <div className="text-xs text-[var(--hud-text-muted)]">No replacement parts specified</div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {report.parts.map((p) => (
                    <span
                      key={p.partNo}
                      className="px-2.5 py-1 rounded-lg border border-[var(--hud-border)] bg-[var(--hud-chip-bg)] text-xs font-mono"
                    >
                      <strong>{p.partNo}</strong>
                      {p.bin ? ` · Bin ${p.bin}` : ""}
                      {p.name ? ` · ${p.name}` : ""}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {showTechColumn && report.technicianNotes.length > 0 && (
            <div
              lang={report.technicianLanguageHtmlLang}
              className="md:col-span-5 rounded-xl border border-[#A78BFA]/35 bg-[#A78BFA]/8 p-3.5 space-y-2"
            >
              <div className="text-[10px] font-mono uppercase tracking-wider text-[#A78BFA]">
                Technician Language Notes ({report.technicianLanguageLabel})
              </div>
              <div className="space-y-2 text-xs leading-relaxed text-[var(--hud-text-secondary)]">
                {report.technicianNotes.slice(-4).map((note, idx) => (
                  <p key={idx} className="pb-1.5 border-b border-white/10 last:border-b-0 last:pb-0">
                    {note}
                  </p>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
