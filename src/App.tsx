/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Activity, BookOpen, Database, Mic, Moon, MoreHorizontal, Sun } from "lucide-react";
import { HeartbeatLine } from "./components/HeartbeatLine";
import { HeaderLanguagePicker } from "./components/LanguagePicker";
import { ManualsAndTests } from "./components/ManualsAndTests";
import { OnboardingOverlay } from "./components/OnboardingOverlay";
import { SupervisorDashboard } from "./components/SupervisorDashboard";
import { TechnicianCopilot } from "./components/TechnicianCopilot";
import { ToastContainer } from "./components/ToastContainer";
import { FlyInTicketPayload, MaintainXFlyIn } from "./components/avatar/MaintainXFlyIn";
import {
  getLanguageMeta,
  LanguageCode,
  LanguagePreference,
  normalizeLanguagePreference,
} from "./i18n/languages";
import { CmmsStatusResponse, ConnectionStatus, JudgeChecklistState, LotoChecklist, ToastItem } from "./types";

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
  const [safetyFlatlineAt, setSafetyFlatlineAt] = useState(0);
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

  // Load only the active script's Noto Sans font on demand (B5)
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

  // Scroll to top on first load and tab switches (A5)
  useEffect(() => {
    if ("scrollRestoration" in history) {
      history.scrollRestoration = "manual";
    }
    window.scrollTo(0, 0);
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [activeView]);

  // Apply Sunlight high-contrast mode class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle("sunlight", sunlight);
    writeStorageFlag("md_sunlight_v1", sunlight);
  }, [sunlight]);

  // Pause background & orb CSS animations when tab is hidden
  useEffect(() => {
    const onVisibility = () => {
      document.documentElement.classList.toggle("tab-hidden", document.hidden);
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  // Close mobile '...' menu or desktop language popover on outside tap or Escape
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

  // Load configured live model name from /api/health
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

  // Poll /api/cmms/status every 15s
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
    { id: "manuals", label: "Manuals & Tests", Icon: BookOpen },
  ];

  const isLive = connectionStatus === "listening" || connectionStatus === "speaking";
  const pillStyle =
    connectionStatus === "error"
      ? "border-[#EF4444]/60 bg-[#EF4444]/15 text-[#EF4444]"
      : connectionStatus === "text_only"
      ? "border-[#F59E0B]/60 bg-[#F59E0B]/15 text-[#F59E0B]"
      : isLive || connectionStatus === "connecting"
      ? "border-[#22D3EE]/60 bg-[#22D3EE]/15 text-[#22D3EE]"
      : "border-[var(--hud-border)] bg-[var(--hud-chip-bg)] text-[var(--hud-text-muted)]";

  const dotColorClass =
    connectionStatus === "error"
      ? "bg-[#EF4444] shadow-[0_0_8px_rgba(239,68,68,0.85)]"
      : connectionStatus === "text_only"
      ? "bg-[#F59E0B] shadow-[0_0_8px_rgba(245,158,11,0.85)]"
      : isLive || connectionStatus === "connecting"
      ? "bg-[#22D3EE] shadow-[0_0_8px_rgba(34,211,238,0.85)]"
      : "bg-slate-400";

  const connectionLabel =
    connectionStatus === "text_only"
      ? "TEXT ONLY"
      : connectionStatus === "error"
      ? "ERROR"
      : connectionStatus === "connecting"
      ? "CONNECTING"
      : isLive
      ? `LIVE ${liveModel}`
      : `IDLE ${liveModel}`;

  return (
    <div className="min-h-screen flex flex-col relative pb-20 md:pb-0 overflow-x-clip">
      <div className="holo-backdrop" aria-hidden="true" />

      {/* Sticky Glass Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[var(--hud-border)] bg-[var(--hud-surface-strong)] backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-2.5 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-3">
          {/* Left: Animated SVG Pulse-Line Logo + Status Dot + Wordmark */}
          <a
            href="#copilot"
            onClick={(e) => {
              e.preventDefault();
              setActiveView("copilot");
            }}
            className="flex items-center gap-2 min-w-0 shrink-0"
          >
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl border border-[#22D3EE]/45 bg-[#07090D] flex items-center justify-center shadow-[0_0_16px_rgba(34,211,238,0.22)] shrink-0">
              <svg viewBox="0 0 32 32" className="w-5 h-5 sm:w-6 sm:h-6" aria-hidden="true">
                <path
                  d="M2 16h6l3-8 4 16 4-11 3 3h8"
                  fill="none"
                  stroke="#22D3EE"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <animate
                    attributeName="stroke-opacity"
                    values="0.65;1;0.65"
                    dur="2.4s"
                    repeatCount="indefinite"
                  />
                </path>
              </svg>
            </div>
            <span
              className={`w-2.5 h-2.5 rounded-full shrink-0 ${dotColorClass}`}
              title={connectionLabel}
              aria-label={`Status: ${connectionLabel}`}
            />
            <span className="text-sm sm:text-lg font-bold tracking-tight font-display whitespace-nowrap">
              Machine Doctor
            </span>
          </a>

          {/* Centre (Desktop/Tablet): Segmented Tabs with Sliding Glowing Indicator */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-1 p-1 rounded-2xl border border-[var(--hud-border)] bg-[var(--hud-surface-subtle)]"
          >
            {navItems.map((tab) => {
              const active = activeView === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveView(tab.id)}
                  className={`relative px-4 py-2 text-xs font-semibold rounded-xl transition-colors whitespace-nowrap ${
                    active ? "text-[#07090D]" : "text-[var(--hud-text-secondary)] hover:text-[var(--hud-text)]"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="nav-pill"
                      transition={{ type: "spring", stiffness: 300, damping: 28 }}
                      className="absolute inset-0 rounded-xl bg-[#22D3EE] shadow-[0_0_20px_rgba(34,211,238,0.4)]"
                    />
                  )}
                  <span className="relative z-10">{tab.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Right: Live Connection Pill + MaintainX/CMMS Pill + Language Switch + Sunlight Toggle (or Mobile '...' menu) */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (activeView !== "copilot") setActiveView("copilot");
                else setStartTrigger((n) => n + 1);
              }}
              className={`hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-[11px] font-mono font-semibold whitespace-nowrap ${pillStyle}`}
            >
              <span>●</span>
              <span>{connectionLabel}</span>
            </button>

            <motion.div
              ref={cmmsPillRef}
              key={`cmms-pill-${cmmsBounceTick}`}
              initial={false}
              animate={
                cmmsBounceTick > 0 && !prefersReducedMotion
                  ? { scale: [1, 1.24, 0.94, 1.05, 1] }
                  : { scale: 1 }
              }
              transition={{ duration: 0.45 }}
              aria-label={cmmsStatus?.provider === "maintainx" ? "MaintainX" : "CMMS"}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full border text-[11px] font-mono font-semibold whitespace-nowrap ${
                cmmsStatus?.provider === "maintainx"
                  ? "border-[#22C55E]/55 bg-[#22C55E]/15 text-[#22C55E]"
                  : "border-[var(--hud-border)] bg-[var(--hud-chip-bg)] text-[var(--hud-text-muted)]"
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  cmmsStatus?.provider === "maintainx"
                    ? "bg-[#22C55E] animate-pulse shadow-[0_0_8px_rgba(34,197,94,0.85)]"
                    : "bg-slate-400"
                }`}
              />
              {cmmsStatus?.provider === "maintainx" ? (
                <span>MaintainX</span>
              ) : (
                <Database className="w-3.5 h-3.5 shrink-0" />
              )}
              {(cmmsStatus?.outboxSize ?? 0) > 0 && (
                <span className="ml-0.5 px-1.5 py-0.2 rounded-full bg-[#F59E0B] text-[#07090D] text-[10px] font-bold tabular-nums">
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

            {/* Desktop Sunlight Mode Toggle */}
            <button
              type="button"
              onClick={() => setSunlight((v) => !v)}
              aria-pressed={sunlight}
              aria-label={sunlight ? "Switch to Holo dark theme" : "Switch to Sunlight high-contrast theme"}
              title={sunlight ? "Holo-Industrial Dark Mode" : "Sunlight High-Contrast Mode"}
              className="hud-btn hidden md:inline-flex min-h-[40px] min-w-[40px] px-2.5 rounded-xl border border-[var(--hud-border)] bg-[var(--hud-chip-bg)] items-center justify-center gap-1.5 text-xs font-medium"
            >
              {sunlight ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4 text-[#F59E0B]" />}
              <span className="hidden lg:inline">{sunlight ? "Holo" : "Sunlight"}</span>
            </button>

            {/* Mobile '...' Overflow Menu (375px friendly: Connection Status + Sunlight Toggle) */}
            <div ref={mobileMenuRef} className="relative md:hidden">
              <button
                type="button"
                onClick={() => setMobileMenuOpen((v) => !v)}
                aria-expanded={mobileMenuOpen}
                aria-haspopup="menu"
                aria-label="More options"
                className="hud-btn min-h-[36px] min-w-[36px] rounded-xl border border-[var(--hud-border)] bg-[var(--hud-chip-bg)] inline-flex items-center justify-center"
              >
                <MoreHorizontal className="w-4 h-4" />
              </button>

              {mobileMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-60 rounded-2xl border border-[var(--hud-border-strong)] bg-[var(--hud-bg-elevated)] shadow-2xl p-2 space-y-1.5 z-50"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      if (activeView !== "copilot") setActiveView("copilot");
                      else setStartTrigger((n) => n + 1);
                    }}
                    className={`w-full min-h-[42px] px-3 py-2 rounded-xl border text-left text-xs font-mono font-semibold flex items-center justify-between gap-2 ${pillStyle}`}
                  >
                    <span className="inline-flex items-center gap-2 truncate">
                      <span>●</span>
                      <span className="truncate">{connectionLabel}</span>
                    </span>
                    <span className="text-[10px] opacity-80 shrink-0">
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
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[var(--hud-border)] bg-[var(--hud-chip-bg)] text-left text-xs font-medium flex items-center justify-between gap-2"
                  >
                    <span className="inline-flex items-center gap-2">
                      {sunlight ? (
                        <Moon className="w-4 h-4 text-[#A78BFA]" />
                      ) : (
                        <Sun className="w-4 h-4 text-[#F59E0B]" />
                      )}
                      <span>{sunlight ? "Holo-Industrial Dark" : "Sunlight High-Contrast"}</span>
                    </span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      <HeartbeatLine status={connectionStatus} safetyFlatlineAt={safetyFlatlineAt} />

      {/* Main Views (keep Copilot mounted so active call persists when checking Supervisor Judge View) */}
      <main className="flex-1 relative z-10">
        <div className={activeView === "copilot" ? "block" : "hidden"}>
          <TechnicianCopilot
            externalStartTrigger={startTrigger}
            language={language}
            detectedAutoLang={detectedAutoLang}
            onDetectedAutoLangChange={setDetectedAutoLang}
            sunlight={sunlight}
            onConnectionStatusChange={setConnectionStatus}
            onSafetyIntervention={() => setSafetyFlatlineAt(Date.now())}
            onJudgeEvent={setJudgeState}
            onWorkOrderCreated={handleWorkOrderCreated}
            onLiveLotoChange={handleLiveLotoChange}
            onToast={pushToast}
          />
        </div>
        {activeView === "supervisor" && (
          <SupervisorDashboard
            judgeState={judgeState}
            liveLotoByMachine={liveLotoByMachine}
            onToast={pushToast}
          />
        )}
        {activeView === "manuals" && <ManualsAndTests />}
      </main>

      {/* Mobile Bottom Navigation Bar (< 768px) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 border-t border-[var(--hud-border)] bg-[var(--hud-surface-strong)] backdrop-blur-xl grid grid-cols-3"
      >
        {navItems.map((tab) => {
          const active = activeView === tab.id;
          const Icon = tab.Icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveView(tab.id)}
              className={`min-h-[58px] py-2 flex flex-col items-center justify-center gap-1 text-[11px] font-semibold ${
                active ? "text-[#22D3EE]" : "text-[var(--hud-text-muted)]"
              }`}
            >
              <Icon className="w-5 h-5" strokeWidth={1.75} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Slim Synthetic Data Disclosure Footer */}
      <footer className="relative z-10 border-t border-[var(--hud-border)] bg-[var(--hud-surface-strong)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--hud-text-muted)]">
          <span>
            Synthetic demo data · Acme VMC-850 &amp; Apex IM-150 are fictional · Powered by Gemini
            Live native audio
          </span>
          <button
            type="button"
            onClick={() => setShowOnboarding(true)}
            className="font-mono text-[#22D3EE] hover:underline"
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
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
