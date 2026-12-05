/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Activity, BookOpen, Mic, Moon, MoreHorizontal, Sun } from "lucide-react";
import { HeaderLanguagePicker } from "./components/LanguagePicker";
import { ManualsAndTests } from "./components/ManualsAndTests";
import { OnboardingOverlay } from "./components/OnboardingOverlay";
import { SupervisorDashboard } from "./components/SupervisorDashboard";
import { TechnicianCopilot } from "./components/TechnicianCopilot";
import { MaintainXFlyIn, FlyInTicketPayload } from "./components/avatar/MaintainXFlyIn";
import { Toast } from "./components/calm/Toast";
import {
  getLanguageMeta,
  LanguageCode,
  LanguagePreference,
  normalizeLanguagePreference,
} from "./i18n/languages";
import {
  CmmsStatusResponse,
  ConnectionStatus,
  JudgeChecklistState,
  LotoChecklist,
  ToastItem,
} from "./types";

type ActiveView = "copilot" | "supervisor" | "manuals";

function readStorageFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

function writeStorageFlag(key: string, val: boolean) {
  try {
    localStorage.setItem(key, val ? "1" : "0");
  } catch {
    // ignore storage failures
  }
}

function readStoredLanguage(): LanguagePreference {
  try {
    return normalizeLanguagePreference(localStorage.getItem("md_language_v1"));
  } catch {
    return "ta-en";
  }
}

export default function App() {
  const [activeView, setActiveView] = useState<ActiveView>("copilot");
  const [language, setLanguageState] = useState<LanguagePreference>(() => readStoredLanguage());
  const [detectedAutoLang, setDetectedAutoLang] = useState<LanguageCode | null>(null);
  const [langPickerOpen, setLangPickerOpen] = useState(false);
  const langPickerRef = useRef<HTMLDivElement | null>(null);
  const [sunlight, setSunlight] = useState<boolean>(() => readStorageFlag("md_sunlight_v1"));
  const [showOnboarding, setShowOnboarding] = useState<boolean>(
    () => !readStorageFlag("md_onboarded_v1")
  );
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>("idle");
  const [liveModel, setLiveModel] = useState("gemini-3.8-live");
  const [startTrigger, setStartTrigger] = useState(0);
  const prefersReducedMotion = Boolean(useReducedMotion());
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const mobileMenuRef = useRef<HTMLDivElement | null>(null);
  const cmmsPillRef = useRef<HTMLDivElement | null>(null);
  const [cmmsStatus, setCmmsStatus] = useState<CmmsStatusResponse | null>(null);
  const [flyTicket, setFlyTicket] = useState<FlyInTicketPayload | null>(null);
  const [cmmsBounceTick, setCmmsBounceTick] = useState(0);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [judgeState, setJudgeState] = useState<JudgeChecklistState>({
    nativeAudioConnected: false,
    bargeInObserved: false,
    bargeInMs: null,
    tamilDetected: false,
    tanglishDetected: false,
    englishDetected: false,
    toolCallsCount: 0,
    writeAfterConfirm: false,
    latencyVisible: false,
    costVisible: false,
    groundedCitation: false,
    visionPhotoUsed: false,
    detectedLanguages: [],
  });
  const [liveLotoByMachine, setLiveLotoByMachine] = useState<
    Record<string, { steps: number; confirmed: boolean }>
  >({});
  const [liveAlarmByMachine, setLiveAlarmByMachine] = useState<Record<string, string | null>>({});

  const handleLiveLotoChange = useCallback(
    (machineId: string, checklist: LotoChecklist, confirmed: boolean) => {
      const steps =
        (checklist.estop ? 1 : 0) +
        (checklist.isolatorOff ? 1 : 0) +
        (checklist.lockAndTag ? 1 : 0);
      setLiveLotoByMachine({
        [machineId.toUpperCase()]: { steps, confirmed },
      });
    },
    []
  );

  const handleLiveAlarmChange = useCallback((machineId: string, alarmLabel: string | null) => {
    setLiveAlarmByMachine((prev) => ({
      ...prev,
      [machineId.toUpperCase()]: alarmLabel,
    }));
  }, []);

  const setLanguage = useCallback((next: LanguagePreference) => {
    setLanguageState(next);
    if (next !== "auto") {
      setDetectedAutoLang(null);
    }
    try {
      localStorage.setItem("md_language_v1", next);
    } catch {
      // ignore storage failures
    }
  }, []);

  // Load only the active script's Noto Sans font on demand
  useEffect(() => {
    const activeCode: LanguageCode =
      language === "auto" ? detectedAutoLang || "ta-en" : language;
    const meta = getLanguageMeta(activeCode);
    const existing = document.getElementById("md-lang-font") as HTMLLinkElement | null;
    if (!meta.googleFontFamily || meta.code === "ta") {
      if (existing) existing.remove();
      return;
    }
    const href = `https://fonts.googleapis.com/css2?family=${meta.googleFontFamily}&display=swap`;
    if (existing) {
      if (existing.href !== href) existing.href = href;
    } else {
      const link = document.createElement("link");
      link.id = "md-lang-font";
      link.rel = "stylesheet";
      link.href = href;
      document.head.appendChild(link);
    }
  }, [language, detectedAutoLang]);

  useEffect(() => {
    if ("scrollRestoration" in history) {
      history.scrollRestoration = "manual";
    }
    window.scrollTo(0, 0);
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [activeView]);

  // Apply Sunlight light theme class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle("sunlight", sunlight);
    writeStorageFlag("md_sunlight_v1", sunlight);
  }, [sunlight]);

  // Pause CSS animations when tab is hidden
  useEffect(() => {
    const onVisibility = () => {
      document.documentElement.classList.toggle("tab-hidden", document.hidden);
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen && !langPickerOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (mobileMenuRef.current && !mobileMenuRef.current.contains(e.target as Node)) {
        setMobileMenuOpen(false);
      }
      if (langPickerRef.current && !langPickerRef.current.contains(e.target as Node)) {
        setLangPickerOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMobileMenuOpen(false);
        setLangPickerOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [mobileMenuOpen, langPickerOpen]);

  useEffect(() => {
    void fetch("/api/health")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.model) setLiveModel(String(d.model));
      })
      .catch(() => undefined);
  }, []);

  const fetchCmmsStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/cmms/status");
      if (!res.ok) return;
      const data = (await res.json()) as CmmsStatusResponse;
      if (data && (data.provider === "mock" || data.provider === "maintainx")) {
        setCmmsStatus(data);
      }
    } catch {
      // ignore transient poll errors
    }
  }, []);

  useEffect(() => {
    void fetchCmmsStatus();
    const id = window.setInterval(() => {
      void fetchCmmsStatus();
    }, 15000);
    return () => window.clearInterval(id);
  }, [fetchCmmsStatus]);

  const handleWorkOrderCreated = useCallback(
    (wo: { wo_id: string; machine_id: string; priority: string; cmms_provider?: string }) => {
      setFlyTicket({
        key: `${wo.wo_id}_${Date.now()}`,
        wo_id: wo.wo_id,
        machine_id: wo.machine_id,
        priority: wo.priority,
        cmms_provider: wo.cmms_provider || cmmsStatus?.provider,
      });
      void fetchCmmsStatus();
    },
    [cmmsStatus?.provider, fetchCmmsStatus]
  );

  const handleFlyComplete = useCallback(() => {
    setFlyTicket(null);
    setCmmsBounceTick((n) => n + 1);
    void fetchCmmsStatus();
  }, [fetchCmmsStatus]);

  const pushToast = useCallback((toast: Omit<ToastItem, "id">) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [{ ...toast, id }, ...prev].slice(0, 4));
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const closeOnboarding = () => {
    writeStorageFlag("md_onboarded_v1", true);
    setShowOnboarding(false);
  };

  const navItems: Array<{ id: ActiveView; label: string; Icon: typeof Mic }> = [
    { id: "copilot", label: "Copilot", Icon: Mic },
    { id: "supervisor", label: "Supervisor", Icon: Activity },
    { id: "manuals", label: "Knowledge Lab", Icon: BookOpen },
  ];

  const isLive = connectionStatus === "listening" || connectionStatus === "speaking";
  const dotColorClass =
    connectionStatus === "error"
      ? "bg-[#EF4444]"
      : connectionStatus === "text_only"
      ? "bg-[#F59E0B]"
      : isLive || connectionStatus === "connecting"
      ? "bg-[#22D3EE]"
      : "bg-slate-400";

  const connectionLabel =
    connectionStatus === "text_only"
      ? "Text mode"
      : connectionStatus === "error"
      ? "Connection error"
      : connectionStatus === "connecting"
      ? "Connecting"
      : isLive
      ? `Live · ${liveModel}`
      : `Ready · ${liveModel}`;

  const isMaintainX = cmmsStatus?.provider === "maintainx";

  return (
    <div className="min-h-screen flex flex-col relative pb-20 md:pb-0 overflow-x-clip bg-[var(--calm-bg)] text-[var(--calm-text)]">
      <div className="calm-backdrop" aria-hidden="true" />

      {/* Calm Sticky Glass Header */}
      <header className="sticky top-0 z-30 border-b border-[var(--calm-border)] bg-[var(--calm-surface-strong)] backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-4">
          {/* Left: Logo + Wordmark */}
          <a
            href="#copilot"
            onClick={(e) => {
              e.preventDefault();
              setActiveView("copilot");
            }}
            className="flex items-center gap-2.5 min-w-0 shrink-0"
          >
            <div className="w-9 h-9 rounded-xl border border-[var(--calm-border-strong)] bg-gradient-to-br from-[#22D3EE]/20 to-[#8B5CF6]/20 flex items-center justify-center shrink-0">
              <svg viewBox="0 0 32 32" className="w-5 h-5" aria-hidden="true">
                <defs>
                  <linearGradient id="md-logo-grad" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#22D3EE" />
                    <stop offset="100%" stopColor="#8B5CF6" />
                  </linearGradient>
                </defs>
                <path
                  d="M3 16h5.5l3-7.5 4 15 4-10.5 2.5 3H29"
                  fill="none"
                  stroke="url(#md-logo-grad)"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
            <span className="text-[15px] sm:text-base font-semibold tracking-tight whitespace-nowrap text-[var(--calm-text)]">
              Machine Doctor
            </span>
          </a>

          {/* Center (Desktop): Segmented Tabs */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-1 p-1 rounded-2xl border border-[var(--calm-border)] bg-[var(--calm-surface-subtle)]"
          >
            {navItems.map((tab) => {
              const active = activeView === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveView(tab.id)}
                  className={`relative px-4 py-2 text-xs font-medium rounded-xl transition-colors whitespace-nowrap min-h-[40px] ${
                    active
                      ? "text-[var(--calm-text)]"
                      : "text-[var(--calm-text-muted)] hover:text-[var(--calm-text)]"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="calm-nav-pill"
                      transition={
                        prefersReducedMotion
                          ? { duration: 0 }
                          : { type: "spring", stiffness: 360, damping: 32 }
                      }
                      className="absolute inset-0 rounded-xl bg-[var(--calm-chip-bg)] border border-[var(--calm-border-strong)] shadow-sm"
                    />
                  )}
                  <span className="relative z-10">{tab.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Right: Connection dot, MaintainX pill, Language picker, Sunlight toggle */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (activeView !== "copilot") setActiveView("copilot");
                else setStartTrigger((n) => n + 1);
              }}
              title={connectionLabel}
              aria-label={`Session status: ${connectionLabel}`}
              className="calm-btn min-h-[40px] min-w-[40px] px-2.5 rounded-full border border-[var(--calm-border)] bg-[var(--calm-chip-bg)] inline-flex items-center justify-center gap-2 text-xs text-[var(--calm-text-secondary)] hover:border-[var(--calm-border-strong)]"
            >
              <span
                className={`w-2.5 h-2.5 rounded-full shrink-0 ${dotColorClass} ${
                  isLive || connectionStatus === "connecting" ? "animate-pulse" : ""
                }`}
              />
              <span className="hidden xl:inline font-mono text-[11px] truncate max-w-[140px]">
                {connectionLabel}
              </span>
            </button>

            <motion.div
              ref={cmmsPillRef}
              key={`cmms-pill-${cmmsBounceTick}`}
              initial={false}
              animate={
                cmmsBounceTick > 0 && !prefersReducedMotion
                  ? { scale: [1, 1.18, 0.96, 1] }
                  : { scale: 1 }
              }
              transition={{ duration: 0.4 }}
              title={
                isMaintainX
                  ? "System of record: MaintainX (durable)"
                  : "System of record: Local mock (ephemeral)"
              }
              aria-label={isMaintainX ? "MaintainX" : "Local"}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full border text-xs font-medium whitespace-nowrap ${
                isMaintainX
                  ? "border-[#22C55E]/40 bg-[#22C55E]/12 text-[#22C55E]"
                  : "border-[var(--calm-border)] bg-[var(--calm-chip-bg)] text-[var(--calm-text-muted)]"
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  isMaintainX ? "bg-[#22C55E]" : "bg-slate-400"
                }`}
              />
              <span>{isMaintainX ? "MaintainX" : "Local"}</span>
              {(cmmsStatus?.outboxSize ?? 0) > 0 && (
                <span className="ml-0.5 px-1.5 py-0.2 rounded-full bg-[#F59E0B] text-[#0B0D10] text-[10px] font-bold tabular-nums">
                  {cmmsStatus!.outboxSize}
                </span>
              )}
            </motion.div>

            {/* 10-Language + Auto Picker Button */}
            <div ref={langPickerRef}>
              <HeaderLanguagePicker
                value={language}
                detectedAutoLang={detectedAutoLang}
                open={langPickerOpen}
                onToggle={() => setLangPickerOpen((v) => !v)}
                onClose={() => setLangPickerOpen(false)}
                onSelect={setLanguage}
              />
            </div>

            {/* Desktop Sunlight Toggle */}
            <button
              type="button"
              onClick={() => setSunlight((v) => !v)}
              aria-pressed={sunlight}
              aria-label={sunlight ? "Switch to dark theme" : "Switch to Sunlight light theme"}
              title={sunlight ? "Dark mode" : "Sunlight light mode"}
              className="calm-btn hidden md:inline-flex min-h-[40px] min-w-[40px] px-2.5 rounded-xl border border-[var(--calm-border)] bg-[var(--calm-chip-bg)] items-center justify-center gap-1.5 text-xs font-medium text-[var(--calm-text-secondary)] hover:text-[var(--calm-text)]"
            >
              {sunlight ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4 text-[#F59E0B]" />}
              <span className="hidden lg:inline">{sunlight ? "Dark" : "Sunlight"}</span>
            </button>

            {/* Mobile Overflow Menu (360px friendly) */}
            <div ref={mobileMenuRef} className="relative md:hidden">
              <button
                type="button"
                onClick={() => setMobileMenuOpen((v) => !v)}
                aria-expanded={mobileMenuOpen}
                aria-haspopup="menu"
                aria-label="More options"
                className="calm-btn min-h-[40px] min-w-[40px] rounded-xl border border-[var(--calm-border)] bg-[var(--calm-chip-bg)] inline-flex items-center justify-center text-[var(--calm-text-secondary)]"
              >
                <MoreHorizontal className="w-4 h-4" />
              </button>

              {mobileMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-60 rounded-2xl border border-[var(--calm-border-strong)] bg-[var(--calm-bg-elevated)] shadow-2xl p-2 space-y-1.5 z-50"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      if (activeView !== "copilot") setActiveView("copilot");
                      else setStartTrigger((n) => n + 1);
                    }}
                    className="w-full min-h-[48px] px-3 py-2 rounded-xl border border-[var(--calm-border)] bg-[var(--calm-chip-bg)] text-left text-xs font-medium flex items-center justify-between gap-2 text-[var(--calm-text)]"
                  >
                    <span className="inline-flex items-center gap-2 truncate">
                      <span className={`w-2 h-2 rounded-full shrink-0 ${dotColorClass}`} />
                      <span className="truncate">{connectionLabel}</span>
                    </span>
                    <span className="text-[11px] text-[var(--calm-text-muted)] shrink-0">
                      {isLive || connectionStatus === "connecting" ? "Stop" : "Start"}
                    </span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setSunlight((v) => !v);
                      setMobileMenuOpen(false);
                    }}
                    aria-pressed={sunlight}
                    className="w-full min-h-[48px] px-3 py-2 rounded-xl border border-[var(--calm-border)] bg-[var(--calm-chip-bg)] text-left text-xs font-medium flex items-center justify-between gap-2 text-[var(--calm-text)]"
                  >
                    <span className="inline-flex items-center gap-2">
                      {sunlight ? (
                        <Moon className="w-4 h-4 text-[#8B5CF6]" />
                      ) : (
                        <Sun className="w-4 h-4 text-[#F59E0B]" />
                      )}
                      <span>{sunlight ? "Dark theme" : "Sunlight theme"}</span>
                    </span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Main Views (Copilot stays mounted so an active call persists across tabs) */}
      <main className="flex-1 relative z-10">
        <div className={activeView === "copilot" ? "block" : "hidden"}>
          <TechnicianCopilot
            externalStartTrigger={startTrigger}
            language={language}
            detectedAutoLang={detectedAutoLang}
            onDetectedAutoLangChange={setDetectedAutoLang}
            sunlight={sunlight}
            onConnectionStatusChange={setConnectionStatus}
            onSafetyIntervention={() => undefined}
            onJudgeEvent={setJudgeState}
            onWorkOrderCreated={handleWorkOrderCreated}
            onLiveLotoChange={handleLiveLotoChange}
            onLiveAlarmChange={handleLiveAlarmChange}
            onToast={pushToast}
          />
        </div>
        {activeView === "supervisor" && (
          <SupervisorDashboard
            judgeState={judgeState}
            liveLotoByMachine={liveLotoByMachine}
            liveAlarmByMachine={liveAlarmByMachine}
            onToast={pushToast}
          />
        )}
        {activeView === "manuals" && <ManualsAndTests />}
      </main>

      {/* Mobile Bottom Navigation Bar (< 768px) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 border-t border-[var(--calm-border)] bg-[var(--calm-surface-strong)] backdrop-blur-xl grid grid-cols-3"
      >
        {navItems.map((tab) => {
          const active = activeView === tab.id;
          const Icon = tab.Icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveView(tab.id)}
              className={`min-h-[60px] py-2 flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors ${
                active ? "text-[#22D3EE]" : "text-[var(--calm-text-muted)]"
              }`}
            >
              <Icon className="w-5 h-5" strokeWidth={1.75} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Slim Synthetic Data Disclosure Footer */}
      <footer className="relative z-10 border-t border-[var(--calm-border)] bg-[var(--calm-surface-strong)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--calm-text-muted)]">
          <span>
            Synthetic demo data · Acme VMC-850 &amp; Apex IM-150 are fictional · Powered by Gemini
            Live native audio
          </span>
          <button
            type="button"
            onClick={() => setShowOnboarding(true)}
            className="font-medium text-[#22D3EE] hover:underline"
          >
            Quick tour
          </button>
        </div>
      </footer>

      <OnboardingOverlay
        open={showOnboarding}
        language={language}
        detectedAutoLang={detectedAutoLang}
        onSelectLanguage={setLanguage}
        onClose={closeOnboarding}
      />
      <MaintainXFlyIn
        ticket={flyTicket}
        targetRef={cmmsPillRef}
        onComplete={handleFlyComplete}
      />
      <Toast toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
