import React from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  AlertTriangle,
  BookOpen,
  Box,
  Check,
  ClipboardCheck,
  Copy,
  ExternalLink,
  FileText,
  Film,
  Pencil,
  X,
} from "lucide-react";
import type {
  CitationItem,
  ReadbackCardState,
  SparePartRecord,
  ToolActionEvent,
} from "../../types";
import type { DiagnosisReportData } from "../DiagnosisReportModal";

export interface LatestMediaFinding {
  mediaId: string;
  machine: string;
  summary: string;
  findings: string[];
  kind: "video" | "image";
  durationSec?: number;
  thumbnailUrl?: string;
  storageUrl?: string | null;
}

export interface PictureCardsProps {
  readbackCard: ReadbackCardState | null;
  citations: CitationItem[];
  matchedPart: SparePartRecord | null;
  latestPartEvent: ToolActionEvent | null;
  escalatedOverlay: boolean;
  activeMachine: string;
  copiedId: boolean;
  rxReport: DiagnosisReportData | null;
  latestMedia: LatestMediaFinding | null;
  onOpenCitation: (cite: CitationItem) => void;
  onConfirmYes: () => void;
  onConfirmChange: () => void;
  onCopyWorkOrderId: (woId: string) => void;
  onOpenRx: () => void;
  onDismissReadback: () => void;
}

export const PictureCards: React.FC<PictureCardsProps> = ({
  readbackCard,
  citations,
  matchedPart,
  latestPartEvent,
  escalatedOverlay,
  activeMachine,
  copiedId,
  rxReport,
  latestMedia,
  onOpenCitation,
  onConfirmYes,
  onConfirmChange,
  onCopyWorkOrderId,
  onOpenRx,
  onDismissReadback,
}) => {
  const prefersReducedMotion = Boolean(useReducedMotion());

  const hasAnyCard =
    Boolean(readbackCard) ||
    escalatedOverlay ||
    citations.length > 0 ||
    Boolean(matchedPart || latestPartEvent) ||
    Boolean(latestMedia);

  if (!hasAnyCard) return null;

  const animProps = prefersReducedMotion
    ? {}
    : {
        initial: { opacity: 0, y: 12, scale: 0.98 },
        animate: { opacity: 1, y: 0, scale: 1 },
        exit: { opacity: 0, y: 8, scale: 0.98 },
        transition: { duration: 0.2 },
      };

  return (
    <div className="space-y-3" aria-label="Visual cards">
      <AnimatePresence mode="popLayout">
        {/* 1) READ-BACK CONFIRMATION CARD — Safety Priority, BIG >= 64px green ✓ and orange ✎ */}
        {readbackCard && readbackCard.mode === "confirming" && (
          <motion.div
            key="readback-confirm"
            {...animProps}
            role="alertdialog"
            aria-label="Confirm work order"
            className="safety-priority-surface rounded-[24px] border-2 border-[#F59E0B] p-4 space-y-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-12 h-12 rounded-2xl bg-[#F59E0B] text-[#0B0D10] flex items-center justify-center shrink-0">
                  <ClipboardCheck className="w-7 h-7" strokeWidth={2.4} />
                </div>
                <div className="min-w-0">
                  <div className="font-mono text-base font-extrabold text-[#F59E0B]">
                    {readbackCard.machine_id}
                    {readbackCard.priority ? ` · ${readbackCard.priority.toUpperCase()}` : ""}
                  </div>
                  <p className="text-sm font-semibold text-[var(--calm-text)] leading-snug line-clamp-2">
                    {readbackCard.fault_summary}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onDismissReadback}
                aria-label="Close"
                className="calm-btn min-h-[44px] min-w-[44px] rounded-xl border border-[var(--calm-border)] flex items-center justify-center text-[var(--calm-text-muted)]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {Array.isArray(readbackCard.parts_needed) && readbackCard.parts_needed.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {readbackCard.parts_needed.map((part) => (
                  <span
                    key={part}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[var(--calm-chip-bg)] border border-[var(--calm-border)] font-mono text-xs font-bold text-[var(--calm-text)]"
                  >
                    <Box className="w-3.5 h-3.5 text-[#22D3EE]" />
                    <span>{part}</span>
                  </span>
                ))}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                onClick={onConfirmYes}
                aria-label="Confirm"
                className="calm-btn min-h-[68px] rounded-2xl bg-[#22C55E] hover:bg-[#16A34A] text-[#052E16] font-extrabold text-2xl flex items-center justify-center gap-2 shadow-lg"
              >
                <Check className="w-8 h-8" strokeWidth={3.2} />
                <span>✓</span>
              </button>
              <button
                type="button"
                onClick={onConfirmChange}
                aria-label="Edit"
                className="calm-btn min-h-[68px] rounded-2xl bg-[#F59E0B] hover:bg-[#D97706] text-[#0B0D10] font-extrabold text-2xl flex items-center justify-center gap-2 shadow-lg"
              >
                <Pencil className="w-7 h-7" strokeWidth={2.6} />
                <span>✎</span>
              </button>
            </div>
          </motion.div>
        )}

        {/* 2) WORK ORDER / DEBRIEF CREATED CARD */}
        {readbackCard &&
          (readbackCard.mode === "created" || readbackCard.mode === "debrief_saved") && (
            <motion.div
              key="wo-created"
              {...animProps}
              className="safety-priority-surface rounded-[24px] border-2 border-[#22C55E] p-4 space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-12 h-12 rounded-2xl bg-[#22C55E] text-[#052E16] flex items-center justify-center shrink-0">
                    <ClipboardCheck className="w-7 h-7" strokeWidth={2.5} />
                  </div>
                  <div className="min-w-0">
                    <div className="font-mono text-base font-extrabold text-[#22C55E]">
                      {readbackCard.wo_id || readbackCard.debrief_id} · {readbackCard.machine_id}
                    </div>
                    <p className="text-sm font-medium text-[var(--calm-text)] leading-snug line-clamp-2">
                      {readbackCard.fault_summary}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onDismissReadback}
                  aria-label="Close"
                  className="calm-btn min-h-[44px] min-w-[44px] rounded-xl border border-[var(--calm-border)] flex items-center justify-center text-[var(--calm-text-muted)]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {readbackCard.wo_id && (
                  <button
                    type="button"
                    onClick={() => onCopyWorkOrderId(readbackCard.wo_id!)}
                    aria-label="Copy work order ID"
                    className="calm-btn min-h-[64px] flex-1 min-w-[100px] px-3 rounded-2xl border border-[var(--calm-border-strong)] bg-[var(--calm-chip-bg)] text-[var(--calm-text)] font-mono text-xs font-bold inline-flex items-center justify-center gap-2"
                  >
                    {copiedId ? (
                      <Check className="w-5 h-5 text-[#22C55E]" />
                    ) : (
                      <Copy className="w-5 h-5 text-[#22D3EE]" />
                    )}
                    <span>{readbackCard.wo_id}</span>
                  </button>
                )}

                {rxReport && (
                  <button
                    type="button"
                    onClick={onOpenRx}
                    aria-label="Diagnosis Rx"
                    className="calm-btn min-h-[64px] min-w-[84px] px-4 rounded-2xl border border-[#22D3EE]/50 bg-[#22D3EE]/15 text-[#22D3EE] font-mono text-sm font-extrabold inline-flex items-center justify-center gap-1.5"
                  >
                    <FileText className="w-5 h-5" />
                    <span>Rx</span>
                  </button>
                )}

                {readbackCard.cmms_url && (
                  <a
                    href={readbackCard.cmms_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="MaintainX"
                    className="calm-btn min-h-[64px] flex-1 min-w-[120px] px-3.5 rounded-2xl bg-[#22C55E] text-[#052E16] font-mono text-xs font-extrabold inline-flex items-center justify-center gap-1.5"
                  >
                    <ExternalLink className="w-5 h-5" />
                    <span>MaintainX</span>
                  </a>
                )}
              </div>
            </motion.div>
          )}

        {/* 3) ESCALATION CARD */}
        {escalatedOverlay && (
          <motion.div
            key="escalation-card"
            {...animProps}
            role="alert"
            className="safety-priority-surface rounded-[22px] border-2 border-[#EF4444] p-3.5 flex items-center gap-3"
          >
            <div className="w-12 h-12 rounded-2xl bg-[#EF4444] text-white flex items-center justify-center shrink-0">
              <AlertTriangle className="w-7 h-7" />
            </div>
            <div className="min-w-0">
              <div className="font-mono text-base font-extrabold text-[#EF4444]">
                {activeMachine}
              </div>
              <div className="font-mono text-xs text-[var(--calm-text-secondary)]">
                ESCALATE
              </div>
            </div>
          </motion.div>
        )}

        {/* 4) MANUAL CITATION CARDS — Book icon + doc_id + page */}
        {citations.length > 0 && (
          <motion.div key="citations-strip" {...animProps} className="space-y-2">
            {citations.slice(0, 3).map((cite, i) => (
              <button
                key={`${cite.doc_id}_${cite.page}_${i}`}
                type="button"
                onClick={() => onOpenCitation(cite)}
                className="calm-btn w-full min-h-[64px] rounded-[20px] border border-[#22D3EE]/40 bg-[var(--calm-surface-strong)] hover:border-[#22D3EE] p-3 flex items-center gap-3 text-left"
              >
                <div className="w-12 h-12 rounded-2xl bg-[#22D3EE]/15 text-[#22D3EE] flex items-center justify-center shrink-0">
                  <BookOpen className="w-6 h-6" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-mono text-sm font-extrabold text-[var(--calm-text)] truncate">
                    {cite.doc_id}
                  </div>
                  <div className="font-mono text-xs text-[#22D3EE] font-bold">
                    p.{cite.page}
                  </div>
                </div>
              </button>
            ))}
          </motion.div>
        )}

        {/* 5) SPARE PART CARD — Box icon + part_no + stock + bin */}
        {(matchedPart || latestPartEvent) && (
          <motion.div
            key="spare-part-card"
            {...animProps}
            className="rounded-[20px] border border-[var(--calm-border-strong)] bg-[var(--calm-surface-strong)] p-3.5 flex items-center gap-3"
          >
            <div className="w-12 h-12 rounded-2xl bg-[#8B5CF6]/18 text-[#A78BFA] flex items-center justify-center shrink-0">
              <Box className="w-6 h-6" />
            </div>
            {matchedPart ? (
              <div className="min-w-0 flex-1 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-mono text-sm font-extrabold text-[var(--calm-text)] truncate">
                    {matchedPart.part_no}
                  </div>
                  <div className="font-mono text-xs text-[var(--calm-text-muted)] truncate">
                    {matchedPart.bin}
                  </div>
                </div>
                <div
                  className={`px-3 py-1.5 rounded-xl font-mono text-base font-extrabold tabular-nums shrink-0 ${
                    matchedPart.stock > 0
                      ? "bg-[#22C55E]/18 text-[#22C55E] border border-[#22C55E]/40"
                      : "bg-[#EF4444]/18 text-[#EF4444] border border-[#EF4444]/40"
                  }`}
                >
                  {matchedPart.stock}
                </div>
              </div>
            ) : (
              <div className="min-w-0 flex-1 font-mono text-xs text-[var(--calm-text-secondary)] line-clamp-2">
                {latestPartEvent?.summary}
              </div>
            )}
          </motion.div>
        )}

        {/* 6) LATEST VIDEO / MEDIA ANALYSIS CARD — thumbnail/first frame, duration, summary, findings chips */}
        {latestMedia && (
          <motion.div
            key={`media-${latestMedia.mediaId}`}
            {...animProps}
            className="rounded-[22px] border border-[#22D3EE]/50 bg-[var(--calm-surface-strong)] overflow-hidden"
          >
            {(latestMedia.thumbnailUrl || latestMedia.storageUrl) && (
              <div className="relative aspect-video bg-black flex items-center justify-center overflow-hidden">
                {latestMedia.thumbnailUrl ? (
                  <img
                    src={latestMedia.thumbnailUrl}
                    alt={`${latestMedia.machine} ${latestMedia.kind}`}
                    className="w-full h-full object-cover"
                  />
                ) : latestMedia.kind === "video" && latestMedia.storageUrl ? (
                  <video
                    src={`/api/media/${latestMedia.mediaId}/file`}
                    preload="metadata"
                    muted
                    playsInline
                    className="w-full h-full object-cover"
                  />
                ) : latestMedia.storageUrl ? (
                  <img
                    src={latestMedia.storageUrl}
                    alt={`${latestMedia.machine} ${latestMedia.kind}`}
                    className="w-full h-full object-cover"
                  />
                ) : null}

                <div className="absolute top-2.5 left-2.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-black/75 border border-white/15 text-xs font-mono font-extrabold text-[#22D3EE]">
                  <Film className="w-3.5 h-3.5" />
                  <span>{latestMedia.machine}</span>
                </div>
                {typeof latestMedia.durationSec === "number" && latestMedia.durationSec > 0 && (
                  <div className="absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded-lg bg-black/80 border border-white/15 font-mono text-xs font-extrabold text-white tabular-nums">
                    {latestMedia.durationSec}s
                  </div>
                )}
              </div>
            )}

            <div className="p-3.5 space-y-2.5">
              {!(latestMedia.thumbnailUrl || latestMedia.storageUrl) && (
                <div className="flex items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-2 font-mono text-xs font-extrabold text-[#22D3EE]">
                    <Film className="w-4 h-4" />
                    <span>{latestMedia.machine}</span>
                  </div>
                  {typeof latestMedia.durationSec === "number" && latestMedia.durationSec > 0 && (
                    <span className="px-2 py-0.5 rounded-lg bg-[var(--calm-chip-bg)] border border-[var(--calm-border)] font-mono text-xs font-bold text-[var(--calm-text)] tabular-nums">
                      {latestMedia.durationSec}s
                    </span>
                  )}
                </div>
              )}

              <p className="text-xs font-medium text-[var(--calm-text)] leading-relaxed">
                {latestMedia.summary}
              </p>

              {latestMedia.findings.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {latestMedia.findings.slice(0, 4).map((f, idx) => (
                    <span
                      key={idx}
                      className="px-2.5 py-1 rounded-xl bg-[#22D3EE]/12 border border-[#22D3EE]/35 text-[11px] font-medium text-[var(--calm-text)]"
                    >
                      {f}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
