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

export interface LiveMachineLotoState {
  steps: number;
  confirmed: boolean;
}

interface Props {
  judgeState: JudgeChecklistState;
  liveLotoByMachine?: Record<string, LiveMachineLotoState>;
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
  { key: "noise_browser_ns", short: "noise_browser", detail: "Factory · Browser NS" },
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

  const width = 560;
  const height = 215;
  const padL = 48;
  const padR = 16;
  const padT = 24;
  const padB = 54;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const maxMs = Math.max(
    1400,
    ...rows.flatMap((r) => [r.data.p50Ms, r.data.p95Ms])
  );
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
      {/* Horizontal guide lines */}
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

      {/* Grouped Bars (p50 cyan, p95 violet) */}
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
                  rx="4"
                  fill={row.data.p50Ms < 1000 ? "#22D3EE" : "#F59E0B"}
                  fillOpacity="0.9"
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
                  rx="4"
                  fill="#A78BFA"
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
              <>
                <rect
                  x={p50X}
                  y={padT + innerH - 18}
                  width={barW}
                  height={18}
                  rx="4"
                  fill="none"
                  stroke="currentColor"
                  strokeOpacity="0.22"
                  strokeDasharray="3 3"
                />
                <rect
                  x={p95X}
                  y={padT + innerH - 18}
                  width={barW}
                  height={18}
                  rx="4"
                  fill="none"
                  stroke="currentColor"
                  strokeOpacity="0.22"
                  strokeDasharray="3 3"
                />
                <text
                  x={cx}
                  y={padT + innerH - 24}
                  textAnchor="middle"
                  fill="currentColor"
                  fillOpacity="0.4"
                  fontSize="8.5"
                  fontFamily="JetBrains Mono, monospace"
                >
                  no samples
                </text>
              </>
            )}

            {/* Condition label */}
            <text
              x={cx}
              y={padT + innerH + 16}
              textAnchor="middle"
              fill="currentColor"
              fillOpacity="0.85"
              fontSize="9.5"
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

function LatencyAreaChart({
  samples,
  p50,
  p95,
}: {
  samples: Array<{ replyLatencyMs: number; hadToolCall: boolean }>;
  p50: number;
  p95: number;
}) {
  const width = 480;
  const height = 165;
  const padL = 40;
  const padR = 14;
  const padT = 16;
  const padB = 24;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const maxVal = Math.max(1400, p95 || 0, ...samples.map((s) => s.replyLatencyMs), 1000);
  const yFor = (val: number) => padT + innerH - Math.min(1, val / maxVal) * innerH;

  if (samples.length === 0) {
    return (
      <div className="h-[165px] rounded-xl border border-dashed border-[var(--hud-border)] flex items-center justify-center text-xs text-[var(--hud-text-muted)] font-mono">
        Turn latencies will plot here as turns complete.
      </div>
    );
  }

  const points = samples.map((s, idx) => {
    const x =
      samples.length === 1
        ? padL + innerW / 2
        : padL + (idx / (samples.length - 1)) * innerW;
    const y = yFor(s.replyLatencyMs);
    return { x, y, val: s.replyLatencyMs, hadTool: s.hadToolCall };
  });

  const linePath = points
    .map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
    .join(" ");
  const areaPath = `${linePath} L${points[points.length - 1].x.toFixed(1)},${(
    padT + innerH
  ).toFixed(1)} L${points[0].x.toFixed(1)},${(padT + innerH).toFixed(1)} Z`;

  const yTarget = yFor(1000);
  const yP50 = p50 > 0 ? yFor(p50) : null;
  const yP95 = p95 > 0 ? yFor(p95) : null;

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-[165px]" role="img" aria-label="Reply latency area chart">
      <defs>
        <linearGradient id="latAreaGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#22D3EE" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#22D3EE" stopOpacity="0.02" />
        </linearGradient>
      </defs>

      <line
        x1={padL}
        y1={padT + innerH}
        x2={width - padR}
        y2={padT + innerH}
        stroke="currentColor"
        strokeOpacity="0.15"
      />

      <line
        x1={padL}
        y1={yTarget}
        x2={width - padR}
        y2={yTarget}
        stroke="#22C55E"
        strokeWidth="1.2"
        strokeDasharray="4 4"
      />
      <text x={4} y={yTarget + 4} fill="#22C55E" fontSize="9" fontFamily="JetBrains Mono, monospace">
        1.0s
      </text>

      {yP50 !== null && (
        <>
          <line
            x1={padL}
            y1={yP50}
            x2={width - padR}
            y2={yP50}
            stroke="#A78BFA"
            strokeWidth="1"
            strokeDasharray="3 3"
          />
          <text x={4} y={yP50 + 4} fill="#A78BFA" fontSize="9" fontFamily="JetBrains Mono, monospace">
            p50
          </text>
        </>
      )}

      {yP95 !== null && (
        <>
          <line
            x1={padL}
            y1={yP95}
            x2={width - padR}
            y2={yP95}
            stroke="#F59E0B"
            strokeWidth="1"
            strokeDasharray="3 3"
          />
          <text
            x={4}
            y={Math.max(11, yP95 + 4)}
            fill="#F59E0B"
            fontSize="9"
            fontFamily="JetBrains Mono, monospace"
          >
            p95
          </text>
        </>
      )}

      {samples.length > 1 && <path d={areaPath} fill="url(#latAreaGrad)" />}
      {samples.length > 1 && (
        <path
          d={linePath}
          fill="none"
          stroke="#22D3EE"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}

      {points.map((p, i) => (
        <circle
          key={i}
          cx={p.x}
          cy={p.y}
          r="3.8"
          fill={p.val < 1000 ? "#22C55E" : p.val < 1500 ? "#F59E0B" : "#EF4444"}
          stroke="#07090D"
          strokeWidth="1.2"
        />
      ))}
      <text
        x={width - padR}
        y={height - 6}
        textAnchor="end"
        fill="currentColor"
        fillOpacity="0.55"
        fontSize="9"
        fontFamily="JetBrains Mono, monospace"
      >
        Last {samples.length} turns
      </text>
    </svg>
  );
}

function CostBarChart({ sessions }: { sessions: DashboardSnapshot["sessions"] }) {
  const recent = sessions.slice(0, 8).reverse();
  if (recent.length === 0) {
    return (
      <div className="h-[165px] rounded-xl border border-dashed border-[var(--hud-border)] flex items-center justify-center text-xs text-[var(--hud-text-muted)] font-mono">
        Session INR cost bars will appear once calls start.
      </div>
    );
  }

  const width = 420;
  const height = 165;
  const padL = 16;
  const padR = 16;
  const padT = 22;
  const padB = 26;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;
  const maxCost = Math.max(0.5, ...recent.map((s) => s.tokens.costInr));

  const bars = recent.map((s, i) => {
    const barW = Math.min(36, innerW / recent.length - 10);
    const step = innerW / recent.length;
    const x = padL + i * step + (step - barW) / 2;
    const barH = Math.max(6, (s.tokens.costInr / maxCost) * innerH);
    const y = padT + innerH - barH;
    return { s, x, y, barW, barH };
  });

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-[165px]" role="img" aria-label="Call cost bar chart in INR">
      <line
        x1={padL}
        y1={padT + innerH}
        x2={width - padR}
        y2={padT + innerH}
        stroke="currentColor"
        strokeOpacity="0.15"
      />
      {bars.map((b, i) => (
        <g key={b.s.sessionId}>
          <rect
            x={b.x}
            y={b.y}
            width={b.barW}
            height={b.barH}
            rx="5"
            fill="#A78BFA"
            fillOpacity="0.82"
          />
          <text
            x={b.x + b.barW / 2}
            y={b.y - 5}
            textAnchor="middle"
            fill="currentColor"
            fontSize="9"
            fontFamily="JetBrains Mono, monospace"
          >
            ₹{b.s.tokens.costInr.toFixed(2)}
          </text>
          <text
            x={b.x + b.barW / 2}
            y={height - 8}
            textAnchor="middle"
            fill="currentColor"
            fillOpacity="0.6"
            fontSize="9"
            fontFamily="JetBrains Mono, monospace"
          >
            C{i + 1}
          </text>
        </g>
      ))}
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
    <div className="relative w-12 h-12 flex items-center justify-center shrink-0" title={`LOTO ${clamped}/3`}>
      <svg viewBox="0 0 46 46" className="w-full h-full -rotate-90" aria-hidden="true">
        <circle cx="23" cy="23" r={r} fill="none" stroke="var(--hud-border)" strokeWidth="4" />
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
  onToast,
}) => {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const { adminCode, isAdminUnlocked } = useAdminSession();
  const [snapshot, setSnapshot] = useState<ExtendedDashboardSnapshot | null>(null);
  const [cmmsStatus, setCmmsStatus] = useState<ExtendedCmmsStatus | null>(null);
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

  const fetchCmms = useCallback(async () => {
    try {
      const res = await fetch("/api/cmms/status");
      if (res.ok) {
        setCmmsStatus((await res.json()) as ExtendedCmmsStatus);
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
    await fetchCmms();
  }, [fetchCmms, handleIncomingSnapshot]);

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
    const cmmsTimer = window.setInterval(() => {
      void fetchCmms();
    }, 15000);
    return () => {
      es.close();
      window.clearInterval(cmmsTimer);
      setSseConnected(false);
    };
  }, [fetchCmms, fetchOnce, handleIncomingSnapshot]);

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

  const groupedWOs = useMemo(() => {
    const groups: Record<WorkOrderRecord["priority"], WorkOrderRecord[]> = {
      emergency_stop: [],
      high: [],
      medium: [],
      low: [],
    };
    for (const wo of snapshot?.workOrders || []) {
      groups[wo.priority]?.push(wo);
    }
    return groups;
  }, [snapshot]);

  // Activity timeline: work orders newest first
  const timelineWOs = useMemo(() => {
    return [...(snapshot?.workOrders || [])].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
  }, [snapshot]);

  // Machine tiles data derived purely from streamed snapshot
  const machineTiles = useMemo(() => {
    const base =
      snapshot?.machines && snapshot.machines.length > 0 ? snapshot.machines : DEFAULT_MACHINES;
    const events = snapshot?.events || [];
    const wos = snapshot?.workOrders || [];

    return base.map((m) => {
      const mWos = wos
        .filter((w) => w.machine_id === m.machine_id)
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
      const openWo = mWos.find((w) => w.status === "open") || mWos[0] || null;
      const mEvents = events.filter((e) => {
        const argMachine =
          typeof e.args?.machine_id === "string" ? e.args.machine_id : "";
        return argMachine === m.machine_id || e.summary.includes(m.machine_id);
      });
      const latestEvt = mEvents[0] || null;

      // LIVE LOTO state per machine (exact same source as Copilot; 0/3 when not confirmed — never seed WOs)
      const liveEntry = liveLotoByMachine?.[m.machine_id.toUpperCase()];
      const lotoSteps = liveEntry ? (liveEntry.confirmed ? 3 : liveEntry.steps) : 0;

      const alarmMatch =
        openWo?.fault_summary.match(/alarm\s*#?\s*\d+/i)?.[0] ||
        latestEvt?.summary.match(/alarm\s*#?\s*\d+/i)?.[0] ||
        null;

      const currentAlarm = alarmMatch
        ? alarmMatch.toUpperCase()
        : openWo
        ? openWo.fault_summary
        : m.status === "alarm"
        ? "Active fault check"
        : null;

      const lastActivityTime = latestEvt?.timestamp || openWo?.created_at || null;
      const lastActivityText = latestEvt
        ? `${latestEvt.tool} · ${latestEvt.status}`
        : openWo
        ? `${openWo.wo_id} (${openWo.priority})`
        : "Bay standby";

      return {
        ...m,
        lotoSteps,
        currentAlarm,
        lastActivityTime,
        lastActivityText,
        isAlarm: m.status === "alarm" || Boolean(openWo && openWo.status === "open"),
      };
    });
  }, [snapshot, liveLotoByMachine]);

  // Safety ticker items strictly from already-streamed events
  const safetyTicker = useMemo(() => {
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
    const all = [...unsafeOutputs, ...lotoRefusals, ...loopBlocked].sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
    return {
      unsafeCount: unsafeOutputs.length,
      lotoRefusalCount: lotoRefusals.length,
      loopBlockedCount: loopBlocked.length,
      total: unsafeOutputs.length + lotoRefusals.length + loopBlocked.length,
      latest: all[0] || null,
    };
  }, [snapshot]);

  if (!snapshot) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-5">
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="hud-panel p-4 space-y-2">
              <div className="h-3 w-20 rounded hud-skeleton" />
              <div className="h-7 w-24 rounded hud-skeleton" />
            </div>
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="hud-panel h-36 hud-skeleton" />
          <div className="hud-panel h-36 hud-skeleton" />
          <div className="hud-panel h-36 hud-skeleton" />
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="hud-panel h-56 hud-skeleton" />
          <div className="hud-panel h-56 hud-skeleton" />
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

  // Compute % replies under 1 s from noiseBreakdown (exact across all recorded turns) or recentLatencies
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
  const outboxCount = cmmsStatus?.outboxSize ?? 0;

  // Real-event driven Judge checklist (never faked)
  const runtimeWoCreated = snapshot.workOrders.some(
    (w) => !["WO-0040", "WO-0041", "WO-0042"].includes(w.wo_id)
  );
  const detectedLangLabels = (judgeState.detectedLanguages || []).map((code) => {
    const meta = getLanguageMeta(code);
    return `${meta.englishName} ✓`;
  });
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
          ? `Languages used this session: ${detectedLangLabels.join(" ")}`
          : "Languages used this session: None detected yet",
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
      label: "Grounded manual citation received",
      pass:
        judgeState.groundedCitation ||
        snapshot.events.some((e) => e.tool === "search_machine_manuals" && e.status === "ok"),
    },
    {
      label: "Vision: alarm read from image",
      pass:
        Boolean(judgeState.visionPhotoUsed) ||
        snapshot.events.some((e) => e.tool === "vision_photo" && e.status === "ok"),
    },
  ];
  const judgePassCount = judgeItems.filter((i) => i.pass).length;

  return (
    <TabStage className="max-w-7xl mx-auto px-4 sm:px-6 py-5 sm:py-6 space-y-5">
      {/* Control Room Header (Read-Only by Default) */}
      <SectionHeader
        as="h1"
        eyebrow={`${sseConnected ? "SSE STREAM LIVE" : "POLLING"} · ${snapshot.model} · ${
          snapshot.backend || "gemini-api"
        }`}
        eyebrowIcon={<Activity className="w-3.5 h-3.5 shrink-0" />}
        title={
          <span className="inline-flex flex-wrap items-center gap-2.5">
            <span>Control Room</span>
            <HoloChip tone={isMaintainX ? "emerald" : "amber"} dot pulse={isMaintainX}>
              System of record: {isMaintainX ? "MaintainX" : "Local mock"}
            </HoloChip>
          </span>
        }
        actions={
          <>
            <HoloButton
              variant="secondary"
              active={judgeOpen}
              onClick={() => setJudgeOpen((v) => !v)}
            >
              <Eye className="w-4 h-4 shrink-0" />
              <span>
                Judge view ({judgePassCount}/{judgeItems.length})
              </span>
            </HoloButton>

            <HoloButton variant="secondary" onClick={() => void fetchOnce()}>
              <RefreshCw className="w-3.5 h-3.5 shrink-0" />
              <span>Refresh</span>
            </HoloButton>

            <HoloButton variant="violet" onClick={() => void copyMetricsMarkdown()}>
              {copiedMd ? (
                <Check className="w-3.5 h-3.5 text-[#22C55E] shrink-0" />
              ) : (
                <Copy className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{copiedMd ? "Copied MD" : "Copy METRICS.md"}</span>
            </HoloButton>

            <HoloButton variant="primary" onClick={exportJson}>
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span>Export JSON</span>
            </HoloButton>

            <AdminUnlockControl
              onStatusChange={(unlocked) =>
                onToast({
                  tone: unlocked ? "success" : "info",
                  title: unlocked ? "Admin actions unlocked" : "Admin actions locked",
                })
              }
            />

            <HoloButton
              variant="ghost"
              disabled={!isAdminUnlocked}
              title={isAdminUnlocked ? "Reset runtime work orders" : "Admin code required"}
              className="border-[#F59E0B]/50 bg-[#F59E0B]/10 text-[#F59E0B]"
              onClick={() => setResetConfirmScope("workorders")}
            >
              {isAdminUnlocked ? (
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Lock className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>Reset WOs</span>
            </HoloButton>

            <HoloButton
              variant="danger"
              disabled={!isAdminUnlocked}
              title={isAdminUnlocked ? "Reset session & latency metrics" : "Admin code required"}
              onClick={() => setResetConfirmScope("metrics")}
            >
              {isAdminUnlocked ? (
                <Trash2 className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Lock className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>Reset metrics</span>
            </HoloButton>
          </>
        }
      />

      {/* Safety Ticker — ONLY shown when real safety/LOTO/loop events exist in streamed data */}
      {safetyTicker.total > 0 && (
        <HoloPanel
          as="section"
          tone={safetyTicker.unsafeCount > 0 ? "red" : "amber"}
          padding="sm"
          aria-label="Safety intervention ticker"
          className="safety-priority-surface"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 text-xs font-mono font-bold uppercase tracking-wider text-[#F59E0B]">
                <ShieldAlert className="w-4 h-4 text-[#EF4444] shrink-0" />
                <span>Safety Guard Ticker</span>
              </span>
              {safetyTicker.unsafeCount > 0 && (
                <HoloChip tone="red">
                  Blocked unsafe outputs: {safetyTicker.unsafeCount}
                </HoloChip>
              )}
              {safetyTicker.lotoRefusalCount > 0 && (
                <HoloChip tone="amber">
                  LOTO_REQUIRED refusals: {safetyTicker.lotoRefusalCount}
                </HoloChip>
              )}
              {safetyTicker.loopBlockedCount > 0 && (
                <HoloChip tone="violet">
                  tool_loop_blocked: {safetyTicker.loopBlockedCount}
                </HoloChip>
              )}
            </div>
            {safetyTicker.latest && (
              <div className="text-xs font-mono text-[var(--hud-text-secondary)] truncate max-w-xl">
                {formatShortTime(safetyTicker.latest.timestamp)} · {safetyTicker.latest.tool}:{" "}
                {safetyTicker.latest.summary}
              </div>
            )}
          </div>
        </HoloPanel>
      )}

      {/* Confirm Demo Reset Modal */}
      {resetConfirmScope && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => !resetBusy && setResetConfirmScope(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md hud-panel border-[var(--hud-border-strong)] bg-[var(--hud-bg-elevated)] p-5 space-y-4 shadow-2xl"
          >
            <div className="space-y-1">
              <h2 className="text-base font-bold">
                {resetConfirmScope === "workorders"
                  ? "Reset Work Orders to WO-0043?"
                  : "Clear Session & Latency Metrics?"}
              </h2>
              <p className="text-xs text-[var(--hud-text-secondary)] leading-relaxed">
                {resetConfirmScope === "workorders"
                  ? "Clears runtime work orders, runtime debriefs (keeping DEBRIEF-SEED), escalations, and action events so the next WO is WO-0043."
                  : "Clears recorded sessions, latency samples, and cost counters in Control Room."}
              </p>
            </div>
            <div className="text-[11px] font-mono text-[var(--hud-text-muted)] rounded-xl border border-[var(--hud-border)] bg-[var(--hud-surface-subtle)] px-3 py-2">
              Authorized with session admin unlock token.
            </div>
            <div className="flex items-center justify-end gap-2">
              <HoloButton
                variant="ghost"
                disabled={resetBusy}
                onClick={() => setResetConfirmScope(null)}
              >
                Cancel
              </HoloButton>
              <HoloButton
                variant="danger"
                disabled={resetBusy}
                className="bg-[#EF4444] text-white border-[#EF4444]"
                onClick={() => void confirmDemoReset()}
              >
                {resetBusy ? "Resetting..." : "Confirm reset"}
              </HoloButton>
            </div>
          </div>
        </div>
      )}

      {/* Judge View Checklist Overlay */}
      <AnimatePresence>
        {judgeOpen && (
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReducedMotion ? undefined : { opacity: 0, y: -10 }}
            transition={{ type: "spring", stiffness: 260, damping: 24 }}
          >
            <HoloPanel as="section" tone="cyan" edgeGlow className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#22D3EE]" />
                  <h2 className="text-base font-display font-bold">
                    Judge Verification Checklist (Real Session Events Only)
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setJudgeOpen(false)}
                  aria-label="Close judge view"
                  className="min-h-[56px] min-w-[56px] rounded-xl border border-[var(--hud-border)] flex items-center justify-center text-[var(--hud-text-muted)] hover:text-[var(--hud-text)]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                {judgeItems.map((item) => (
                  <div
                    key={item.label}
                    className={`rounded-xl border px-3 py-2.5 text-xs flex items-center gap-2 ${
                      item.pass
                        ? "border-[#22C55E]/55 bg-[#22C55E]/12"
                        : "border-[var(--hud-border)] bg-[var(--hud-surface-subtle)] opacity-80"
                    }`}
                  >
                    {item.pass ? (
                      <CheckCircle2 className="w-4 h-4 text-[#22C55E] shrink-0" />
                    ) : (
                      <XCircle className="w-4 h-4 text-[var(--hud-text-muted)] shrink-0" />
                    )}
                    <span className="font-medium leading-snug">{item.label}</span>
                  </div>
                ))}
              </div>
            </HoloPanel>
          </motion.div>
        )}
      </AnimatePresence>

      {/* KPI Row: 5 HoloStat Tiles */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
        <HoloStat
          label="Active Sessions"
          value={activeCalls}
          sublabel={`${snapshot.sessions.length} total recorded`}
          secondary={`${snapshot.turnCount} voice turns`}
          tone="cyan"
          edgeGlow
        />

        <HoloStat
          label="p50 Reply Latency"
          value={snapshot.p50LatencyMs > 0 ? `${snapshot.p50LatencyMs} ms` : "—"}
          sublabel={`p95 ${snapshot.p95LatencyMs > 0 ? `${snapshot.p95LatencyMs} ms` : "—"} · No-tool ${
            snapshot.noToolP50Ms > 0 ? `${snapshot.noToolP50Ms} ms` : "—"
          }`}
          secondary={`Vision p50: ${
            snapshot.visionReplyP50Ms && snapshot.visionReplyP50Ms > 0
              ? `${snapshot.visionReplyP50Ms} ms`
              : "—"
          }`}
          sparkline={recentLatencyValues}
          tone={
            snapshot.p50LatencyMs === 0
              ? "cyan"
              : snapshot.p50LatencyMs < 1000
              ? "emerald"
              : snapshot.p50LatencyMs <= 1500
              ? "amber"
              : "red"
          }
          edgeGlow
        />

        <HoloStat
          label="Replies Under 1 s"
          value={underOneSecPct !== null ? `${underOneSecPct}%` : "—"}
          sublabel={
            totalEvaluatedTurns > 0
              ? `${underOneSecTurns}/${totalEvaluatedTurns} turns < 1.0 s`
              : "Target: ≥ 80% under 1.0 s"
          }
          secondary={`Avg ₹${avgInr.toFixed(2)} / call`}
          tone={
            underOneSecPct === null
              ? "violet"
              : underOneSecPct >= 80
              ? "emerald"
              : underOneSecPct >= 50
              ? "amber"
              : "red"
          }
          edgeGlow
        />

        <HoloStat
          label="Work Orders Today"
          value={snapshot.workOrders.length}
          sublabel={`${snapshot.debriefs.length} learned debriefs`}
          secondary={`Escalations: ${snapshot.escalations.length}`}
          tone="emerald"
          edgeGlow
        />

        <HoloStat
          label="CMMS Provider"
          value={
            <span className="text-lg sm:text-xl">
              {isMaintainX ? "MaintainX Live" : "Mock CMMS"}
            </span>
          }
          sublabel={`Outbox queued: ${outboxCount}`}
          secondary={`Total cost ₹${snapshot.totalCostInr.toFixed(2)}`}
          tone={isMaintainX ? "emerald" : outboxCount > 0 ? "amber" : "cyan"}
          badge={
            <HoloChip tone={isMaintainX ? "emerald" : "neutral"} dot pulse={isMaintainX}>
              {outboxCount > 0 ? `${outboxCount} queued` : isMaintainX ? "LIVE" : "LOCAL"}
            </HoloChip>
          }
          edgeGlow
        />
      </div>

      {/* Floor Machine Tiles (VMC-2, VMC-3, IM-1) */}
      <section className="space-y-3">
        <SectionHeader
          eyebrow="PLANT FLOOR TELEMETRY"
          eyebrowIcon={<Cpu className="w-3.5 h-3.5 shrink-0" />}
          title="Monitored Machine Fleet"
          subtitle="Live alarm state, LOTO lock progress (0/3–3/3), and latest floor activity"
        />

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {machineTiles.map((m) => (
            <HoloPanel
              key={m.machine_id}
              tone={m.isAlarm ? "amber" : "emerald"}
              lift
              className="space-y-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-base font-mono font-bold text-[#22D3EE]">
                      {m.machine_id}
                    </span>
                    <HoloChip tone={m.isAlarm ? "red" : "emerald"} dot pulse={m.isAlarm}>
                      {m.isAlarm ? "ALARM" : "OPERATIONAL"}
                    </HoloChip>
                  </div>
                  <h3 className="text-sm font-display font-bold leading-snug line-clamp-2 break-words">
                    {m.name}
                  </h3>
                  <div className="text-[11px] font-mono text-[var(--hud-text-muted)]">
                    {m.bay}
                    {m.power ? ` · ${m.power}` : ""}
                  </div>
                </div>

                {/* LOTO Ring 0/3 - 3/3 */}
                <div className="flex flex-col items-center gap-0.5 shrink-0">
                  <MiniLotoRing steps={m.lotoSteps} />
                  <span className="text-[10px] font-mono uppercase text-[var(--hud-text-muted)]">
                    LOTO
                  </span>
                </div>
              </div>

              <div className="rounded-xl border border-[var(--hud-border)] bg-[var(--hud-surface-subtle)] px-3 py-2 text-xs space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-[var(--hud-text-muted)]">
                    Current Alarm
                  </span>
                  {m.isAlarm ? (
                    <AlertTriangle className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" />
                  ) : (
                    <ShieldCheck className="w-3.5 h-3.5 text-[#22C55E] shrink-0" />
                  )}
                </div>
                <div
                  className={`font-mono text-xs leading-snug line-clamp-2 ${
                    m.currentAlarm ? "text-[#F59E0B] font-semibold" : "text-[#22C55E]"
                  }`}
                >
                  {m.currentAlarm || "Nominal · No active alarm"}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-[var(--hud-text-muted)] pt-0.5 border-t border-[var(--hud-border)]">
                <span className="truncate">{m.lastActivityText}</span>
                <span className="inline-flex items-center gap-1 shrink-0 tabular-nums">
                  <Clock className="w-3 h-3" />
                  <span>{m.lastActivityTime ? formatShortTime(m.lastActivityTime) : "Standby"}</span>
                </span>
              </div>
            </HoloPanel>
          ))}
        </div>
      </section>

      {/* Latency by Noise Condition (SVG Grouped Bars) + Activity Timeline */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <HoloPanel as="section" tone="cyan" className="lg:col-span-7 space-y-3">
          <SectionHeader
            eyebrow="AUDIO NOISE BENCHMARK"
            title="Latency by Noise Condition (p50 & p95)"
            subtitle="Cyan p50 · Violet p95 · Green dashed 1.0 s target across clean & factory noise modes"
            actions={
              <div className="flex items-center gap-2 text-[11px] font-mono">
                <span className="inline-flex items-center gap-1 text-[#22D3EE]">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#22D3EE]" /> p50
                </span>
                <span className="inline-flex items-center gap-1 text-[#A78BFA]">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#A78BFA]" /> p95
                </span>
              </div>
            }
          />
          <NoiseLatencyBarChart breakdown={noiseRows} />
        </HoloPanel>

        {/* CMMS Activity Timeline (Newest First) */}
        <HoloPanel as="section" tone="emerald" className="lg:col-span-5 space-y-3">
          <SectionHeader
            eyebrow="CMMS SYNC FEED"
            eyebrowIcon={<Database className="w-3.5 h-3.5 shrink-0" />}
            title="Work Order Activity Timeline"
            actions={
              <HoloChip tone={outboxCount > 0 ? "amber" : "emerald"}>
                {timelineWOs.length} WOs · {outboxCount} outbox
              </HoloChip>
            }
          />

          <div className="max-h-[250px] overflow-y-auto thin-scrollbar pr-1">
            {timelineWOs.length === 0 && (cmmsStatus?.outbox?.length ?? 0) === 0 ? (
              <div className="py-8 text-center text-xs text-[var(--hud-text-muted)] font-mono">
                Created work orders, MaintainX syncs, and outbox items appear here newest first.
              </div>
            ) : (
              <div className="relative pl-5 space-y-2.5 before:content-[''] before:absolute before:left-[8px] before:top-2 before:bottom-2 before:w-[1px] before:bg-[var(--hud-border)]">
                {/* Queued outbox items first if any */}
                {(cmmsStatus?.outbox || []).map((ob, idx) => (
                  <div
                    key={ob.id || `outbox-${idx}`}
                    className="relative rounded-xl border border-[#F59E0B]/55 bg-[#F59E0B]/10 p-3 text-xs space-y-1"
                  >
                    <span className="absolute -left-[16px] top-3.5 w-2.5 h-2.5 rounded-full bg-[#F59E0B]" />
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-[#F59E0B]">
                        OUTBOX · {ob.machine_id || "CMMS"}
                      </span>
                      <HoloChip tone="amber">Queued</HoloChip>
                    </div>
                    {ob.fault_summary && (
                      <p className="text-[var(--hud-text-secondary)]">{ob.fault_summary}</p>
                    )}
                  </div>
                ))}

                {timelineWOs.map((wo) => {
                  const syncState =
                    wo.cmms_sync === "synced" || wo.cmms_provider === "maintainx"
                      ? "synced"
                      : wo.cmms_sync === "queued"
                      ? "queued"
                      : "local";
                  const dotCls =
                    syncState === "synced"
                      ? "bg-[#22C55E]"
                      : syncState === "queued"
                      ? "bg-[#F59E0B]"
                      : "bg-[#22D3EE]";

                  return (
                    <div
                      key={wo.wo_id}
                      className="relative rounded-xl border border-[var(--hud-border)] bg-[var(--hud-surface-subtle)] p-3 text-xs space-y-1.5"
                    >
                      <span className={`absolute -left-[16px] top-3.5 w-2.5 h-2.5 rounded-full ${dotCls}`} />
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className="font-mono font-bold">
                          {wo.wo_id} · {wo.machine_id}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <HoloChip
                            tone={
                              syncState === "synced"
                                ? "emerald"
                                : syncState === "queued"
                                ? "amber"
                                : "cyan"
                            }
                          >
                            {syncState === "synced"
                              ? "MaintainX"
                              : syncState === "queued"
                              ? "Outbox"
                              : "Created"}
                          </HoloChip>
                          <span className="text-[10px] font-mono text-[var(--hud-text-muted)] tabular-nums">
                            {formatShortTime(wo.created_at)}
                          </span>
                        </div>
                      </div>
                      <p className="text-[var(--hud-text-secondary)] leading-snug">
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
                            className="min-h-[56px] px-3 py-1.5 rounded-xl border border-[#22C55E]/50 bg-[#22C55E]/12 text-[#22C55E] font-semibold inline-flex items-center gap-1.5 hover:bg-[#22C55E]/22 transition-colors"
                          >
                            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                            <span>Open MaintainX</span>
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </HoloPanel>
      </div>

      {/* Turn Latency Area Chart + Cumulative INR Cost Bar Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <HoloPanel as="section" tone="cyan" className="lg:col-span-7 space-y-3">
          <SectionHeader
            title="Reply Latency Per Turn"
            subtitle="Green 1.0 s target · Violet p50 · Amber p95"
            actions={
              <HoloChip tone="cyan">
                {(snapshot.recentLatencies || []).length} samples
              </HoloChip>
            }
          />
          <LatencyAreaChart
            samples={snapshot.recentLatencies || []}
            p50={snapshot.p50LatencyMs}
            p95={snapshot.p95LatencyMs}
          />
        </HoloPanel>

        <HoloPanel as="section" tone="violet" className="lg:col-span-5 space-y-3">
          <SectionHeader
            title="Cumulative ₹ Cost Per Call"
            subtitle={`Measured token cost converted at ₹${snapshot.usdInr}/USD`}
            actions={<HoloChip tone="violet">₹{snapshot.totalCostInr.toFixed(2)}</HoloChip>}
          />
          <CostBarChart sessions={snapshot.sessions} />
        </HoloPanel>
      </div>

      {/* Sessions & Languages Table */}
      <HoloPanel as="section" tone="cyan" className="space-y-3">
        <SectionHeader
          title="Technician Sessions & Languages"
          actions={<HoloChip tone="neutral">{snapshot.sessions.length} recorded</HoloChip>}
        />
        {snapshot.sessions.length === 0 ? (
          <div className="py-4 text-xs text-[var(--hud-text-muted)]">
            No sessions recorded yet. Start a Copilot call to view language, LOTO state, and cost per session.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--hud-border)] text-[var(--hud-text-muted)] font-mono">
                  <th className="py-2 pr-3">SESSION</th>
                  <th className="py-2 pr-3">LANGUAGE</th>
                  <th className="py-2 pr-3">STAGE</th>
                  <th className="py-2 pr-3">LOTO</th>
                  <th className="py-2 pr-3 text-right">TURNS</th>
                  <th className="py-2 pr-3 text-right">P50</th>
                  <th className="py-2 text-right">COST</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--hud-border)]">
                {snapshot.sessions.slice(0, 12).map((sess) => {
                  const rawLang = sess.language || "ta-en";
                  const isAutoPrefixed = rawLang.startsWith("auto:");
                  const cleanCode = rawLang.replace(/^auto:/, "");
                  const langMeta = getLanguageMeta(cleanCode);
                  const langLabel =
                    rawLang === "auto"
                      ? "Auto"
                      : isAutoPrefixed
                      ? `Auto · ${langMeta.englishName} (${langMeta.code})`
                      : `${langMeta.englishName} (${langMeta.code})`;
                  return (
                    <tr key={sess.sessionId}>
                      <td className="py-2.5 pr-3 font-mono text-[var(--hud-text-muted)] whitespace-nowrap">
                        {sess.sessionId.slice(-8)}
                      </td>
                      <td className="py-2.5 pr-3 whitespace-nowrap">
                        <HoloChip tone="violet">{langLabel}</HoloChip>
                      </td>
                      <td className="py-2.5 pr-3 font-mono font-semibold whitespace-nowrap">
                        {sess.stage}
                      </td>
                      <td className="py-2.5 pr-3 font-mono whitespace-nowrap">
                        <span
                          className={
                            sess.lotoConfirmed ? "text-[#22C55E] font-semibold" : "text-[#F59E0B]"
                          }
                        >
                          {sess.lotoConfirmed ? "CONFIRMED" : "LOCKED"}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                        {sess.turns}
                      </td>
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
      </HoloPanel>

      {/* Live Action Log + Work Orders Board */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <HoloPanel as="section" tone="cyan" className="lg:col-span-7 space-y-3">
          <SectionHeader
            title="Live Action Log (SSE)"
            actions={<HoloChip tone="neutral">{snapshot.events.length} events</HoloChip>}
          />

          {snapshot.events.length === 0 ? (
            <div className="py-10 text-center text-sm text-[var(--hud-text-muted)]">
              Start a session in Copilot to stream real tool executions, LOTO refusals, and citations.
            </div>
          ) : (
            <>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[var(--hud-border)] text-[var(--hud-text-muted)] font-mono">
                      <th className="py-2 pr-3">TIME</th>
                      <th className="py-2 pr-3">SESSION</th>
                      <th className="py-2 pr-3">TOOL</th>
                      <th className="py-2 pr-3">RESULT</th>
                      <th className="py-2 text-right">MS</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--hud-border)]">
                    {snapshot.events.map((evt) => (
                      <tr
                        key={evt.id}
                        className={flashedIds.has(evt.id) ? "animate-row-flash" : ""}
                      >
                        <td className="py-2.5 pr-3 font-mono tabular-nums text-[var(--hud-text-muted)] whitespace-nowrap">
                          {formatShortTime(evt.timestamp)}
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-[var(--hud-text-muted)] whitespace-nowrap">
                          {evt.session_id.slice(-6)}
                        </td>
                        <td className="py-2.5 pr-3 font-mono font-semibold whitespace-nowrap">
                          {evt.tool}
                        </td>
                        <td className="py-2.5 pr-3">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-mono mr-2 ${
                              evt.status === "ok"
                                ? "bg-[#22C55E]/15 text-[#22C55E]"
                                : evt.status === "refused"
                                ? "bg-[#EF4444]/15 text-[#EF4444]"
                                : "bg-[#F59E0B]/15 text-[#F59E0B]"
                            }`}
                          >
                            {evt.status}
                          </span>
                          <span className="text-[var(--hud-text-secondary)]">{evt.summary}</span>
                        </td>
                        <td className="py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                          {evt.latency_ms} ms
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="md:hidden space-y-2.5">
                {snapshot.events.map((evt) => (
                  <div
                    key={evt.id}
                    className={`rounded-xl border border-[var(--hud-border)] bg-[var(--hud-surface-subtle)] p-3 text-xs space-y-1 ${
                      flashedIds.has(evt.id) ? "animate-row-flash" : ""
                    }`}
                  >
                    <div className="flex items-center justify-between font-mono">
                      <span className="font-bold">{evt.tool}</span>
                      <span>{evt.latency_ms} ms</span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] font-mono text-[var(--hud-text-muted)]">
                      <span>
                        {formatShortTime(evt.timestamp)} · {evt.session_id.slice(-6)}
                      </span>
                      <span
                        className={
                          evt.status === "ok"
                            ? "text-[#22C55E]"
                            : evt.status === "refused"
                            ? "text-[#EF4444]"
                            : "text-[#F59E0B]"
                        }
                      >
                        {evt.status}
                      </span>
                    </div>
                    <p className="text-[var(--hud-text-secondary)]">{evt.summary}</p>
                  </div>
                ))}
              </div>
            </>
          )}
        </HoloPanel>

        {/* Work Orders Board Grouped by Priority */}
        <HoloPanel as="section" tone="emerald" className="lg:col-span-5 space-y-4">
          <SectionHeader
            title={
              <span className="inline-flex items-center gap-2">
                <ClipboardCheck className="w-4 h-4 text-[#22C55E]" />
                <span>Work Orders Board</span>
              </span>
            }
            actions={<HoloChip tone="emerald">{snapshot.workOrders.length} total</HoloChip>}
          />

          <div className="space-y-3">
            {(
              [
                {
                  key: "emergency_stop",
                  label: "Emergency Stop",
                  border: "border-[#EF4444]/60",
                  badge: "bg-[#EF4444]/15 text-[#EF4444]",
                },
                {
                  key: "high",
                  label: "High Priority",
                  border: "border-[#F59E0B]/55",
                  badge: "bg-[#F59E0B]/15 text-[#F59E0B]",
                },
                {
                  key: "medium",
                  label: "Medium Priority",
                  border: "border-[#22D3EE]/50",
                  badge: "bg-[#22D3EE]/15 text-[#22D3EE]",
                },
                {
                  key: "low",
                  label: "Low Priority",
                  border: "border-[var(--hud-border)]",
                  badge: "bg-white/10 text-[var(--hud-text-muted)]",
                },
              ] as const
            ).map((grp) => {
              const items = groupedWOs[grp.key];
              if (!items || items.length === 0) return null;
              return (
                <div key={grp.key} className="space-y-2">
                  <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--hud-text-muted)]">
                    {grp.label} ({items.length})
                  </div>
                  {items.map((wo) => (
                    <div
                      key={wo.wo_id}
                      className={`rounded-xl border ${grp.border} bg-[var(--hud-surface-subtle)] p-3 text-xs space-y-1.5`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-bold text-sm">
                          {wo.wo_id} · {wo.machine_id}
                        </span>
                        <span className={`px-2 py-0.5 rounded-full text-[11px] font-mono ${grp.badge}`}>
                          {wo.priority}
                        </span>
                      </div>
                      <p className="text-[var(--hud-text-secondary)] leading-relaxed">
                        {wo.fault_summary}
                      </p>
                      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-[var(--hud-text-muted)]">
                        <span>
                          Parts: {wo.parts_needed.length > 0 ? wo.parts_needed.join(", ") : "None"}
                        </span>
                        <div className="flex items-center gap-2">
                          {wo.cmms_url && (
                            <a
                              href={wo.cmms_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="min-h-[56px] px-3 py-1.5 rounded-xl border border-[#22C55E]/50 bg-[#22C55E]/12 text-[#22C55E] font-semibold inline-flex items-center gap-1.5 hover:bg-[#22C55E]/22 transition-colors"
                            >
                              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                              <span>MaintainX</span>
                            </a>
                          )}
                          <span
                            className={
                              wo.loto_confirmed ? "text-[#22C55E] font-semibold" : "text-[#F59E0B]"
                            }
                          >
                            {wo.loto_confirmed ? "LOTO ✓" : "Notification"}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        </HoloPanel>
      </div>

      {/* Bottom Row: Escalations, Debriefs & Spare Parts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <HoloPanel as="section" tone="red" className="space-y-3">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-[#EF4444]" />
              <h2 className="text-sm font-display font-bold">Escalations</h2>
            </div>
            {snapshot.escalations.length === 0 ? (
              <p className="text-xs text-[var(--hud-text-muted)]">
                No manual-miss escalations logged.
              </p>
            ) : (
              <div className="space-y-2.5">
                {snapshot.escalations.map((e) => (
                  <div
                    key={e.id}
                    className="rounded-xl border border-[#EF4444]/40 bg-[#EF4444]/10 p-3 text-xs space-y-1"
                  >
                    <div className="font-mono font-bold text-[#EF4444]">{e.machine_id}</div>
                    <div>{e.reason}</div>
                    {e.query && (
                      <div className="font-mono text-[11px] opacity-80">&quot;{e.query}&quot;</div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </HoloPanel>

          <HoloPanel as="section" tone="violet" className="space-y-3">
            <div className="flex items-center gap-2">
              <Lightbulb className="w-4 h-4 text-[#A78BFA]" />
              <h2 className="text-sm font-display font-bold">Learned Debriefs</h2>
            </div>
            {snapshot.debriefs.length === 0 ? (
              <p className="text-xs text-[var(--hud-text-muted)]">
                No technician debriefs saved yet.
              </p>
            ) : (
              <div className="space-y-2.5">
                {snapshot.debriefs.map((d) => (
                  <div
                    key={d.debrief_id}
                    className="rounded-xl border border-[#A78BFA]/45 bg-[#A78BFA]/10 p-3 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2 font-mono">
                      <span className="font-bold text-[#A78BFA]">
                        {d.debrief_id} · Alarm {d.alarm_code}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-[#A78BFA]/20 text-[10px]">
                        Learned tip
                      </span>
                    </div>
                    <div className="font-medium">{d.root_cause}</div>
                    <div className="text-[var(--hud-text-secondary)]">Tip: {d.tip}</div>
                  </div>
                ))}
              </div>
            )}
          </HoloPanel>
        </div>

        <HoloPanel as="section" tone="cyan" className="lg:col-span-6 space-y-3">
          <SectionHeader
            title={`Spare Parts Inventory (${isMaintainX ? "MaintainX" : "Mock CMMS"})`}
            actions={<HoloChip tone="neutral">{snapshot.parts.length} SKUs</HoloChip>}
          />
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--hud-border)] text-[var(--hud-text-muted)] font-mono">
                  <th className="py-2 pr-3">PART NO</th>
                  <th className="py-2 pr-3">DESCRIPTION</th>
                  <th className="py-2 pr-3">BIN</th>
                  <th className="py-2 text-right">STOCK</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--hud-border)]">
                {snapshot.parts.map((part) => (
                  <tr key={part.part_no}>
                    <td className="py-2 pr-3 font-mono font-semibold whitespace-nowrap">
                      {part.part_no}
                    </td>
                    <td className="py-2 pr-3">
                      <div>{part.name}</div>
                      {part.alternative && (
                        <div className="text-[11px] font-mono text-[#F59E0B] mt-0.5">
                          Alt: {part.alternative}
                        </div>
                      )}
                    </td>
                    <td className="py-2 pr-3 font-mono text-[var(--hud-text-muted)]">
                      {part.bin}
                    </td>
                    <td
                      className={`py-2 text-right font-mono tabular-nums font-bold ${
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
        </HoloPanel>
      </div>
    </TabStage>
  );
};
