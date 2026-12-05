import React from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  AlertTriangle,
  BookOpen,
  Brain,
  Camera,
  Check,
  ClipboardCheck,
  Copy,
  ExternalLink,
  FileText,
  Loader2,
  Package,
  ShieldAlert,
  Stethoscope,
  Wrench,
  X,
} from "lucide-react";
import { detectUnicodeLanguage, getLanguageMeta, LanguageCode } from "../../i18n/languages";
import type { UiStrings } from "../../i18n/strings";
import type {
  CitationItem,
  ReadbackCardState,
  SparePartRecord,
  ToolActionEvent,
  TranscriptEntry,
} from "../../types";
import type { DiagnosisReportData } from "../DiagnosisReportModal";
import { Pill } from "./Pill";

export interface ConversationStreamProps {
  transcriptContainerRef: React.RefObject<HTMLDivElement | null>;
  transcript: TranscriptEntry[];
  partialUser: string;
  partialAgent: string;
  effectiveLang: LanguageCode;
  ui: UiStrings;
  citations: CitationItem[];
  recentTools: ToolActionEvent[];
  isThinkingActive: boolean;
  readbackCard: ReadbackCardState | null;
  matchedPart: SparePartRecord | null;
  latestPartEvent: ToolActionEvent | null;
  escalatedOverlay: boolean;
  activeMachine: string;
  copiedId: boolean;
  rxReport: DiagnosisReportData | null;
  onOpenCitation: (c: CitationItem) => void;
  onConfirmYes: () => void;
  onConfirmChange: () => void;
  onCopyWorkOrderId: (id: string) => void;
  onOpenRx: () => void;
  onDismissReadback: () => void;
}

function getToolIcon(toolName: string) {
  if (toolName.includes("manual")) return BookOpen;
  if (toolName.includes("parts")) return Package;
  if (toolName.includes("work_order")) return ClipboardCheck;
  if (toolName.includes("debrief")) return Brain;
  return Wrench;
}

export const ConversationStream: React.FC<ConversationStreamProps> = ({
  transcriptContainerRef,
  transcript,
  partialUser,
  partialAgent,
  effectiveLang,
  ui,
  citations,
  recentTools,
  isThinkingActive,
  readbackCard,
  matchedPart,
  latestPartEvent,
  escalatedOverlay,
  activeMachine,
  copiedId,
  rxReport,
  onOpenCitation,
  onConfirmYes,
  onConfirmChange,
  onCopyWorkOrderId,
  onOpenRx,
  onDismissReadback,
}) => {
  const prefersReduced = Boolean(useReducedMotion());
  const htmlLang = getLanguageMeta(effectiveLang).htmlLang;
  const visibleTools = recentTools.slice(0, 6);

  return (
    <div className="rounded-[20px] border border-[var(--calm-border)] bg-[var(--calm-surface)] flex flex-col min-h-[380px] lg:h-[calc(100vh-290px)] lg:min-h-[440px]">
      {/* Compact Agent Steps Timeline Bar */}
      {(visibleTools.length > 0 || isThinkingActive) && (
        <div className="px-4 py-2.5 border-b border-[var(--calm-border)] flex items-center gap-2 overflow-x-auto no-scrollbar shrink-0">
          {isThinkingActive && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-[#8B5CF6]/45 bg-[#8B5CF6]/12 text-[#A78BFA] text-xs font-mono shrink-0">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>…</span>
            </span>
          )}
          {visibleTools.map((evt) => {
            const Icon = getToolIcon(evt.tool);
            const toneCls =
              evt.status === "ok"
                ? "border-[#22C55E]/35 bg-[#22C55E]/10 text-[#22C55E]"
                : evt.status === "refused" || evt.status === "error"
                ? "border-[#EF4444]/40 bg-[#EF4444]/10 text-[#EF4444]"
                : "border-[#F59E0B]/40 bg-[#F59E0B]/10 text-[#F59E0B]";
            return (
              <span
                key={evt.id}
                title={evt.summary}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-mono whitespace-nowrap shrink-0 ${toneCls}`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{evt.tool}</span>
                {evt.status === "ok" && <Check className="w-3 h-3 shrink-0" />}
                <span className="opacity-80 tabular-nums">{evt.latency_ms}ms</span>
              </span>
            );
          })}
        </div>
      )}

      {/* Main Scrollable Stream */}
      <div
        ref={transcriptContainerRef}
        aria-live="polite"
        className="flex-1 overflow-y-auto thin-scrollbar p-4 sm:p-5 space-y-4"
      >
        {/* Escalation Generative Card (inline, high contrast) */}
        {escalatedOverlay && (
          <div
            role="alert"
            className="safety-priority-surface rounded-[20px] border-2 border-[#EF4444] p-4 flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="w-5 h-5 text-[#EF4444] shrink-0" />
              <div className="font-mono text-sm font-bold text-[#EF4444]">
                ESCALATE · {activeMachine}
              </div>
            </div>
            <Pill tone="danger" mono>
              LOTO
            </Pill>
          </div>
        )}

        {/* Inline Read-Back Confirmation or Created Work-Order Generative Card */}
        <AnimatePresence mode="wait">
          {readbackCard && (
            <motion.div
              key={`${readbackCard.mode}-${readbackCard.wo_id || readbackCard.debrief_id || "rb"}`}
              initial={prefersReduced ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReduced ? undefined : { opacity: 0, y: -8 }}
              transition={{ duration: 0.22 }}
              className={`safety-priority-surface rounded-[20px] border-2 p-4 sm:p-5 space-y-3 ${
                readbackCard.mode === "confirming" ? "border-[#F59E0B]" : "border-[#22C55E]"
              }`}
            >
              {readbackCard.mode === "confirming" ? (
                <div lang={htmlLang} className="space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-xs font-mono font-bold uppercase tracking-wider text-[#F59E0B]">
                      {ui.readbackTitle}
                    </span>
                    <Pill tone="caution" mono>
                      {ui.readbackWaiting}
                    </Pill>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                    <div className="p-2.5 rounded-2xl border border-[var(--calm-border)] bg-[var(--calm-surface-subtle)]">
                      <div className="text-[10px] font-mono text-[var(--calm-text-muted)]">
                        {ui.readbackMachine}
                      </div>
                      <div className="font-mono font-bold mt-0.5 text-[var(--calm-text)]">
                        {readbackCard.machine_id}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-2xl border border-[var(--calm-border)] bg-[var(--calm-surface-subtle)]">
                      <div className="text-[10px] font-mono text-[var(--calm-text-muted)]">
                        {ui.readbackPriority}
                      </div>
                      <div className="font-mono font-bold mt-0.5 text-[var(--calm-text)]">
                        {readbackCard.priority || "medium"}
                      </div>
                    </div>
                    <div className="col-span-2 p-2.5 rounded-2xl border border-[var(--calm-border)] bg-[var(--calm-surface-subtle)]">
                      <div className="text-[10px] font-mono text-[var(--calm-text-muted)]">
                        {ui.readbackFault}
                      </div>
                      <div className="font-medium mt-0.5 text-[var(--calm-text)]">
                        {readbackCard.fault_summary}
                      </div>
                    </div>
                    {readbackCard.parts_needed && readbackCard.parts_needed.length > 0 && (
                      <div className="col-span-2 sm:col-span-4 p-2.5 rounded-2xl border border-[var(--calm-border)] bg-[var(--calm-surface-subtle)]">
                        <div className="text-[10px] font-mono text-[var(--calm-text-muted)]">
                          {ui.readbackParts}
                        </div>
                        <div className="font-mono mt-0.5 text-[var(--calm-text)]">
                          {readbackCard.parts_needed.join(", ")}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Big glove-friendly Yes / Change actions wired to existing confirm path */}
                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={onConfirmYes}
                      className="calm-btn min-h-[56px] rounded-2xl bg-[#22C55E] text-[#0B0D10] text-sm font-bold inline-flex items-center justify-center gap-2"
                    >
                      <Check className="w-4 h-4 stroke-[2.5]" />
                      <span>Yes</span>
                    </button>
                    <button
                      type="button"
                      onClick={onConfirmChange}
                      className="calm-btn min-h-[56px] rounded-2xl border border-[var(--calm-border-strong)] bg-[var(--calm-chip-bg)] text-[var(--calm-text)] text-sm font-semibold inline-flex items-center justify-center gap-2"
                    >
                      <span>Change</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--calm-border)]">
                    <div className="flex items-center gap-2 flex-wrap">
                      <ClipboardCheck className="w-5 h-5 text-[#22C55E] shrink-0" />
                      <span className="text-base font-mono font-bold text-[#22C55E]">
                        {readbackCard.wo_id || readbackCard.debrief_id}
                      </span>
                      <Pill
                        tone={readbackCard.cmms_sync === "queued" ? "caution" : "safe"}
                        mono
                      >
                        {readbackCard.cmms_sync === "queued"
                          ? "Queued"
                          : readbackCard.cmms_provider === "maintainx"
                          ? "Synced"
                          : "Local"}
                      </Pill>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {readbackCard.cmms_url && (
                        <a
                          href={readbackCard.cmms_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="calm-btn min-h-[56px] px-4 rounded-2xl border border-[#22C55E]/50 bg-[#22C55E]/14 text-[#22C55E] text-xs font-semibold inline-flex items-center gap-1.5"
                        >
                          <ExternalLink className="w-4 h-4" />
                          <span>MaintainX</span>
                        </a>
                      )}
                      {readbackCard.wo_id && (
                        <button
                          type="button"
                          onClick={() => onCopyWorkOrderId(readbackCard.wo_id!)}
                          aria-label="Copy ID"
                          className="calm-btn min-h-[56px] px-4 rounded-2xl bg-[#22C55E] text-[#0B0D10] text-xs font-bold inline-flex items-center gap-1.5"
                        >
                          {copiedId ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                          <span>{readbackCard.wo_id}</span>
                        </button>
                      )}
                      {rxReport && (
                        <button
                          type="button"
                          onClick={onOpenRx}
                          className="calm-btn min-h-[56px] px-4 rounded-2xl border border-[#22D3EE]/50 bg-[#22D3EE]/12 text-[#22D3EE] text-xs font-semibold inline-flex items-center gap-1.5"
                        >
                          <Stethoscope className="w-4 h-4" />
                          <span>Rx</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={onDismissReadback}
                        aria-label="Close"
                        className="calm-btn min-h-[56px] min-w-[56px] rounded-2xl border border-[var(--calm-border)] flex items-center justify-center text-[var(--calm-text-muted)]"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-[var(--calm-text-secondary)]">
                    <span>{readbackCard.machine_id}</span>
                    {readbackCard.priority && (
                      <>
                        <span>·</span>
                        <span>{readbackCard.priority}</span>
                      </>
                    )}
                    <span>·</span>
                    <span className="text-[#22C55E] font-semibold">LOTO ✓</span>
                  </div>
                  {readbackCard.fault_summary && (
                    <p className="text-sm text-[var(--calm-text)] leading-relaxed">
                      {readbackCard.fault_summary}
                    </p>
                  )}
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Inline Spare Part Generative Card */}
        {(matchedPart || latestPartEvent) && (
          <div className="rounded-[20px] border border-[var(--calm-border)] bg-[var(--calm-surface-subtle)] p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-10 h-10 rounded-xl bg-[#22D3EE]/12 text-[#22D3EE] flex items-center justify-center shrink-0">
                <Package className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-sm font-semibold text-[var(--calm-text)]">
                    {matchedPart ? matchedPart.part_no : ui.readbackParts}
                  </span>
                  {matchedPart && (
                    <Pill tone={matchedPart.stock > 0 ? "safe" : "danger"} mono>
                      {matchedPart.stock}
                    </Pill>
                  )}
                </div>
                <p className="text-xs text-[var(--calm-text-secondary)] truncate">
                  {matchedPart
                    ? `${matchedPart.name} · ${matchedPart.bin}`
                    : latestPartEvent?.summary}
                </p>
              </div>
            </div>
            <Pill tone="neutral" mono>
              {latestPartEvent?.summary?.toLowerCase().includes("maintainx")
                ? "MaintainX"
                : "Local"}
            </Pill>
          </div>
        )}

        {/* Empty State */}
        {transcript.length === 0 && !partialUser && !partialAgent ? (
          <div className="min-h-[240px] flex flex-col items-center justify-center text-center px-4 py-8">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#22D3EE]/20 to-[#8B5CF6]/20 border border-[var(--calm-border)] flex items-center justify-center mb-3">
              <BookOpen className="w-5 h-5 text-[#22D3EE]" />
            </div>
            <p lang={htmlLang} className="text-base font-medium text-[var(--calm-text)]">
              {ui.readyFloor}
            </p>
            <p lang={htmlLang} className="text-xs text-[var(--calm-text-muted)] mt-1.5 max-w-sm">
              &ldquo;{ui.quickChips[0]}&rdquo;
            </p>
          </div>
        ) : (
          <div className="space-y-3.5">
            {transcript.map((entry) => {
              if (entry.role === "system") {
                const isAmber = entry.variant === "amber";
                return (
                  <div key={entry.id} className="flex justify-center">
                    <span
                      className={`px-3 py-1 rounded-full border text-xs font-mono inline-flex items-center gap-1.5 ${
                        isAmber
                          ? "border-[#F59E0B]/55 bg-[#F59E0B]/12 text-[#F59E0B] font-semibold"
                          : "border-[var(--calm-border)] bg-[var(--calm-chip-bg)] text-[var(--calm-text-secondary)]"
                      }`}
                    >
                      {entry.icon === "shield" && <ShieldAlert className="w-3.5 h-3.5 shrink-0" />}
                      <span>{entry.text}</span>
                    </span>
                  </div>
                );
              }

              const isUser = entry.role === "user";
              return (
                <div
                  key={entry.id}
                  className={`flex ${isUser ? "justify-end" : "justify-start gap-2.5"}`}
                >
                  {!isUser && (
                    <div
                      className="w-7 h-7 rounded-full shrink-0 mt-1 bg-gradient-to-br from-[#22D3EE] to-[#8B5CF6] opacity-90"
                      aria-hidden="true"
                    />
                  )}
                  <div
                    className={`max-w-[88%] rounded-[20px] px-4 py-3 text-[15px] leading-relaxed ${
                      isUser
                        ? "bg-[#8B5CF6]/14 border border-[#8B5CF6]/30 text-[var(--calm-text)] rounded-br-md"
                        : "bg-[var(--calm-surface-subtle)] border border-[var(--calm-border)] text-[var(--calm-text)] rounded-bl-md"
                    }`}
                  >
                    <p
                      lang={getLanguageMeta(entry.lang || effectiveLang).htmlLang}
                      className="whitespace-pre-wrap flex items-start gap-2"
                    >
                      {entry.icon === "camera" && (
                        <Camera className="w-4 h-4 shrink-0 mt-1 text-[#A78BFA]" />
                      )}
                      {entry.icon === "doc" && (
                        <FileText className="w-4 h-4 shrink-0 mt-1 text-[#22D3EE]" />
                      )}
                      <span>{entry.text}</span>
                    </p>

                    {entry.imageUrl && (
                      <img
                        src={entry.imageUrl}
                        alt=""
                        className="mt-2.5 rounded-xl max-h-40 w-auto border border-[var(--calm-border)] object-cover"
                      />
                    )}

                    {/* Inline Citation Generative Cards with Score Bar */}
                    {entry.citations && entry.citations.length > 0 && (
                      <div className="mt-3 pt-2.5 border-t border-[var(--calm-border)] grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {entry.citations.map((c, idx) => {
                          const pct = Math.min(100, Math.max(8, Math.round((c.score || 0.7) * 100)));
                          return (
                            <button
                              key={`${c.doc_id}-${c.page}-${idx}`}
                              type="button"
                              onClick={() => onOpenCitation(c)}
                              className="calm-btn min-h-[56px] p-2.5 rounded-2xl border border-[#22D3EE]/35 bg-[#22D3EE]/8 hover:bg-[#22D3EE]/14 text-left space-y-1.5"
                            >
                              <div className="flex items-center justify-between gap-2 text-xs font-mono text-[#22D3EE]">
                                <span className="inline-flex items-center gap-1.5 truncate">
                                  <BookOpen className="w-3.5 h-3.5 shrink-0" />
                                  <span className="truncate">{c.doc_id}</span>
                                </span>
                                <span className="shrink-0">p.{c.page}</span>
                              </div>
                              <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-gradient-to-r from-[#22D3EE] to-[#8B5CF6]"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    <div className="mt-1.5 text-[10px] font-mono text-[var(--calm-text-muted)] text-right">
                      {entry.timestamp}
                    </div>
                  </div>
                </div>
              );
            })}

            {partialUser && (
              <div className="flex justify-end">
                <div
                  lang={getLanguageMeta(detectUnicodeLanguage(partialUser) || effectiveLang).htmlLang}
                  className="max-w-[85%] rounded-[20px] border border-dashed border-[#8B5CF6]/45 bg-[#8B5CF6]/10 px-4 py-2.5 text-sm text-[var(--calm-text)]"
                >
                  {partialUser}
                  <span className="inline-block w-1.5 h-3.5 ml-1 bg-[#A78BFA] animate-pulse align-middle" />
                </div>
              </div>
            )}

            {partialAgent && (
              <div className="flex justify-start gap-2.5">
                <div
                  className="w-7 h-7 rounded-full shrink-0 mt-1 bg-gradient-to-br from-[#22D3EE] to-[#8B5CF6] animate-pulse"
                  aria-hidden="true"
                />
                <div
                  lang={getLanguageMeta(detectUnicodeLanguage(partialAgent) || effectiveLang).htmlLang}
                  className="max-w-[85%] rounded-[20px] border border-dashed border-[#22D3EE]/45 bg-[#22D3EE]/10 px-4 py-2.5 text-sm text-[var(--calm-text)]"
                >
                  {partialAgent}
                  <span className="inline-block w-1.5 h-3.5 ml-1 bg-[#22D3EE] animate-pulse align-middle" />
                </div>
              </div>
            )}
          </div>
        )}

        {/* Latest Grounding Citation Quick Strip if citations exist outside message list */}
        {citations.length > 0 && transcript.every((t) => !t.citations?.length) && (
          <div className="flex flex-wrap gap-2 pt-2">
            {citations.slice(0, 3).map((c, idx) => (
              <button
                key={`latest-${c.doc_id}-${c.page}-${idx}`}
                type="button"
                onClick={() => onOpenCitation(c)}
                className="calm-btn min-h-[56px] px-3.5 rounded-2xl border border-[#22D3EE]/35 bg-[#22D3EE]/10 text-xs font-mono text-[#22D3EE] inline-flex items-center gap-2"
              >
                <BookOpen className="w-4 h-4 shrink-0" />
                <span>
                  {c.doc_id} · p.{c.page}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
