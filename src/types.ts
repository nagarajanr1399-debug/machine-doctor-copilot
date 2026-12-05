import type { LanguageCode } from "./i18n/languages";

export type SessionStage = "DIAGNOSE" | "FIX" | "CLOSEOUT" | "DEBRIEF" | "ESCALATE";

export interface LotoChecklist {
  estop: boolean;
  isolatorOff: boolean;
  lockAndTag: boolean;
}

export interface CitationItem {
  doc_id: string;
  page: number;
  source: string;
  score: number;
}

export interface TranscriptEntry {
  id: string;
  role: "user" | "agent" | "system";
  text: string;
  timestamp: string;
  partial?: boolean;
  citations?: CitationItem[];
  imageUrl?: string;
  variant?: "amber";
  icon?: "camera" | "shield" | "doc" | "ticket";
  lang?: LanguageCode;
}

export interface ToolActionEvent {
  id: string;
  session_id: string;
  timestamp: string;
  tool: string;
  args: Record<string, unknown>;
  status: "ok" | "needs_confirmation" | "refused" | "no_match" | "error";
  summary: string;
  latency_ms: number;
}

export interface WorkOrderRecord {
  wo_id: string;
  machine_id: string;
  fault_summary: string;
  parts_needed: string[];
  priority: "low" | "medium" | "high" | "emergency_stop";
  status: "open" | "closed";
  created_at: string;
  technician?: string;
  loto_confirmed: boolean;
  cmms_provider?: string;
  cmms_id?: string;
  cmms_url?: string;
  cmms_sync?: "synced" | "queued" | "local";
}

export interface CmmsStatusResponse {
  provider: "mock" | "maintainx";
  outboxSize: number;
  byOp?: Record<string, { count: number; p50Ms: number; p95Ms: number; fallbacks: number; errors: number }>;
}

export interface SparePartRecord {
  part_no: string;
  name: string;
  aliases: string[];
  stock: number;
  bin: string;
  machines: string[];
  alternative: string | null;
  unit_cost_inr: number;
}

export interface DebriefRecord {
  debrief_id: string;
  machine_id: string;
  alarm_code: string;
  root_cause: string;
  fix_steps: string[];
  parts_used: string[];
  tip: string;
  technician: string;
  created_at: string;
}

export interface EscalationEvent {
  id: string;
  session_id: string;
  timestamp: string;
  machine_id: string;
  reason: string;
  query?: string;
}

export interface TokenBreakdown {
  audioInTokens: number;
  audioOutTokens: number;
  textInTokens: number;
  textOutTokens: number;
  imageInTokens: number;
  totalTokens: number;
  costUsd: number;
  costInr: number;
}

export interface SessionSummary {
  sessionId: string;
  startedAt: string;
  endedAt?: string;
  stage: string;
  language: string;
  turns: number;
  p50LatencyMs: number;
  p95LatencyMs: number;
  tokens: TokenBreakdown;
  lotoConfirmed: boolean;
  refusals: number;
}

export interface TurnLatencySample {
  sessionId: string;
  timestamp: string;
  replyLatencyMs: number;
  hadToolCall: boolean;
  latency_source?: "client_vad" | "transcription" | "text" | "photo";
}

export interface DashboardSnapshot {
  model: string;
  embedModel: string;
  backend?: "vertex" | "gemini-api";
  usdInr: number;
  p50LatencyMs: number;
  p95LatencyMs: number;
  noToolP50Ms: number;
  visionReplyP50Ms?: number;
  visionTurnCount?: number;
  turnCount: number;
  totalCostInr: number;
  avgCostInr?: number;
  sessions: SessionSummary[];
  events: ToolActionEvent[];
  workOrders: WorkOrderRecord[];
  escalations: EscalationEvent[];
  debriefs: DebriefRecord[];
  parts: SparePartRecord[];
  recentLatencies?: TurnLatencySample[];
}

export interface JudgeChecklistState {
  nativeAudioConnected: boolean;
  bargeInObserved: boolean;
  bargeInMs: number | null;
  tamilDetected: boolean;
  tanglishDetected: boolean;
  englishDetected: boolean;
  toolCallsCount: number;
  writeAfterConfirm: boolean;
  latencyVisible: boolean;
  costVisible: boolean;
  groundedCitation: boolean;
  visionPhotoUsed?: boolean;
  detectedLanguages?: LanguageCode[];
}

export type ConnectionStatus =
  | "idle"
  | "connecting"
  | "listening"
  | "speaking"
  | "text_only"
  | "error";

export interface ToastItem {
  id: string;
  tone: "info" | "success" | "warning" | "error";
  title: string;
  detail?: string;
}

export interface ReadbackCardState {
  mode: "confirming" | "created" | "debrief_saved";
  tool: string;
  readback: string;
  machine_id: string;
  fault_summary?: string;
  parts_needed?: string[];
  priority?: string;
  changedFields?: string[];
  wo_id?: string;
  debrief_id?: string;
  cmms_provider?: string;
  cmms_id?: string;
  cmms_url?: string;
  cmms_sync?: "synced" | "queued" | "local";
}

