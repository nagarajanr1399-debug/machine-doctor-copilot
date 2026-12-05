import React, { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, Sparkles, X } from "lucide-react";
import { LanguageCode, LanguagePreference } from "../i18n/languages";
import { LanguageOptionsList } from "./LanguagePicker";

interface Props {
  open: boolean;
  language: LanguagePreference;
  detectedAutoLang?: LanguageCode | null;
  onSelectLanguage: (lang: LanguagePreference) => void;
  onClose: () => void;
}

const SLIDES = [
  {
    step: "01",
    title: "Choose your language / உங்கள் மொழி / अपनी भाषा चुनें",
    subtitle: "8 Indian languages + Tanglish & Hinglish · Instant barge-in",
    body: "Pick your preferred shop-floor language (or Auto). Then tap the Voice Core once and talk naturally—even in noisy bays.",
    accent: "#22D3EE",
  },
  {
    step: "02",
    title: "Safety first: LOTO before any fix",
    subtitle: "Hard server-side Lock-Out / Tag-Out & confirmation gate",
    body: "Machine Doctor locks repair steps until E-Stop, main isolator OFF, and padlock & danger tag are confirmed for the current machine—and never creates a work order without spoken confirmation.",
    accent: "#F59E0B",
  },
  {
    step: "03",
    title: "Every action is logged, timed and costed",
    subtitle: "Manual citations, p50/p95 latency & live ₹ cost",
    body: "Every tool call, manual page citation, refusal, work order (written in English), and senior technician debrief streams live to Supervisor Mission Control.",
    accent: "#22C55E",
  },
];

export const OnboardingOverlay: React.FC<Props> = ({
  open,
  language,
  detectedAutoLang,
  onSelectLanguage,
  onClose,
}) => {
  const [idx, setIdx] = useState(0);

  if (!open) return null;
  const slide = SLIDES[idx];

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md"
        role="dialog"
        aria-modal="true"
        aria-label="Machine Doctor quick tour"
      >
        <motion.div
          initial={{ opacity: 0, y: 18, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ type: "spring", stiffness: 260, damping: 26 }}
          className="hud-panel holo-edge w-full max-w-lg max-h-[90vh] overflow-y-auto thin-scrollbar p-6 sm:p-7 bg-[#0D1117] text-slate-100"
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-mono uppercase tracking-wider text-[#22D3EE]">
              <Sparkles className="w-3.5 h-3.5" />
              Tour · {slide.step} / 03
            </span>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] px-3 text-xs font-medium text-slate-300 hover:text-white rounded-lg inline-flex items-center gap-1"
            >
              <span>Skip</span>
              <X className="w-4 h-4" />
            </button>
          </div>

          {idx === 0 ? (
            <div className="my-4">
              <LanguageOptionsList
                compact
                value={language}
                detectedAutoLang={detectedAutoLang}
                onSelect={onSelectLanguage}
              />
            </div>
          ) : (
            <div className="my-5 h-36 rounded-2xl border border-white/10 bg-[#07090D] flex items-center justify-center overflow-hidden">
              {idx === 1 && (
                <svg viewBox="0 0 280 110" className="w-64 h-28" aria-hidden="true">
                  <path
                    d="M140 16l34 14v24c0 22-14 36-34 42-20-6-34-20-34-42V30l34-14z"
                    fill="rgba(245,158,11,0.12)"
                    stroke="#F59E0B"
                    strokeWidth="2.2"
                  />
                  <path
                    d="M126 55l9 9 19-20"
                    fill="none"
                    stroke="#22C55E"
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <rect
                    x="28"
                    y="34"
                    width="54"
                    height="42"
                    rx="8"
                    fill="none"
                    stroke="#F59E0B"
                    strokeOpacity="0.5"
                    strokeDasharray="4 3"
                  />
                  <text x="36" y="59" fill="#F59E0B" fontSize="11" fontFamily="JetBrains Mono, monospace">
                    E-STOP
                  </text>
                  <rect
                    x="198"
                    y="34"
                    width="54"
                    height="42"
                    rx="8"
                    fill="none"
                    stroke="#22C55E"
                    strokeOpacity="0.5"
                  />
                  <text x="209" y="59" fill="#22C55E" fontSize="11" fontFamily="JetBrains Mono, monospace">
                    LOCKED
                  </text>
                </svg>
              )}
              {idx === 2 && (
                <svg viewBox="0 0 280 110" className="w-64 h-28" aria-hidden="true">
                  <polyline
                    points="22,82 68,66 112,72 156,42 204,48 254,24"
                    fill="none"
                    stroke="#22D3EE"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <circle cx="156" cy="42" r="4" fill="#22C55E" />
                  <circle cx="254" cy="24" r="5" fill="#22D3EE" />
                  <rect
                    x="26"
                    y="20"
                    width="84"
                    height="26"
                    rx="6"
                    fill="rgba(34,197,94,0.15)"
                    stroke="#22C55E"
                  />
                  <text x="36" y="37" fill="#22C55E" fontSize="11" fontFamily="JetBrains Mono, monospace">
                    WO-0043 ✓
                  </text>
                </svg>
              )}
            </div>
          )}

          <h2 className="text-lg sm:text-xl font-bold text-white">{slide.title}</h2>
          <p className="text-xs font-mono mt-1" style={{ color: slide.accent }}>
            {slide.subtitle}
          </p>
          <p className="text-sm text-slate-300 mt-2.5 leading-relaxed">{slide.body}</p>

          <div className="mt-6 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              {SLIDES.map((s, i) => (
                <button
                  key={s.step}
                  type="button"
                  onClick={() => setIdx(i)}
                  aria-label={`Slide ${i + 1}`}
                  className={`h-2 rounded-full transition-all ${
                    i === idx ? "w-7 bg-[#22D3EE]" : "w-2 bg-white/25 hover:bg-white/40"
                  }`}
                />
              ))}
            </div>

            {idx < SLIDES.length - 1 ? (
              <button
                type="button"
                onClick={() => setIdx((i) => i + 1)}
                className="hud-btn min-h-[48px] px-5 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-sm font-semibold text-white inline-flex items-center gap-2"
              >
                <span>Next</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="hud-btn min-h-[48px] px-6 py-2.5 rounded-xl bg-[#22D3EE] hover:bg-cyan-300 text-[#07090D] text-sm font-bold inline-flex items-center gap-2 shadow-[0_0_24px_rgba(34,211,238,0.35)]"
              >
                <span>Start demo</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
};
