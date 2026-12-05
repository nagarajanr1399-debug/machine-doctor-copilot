import React, { useCallback, useEffect, useRef, useState } from "react";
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
  inspectVideoBlob,
  isVideoFile,
  resolveVideoMimeType,
  uploadVideoWithProgress,
} from "../lib/videoUpload";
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
import { Phone } from "lucide-react";
import { DiagnosisReportData, DiagnosisReportModal } from "./DiagnosisReportModal";
import { TriageLevel, VitalItem } from "./MachineVitalsCard";
import { Pill, Sheet, VisionSheet } from "./calm";
import {
  CallBottomDock,
  CallCaptions,
  CameraPiP,
  DoctorAvatar,
  DoctorAvatarState,
  LatestMediaFinding,
  MediaAnalyzeResponse,
  PictureCards,
  SafetyPictogramRail,
  SettingsSheet,
  VideoCaptureSheet,
} from "./call";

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
  onLiveAlarmChange?: (machineId: string, alarmLabel: string | null) => void;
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
  onLiveAlarmChange,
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
    "settings" | "vision" | "video" | "transcript" | null
  >(null);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [micMuted, setMicMuted] = useState(false);
  const micMutedRef = useRef(false);
  const [latestMedia, setLatestMedia] = useState<LatestMediaFinding | null>(null);
  const [analyzingMedia, setAnalyzingMedia] = useState(false);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const micRecoveringRef = useRef(false);
  const preferTextOnlyRef = useRef(false);
  const lastCodeOverrideRef = useRef<string | undefined>(undefined);
  const textInputRef = useRef<HTMLInputElement | null>(null);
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

  const releaseWakeLock = useCallback(() => {
    const wl = wakeLockRef.current;
    wakeLockRef.current = null;
    if (wl) {
      void wl.release().catch(() => undefined);
    }
  }, []);

  const acquireWakeLock = useCallback(async () => {
    try {
      const nav = navigator as Navigator & {
        wakeLock?: { request: (type: "screen") => Promise<{ release: () => Promise<void> }> };
      };
      if (!nav.wakeLock?.request) return;
      if (wakeLockRef.current) return;
      wakeLockRef.current = await nav.wakeLock.request("screen");
    } catch {
      // WakeLock unsupported or denied (non-fatal)
    }
  }, []);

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
      releaseWakeLock();
      teardownAttempt();
      pendingTextQueueRef.current = [];
      pendingPhotoQueueRef.current = [];
      pendingDocQueueRef.current = [];
      setConnected(false);
      setConnecting(false);
      setTextOnlyMode(false);
      setIsAiSpeaking(false);
      setMicMuted(false);
      micMutedRef.current = false;
      setFocusSheet(null);
      onSessionStateChange?.(false);
    },
    [onSessionStateChange, releaseWakeLock, teardownAttempt]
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
  // Includes MediaStreamTrack 'ended' & 'mute' listeners for automatic mic recovery (Phase 4)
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

      const scheduleMicRecovery = (reason: string) => {
        if (manualStopRef.current || micRecoveringRef.current) return;
        if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
        micRecoveringRef.current = true;
        console.warn(`[mic] ${reason} — re-acquiring microphone chain`);
        onToast({
          tone: "warning",
          title: "Reconnecting mic…",
          detail: reason,
        });
        cleanupAudioInput();
        window.setTimeout(() => {
          if (manualStopRef.current || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
            micRecoveringRef.current = false;
            return;
          }
          try {
            const freshCtx = new AudioContext({ sampleRate: MIC_SAMPLE_RATE });
            inputAudioCtxRef.current = freshCtx;
            if (freshCtx.state === "suspended") void freshCtx.resume();
            void attachMicrophoneWorklet(freshCtx)
              .then(() => {
                onToast({ tone: "success", title: "Microphone restored" });
              })
              .catch((err) => {
                console.warn("[mic] auto-recovery failed:", err);
                cleanupAudioInput();
                setTextOnlyMode(true);
                setWarningMsg("Mic lost — text mode active. Tap Mic to retry.");
              })
              .finally(() => {
                micRecoveringRef.current = false;
              });
          } catch {
            micRecoveringRef.current = false;
          }
        }, 450);
      };

      stream.getAudioTracks().forEach((track) => {
        let muteTimer: number | null = null;
        track.onended = () => {
          if (muteTimer) window.clearTimeout(muteTimer);
          scheduleMicRecovery("Mic track ended");
        };
        track.onmute = () => {
          if (muteTimer) window.clearTimeout(muteTimer);
          muteTimer = window.setTimeout(() => {
            if (track.muted && track.readyState === "live" && !micMutedRef.current) {
              scheduleMicRecovery("Mic track muted by OS");
            }
          }, 2500);
        };
        track.onunmute = () => {
          if (muteTimer) {
            window.clearTimeout(muteTimer);
            muteTimer = null;
          }
        };
      });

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
        if (micMutedRef.current) {
          micLevelRef.current = 0;
          return;
        }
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
    [cleanupAudioInput, onToast, sendAudioConditions]
  );

  // Resume suspended AudioContexts & re-acquire WakeLock on visibilitychange / pageshow / tap (Phase 4)
  useEffect(() => {
    const resumeAudioContexts = () => {
      if (inputAudioCtxRef.current && inputAudioCtxRef.current.state === "suspended") {
        void inputAudioCtxRef.current.resume().catch(() => undefined);
      }
      if (playerRef.current && (connected || connecting)) {
        playerRef.current.prepareInUserGesture();
      }
      if (document.visibilityState === "visible" && (connected || connecting)) {
        void acquireWakeLock();
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        resumeAudioContexts();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pageshow", resumeAudioContexts);
    window.addEventListener("pointerdown", resumeAudioContexts, { passive: true });
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pageshow", resumeAudioContexts);
      window.removeEventListener("pointerdown", resumeAudioContexts);
    };
  }, [acquireWakeLock, connected, connecting]);

  const toggleMicMute = useCallback(() => {
    setMicMuted((prev) => {
      const next = !prev;
      micMutedRef.current = next;
      if (next) micLevelRef.current = 0;
      return next;
    });
  }, []);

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
      preferTextOnlyRef.current = preferTextOnly;
      lastCodeOverrideRef.current = opts?.codeOverride;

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

      const ws = new WebSocket(`${proto}//${window.location.host}/ws/session?${qs.toString()}`);
      wsRef.current = ws;

      // 4.3 15-second live_connected timeout so UI never hangs in Connecting...
      connectTimeoutRef.current = window.setTimeout(() => {
        if (!liveConnectedRef.current) {
          console.warn("[ws] live_connected handshake timed out after 15000ms");
          teardownAttempt();
          if (!manualStopRef.current && retryAttemptRef.current < 3) {
            const attempt = retryAttemptRef.current + 1;
            retryAttemptRef.current = attempt;
            const backoffMs = attempt === 1 ? 1000 : attempt === 2 ? 2000 : 4000;
            setConnected(false);
            setConnecting(true);
            setReconnectLabel(`Reconnecting… (${attempt}/3)`);
            onToast({
              tone: "warning",
              title: "Connection timed out",
              detail: `Retrying (${attempt}/3)…`,
            });
            retryTimerRef.current = window.setTimeout(() => {
              void startSession({
                textOnly: preferTextOnlyRef.current,
                codeOverride: lastCodeOverrideRef.current,
                _isRetry: true,
              });
            }, backoffMs);
            return;
          }
          stopSession(false);
          const msg = "Could not reach Gemini Live (15s timeout) — tap Retry";
          setReconnectLabel(null);
          setErrorMsg(msg);
          onToast({ tone: "error", title: "Connection timed out", detail: msg });
        }
      }, 15000);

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
          void acquireWakeLock();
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
          setReconnectLabel(String(msg.message || "Reconnecting…"));
          setWarningMsg(msg.message);
        } else if (msg.type === "live_disconnected") {
          const reason = String(msg.reason || msg.message || "Live stream dropped");
          console.warn("[ws] live_disconnected received:", reason);
          if (!manualStopRef.current && retryAttemptRef.current < 3) {
            teardownAttempt();
            const attempt = retryAttemptRef.current + 1;
            retryAttemptRef.current = attempt;
            const backoffMs = attempt === 1 ? 1000 : attempt === 2 ? 2000 : 4000;
            setConnected(false);
            setConnecting(true);
            setReconnectLabel(`Reconnecting… (${attempt}/3)`);
            onToast({
              tone: "warning",
              title: "Call interrupted",
              detail: `${reason} — retry ${attempt}/3`,
            });
            retryTimerRef.current = window.setTimeout(() => {
              void startSession({
                textOnly: preferTextOnlyRef.current,
                codeOverride: lastCodeOverrideRef.current,
                _isRetry: true,
              });
            }, backoffMs);
          } else {
            setErrorMsg(`${reason} — tap Retry`);
            stopSession(false);
          }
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
        console.warn("[ws] socket error event");
      };

      ws.onclose = (ev) => {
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

        // Auto-reconnect on unexpected close with exponential backoff 1s -> 2s -> 4s (3 attempts),
        // preserving transcript and picture cards
        const dropDetail = `WS closed (code ${ev.code || 0}${ev.reason ? `: ${ev.reason}` : ""})`;
        console.warn("[ws] unexpected close:", dropDetail);

        if (retryAttemptRef.current < 3) {
          const attempt = retryAttemptRef.current + 1;
          retryAttemptRef.current = attempt;
          const backoffMs = attempt === 1 ? 1000 : attempt === 2 ? 2000 : 4000;
          setConnected(false);
          setConnecting(true);
          setReconnectLabel(`Reconnecting… (${attempt}/3)`);
          onToast({
            tone: "warning",
            title: "Reconnecting call…",
            detail: `${dropDetail} (${attempt}/3)`,
          });
          retryTimerRef.current = window.setTimeout(() => {
            void startSession({
              textOnly: preferTextOnlyRef.current,
              codeOverride: lastCodeOverrideRef.current,
              _isRetry: true,
            });
          }, backoffMs);
          return;
        }

        setReconnectLabel(null);
        const closeMsg =
          ev.reason ||
          (ev.code && ev.code !== 1000
            ? `Connection dropped (${ev.code}) — tap Retry`
            : wasLiveConnected
            ? "Call disconnected — tap Retry"
            : "Could not reach Gemini Live — tap Retry");
        setErrorMsg((prev) => prev || closeMsg);
        onToast({ tone: "error", title: "Connection lost", detail: closeMsg });
        stopSession(false);
      };
    },
    [
      acquireWakeLock,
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

  const handleMediaAnalyzed = useCallback(
    (result: MediaAnalyzeResponse, fileName: string) => {
      const targetMachine =
        result.machine && result.machine !== "UNKNOWN" ? result.machine : activeMachine;
      setLatestMedia({
        mediaId: result.mediaId,
        machine: targetMachine,
        summary: result.summary,
        findings: result.findings || [],
        kind: result.kind,
        durationSec: result.durationSec,
        thumbnailUrl: result.thumbnailUrl,
        storageUrl: result.storageUrl,
      });

      const alarmFromMedia =
        `${result.summary} ${(result.findings || []).join(" ")}`.match(
          /alarm\s*#?\s*(\d{3,5})/i
        )?.[1] || null;
      if (alarmFromMedia) {
        setActiveAlarmCode(alarmFromMedia);
      }

      appendTranscript("user", `${fileName} · ${targetMachine}`, undefined, {
        icon: "camera",
      });

      const findingsSuffix =
        result.findings && result.findings.length > 0
          ? ` Findings: ${result.findings.join("; ")}.`
          : "";
      const docPayload = {
        summary: `${result.summary}${findingsSuffix}`,
        fileName,
        machineId: targetMachine,
      };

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
        title: `${targetMachine} · ${result.kind}`,
        detail: result.summary.slice(0, 90),
      });
    },
    [activeMachine, appendTranscript, connected, connecting, onToast, startSession]
  );

  const processUploadedFile = useCallback(
    async (file: File) => {
      if (file.type && file.type.startsWith("image/")) {
        await processAndSendPhotoFile(file);
        return;
      }

      if (isVideoFile(file)) {
        const inspected = await inspectVideoBlob(file);
        if (!inspected.ok) {
          onToast({
            tone: "error",
            title: inspected.code === "size" ? "≤ 50 MB" : "≤ 60s",
            detail: inspected.message,
          });
          return;
        }
        setAnalyzingMedia(true);
        try {
          const data = await uploadVideoWithProgress({
            blob: file,
            fileName: file.name,
            machineId: activeMachine,
            mimeType: resolveVideoMimeType(file, file.name),
            durationSec: inspected.durationSec,
          });
          handleMediaAnalyzed(
            {
              ...data,
              durationSec: data.durationSec ?? inspected.durationSec,
              thumbnailUrl: inspected.thumbnailUrl,
            },
            file.name
          );
        } catch (err) {
          onToast({
            tone: "error",
            title: "Video error",
            detail: err instanceof Error ? err.message : "Upload failed",
          });
        } finally {
          setAnalyzingMedia(false);
        }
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
          detail: "Upload an image, video (MP4/WebM/MOV), or document (PDF, TXT, MD).",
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
    [
      activeMachine,
      appendTranscript,
      connected,
      connecting,
      handleMediaAnalyzed,
      onToast,
      processAndSendPhotoFile,
      startSession,
    ]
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

  useEffect(() => {
    if (!onLiveAlarmChange) return;
    if (!resolvedAlarm) {
      onLiveAlarmChange(activeMachine, null);
      return;
    }
    const cleanCode = String(resolvedAlarm).replace(/^ALARM\s*/i, "").trim();
    const label =
      cleanCode === "2001"
        ? "ALARM 2001 · Spindle overload"
        : cleanCode === "3010"
        ? "ALARM 3010 · Hydraulic pressure low"
        : `ALARM ${cleanCode}`;
    onLiveAlarmChange(activeMachine, label);
  }, [activeMachine, onLiveAlarmChange, resolvedAlarm]);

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

  const latestPartEvent =
    recentTools.find((e) => e.tool === "check_spare_parts_inventory") || null;
  const matchedPart =
    partsCatalog.find((p) => {
      if (latestPartEvent?.summary && latestPartEvent.summary.includes(p.part_no)) return true;
      if (readbackCard?.parts_needed?.includes(p.part_no)) return true;
      return false;
    }) || null;

  const hasCards =
    Boolean(readbackCard) ||
    escalatedOverlay ||
    citations.length > 0 ||
    Boolean(matchedPart || latestPartEvent) ||
    Boolean(latestMedia);

  const lotoWarningActive = Boolean(
    safetyShieldActive ||
      (!lotoConfirmed &&
        (stage === "FIX" || (warningMsg && /loto/i.test(warningMsg))))
  );

  const avatarState: DoctorAvatarState = lotoWarningActive
    ? "stop"
    : reconnectLabel
    ? "reconnecting"
    : errorMsg && !connected
    ? "error"
    : readbackCard?.mode === "created" || readbackCard?.mode === "debrief_saved"
    ? "wo_created"
    : isThinkingActive || analyzingDoc || analyzingMedia
    ? "thinking"
    : isAiSpeaking
    ? "speaking"
    : connected
    ? "listening"
    : "idle";

  const avatarLookDirection = hasCards ? "right" : "center";

  const latencyBadgeTone =
    lastLatencyMs === null
      ? "border-[var(--calm-border)] bg-[var(--calm-chip-bg)] text-[var(--calm-text-muted)]"
      : lastLatencyMs < 1000
      ? "border-[#22C55E]/50 bg-[#22C55E]/15 text-[#22C55E]"
      : lastLatencyMs < 1500
      ? "border-[#F59E0B]/50 bg-[#F59E0B]/15 text-[#F59E0B]"
      : "border-[#EF4444]/50 bg-[#EF4444]/15 text-[#EF4444]";

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-6 pb-6 space-y-3.5">
      {/* Always-mounted file inputs for 1-tap photo & document upload */}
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
        accept="image/*,video/*,application/pdf,.txt,.md"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void processUploadedFile(file);
        }}
      />

      {/* STICKY TOP SAFETY RAIL — Always on top, full contrast, >=64px LOTO pictograms */}
      <SafetyPictogramRail
        activeMachine={activeMachine}
        checklist={lotoChecklist}
        lotoConfirmed={lotoConfirmed}
        safetyBlocked={lotoWarningActive}
        stage={stage}
        escalatedOverlay={escalatedOverlay}
        stages={stages}
        ui={ui}
        htmlLang={activeLangMeta.htmlLang}
        errorMsg={errorMsg}
        warningMsg={warningMsg}
        reconnectLabel={reconnectLabel}
        textOnlyMode={textOnlyMode}
        connected={connected}
        connecting={connecting}
        needsAccessCode={needsAccessCode}
        accessCodeDraft={accessCodeDraft}
        onAccessCodeChange={setAccessCodeDraft}
        onSubmitAccessCode={() => {
          saveAccessCode(accessCodeDraft.trim());
          setNeedsAccessCode(false);
          void startSession({ codeOverride: accessCodeDraft.trim() });
        }}
        onToggleLoto={toggleLotoItem}
        onSelectStage={(st) => {
          const stageLocked =
            !lotoConfirmed && (st === "FIX" || st === "CLOSEOUT" || st === "DEBRIEF");
          if (stageLocked) return;
          setStage(st);
          setEscalatedOverlay(false);
          if (wsRef.current?.readyState === WebSocket.OPEN) {
            wsRef.current.send(JSON.stringify({ type: "stage_request", stage: st }));
          }
        }}
        onRetrySession={() => void startSession()}
        onRetryMic={() => void retryMic()}
        onDismissError={() => setErrorMsg(null)}
        onDismissWarning={() => setWarningMsg(null)}
      />

      {/* MAIN VIDEO CALL STAGE: Pre-Call (WhatsApp style) vs Active Call */}
      <div
        className={`grid grid-cols-1 gap-4 items-start ${
          hasCards ? "lg:grid-cols-12" : "max-w-2xl mx-auto"
        }`}
      >
        {/* Portrait Avatar Stage + Draggable Camera PiP + Live Captions + Pre-Call Green Button */}
        <div className={hasCards ? "lg:col-span-7 space-y-3" : "space-y-3"}>
          <div className="relative rounded-[30px] border border-[var(--calm-border-strong)] bg-[var(--calm-surface)] p-4 sm:p-6 flex flex-col items-center justify-center gap-4 overflow-hidden">
            {/* Compact top latency chip + language detection chip */}
            <div className="w-full flex items-center justify-between gap-2 z-10">
              <div className="flex items-center gap-2 flex-wrap">
                {lastLatencyMs !== null && (
                  <button
                    type="button"
                    onClick={() => setFocusSheet("settings")}
                    className={`px-2.5 py-1 rounded-full border font-mono text-xs font-extrabold tabular-nums ${latencyBadgeTone}`}
                  >
                    {(lastLatencyMs / 1000).toFixed(2)}s
                  </button>
                )}
                {language === "auto" && detectedAutoLang && (
                  <Pill tone="accent" mono>
                    {ui.detectedPrefix}: {getLanguageMeta(detectedAutoLang).englishName}
                  </Pill>
                )}
                {activeLangMeta.tier === "beta" && activeLangMeta.betaWarning && (
                  <Pill tone="caution" mono>
                    {activeLangMeta.betaWarning}
                  </Pill>
                )}
              </div>
              {bargeInMs !== null && (
                <Pill tone="accent" mono>
                  ⚡ {bargeInMs}ms
                </Pill>
              )}
            </div>

            {/* Draggable Camera Picture-in-Picture during call */}
            {cameraActive && camStreamState && (
              <CameraPiP
                stream={camStreamState}
                continuousCam={continuousCam}
                onToggleContinuous={toggleContinuousCamera}
                onSnapPhoto={sendAlarmFrame}
                onCloseCamera={stopCamera}
              />
            )}

            {/* Human SVG Machine Doctor Avatar */}
            <DoctorAvatar
              state={avatarState}
              lookDirection={avatarLookDirection}
              micLevelRef={micLevelRef}
              playerRef={playerRef}
              size={isCallFocus ? "call" : "hero"}
            />

            {/* Pre-Call HUGE GREEN WhatsApp-style Call Button */}
            {!isCallFocus && (
              <button
                type="button"
                onClick={() => void startSession()}
                aria-label={ui.startCall}
                className="calm-btn relative min-h-[84px] min-w-[200px] px-8 rounded-full bg-[#22C55E] hover:bg-[#16A34A] text-[#052E16] font-extrabold text-lg flex items-center justify-center gap-3 shadow-2xl shadow-[#22C55E]/40"
              >
                <span
                  className="absolute inset-0 rounded-full border-4 border-[#22C55E]/60 animate-ping pointer-events-none"
                  aria-hidden="true"
                />
                <Phone className="w-8 h-8 fill-current" strokeWidth={2.2} />
                <span lang={activeLangMeta.htmlLang}>{ui.startCall}</span>
              </button>
            )}

            {/* Live 2-Line Captions under Avatar (auto-fade after 6s) */}
            <CallCaptions
              userLine={captionUserLine}
              agentLine={captionAgentLine}
              userHtmlLang={getLanguageMeta(captionUserLang).htmlLang}
              agentHtmlLang={getLanguageMeta(captionAgentLang).htmlLang}
              activityTick={captionActivityTick}
              transcriptCount={transcript.length}
              onOpenTranscript={() => setFocusSheet("transcript")}
            />
          </div>

          {/* Bottom Dock: Big Red End-Call + >=64px Pictogram Controls + Always-Reachable Text Bar */}
          <CallBottomDock
            inCall={connected}
            connecting={connecting}
            micMuted={micMuted}
            cameraActive={cameraActive}
            analyzingDoc={analyzingDoc || analyzingMedia}
            keyboardOpen={keyboardOpen}
            textOnlyMode={textOnlyMode}
            textInput={textInput}
            textInputRef={textInputRef}
            htmlLang={activeLangMeta.htmlLang}
            ui={ui}
            lastLatencyMs={lastLatencyMs}
            onTextInputChange={setTextInput}
            onSendText={sendTextUtterance}
            onEndCall={() => stopSession(true)}
            onToggleMicMute={toggleMicMute}
            onToggleCamera={() => setFocusSheet("vision")}
            onTakePhoto={() => takePhotoInputRef.current?.click()}
            onOpenVideoSheet={() => setFocusSheet("video")}
            onUploadFile={() => uploadPhotoInputRef.current?.click()}
            onToggleKeyboard={() => {
              setKeyboardOpen((prev) => {
                const next = !prev;
                if (next) {
                  window.setTimeout(() => textInputRef.current?.focus(), 60);
                }
                return next;
              });
            }}
            onOpenSettings={() => setFocusSheet("settings")}
          />
        </div>

        {/* Slide-In Picture Cards beside (desktop) / under (mobile) the Avatar */}
        {hasCards && (
          <div className="lg:col-span-5">
            <PictureCards
              readbackCard={readbackCard}
              citations={citations}
              matchedPart={matchedPart}
              latestPartEvent={latestPartEvent}
              escalatedOverlay={escalatedOverlay}
              activeMachine={activeMachine}
              copiedId={copiedId}
              rxReport={rxReport}
              latestMedia={latestMedia}
              onOpenCitation={(c) => void openCitationDrawer(c)}
              onConfirmYes={() => sendTextUtterance("Yes")}
              onConfirmChange={() => {
                setKeyboardOpen(true);
                window.setTimeout(() => textInputRef.current?.focus(), 60);
              }}
              onCopyWorkOrderId={copyWorkOrderId}
              onOpenRx={() => setRxOpen(true)}
              onDismissReadback={() => setReadbackCard(null)}
            />
          </div>
        )}
      </div>

      {/* Alarm Vision / Camera / HMI Simulator Sheet (keepMounted preserves simCanvasRef & videoRef) */}
      <VisionSheet
        open={focusSheet === "vision"}
        onClose={() => setFocusSheet(null)}
        visionMode={visionMode}
        selectedPreset={selectedPreset}
        presets={ALARM_PRESETS}
        cameraActive={cameraActive}
        continuousCam={continuousCam}
        photoPreviewUrl={photoPreviewUrl}
        analyzingDoc={analyzingDoc}
        frameSentFlash={frameSentFlash}
        dragOverVision={dragOverVision}
        simCanvasRef={simCanvasRef}
        videoRef={videoRef}
        ui={ui}
        htmlLang={activeLangMeta.htmlLang}
        onSelectSim={() => {
          stopCamera();
          setVisionMode("simulator");
        }}
        onStartCamera={() => void startLiveCamera()}
        onTakePhoto={() => takePhotoInputRef.current?.click()}
        onOpenVideoSheet={() => setFocusSheet("video")}
        onUploadFile={() => uploadPhotoInputRef.current?.click()}
        onSelectPreset={setSelectedPreset}
        onToggleContinuousCamera={toggleContinuousCamera}
        onSendAlarmFrame={sendAlarmFrame}
        onDragOverChange={setDragOverVision}
        onDropFile={(file) => void processUploadedFile(file)}
      />

      {/* Video Record (30s) & Upload (50MB) Sheet */}
      <VideoCaptureSheet
        open={focusSheet === "video"}
        onClose={() => setFocusSheet(null)}
        activeMachine={activeMachine}
        onAnalyzed={handleMediaAnalyzed}
        onAnalyzingChange={setAnalyzingMedia}
        onError={(msg) =>
          onToast({ tone: "error", title: "Video error", detail: msg })
        }
      />

      {/* Settings & Vitals Sheet (Latency chip, RNNoise, Factory-noise, Machine Vitals) */}
      <SettingsSheet
        open={focusSheet === "settings"}
        onClose={() => setFocusSheet(null)}
        lastLatencyMs={lastLatencyMs}
        p50LatencyMs={p50LatencyMs}
        rnnoiseOn={rnnoiseOn}
        rnnoiseReady={rnnoiseReady}
        noiseOn={noiseOn}
        onToggleRnnoise={toggleRnnoise}
        onToggleNoise={toggleNoiseBed}
        machineId={activeMachine}
        machineName={activeMachineMeta.name}
        bay={activeMachineMeta.bay}
        triage={triageLevel}
        alarmLabel={resolvedAlarm ? `ALARM ${resolvedAlarm}` : null}
        sourceLabel={vitalsSourceLabel}
        vitals={machineVitals}
        tokens={tokens}
        rxReport={rxReport}
        onOpenRx={() => setRxOpen(true)}
      />

      {/* Transcript History Sheet */}
      <Sheet
        open={focusSheet === "transcript"}
        onClose={() => setFocusSheet(null)}
        title={activeMachine}
        subtitle={`${transcript.length}`}
      >
        <div ref={transcriptContainerRef} className="space-y-2.5">
          {transcript.map((entry) => (
            <div
              key={entry.id}
              className={`rounded-2xl p-3 text-sm leading-relaxed border ${
                entry.role === "user"
                  ? "bg-[#22D3EE]/12 border-[#22D3EE]/30 text-[var(--calm-text)] ml-6"
                  : entry.role === "system"
                  ? "bg-[#F59E0B]/12 border-[#F59E0B]/35 text-[var(--calm-text)] text-xs font-mono"
                  : "bg-[var(--calm-surface-subtle)] border-[var(--calm-border)] text-[var(--calm-text)] mr-6"
              }`}
            >
              {entry.imageUrl && (
                <img
                  src={entry.imageUrl}
                  alt=""
                  className="mb-2 max-h-40 rounded-xl object-contain"
                />
              )}
              <p lang={getLanguageMeta(entry.lang || effectiveLang).htmlLang}>{entry.text}</p>
              <div className="mt-1 text-[10px] font-mono text-[var(--calm-text-muted)]">
                {entry.timestamp}
              </div>
            </div>
          ))}
        </div>
      </Sheet>

      {/* Manual Citation Side Sheet */}
      <Sheet
        open={Boolean(citationDrawer)}
        onClose={() => setCitationDrawer(null)}
        title={citationDrawer ? `${citationDrawer.doc_id} · p.${citationDrawer.page}` : ""}
        subtitle={citationDrawer?.source || ""}
      >
        {citationDrawer &&
          (citationDrawer.loading ? (
            <div className="space-y-2.5">
              <div className="h-4 rounded-xl bg-[var(--calm-chip-bg)] animate-pulse" />
              <div className="h-4 rounded-xl bg-[var(--calm-chip-bg)] animate-pulse w-5/6" />
              <div className="h-4 rounded-xl bg-[var(--calm-chip-bg)] animate-pulse w-4/6" />
            </div>
          ) : (
            <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-[var(--calm-text-secondary)]">
              {citationDrawer.text}
            </pre>
          ))}
      </Sheet>

      {/* Printable Diagnosis Report ("Rx") Modal */}
      <DiagnosisReportModal
        open={rxOpen}
        report={rxReport}
        onClose={() => setRxOpen(false)}
        onToast={onToast}
      />
    </div>
  );
};
