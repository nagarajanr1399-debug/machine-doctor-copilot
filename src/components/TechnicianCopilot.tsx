import React, { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Activity,
  AlertTriangle,
  BookOpen,
  Camera,
  Check,
  ClipboardCheck,
  Copy,
  ExternalLink,
  Eye,
  FileText,
  HeartPulse,
  Image as ImageIcon,
  ImagePlus,
  KeyRound,
  Lock,
  MessageSquare,
  Mic,
  Package,
  Radio,
  RefreshCw,
  ScanLine,
  Send,
  ShieldAlert,
  Stethoscope,
  Video,
  X,
} from "lucide-react";
import {
  detectAllLanguagesInText,
  detectUnicodeLanguage,
  getLanguageMeta,
  LanguageCode,
  LanguagePreference,
} from "../i18n/languages";
import { getUiStrings } from "../i18n/strings";
import { int16BufferToBase64, Pcm24kPlayer } from "../lib/audioClient";
import { FactoryNoiseBed } from "../lib/noiseGenerator";
import { AdaptiveSpeechGate, buildMicChain, MIC_SAMPLE_RATE, MicChain } from "../lib/micChain";
import {
  CitationItem,
  ConnectionStatus,
  JudgeChecklistState,
  LotoChecklist,
  ReadbackCardState,
  SessionStage,
  SparePartRecord,
  ToastItem,
  TokenBreakdown,
  ToolActionEvent,
  TranscriptEntry,
} from "../types";
import { DiagnosisReportData, DiagnosisReportModal } from "./DiagnosisReportModal";
import { MachineVitalsCard, TriageLevel, VitalItem } from "./MachineVitalsCard";
import { CallFocusCaptions } from "./avatar/CallFocusCaptions";
import { HoloFloatingCards } from "./avatar/HoloFloatingCards";
import { HoloStageBackdrop } from "./avatar/HoloStageBackdrop";
import { HoloTechnicianAvatar, ShieldPulseMode } from "./avatar/HoloTechnicianAvatar";
import { LatencyGauge } from "./avatar/LatencyGauge";
import { LotoLockSequence } from "./avatar/LotoLockSequence";
import { HoloPanel, HoloStat } from "./ui";

interface Props {
  externalStartTrigger: number;
  language: LanguagePreference;
  detectedAutoLang: LanguageCode | null;
  onDetectedAutoLangChange: (lang: LanguageCode | null) => void;
  sunlight: boolean;
  onSessionStateChange?: (active: boolean) => void;
  onConnectionStatusChange: (status: ConnectionStatus) => void;
  onSafetyIntervention?: () => void;
  onJudgeEvent: (updater: (prev: JudgeChecklistState) => JudgeChecklistState) => void;
  onWorkOrderCreated?: (wo: {
    wo_id: string;
    machine_id: string;
    priority: string;
    cmms_provider?: string;
  }) => void;
  onLiveLotoChange?: (
    machineId: string,
    checklist: LotoChecklist,
    confirmed: boolean
  ) => void;
  onToast: (toast: Omit<ToastItem, "id">) => void;
}

type AlarmPresetKey = "vmc2_2001" | "vmc3_2001" | "im1_3010";

const ALARM_PRESETS: Record<
  AlarmPresetKey,
  { machine: string; alarm: string; title: string; detail: string; metric: string }
> = {
  vmc2_2001: {
    machine: "VMC-2",
    alarm: "ALARM 2001",
    title: "SPINDLE OVERLOAD / THERMAL TRIP",
    detail: "DRIVE LOAD: 124%  |  HOUSING TEMP: 78°C",
    metric: "FAN RPM: 0  |  STATUS: HALTED",
  },
  vmc3_2001: {
    machine: "VMC-3",
    alarm: "ALARM 2001",
    title: "SPINDLE OVERLOAD / THERMAL TRIP",
    detail: "DRIVE LOAD: 119%  |  HOUSING TEMP: 76°C",
    metric: "BAY A-3  |  STATUS: HALTED",
  },
  im1_3010: {
    machine: "IM-1",
    alarm: "ALARM 3010",
    title: "HYDRAULIC PRESSURE LOW",
    detail: "CLAMP PRESSURE: 42 BAR (MIN 80 BAR)",
    metric: "RETURN FILTER: HIGH ΔP  |  OIL: 44°C",
  },
};

const MACHINES_META: Record<string, { name: string; bay: string }> = {
  "VMC-2": { name: "Acme VMC-850 Vertical Machining Center #2", bay: "Bay A-2" },
  "VMC-3": { name: "Acme VMC-850 Vertical Machining Center #3", bay: "Bay A-3" },
  "IM-1": { name: "Apex-H150 Hydraulic Injection Molder #1", bay: "Bay B-1" },
};

interface TelemetryOverride {
  machineId: string;
  sourceLabel: string;
  alarmCode?: string | null;
  spindleTempC?: number | null;
  driveLoadPct?: number | null;
  fanRpm?: number | null;
  clampPressureBar?: number | null;
  oilTempC?: number | null;
  filterStatus?: string | null;
  status?: string | null;
}

function extractTelemetryFromAgentText(text: string): Partial<TelemetryOverride> | null {
  const result: Partial<TelemetryOverride> = {};
  let found = false;

  const alarmM = /\b(2001|2002|2003|2004|3010|3011)\b/.exec(text);
  if (alarmM) {
    result.alarmCode = alarmM[1];
    found = true;
  }

  const tempM = /(\d{2,3}(?:\.\d+)?)\s*°?\s*C\b/i.exec(text);
  if (tempM) {
    const val = Number(tempM[1]);
    if (/\boil\b/i.test(text)) result.oilTempC = val;
    else result.spindleTempC = val;
    found = true;
  }

  const loadM = /(\d{2,3}(?:\.\d+)?)\s*%/i.exec(text);
  if (loadM) {
    result.driveLoadPct = Number(loadM[1]);
    found = true;
  }

  const rpmM = /(\d{1,5})\s*rpm\b/i.exec(text);
  if (rpmM) {
    result.fanRpm = Number(rpmM[1]);
    found = true;
  }

  const barM = /(\d{2,3}(?:\.\d+)?)\s*bar\b/i.exec(text);
  if (barM) {
    result.clampPressureBar = Number(barM[1]);
    found = true;
  }

  const statusM = /\b(HALTED|TRIPPED|STOPPED|FAULT|ALARM|NORMAL|RUNNING|OK)\b/i.exec(text);
  if (statusM) {
    result.status = statusM[1].toUpperCase();
    found = true;
  }

  return found ? result : null;
}

interface CitationDrawerData {
  doc_id: string;
  page: number;
  source: string;
  text: string;
  loading: boolean;
}

function safeVibrate(ms: number) {
  try {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      navigator.vibrate(ms);
    }
  } catch {
    // Ignore on unsupported browsers
  }
}

function readAccessCode(): string {
  try {
    return sessionStorage.getItem("md_demo_access_code") || "";
  } catch {
    return "";
  }
}

function saveAccessCode(code: string) {
  try {
    sessionStorage.setItem("md_demo_access_code", code);
  } catch {
    // ignore
  }
}

function detectScriptIntoJudge(
  text: string,
  onJudgeEvent: (updater: (prev: JudgeChecklistState) => JudgeChecklistState) => void
) {
  const langs = detectAllLanguagesInText(text);
  if (langs.length === 0) return;
  onJudgeEvent((prev) => {
    const merged = new Set<LanguageCode>(prev.detectedLanguages || []);
    for (const l of langs) merged.add(l);
    return {
      ...prev,
      tamilDetected: prev.tamilDetected || merged.has("ta"),
      tanglishDetected: prev.tanglishDetected || merged.has("ta-en"),
      englishDetected: prev.englishDetected || merged.has("en"),
      detectedLanguages: Array.from(merged),
    };
  });
}

function SparklineSvg({ values, color }: { values: number[]; color: string }) {
  if (values.length < 2) {
    return (
      <svg viewBox="0 0 80 22" className="w-20 h-5 opacity-40" aria-hidden="true">
        <line x1="2" y1="12" x2="78" y2="12" stroke={color} strokeWidth="1.5" strokeDasharray="3 3" />
      </svg>
    );
  }
  const min = Math.min(...values, 200);
  const max = Math.max(...values, 1200);
  const range = Math.max(100, max - min);
  const pts = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * 76 + 2;
      const y = 20 - ((v - min) / range) * 16;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <svg viewBox="0 0 80 22" className="w-20 h-5" aria-hidden="true">
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={pts}
      />
    </svg>
  );
}

export const TechnicianCopilot: React.FC<Props> = ({
  externalStartTrigger,
  language,
  detectedAutoLang,
  onDetectedAutoLangChange,
  sunlight: _sunlight,
  onSessionStateChange,
  onConnectionStatusChange,
  onSafetyIntervention,
  onJudgeEvent,
  onWorkOrderCreated,
  onLiveLotoChange,
  onToast,
}) => {
  const effectiveLang: LanguageCode =
    language === "auto" ? detectedAutoLang || "ta-en" : language;
  const ui = getUiStrings(effectiveLang);
  const activeLangMeta = getLanguageMeta(effectiveLang);

  const [connected, setConnected] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [textOnlyMode, setTextOnlyMode] = useState(false);
  const [isAiSpeaking, setIsAiSpeaking] = useState(false);

  const [stage, setStage] = useState<SessionStage>("DIAGNOSE");
  const [escalatedOverlay, setEscalatedOverlay] = useState(false);
  const [activeMachine, setActiveMachine] = useState<string>("VMC-2");
  const [lotoChecklist, setLotoChecklist] = useState<LotoChecklist>({
    estop: false,
    isolatorOff: false,
    lockAndTag: false,
  });
  const [lotoConfirmed, setLotoConfirmed] = useState(false);
  const [lotoJustBurst, setLotoJustBurst] = useState(false);

  useEffect(() => {
    onLiveLotoChange?.(activeMachine, lotoChecklist, lotoConfirmed);
  }, [activeMachine, lotoChecklist, lotoConfirmed, onLiveLotoChange]);

  const [transcript, setTranscript] = useState<TranscriptEntry[]>([]);
  const [partialUser, setPartialUser] = useState("");
  const [partialAgent, setPartialAgent] = useState("");
  const [citations, setCitations] = useState<CitationItem[]>([]);
  const [lastLatencyMs, setLastLatencyMs] = useState<number | null>(null);
  const [p50LatencyMs, setP50LatencyMs] = useState<number | null>(null);
  const [latencyHistory, setLatencyHistory] = useState<number[]>([]);
  const [clientLatencySamples, setClientLatencySamples] = useState<number[]>([]);
  const [latencyPulseKey, setLatencyPulseKey] = useState(0);
  const [lotoShockwaveKey, setLotoShockwaveKey] = useState(0);
  const [captionActivityTick, setCaptionActivityTick] = useState(0);
  const [focusSheet, setFocusSheet] = useState<
    "vitals" | "vision" | "transcript" | "tools" | "stage" | null
  >(null);
  const [tokens, setTokens] = useState<TokenBreakdown | null>(null);
  const [recentTools, setRecentTools] = useState<ToolActionEvent[]>([]);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [warningMsg, setWarningMsg] = useState<string | null>(null);
  const [reconnectLabel, setReconnectLabel] = useState<string | null>(null);
  const [bargeInMs, setBargeInMs] = useState<number | null>(null);
  const [textInput, setTextInput] = useState("");

  // Access code prompt state when DEMO_ACCESS_CODE is active
  const [needsAccessCode, setNeedsAccessCode] = useState(false);
  const [accessCodeDraft, setAccessCodeDraft] = useState(readAccessCode);

  // Read-back confirmation / created ticket card
  const [readbackCard, setReadbackCard] = useState<ReadbackCardState | null>(null);
  const [copiedId, setCopiedId] = useState(false);

  // Citation drawer
  const [citationDrawer, setCitationDrawer] = useState<CitationDrawerData | null>(null);

  // Camera vs Simulator vs Photo
  const [visionMode, setVisionMode] = useState<"simulator" | "camera" | "photo">("simulator");
  const [selectedPreset, setSelectedPreset] = useState<AlarmPresetKey>("vmc2_2001");
  const [cameraActive, setCameraActive] = useState(false);
  const [camStreamState, setCamStreamState] = useState<MediaStream | null>(null);
  const [continuousCam, setContinuousCam] = useState(false);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [dragOverVision, setDragOverVision] = useState(false);
  const [frameSentFlash, setFrameSentFlash] = useState(false);
  const [isThinkingActive, setIsThinkingActive] = useState(false);
  const [safetyShieldActive, setSafetyShieldActive] = useState(false);

  // Demo factory noise bed
  const [noiseOn, setNoiseOn] = useState(false);
  // RNNoise on-device noise suppression (on by default; switch off for the A/B demo)
  const [rnnoiseOn, setRnnoiseOn] = useState(true);
  const [rnnoiseReady, setRnnoiseReady] = useState<boolean | null>(null);
  const rnnoiseOnRef = useRef(true);
  const noiseOnRef = useRef(false);
  const micChainRef = useRef<MicChain | null>(null);
  const speechGateRef = useRef(new AdaptiveSpeechGate());

  // Refs for 60fps audio & cleanup without frame-by-frame React state updates
  const wsRef = useRef<WebSocket | null>(null);
  const playerRef = useRef<Pcm24kPlayer | null>(null);
  const noiseRef = useRef<FactoryNoiseBed | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const inputAudioCtxRef = useRef<AudioContext | null>(null);
  const workletNodeRef = useRef<AudioWorkletNode | null>(null);
  const micLevelRef = useRef<number>(0);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const camStreamRef = useRef<MediaStream | null>(null);
  const simCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const takePhotoInputRef = useRef<HTMLInputElement | null>(null);
  const uploadPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const transcriptContainerRef = useRef<HTMLDivElement | null>(null);
  const hasMountedTranscriptRef = useRef(false);
  const speakingSpeechRef = useRef(false);
  const silenceTimeoutRef = useRef<number | null>(null);
  const connectTimeoutRef = useRef<number | null>(null);
  const speakingWatchTimerRef = useRef<number | null>(null);
  const retryTimerRef = useRef<number | null>(null);
  const continuousIntervalRef = useRef<number | null>(null);
  const continuousStopTimerRef = useRef<number | null>(null);
  const thinkingTimerRef = useRef<number | null>(null);
  const safetyShieldTimerRef = useRef<number | null>(null);
  const citationsRef = useRef<CitationItem[]>([]);
  const sessionReadyRef = useRef(false);
  const liveConnectedRef = useRef(false);
  const manualStopRef = useRef(false);
  const retryAttemptRef = useRef(0);
  const pendingTextQueueRef = useRef<string[]>([]);
  const pendingPhotoQueueRef = useRef<
    Array<{ data: string; mimeType: string; note?: string }>
  >([]);
  const pendingDocQueueRef = useRef<
    Array<{ summary: string; fileName: string; machineId?: string; alarmCodes?: string[] }>
  >([]);
  const [analyzingDoc, setAnalyzingDoc] = useState(false);
  const [telemetryOverride, setTelemetryOverride] = useState<TelemetryOverride | null>(null);
  const [activeAlarmCode, setActiveAlarmCode] = useState<string | null>(null);
  const [lotoConfirmedAt, setLotoConfirmedAt] = useState<string | null>(null);
  const [fixConfirmed, setFixConfirmed] = useState(false);
  const [partsCatalog, setPartsCatalog] = useState<SparePartRecord[]>([]);
  const [rxReport, setRxReport] = useState<DiagnosisReportData | null>(null);
  const [rxPriority, setRxPriority] = useState<string | null>(null);
  const [rxOpen, setRxOpen] = useState(false);
  const awaitingPhotoReplyRef = useRef(false);
  const transcriptRef = useRef<TranscriptEntry[]>([]);
  const lastReadbackArgsRef = useRef<Record<string, unknown> | null>(null);
  const prevLotoConfirmedRef = useRef(false);
  const lastHandledTriggerRef = useRef(0);

  const pulseThinking = useCallback(() => {
    setIsThinkingActive(true);
    if (thinkingTimerRef.current) {
      window.clearTimeout(thinkingTimerRef.current);
    }
    thinkingTimerRef.current = window.setTimeout(() => {
      setIsThinkingActive(false);
      thinkingTimerRef.current = null;
    }, 1800);
  }, []);

  const triggerSafetyShield = useCallback(() => {
    setSafetyShieldActive(true);
    if (safetyShieldTimerRef.current) {
      window.clearTimeout(safetyShieldTimerRef.current);
    }
    safetyShieldTimerRef.current = window.setTimeout(() => {
      setSafetyShieldActive(false);
      safetyShieldTimerRef.current = null;
    }, 6000);
  }, []);

  useEffect(() => {
    citationsRef.current = citations;
  }, [citations]);

  useEffect(() => {
    transcriptRef.current = transcript;
  }, [transcript]);

  // Fetch spare parts catalog once for Diagnosis Report bin lookup
  useEffect(() => {
    void fetch("/api/metrics/export")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (Array.isArray(d?.parts)) {
          setPartsCatalog(d.parts as SparePartRecord[]);
        }
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!hasMountedTranscriptRef.current) {
      hasMountedTranscriptRef.current = true;
      return;
    }
    if (transcript.length === 0 && !partialUser && !partialAgent) return;
    const container = transcriptContainerRef.current;
    if (container) {
      container.scrollTop = container.scrollHeight;
    }
  }, [transcript, partialUser, partialAgent]);

  // Compute and lift top-level connection status for App Top Bar & Orb
  const orbStatus: ConnectionStatus = errorMsg
    ? "error"
    : connecting
    ? "connecting"
    : !connected
    ? "idle"
    : isAiSpeaking
    ? "speaking"
    : textOnlyMode
    ? "text_only"
    : "listening";

  useEffect(() => {
    onConnectionStatusChange(orbStatus);
  }, [orbStatus, onConnectionStatusChange]);

  // Poll playback active boolean lightly (only state flip on change) for orb speaking mode
  useEffect(() => {
    if (!connected) {
      setIsAiSpeaking(false);
      return;
    }
    const id = window.setInterval(() => {
      const playing = Boolean(playerRef.current?.getOutputLevel().isPlaying);
      setIsAiSpeaking((prev) => (prev !== playing ? playing : prev));
    }, 120);
    return () => window.clearInterval(id);
  }, [connected]);

  // Draw synthetic HMI alarm screen onto canvas
  useEffect(() => {
    const canvas = simCanvasRef.current;
    if (!canvas || visionMode !== "simulator") return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const preset = ALARM_PRESETS[selectedPreset];
    ctx.fillStyle = "#070B12";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Top industrial bezel strip
    ctx.fillStyle = "#111827";
    ctx.fillRect(0, 0, canvas.width, 44);
    ctx.fillStyle = "#22D3EE";
    ctx.font = "600 13px 'JetBrains Mono', monospace";
    ctx.fillText(`ACME / APEX CNC HMI  ·  MACHINE: ${preset.machine}`, 18, 27);

    // Red alarm banner
    ctx.fillStyle = "#DC2626";
    ctx.fillRect(18, 60, canvas.width - 36, 48);
    ctx.fillStyle = "#FFFFFF";
    ctx.font = "700 22px 'JetBrains Mono', monospace";
    ctx.fillText(`${preset.alarm}  —  ${preset.machine}`, 32, 92);

    // Fault title
    ctx.fillStyle = "#F8FAFC";
    ctx.font = "700 18px 'Space Grotesk', sans-serif";
    ctx.fillText(preset.title, 20, 144);

    // Telemetry lines
    ctx.fillStyle = "#F59E0B";
    ctx.font = "500 14px 'JetBrains Mono', monospace";
    ctx.fillText(preset.detail, 20, 182);

    ctx.fillStyle = "#CBD5E1";
    ctx.fillText(preset.metric, 20, 212);

    ctx.strokeStyle = "rgba(34, 211, 238, 0.3)";
    ctx.lineWidth = 2;
    ctx.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);
  }, [selectedPreset, visionMode]);

  const stopContinuousCamera = useCallback(() => {
    if (continuousIntervalRef.current) {
      window.clearInterval(continuousIntervalRef.current);
      continuousIntervalRef.current = null;
    }
    if (continuousStopTimerRef.current) {
      window.clearTimeout(continuousStopTimerRef.current);
      continuousStopTimerRef.current = null;
    }
    setContinuousCam(false);
  }, []);

  const stopCamera = useCallback(() => {
    stopContinuousCamera();
    if (camStreamRef.current) {
      camStreamRef.current.getTracks().forEach((t) => t.stop());
      camStreamRef.current = null;
    }
    setCamStreamState(null);
    setCameraActive(false);
  }, [stopContinuousCamera]);

  const cleanupAudioInput = useCallback(() => {
    if (silenceTimeoutRef.current) {
      window.clearTimeout(silenceTimeoutRef.current);
      silenceTimeoutRef.current = null;
    }
    if (workletNodeRef.current) {
      try {
        workletNodeRef.current.port.onmessage = null;
        workletNodeRef.current.disconnect();
      } catch {
        // ignore
      }
      workletNodeRef.current = null;
    }
    if (micChainRef.current) {
      micChainRef.current.dispose();
      micChainRef.current = null;
    }
    if (inputAudioCtxRef.current && inputAudioCtxRef.current.state !== "closed") {
      void inputAudioCtxRef.current.close();
      inputAudioCtxRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    micLevelRef.current = 0;
  }, []);

  const teardownAttempt = useCallback(() => {
    if (connectTimeoutRef.current) {
      window.clearTimeout(connectTimeoutRef.current);
      connectTimeoutRef.current = null;
    }
    if (speakingWatchTimerRef.current) {
      window.clearTimeout(speakingWatchTimerRef.current);
      speakingWatchTimerRef.current = null;
    }
    cleanupAudioInput();
    if (playerRef.current) {
      playerRef.current.close();
      playerRef.current = null;
    }
    if (wsRef.current) {
      try {
        wsRef.current.onclose = null;
        wsRef.current.onerror = null;
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
    sessionReadyRef.current = false;
    liveConnectedRef.current = false;
  }, [cleanupAudioInput]);

  const stopSession = useCallback(
    (isUserStop = true) => {
      if (isUserStop) {
        manualStopRef.current = true;
        retryAttemptRef.current = 0;
        if (retryTimerRef.current) {
          window.clearTimeout(retryTimerRef.current);
          retryTimerRef.current = null;
        }
        setReconnectLabel(null);
      }
      teardownAttempt();
      pendingTextQueueRef.current = [];
      pendingPhotoQueueRef.current = [];
      pendingDocQueueRef.current = [];
      setConnected(false);
      setConnecting(false);
      setTextOnlyMode(false);
      setIsAiSpeaking(false);
      setFocusSheet(null);
      onSessionStateChange?.(false);
    },
    [onSessionStateChange, teardownAttempt]
  );

  useEffect(() => {
    return () => {
      if (thinkingTimerRef.current) window.clearTimeout(thinkingTimerRef.current);
      if (safetyShieldTimerRef.current) window.clearTimeout(safetyShieldTimerRef.current);
      stopSession(true);
      stopCamera();
      noiseRef.current?.stop();
    };
  }, [stopSession, stopCamera]);

  // Keep Vision <video> element bound when switching into live camera mode
  useEffect(() => {
    if (visionMode === "camera" && cameraActive && camStreamState && videoRef.current) {
      if (videoRef.current.srcObject !== camStreamState) {
        videoRef.current.srcObject = camStreamState;
      }
      void videoRef.current.play().catch(() => undefined);
    }
  }, [visionMode, cameraActive, camStreamState]);

  const appendTranscript = useCallback(
    (
      role: TranscriptEntry["role"],
      text: string,
      cites?: CitationItem[],
      extra?: {
        imageUrl?: string;
        variant?: "amber";
        icon?: TranscriptEntry["icon"];
        lang?: LanguageCode;
      }
    ) => {
      if (!text.trim() && !extra?.imageUrl) return;
      if (role !== "system" && text.trim()) {
        detectScriptIntoJudge(text, onJudgeEvent);
      }
      const detectedLang = extra?.lang || detectUnicodeLanguage(text) || effectiveLang;
      setTranscript((prev) => [
        ...prev,
        {
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          role,
          text: text.trim(),
          timestamp: new Date().toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
          }),
          citations: cites,
          imageUrl: extra?.imageUrl,
          variant: extra?.variant,
          icon: extra?.icon,
          lang: detectedLang,
        },
      ]);
    },
    [effectiveLang, onJudgeEvent]
  );

  useEffect(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN && liveConnectedRef.current) {
      wsRef.current.send(JSON.stringify({ type: "set_language", lang: language }));
    }
  }, [language]);

  // Tell the server which noise condition each latency sample was measured under
  const sendAudioConditions = useCallback((ready?: boolean) => {
    if (wsRef.current?.readyState !== WebSocket.OPEN) return;
    const rnnoiseActive = rnnoiseOnRef.current && (ready ?? micChainRef.current?.rnnoiseReady ?? false);
    wsRef.current.send(
      JSON.stringify({ type: "audio_conditions", rnnoise: rnnoiseActive, injectedNoise: noiseOnRef.current })
    );
  }, []);

  // Attach AudioWorklet 16 kHz PCM16 capture onto an already-resumed AudioContext
  const attachMicrophoneWorklet = useCallback(
    async (inputCtx: AudioContext) => {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("Microphone API unavailable in this browser.");
      }

      const micPromise = navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          // Browser suppression only when RNNoise is off, so A/B compares Chrome NS vs RNNoise
          noiseSuppression: !rnnoiseOnRef.current,
          autoGainControl: true,
        },
      });
      const timeoutPromise = new Promise<never>((_, reject) => {
        window.setTimeout(() => reject(new Error("Microphone permission timed out (8s).")), 8000);
      });

      const stream = await Promise.race([micPromise, timeoutPromise]);
      if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      micStreamRef.current = stream;
      await inputCtx.audioWorklet.addModule("/pcm-capture-worklet.js");

      if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      const source = inputCtx.createMediaStreamSource(stream);
      const chain = await buildMicChain(inputCtx, source, {
        rnnoise: rnnoiseOnRef.current,
        injectNoise: noiseOnRef.current,
      });
      micChainRef.current = chain;
      setRnnoiseReady(chain.rnnoiseReady);
      sendAudioConditions(chain.rnnoiseReady);
      const workletNode = new AudioWorkletNode(inputCtx, "pcm-capture-processor");
      workletNodeRef.current = workletNode;

      // Silent sink keeps AudioWorklet active without echoing mic into speakers
      const muteGain = inputCtx.createGain();
      muteGain.gain.value = 0;

      workletNode.port.onmessage = (e: MessageEvent<{ pcmBuffer: ArrayBuffer; rms: number }>) => {
        if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
        const { pcmBuffer, rms } = e.data;
        micLevelRef.current = Math.min(1, rms * 4.2);

        if (speechGateRef.current.isSpeech(rms)) {
          speakingSpeechRef.current = true;
          if (silenceTimeoutRef.current) {
            window.clearTimeout(silenceTimeoutRef.current);
            silenceTimeoutRef.current = null;
          }
        } else if (speakingSpeechRef.current && !silenceTimeoutRef.current) {
          silenceTimeoutRef.current = window.setTimeout(() => {
            speakingSpeechRef.current = false;
            silenceTimeoutRef.current = null;
            if (wsRef.current?.readyState === WebSocket.OPEN) {
              wsRef.current.send(JSON.stringify({ type: "speech_end" }));
            }
          }, 220);
        }

        const b64 = int16BufferToBase64(pcmBuffer);
        wsRef.current.send(JSON.stringify({ type: "audio", data: b64 }));
      };

      chain.output.connect(workletNode);
      workletNode.connect(muteGain);
      muteGain.connect(inputCtx.destination);
      setTextOnlyMode(false);
      setWarningMsg(null);
    },
    []
  );

  const retryMic = useCallback(async () => {
    setErrorMsg(null);
    // Synchronous AudioContext creation inside click handler
    const inputCtx = new AudioContext({ sampleRate: MIC_SAMPLE_RATE });
    inputAudioCtxRef.current = inputCtx;
    if (inputCtx.state === "suspended") {
      void inputCtx.resume();
    }
    try {
      await attachMicrophoneWorklet(inputCtx);
      onToast({
        tone: "success",
        title: "Microphone active",
        detail: "Hands-free 16 kHz audio streaming resumed.",
      });
    } catch (err) {
      cleanupAudioInput();
      setTextOnlyMode(true);
      const msg =
        err instanceof Error
          ? `Mic unavailable — text mode (${err.message})`
          : "Mic unavailable — text mode (allow microphone and tap Retry mic)";
      setWarningMsg("Mic unavailable — text mode (allow microphone and tap Retry mic)");
      onToast({ tone: "warning", title: "Microphone unavailable", detail: msg });
    }
  }, [attachMicrophoneWorklet, cleanupAudioInput, onToast]);

  const startSession = useCallback(
    async (opts?: { textOnly?: boolean; codeOverride?: string; _isRetry?: boolean }) => {
      const isRetry = Boolean(opts?._isRetry);
      if (!isRetry && (connected || connecting)) return;
      const preferTextOnly = Boolean(opts?.textOnly);

      if (!isRetry) {
        manualStopRef.current = false;
        retryAttemptRef.current = 0;
        setReconnectLabel(null);
        setClientLatencySamples([]);
        setLatencyPulseKey(0);
      }

      if (retryTimerRef.current) {
        window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }

      setErrorMsg(null);
      setWarningMsg(null);
      setNeedsAccessCode(false);
      setConnecting(true);
      sessionReadyRef.current = false;
      liveConnectedRef.current = false;

      // 4.1 Synchronous AudioContext creation & resume inside user gesture
      const player = new Pcm24kPlayer();
      player.prepareInUserGesture();
      playerRef.current = player;

      let preInputCtx: AudioContext | null = null;
      if (!preferTextOnly) {
        try {
          preInputCtx = new AudioContext({ sampleRate: MIC_SAMPLE_RATE });
          if (preInputCtx.state === "suspended") {
            void preInputCtx.resume();
          }
          inputAudioCtxRef.current = preInputCtx;
        } catch {
          preInputCtx = null;
        }
      }

      // 4.2 Open WebSocket FIRST
      const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
      const code = (opts?.codeOverride ?? readAccessCode()).trim();
      const qs = new URLSearchParams({ lang: language });
      if (code) qs.set("code", code);

      let wsErrored = false;
      const ws = new WebSocket(`${proto}//${window.location.host}/ws/session?${qs.toString()}`);
      wsRef.current = ws;

      // 4.3 10-second live_connected timeout so UI never hangs in Connecting...
      connectTimeoutRef.current = window.setTimeout(() => {
        if (!liveConnectedRef.current) {
          stopSession(false);
          const msg = "Could not reach Gemini Live — tap Retry";
          setReconnectLabel(null);
          setErrorMsg(msg);
          onToast({ tone: "error", title: "Connection timed out", detail: msg });
        }
      }, 10000);

      ws.onopen = () => {
        if (preferTextOnly || !preInputCtx) {
          setTextOnlyMode(true);
          setWarningMsg("Text-only mode active — tap Retry mic anytime for hands-free voice.");
          return;
        }

        // Request mic with 8s timeout; fallback gracefully to text-only mode
        void attachMicrophoneWorklet(preInputCtx).catch((err) => {
          cleanupAudioInput();
          setTextOnlyMode(true);
          const reason = err instanceof Error && err.message ? ` (${err.message})` : "";
          setWarningMsg(
            `Mic unavailable${reason} — text mode active. Allow microphone and tap Retry mic, or type below.`
          );
          onToast({
            tone: "warning",
            title: "Microphone unavailable — text mode",
            detail: "Allow microphone and tap Retry mic, or keep typing below.",
          });
        });
      };

      ws.onmessage = (event) => {
        let msg: Record<string, any>;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }

        if (msg.type === "session_ready") {
          sessionReadyRef.current = true;
        } else if (msg.type === "live_connected") {
          sessionReadyRef.current = true;
          liveConnectedRef.current = true;
          retryAttemptRef.current = 0;
          setReconnectLabel(null);
          if (connectTimeoutRef.current) {
            window.clearTimeout(connectTimeoutRef.current);
            connectTimeoutRef.current = null;
          }
          setConnecting(false);
          setConnected(true);
          onSessionStateChange?.(true);
          onJudgeEvent((prev) => ({ ...prev, nativeAudioConnected: true }));
          onToast({
            tone: "success",
            title: "Connected to Gemini Live",
            detail: "Native audio + safety guard active.",
          });

          // Drain queued text messages if user typed before connecting
          if (pendingTextQueueRef.current.length > 0) {
            const queued = [...pendingTextQueueRef.current];
            pendingTextQueueRef.current = [];
            for (const qText of queued) {
              ws.send(JSON.stringify({ type: "text", text: qText }));
            }
          }

          // Drain queued photos if user uploaded/dropped/sent frame before connecting
          if (pendingPhotoQueueRef.current.length > 0) {
            const queuedPhotos = [...pendingPhotoQueueRef.current];
            pendingPhotoQueueRef.current = [];
            for (const qPhoto of queuedPhotos) {
              ws.send(
                JSON.stringify({
                  type: "photo",
                  data: qPhoto.data,
                  mimeType: qPhoto.mimeType,
                  ...(qPhoto.note ? { note: qPhoto.note } : {}),
                })
              );
            }
          }

          // Drain queued document analyses if user uploaded a doc before connecting
          if (pendingDocQueueRef.current.length > 0) {
            const queuedDocs = [...pendingDocQueueRef.current];
            pendingDocQueueRef.current = [];
            for (const qDoc of queuedDocs) {
              ws.send(
                JSON.stringify({
                  type: "document_context",
                  summary: qDoc.summary,
                  fileName: qDoc.fileName,
                  ...(qDoc.machineId ? { machineId: qDoc.machineId } : {}),
                  ...(qDoc.alarmCodes ? { alarmCodes: qDoc.alarmCodes } : {}),
                })
              );
            }
          }
        } else if (msg.type === "audio" && msg.data) {
          setIsThinkingActive(false);
          player.enqueueBase64Pcm(msg.data);
        } else if (msg.type === "interrupted") {
          const flushMs = player.flush();
          setPartialAgent("");
          setIsThinkingActive(false);
          if (msg.safetyBlocked) {
            triggerSafetyShield();
          } else {
            setBargeInMs(flushMs);
            onJudgeEvent((prev) => ({
              ...prev,
              bargeInObserved: true,
              bargeInMs: flushMs,
            }));
            window.setTimeout(() => setBargeInMs(null), 2200);
          }
        } else if (msg.type === "safety_intervention") {
          triggerSafetyShield();
          onSafetyIntervention?.();
          appendTranscript(
            "system",
            String(msg.message || "Safety: physical step blocked until LOTO").replace(/^🛡\s*/, ""),
            undefined,
            { variant: "amber", icon: "shield" }
          );
        } else if (msg.type === "tool_loop_blocked") {
          triggerSafetyShield();
          const loopMsg = String(msg.message || "");
          appendTranscript("system", loopMsg, undefined, { variant: "amber", icon: "shield" });
          setWarningMsg(loopMsg);
          onToast({
            tone: "warning",
            title: String(msg.tool || ""),
            detail: loopMsg,
          });
        } else if (msg.type === "transcript_user") {
          setCaptionActivityTick((n) => n + 1);
          if (msg.partial) {
            setPartialUser(msg.text || "");
          } else {
            const uText = String(msg.text || "");
            setPartialUser("");
            appendTranscript("user", uText);
            const uAlarm = /\b(2001|2002|2003|2004|3010|3011)\b/.exec(uText);
            if (uAlarm) setActiveAlarmCode(uAlarm[1]);
          }
        } else if (msg.type === "transcript_agent") {
          setCaptionActivityTick((n) => n + 1);
          if (msg.partial) {
            setPartialAgent(msg.text || "");
          } else {
            const finalText = String(msg.text || "");
            setPartialAgent("");
            appendTranscript(
              "agent",
              finalText,
              citationsRef.current.length > 0 ? citationsRef.current : undefined
            );
            const wasPhoto = awaitingPhotoReplyRef.current;
            awaitingPhotoReplyRef.current = false;
            const parsed = extractTelemetryFromAgentText(finalText);
            if (parsed?.alarmCode) setActiveAlarmCode(parsed.alarmCode);
            if (parsed && wasPhoto) {
              const machineM = /\b(VMC[\s-]*2|VMC[\s-]*3|IM[\s-]*1)\b/i.exec(finalText);
              const targetM = machineM
                ? machineM[1].toUpperCase().replace(/\s+/g, "").replace(/^([A-Z]+)(\d+)$/, "$1-$2")
                : activeMachine;
              setTelemetryOverride({
                machineId: targetM,
                sourceLabel: "Vision Photo",
                ...parsed,
              });
            }
          }
        } else if (msg.type === "turn_complete") {
          setPartialUser("");
          setPartialAgent("");
          setIsThinkingActive(false);
        } else if (msg.type === "citations" && Array.isArray(msg.citations)) {
          pulseThinking();
          setCitations(msg.citations);
          onJudgeEvent((prev) => ({ ...prev, groundedCitation: true }));
        } else if (msg.type === "stage") {
          setStage(msg.stage);
          if (msg.stage === "CLOSEOUT" || msg.stage === "DEBRIEF") {
            setFixConfirmed(true);
          } else if (msg.stage === "DIAGNOSE") {
            setFixConfirmed(false);
          }
          setEscalatedOverlay(Boolean(msg.escalatedOverlay));
          if (msg.machineId) setActiveMachine(msg.machineId);
          if (msg.lotoChecklist) setLotoChecklist(msg.lotoChecklist);
          if (typeof msg.lotoConfirmed === "boolean") {
            if (!prevLotoConfirmedRef.current && msg.lotoConfirmed) {
              setLotoConfirmedAt(new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }));
              setLotoJustBurst(true);
              setLotoShockwaveKey((n) => n + 1);
              safeVibrate(30);
              appendTranscript("system", `LOTO confirmed · ${msg.machineId || activeMachine}`);
              onToast({
                tone: "success",
                title: `LOTO confirmed · ${msg.machineId || activeMachine}`,
                detail: "Fix stage unlocked.",
              });
              window.setTimeout(() => setLotoJustBurst(false), 900);
            } else if (!msg.lotoConfirmed) {
              setLotoConfirmedAt(null);
            }
            prevLotoConfirmedRef.current = msg.lotoConfirmed;
            setLotoConfirmed(msg.lotoConfirmed);
          }
        } else if (msg.type === "loto_state") {
          if (msg.machineId) setActiveMachine(msg.machineId);
          if (msg.lotoChecklist) setLotoChecklist(msg.lotoChecklist);
          if (typeof msg.lotoConfirmed === "boolean") {
            if (!prevLotoConfirmedRef.current && msg.lotoConfirmed) {
              setLotoConfirmedAt(new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }));
              setLotoJustBurst(true);
              setLotoShockwaveKey((n) => n + 1);
              safeVibrate(30);
              appendTranscript("system", `LOTO confirmed · ${msg.machineId || activeMachine}`);
              onToast({
                tone: "success",
                title: `LOTO confirmed · ${msg.machineId || activeMachine}`,
                detail: "Fix steps unlocked.",
              });
              window.setTimeout(() => setLotoJustBurst(false), 900);
            } else if (!msg.lotoConfirmed) {
              setLotoConfirmedAt(null);
            }
            prevLotoConfirmedRef.current = msg.lotoConfirmed;
            setLotoConfirmed(msg.lotoConfirmed);
          }
        } else if (msg.type === "machine_changed") {
          if (msg.machineId) {
            setActiveMachine(msg.machineId);
            setTelemetryOverride((prev) => (prev && prev.machineId === msg.machineId ? prev : null));
          }
          setActiveAlarmCode(null);
          setLotoConfirmedAt(null);
          setFixConfirmed(false);
          prevLotoConfirmedRef.current = false;
          setLotoConfirmed(false);
          setLotoChecklist({ estop: false, isolatorOff: false, lockAndTag: false });
          appendTranscript(
            "system",
            `Machine changed to ${msg.machineId} — LOTO required again`
          );
          onToast({
            tone: "warning",
            title: `Machine changed to ${msg.machineId} — LOTO required again`,
            detail: "Checklist reset for the new machine.",
          });
        } else if (msg.type === "escalation") {
          setEscalatedOverlay(true);
          onToast({
            tone: "warning",
            title: "Escalation offered",
            detail: `No manual match on ${msg.machineId || activeMachine}.`,
          });
        } else if (msg.type === "needs_confirmation") {
          const args = (msg.args || {}) as Record<string, unknown>;
          const prevArgs = lastReadbackArgsRef.current;
          const changedFields: string[] = [];
          if (prevArgs) {
            if (prevArgs.machine_id !== args.machine_id) changedFields.push("machine_id");
            if (prevArgs.fault_summary !== args.fault_summary) changedFields.push("fault_summary");
            if (prevArgs.priority !== args.priority) changedFields.push("priority");
            if (JSON.stringify(prevArgs.parts_needed) !== JSON.stringify(args.parts_needed)) {
              changedFields.push("parts_needed");
            }
          }
          lastReadbackArgsRef.current = args;
          setReadbackCard({
            mode: "confirming",
            tool: String(msg.tool || "create_maintenance_work_order"),
            readback: String(msg.readback || ""),
            machine_id: String(args.machine_id || activeMachine),
            fault_summary: String(args.fault_summary || args.root_cause || "Reported fault"),
            parts_needed: Array.isArray(args.parts_needed)
              ? args.parts_needed.map(String)
              : Array.isArray(args.parts_used)
              ? args.parts_used.map(String)
              : [],
            priority: String(args.priority || (args.alarm_code ? `Alarm ${args.alarm_code}` : "medium")),
            changedFields,
          });
        } else if (msg.type === "work_order_created" && msg.wo) {
          safeVibrate(30);
          lastReadbackArgsRef.current = null;
          setFixConfirmed(true);
          setRxPriority(String(msg.wo.priority || ""));
          setReadbackCard({
            mode: "created",
            tool: "create_maintenance_work_order",
            readback: "",
            wo_id: msg.wo.wo_id,
            machine_id: msg.wo.machine_id,
            fault_summary: msg.wo.fault_summary,
            parts_needed: msg.wo.parts_needed || [],
            priority: msg.wo.priority,
            cmms_provider: msg.wo.cmms_provider ? String(msg.wo.cmms_provider) : undefined,
            cmms_id: msg.wo.cmms_id ? String(msg.wo.cmms_id) : undefined,
            cmms_url: msg.wo.cmms_url ? String(msg.wo.cmms_url) : undefined,
            cmms_sync: msg.wo.cmms_sync,
          });
          onWorkOrderCreated?.({
            wo_id: String(msg.wo.wo_id),
            machine_id: String(msg.wo.machine_id),
            priority: String(msg.wo.priority || "medium"),
            cmms_provider: msg.wo.cmms_provider ? String(msg.wo.cmms_provider) : undefined,
          });
          const mInfo = MACHINES_META[msg.wo.machine_id] || {
            name: msg.wo.machine_id,
            bay: "Floor",
          };
          const primaryCite = citationsRef.current[0];
          const woParts = (Array.isArray(msg.wo.parts_needed) ? msg.wo.parts_needed : []).map(
            (partNo: string) => {
              const found = partsCatalog.find((p) => p.part_no === partNo);
              return {
                partNo,
                name: found?.name,
                bin: found?.bin,
              };
            }
          );
          const techNotes = transcriptRef.current
            .filter((t) => t.role !== "system" && t.text)
            .slice(-4)
            .map((t) => `${t.role === "user" ? "Tech" : "MD"}: ${t.text}`);

          setRxReport({
            woId: String(msg.wo.wo_id),
            machineId: String(msg.wo.machine_id),
            machineName: mInfo.name,
            alarmCode: activeAlarmCode || "Reported Fault",
            diagnosis: String(msg.wo.fault_summary || "Maintenance fault diagnosed"),
            citation: primaryCite ? `${primaryCite.doc_id}, page ${primaryCite.page}` : undefined,
            treatmentSteps: [
              `LOTO completed (E-stop, main isolator OFF, padlock & danger tag)${
                lotoConfirmedAt ? ` at ${lotoConfirmedAt}` : ""
              }.`,
              `Diagnostic check & corrective work logged under ${msg.wo.wo_id} (${msg.wo.priority}).`,
              woParts.length > 0
                ? `Parts assigned: ${woParts.map((p: { partNo: string; bin?: string }) => (p.bin ? `${p.partNo} (Bin ${p.bin})` : p.partNo)).join(", ")}.`
                : "No replacement spare parts required.",
            ],
            parts: woParts,
            lotoConfirmedAt: lotoConfirmedAt || new Date().toLocaleTimeString(),
            createdAt: new Date(msg.wo.created_at || Date.now()).toLocaleString(),
            technicianLanguageLabel: `${activeLangMeta.englishName} (${activeLangMeta.nativeLabel})`,
            technicianLanguageHtmlLang: activeLangMeta.htmlLang,
            technicianNotes: techNotes,
          });

          appendTranscript("system", `${msg.wo.wo_id} created · ${msg.wo.machine_id}`);
          onJudgeEvent((prev) => ({ ...prev, writeAfterConfirm: true }));
          onToast({
            tone: "success",
            title: `${msg.wo.wo_id} created`,
            detail: `${msg.wo.machine_id} (${msg.wo.priority}) saved to CMMS.`,
          });
        } else if (msg.type === "debrief_saved") {
          safeVibrate(30);
          lastReadbackArgsRef.current = null;
          setReadbackCard((prev) =>
            prev
              ? { ...prev, mode: "debrief_saved", debrief_id: String(msg.debriefId || "DBR") }
              : null
          );
          appendTranscript("system", `Debrief ${msg.debriefId} saved to knowledge base`);
          onToast({
            tone: "success",
            title: `Debrief ${msg.debriefId} saved`,
            detail: "Indexed immediately for future technicians.",
          });
        } else if (msg.type === "latency") {
          if (msg.latency_source !== "photo") {
            setLastLatencyMs(msg.replyLatencyMs);
            setP50LatencyMs(msg.p50LatencyMs);
            setLatencyHistory((prev) => [...prev, msg.replyLatencyMs].slice(-10));
            if (typeof msg.replyLatencyMs === "number") {
              setClientLatencySamples((prev) => [...prev, msg.replyLatencyMs]);
              setLatencyPulseKey((n) => n + 1);
            }
          }
          onJudgeEvent((prev) => ({ ...prev, latencyVisible: true }));
        } else if (msg.type === "cost" && msg.tokens) {
          setTokens(msg.tokens);
          onJudgeEvent((prev) => ({ ...prev, costVisible: true }));
        } else if (msg.type === "tool_event" && msg.event) {
          pulseThinking();
          const evt = msg.event as ToolActionEvent;
          setRecentTools((prev) => [evt, ...prev].slice(0, 8));
          onJudgeEvent((prev) => ({
            ...prev,
            toolCallsCount: prev.toolCallsCount + 1,
            visionPhotoUsed:
              prev.visionPhotoUsed || (evt.tool === "vision_photo" && evt.status === "ok"),
          }));
          if (evt.status === "refused" && evt.summary.toLowerCase().includes("no spoken yes")) {
            appendTranscript("system", "Refused: no spoken yes");
          }
        } else if (msg.type === "frame_ack" || msg.type === "photo_ack" || msg.type === "document_ack") {
          pulseThinking();
          setFrameSentFlash(true);
          window.setTimeout(() => setFrameSentFlash(false), 1600);
        } else if (msg.type === "language_detected" && msg.lang) {
          const detected = msg.lang as LanguageCode;
          onDetectedAutoLangChange(detected);
          onJudgeEvent((prev) => {
            const existing = prev.detectedLanguages || [];
            if (existing.includes(detected)) return prev;
            return { ...prev, detectedLanguages: [...existing, detected] };
          });
          onToast({
            tone: "info",
            title: `${ui.detectedPrefix}: ${String(msg.label || detected)}`,
          });
        } else if (msg.type === "warning") {
          setWarningMsg(msg.message);
        } else if (msg.type === "reconnecting") {
          setWarningMsg(msg.message);
        } else if (msg.type === "error") {
          const message = String(msg.message || "Live session error");
          if (msg.code === "UNAUTHORIZED_CODE") {
            setNeedsAccessCode(true);
          }
          if (msg.code === "LOTO_REQUIRED") {
            onToast({ tone: "warning", title: "LOTO Required", detail: message });
            setWarningMsg(message);
            return;
          }
          setErrorMsg(message);
          if (!liveConnectedRef.current) {
            setConnecting(false);
          }
          onToast({ tone: "error", title: "Session error", detail: message });
        }
      };

      ws.onerror = () => {
        wsErrored = true;
      };

      ws.onclose = (ev) => {
        const wasSessionReady = sessionReadyRef.current;
        const wasLiveConnected = liveConnectedRef.current;
        teardownAttempt();

        if (manualStopRef.current) {
          return;
        }

        if (ev.code === 4401) {
          setNeedsAccessCode(true);
          const msg = ev.reason || "Invalid or missing demo access code (4401)";
          setReconnectLabel(null);
          setErrorMsg(msg);
          stopSession(false);
          return;
        }

        if (ev.code === 4429) {
          const msg = ev.reason || "Rate limit or concurrent session cap reached (4429)";
          setReconnectLabel(null);
          setErrorMsg(msg);
          stopSession(false);
          onToast({ tone: "error", title: "Rate limit", detail: msg });
          return;
        }

        // Auto-retry up to 2 times (1.5s, 3s) if closed with 1006 (or errored) BEFORE session_ready
        if (!wasSessionReady && (ev.code === 1006 || wsErrored) && retryAttemptRef.current < 2) {
          const attempt = retryAttemptRef.current + 1;
          retryAttemptRef.current = attempt;
          const backoffMs = attempt === 1 ? 1500 : 3000;
          setConnected(false);
          setConnecting(true);
          setReconnectLabel(`Reconnecting… (${attempt}/2)`);
          retryTimerRef.current = window.setTimeout(() => {
            void startSession({
              textOnly: preferTextOnly,
              codeOverride: opts?.codeOverride,
              _isRetry: true,
            });
          }, backoffMs);
          return;
        }

        setReconnectLabel(null);
        if (!wasLiveConnected) {
          const closeMsg =
            ev.reason ||
            (ev.code && ev.code !== 1000
              ? `Connection closed (${ev.code}) — tap Retry`
              : "Could not reach Gemini Live — tap Retry");
          setErrorMsg((prev) => prev || closeMsg);
        }
        stopSession(false);
      };
    },
    [
      activeAlarmCode,
      activeLangMeta.englishName,
      activeLangMeta.htmlLang,
      activeLangMeta.nativeLabel,
      activeMachine,
      appendTranscript,
      attachMicrophoneWorklet,
      cleanupAudioInput,
      connected,
      connecting,
      language,
      lotoConfirmedAt,
      onDetectedAutoLangChange,
      onJudgeEvent,
      onSafetyIntervention,
      onSessionStateChange,
      onToast,
      onWorkOrderCreated,
      partsCatalog,
      pulseThinking,
      stopSession,
      teardownAttempt,
      triggerSafetyShield,
      ui.detectedPrefix,
    ]
  );

  // Allow Top Bar primary button to toggle session (fire once per trigger increment)
  useEffect(() => {
    if (externalStartTrigger === 0 || externalStartTrigger === lastHandledTriggerRef.current) {
      return;
    }
    lastHandledTriggerRef.current = externalStartTrigger;
    if (connected || connecting) stopSession(true);
    else void startSession();
  }, [externalStartTrigger, connected, connecting, startSession, stopSession]);

  // 4.4 Auto-start text-only session if user sends text while disconnected
  const sendTextUtterance = (text: string) => {
    const clean = text.trim();
    if (!clean) return;
    setTextInput("");

    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN || !liveConnectedRef.current) {
      pendingTextQueueRef.current.push(clean);
      if (!connected && !connecting) {
        void startSession({ textOnly: true });
      }
      return;
    }

    wsRef.current.send(JSON.stringify({ type: "text", text: clean }));
  };

  const toggleLotoItem = (key: keyof LotoChecklist) => {
    const nextVal = !lotoChecklist[key];
    const nextList = { ...lotoChecklist, [key]: nextVal };
    setLotoChecklist(nextList);
    const allChecked = nextList.estop && nextList.isolatorOff && nextList.lockAndTag;
    if (allChecked && !prevLotoConfirmedRef.current) {
      setLotoConfirmedAt(new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }));
      setLotoJustBurst(true);
      setLotoShockwaveKey((n) => n + 1);
      safeVibrate(30);
      window.setTimeout(() => setLotoJustBurst(false), 900);
    } else if (!allChecked) {
      setLotoConfirmedAt(null);
    }
    prevLotoConfirmedRef.current = allChecked;
    setLotoConfirmed(allChecked);

    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "loto_toggle", key, value: nextVal }));
    }
  };

  const dispatchPhotoDataUrl = useCallback(
    (dataUrl: string, note?: string, addToTranscript = true) => {
      const base64 = dataUrl.split(",")[1] || "";
      if (!base64) return;
      const byteSize = Math.ceil((base64.length * 3) / 4);
      if (byteSize > 1.5 * 1024 * 1024 || base64.length > 2_000_000) {
        onToast({
          tone: "error",
          title: "Photo too large",
          detail: "Image exceeds 1.5 MB limit after compression.",
        });
        return;
      }

      awaitingPhotoReplyRef.current = true;
      if (addToTranscript) {
        appendTranscript("user", "Photo sent", undefined, {
          imageUrl: dataUrl,
          icon: "camera",
        });
      }

      if (
        !wsRef.current ||
        wsRef.current.readyState !== WebSocket.OPEN ||
        !liveConnectedRef.current
      ) {
        pendingPhotoQueueRef.current.push({
          data: base64,
          mimeType: "image/jpeg",
          note,
        });
        if (!connected && !connecting) {
          void startSession({ textOnly: true });
        }
      } else {
        wsRef.current.send(
          JSON.stringify({
            type: "photo",
            data: base64,
            mimeType: "image/jpeg",
            ...(note ? { note } : {}),
          })
        );
      }

      setFrameSentFlash(true);
      window.setTimeout(() => setFrameSentFlash(false), 1600);
    },
    [appendTranscript, connected, connecting, onToast, startSession]
  );

  const processAndSendPhotoFile = useCallback(
    async (file: File, note?: string) => {
      if (!file.type || !file.type.startsWith("image/")) {
        onToast({
          tone: "error",
          title: "Unsupported file",
          detail: "Please select a JPEG, PNG, or WebP image.",
        });
        return;
      }

      try {
        const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
        let dataUrl = "";
        try {
          const maxDim = Math.max(bitmap.width, bitmap.height, 1);
          const scale = Math.min(1, 1024 / maxDim);
          const width = Math.max(1, Math.round(bitmap.width * scale));
          const height = Math.max(1, Math.round(bitmap.height * scale));
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          if (!ctx) throw new Error("Canvas context unavailable");
          ctx.drawImage(bitmap, 0, 0, width, height);
          dataUrl = canvas.toDataURL("image/jpeg", 0.75);
        } finally {
          bitmap.close();
        }

        const base64 = dataUrl.split(",")[1] || "";
        const byteSize = Math.ceil((base64.length * 3) / 4);
        if (byteSize > 1.5 * 1024 * 1024 || base64.length > 2_000_000) {
          onToast({
            tone: "error",
            title: "Photo too large",
            detail: "Compressed JPEG still exceeds 1.5 MB.",
          });
          return;
        }

        stopCamera();
        setPhotoPreviewUrl(dataUrl);
        setVisionMode("photo");
        dispatchPhotoDataUrl(dataUrl, note, true);
      } catch (err) {
        onToast({
          tone: "error",
          title: "Could not read photo",
          detail: err instanceof Error ? err.message : "Invalid image data.",
        });
      }
    },
    [dispatchPhotoDataUrl, onToast, stopCamera]
  );

  const processUploadedFile = useCallback(
    async (file: File) => {
      if (file.type && file.type.startsWith("image/")) {
        await processAndSendPhotoFile(file);
        return;
      }

      const lowerName = file.name.toLowerCase();
      const isSupportedDoc =
        file.type === "application/pdf" ||
        file.type === "text/plain" ||
        file.type === "text/markdown" ||
        lowerName.endsWith(".pdf") ||
        lowerName.endsWith(".txt") ||
        lowerName.endsWith(".md");

      if (!isSupportedDoc) {
        onToast({
          tone: "error",
          title: "Unsupported file",
          detail: "Upload an image (JPEG/PNG/WebP) or document (PDF, TXT, MD).",
        });
        return;
      }

      if (file.size > 15 * 1024 * 1024) {
        onToast({
          tone: "error",
          title: "File too large",
          detail: "Maximum document size is 15 MB.",
        });
        return;
      }

      setAnalyzingDoc(true);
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

        const res = await fetch("/api/documents/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fileName: file.name,
            mimeType: file.type,
            dataBase64,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Could not read this PDF — try a photo of the page");
        }

        const pageCount = Number(data.pages) || 1;
        appendTranscript(
          "user",
          `${file.name} · ${pageCount} ${pageCount === 1 ? "page" : "pages"} · Analysed`,
          undefined,
          { icon: "doc" }
        );
        if (data.toolEvent) {
          setRecentTools((prev) => [data.toolEvent as ToolActionEvent, ...prev].slice(0, 8));
        }

        const docPayload = {
          summary: String(data.summary || `${file.name} analysed.`),
          fileName: String(data.fileName || file.name),
          machineId: data.machine_id ? String(data.machine_id) : undefined,
          alarmCodes: Array.isArray(data.alarm_codes) ? data.alarm_codes.map(String) : undefined,
        };

        const targetMachine = (docPayload.machineId || activeMachine).toUpperCase();
        const docVitals = (data.vitals || {}) as Record<string, unknown>;
        const readingsText = Array.isArray(data.readings) ? data.readings.join(" ") : "";
        const fallbackParsed = extractTelemetryFromAgentText(`${readingsText} ${docPayload.summary}`);
        const numOrNull = (val: unknown, fb?: number | null) =>
          typeof val === "number" && Number.isFinite(val) ? val : fb ?? null;

        if (docPayload.alarmCodes?.[0]) {
          setActiveAlarmCode(docPayload.alarmCodes[0]);
        }
        setTelemetryOverride({
          machineId: targetMachine,
          sourceLabel: `Doc · ${docPayload.fileName}`,
          alarmCode: docPayload.alarmCodes?.[0] || fallbackParsed?.alarmCode || null,
          spindleTempC: numOrNull(docVitals.spindleTempC, fallbackParsed?.spindleTempC),
          driveLoadPct: numOrNull(docVitals.driveLoadPct, fallbackParsed?.driveLoadPct),
          fanRpm: numOrNull(docVitals.fanRpm, fallbackParsed?.fanRpm),
          clampPressureBar: numOrNull(docVitals.clampPressureBar, fallbackParsed?.clampPressureBar),
          oilTempC: numOrNull(docVitals.oilTempC, fallbackParsed?.oilTempC),
          status:
            typeof docVitals.status === "string" && docVitals.status.trim()
              ? docVitals.status.trim().toUpperCase()
              : fallbackParsed?.status || null,
        });

        if (
          !wsRef.current ||
          wsRef.current.readyState !== WebSocket.OPEN ||
          !liveConnectedRef.current
        ) {
          pendingDocQueueRef.current.push(docPayload);
          if (!connected && !connecting) {
            void startSession({ textOnly: true });
          }
        } else {
          wsRef.current.send(JSON.stringify({ type: "document_context", ...docPayload }));
        }

        onToast({
          tone: "success",
          title: `Document analysed: ${file.name}`,
          detail: docPayload.machineId
            ? `${docPayload.machineId} · ${pageCount} pages`
            : `${pageCount} pages`,
        });
      } catch (err) {
        onToast({
          tone: "error",
          title: "Could not read this PDF — try a photo of the page",
          detail: err instanceof Error ? err.message : undefined,
        });
      } finally {
        setAnalyzingDoc(false);
      }
    },
    [appendTranscript, connected, connecting, onToast, processAndSendPhotoFile, startSession]
  );

  // Desktop Ctrl+V image paste into Vision
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            void processAndSendPhotoFile(file);
            break;
          }
        }
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [processAndSendPhotoFile]);

  // 4.7 Camera only requested on user tap
  const startLiveCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment", width: { ideal: 1024 }, height: { ideal: 768 } },
      });
      camStreamRef.current = stream;
      setCamStreamState(stream);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
      setCameraActive(true);
      setVisionMode("camera");
    } catch {
      onToast({
        tone: "warning",
        title: "Camera unavailable",
        detail: "Use Take photo, Upload, or HMI Alarm Simulator.",
      });
      setVisionMode("simulator");
    }
  };

  const toggleContinuousCamera = () => {
    if (continuousCam) {
      stopContinuousCamera();
      return;
    }
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN || !liveConnectedRef.current) {
      onToast({
        tone: "warning",
        title: "Session not connected",
        detail: "Start voice/text session first to stream 1 fps camera.",
      });
      return;
    }
    setContinuousCam(true);
    const sendFrame = () => {
      if (!videoRef.current || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
      const v = videoRef.current;
      const offscreen = document.createElement("canvas");
      const scale = Math.min(1, 1024 / Math.max(1, v.videoWidth || 640));
      offscreen.width = Math.round((v.videoWidth || 640) * scale);
      offscreen.height = Math.round((v.videoHeight || 480) * scale);
      const ctx = offscreen.getContext("2d");
      if (ctx) {
        ctx.drawImage(v, 0, 0, offscreen.width, offscreen.height);
        const b64 = offscreen.toDataURL("image/jpeg", 0.72).split(",")[1];
        if (b64) wsRef.current.send(JSON.stringify({ type: "frame", data: b64 }));
      }
    };
    sendFrame();
    continuousIntervalRef.current = window.setInterval(sendFrame, 1000);
    continuousStopTimerRef.current = window.setTimeout(() => {
      stopContinuousCamera();
    }, 10000);
  };

  const sendAlarmFrame = () => {
    let dataUrl = "";
    if (visionMode === "photo" && photoPreviewUrl) {
      dataUrl = photoPreviewUrl;
    } else if (visionMode === "simulator" && simCanvasRef.current) {
      dataUrl = simCanvasRef.current.toDataURL("image/jpeg", 0.75);
    } else if (visionMode === "camera" && videoRef.current) {
      const v = videoRef.current;
      const offscreen = document.createElement("canvas");
      const scale = Math.min(1, 1024 / Math.max(1, v.videoWidth || 640));
      offscreen.width = Math.round((v.videoWidth || 640) * scale);
      offscreen.height = Math.round((v.videoHeight || 480) * scale);
      const ctx = offscreen.getContext("2d");
      if (ctx) {
        ctx.drawImage(v, 0, 0, offscreen.width, offscreen.height);
        dataUrl = offscreen.toDataURL("image/jpeg", 0.75);
      }
    }

    if (!dataUrl) return;
    dispatchPhotoDataUrl(dataUrl, undefined, true);
  };

  const toggleNoiseBed = () => {
    if (!noiseRef.current) noiseRef.current = new FactoryNoiseBed();
    const next = !noiseOn;
    if (next) noiseRef.current.start();
    else noiseRef.current.stop();
    noiseOnRef.current = next;
    // Also mix the noise INTO the mic so Gemini really hears it (echo cancellation removes speaker playback)
    micChainRef.current?.setInjectedNoise(next);
    setNoiseOn(next);
    sendAudioConditions();
  };

  const toggleRnnoise = () => {
    const next = !rnnoiseOn;
    rnnoiseOnRef.current = next;
    micChainRef.current?.setRnnoise(next);
    // Hand noise suppression back to the browser when RNNoise is off
    micStreamRef.current
      ?.getAudioTracks()
      .forEach((t) => void t.applyConstraints({ echoCancellation: true, autoGainControl: true, noiseSuppression: !next }).catch(() => undefined));
    setRnnoiseOn(next);
    sendAudioConditions();
  };

  const openCitationDrawer = async (cite: CitationItem) => {
    setCitationDrawer({
      doc_id: cite.doc_id,
      page: cite.page,
      source: cite.source,
      text: "Loading manual page...",
      loading: true,
    });
    try {
      const res = await fetch(
        `/api/manuals/search?doc_id=${encodeURIComponent(cite.doc_id)}&page=${cite.page}`
      );
      if (res.ok) {
        const data = await res.json();
        const hit = data.hits?.[0];
        setCitationDrawer({
          doc_id: cite.doc_id,
          page: cite.page,
          source: hit?.source || cite.source,
          text: hit?.text || "Manual excerpt unavailable.",
          loading: false,
        });
        return;
      }
    } catch {
      // ignore
    }
    setCitationDrawer((prev) =>
      prev ? { ...prev, text: "Failed to load manual page.", loading: false } : null
    );
  };

  const copyWorkOrderId = (woId: string) => {
    try {
      void navigator.clipboard.writeText(woId);
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 1400);
    } catch {
      // ignore
    }
  };

  const stages: SessionStage[] = ["DIAGNOSE", "FIX", "CLOSEOUT", "DEBRIEF"];
  const activeStageIdx = Math.max(0, stages.indexOf(stage));
  const latencyColor =
    lastLatencyMs === null
      ? "text-[var(--hud-text)]"
      : lastLatencyMs < 1000
      ? "text-[#22C55E]"
      : lastLatencyMs < 1500
      ? "text-[#F59E0B]"
      : "text-[#EF4444]";
  const sparkStroke =
    lastLatencyMs === null || lastLatencyMs < 1000
      ? "#22D3EE"
      : lastLatencyMs < 1500
      ? "#F59E0B"
      : "#EF4444";

  // Build honest Machine Vitals & Triage state (D1, D2) — "—" whenever unknown
  const activeMachineMeta = MACHINES_META[activeMachine] || {
    name: activeMachine,
    bay: "Bay Floor",
  };
  const activePreset = ALARM_PRESETS[selectedPreset];
  const useSimPreset =
    visionMode === "simulator" &&
    activePreset.machine === activeMachine &&
    (!telemetryOverride || telemetryOverride.machineId !== activeMachine);
  const ov =
    telemetryOverride && telemetryOverride.machineId === activeMachine ? telemetryOverride : null;

  const isHydraulic = activeMachine === "IM-1";
  const resolvedAlarm =
    ov?.alarmCode ||
    activeAlarmCode ||
    (useSimPreset ? activePreset.alarm.replace(/^ALARM\s+/i, "") : null);

  const vitalsSourceLabel = ov
    ? ov.sourceLabel
    : useSimPreset
    ? `HMI Sim · ${activePreset.alarm}`
    : "Awaiting live telemetry";

  const machineVitals: VitalItem[] = isHydraulic
    ? (() => {
        const pressure = ov?.clampPressureBar ?? (useSimPreset ? 42 : null);
        const oilTemp = ov?.oilTempC ?? (useSimPreset ? 44 : null);
        const filter = ov?.filterStatus ?? (useSimPreset && selectedPreset === "im1_3010" ? "HIGH ΔP" : null);
        const status = ov?.status ?? null;
        return [
          {
            label: "Clamp Pressure",
            value: pressure !== null ? String(pressure) : "—",
            unit: "bar",
            state: pressure === null ? "unknown" : pressure < 80 ? "critical" : "normal",
            normalRange: "≥ 80 bar",
          },
          {
            label: "Oil Temp",
            value: oilTemp !== null ? String(oilTemp) : "—",
            unit: "°C",
            state: oilTemp === null ? "unknown" : oilTemp > 60 ? "critical" : oilTemp > 55 ? "warning" : "normal",
            normalRange: "35–55°C",
          },
          {
            label: "Return Filter",
            value: filter || "—",
            state: !filter ? "unknown" : /high|clog/i.test(filter) ? "warning" : "normal",
            normalRange: "ΔP < 1.5",
          },
          {
            label: "Status",
            value: status || "—",
            state: !status
              ? "unknown"
              : /halt|trip|stop|fault|alarm/i.test(status)
              ? "critical"
              : "normal",
          },
        ];
      })()
    : (() => {
        const spindleTemp =
          ov?.spindleTempC ?? (useSimPreset ? (selectedPreset === "vmc2_2001" ? 78 : 76) : null);
        const driveLoad =
          ov?.driveLoadPct ?? (useSimPreset ? (selectedPreset === "vmc2_2001" ? 124 : 119) : null);
        const fanRpm =
          ov?.fanRpm ?? (useSimPreset && selectedPreset === "vmc2_2001" ? 0 : null);
        const status = ov?.status ?? (useSimPreset ? "HALTED" : null);
        return [
          {
            label: "Spindle Temp",
            value: spindleTemp !== null ? String(spindleTemp) : "—",
            unit: "°C",
            state:
              spindleTemp === null
                ? "unknown"
                : spindleTemp >= 85
                ? "critical"
                : spindleTemp > 65
                ? "warning"
                : "normal",
            normalRange: "≤ 65°C",
          },
          {
            label: "Drive Load",
            value: driveLoad !== null ? String(driveLoad) : "—",
            unit: "%",
            state:
              driveLoad === null
                ? "unknown"
                : driveLoad >= 135
                ? "critical"
                : driveLoad > 100
                ? "warning"
                : "normal",
            normalRange: "≤ 100%",
          },
          {
            label: "Fan RPM",
            value: fanRpm !== null ? String(fanRpm) : "—",
            unit: "RPM",
            state:
              fanRpm === null
                ? "unknown"
                : fanRpm === 0
                ? "critical"
                : fanRpm < 1200
                ? "warning"
                : "normal",
            normalRange: "> 1200",
          },
          {
            label: "Status",
            value: status || "—",
            state: !status
              ? "unknown"
              : /halt|trip|stop|fault|alarm/i.test(status)
              ? "critical"
              : "normal",
          },
        ];
      })();

  const triageLevel: TriageLevel =
    readbackCard?.priority === "emergency_stop" || rxPriority === "emergency_stop"
      ? "CRITICAL"
      : (readbackCard?.mode === "created" || readbackCard?.mode === "debrief_saved" || Boolean(rxReport)) &&
        lotoConfirmed &&
        fixConfirmed
      ? "RECOVERED"
      : resolvedAlarm || escalatedOverlay || stage === "ESCALATE" || stage === "FIX"
      ? "SERIOUS"
      : "STABLE";

  const shieldPulse: ShieldPulseMode =
    safetyShieldActive || orbStatus === "error"
      ? "red"
      : lotoConfirmed
      ? "green"
      : !lotoConfirmed &&
        (connected || connecting || Boolean(resolvedAlarm) || escalatedOverlay || stage === "ESCALATE")
      ? "amber"
      : "none";

  const isCallFocus = connected || connecting;
  const lastUserEntry = [...transcript].reverse().find((t) => t.role === "user");
  const lastAgentEntry = [...transcript].reverse().find((t) => t.role === "agent");
  const captionUserLine = partialUser || lastUserEntry?.text || "";
  const captionAgentLine = partialAgent || lastAgentEntry?.text || "";
  const captionUserLang = partialUser
    ? detectUnicodeLanguage(partialUser) || effectiveLang
    : lastUserEntry?.lang || effectiveLang;
  const captionAgentLang = partialAgent
    ? detectUnicodeLanguage(partialAgent) || effectiveLang
    : lastAgentEntry?.lang || effectiveLang;

  const sheetOverlayClass =
    "fixed inset-x-0 bottom-0 md:inset-x-auto md:top-20 md:bottom-4 md:right-4 md:w-[480px] z-20 max-h-[72vh] md:max-h-none overflow-y-auto rounded-t-3xl md:rounded-3xl border border-[var(--hud-border-strong)] bg-[var(--hud-bg-elevated)] shadow-2xl p-4 sm:p-5";

  const latestPartEvent =
    recentTools.find((e) => e.tool === "check_spare_parts_inventory") || null;
  const latestWoEvent =
    recentTools.find((e) => e.tool.includes("work_order")) || null;
  const matchedPart =
    partsCatalog.find((p) => {
      if (latestPartEvent?.summary && latestPartEvent.summary.includes(p.part_no)) return true;
      if (readbackCard?.parts_needed?.includes(p.part_no)) return true;
      return false;
    }) || null;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 sm:py-6 space-y-5">
      {/* Always-mounted file inputs so 1-tap photo/upload works in Call Focus mode */}
      <input
        ref={takePhotoInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void processAndSendPhotoFile(file);
        }}
      />
      <input
        ref={uploadPhotoInputRef}
        type="file"
        accept="image/*,application/pdf,.txt,.md"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void processUploadedFile(file);
        }}
      />

      {/* SAFETY PRIORITY LAYER — Always ABOVE the avatar & sheets at full contrast, NEVER hidden or blurred */}
      <div className="relative z-30 space-y-3">
        {/* Status / Error / Access Code Banners */}
        <div aria-live="polite" className="space-y-2.5">
          {needsAccessCode && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                saveAccessCode(accessCodeDraft.trim());
                setNeedsAccessCode(false);
                void startSession({ codeOverride: accessCodeDraft.trim() });
              }}
              className="hud-panel safety-priority-surface p-4 border-[#F59E0B]/70 flex flex-wrap items-center gap-3"
            >
              <KeyRound className="w-5 h-5 text-[#F59E0B] shrink-0" />
              <div className="flex-1 min-w-[200px]">
                <div className="text-sm font-semibold">Demo Access Code Required</div>
                <div className="text-xs text-[var(--hud-text-muted)]">
                  Enter DEMO_ACCESS_CODE to authorize this browser session.
                </div>
              </div>
              <input
                type="password"
                value={accessCodeDraft}
                onChange={(e) => setAccessCodeDraft(e.target.value)}
                placeholder="Access code..."
                className="min-h-[56px] px-3.5 py-2 rounded-xl border border-[var(--hud-border-strong)] bg-[var(--hud-input-bg)] text-sm font-mono"
              />
              <button
                type="submit"
                className="hud-btn min-h-[56px] px-5 py-2.5 rounded-xl bg-[#22D3EE] text-[#07090D] text-xs font-bold"
              >
                Unlock & Connect
              </button>
            </form>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="hud-panel safety-priority-surface px-4 py-3 border-[#EF4444]/80 flex flex-wrap items-center justify-between gap-3 text-sm"
            >
              <div className="flex items-center gap-2.5 text-red-400">
                <AlertTriangle className="w-5 h-5 shrink-0" />
                <span className="font-semibold text-[var(--hud-text)]">{errorMsg}</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void startSession()}
                  className="hud-btn min-h-[56px] px-4 py-2 rounded-xl bg-[#EF4444] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>Retry</span>
                </button>
                <button
                  type="button"
                  onClick={() => setErrorMsg(null)}
                  className="min-h-[56px] px-4 py-2 rounded-xl border border-[var(--hud-border)] text-xs font-medium text-[var(--hud-text-secondary)] hover:text-[var(--hud-text)]"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {warningMsg && (
            <div
              role="alert"
              className="hud-panel safety-priority-surface px-4 py-3 border-[#F59E0B]/80 flex flex-wrap items-center justify-between gap-3 text-sm"
            >
              <div className="flex items-center gap-2.5 text-[#F59E0B]">
                <ShieldAlert className="w-5 h-5 shrink-0" />
                <span className="font-semibold text-[var(--hud-text)]">{warningMsg}</span>
              </div>
              <div className="flex items-center gap-2">
                {textOnlyMode && (
                  <button
                    type="button"
                    onClick={() => {
                      if (connected || connecting) void retryMic();
                      else void startSession();
                    }}
                    className="hud-btn min-h-[56px] px-4 py-2 rounded-xl bg-[#F59E0B] text-[#07090D] text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <Mic className="w-4 h-4" />
                    <span>Retry mic</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setWarningMsg(null)}
                  className="min-h-[56px] px-4 py-2 rounded-xl border border-[var(--hud-border)] text-xs font-medium text-[var(--hud-text-secondary)] hover:text-[var(--hud-text)]"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Read-Back Confirmation Card / Perforated Green Created Ticket — Full contrast ABOVE avatar */}
        <AnimatePresence mode="wait">
          {readbackCard && (
            <motion.div
              key={readbackCard.mode + (readbackCard.wo_id || "")}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ type: "spring", stiffness: 260, damping: 24 }}
              className={`safety-priority-surface rounded-[20px] border-2 p-4 sm:p-5 relative overflow-hidden ${
                readbackCard.mode === "created" || readbackCard.mode === "debrief_saved"
                  ? "border-[#22C55E]"
                  : "border-[#F59E0B]"
              }`}
            >
              {readbackCard.mode === "confirming" ? (
                <div className="space-y-2.5" lang={activeLangMeta.htmlLang}>
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-xs font-mono uppercase tracking-wider text-[#F59E0B] font-bold">
                      {ui.readbackTitle}
                    </span>
                    <span className="text-[11px] font-mono px-2.5 py-1 rounded-full bg-[#F59E0B]/20 text-[#F59E0B]">
                      {ui.readbackWaiting}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                    <div
                      className={`p-2.5 rounded-lg border ${
                        readbackCard.changedFields?.includes("machine_id")
                          ? "border-[#F59E0B] bg-[#F59E0B]/20"
                          : "border-[var(--hud-border)] bg-[var(--hud-surface-subtle)]"
                      }`}
                    >
                      <div className="text-[10px] font-mono text-[var(--hud-text-muted)]">{ui.readbackMachine}</div>
                      <div className="font-mono font-bold mt-0.5">{readbackCard.machine_id}</div>
                    </div>
                    <div
                      className={`p-2.5 rounded-lg border ${
                        readbackCard.changedFields?.includes("priority")
                          ? "border-[#F59E0B] bg-[#F59E0B]/20"
                          : "border-[var(--hud-border)] bg-[var(--hud-surface-subtle)]"
                      }`}
                    >
                      <div className="text-[10px] font-mono text-[var(--hud-text-muted)]">{ui.readbackPriority}</div>
                      <div className="font-mono font-bold mt-0.5">{readbackCard.priority || "medium"}</div>
                    </div>
                    <div className="col-span-2 p-2.5 rounded-lg border border-[var(--hud-border)] bg-[var(--hud-surface-subtle)]">
                      <div className="text-[10px] font-mono text-[var(--hud-text-muted)]">{ui.readbackFault}</div>
                      <div className="font-medium mt-0.5">{readbackCard.fault_summary}</div>
                    </div>
                    {readbackCard.parts_needed && readbackCard.parts_needed.length > 0 && (
                      <div className="col-span-2 sm:col-span-4 p-2.5 rounded-lg border border-[var(--hud-border)] bg-[var(--hud-surface-subtle)]">
                        <div className="text-[10px] font-mono text-[var(--hud-text-muted)]">{ui.readbackParts}</div>
                        <div className="font-mono mt-0.5">{readbackCard.parts_needed.join(", ")}</div>
                      </div>
                    )}
                  </div>
                  <div className="h-1 rounded-full overflow-hidden bg-white/10">
                    <div className="h-full w-1/2 hud-skeleton" />
                  </div>
                </div>
              ) : (
                /* Perforated Green Ticket on Created / Saved */
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-dashed border-[#22C55E]/60">
                    <div>
                      <span className="text-[11px] font-mono uppercase text-[#22C55E]">
                        CMMS Ticket Confirmed
                      </span>
                      <div className="text-lg font-mono font-bold text-[#22C55E]">
                        {readbackCard.wo_id || readbackCard.debrief_id} created
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {readbackCard.cmms_url && (
                        <a
                          href={readbackCard.cmms_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="hud-btn min-h-[56px] px-4 py-2 rounded-xl border border-[#22C55E]/60 bg-[#22C55E]/15 text-[#22C55E] text-xs font-bold inline-flex items-center gap-1.5"
                        >
                          <ExternalLink className="w-4 h-4 shrink-0" />
                          <span>MaintainX</span>
                        </a>
                      )}
                      {readbackCard.wo_id && (
                        <button
                          type="button"
                          onClick={() => copyWorkOrderId(readbackCard.wo_id!)}
                          className="hud-btn min-h-[56px] px-4 py-2 rounded-xl bg-[#22C55E] text-[#07090D] text-xs font-bold inline-flex items-center gap-1.5"
                        >
                          {copiedId ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                          <span>{copiedId ? "Copied" : "Copy ID"}</span>
                        </button>
                      )}
                      {rxReport && (
                        <button
                          type="button"
                          onClick={() => setRxOpen(true)}
                          className="hud-btn min-h-[56px] px-4 py-2 rounded-xl bg-[#2DD4BF] hover:bg-teal-300 text-[#07090D] text-xs font-bold inline-flex items-center gap-1.5"
                        >
                          <Stethoscope className="w-4 h-4" />
                          <span>Diagnosis Report (Rx) · PDF / Share</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setReadbackCard(null)}
                        aria-label="Close ticket notice"
                        className="min-h-[56px] min-w-[56px] rounded-xl border border-[var(--hud-border)] flex items-center justify-center text-[var(--hud-text-muted)] hover:text-[var(--hud-text)]"
                      >
                        <X className="w-5 h-5" />
                      </button>
                    </div>
                  </div>
                  <div className="text-xs flex flex-wrap items-center justify-between gap-2 font-mono">
                    <span>
                      {readbackCard.machine_id} · {readbackCard.priority}
                    </span>
                    <span className="text-[#22C55E] font-semibold">LOTO ✓</span>
                  </div>
                  <p className="text-sm">{readbackCard.fault_summary}</p>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* LOTO SAFETY LOCK SEQUENCE — Always ABOVE avatar, solid full contrast */}
        <LotoLockSequence
          title={ui.lotoTitle}
          confirmedBanner={ui.lotoConfirmedBanner}
          lockedBanner={ui.lotoLockedBanner}
          activeMachine={activeMachine}
          steps={ui.lotoSteps}
          checklist={lotoChecklist}
          lotoConfirmed={lotoConfirmed}
          lotoJustBurst={lotoJustBurst}
          htmlLang={activeLangMeta.htmlLang}
          onToggle={toggleLotoItem}
        />
      </div>

      {/* Call Focus Sheet Dismiss Backdrop (stays below Safety Priority Layer z-30) */}
      {isCallFocus && focusSheet !== null && (
        <button
          type="button"
          aria-label="Close"
          onClick={() => setFocusSheet(null)}
          className="fixed inset-0 z-[15] bg-black/55 cursor-default"
        />
      )}

      {/* Main Holo-Command 12-Column Grid (switches smoothly to Call Focus Arena during live call) */}
      <div className={isCallFocus ? "space-y-4" : "grid grid-cols-1 lg:grid-cols-12 gap-5 items-start"}>
        {/* 1. HOLO TECHNICIAN AVATAR STAGE (Top Left 7 cols, or Full Width in Call Focus) */}
        <HoloPanel
          as="section"
          tone="cyan"
          edgeGlow
          grid={false}
          className={
            isCallFocus
              ? "w-full flex flex-col justify-between gap-4"
              : "lg:col-span-7 flex flex-col justify-between gap-4"
          }
        >
          <HoloStageBackdrop cameraActive={cameraActive} camStream={camStreamState} />

          <div className="relative z-10 flex flex-col justify-between gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#22D3EE]">
                  Voice Core · {activeMachine}
                </span>
                <h1 className="text-base sm:text-lg font-display font-bold tracking-tight flex items-center gap-2 flex-wrap">
                  <span>Hands-Free Floor Copilot</span>
                  {language === "auto" && detectedAutoLang && (
                    <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-[#22D3EE]/15 border border-[#22D3EE]/45 text-[#22D3EE]">
                      {ui.detectedPrefix}: {getLanguageMeta(detectedAutoLang).englishName}
                    </span>
                  )}
                  {activeLangMeta.tier === "beta" && (
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-[#F59E0B]/15 border border-[#F59E0B]/45 text-[#F59E0B]">
                      {activeLangMeta.betaWarning}
                    </span>
                  )}
                </h1>
              </div>
            </div>

            {/* Centered Holo Technician Avatar + Vertical Latency/Audio Control Column Beside It */}
            <div className="flex flex-col sm:flex-row items-center justify-center gap-4 sm:gap-6 py-1">
              <HoloTechnicianAvatar
                status={orbStatus}
                isThinking={isThinkingActive || analyzingDoc}
                lotoConfirmed={lotoConfirmed}
                shieldPulse={shieldPulse}
                lotoShockwaveKey={lotoShockwaveKey}
                focusMode={isCallFocus}
                bargeInMs={bargeInMs}
                micLevelRef={micLevelRef}
                playerRef={playerRef}
                errorMessage={errorMsg}
                reconnectLabel={reconnectLabel}
                labels={ui}
                onOrbClick={() => {
                  if (connected || connecting) stopSession(true);
                  else void startSession();
                }}
                onRetryMic={() => void retryMic()}
              />

              <LatencyGauge
                lastLatencyMs={lastLatencyMs}
                samplesMs={clientLatencySamples}
                pulseKey={latencyPulseKey}
                rnnoiseOn={rnnoiseOn}
                rnnoiseReady={rnnoiseReady}
                noiseOn={noiseOn}
                rnnoiseTitle={
                  rnnoiseReady === false
                    ? "RNNoise could not load in this browser; using browser noise suppression"
                    : "On-device RNNoise noise suppression"
                }
                factoryNoiseLabel={ui.factoryNoise}
                onToggleRnnoise={toggleRnnoise}
                onToggleNoise={toggleNoiseBed}
              />
            </div>

            {/* Always-Visible Text Input + Quick-Reply Chips (idle, in-call, text mode, focus mode, desktop & mobile) */}
            <div className="pt-3 border-t border-[var(--hud-border)] space-y-2.5 w-full">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  sendTextUtterance(textInput);
                }}
                className="flex items-center gap-2 w-full"
              >
                <input
                  type="text"
                  lang={activeLangMeta.htmlLang}
                  value={textInput}
                  onChange={(e) => setTextInput(e.target.value)}
                  placeholder={ui.typePlaceholder}
                  aria-label={ui.typePlaceholder}
                  className="flex-1 min-w-0 min-h-[56px] px-3.5 py-2 text-[15px] rounded-xl border border-[var(--hud-border-strong)] bg-[var(--hud-input-bg)] placeholder:text-[var(--hud-text-muted)] focus:border-[#22D3EE] focus:outline-none"
                />
                <button
                  type="submit"
                  lang={activeLangMeta.htmlLang}
                  className="hud-btn min-h-[56px] px-5 py-2.5 rounded-xl bg-[#22D3EE] hover:bg-cyan-300 text-[#07090D] text-sm font-bold inline-flex items-center gap-1.5 shrink-0"
                >
                  <Send className="w-4 h-4" />
                  <span>{ui.sendBtn}</span>
                </button>
              </form>

              <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
                {ui.quickChips.map((phrase) => (
                  <button
                    key={phrase}
                    type="button"
                    lang={activeLangMeta.htmlLang}
                    onClick={() => sendTextUtterance(phrase)}
                    className="hud-btn min-h-[56px] px-4 py-2 rounded-full border border-[var(--hud-border)] bg-[var(--hud-chip-bg)] hover:border-[#22D3EE]/60 text-xs whitespace-nowrap shrink-0"
                  >
                    {phrase}
                  </button>
                ))}
              </div>
            </div>

            {/* Call Focus Mode: Live Auto-Fading Captions + Icon-Only Bottom Dock */}
            {isCallFocus && (
              <div className="space-y-3">
                <CallFocusCaptions
                  userLine={captionUserLine}
                  agentLine={captionAgentLine}
                  userLang={captionUserLang}
                  agentLang={captionAgentLang}
                  activityTick={captionActivityTick}
                />

                {/* Icon-only bottom dock: 1-tap vision controls + collapsed panel sheets (all >= 56px) */}
                <div className="flex flex-wrap items-center justify-center gap-2 pt-2 border-t border-[var(--hud-border)]">
                  <button
                    type="button"
                    onClick={() => {
                      void startLiveCamera();
                      setFocusSheet("vision");
                    }}
                    aria-label="Live Camera"
                    title="Live Camera"
                    className={`hud-btn min-h-[56px] min-w-[56px] rounded-2xl border flex items-center justify-center transition-colors ${
                      visionMode === "camera" && cameraActive
                        ? "border-[#22D3EE] bg-[#22D3EE]/18 text-[#22D3EE]"
                        : "border-[var(--hud-border-strong)] bg-[var(--hud-chip-bg)] text-[var(--hud-text-secondary)]"
                    }`}
                  >
                    <Video className="w-5 h-5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => takePhotoInputRef.current?.click()}
                    aria-label={ui.takePhoto}
                    title={ui.takePhoto}
                    className={`hud-btn min-h-[56px] min-w-[56px] rounded-2xl border flex items-center justify-center transition-colors ${
                      visionMode === "photo"
                        ? "border-[#22D3EE] bg-[#22D3EE]/18 text-[#22D3EE]"
                        : "border-[var(--hud-border-strong)] bg-[var(--hud-chip-bg)] text-[var(--hud-text-secondary)]"
                    }`}
                  >
                    <Camera className="w-5 h-5" />
                  </button>

                  <button
                    type="button"
                    disabled={analyzingDoc}
                    onClick={() => uploadPhotoInputRef.current?.click()}
                    aria-label={ui.uploadLabel}
                    title={ui.uploadLabel}
                    className="hud-btn min-h-[56px] min-w-[56px] rounded-2xl border border-[var(--hud-border-strong)] bg-[var(--hud-chip-bg)] text-[var(--hud-text-secondary)] flex items-center justify-center transition-colors"
                  >
                    <ImagePlus className="w-5 h-5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      stopCamera();
                      setVisionMode("simulator");
                      setFocusSheet("vision");
                    }}
                    aria-label="HMI Sim"
                    title="HMI Sim"
                    className={`hud-btn min-h-[56px] min-w-[56px] rounded-2xl border flex items-center justify-center transition-colors ${
                      visionMode === "simulator"
                        ? "border-[#22D3EE] bg-[#22D3EE]/18 text-[#22D3EE]"
                        : "border-[var(--hud-border-strong)] bg-[var(--hud-chip-bg)] text-[var(--hud-text-secondary)]"
                    }`}
                  >
                    <ScanLine className="w-5 h-5" />
                  </button>

                  <button
                    type="button"
                    onClick={sendAlarmFrame}
                    aria-label={ui.sendAlarmFrame}
                    title={ui.sendAlarmFrame}
                    className="hud-btn min-h-[56px] min-w-[56px] rounded-2xl bg-[#22D3EE] hover:bg-cyan-300 text-[#07090D] flex items-center justify-center shadow-[0_0_16px_rgba(34,211,238,0.35)]"
                  >
                    <Send className="w-5 h-5" />
                  </button>

                  <span className="h-8 w-px bg-[var(--hud-border)] mx-1 hidden sm:inline-block" aria-hidden="true" />

                  <button
                    type="button"
                    onClick={() => setFocusSheet((prev) => (prev === "vitals" ? null : "vitals"))}
                    aria-pressed={focusSheet === "vitals"}
                    aria-label="Machine Vitals"
                    title="Machine Vitals"
                    className={`hud-btn min-h-[56px] min-w-[56px] rounded-2xl border flex items-center justify-center transition-colors ${
                      focusSheet === "vitals"
                        ? "border-[#2DD4BF] bg-[#2DD4BF]/18 text-[#2DD4BF]"
                        : "border-[var(--hud-border-strong)] bg-[var(--hud-chip-bg)] text-[var(--hud-text-secondary)]"
                    }`}
                  >
                    <HeartPulse className="w-5 h-5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setFocusSheet((prev) => (prev === "vision" ? null : "vision"))}
                    aria-pressed={focusSheet === "vision"}
                    aria-label="Alarm Screen Vision"
                    title="Alarm Screen Vision"
                    className={`hud-btn min-h-[56px] min-w-[56px] rounded-2xl border flex items-center justify-center transition-colors ${
                      focusSheet === "vision"
                        ? "border-[#22D3EE] bg-[#22D3EE]/18 text-[#22D3EE]"
                        : "border-[var(--hud-border-strong)] bg-[var(--hud-chip-bg)] text-[var(--hud-text-secondary)]"
                    }`}
                  >
                    <Eye className="w-5 h-5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setFocusSheet((prev) => (prev === "transcript" ? null : "transcript"))}
                    aria-pressed={focusSheet === "transcript"}
                    aria-label="Live Transcript & Grounding"
                    title="Live Transcript & Grounding"
                    className={`hud-btn min-h-[56px] min-w-[56px] rounded-2xl border flex items-center justify-center transition-colors ${
                      focusSheet === "transcript"
                        ? "border-[#A78BFA] bg-[#A78BFA]/18 text-[#A78BFA]"
                        : "border-[var(--hud-border-strong)] bg-[var(--hud-chip-bg)] text-[var(--hud-text-secondary)]"
                    }`}
                  >
                    <MessageSquare className="w-5 h-5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setFocusSheet((prev) => (prev === "tools" ? null : "tools"))}
                    aria-pressed={focusSheet === "tools"}
                    aria-label="Tool Activity Timeline"
                    title="Tool Activity Timeline"
                    className={`hud-btn min-h-[56px] min-w-[56px] rounded-2xl border flex items-center justify-center transition-colors ${
                      focusSheet === "tools"
                        ? "border-[#22C55E] bg-[#22C55E]/18 text-[#22C55E]"
                        : "border-[var(--hud-border-strong)] bg-[var(--hud-chip-bg)] text-[var(--hud-text-secondary)]"
                    }`}
                  >
                    <Package className="w-5 h-5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setFocusSheet((prev) => (prev === "stage" ? null : "stage"))}
                    aria-pressed={focusSheet === "stage"}
                    aria-label="Diagnostic Workflow Stage"
                    title="Diagnostic Workflow Stage"
                    className={`hud-btn min-h-[56px] min-w-[56px] rounded-2xl border flex items-center justify-center transition-colors ${
                      focusSheet === "stage"
                        ? "border-[#22D3EE] bg-[#22D3EE]/18 text-[#22D3EE]"
                        : "border-[var(--hud-border-strong)] bg-[var(--hud-chip-bg)] text-[var(--hud-text-secondary)]"
                    }`}
                  >
                    <Activity className="w-5 h-5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </HoloPanel>

        {/* 2. ALARM SCREEN VISION (Top Right 5 cols — Always mounted so canvas/video refs work in Call Focus) */}
        <HoloPanel
          as="section"
          tone="cyan"
          className={
            isCallFocus
              ? focusSheet === "vision"
                ? `${sheetOverlayClass} space-y-3.5`
                : "hidden"
              : "lg:col-span-5 space-y-3.5"
          }
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ScanLine className="w-4 h-4 text-[#22D3EE]" />
              <h2 className="text-base font-display font-bold">Alarm Screen Vision</h2>
            </div>

            {isCallFocus && focusSheet === "vision" && (
              <button
                type="button"
                onClick={() => setFocusSheet(null)}
                aria-label="Close"
                className="min-h-[56px] min-w-[56px] rounded-xl border border-[var(--hud-border)] flex items-center justify-center text-[var(--hud-text-muted)] hover:text-[var(--hud-text)]"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>

          {/* Even 2x2 Segmented Control: HMI Sim / Live Camera / Take photo / Upload */}
          <div className="grid grid-cols-2 gap-1.5 p-1.5 rounded-2xl border border-[var(--hud-border)] bg-[var(--hud-surface-subtle)]">
            <button
              type="button"
              onClick={() => {
                stopCamera();
                setVisionMode("simulator");
              }}
              className={`hud-btn min-h-[56px] px-3 py-2 text-xs font-semibold rounded-xl inline-flex items-center justify-center gap-1.5 transition-colors ${
                visionMode === "simulator"
                  ? "bg-[#22D3EE] text-[#07090D] font-bold shadow-[0_0_14px_rgba(34,211,238,0.3)]"
                  : "text-[var(--hud-text-muted)] hover:text-[var(--hud-text)] hover:bg-white/5"
              }`}
            >
              <ScanLine className="w-4 h-4 shrink-0" />
              <span>HMI Sim</span>
            </button>
            <button
              type="button"
              onClick={() => void startLiveCamera()}
              className={`hud-btn min-h-[56px] px-3 py-2 text-xs font-semibold rounded-xl inline-flex items-center justify-center gap-1.5 transition-colors ${
                visionMode === "camera"
                  ? "bg-[#22D3EE] text-[#07090D] font-bold shadow-[0_0_14px_rgba(34,211,238,0.3)]"
                  : "text-[var(--hud-text-muted)] hover:text-[var(--hud-text)] hover:bg-white/5"
              }`}
            >
              <Video className="w-4 h-4 shrink-0" />
              <span>Live Camera</span>
            </button>
            <button
              type="button"
              onClick={() => takePhotoInputRef.current?.click()}
              className={`hud-btn min-h-[56px] px-3 py-2 text-xs font-semibold rounded-xl inline-flex items-center justify-center gap-1.5 transition-colors ${
                visionMode === "photo"
                  ? "bg-[#22D3EE] text-[#07090D] font-bold shadow-[0_0_14px_rgba(34,211,238,0.3)]"
                  : "text-[var(--hud-text-muted)] hover:text-[var(--hud-text)] hover:bg-white/5"
              }`}
            >
              <Camera className="w-4 h-4 shrink-0" />
              <span lang={activeLangMeta.htmlLang}>{ui.takePhoto}</span>
            </button>
            <button
              type="button"
              disabled={analyzingDoc}
              onClick={() => uploadPhotoInputRef.current?.click()}
              className="hud-btn min-h-[56px] px-3 py-2 text-xs font-semibold rounded-xl text-[var(--hud-text-muted)] hover:text-[var(--hud-text)] hover:bg-white/5 inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
            >
              <ImagePlus className="w-4 h-4 shrink-0" />
              <span lang={activeLangMeta.htmlLang}>
                {analyzingDoc ? "Analysing…" : ui.uploadLabel}
              </span>
            </button>
          </div>

          {visionMode === "simulator" && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {(Object.keys(ALARM_PRESETS) as AlarmPresetKey[]).map((key) => {
                const active = selectedPreset === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setSelectedPreset(key)}
                    className={`hud-btn min-h-[56px] px-3 py-2 text-xs font-mono rounded-xl border transition-all text-center ${
                      active
                        ? "border-[#22D3EE] bg-[#22D3EE]/15 text-[#22D3EE] shadow-[0_0_14px_rgba(34,211,238,0.28)] font-semibold"
                        : "border-[var(--hud-border)] bg-[var(--hud-chip-bg)] text-[var(--hud-text-muted)]"
                    }`}
                  >
                    {ALARM_PRESETS[key].machine} · {ALARM_PRESETS[key].alarm}
                  </button>
                );
              })}
            </div>
          )}

          {visionMode === "camera" && cameraActive && (
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-mono text-[var(--hud-text-muted)]">
                Live camera ready · snapshot or 10s stream
              </span>
              <button
                type="button"
                onClick={toggleContinuousCamera}
                className={`hud-btn min-h-[56px] px-3.5 py-2 rounded-xl border font-mono text-xs inline-flex items-center gap-1.5 ${
                  continuousCam
                    ? "border-[#EF4444] bg-[#EF4444]/15 text-[#EF4444]"
                    : "border-[var(--hud-border)] bg-[var(--hud-chip-bg)] text-[var(--hud-text-secondary)]"
                }`}
              >
                <Radio className="w-4 h-4" />
                <span>{continuousCam ? "Stop 1fps stream" : "Stream 1fps (10s)"}</span>
              </button>
            </div>
          )}

          {/* Scanner Viewport (also accepts desktop drag-and-drop image) */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOverVision(true);
            }}
            onDragLeave={() => setDragOverVision(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOverVision(false);
              const file = e.dataTransfer.files?.[0];
              if (file) void processUploadedFile(file);
            }}
            className={`relative rounded-2xl overflow-hidden bg-[#05080F] border transition-colors ${
              dragOverVision ? "border-[#22D3EE] ring-2 ring-[#22D3EE]/40" : "border-[var(--hud-border)]"
            }`}
          >
            {visionMode === "photo" && photoPreviewUrl ? (
              <div className="aspect-video flex items-center justify-center bg-black relative">
                <img
                  src={photoPreviewUrl}
                  alt="Uploaded machine alarm preview"
                  className="w-full h-full object-contain"
                />
              </div>
            ) : visionMode === "simulator" ? (
              <canvas ref={simCanvasRef} width={640} height={240} className="w-full block" />
            ) : (
              <div className="aspect-video flex items-center justify-center">
                <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
                {!cameraActive && (
                  <span className="text-xs font-mono text-slate-400">Starting camera…</span>
                )}
              </div>
            )}

            {/* Scanner Corner Brackets */}
            <span
              className={`absolute top-2.5 left-2.5 w-4 h-4 border-t-2 border-l-2 transition-colors pointer-events-none ${
                frameSentFlash ? "border-[#22D3EE] scale-110" : "border-[#22D3EE]/60"
              }`}
            />
            <span
              className={`absolute top-2.5 right-2.5 w-4 h-4 border-t-2 border-r-2 transition-colors pointer-events-none ${
                frameSentFlash ? "border-[#22D3EE] scale-110" : "border-[#22D3EE]/60"
              }`}
            />
            <span
              className={`absolute bottom-2.5 left-2.5 w-4 h-4 border-b-2 border-l-2 transition-colors pointer-events-none ${
                frameSentFlash ? "border-[#22D3EE] scale-110" : "border-[#22D3EE]/60"
              }`}
            />
            <span
              className={`absolute bottom-2.5 right-2.5 w-4 h-4 border-b-2 border-r-2 transition-colors pointer-events-none ${
                frameSentFlash ? "border-[#22D3EE] scale-110" : "border-[#22D3EE]/60"
              }`}
            />

            {/* Moving Horizontal Scanline */}
            <div className="scanline-beam" />

            <div className="absolute top-3 right-4 px-2 py-0.5 rounded bg-black/70 border border-[#22D3EE]/40 text-[10px] font-mono text-[#22D3EE]">
              {frameSentFlash
                ? "Photo sent · 1024px · JPEG"
                : dragOverVision
                ? "DROP IMAGE HERE"
                : visionMode === "photo"
                ? "PHOTO READY"
                : "SCANNING · DROP/PASTE"}
            </div>
          </div>

          <button
            type="button"
            onClick={sendAlarmFrame}
            className="hud-btn w-full min-h-[56px] px-4 py-3 rounded-xl bg-[#22D3EE] hover:bg-cyan-300 text-[#07090D] text-sm font-bold flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(34,211,238,0.28)]"
          >
            {visionMode === "photo" ? (
              <ImageIcon className="w-4 h-4" />
            ) : (
              <Camera className="w-4 h-4" />
            )}
            <span lang={activeLangMeta.htmlLang}>
              {frameSentFlash
                ? "Sent · 1024px · JPEG"
                : visionMode === "photo"
                ? "Resend photo to agent"
                : ui.sendAlarmFrame}
            </span>
          </button>
        </HoloPanel>

        {/* 3. LOWER LEFT STACK (5 cols): Machine Vitals + Diagnostic Workflow Stage + Parts/Machine Cards + Live Metrics */}
        <div className={isCallFocus ? "contents" : "lg:col-span-5 space-y-5"}>
          {/* 3A. MACHINE VITALS MONITOR */}
          <div
            className={
              isCallFocus
                ? focusSheet === "vitals"
                  ? `${sheetOverlayClass} space-y-3`
                  : "hidden"
                : ""
            }
          >
            {isCallFocus && focusSheet === "vitals" && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setFocusSheet(null)}
                  aria-label="Close"
                  className="min-h-[56px] min-w-[56px] rounded-xl border border-[var(--hud-border)] flex items-center justify-center text-[var(--hud-text-muted)] hover:text-[var(--hud-text)]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            )}
            <MachineVitalsCard
              machineId={activeMachine}
              machineName={activeMachineMeta.name}
              bay={activeMachineMeta.bay}
              triage={triageLevel}
              alarmLabel={resolvedAlarm ? `ALARM ${resolvedAlarm}` : null}
              sourceLabel={vitalsSourceLabel}
              vitals={machineVitals}
            />
          </div>

          {/* 3B. DIAGNOSTIC WORKFLOW STAGE */}
          <HoloPanel
            as="section"
            tone="cyan"
            className={
              isCallFocus
                ? focusSheet === "stage"
                  ? `${sheetOverlayClass} space-y-3.5`
                  : "hidden"
                : "space-y-3.5"
            }
          >
            {isCallFocus && focusSheet === "stage" && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setFocusSheet(null)}
                  aria-label="Close"
                  className="min-h-[56px] min-w-[56px] rounded-xl border border-[var(--hud-border)] flex items-center justify-center text-[var(--hud-text-muted)] hover:text-[var(--hud-text)]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            )}
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-mono uppercase tracking-[0.14em] text-[#22D3EE]">
                Diagnostic Workflow Stage
              </span>
              {escalatedOverlay && (
                <span className="px-2.5 py-1 rounded-full bg-[#EF4444]/20 border border-[#EF4444]/60 text-[#EF4444] text-[11px] font-mono font-bold">
                  ESCALATE OVERLAY
                </span>
              )}
            </div>

            {/* Glowing Horizontal Rail */}
            <div className="relative pt-1 pb-2">
              <div className="absolute left-6 right-6 top-5 h-[2px] bg-white/10 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-[#22C55E] via-[#22D3EE] to-[#A78BFA] transition-all duration-500"
                  style={{ width: `${(activeStageIdx / (stages.length - 1)) * 100}%` }}
                />
              </div>

              <div className="relative grid grid-cols-4 gap-1">
                {stages.map((st, idx) => {
                  const isDone = idx < activeStageIdx;
                  const isCurrent = idx === activeStageIdx;
                  const nodeLocked = !lotoConfirmed && (st === "FIX" || st === "CLOSEOUT");
                  return (
                    <div key={st} className="flex flex-col items-center text-center">
                      <div className="relative">
                        <div
                          className={`w-8 h-8 rounded-full border-2 flex items-center justify-center text-xs font-mono font-bold transition-all ${
                            isDone
                              ? "bg-[#22C55E] border-[#22C55E] text-[#07090D]"
                              : isCurrent
                              ? "bg-[#0D1117] border-[#22D3EE] text-[#22D3EE] shadow-[0_0_16px_rgba(34,211,238,0.55)]"
                              : "bg-[var(--hud-bg-elevated)] border-[var(--hud-border-strong)] text-[var(--hud-text-muted)]"
                          }`}
                        >
                          {isDone ? (
                            <Check className="w-4 h-4 stroke-[2.5]" />
                          ) : nodeLocked ? (
                            <Lock className="w-3.5 h-3.5 text-[#F59E0B]" />
                          ) : (
                            idx + 1
                          )}
                        </div>
                        {isCurrent && !escalatedOverlay && (
                          <span className="absolute -inset-1 rounded-full border border-[#22D3EE]/60 animate-ping pointer-events-none" />
                        )}
                        {isCurrent && escalatedOverlay && (
                          <span className="absolute -top-1.5 -right-2 px-1 py-0.2 rounded bg-[#EF4444] text-white text-[9px] font-mono font-bold">
                            ESC
                          </span>
                        )}
                      </div>
                      <span
                        className={`mt-1.5 text-[10px] sm:text-[11px] font-mono tracking-tight ${
                          isCurrent
                            ? "text-[#22D3EE] font-bold"
                            : isDone
                            ? "text-[#22C55E]"
                            : "text-[var(--hud-text-muted)]"
                        }`}
                      >
                        {st}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Glove-friendly manual stage selector buttons (even 2x2 grid, >= 56px) */}
            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[var(--hud-border)]">
              {stages.map((st) => {
                const stageLocked =
                  !lotoConfirmed && (st === "FIX" || st === "CLOSEOUT" || st === "DEBRIEF");
                return (
                  <button
                    key={st}
                    type="button"
                    disabled={stageLocked}
                    title={
                      stageLocked
                        ? "Complete LOTO first (E-stop, isolator OFF, lock & tag)"
                        : undefined
                    }
                    onClick={() => {
                      if (stageLocked) return;
                      setStage(st);
                      setEscalatedOverlay(false);
                      if (wsRef.current?.readyState === WebSocket.OPEN) {
                        wsRef.current.send(JSON.stringify({ type: "stage_request", stage: st }));
                      }
                    }}
                    className={`hud-btn min-h-[56px] px-3 py-2 rounded-xl text-xs font-mono border transition-colors inline-flex items-center justify-center gap-1.5 ${
                      stageLocked
                        ? "opacity-50 cursor-not-allowed border-[var(--hud-border)] bg-[var(--hud-surface-subtle)] text-[var(--hud-text-muted)]"
                        : stage === st
                        ? "border-[#22D3EE]/70 bg-[#22D3EE]/15 text-[#22D3EE] font-semibold"
                        : "border-[var(--hud-border)] bg-[var(--hud-chip-bg)] text-[var(--hud-text-muted)] hover:text-[var(--hud-text)]"
                    }`}
                  >
                    {stageLocked && <Lock className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" />}
                    <span>{st}</span>
                  </button>
                );
              })}
            </div>
          </HoloPanel>

          {/* 3C. PARTS & MACHINE / WORK ORDER CARDS */}
          {!isCallFocus && (
            <HoloFloatingCards
              activeMachine={activeMachine}
              lotoConfirmed={lotoConfirmed}
              lotoConfirmedLabel={ui.lotoConfirmedBanner}
              lotoLockedLabel={ui.lotoLockedBanner}
              partsLabel={ui.readbackParts}
              machineLabel={ui.readbackMachine}
              priorityLabel={ui.readbackPriority}
              readbackCard={readbackCard}
              latestPartEvent={latestPartEvent}
              matchedPart={matchedPart}
              latestWoEvent={latestWoEvent}
            />
          )}

          {/* 3D. LIVE METRICS STRIP */}
          {!isCallFocus && (
            <section className="grid grid-cols-2 gap-3.5">
              <HoloStat
                compact
                label="REPLY LATENCY"
                value={
                  <span className={latencyColor}>
                    {lastLatencyMs !== null ? `${lastLatencyMs} ms` : "—"}
                  </span>
                }
                sublabel={`p50 ${p50LatencyMs !== null ? `${p50LatencyMs} ms` : "—"}`}
                badge={<SparklineSvg values={latencyHistory} color={sparkStroke} />}
                tone="cyan"
              />

              <HoloStat
                compact
                label="COST THIS CALL"
                value={`₹${tokens ? tokens.costInr.toFixed(2) : "0.00"}`}
                sublabel={tokens ? `${tokens.totalTokens} tok` : "0 tok"}
                tone="cyan"
              />

              <HoloStat
                compact
                label="ACTIVE STAGE"
                value={
                  <span className="text-base">
                    {stage}
                    {escalatedOverlay ? " · ESC" : ""}
                  </span>
                }
                sublabel={`Machine ${activeMachine}`}
                tone="neutral"
              />

              <HoloStat
                compact
                label="LOTO GATE"
                value={
                  <span className="text-base">
                    {lotoConfirmed ? "CONFIRMED" : "LOCKED"}
                  </span>
                }
                sublabel={activeMachine}
                tone={lotoConfirmed ? "emerald" : "amber"}
              />
            </section>
          )}
        </div>

        {/* 4. LOWER RIGHT STACK (7 cols): Live Transcript & Grounding + Tool Activity Timeline */}
        <div className={isCallFocus ? "contents" : "lg:col-span-7 space-y-5"}>
          {/* 4A. LIVE TRANSCRIPT + GROUNDING + DOCKED INPUT */}
          <HoloPanel
            as="section"
            tone="cyan"
            className={
              isCallFocus
                ? focusSheet === "transcript"
                  ? `${sheetOverlayClass} flex flex-col gap-3.5`
                  : "hidden"
                : "flex flex-col gap-3.5"
            }
          >
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h2 className="text-base font-display font-bold">Live Transcript & Grounding</h2>
              {isCallFocus && focusSheet === "transcript" && (
                <button
                  type="button"
                  onClick={() => setFocusSheet(null)}
                  aria-label="Close"
                  className="min-h-[56px] min-w-[56px] rounded-xl border border-[var(--hud-border)] flex items-center justify-center text-[var(--hud-text-muted)] hover:text-[var(--hud-text)]"
                >
                  <X className="w-5 h-5" />
                </button>
              )}
              <div className="flex items-center gap-2 flex-wrap">
                {rxReport && (
                  <button
                    type="button"
                    onClick={() => setRxOpen(true)}
                    className="min-h-[56px] px-3.5 py-2 rounded-full bg-[#2DD4BF]/18 border border-[#2DD4BF]/55 text-[var(--vital-teal)] text-xs font-mono font-semibold inline-flex items-center gap-1.5"
                  >
                    <Stethoscope className="w-4 h-4" />
                    <span>Diagnosis Report (Rx)</span>
                  </button>
                )}
                {citations.length > 0 && (
                  <button
                    type="button"
                    onClick={() => void openCitationDrawer(citations[0])}
                    className="min-h-[56px] px-3.5 py-2 rounded-full bg-[#22D3EE]/15 border border-[#22D3EE]/45 text-[#22D3EE] text-xs font-mono inline-flex items-center gap-1.5"
                  >
                    <BookOpen className="w-4 h-4" />
                    <span>
                      {citations[0].doc_id} · p.{citations[0].page}
                    </span>
                  </button>
                )}
              </div>
            </div>

            {/* Scrolling Conversation Feed */}
            <div
              ref={transcriptContainerRef}
              aria-live="polite"
              className="h-[340px] sm:h-[400px] overflow-y-auto thin-scrollbar space-y-3 pr-1"
            >
              {transcript.length === 0 && !partialUser && !partialAgent ? (
                <div className="h-full flex flex-col items-center justify-center text-center px-4">
                  <svg viewBox="0 0 180 72" className="w-40 h-16 mb-3 opacity-80" aria-hidden="true">
                    <path
                      d="M12 36h26l8-18 10 36 10-24 6 6h22"
                      fill="none"
                      stroke="#22D3EE"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <rect
                      x="110"
                      y="18"
                      width="56"
                      height="36"
                      rx="8"
                      fill="none"
                      stroke="#A78BFA"
                      strokeWidth="1.75"
                      strokeDasharray="4 3"
                    />
                    <line x1="120" y1="31" x2="154" y2="31" stroke="#A78BFA" strokeWidth="2" strokeLinecap="round" />
                    <line x1="120" y1="41" x2="144" y2="41" stroke="#22D3EE" strokeWidth="2" strokeLinecap="round" />
                  </svg>
                  <p lang={activeLangMeta.htmlLang} className="text-sm font-semibold">{ui.readyFloor}</p>
                  <p lang={activeLangMeta.htmlLang} className="text-xs text-[var(--hud-text-muted)] mt-1 max-w-xs">
                    &quot;{ui.quickChips[0]}&quot;
                  </p>
                </div>
              ) : (
                <>
                  {transcript.map((entry) => {
                    if (entry.role === "system") {
                      const isAmber = entry.variant === "amber";
                      return (
                        <div key={entry.id} className="flex justify-center">
                          <span
                            className={`px-3 py-1 rounded-full border text-[11px] font-mono inline-flex items-center gap-1.5 ${
                              isAmber
                                ? "border-[#F59E0B]/60 bg-[#F59E0B]/15 text-[#F59E0B] font-semibold"
                                : "border-[var(--hud-border)] bg-[var(--hud-chip-bg)] text-[var(--hud-text-secondary)]"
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
                            className="w-7 h-7 rounded-full shrink-0 mt-1 border border-[#22D3EE]/60 bg-[#22D3EE]/15 flex items-center justify-center"
                            aria-hidden="true"
                          >
                            <span className="w-2.5 h-2.5 rounded-full bg-[#22D3EE]" />
                          </div>
                        )}
                        <div
                          className={`max-w-[88%] rounded-2xl border px-3.5 py-2.5 text-[15px] leading-relaxed ${
                            isUser
                              ? "border-[#A78BFA]/45 bg-[#A78BFA]/12 rounded-tr-sm"
                              : "border-[#22D3EE]/40 bg-[#22D3EE]/10 rounded-tl-sm"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-3 text-[11px] font-mono text-[var(--hud-text-muted)] mb-1">
                            <span className={isUser ? "text-[#A78BFA]" : "text-[#22D3EE]"}>
                              {isUser ? "Technician" : "Machine Doctor"}
                            </span>
                            <span>{entry.timestamp}</span>
                          </div>
                          <p lang={getLanguageMeta(entry.lang || effectiveLang).htmlLang} className="whitespace-pre-wrap flex items-center gap-1.5">
                            {entry.icon === "camera" && <Camera className="w-3.5 h-3.5 shrink-0 text-[#A78BFA]" />}
                            {entry.icon === "doc" && <FileText className="w-3.5 h-3.5 shrink-0 text-[#22D3EE]" />}
                            <span>{entry.text}</span>
                          </p>
                          {entry.imageUrl && (
                            <img
                              src={entry.imageUrl}
                              alt="Machine photo sent to Machine Doctor"
                              className="mt-2 rounded-xl max-h-36 w-auto border border-white/15 object-cover"
                            />
                          )}

                          {entry.citations && entry.citations.length > 0 && (
                            <div className="mt-2 pt-2 border-t border-white/10 flex flex-wrap gap-1.5">
                              {entry.citations.map((c, idx) => (
                                <button
                                  key={`${c.doc_id}-${c.page}-${idx}`}
                                  type="button"
                                  onClick={() => void openCitationDrawer(c)}
                                  className="min-h-[56px] px-3.5 py-2 rounded-full bg-[#22D3EE]/15 hover:bg-[#22D3EE]/25 border border-[#22D3EE]/45 text-xs font-mono text-[#22D3EE] transition-colors inline-flex items-center gap-1.5"
                                >
                                  <BookOpen className="w-3.5 h-3.5 shrink-0" />
                                  <span>{c.doc_id} · p.{c.page}</span>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}

                  {partialUser && (
                    <div className="flex justify-end">
                      <div
                        lang={getLanguageMeta(detectUnicodeLanguage(partialUser) || effectiveLang).htmlLang}
                        className="max-w-[85%] rounded-2xl border border-dashed border-[#A78BFA]/55 bg-[#A78BFA]/10 px-3.5 py-2.5 text-sm"
                      >
                        <span className="text-[11px] font-mono text-[#A78BFA] block mb-0.5">
                          Technician (live…)
                        </span>
                        {partialUser}
                        <span className="inline-block w-1.5 h-3.5 ml-1 bg-[#A78BFA] animate-pulse align-middle" />
                      </div>
                    </div>
                  )}

                  {partialAgent && (
                    <div className="flex justify-start gap-2.5">
                      <div className="w-7 h-7 rounded-full shrink-0 mt-1 border border-[#22D3EE]/60 bg-[#22D3EE]/15 flex items-center justify-center">
                        <span className="w-2.5 h-2.5 rounded-full bg-[#22D3EE] animate-pulse" />
                      </div>
                      <div
                        lang={getLanguageMeta(detectUnicodeLanguage(partialAgent) || effectiveLang).htmlLang}
                        className="max-w-[85%] rounded-2xl border border-dashed border-[#22D3EE]/55 bg-[#22D3EE]/10 px-3.5 py-2.5 text-sm"
                      >
                        <span className="text-[11px] font-mono text-[#22D3EE] block mb-0.5">
                          Machine Doctor (speaking…)
                        </span>
                        {partialAgent}
                        <span className="inline-block w-1.5 h-3.5 ml-1 bg-[#22D3EE] animate-pulse align-middle" />
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </HoloPanel>

          {/* 4B. TOOL ACTIVITY TIMELINE */}
          <HoloPanel
            as="section"
            tone="cyan"
            className={
              isCallFocus
                ? focusSheet === "tools"
                  ? `${sheetOverlayClass} space-y-3`
                  : "hidden"
                : "space-y-3"
            }
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-display font-bold">Tool Activity Timeline</h2>
              <div className="flex items-center gap-2">
                <span className="text-xs font-mono text-[var(--hud-text-muted)]">
                  {recentTools.length} calls
                </span>
                {isCallFocus && focusSheet === "tools" && (
                  <button
                    type="button"
                    onClick={() => setFocusSheet(null)}
                    aria-label="Close"
                    className="min-h-[56px] min-w-[56px] rounded-xl border border-[var(--hud-border)] flex items-center justify-center text-[var(--hud-text-muted)] hover:text-[var(--hud-text)]"
                  >
                    <X className="w-5 h-5" />
                  </button>
                )}
              </div>
            </div>

            {recentTools.length === 0 ? (
              <div className="py-5 text-xs text-[var(--hud-text-muted)] leading-relaxed">
                Live calls to manuals, spare-parts stock, CMMS work orders, and debrief memory stream
                here with latency.
              </div>
            ) : (
              <div className="relative pl-5 space-y-3 before:content-[''] before:absolute before:left-[9px] before:top-2 before:bottom-2 before:w-[1px] before:bg-[var(--hud-border)]">
                <AnimatePresence initial={false}>
                  {recentTools.map((evt) => {
                    const ToolIcon = evt.tool.includes("manual")
                      ? BookOpen
                      : evt.tool.includes("parts")
                      ? Package
                      : evt.tool.includes("work_order")
                      ? ClipboardCheck
                      : Mic;
                    const dotColor =
                      evt.status === "ok"
                        ? "bg-[#22C55E]"
                        : evt.status === "refused"
                        ? "bg-[#EF4444]"
                        : "bg-[#F59E0B]";

                    return (
                      <motion.div
                        key={evt.id}
                        initial={{ opacity: 0, y: -10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ type: "spring", stiffness: 280, damping: 24 }}
                        className="relative rounded-xl border border-[var(--hud-border)] bg-[var(--hud-surface-subtle)] p-3 text-xs"
                      >
                        <span
                          className={`absolute -left-[16px] top-3.5 w-2.5 h-2.5 rounded-full ${dotColor}`}
                        />
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-semibold inline-flex items-center gap-1.5">
                            <ToolIcon className="w-3.5 h-3.5 text-[#22D3EE]" />
                            <span>{evt.tool}</span>
                          </span>
                          <span className="font-mono px-2 py-0.5 rounded-full bg-white/5 border border-[var(--hud-border)] tabular-nums">
                            {evt.latency_ms} ms
                          </span>
                        </div>
                        <p className="mt-1 text-[var(--hud-text-secondary)]">{evt.summary}</p>
                      </motion.div>
                    );
                  })}
                </AnimatePresence>
              </div>
            )}
          </HoloPanel>
        </div>
      </div>

      {/* Manual Citation Side Sheet */}
      <AnimatePresence>
        {citationDrawer && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex justify-end"
            onClick={() => setCitationDrawer(null)}
          >
            <motion.aside
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "spring", stiffness: 280, damping: 28 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md h-full bg-[var(--hud-bg-elevated)] border-l border-[var(--hud-border-strong)] p-6 overflow-y-auto flex flex-col gap-4"
            >
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--hud-border)]">
                <div>
                  <span className="text-[11px] font-mono uppercase text-[#22D3EE]">
                    {citationDrawer.source === "debrief" ? "Technician Note" : "OEM Manual Grounding"}
                  </span>
                  <h3 className="text-lg font-bold font-mono">
                    {citationDrawer.doc_id} · page {citationDrawer.page}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setCitationDrawer(null)}
                  aria-label="Close manual sheet"
                  className="min-h-[56px] min-w-[56px] rounded-xl border border-[var(--hud-border)] flex items-center justify-center"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {citationDrawer.loading ? (
                <div className="space-y-2">
                  <div className="h-4 rounded hud-skeleton" />
                  <div className="h-4 rounded hud-skeleton w-5/6" />
                  <div className="h-4 rounded hud-skeleton w-4/6" />
                </div>
              ) : (
                <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-[var(--hud-text-secondary)]">
                  {citationDrawer.text}
                </pre>
              )}
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Printable Diagnosis Report ("Rx") Modal (D4) */}
      <DiagnosisReportModal
        open={rxOpen}
        report={rxReport}
        onClose={() => setRxOpen(false)}
        onToast={onToast}
      />
    </div>
  );
};
