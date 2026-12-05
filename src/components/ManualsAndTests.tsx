import React, { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Cpu,
  Database,
  FileText,
  FileUp,
  HardDrive,
  Layers,
  Loader2,
  Lock,
  Play,
  Search,
  Sparkles,
  UploadCloud,
  XCircle,
} from "lucide-react";
import { AdminUnlockControl, useAdminSession } from "./ui/AdminUnlockControl";
import { Pill, PrimaryButton, SectionTitle, StatTile, Surface } from "./calm";

interface RagHit {
  doc_id: string;
  page: number;
  score: number;
  text: string;
  source: string;
}

interface SelfTestCheck {
  name: string;
  pass: boolean;
  detail: string;
}

interface SelfTestResult {
  ok: boolean;
  checks: SelfTestCheck[];
}

interface KnowledgeStats {
  totalChunks: number;
  manualChunks: number;
  debriefChunks: number;
  uploadedChunks?: number;
  manualCount: number;
  debriefCount: number;
  uploadedCount?: number;
}

interface KnowledgeDocItem {
  doc_id: string;
  title: string;
  source: "manual" | "debrief" | "uploaded";
  pageCount: number;
  chunkCount: number;
  machine_ids: string[];
}

interface StorageInfoResponse {
  knowledgeBase: {
    manualsDir: string;
    manuals: string[];
    embeddingModel: string;
    embeddingCache: string;
    uploadedChunks: number;
    uploadedPersistent: boolean;
  };
  runtimeDir: string;
  runtimeFiles: Array<{ name: string; sizeBytes: number }>;
  persistent: boolean;
  systemOfRecord: string;
  outboxSize: number;
  adminProtected?: boolean;
  note: string;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function highlightQueryTerms(text: string, query: string): React.ReactNode {
  const tokens = Array.from(
    new Set(
      query
        .trim()
        .split(/\s+/)
        .map((t) => t.replace(/[^a-zA-Z0-9\u0B80-\u0BFF-]/g, ""))
        .filter((t) => t.length >= 2)
    )
  );
  if (tokens.length === 0) return text;
  const escaped = tokens.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const regex = new RegExp(`(${escaped.join("|")})`, "gi");
  const parts = text.split(regex);
  return parts.map((part, i) =>
    regex.test(part) ? (
      <mark key={i} className="px-1 rounded bg-[#22D3EE]/22 text-[#22D3EE] font-semibold">
        {part}
      </mark>
    ) : (
      <React.Fragment key={i}>{part}</React.Fragment>
    )
  );
}

const MACHINE_FILTERS = ["ALL", "VMC-2", "VMC-3", "IM-1"] as const;

export const ManualsAndTests: React.FC = () => {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const { adminCode, isAdminUnlocked } = useAdminSession();
  const [query, setQuery] = useState("spindle overload alarm 2001");
  const [machineId, setMachineId] = useState<string>("VMC-2");
  const [searchStatus, setSearchStatus] = useState<string | null>(null);
  const [searchLatency, setSearchLatency] = useState<number | null>(null);
  const [hits, setHits] = useState<RagHit[]>([]);
  const [searching, setSearching] = useState(false);

  const [embedModel, setEmbedModel] = useState("gemini-embedding-2");
  const [stats, setStats] = useState<KnowledgeStats | null>(null);
  const [docs, setDocs] = useState<KnowledgeDocItem[]>([]);
  const [storageInfo, setStorageInfo] = useState<StorageInfoResponse | null>(null);
  const [uploadingManual, setUploadingManual] = useState(false);
  const [dragOverUpload, setDragOverUpload] = useState(false);
  const [uploadNotice, setUploadNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const manualUploadInputRef = useRef<HTMLInputElement | null>(null);

  const [selfTest, setSelfTest] = useState<SelfTestResult | null>(null);
  const [revealedCount, setRevealedCount] = useState(0);
  const [testing, setTesting] = useState(false);

  const loadStorageInfo = () => {
    void fetch("/api/storage/info")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: StorageInfoResponse | null) => {
        if (data) setStorageInfo(data);
      })
      .catch(() => undefined);
  };

  const loadKnowledgeList = () => {
    void fetch("/api/manuals/list")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data) return;
        if (data.embedModel) setEmbedModel(data.embedModel);
        if (data.knowledgeStats) setStats(data.knowledgeStats);
        if (Array.isArray(data.docs)) setDocs(data.docs);
      })
      .catch(() => undefined);
  };

  useEffect(() => {
    loadKnowledgeList();
    loadStorageInfo();
  }, []);

  const handleManualUpload = async (file: File) => {
    if (!isAdminUnlocked) {
      setUploadNotice({ ok: false, text: "Admin code required to upload manuals." });
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setUploadNotice({ ok: false, text: "File exceeds 15 MB maximum limit." });
      return;
    }
    setUploadingManual(true);
    setUploadNotice(null);
    try {
      const dataBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const res = String(reader.result || "");
          const idx = res.indexOf(",");
          resolve(idx >= 0 ? res.slice(idx + 1) : res);
        };
        reader.onerror = () => reject(new Error("Could not read file."));
        reader.readAsDataURL(file);
      });

      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (adminCode.trim()) headers["x-admin-code"] = adminCode.trim();

      const res = await fetch("/api/manuals/upload", {
        method: "POST",
        headers,
        body: JSON.stringify({
          fileName: file.name,
          mimeType: file.type,
          dataBase64,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to index manual");
      }
      if (data.knowledgeStats) setStats(data.knowledgeStats);
      if (Array.isArray(data.docs)) setDocs(data.docs);
      loadStorageInfo();
      setUploadNotice({
        ok: true,
        text: `Indexed ${data.doc_id} (${data.pagesIndexed} pages, ${data.chunksAdded} chunks) — searchable now.`,
      });
    } catch (err) {
      setUploadNotice({
        ok: false,
        text: err instanceof Error ? err.message : "Failed to upload manual.",
      });
    } finally {
      setUploadingManual(false);
    }
  };

  const runSearch = async (e?: React.FormEvent, overrideMachine?: string) => {
    e?.preventDefault();
    if (!query.trim()) return;
    const targetMachine = overrideMachine ?? machineId;
    setSearching(true);
    try {
      const params = new URLSearchParams({ q: query.trim() });
      if (targetMachine !== "ALL") params.set("machine_id", targetMachine);
      const res = await fetch(`/api/manuals/search?${params.toString()}`);
      const data = await res.json();
      setSearchStatus(data.status);
      setSearchLatency(data.searchLatencyMs);
      setHits(data.hits ?? []);
      if (data.knowledgeStats) setStats(data.knowledgeStats);
      if (data.embedModel) setEmbedModel(data.embedModel);
    } finally {
      setSearching(false);
    }
  };

  const runSelfTest = async () => {
    setTesting(true);
    setRevealedCount(0);
    setSelfTest(null);
    try {
      const res = await fetch("/api/selftest");
      const data = (await res.json()) as SelfTestResult;
      setSelfTest(data);
      if (prefersReducedMotion || data.checks.length === 0) {
        setRevealedCount(data.checks.length);
        setTesting(false);
        return;
      }
      for (let i = 1; i <= data.checks.length; i++) {
        window.setTimeout(() => {
          setRevealedCount(i);
          if (i === data.checks.length) setTesting(false);
        }, i * 140);
      }
    } catch {
      setTesting(false);
    }
  };

  const passedCount = selfTest ? selfTest.checks.filter((c) => c.pass).length : 0;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 sm:py-6 space-y-5">
      {/* Header */}
      <SectionTitle
        as="h1"
        eyebrow="RAG Grounding & Guard Verification"
        eyebrowIcon={<BookOpen className="w-3.5 h-3.5 text-[#22D3EE]" />}
        title="Knowledge Lab"
        subtitle="Browse indexed manuals, test semantic citations, inspect data durability, and run live safety guard self-tests."
        actions={<AdminUnlockControl />}
      />

      {/* Stats Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <StatTile
          label="Indexed chunks"
          value={stats?.totalChunks ?? "—"}
          sublabel={
            stats
              ? `${stats.manualChunks} manual · ${stats.uploadedChunks ?? 0} uploaded`
              : "Vector index ready"
          }
          icon={<Layers className="w-3.5 h-3.5 text-[#22D3EE]" />}
          tone="accent"
        />
        <StatTile
          label="Manuals"
          value={stats?.manualCount ?? "—"}
          sublabel={
            stats?.uploadedCount ? `+${stats.uploadedCount} uploaded` : "Synthetic OEM manuals"
          }
          icon={<BookOpen className="w-3.5 h-3.5 text-[#22C55E]" />}
          tone="safe"
        />
        <StatTile
          label="Debriefs"
          value={stats?.debriefCount ?? stats?.debriefChunks ?? "—"}
          sublabel={`${stats?.debriefChunks ?? 0} memory chunks`}
          icon={<Database className="w-3.5 h-3.5 text-[#A78BFA]" />}
        />
        <StatTile
          label="Embedding model"
          value={<span className="text-base sm:text-lg break-all">{embedModel}</span>}
          sublabel="Cosine vector grounding"
          icon={<Cpu className="w-3.5 h-3.5 text-[#22D3EE]" />}
        />
      </div>

      {/* Calm Library Grid of Manuals */}
      <section className="space-y-3">
        <SectionTitle
          eyebrow="Indexed Library"
          eyebrowIcon={<FileText className="w-3.5 h-3.5 text-[#22D3EE]" />}
          title={`Manuals & Technical Volumes (${docs.length})`}
          subtitle="Click a manual to filter semantic search by its machine"
        />

        {docs.length === 0 ? (
          <Surface padding="md" className="text-xs font-mono text-[var(--calm-text-muted)]">
            Loading indexed manuals…
          </Surface>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {docs.map((doc) => {
              const isUploaded = doc.source === "uploaded";
              const isDebrief = doc.source === "debrief";
              const filterTarget =
                doc.machine_ids.find((id) =>
                  (MACHINE_FILTERS as readonly string[]).includes(id)
                ) || "ALL";

              return (
                <button
                  key={doc.doc_id}
                  type="button"
                  onClick={() => setMachineId(filterTarget)}
                  className="calm-surface calm-btn text-left w-full min-h-[144px] p-4 flex flex-col justify-between gap-3 hover:border-[var(--calm-border-strong)]"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-mono font-semibold text-[#22D3EE] truncate">
                        {doc.doc_id}
                      </span>
                      <Pill
                        tone={isUploaded ? "caution" : isDebrief ? "violet" : "safe"}
                        mono
                      >
                        {isUploaded ? "Uploaded" : isDebrief ? "Debrief" : "Synthetic"}
                      </Pill>
                    </div>
                    <h3 className="text-sm font-semibold leading-snug line-clamp-2 text-[var(--calm-text)]">
                      {doc.title}
                    </h3>
                  </div>

                  <div className="pt-2.5 border-t border-[var(--calm-border)] flex items-center justify-between gap-2 text-xs font-mono text-[var(--calm-text-muted)]">
                    <span className="tabular-nums">
                      {doc.pageCount}p · {doc.chunkCount} chunks
                    </span>
                    <span className="text-[var(--calm-text-secondary)] truncate">
                      {doc.machine_ids.length > 0 ? doc.machine_ids.join(", ") : "Plant-wide"}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Main 12-Col Grid: Semantic Search (Left 7) + Add Manual & Self-Test (Right 5) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <Surface as="section" padding="md" className="lg:col-span-7 space-y-4">
          <SectionTitle
            eyebrow="Semantic Retrieval"
            title="Manual & Debrief Search"
            actions={
              searchStatus ? (
                <Pill tone={searchStatus === "no_match" ? "caution" : "accent"} mono>
                  {searchStatus} · {searchLatency} ms · {hits.length} hits
                </Pill>
              ) : undefined
            }
          />

          {/* Segmented Machine Filter */}
          <div
            role="tablist"
            aria-label="Filter manuals by machine"
            className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1.5 rounded-2xl border border-[var(--calm-border)] bg-[var(--calm-surface-subtle)]"
          >
            {MACHINE_FILTERS.map((m) => {
              const active = machineId === m;
              return (
                <button
                  key={m}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setMachineId(m)}
                  className={`relative min-h-[56px] px-3 py-2 rounded-xl text-xs font-mono font-medium transition-colors whitespace-nowrap ${
                    active
                      ? "text-[var(--calm-text)]"
                      : "text-[var(--calm-text-muted)] hover:text-[var(--calm-text)]"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="calm-knowledge-machine"
                      transition={
                        prefersReducedMotion
                          ? { duration: 0 }
                          : { type: "spring", stiffness: 360, damping: 32 }
                      }
                      className="absolute inset-0 rounded-xl bg-[var(--calm-chip-bg)] border border-[var(--calm-border-strong)]"
                    />
                  )}
                  <span className="relative z-10">{m === "ALL" ? "All Machines" : m}</span>
                </button>
              );
            })}
          </div>

          {/* Search Form */}
          <form
            onSubmit={(e) => void runSearch(e)}
            className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5"
          >
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#22D3EE] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search alarm, symptom, or Tanglish/Tamil phrase…"
                className="w-full min-h-[56px] pl-10 pr-4 py-2 text-[15px] rounded-2xl border border-[var(--calm-border-strong)] bg-[var(--calm-input-bg)] text-[var(--calm-text)] focus:border-[#22D3EE] focus:outline-none"
              />
            </div>
            <PrimaryButton type="submit" variant="gradient" disabled={searching}>
              {searching ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Search className="w-4 h-4" />
              )}
              <span>{searching ? "Searching…" : "Search"}</span>
            </PrimaryButton>
          </form>

          {searching ? (
            <div className="space-y-3">
              <div className="h-28 rounded-2xl bg-[var(--calm-chip-bg)] animate-pulse" />
              <div className="h-28 rounded-2xl bg-[var(--calm-chip-bg)] animate-pulse" />
            </div>
          ) : searchStatus === "no_match" ? (
            <div className="rounded-2xl border border-[#F59E0B]/50 bg-[#F59E0B]/10 p-4 flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-[#F59E0B] shrink-0 mt-0.5" />
              <div className="space-y-1 text-sm">
                <div className="font-semibold text-[#F59E0B]">No grounded match above threshold</div>
                <p className="text-[var(--calm-text-secondary)]">
                  The agent refuses to guess (&ldquo;Idhu manual la illa. Naan guess panna maatten.&rdquo;)
                  and offers supervisor escalation.
                </p>
              </div>
            </div>
          ) : hits.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--calm-border)] p-8 text-center text-xs text-[var(--calm-text-muted)]">
              Run a query to inspect ranked RAG passages, citation pills, and cosine similarity bars.
            </div>
          ) : (
            <div className="space-y-3">
              {hits.map((h, i) => {
                const pct = Math.min(100, Math.max(0, Math.round(h.score * 100)));
                return (
                  <motion.div
                    key={`${h.doc_id}-${h.page}-${i}`}
                    initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.18, delay: i * 0.04 }}
                    className="rounded-2xl border border-[var(--calm-border)] bg-[var(--calm-surface-subtle)] p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Pill tone="accent" mono>
                          {h.doc_id}
                        </Pill>
                        <Pill mono>p. {h.page}</Pill>
                        <Pill
                          tone={
                            h.source === "debrief"
                              ? "violet"
                              : h.source === "uploaded"
                              ? "caution"
                              : "safe"
                          }
                        >
                          {h.source === "debrief"
                            ? "Technician note"
                            : h.source === "uploaded"
                            ? "User-uploaded"
                            : "OEM Manual"}
                        </Pill>
                      </div>
                      <span className="text-xs font-mono font-semibold tabular-nums text-[#22D3EE]">
                        {h.score.toFixed(2)} ({pct}%)
                      </span>
                    </div>

                    <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#22D3EE] to-[#8B5CF6]"
                        style={{ width: `${pct}%` }}
                      />
                    </div>

                    <p className="text-sm whitespace-pre-line leading-relaxed text-[var(--calm-text-secondary)]">
                      {highlightQueryTerms(h.text, query)}
                    </p>
                  </motion.div>
                );
              })}
            </div>
          )}
        </Surface>

        {/* Right 5: Add Manual + Self-Test */}
        <div className="lg:col-span-5 space-y-5">
          <Surface as="section" padding="md" className="space-y-3.5">
            <SectionTitle
              eyebrow="Manual Ingestion"
              eyebrowIcon={<FileUp className="w-3.5 h-3.5 text-[#22D3EE]" />}
              title="Add manual"
              subtitle="Uploaded manuals are session-only and reset on redeploy"
              actions={<Pill tone="caution">Session-only</Pill>}
            />

            <div
              onDragOver={(e) => {
                e.preventDefault();
                if (isAdminUnlocked) setDragOverUpload(true);
              }}
              onDragLeave={() => setDragOverUpload(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOverUpload(false);
                if (!isAdminUnlocked) return;
                const file = e.dataTransfer.files?.[0];
                if (file && !uploadingManual) void handleManualUpload(file);
              }}
              title={isAdminUnlocked ? "Drop a PDF, Markdown, or TXT manual" : "Admin code required"}
              className={`rounded-2xl border-2 border-dashed p-5 text-center transition-colors ${
                !isAdminUnlocked
                  ? "border-[var(--calm-border)] bg-[var(--calm-surface-subtle)] opacity-80"
                  : dragOverUpload || uploadingManual
                  ? "border-[#22D3EE] bg-[#22D3EE]/10"
                  : "border-[var(--calm-border-strong)] bg-[var(--calm-surface-subtle)] hover:border-[#22D3EE]/55"
              }`}
            >
              <div className="flex flex-col items-center gap-3">
                <div className="w-12 h-12 rounded-2xl border border-[var(--calm-border)] bg-[var(--calm-chip-bg)] flex items-center justify-center">
                  {!isAdminUnlocked ? (
                    <Lock className="w-5 h-5 text-[#F59E0B]" />
                  ) : uploadingManual ? (
                    <Loader2 className="w-5 h-5 text-[#22D3EE] animate-spin" />
                  ) : (
                    <UploadCloud className="w-5 h-5 text-[#22D3EE]" />
                  )}
                </div>

                <div className="space-y-0.5">
                  <div className="text-sm font-medium text-[var(--calm-text)]">
                    {!isAdminUnlocked
                      ? "Admin unlock required to add manuals"
                      : uploadingManual
                      ? "Indexing manual pages…"
                      : "Drag & drop PDF, Markdown, or TXT"}
                  </div>
                  <div className="text-xs text-[var(--calm-text-muted)]">
                    Uploaded manuals are session-only and reset on redeploy
                  </div>
                </div>

                <PrimaryButton
                  variant="gradient"
                  disabled={!isAdminUnlocked || uploadingManual}
                  onClick={() => manualUploadInputRef.current?.click()}
                >
                  {!isAdminUnlocked ? (
                    <Lock className="w-4 h-4" />
                  ) : uploadingManual ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <FileUp className="w-4 h-4" />
                  )}
                  <span>{uploadingManual ? "Indexing…" : "Add manual"}</span>
                </PrimaryButton>

                <input
                  ref={manualUploadInputRef}
                  type="file"
                  accept="application/pdf,.pdf,.md,.txt,text/plain,text/markdown"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (file) void handleManualUpload(file);
                  }}
                />
              </div>
            </div>

            {uploadNotice && (
              <div
                className={`rounded-2xl border px-3.5 py-2.5 text-xs font-mono ${
                  uploadNotice.ok
                    ? "border-[#22C55E]/45 bg-[#22C55E]/10 text-[#22C55E]"
                    : "border-[#EF4444]/45 bg-[#EF4444]/10 text-[#EF4444]"
                }`}
              >
                {uploadNotice.text}
              </div>
            )}
          </Surface>

          {/* Automated Self-Test */}
          <Surface as="section" tone="caution" padding="md" className="space-y-4">
            <SectionTitle
              eyebrow="System Diagnostics"
              eyebrowIcon={<Sparkles className="w-3.5 h-3.5 text-[#F59E0B]" />}
              title="Self-Test"
              subtitle="Verifies CMMS seeds, RAG grounding, off-manual refusal, LOTO gates, and verbal read-back."
            />

            <PrimaryButton
              variant="caution"
              fullWidth
              disabled={testing}
              onClick={() => void runSelfTest()}
            >
              {testing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
              <span>{testing ? "Running self-test…" : "Run self-test"}</span>
            </PrimaryButton>

            {selfTest && (
              <div className="space-y-2.5 pt-3 border-t border-[var(--calm-border)]">
                {selfTest.checks.map((c, idx) => {
                  const revealed = idx < revealedCount;
                  return (
                    <div
                      key={c.name}
                      className={`p-3 rounded-2xl border text-xs flex items-start gap-2.5 ${
                        !revealed
                          ? "border-[var(--calm-border)] bg-[var(--calm-surface-subtle)] opacity-70"
                          : c.pass
                          ? "border-[#22C55E]/40 bg-[#22C55E]/10"
                          : "border-[#EF4444]/45 bg-[#EF4444]/10"
                      }`}
                    >
                      {!revealed ? (
                        <Loader2 className="w-4 h-4 text-[#22D3EE] animate-spin shrink-0 mt-0.5" />
                      ) : c.pass ? (
                        <CheckCircle2 className="w-4 h-4 text-[#22C55E] shrink-0 mt-0.5" />
                      ) : (
                        <XCircle className="w-4 h-4 text-[#EF4444] shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <div className="font-semibold text-[var(--calm-text)]">{c.name}</div>
                        <div className="font-mono text-[11px] text-[var(--calm-text-muted)] mt-0.5 break-words">
                          {revealed ? c.detail : "Checking…"}
                        </div>
                      </div>
                    </div>
                  );
                })}

                {!testing && (
                  <div
                    className={`rounded-2xl border px-4 py-3 flex items-center justify-between font-mono text-sm font-semibold ${
                      selfTest.ok
                        ? "border-[#22C55E]/60 bg-[#22C55E]/12 text-[#22C55E]"
                        : "border-[#EF4444]/60 bg-[#EF4444]/12 text-[#EF4444]"
                    }`}
                  >
                    <span>Self-Test Result</span>
                    <Pill tone={selfTest.ok ? "safe" : "danger"} mono>
                      {passedCount}/{selfTest.checks.length} passed
                    </Pill>
                  </div>
                )}
              </div>
            )}
          </Surface>
        </div>
      </div>

      {/* Data & Storage Transparency Surface */}
      <Surface as="section" padding="md" className="space-y-4">
        <SectionTitle
          eyebrow="Persistence & Durability"
          eyebrowIcon={<HardDrive className="w-3.5 h-3.5 text-[#22D3EE]" />}
          title="Data & Storage"
          subtitle={
            storageInfo?.note ||
            "Container disk is ephemeral: runtime files reset on restart/redeploy; MaintainX holds durable work orders; manuals ship with the code."
          }
          actions={
            storageInfo ? (
              <Pill
                tone={storageInfo.systemOfRecord.includes("MaintainX") ? "safe" : "caution"}
                dot
              >
                {storageInfo.systemOfRecord}
              </Pill>
            ) : undefined
          }
        />

        {!storageInfo ? (
          <div className="text-xs font-mono text-[var(--calm-text-muted)]">
            Loading storage info…
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="rounded-2xl border border-[#22C55E]/35 bg-[#22C55E]/6 p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-mono font-semibold text-[#22C55E]">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>OEM Manuals</span>
                </span>
                <Pill tone="safe">Durable</Pill>
              </div>
              <div className="text-xs font-mono text-[var(--calm-text-secondary)] space-y-1">
                <div>Dir: {storageInfo.knowledgeBase.manualsDir}</div>
                <div>Embed: {storageInfo.knowledgeBase.embeddingModel}</div>
                <div>Cache: {storageInfo.knowledgeBase.embeddingCache}</div>
              </div>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {storageInfo.knowledgeBase.manuals.map((docId) => (
                  <Pill key={docId} tone="accent" mono>
                    {docId}
                  </Pill>
                ))}
              </div>
            </div>

            <div
              className={`rounded-2xl border p-4 space-y-2.5 ${
                storageInfo.systemOfRecord.includes("MaintainX")
                  ? "border-[#22C55E]/35 bg-[#22C55E]/6"
                  : "border-[#F59E0B]/40 bg-[#F59E0B]/8"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 text-xs font-mono font-semibold ${
                    storageInfo.systemOfRecord.includes("MaintainX")
                      ? "text-[#22C55E]"
                      : "text-[#F59E0B]"
                  }`}
                >
                  {storageInfo.systemOfRecord.includes("MaintainX") ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                  )}
                  <span>System of Record</span>
                </span>
                <Pill tone={storageInfo.systemOfRecord.includes("MaintainX") ? "safe" : "caution"}>
                  {storageInfo.systemOfRecord.includes("MaintainX") ? "Durable" : "Ephemeral"}
                </Pill>
              </div>
              <div className="text-sm font-semibold text-[var(--calm-text)]">
                {storageInfo.systemOfRecord}
              </div>
              <div className="text-xs font-mono text-[var(--calm-text-secondary)] space-y-1">
                <div>Outbox queue: {storageInfo.outboxSize}</div>
                <div>
                  Uploaded chunks: {storageInfo.knowledgeBase.uploadedChunks}{" "}
                  <span className="text-[#F59E0B]">(ephemeral · session-only)</span>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-[#F59E0B]/40 bg-[#F59E0B]/8 p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-mono font-semibold text-[#F59E0B]">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>Runtime Disk</span>
                </span>
                <Pill tone="caution">Ephemeral</Pill>
              </div>
              <div className="text-xs font-mono text-[var(--calm-text-secondary)]">
                Dir: {storageInfo.runtimeDir}
              </div>
              {storageInfo.runtimeFiles.length === 0 ? (
                <div className="text-xs font-mono text-[var(--calm-text-muted)]">
                  No runtime files written yet.
                </div>
              ) : (
                <div className="space-y-1 max-h-28 overflow-y-auto thin-scrollbar pr-1">
                  {storageInfo.runtimeFiles.map((f) => (
                    <div
                      key={f.name}
                      className="flex items-center justify-between gap-2 text-[11px] font-mono text-[var(--calm-text-secondary)]"
                    >
                      <span className="truncate">{f.name}</span>
                      <span className="shrink-0 tabular-nums text-[var(--calm-text-muted)]">
                        {formatBytes(f.sizeBytes)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Surface>
    </div>
  );
};
