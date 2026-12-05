import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  Cpu,
  Database,
  Download,
  ExternalLink,
  Eye,
  Film,
  Lightbulb,
  Lock,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { getLanguageMeta } from "../i18n/languages";
import {
  CmmsStatusResponse,
  DashboardSnapshot,
  JudgeChecklistState,
  ToastItem,
  WorkOrderRecord,
} from "../types";
import { AdminUnlockControl, useAdminSession } from "./ui/AdminUnlockControl";
import { Pill, PrimaryButton, SectionTitle, StatTile, Surface } from "./calm";

export interface LiveMachineLotoState {
  steps: number;
  confirmed: boolean;
}

interface Props {
  judgeState: JudgeChecklistState;
  liveLotoByMachine?: Record<string, LiveMachineLotoState>;
  liveAlarmByMachine?: Record<string, string | null>;
  onToast: (toast: Omit<ToastItem, "id">) => void;
}

type NoiseConditionKey = "clean" | "clean_rnnoise" | "noise_browser_ns" | "noise_rnnoise";

interface NoiseBreakdownRow {
  noise: NoiseConditionKey;
  turns: number;
  p50Ms: number;
  p95Ms: number;
  modelOnlyP50Ms: number;
  underOneSecondPct: number;
}

interface MachineSnapshotRecord {
  machine_id: string;
  name: string;
  model?: string;
  bay: string;
  power?: string;
  status: string;
}

interface ExtendedDashboardSnapshot extends DashboardSnapshot {
  noiseBreakdown?: NoiseBreakdownRow[];
  machines?: MachineSnapshotRecord[];
}

interface ExtendedCmmsStatus extends CmmsStatusResponse {
  outbox?: Array<{
    id?: string;
    machine_id?: string;
    fault_summary?: string;
    priority?: string;
    created_at?: string;
    enqueued_at?: string;
  }>;
}

interface StorageInfoSummary {
  systemOfRecord: string;
  outboxSize: number;
  persistent: boolean;
}

interface MediaInboxItem {
  mediaId: string;
  kind: "video" | "image";
  mimeType: string;
  fileName: string;
  machine: string;
  summary: string;
  findings: string[];
  durationSec?: number;
  sizeBytes: number;
  storageBackend?: "gcs" | "local";
  storageUrl?: string;
  createdAt: string;
}

const DEFAULT_MACHINES: MachineSnapshotRecord[] = [
  {
    machine_id: "VMC-2",
    name: "Acme VMC-850 Vertical Machining Center #2",
    bay: "Bay A-2",
    power: "415V 3-Phase 50Hz",
    status: "alarm",
  },
  {
    machine_id: "VMC-3",
    name: "Acme VMC-850 Vertical Machining Center #3",
    bay: "Bay A-3",
    power: "415V 3-Phase 50Hz",
    status: "alarm",
  },
  {
    machine_id: "IM-1",
    name: "Apex-H150 Hydraulic Injection Molder #1",
    bay: "Bay B-1",
    power: "415V 3-Phase + 160 bar Hydraulic",
    status: "operational",
  },
];

const NOISE_META: Array<{ key: NoiseConditionKey; short: string; detail: string }> = [
  { key: "clean", short: "clean", detail: "Quiet · Browser NS" },
  { key: "clean_rnnoise", short: "clean_rnnoise", detail: "Quiet · RNNoise" },
  { key: "noise_browser_ns", short: "noise_browser_ns", detail: "Factory · Browser NS" },
  { key: "noise_rnnoise", short: "noise_rnnoise", detail: "Factory · RNNoise" },
];

function formatShortTime(ts: string): string {
  try {
    return new Date(ts).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  } catch {
    return ts;
  }
}

function NoiseLatencyBarChart({ breakdown }: { breakdown: NoiseBreakdownRow[] }) {
  const rowMap = new Map(breakdown.map((r) => [r.noise, r]));
  const rows = NOISE_META.map((m) => ({
    ...m,
    data: rowMap.get(m.key) ?? {
      noise: m.key,
      turns: 0,
      p50Ms: 0,
      p95Ms: 0,
      modelOnlyP50Ms: 0,
      underOneSecondPct: 0,
    },
  }));

  const totalSamples = rows.reduce((sum, r) => sum + r.data.turns, 0);
  if (totalSamples === 0) {
    return (
      <div className="h-[210px] rounded-2xl border border-dashed border-[var(--calm-border)] bg-[var(--calm-surface-subtle)] flex flex-col items-center justify-center gap-1.5 text-center px-4">
        <span className="text-sm font-medium text-[var(--calm-text-secondary)]">
          Not measured yet
        </span>
        <span className="text-xs font-mono text-[var(--calm-text-muted)]">
          clean · clean_rnnoise · noise_browser_ns · noise_rnnoise (1.0 s target)
        </span>
      </div>
    );
  }

  const width = 560;
  const height = 215;
  const padL = 48;
  const padR = 16;
  const padT = 24;
  const padB = 54;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const maxMs = Math.max(1400, ...rows.flatMap((r) => [r.data.p50Ms, r.data.p95Ms]));
  const yFor = (ms: number) => padT + innerH - Math.min(1, ms / maxMs) * innerH;
  const yTarget = yFor(1000);
  const groupW = innerW / rows.length;
  const barW = Math.min(28, groupW * 0.28);

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full h-[215px]"
      role="img"
      aria-label="p50 and p95 latency bars by noise condition with 1.0 second target line"
    >
      {[0, 500, 1000, Math.round(maxMs)].map((tick) => {
        const y = yFor(tick);
        if (tick === 1000) return null;
        return (
          <g key={tick}>
            <line
              x1={padL}
              y1={y}
              x2={width - padR}
              y2={y}
              stroke="currentColor"
              strokeOpacity="0.1"
            />
            <text
              x={padL - 6}
              y={y + 3}
              textAnchor="end"
              fill="currentColor"
              fillOpacity="0.45"
              fontSize="9"
              fontFamily="JetBrains Mono, monospace"
            >
              {tick === 0 ? "0" : `${(tick / 1000).toFixed(1)}s`}
            </text>
          </g>
        );
      })}

      {/* Dashed 1.0 s Target Line */}
      <line
        x1={padL}
        y1={yTarget}
        x2={width - padR}
        y2={yTarget}
        stroke="#22C55E"
        strokeWidth="1.5"
        strokeDasharray="5 4"
      />
      <text
        x={padL - 6}
        y={yTarget + 3}
        textAnchor="end"
        fill="#22C55E"
        fontSize="9.5"
        fontWeight="700"
        fontFamily="JetBrains Mono, monospace"
      >
        1.0s
      </text>
      <text
        x={width - padR}
        y={yTarget - 5}
        textAnchor="end"
        fill="#22C55E"
        fontSize="9"
        fontFamily="JetBrains Mono, monospace"
      >
        1.0 s target
      </text>

      {rows.map((row, idx) => {
        const cx = padL + idx * groupW + groupW / 2;
        const p50X = cx - barW - 3;
        const p95X = cx + 3;
        const hasData = row.data.turns > 0;
        const p50H = hasData ? Math.max(5, (row.data.p50Ms / maxMs) * innerH) : 0;
        const p95H = hasData ? Math.max(5, (row.data.p95Ms / maxMs) * innerH) : 0;
        const p50Y = padT + innerH - p50H;
        const p95Y = padT + innerH - p95H;

        return (
          <g key={row.key}>
            {hasData ? (
              <>
                <rect
                  x={p50X}
                  y={p50Y}
                  width={barW}
                  height={p50H}
                  rx="6"
                  fill={row.data.p50Ms < 1000 ? "#22D3EE" : "#F59E0B"}
                  fillOpacity="0.92"
                />
                <text
                  x={p50X + barW / 2}
                  y={p50Y - 4}
                  textAnchor="middle"
                  fill="#22D3EE"
                  fontSize="8.5"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {row.data.p50Ms}
                </text>

                <rect
                  x={p95X}
                  y={p95Y}
                  width={barW}
                  height={p95H}
                  rx="6"
                  fill="#8B5CF6"
                  fillOpacity="0.85"
                />
                <text
                  x={p95X + barW / 2}
                  y={p95Y - 4}
                  textAnchor="middle"
                  fill="#A78BFA"
                  fontSize="8.5"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {row.data.p95Ms}
                </text>
              </>
            ) : (
              <text
                x={cx}
                y={padT + innerH - 12}
                textAnchor="middle"
                fill="currentColor"
                fillOpacity="0.4"
                fontSize="8.5"
                fontFamily="JetBrains Mono, monospace"
              >
                —
              </text>
            )}

            <text
              x={cx}
              y={padT + innerH + 16}
              textAnchor="middle"
              fill="currentColor"
              fillOpacity="0.85"
              fontSize="9"
              fontWeight="600"
              fontFamily="JetBrains Mono, monospace"
            >
              {row.short}
            </text>
            <text
              x={cx}
              y={padT + innerH + 30}
              textAnchor="middle"
              fill="currentColor"
              fillOpacity="0.52"
              fontSize="8.5"
              fontFamily="JetBrains Mono, monospace"
            >
              {hasData ? `n=${row.data.turns} · ${row.data.underOneSecondPct}% <1s` : row.detail}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function MiniLotoRing({ steps }: { steps: number }) {
  const clamped = Math.max(0, Math.min(3, steps));
  const r = 18;
  const circ = 2 * Math.PI * r;
  const offset = circ * (1 - clamped / 3);
  const done = clamped >= 3;
  const stroke = done ? "#22C55E" : "#F59E0B";

  return (
    <div
      className="relative w-12 h-12 flex items-center justify-center shrink-0"
      title={`LOTO ${clamped}/3`}
    >
      <svg viewBox="0 0 46 46" className="w-full h-full -rotate-90" aria-hidden="true">
        <circle cx="23" cy="23" r={r} fill="none" stroke="var(--calm-border)" strokeWidth="4" />
        <circle
          cx="23"
          cy="23"
          r={r}
          fill="none"
          stroke={stroke}
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={offset}
        />
      </svg>
      <span
        className="absolute inset-0 flex items-center justify-center text-[11px] font-mono font-bold tabular-nums"
        style={{ color: stroke }}
      >
        {clamped}/3
      </span>
    </div>
  );
}

export const SupervisorDashboard: React.FC<Props> = ({
  judgeState,
  liveLotoByMachine,
  liveAlarmByMachine,
  onToast,
}) => {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const { adminCode, isAdminUnlocked } = useAdminSession();
  const [snapshot, setSnapshot] = useState<ExtendedDashboardSnapshot | null>(null);
  const [cmmsStatus, setCmmsStatus] = useState<ExtendedCmmsStatus | null>(null);
  const [storageSummary, setStorageSummary] = useState<StorageInfoSummary | null>(null);
  const [mediaInbox, setMediaInbox] = useState<MediaInboxItem[]>([]);
  const [sseConnected, setSseConnected] = useState(false);
  const [judgeOpen, setJudgeOpen] = useState(false);
  const [copiedMd, setCopiedMd] = useState(false);
  const [resetConfirmScope, setResetConfirmScope] = useState<"workorders" | "metrics" | null>(null);
  const [resetBusy, setResetBusy] = useState(false);
  const [flashedIds, setFlashedIds] = useState<Set<string>>(new Set());
  const seenEventIdsRef = useRef<Set<string>>(new Set());
  const initialLoadedRef = useRef(false);

  const handleIncomingSnapshot = useCallback((data: ExtendedDashboardSnapshot) => {
    if (!initialLoadedRef.current) {
      data.events.forEach((e) => seenEventIdsRef.current.add(e.id));
      initialLoadedRef.current = true;
    } else {
      const newlyAdded = data.events
        .filter((e) => !seenEventIdsRef.current.has(e.id))
        .map((e) => e.id);
      if (newlyAdded.length > 0) {
        newlyAdded.forEach((id) => seenEventIdsRef.current.add(id));
        setFlashedIds(new Set(newlyAdded));
        window.setTimeout(() => setFlashedIds(new Set()), 1500);
      }
    }
    setSnapshot(data);
  }, []);

  const fetchAuxStatus = useCallback(async () => {
    try {
      const [cmmsRes, storageRes, mediaRes] = await Promise.all([
        fetch("/api/cmms/status"),
        fetch("/api/storage/info"),
        fetch("/api/media/list"),
      ]);
      if (cmmsRes.ok) {
        setCmmsStatus((await cmmsRes.json()) as ExtendedCmmsStatus);
      }
      if (storageRes.ok) {
        const s = (await storageRes.json()) as StorageInfoSummary;
        setStorageSummary({
          systemOfRecord: s.systemOfRecord,
          outboxSize: s.outboxSize,
          persistent: s.persistent,
        });
      }
      if (mediaRes.ok) {
        const m = (await mediaRes.json()) as { items?: MediaInboxItem[] };
        if (Array.isArray(m.items)) {
          setMediaInbox(m.items);
        }
      }
    } catch {
      // ignore transient errors
    }
  }, []);

  const fetchOnce = useCallback(async () => {
    const res = await fetch("/api/metrics/export");
    if (res.ok) {
      handleIncomingSnapshot((await res.json()) as ExtendedDashboardSnapshot);
    }
    await fetchAuxStatus();
  }, [fetchAuxStatus, handleIncomingSnapshot]);

  useEffect(() => {
    void fetchOnce();
    const es = new EventSource("/api/dashboard/stream");
    es.onopen = () => setSseConnected(true);
    es.onmessage = (e) => {
      try {
        handleIncomingSnapshot(JSON.parse(e.data) as ExtendedDashboardSnapshot);
      } catch {
        // ignore keep-alive
      }
    };
    es.onerror = () => setSseConnected(false);
    const timer = window.setInterval(() => {
      void fetchAuxStatus();
    }, 15000);
    return () => {
      es.close();
      window.clearInterval(timer);
      setSseConnected(false);
    };
  }, [fetchAuxStatus, fetchOnce, handleIncomingSnapshot]);

  const exportJson = () => {
    if (!snapshot) return;
    const blob = new Blob([JSON.stringify(snapshot, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `machine-doctor-metrics-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onToast({ tone: "success", title: "Exported metrics JSON" });
  };

  const copyMetricsMarkdown = async () => {
    try {
      const res = await fetch("/api/metrics/export?format=md");
      if (!res.ok) throw new Error("Failed to export markdown");
      const md = await res.text();
      await navigator.clipboard.writeText(md);
      setCopiedMd(true);
      onToast({ tone: "success", title: "Copied METRICS.md table to clipboard" });
      window.setTimeout(() => setCopiedMd(false), 1800);
    } catch {
      onToast({ tone: "error", title: "Could not copy METRICS.md" });
    }
  };

  const confirmDemoReset = async () => {
    if (!resetConfirmScope) return;
    setResetBusy(true);
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (adminCode.trim()) headers["x-admin-code"] = adminCode.trim();
      const res = await fetch("/api/admin/reset-demo", {
        method: "POST",
        headers,
        body: JSON.stringify({ scope: resetConfirmScope }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onToast({
          tone: "error",
          title: "Reset blocked",
          detail: data.error || `HTTP ${res.status}`,
        });
        return;
      }
      onToast({
        tone: "success",
        title:
          resetConfirmScope === "workorders"
            ? `Work orders reset (next: ${data.nextWoId || "WO-0043"})`
            : "Session & latency metrics cleared",
      });
      setResetConfirmScope(null);
      await fetchOnce();
    } catch {
      onToast({ tone: "error", title: "Failed to reset demo data" });
    } finally {
      setResetBusy(false);
    }
  };

  const timelineWOs = useMemo(() => {
    return [...(snapshot?.workOrders || [])].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
  }, [snapshot]);

  const machineTiles = useMemo(() => {
    const base =
      snapshot?.machines && snapshot.machines.length > 0 ? snapshot.machines : DEFAULT_MACHINES;
    const events = snapshot?.events || [];

    return base.map((m) => {
      const idUpper = m.machine_id.toUpperCase();
      const mEvents = events.filter((e) => {
        const argMachine = typeof e.args?.machine_id === "string" ? e.args.machine_id : "";
        return argMachine.toUpperCase() === idUpper || e.summary.toUpperCase().includes(idUpper);
      });
      const latestEvt = mEvents[0] || null;

      // LIVE LOTO state per machine (same source as Copilot; 0/3 when not confirmed — never seed WOs)
      const liveEntry = liveLotoByMachine?.[idUpper];
      const lotoSteps = liveEntry ? (liveEntry.confirmed ? 3 : liveEntry.steps) : 0;

      // LIVE alarm per machine (from active Copilot/HMI/runtime events or live machine status — NEVER seed WOs WO-0040/0041/0042)
      const hasLiveAlarmOverride =
        liveAlarmByMachine !== undefined &&
        Object.prototype.hasOwnProperty.call(liveAlarmByMachine, idUpper);
      const eventAlarmRaw =
        latestEvt?.summary.match(/alarm\s*#?\s*\d{3,5}/i)?.[0]?.toUpperCase() || null;
      const defaultLiveAlarm =
        m.status === "alarm"
          ? idUpper === "IM-1"
            ? "ALARM 3010 · Hydraulic pressure low"
            : "ALARM 2001 · Spindle overload"
          : null;

      const currentAlarm = hasLiveAlarmOverride
        ? liveAlarmByMachine[idUpper]
        : eventAlarmRaw || defaultLiveAlarm;

      const lastActivityTime = latestEvt?.timestamp || null;
      const lastActivityText = latestEvt
        ? `${latestEvt.tool} · ${latestEvt.status}`
        : m.status === "alarm"
        ? "Live telemetry · Alarm active"
        : "Bay standby";

      return {
        ...m,
        lotoSteps,
        currentAlarm,
        lastActivityTime,
        lastActivityText,
        isAlarm: Boolean(currentAlarm),
      };
    });
  }, [snapshot, liveLotoByMachine, liveAlarmByMachine]);

  const safetyEvents = useMemo(() => {
    const events = snapshot?.events || [];
    const unsafeOutputs = events.filter((e) => e.tool === "safety_intervention");
    const lotoRefusals = events.filter(
      (e) =>
        e.status === "refused" &&
        (/loto/i.test(e.summary) || /loto/i.test(e.tool) || e.summary.includes("LOTO_REQUIRED"))
    );
    const loopBlocked = events.filter(
      (e) =>
        e.tool === "tool_loop_blocked" ||
        /loop/i.test(e.tool) ||
        /tool_loop_blocked|loop/i.test(e.summary)
    );
    const recent = [...unsafeOutputs, ...lotoRefusals, ...loopBlocked]
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .slice(0, 6);
    return {
      unsafeCount: unsafeOutputs.length,
      lotoRefusalCount: lotoRefusals.length,
      loopBlockedCount: loopBlocked.length,
      total: unsafeOutputs.length + lotoRefusals.length + loopBlocked.length,
      recent,
    };
  }, [snapshot]);

  if (!snapshot) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-5">
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="calm-surface h-28 animate-pulse" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="calm-surface h-44 animate-pulse" />
          <div className="calm-surface h-44 animate-pulse" />
          <div className="calm-surface h-44 animate-pulse" />
        </div>
      </div>
    );
  }

  const activeCalls = snapshot.sessions.filter((s) => !s.endedAt).length;
  const avgInr =
    typeof snapshot.avgCostInr === "number"
      ? snapshot.avgCostInr
      : snapshot.sessions.length > 0
      ? snapshot.totalCostInr / snapshot.sessions.length
      : 0;

  const noiseRows = snapshot.noiseBreakdown || [];
  const totalNoiseTurns = noiseRows.reduce((acc, r) => acc + r.turns, 0);
  let underOneSecPct: number | null = null;
  let underOneSecTurns = 0;
  let totalEvaluatedTurns = 0;

  if (totalNoiseTurns > 0) {
    underOneSecTurns = noiseRows.reduce(
      (acc, r) => acc + Math.round((r.underOneSecondPct / 100) * r.turns),
      0
    );
    totalEvaluatedTurns = totalNoiseTurns;
    underOneSecPct = Math.round((underOneSecTurns / totalNoiseTurns) * 100);
  } else if ((snapshot.recentLatencies || []).length > 0) {
    const rec = snapshot.recentLatencies!;
    underOneSecTurns = rec.filter((s) => s.replyLatencyMs < 1000).length;
    totalEvaluatedTurns = rec.length;
    underOneSecPct = Math.round((underOneSecTurns / rec.length) * 100);
  }

  const recentLatencyValues = (snapshot.recentLatencies || [])
    .slice()
    .reverse()
    .map((s) => s.replyLatencyMs);

  const isMaintainX = cmmsStatus?.provider === "maintainx";
  const outboxCount = cmmsStatus?.outboxSize ?? storageSummary?.outboxSize ?? 0;
  const systemOfRecordLabel =
    storageSummary?.systemOfRecord ||
    (isMaintainX ? "MaintainX (durable)" : "Local mock (ephemeral)");

  const runtimeWoCreated = snapshot.workOrders.some(
    (w) => !["WO-0040", "WO-0041", "WO-0042"].includes(w.wo_id)
  );
  const detectedLangLabels = (judgeState.detectedLanguages || []).map(
    (code) => `${getLanguageMeta(code).englishName} ✓`
  );
  const judgeItems = [
    {
      label: "Native audio (session connected)",
      pass: judgeState.nativeAudioConnected || snapshot.sessions.length > 0,
    },
    {
      label: `Barge-in observed${judgeState.bargeInMs !== null ? ` (${judgeState.bargeInMs} ms)` : ""}`,
      pass: judgeState.bargeInObserved,
    },
    {
      label:
        detectedLangLabels.length > 0
          ? `Languages: ${detectedLangLabels.join(" ")}`
          : "Languages: None detected yet",
      pass: detectedLangLabels.length > 0,
    },
    {
      label: `Tool calls ≥ 2 (${Math.max(judgeState.toolCallsCount, snapshot.events.length)})`,
      pass: Math.max(judgeState.toolCallsCount, snapshot.events.length) >= 2,
    },
    {
      label: "Write after confirmation (WO created)",
      pass: judgeState.writeAfterConfirm || runtimeWoCreated,
    },
    {
      label: "Latency visible",
      pass: judgeState.latencyVisible || snapshot.turnCount > 0,
    },
    {
      label: "Cost visible (₹ INR)",
      pass: judgeState.costVisible || snapshot.totalCostInr > 0,
    },
    {
      label: "Grounded manual citation",
      pass:
        judgeState.groundedCitation ||
        snapshot.events.some((e) => e.tool === "search_machine_manuals" && e.status === "ok"),
    },
    {
      label: "Vision alarm read",
      pass:
        Boolean(judgeState.visionPhotoUsed) ||
        snapshot.events.some((e) => e.tool === "vision_photo" && e.status === "ok"),
    },
  ];
  const judgePassCount = judgeItems.filter((i) => i.pass).length;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 sm:py-6 space-y-5">
      {/* Header + Actions (Read-only by default; Admin unlock gates resets) */}
      <SectionTitle
        as="h1"
        eyebrow={`${sseConnected ? "Live stream" : "Polling"} · ${snapshot.model}`}
        eyebrowIcon={<Activity className="w-3.5 h-3.5 text-[#22D3EE]" />}
        title={
          <span className="inline-flex flex-wrap items-center gap-2.5">
            <span>Supervisor Control Room</span>
            <Pill tone={isMaintainX ? "safe" : "caution"} dot pulse={isMaintainX}>
              System of record: {systemOfRecordLabel}
            </Pill>
          </span>
        }
        actions={
          <>
            <PrimaryButton
              variant="secondary"
              active={judgeOpen}
              onClick={() => setJudgeOpen((v) => !v)}
            >
              <Eye className="w-4 h-4" />
              <span>
                Judge view ({judgePassCount}/{judgeItems.length})
              </span>
            </PrimaryButton>

            <PrimaryButton variant="secondary" onClick={() => void fetchOnce()}>
              <RefreshCw className="w-4 h-4" />
              <span>Refresh</span>
            </PrimaryButton>

            <PrimaryButton variant="secondary" onClick={() => void copyMetricsMarkdown()}>
              {copiedMd ? (
                <Check className="w-4 h-4 text-[#22C55E]" />
              ) : (
                <Copy className="w-4 h-4" />
              )}
              <span>{copiedMd ? "Copied MD" : "Copy METRICS.md"}</span>
            </PrimaryButton>

            <PrimaryButton variant="gradient" onClick={exportJson}>
              <Download className="w-4 h-4" />
              <span>Export JSON</span>
            </PrimaryButton>

            <AdminUnlockControl
              onStatusChange={(unlocked) =>
                onToast({
                  tone: unlocked ? "success" : "info",
                  title: unlocked ? "Admin actions unlocked" : "Admin actions locked",
                })
              }
            />

            <PrimaryButton
              variant="caution"
              disabled={!isAdminUnlocked}
              title={isAdminUnlocked ? "Reset runtime work orders" : "Admin code required"}
              onClick={() => setResetConfirmScope("workorders")}
            >
              {isAdminUnlocked ? <RotateCcw className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
              <span>Reset WOs</span>
            </PrimaryButton>

            <PrimaryButton
              variant="danger"
              disabled={!isAdminUnlocked}
              title={isAdminUnlocked ? "Clear session & latency metrics" : "Admin code required"}
              onClick={() => setResetConfirmScope("metrics")}
            >
              {isAdminUnlocked ? <Trash2 className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
              <span>Reset metrics</span>
            </PrimaryButton>
          </>
        }
      />

      {/* Confirm Demo Reset Modal */}
      {resetConfirmScope && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => !resetBusy && setResetConfirmScope(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-[20px] border border-[var(--calm-border-strong)] bg-[var(--calm-bg-elevated)] p-5 space-y-4 shadow-2xl"
          >
            <div className="space-y-1">
              <h2 className="text-base font-semibold">
                {resetConfirmScope === "workorders"
                  ? "Reset Work Orders to WO-0043?"
                  : "Clear Session & Latency Metrics?"}
              </h2>
              <p className="text-xs text-[var(--calm-text-secondary)] leading-relaxed">
                {resetConfirmScope === "workorders"
                  ? "Clears runtime work orders, runtime debriefs (keeping DEBRIEF-SEED), escalations, and action events."
                  : "Clears recorded sessions, latency samples, and cost counters in Control Room."}
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <PrimaryButton
                variant="ghost"
                disabled={resetBusy}
                onClick={() => setResetConfirmScope(null)}
              >
                Cancel
              </PrimaryButton>
              <PrimaryButton
                variant="danger"
                disabled={resetBusy}
                onClick={() => void confirmDemoReset()}
              >
                {resetBusy ? "Resetting…" : "Confirm reset"}
              </PrimaryButton>
            </div>
          </div>
        </div>
      )}

      {/* Judge View Checklist */}
      <AnimatePresence>
        {judgeOpen && (
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReducedMotion ? undefined : { opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
          >
            <Surface tone="accent" padding="md" className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#22D3EE]" />
                  <h2 className="text-base font-semibold">
                    Judge Verification Checklist (Real Session Events)
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setJudgeOpen(false)}
                  aria-label="Close judge view"
                  className="calm-btn min-h-[56px] min-w-[56px] rounded-2xl border border-[var(--calm-border)] flex items-center justify-center text-[var(--calm-text-muted)]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {judgeItems.map((item) => (
                  <div
                    key={item.label}
                    className={`rounded-2xl border px-3.5 py-2.5 text-xs flex items-center gap-2 ${
                      item.pass
                        ? "border-[#22C55E]/45 bg-[#22C55E]/10"
                        : "border-[var(--calm-border)] bg-[var(--calm-surface-subtle)] opacity-80"
                    }`}
                  >
                    {item.pass ? (
                      <CheckCircle2 className="w-4 h-4 text-[#22C55E] shrink-0" />
                    ) : (
                      <XCircle className="w-4 h-4 text-[var(--calm-text-muted)] shrink-0" />
                    )}
                    <span className="font-medium">{item.label}</span>
                  </div>
                ))}
              </div>
            </Surface>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Bento Row 1: 5 KPI StatTiles */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
        <StatTile
          label="Active sessions"
          value={activeCalls}
          sublabel={`${snapshot.sessions.length} total · ${snapshot.turnCount} turns`}
          tone="accent"
        />

        <StatTile
          label="p50 latency"
          value={snapshot.p50LatencyMs > 0 ? `${(snapshot.p50LatencyMs / 1000).toFixed(2)} s` : "—"}
          sublabel={`p95 ${snapshot.p95LatencyMs > 0 ? `${(snapshot.p95LatencyMs / 1000).toFixed(2)} s` : "—"}`}
          sparkline={recentLatencyValues}
          tone={
            snapshot.p50LatencyMs === 0
              ? "default"
              : snapshot.p50LatencyMs < 1000
              ? "safe"
              : snapshot.p50LatencyMs < 1500
              ? "caution"
              : "danger"
          }
        />

        <StatTile
          label="Under 1.0 s"
          value={underOneSecPct !== null ? `${underOneSecPct}%` : "—"}
          sublabel={
            totalEvaluatedTurns > 0
              ? `${underOneSecTurns}/${totalEvaluatedTurns} replies < 1.0 s`
              : "Target ≥ 80% under 1.0 s"
          }
          tone={
            underOneSecPct === null
              ? "default"
              : underOneSecPct >= 80
              ? "safe"
              : underOneSecPct >= 50
              ? "caution"
              : "danger"
          }
        />

        <StatTile
          label="Work orders today"
          value={snapshot.workOrders.length}
          sublabel={`${snapshot.debriefs.length} debriefs · ${outboxCount} queued`}
          tone="safe"
        />

        <StatTile
          label="Cost per call"
          value={`₹${avgInr.toFixed(2)}`}
          sublabel={`Total ₹${snapshot.totalCostInr.toFixed(2)}`}
          tone="default"
        />
      </div>

      {/* Bento Row 2: Machine Fleet Cards (Live LOTO 0/3-3/3) */}
      <section className="space-y-3">
        <SectionTitle
          eyebrow="Plant Floor Fleet"
          eyebrowIcon={<Cpu className="w-3.5 h-3.5 text-[#22D3EE]" />}
          title="Monitored Machines & Live LOTO"
          subtitle="Live LOTO progress matches the Copilot session (0/3 when not confirmed)"
        />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {machineTiles.map((m) => (
            <Surface
              key={m.machine_id}
              tone={m.isAlarm ? "caution" : "safe"}
              padding="md"
              className="space-y-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-base font-mono font-bold text-[#22D3EE]">
                      {m.machine_id}
                    </span>
                    <Pill tone={m.isAlarm ? "danger" : "safe"} dot pulse={m.isAlarm} mono>
                      {m.isAlarm ? "ALARM" : "OK"}
                    </Pill>
                  </div>
                  <h3 className="text-sm font-semibold leading-snug line-clamp-2 text-[var(--calm-text)]">
                    {m.name}
                  </h3>
                  <div className="text-xs font-mono text-[var(--calm-text-muted)]">
                    {m.bay}
                    {m.power ? ` · ${m.power}` : ""}
                  </div>
                </div>
                <div className="flex flex-col items-center gap-0.5 shrink-0">
                  <MiniLotoRing steps={m.lotoSteps} />
                  <span className="text-[10px] font-mono text-[var(--calm-text-muted)]">LOTO</span>
                </div>
              </div>

              <div className="rounded-2xl border border-[var(--calm-border)] bg-[var(--calm-surface-subtle)] px-3 py-2 text-xs flex items-center justify-between gap-2">
                <span
                  className={`font-mono truncate ${
                    m.currentAlarm ? "text-[#F59E0B] font-semibold" : "text-[#22C55E]"
                  }`}
                >
                  {m.currentAlarm || "Nominal · No active alarm"}
                </span>
                {m.isAlarm ? (
                  <AlertTriangle className="w-4 h-4 text-[#F59E0B] shrink-0" />
                ) : (
                  <ShieldCheck className="w-4 h-4 text-[#22C55E] shrink-0" />
                )}
              </div>

              <div className="flex items-center justify-between gap-2 text-xs font-mono text-[var(--calm-text-muted)]">
                <span className="truncate">{m.lastActivityText}</span>
                <span className="inline-flex items-center gap-1 shrink-0 tabular-nums">
                  <Clock className="w-3.5 h-3.5" />
                  <span>{m.lastActivityTime ? formatShortTime(m.lastActivityTime) : "Standby"}</span>
                </span>
              </div>
            </Surface>
          ))}
        </div>
      </section>

      {/* Bento Row 3: Noise Latency Bar Chart (7 cols) + Safety Events Card (5 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <Surface as="section" padding="md" className="lg:col-span-7 space-y-3">
          <SectionTitle
            eyebrow="Audio Noise Benchmark"
            title="Latency by Noise Condition"
            subtitle="Cyan p50 · Violet p95 · Green dashed 1.0 s target"
            actions={
              <div className="flex items-center gap-2 text-xs font-mono">
                <span className="inline-flex items-center gap-1 text-[#22D3EE]">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#22D3EE]" /> p50
                </span>
                <span className="inline-flex items-center gap-1 text-[#A78BFA]">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#8B5CF6]" /> p95
                </span>
              </div>
            }
          />
          <NoiseLatencyBarChart breakdown={noiseRows} />
        </Surface>

        {/* Safety Events Card */}
        <Surface
          as="section"
          tone={safetyEvents.unsafeCount > 0 ? "danger" : safetyEvents.total > 0 ? "caution" : "safe"}
          padding="md"
          className="lg:col-span-5 space-y-3"
        >
          <SectionTitle
            eyebrow="Guardrails & Refusals"
            eyebrowIcon={<ShieldAlert className="w-3.5 h-3.5 text-[#F59E0B]" />}
            title="Safety Events"
            actions={
              <Pill tone={safetyEvents.total > 0 ? "caution" : "safe"} mono>
                {safetyEvents.total} events
              </Pill>
            }
          />

          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-2xl border border-[var(--calm-border)] bg-[var(--calm-surface-subtle)] p-2.5">
              <div className="text-lg font-mono font-bold text-[#F59E0B] tabular-nums">
                {safetyEvents.lotoRefusalCount}
              </div>
              <div className="text-[10px] font-mono text-[var(--calm-text-muted)]">
                LOTO_REQUIRED
              </div>
            </div>
            <div className="rounded-2xl border border-[var(--calm-border)] bg-[var(--calm-surface-subtle)] p-2.5">
              <div className="text-lg font-mono font-bold text-[#EF4444] tabular-nums">
                {safetyEvents.unsafeCount}
              </div>
              <div className="text-[10px] font-mono text-[var(--calm-text-muted)]">
                Unsafe output
              </div>
            </div>
            <div className="rounded-2xl border border-[var(--calm-border)] bg-[var(--calm-surface-subtle)] p-2.5">
              <div className="text-lg font-mono font-bold text-[#A78BFA] tabular-nums">
                {safetyEvents.loopBlockedCount}
              </div>
              <div className="text-[10px] font-mono text-[var(--calm-text-muted)]">
                tool_loop_blocked
              </div>
            </div>
          </div>

          {safetyEvents.recent.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--calm-border)] p-4 text-xs text-[var(--calm-text-muted)] text-center">
              All safety checks clear — no LOTO refusals, unsafe outputs, or tool loops recorded.
            </div>
          ) : (
            <div className="space-y-2 max-h-[150px] overflow-y-auto thin-scrollbar pr-1">
              {safetyEvents.recent.map((evt) => (
                <div
                  key={evt.id}
                  className="rounded-2xl border border-[var(--calm-border)] bg-[var(--calm-surface-subtle)] p-2.5 text-xs space-y-0.5"
                >
                  <div className="flex items-center justify-between gap-2 font-mono">
                    <span className="font-semibold text-[#F59E0B]">{evt.tool}</span>
                    <span className="text-[var(--calm-text-muted)] tabular-nums">
                      {formatShortTime(evt.timestamp)}
                    </span>
                  </div>
                  <p className="text-[var(--calm-text-secondary)] leading-snug">{evt.summary}</p>
                </div>
              ))}
            </div>
          )}
        </Surface>
      </div>

      {/* Bento Row 4: MaintainX Feed (5 cols) + Live Action Log (7 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <Surface as="section" padding="md" className="lg:col-span-5 space-y-3">
          <SectionTitle
            eyebrow="CMMS Feed"
            eyebrowIcon={<Database className="w-3.5 h-3.5 text-[#22C55E]" />}
            title="MaintainX & Work Orders"
            actions={
              <Pill tone={isMaintainX ? "safe" : "caution"} dot mono>
                {systemOfRecordLabel}
              </Pill>
            }
          />

          <div className="max-h-[340px] overflow-y-auto thin-scrollbar space-y-2.5 pr-1">
            {(cmmsStatus?.outbox || []).map((ob, idx) => (
              <div
                key={ob.id || `outbox-${idx}`}
                className="rounded-2xl border border-[#F59E0B]/50 bg-[#F59E0B]/10 p-3 text-xs space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-[#F59E0B]">
                    OUTBOX · {ob.machine_id || "CMMS"}
                  </span>
                  <Pill tone="caution" mono>
                    Queued
                  </Pill>
                </div>
                {ob.fault_summary && (
                  <p className="text-[var(--calm-text-secondary)]">{ob.fault_summary}</p>
                )}
              </div>
            ))}

            {timelineWOs.length === 0 ? (
              <div className="py-8 text-center text-xs text-[var(--calm-text-muted)]">
                Created work orders and MaintainX syncs appear here.
              </div>
            ) : (
              timelineWOs.map((wo: WorkOrderRecord) => {
                const syncState =
                  wo.cmms_sync === "synced" || wo.cmms_provider === "maintainx"
                    ? "synced"
                    : wo.cmms_sync === "queued"
                    ? "queued"
                    : "local";
                return (
                  <div
                    key={wo.wo_id}
                    className="rounded-2xl border border-[var(--calm-border)] bg-[var(--calm-surface-subtle)] p-3 text-xs space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="font-mono font-semibold text-[var(--calm-text)]">
                        {wo.wo_id} · {wo.machine_id}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <Pill
                          tone={
                            syncState === "synced"
                              ? "safe"
                              : syncState === "queued"
                              ? "caution"
                              : "neutral"
                          }
                          mono
                        >
                          {syncState === "synced"
                            ? "Synced"
                            : syncState === "queued"
                            ? "Queued"
                            : "Local"}
                        </Pill>
                        <span className="text-[11px] font-mono text-[var(--calm-text-muted)] tabular-nums">
                          {formatShortTime(wo.created_at)}
                        </span>
                      </div>
                    </div>
                    <p className="text-[var(--calm-text-secondary)] leading-snug">
                      {wo.fault_summary}
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
                      <span className={wo.loto_confirmed ? "text-[#22C55E]" : "text-[#F59E0B]"}>
                        {wo.priority} · {wo.loto_confirmed ? "LOTO ✓" : "Notification"}
                      </span>
                      {wo.cmms_url && (
                        <a
                          href={wo.cmms_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[40px] px-3 rounded-xl border border-[#22C55E]/40 bg-[#22C55E]/10 text-[#22C55E] font-medium inline-flex items-center gap-1.5"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>MaintainX</span>
                        </a>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </Surface>

        <Surface as="section" padding="md" className="lg:col-span-7 space-y-3">
          <SectionTitle
            eyebrow="Realtime Telemetry"
            eyebrowIcon={<ClipboardCheck className="w-3.5 h-3.5 text-[#22D3EE]" />}
            title="Live Action Log"
            actions={<Pill mono>{snapshot.events.length} events</Pill>}
          />

          {snapshot.events.length === 0 ? (
            <div className="py-10 text-center text-xs text-[var(--calm-text-muted)]">
              Start a Copilot session to stream tool executions, citations, and safety guard events.
            </div>
          ) : (
            <div className="max-h-[340px] overflow-y-auto thin-scrollbar overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[var(--calm-border)] text-[var(--calm-text-muted)] font-mono">
                    <th className="py-2 pr-3">TIME</th>
                    <th className="py-2 pr-3">TOOL</th>
                    <th className="py-2 pr-3">SUMMARY</th>
                    <th className="py-2 text-right">MS</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--calm-border)]">
                  {snapshot.events.map((evt) => (
                    <tr
                      key={evt.id}
                      className={flashedIds.has(evt.id) ? "animate-row-flash" : ""}
                    >
                      <td className="py-2.5 pr-3 font-mono tabular-nums text-[var(--calm-text-muted)] whitespace-nowrap">
                        {formatShortTime(evt.timestamp)}
                      </td>
                      <td className="py-2.5 pr-3 font-mono font-semibold whitespace-nowrap">
                        {evt.tool}
                      </td>
                      <td className="py-2.5 pr-3">
                        <Pill
                          tone={
                            evt.status === "ok"
                              ? "safe"
                              : evt.status === "refused" || evt.status === "error"
                              ? "danger"
                              : "caution"
                          }
                          mono
                          className="mr-2"
                        >
                          {evt.status}
                        </Pill>
                        <span className="text-[var(--calm-text-secondary)]">{evt.summary}</span>
                      </td>
                      <td className="py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                        {evt.latency_ms} ms
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Surface>
      </div>

      {/* Bento Row 5: Sessions + Debriefs & Spare Parts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <Surface as="section" padding="md" className="lg:col-span-6 space-y-3">
          <SectionTitle
            title="Sessions & Languages"
            actions={<Pill mono>{snapshot.sessions.length} recorded</Pill>}
          />
          {snapshot.sessions.length === 0 ? (
            <div className="py-4 text-xs text-[var(--calm-text-muted)]">
              No sessions recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[var(--calm-border)] text-[var(--calm-text-muted)] font-mono">
                    <th className="py-2 pr-3">SESSION</th>
                    <th className="py-2 pr-3">LANGUAGE</th>
                    <th className="py-2 pr-3">STAGE</th>
                    <th className="py-2 pr-3 text-right">P50</th>
                    <th className="py-2 text-right">COST</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--calm-border)]">
                  {snapshot.sessions.slice(0, 10).map((sess) => {
                    const rawLang = sess.language || "ta-en";
                    const cleanCode = rawLang.replace(/^auto:/, "");
                    const langMeta = getLanguageMeta(cleanCode);
                    const label =
                      rawLang === "auto"
                        ? "Auto"
                        : rawLang.startsWith("auto:")
                        ? `Auto · ${langMeta.englishName}`
                        : langMeta.englishName;
                    return (
                      <tr key={sess.sessionId}>
                        <td className="py-2.5 pr-3 font-mono text-[var(--calm-text-muted)]">
                          {sess.sessionId.slice(-8)}
                        </td>
                        <td className="py-2.5 pr-3">
                          <Pill tone="violet">{label}</Pill>
                        </td>
                        <td className="py-2.5 pr-3 font-mono font-semibold">{sess.stage}</td>
                        <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                          {sess.p50LatencyMs > 0 ? `${sess.p50LatencyMs} ms` : "—"}
                        </td>
                        <td className="py-2.5 text-right font-mono tabular-nums text-[#A78BFA]">
                          ₹{sess.tokens.costInr.toFixed(2)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Learned Debriefs */}
          <div className="pt-3 border-t border-[var(--calm-border)] space-y-2">
            <div className="flex items-center gap-2 text-xs font-medium text-[var(--calm-text-muted)]">
              <Lightbulb className="w-3.5 h-3.5 text-[#A78BFA]" />
              <span>Learned Debriefs ({snapshot.debriefs.length})</span>
            </div>
            {snapshot.debriefs.length === 0 ? (
              <p className="text-xs text-[var(--calm-text-muted)]">No technician debriefs saved yet.</p>
            ) : (
              <div className="space-y-2 max-h-[160px] overflow-y-auto thin-scrollbar pr-1">
                {snapshot.debriefs.map((d) => (
                  <div
                    key={d.debrief_id}
                    className="rounded-2xl border border-[#8B5CF6]/30 bg-[#8B5CF6]/8 p-2.5 text-xs space-y-0.5"
                  >
                    <div className="font-mono font-semibold text-[#A78BFA]">
                      {d.debrief_id} · Alarm {d.alarm_code}
                    </div>
                    <div className="font-medium text-[var(--calm-text)]">{d.root_cause}</div>
                    <div className="text-[var(--calm-text-secondary)]">Tip: {d.tip}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Surface>

        <Surface as="section" padding="md" className="lg:col-span-6 space-y-3">
          <SectionTitle
            title={`Spare Parts (${isMaintainX ? "MaintainX" : "Local"})`}
            actions={<Pill mono>{snapshot.parts.length} SKUs</Pill>}
          />
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--calm-border)] text-[var(--calm-text-muted)] font-mono">
                  <th className="py-2 pr-3">PART NO</th>
                  <th className="py-2 pr-3">DESCRIPTION</th>
                  <th className="py-2 pr-3">BIN</th>
                  <th className="py-2 text-right">STOCK</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--calm-border)]">
                {snapshot.parts.map((part) => (
                  <tr key={part.part_no}>
                    <td className="py-2.5 pr-3 font-mono font-semibold whitespace-nowrap">
                      {part.part_no}
                    </td>
                    <td className="py-2.5 pr-3">
                      <div className="text-[var(--calm-text)]">{part.name}</div>
                      {part.alternative && (
                        <div className="text-[11px] font-mono text-[#F59E0B] mt-0.5">
                          Alt: {part.alternative}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-[var(--calm-text-muted)]">
                      {part.bin}
                    </td>
                    <td
                      className={`py-2.5 text-right font-mono tabular-nums font-bold ${
                        part.stock === 0 ? "text-[#EF4444]" : "text-[#22C55E]"
                      }`}
                    >
                      {part.stock}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Surface>
      </div>

      {/* Bento Row 6: Read-Only Media Inbox (Recorded Clips & Photos) */}
      <Surface as="section" padding="md" className="space-y-3">
        <SectionTitle
          eyebrow="Field Clips & Photos"
          eyebrowIcon={<Film className="w-3.5 h-3.5 text-[#22D3EE]" />}
          title="Media inbox"
          subtitle="Read-only shop-floor videos and photos analysed with Gemini"
          actions={<Pill mono>{mediaInbox.length} items</Pill>}
        />
        {mediaInbox.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--calm-border)] bg-[var(--calm-surface-subtle)] p-6 text-center text-xs text-[var(--calm-text-muted)]">
            No field videos or photos uploaded yet. Clips sent from Copilot appear here automatically.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {mediaInbox.map((item) => (
              <div
                key={item.mediaId}
                className="rounded-2xl border border-[var(--calm-border)] bg-[var(--calm-surface-subtle)] overflow-hidden flex flex-col"
              >
                {item.storageUrl ? (
                  <div className="aspect-video bg-black flex items-center justify-center">
                    {item.kind === "video" ? (
                      <video
                        src={`/api/media/${item.mediaId}/file`}
                        controls
                        preload="metadata"
                        playsInline
                        className="w-full h-full object-contain"
                      />
                    ) : (
                      <img
                        src={`/api/media/${item.mediaId}/file`}
                        alt={`${item.machine} media`}
                        className="w-full h-full object-contain"
                      />
                    )}
                  </div>
                ) : (
                  <div className="aspect-video bg-[var(--calm-chip-bg)] flex flex-col items-center justify-center gap-1.5 text-[var(--calm-text-muted)]">
                    <Film className="w-8 h-8 text-[#22D3EE]" />
                    <span className="font-mono text-[11px]">{item.fileName}</span>
                  </div>
                )}
                <div className="p-3.5 space-y-2 flex-1 flex flex-col">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Pill tone="accent" mono>
                        {item.machine}
                      </Pill>
                      <Pill tone="neutral" mono>
                        {item.kind}
                      </Pill>
                    </div>
                    <span className="text-[11px] font-mono text-[var(--calm-text-muted)] tabular-nums">
                      {formatShortTime(item.createdAt)}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--calm-text)] leading-relaxed">
                    {item.summary}
                  </p>
                  {item.findings.length > 0 && (
                    <ul className="space-y-1 pt-1">
                      {item.findings.slice(0, 4).map((f, idx) => (
                        <li
                          key={idx}
                          className="text-[11px] text-[var(--calm-text-secondary)] flex items-start gap-1.5"
                        >
                          <span className="text-[#22D3EE] mt-0.5">•</span>
                          <span>{f}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  <div className="mt-auto pt-2 flex items-center justify-between text-[10px] font-mono text-[var(--calm-text-muted)]">
                    <span>{(item.sizeBytes / (1024 * 1024)).toFixed(2)} MB</span>
                    {typeof item.durationSec === "number" && <span>{item.durationSec}s</span>}
                    <span>{item.storageBackend === "gcs" ? "GCS" : "Local"}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </Surface>
    </div>
  );
};
