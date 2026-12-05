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
import {
  AdminUnlockControl,
  HoloButton,
  HoloChip,
  HoloPanel,
  HoloStat,
  SectionHeader,
  TabStage,
  useAdminSession,
} from "./ui";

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
      <mark key={i} className="px-1 rounded bg-[#22D3EE]/25 text-[#22D3EE] font-semibold">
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
        }, i * 150);
      }
    } catch {
      setTesting(false);
    }
  };

  const passedCount = selfTest ? selfTest.checks.filter((c) => c.pass).length : 0;

  return (
    <TabStage className="max-w-7xl mx-auto px-4 sm:px-6 py-5 sm:py-6 space-y-5">
      {/* Header */}
      <SectionHeader
        as="h1"
        eyebrow="RAG GROUNDING & GUARD VERIFICATION"
        eyebrowIcon={<BookOpen className="w-3.5 h-3.5 shrink-0" />}
        title="Knowledge Lab"
        subtitle="Inspect indexed OEM manuals, verify semantic citations, inspect data storage durability, and run live safety guard self-tests."
        actions={<AdminUnlockControl />}
      />

      {/* Knowledge Base Stats Row (4 HoloStat Tiles) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <HoloStat
          label="Indexed Chunks"
          value={stats?.totalChunks ?? "—"}
          sublabel={
            stats
              ? `${stats.manualChunks} manual · ${stats.uploadedChunks ?? 0} uploaded`
              : "Vector index ready"
          }
          icon={<Layers className="w-3.5 h-3.5 text-[#22D3EE]" />}
          tone="cyan"
          edgeGlow
        />
        <HoloStat
          label="Manuals"
          value={stats?.manualCount ?? "—"}
          sublabel={
            stats?.uploadedCount
              ? `+${stats.uploadedCount} user-uploaded`
              : "Synthetic OEM manuals"
          }
          icon={<BookOpen className="w-3.5 h-3.5 text-[#2DD4BF]" />}
          tone="emerald"
          edgeGlow
        />
        <HoloStat
          label="Debriefs"
          value={stats?.debriefCount ?? stats?.debriefChunks ?? "—"}
          sublabel={`${stats?.debriefChunks ?? 0} memory chunks`}
          icon={<Database className="w-3.5 h-3.5 text-[#A78BFA]" />}
          tone="violet"
          edgeGlow
        />
        <HoloStat
          label="Embedding Model"
          value={<span className="text-base sm:text-lg break-all">{embedModel}</span>}
          sublabel="Cosine vector grounding"
          icon={<Cpu className="w-3.5 h-3.5 text-[#22D3EE]" />}
          tone="cyan"
          edgeGlow
        />
      </div>

      {/* Indexed Manuals as 3D-Tilt Book Cards */}
      <section className="space-y-3">
        <SectionHeader
          eyebrow="INDEXED LIBRARY"
          eyebrowIcon={<FileText className="w-3.5 h-3.5 shrink-0" />}
          title={`Manuals & Technical Volumes (${docs.length})`}
          subtitle="Hover to inspect volume · click a manual to filter search by its machine"
        />

        {docs.length === 0 ? (
          <HoloPanel tone="neutral" className="text-xs font-mono text-[var(--hud-text-muted)]">
            Loading indexed manuals…
          </HoloPanel>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 holo-book-scene">
            {docs.map((doc) => {
              const isUploaded = doc.source === "uploaded";
              const isDebrief = doc.source === "debrief";
              const accentBar = isUploaded
                ? "from-[#2DD4BF] to-[#22D3EE]"
                : isDebrief
                ? "from-[#A78BFA] to-[#22D3EE]"
                : "from-[#22D3EE] to-[#38BDF8]";

              const filterTarget =
                doc.machine_ids.find((id) =>
                  (MACHINE_FILTERS as readonly string[]).includes(id)
                ) || "ALL";

              return (
                <button
                  key={doc.doc_id}
                  type="button"
                  onClick={() => {
                    setMachineId(filterTarget);
                  }}
                  className="holo-book-card group text-left w-full min-h-[156px] rounded-2xl border border-[#22D3EE]/30 bg-[var(--hud-surface-strong)] overflow-hidden flex flex-col justify-between p-4 pl-6 shadow-[0_8px_24px_rgba(0,0,0,0.24)] cursor-pointer"
                >
                  {/* Book spine binding on left edge */}
                  <span
                    aria-hidden="true"
                    className={`absolute left-0 top-0 bottom-0 w-2.5 bg-gradient-to-b ${accentBar} opacity-85`}
                  />
                  {/* Subtle page-edge lines on right edge */}
                  <span
                    aria-hidden="true"
                    className="absolute right-0 top-3 bottom-3 w-[3px] border-l border-r border-white/15 opacity-55"
                  />

                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-mono font-bold text-[#22D3EE] truncate">
                        {doc.doc_id}
                      </span>
                      <HoloChip
                        tone={isUploaded ? "emerald" : isDebrief ? "violet" : "cyan"}
                      >
                        {isUploaded ? "Uploaded" : isDebrief ? "Debrief" : "Synthetic"}
                      </HoloChip>
                    </div>

                    <h3 className="text-sm font-display font-bold leading-snug line-clamp-2 text-[var(--hud-text)] group-hover:text-[#22D3EE] transition-colors">
                      {doc.title}
                    </h3>
                  </div>

                  <div className="pt-3 mt-3 border-t border-[var(--hud-border)] flex items-center justify-between gap-2 text-[11px] font-mono text-[var(--hud-text-muted)]">
                    <span className="tabular-nums">
                      {doc.pageCount} {doc.pageCount === 1 ? "page" : "pages"} · {doc.chunkCount} chunks
                    </span>
                    <span className="text-[10px] text-[#22D3EE] truncate">
                      {doc.machine_ids.length > 0 ? doc.machine_ids.join(", ") : "Plant-wide"}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Main 12-Col Lab Grid: Semantic Search (Left 7) + Upload Dropzone & Self-Test (Right 5) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left 7: Semantic Search & Citation Cards */}
        <HoloPanel as="section" tone="cyan" className="lg:col-span-7 space-y-4">
          <SectionHeader
            eyebrow="SEMANTIC RETRIEVAL"
            title="Manual & Debrief Search"
            actions={
              searchStatus ? (
                <HoloChip tone={searchStatus === "no_match" ? "amber" : "cyan"}>
                  {searchStatus} · {searchLatency} ms · {hits.length} hits
                </HoloChip>
              ) : undefined
            }
          />

          {/* Machine Filter as Segmented Control (>= 56px targets) */}
          <div
            role="tablist"
            aria-label="Filter manuals by machine"
            className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1.5 rounded-2xl border border-[var(--hud-border)] bg-[var(--hud-surface-subtle)]"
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
                  className={`relative min-h-[56px] px-3 py-2 rounded-xl text-xs font-mono font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? "text-[#07090D]"
                      : "text-[var(--hud-text-muted)] hover:text-[var(--hud-text)]"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="knowledge-machine-segment"
                      transition={
                        prefersReducedMotion
                          ? { duration: 0 }
                          : { type: "spring", stiffness: 320, damping: 28 }
                      }
                      className="absolute inset-0 rounded-xl bg-[#22D3EE] shadow-[0_0_16px_rgba(34,211,238,0.35)]"
                    />
                  )}
                  <span className="relative z-10">{m === "ALL" ? "All Machines" : m}</span>
                </button>
              );
            })}
          </div>

          {/* Search Bar */}
          <form onSubmit={(e) => void runSearch(e)} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#22D3EE] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search alarm, symptom, or Tanglish/Tamil phrase…"
                className="w-full min-h-[56px] pl-10 pr-4 py-2 text-[15px] rounded-xl border border-[var(--hud-border-strong)] bg-[var(--hud-input-bg)] focus:border-[#22D3EE] focus:shadow-[0_0_20px_rgba(34,211,238,0.22)] transition-shadow"
              />
            </div>
            <HoloButton type="submit" variant="primary" disabled={searching}>
              {searching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
              <span>{searching ? "Searching…" : "Search"}</span>
            </HoloButton>
          </form>

          {searching ? (
            <div className="space-y-3">
              <div className="h-28 rounded-2xl hud-skeleton" />
              <div className="h-28 rounded-2xl hud-skeleton" />
            </div>
          ) : searchStatus === "no_match" ? (
            <div className="rounded-2xl border border-[#F59E0B]/60 bg-[#F59E0B]/12 p-4 flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-[#F59E0B] shrink-0 mt-0.5" />
              <div className="space-y-1 text-sm">
                <div className="font-bold text-[#F59E0B]">No grounded match above threshold</div>
                <p className="text-[var(--hud-text-secondary)]">
                  The agent refuses to guess (&quot;Idhu manual la illa. Naan guess panna maatten.&quot;)
                  and offers supervisor escalation.
                </p>
              </div>
            </div>
          ) : hits.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--hud-border)] p-8 text-center text-xs font-mono text-[var(--hud-text-muted)]">
              Run a query above to inspect ranked RAG passages, doc_id + page citation chips, and cosine score bars.
            </div>
          ) : (
            <div className="space-y-3">
              {hits.map((h, i) => {
                const pct = Math.min(100, Math.max(0, Math.round(h.score * 100)));
                return (
                  <motion.div
                    key={`${h.doc_id}-${h.page}-${i}`}
                    initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.2, delay: i * 0.04 }}
                    className="rounded-2xl border border-[#22D3EE]/28 bg-[var(--hud-surface-subtle)] p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <HoloChip tone="cyan">{h.doc_id}</HoloChip>
                        <HoloChip tone="neutral">p. {h.page}</HoloChip>
                        <HoloChip
                          tone={
                            h.source === "debrief"
                              ? "violet"
                              : h.source === "uploaded"
                              ? "emerald"
                              : "cyan"
                          }
                        >
                          {h.source === "debrief"
                            ? "Technician note"
                            : h.source === "uploaded"
                            ? "User-uploaded"
                            : "OEM Manual"}
                        </HoloChip>
                      </div>
                      <span className="text-xs font-mono font-bold tabular-nums text-[#22D3EE]">
                        score {h.score.toFixed(2)} ({pct}%)
                      </span>
                    </div>

                    {/* Similarity Score Bar */}
                    <div className="space-y-1">
                      <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#A78BFA] via-[#22D3EE] to-[#22C55E] transition-all duration-500"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>

                    <p className="text-sm whitespace-pre-line leading-relaxed text-[var(--hud-text-secondary)]">
                      {highlightQueryTerms(h.text, query)}
                    </p>
                  </motion.div>
                );
              })}
            </div>
          )}
        </HoloPanel>

        {/* Right 5: Drag-Drop Upload Zone + Sequenced Self-Test Runner */}
        <div className="lg:col-span-5 space-y-5">
          {/* Drag-Drop Manual Upload Zone with Scanning-Line Animation */}
          <HoloPanel as="section" tone="cyan" className="space-y-3.5">
            <SectionHeader
              eyebrow="MANUAL INGESTION"
              eyebrowIcon={<FileUp className="w-3.5 h-3.5 shrink-0" />}
              title="Add manual"
              subtitle="Uploaded manuals are session-only and reset on redeploy"
              actions={
                <HoloChip tone="amber">Session-only</HoloChip>
              }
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
              className={`relative rounded-2xl border-2 border-dashed p-5 text-center transition-colors overflow-hidden ${
                !isAdminUnlocked
                  ? "border-[var(--hud-border)] bg-[var(--hud-surface-subtle)] opacity-75"
                  : uploadingManual
                  ? "border-[#22D3EE] bg-[#22D3EE]/10"
                  : dragOverUpload
                  ? "border-[#22D3EE] bg-[#22D3EE]/14 shadow-[0_0_24px_rgba(34,211,238,0.2)]"
                  : "border-[var(--hud-border-strong)] bg-[var(--hud-surface-subtle)] hover:border-[#22D3EE]/60"
              }`}
            >
              {/* Scanning-line animation while processing upload */}
              {uploadingManual && <div className="holo-upload-scan" aria-hidden="true" />}

              <div className="relative z-10 flex flex-col items-center gap-3">
                <div className="w-12 h-12 rounded-2xl border border-[#22D3EE]/45 bg-[#22D3EE]/12 flex items-center justify-center text-[#22D3EE]">
                  {!isAdminUnlocked ? (
                    <Lock className="w-6 h-6 text-[#F59E0B]" />
                  ) : uploadingManual ? (
                    <Loader2 className="w-6 h-6 animate-spin" />
                  ) : (
                    <UploadCloud className="w-6 h-6" />
                  )}
                </div>

                <div className="space-y-0.5">
                  <div className="text-sm font-semibold">
                    {!isAdminUnlocked
                      ? "Admin unlock required to add manuals"
                      : uploadingManual
                      ? "Scanning & embedding manual pages…"
                      : dragOverUpload
                      ? "Drop file to index immediately"
                      : "Drag & drop manual file here"}
                  </div>
                  <div className="text-xs font-mono text-[var(--hud-text-muted)]">
                    PDF, Markdown, or TXT (max 30 pages / 15 MB) · resets on redeploy
                  </div>
                </div>

                <HoloButton
                  variant="primary"
                  disabled={!isAdminUnlocked || uploadingManual}
                  title={isAdminUnlocked ? "Choose PDF, Markdown, or TXT manual" : "Admin code required"}
                  onClick={() => manualUploadInputRef.current?.click()}
                >
                  {!isAdminUnlocked ? (
                    <Lock className="w-4 h-4 shrink-0" />
                  ) : uploadingManual ? (
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  ) : (
                    <FileUp className="w-4 h-4 shrink-0" />
                  )}
                  <span>
                    {uploadingManual ? "Indexing…" : "Add manual (PDF / MD / TXT)"}
                  </span>
                </HoloButton>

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
                className={`rounded-xl border px-3.5 py-2.5 text-xs font-mono ${
                  uploadNotice.ok
                    ? "border-[#22C55E]/55 bg-[#22C55E]/12 text-[#22C55E]"
                    : "border-[#EF4444]/55 bg-[#EF4444]/12 text-[#EF4444]"
                }`}
              >
                {uploadNotice.text}
              </div>
            )}
          </HoloPanel>

          {/* Sequenced Self-Test Panel */}
          <HoloPanel as="section" tone="amber" edgeGlow className="space-y-4">
            <SectionHeader
              eyebrow="SYSTEM DIAGNOSTICS"
              eyebrowIcon={<Sparkles className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" />}
              title="Automated Self-Test"
              subtitle="Verifies CMMS seeds, RAG grounding, off-manual refusal, LOTO split intents, machine-switch relock, and verbal read-back."
            />

            <HoloButton
              variant="amber"
              fullWidth
              disabled={testing}
              onClick={() => void runSelfTest()}
              className="text-sm font-mono uppercase tracking-wider"
            >
              {testing ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              ) : (
                <Play className="w-4 h-4 shrink-0" />
              )}
              <span>{testing ? "Running Self-Test…" : "Run Self-Test"}</span>
            </HoloButton>

            {selfTest && (
              <div className="space-y-2.5 pt-3 border-t border-[var(--hud-border)]">
                {selfTest.checks.map((c, idx) => {
                  const revealed = idx < revealedCount;
                  return (
                    <motion.div
                      key={c.name}
                      initial={prefersReducedMotion ? false : { opacity: 0.4, x: -6 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ duration: 0.18 }}
                      className={`p-3 rounded-xl border text-xs flex items-start gap-2.5 transition-colors ${
                        !revealed
                          ? "border-[var(--hud-border)] bg-[var(--hud-surface-subtle)] opacity-70"
                          : c.pass
                          ? "border-[#22C55E]/55 bg-[#22C55E]/10"
                          : "border-[#EF4444]/60 bg-[#EF4444]/10"
                      }`}
                    >
                      {!revealed ? (
                        <Loader2 className="w-4 h-4 text-[#22D3EE] animate-spin shrink-0 mt-0.5" />
                      ) : c.pass ? (
                        <motion.span
                          initial={prefersReducedMotion ? false : { scale: 0.4 }}
                          animate={{ scale: 1 }}
                          transition={{ type: "spring", stiffness: 420, damping: 20 }}
                          className="shrink-0 mt-0.5"
                        >
                          <CheckCircle2 className="w-4 h-4 text-[#22C55E]" />
                        </motion.span>
                      ) : (
                        <motion.span
                          initial={prefersReducedMotion ? false : { scale: 0.4 }}
                          animate={{ scale: 1 }}
                          transition={{ type: "spring", stiffness: 420, damping: 20 }}
                          className="shrink-0 mt-0.5"
                        >
                          <XCircle className="w-4 h-4 text-[#EF4444]" />
                        </motion.span>
                      )}
                      <div className="min-w-0">
                        <div className="font-semibold leading-snug">{c.name}</div>
                        <div className="font-mono text-[11px] text-[var(--hud-text-muted)] mt-0.5 break-words">
                          {revealed ? c.detail : "Checking…"}
                        </div>
                      </div>
                    </motion.div>
                  );
                })}

                {!testing && (
                  <motion.div
                    initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.96 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ type: "spring", stiffness: 280, damping: 22 }}
                    className={`rounded-2xl border-2 px-4 py-3 flex items-center justify-between font-mono text-sm font-bold ${
                      selfTest.ok
                        ? "border-[#22C55E] bg-[#22C55E]/15 text-[#22C55E] shadow-[0_0_20px_rgba(34,197,94,0.2)]"
                        : "border-[#EF4444] bg-[#EF4444]/15 text-[#EF4444]"
                    }`}
                  >
                    <span className="inline-flex items-center gap-2">
                      {selfTest.ok ? (
                        <CheckCircle2 className="w-4 h-4" />
                      ) : (
                        <XCircle className="w-4 h-4" />
                      )}
                      <span>Self-Test Result</span>
                    </span>
                    <HoloChip tone={selfTest.ok ? "emerald" : "red"}>
                      {passedCount}/{selfTest.checks.length} passed
                    </HoloChip>
                  </motion.div>
                )}
              </div>
            )}
          </HoloPanel>
        </div>
      </div>

      {/* Data & Storage Transparency HoloPanel */}
      <HoloPanel as="section" tone="cyan" className="space-y-4">
        <SectionHeader
          eyebrow="PERSISTENCE & DURABILITY"
          eyebrowIcon={<HardDrive className="w-3.5 h-3.5 shrink-0" />}
          title="Data & Storage"
          subtitle={
            storageInfo?.note ||
            "Container disk is ephemeral: runtime files reset on restart/redeploy; MaintainX holds durable work orders; manuals ship with the code."
          }
          actions={
            storageInfo ? (
              <HoloChip
                tone={storageInfo.systemOfRecord.includes("MaintainX") ? "emerald" : "amber"}
                dot
              >
                {storageInfo.systemOfRecord}
              </HoloChip>
            ) : undefined
          }
        />

        {!storageInfo ? (
          <div className="text-xs font-mono text-[var(--hud-text-muted)]">
            Loading storage topology…
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* 1. OEM Knowledge Base (Durable — ships with code) */}
            <div className="rounded-2xl border border-[#22C55E]/35 bg-[#22C55E]/6 p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-mono font-bold uppercase text-[#22C55E]">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>OEM Manuals</span>
                </span>
                <HoloChip tone="emerald">Durable</HoloChip>
              </div>
              <div className="text-xs font-mono text-[var(--hud-text-secondary)] space-y-1">
                <div>
                  Dir: <span className="text-[var(--hud-text)]">{storageInfo.knowledgeBase.manualsDir}</span>
                </div>
                <div>
                  Embed: <span className="text-[var(--hud-text)]">{storageInfo.knowledgeBase.embeddingModel}</span>
                </div>
                <div>
                  Cache: <span className="text-[var(--hud-text)]">{storageInfo.knowledgeBase.embeddingCache}</span>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {storageInfo.knowledgeBase.manuals.map((docId) => (
                  <HoloChip key={docId} tone="cyan">
                    {docId}
                  </HoloChip>
                ))}
              </div>
            </div>

            {/* 2. CMMS System of Record */}
            <div
              className={`rounded-2xl border p-4 space-y-2.5 ${
                storageInfo.systemOfRecord.includes("MaintainX")
                  ? "border-[#22C55E]/35 bg-[#22C55E]/6"
                  : "border-[#F59E0B]/40 bg-[#F59E0B]/8"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 text-xs font-mono font-bold uppercase ${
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
                <HoloChip
                  tone={storageInfo.systemOfRecord.includes("MaintainX") ? "emerald" : "amber"}
                >
                  {storageInfo.systemOfRecord.includes("MaintainX") ? "Durable" : "Ephemeral"}
                </HoloChip>
              </div>
              <div className="text-sm font-semibold">{storageInfo.systemOfRecord}</div>
              <div className="text-xs font-mono text-[var(--hud-text-secondary)] space-y-1">
                <div>Outbox queue: {storageInfo.outboxSize}</div>
                <div>
                  Uploaded manual chunks: {storageInfo.knowledgeBase.uploadedChunks}{" "}
                  <span className="text-[#F59E0B]">(ephemeral · session-only)</span>
                </div>
              </div>
            </div>

            {/* 3. Ephemeral Runtime Disk */}
            <div className="rounded-2xl border border-[#F59E0B]/40 bg-[#F59E0B]/8 p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-mono font-bold uppercase text-[#F59E0B]">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>Runtime Disk</span>
                </span>
                <HoloChip tone="amber">Ephemeral</HoloChip>
              </div>
              <div className="text-xs font-mono text-[var(--hud-text-secondary)]">
                Dir: <span className="text-[var(--hud-text)]">{storageInfo.runtimeDir}</span>
              </div>
              {storageInfo.runtimeFiles.length === 0 ? (
                <div className="text-xs font-mono text-[var(--hud-text-muted)]">
                  No runtime files written yet.
                </div>
              ) : (
                <div className="space-y-1 max-h-28 overflow-y-auto thin-scrollbar pr-1">
                  {storageInfo.runtimeFiles.map((f) => (
                    <div
                      key={f.name}
                      className="flex items-center justify-between gap-2 text-[11px] font-mono text-[var(--hud-text-secondary)]"
                    >
                      <span className="truncate">{f.name}</span>
                      <span className="shrink-0 tabular-nums text-[var(--hud-text-muted)]">
                        {formatBytes(f.sizeBytes)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </HoloPanel>
    </TabStage>
  );
};
