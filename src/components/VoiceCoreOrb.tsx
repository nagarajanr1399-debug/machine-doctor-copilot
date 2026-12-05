import React, { useEffect, useRef } from "react";
import { AlertTriangle, Keyboard, Mic, MicOff, RefreshCw, Volume2, Zap } from "lucide-react";
import { Pcm24kPlayer } from "../lib/audioClient";
import { ConnectionStatus } from "../types";

interface OrbLabels {
  startCall: string;
  tapOnceTalk: string;
  listening: string;
  speaking: string;
  textMode: string;
  retryMic: string;
}

interface Props {
  status: ConnectionStatus;
  bargeInMs: number | null;
  micLevelRef: React.MutableRefObject<number>;
  playerRef: React.MutableRefObject<Pcm24kPlayer | null>;
  errorMessage?: string | null;
  reconnectLabel?: string | null;
  labels?: OrbLabels;
  onOrbClick: () => void;
  onRetryMic: () => void;
}

const BAR_COUNT = 32;

export const VoiceCoreOrb: React.FC<Props> = ({
  status,
  bargeInMs,
  micLevelRef,
  playerRef,
  errorMessage,
  reconnectLabel,
  labels,
  onOrbClick,
  onRetryMic,
}) => {
  const outerRingRef = useRef<HTMLDivElement | null>(null);
  const coreGlowRef = useRef<HTMLDivElement | null>(null);
  const waveBarsRef = useRef<Array<HTMLDivElement | null>>([]);
  const isSpeakingOutputRef = useRef(false);

  // 60 fps requestAnimationFrame reading refs only — zero React state re-renders per audio frame
  useEffect(() => {
    let rafId = 0;
    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    const tick = (time: number) => {
      rafId = window.requestAnimationFrame(tick);
      if (document.hidden || reducedMotion) return;

      const playback = playerRef.current?.getOutputLevel() ?? {
        level: 0,
        isPlaying: false,
        bars: [],
      };
      isSpeakingOutputRef.current = playback.isPlaying;

      const micNorm = Math.min(1, Math.max(0, micLevelRef.current));
      const energy = playback.isPlaying ? Math.max(0.18, playback.level) : micNorm;

      if (outerRingRef.current) {
        const scale = 1 + energy * 0.14;
        outerRingRef.current.style.transform = `scale(${scale.toFixed(3)})`;
      }

      if (coreGlowRef.current) {
        const glowScale = 0.94 + energy * 0.28;
        coreGlowRef.current.style.transform = `scale(${glowScale.toFixed(3)})`;
        coreGlowRef.current.style.opacity = `${Math.min(1, 0.4 + energy * 0.6).toFixed(2)}`;
      }

      for (let i = 0; i < BAR_COUNT; i++) {
        const barEl = waveBarsRef.current[i];
        if (!barEl) continue;

        let heightFactor = 0.14;
        if (playback.isPlaying && playback.bars.length > 0) {
          const idx = Math.floor((i / BAR_COUNT) * playback.bars.length);
          const v = playback.bars[idx] ?? playback.level;
          heightFactor = 0.18 + Math.min(1, v * 1.35) * 0.82;
        } else if (status === "listening" || status === "speaking") {
          const wave = Math.sin(time * 0.008 + i * 0.45) * 0.5 + 0.5;
          heightFactor = 0.14 + micNorm * (0.35 + wave * 0.65);
        } else if (status === "connecting") {
          const wave = Math.sin(time * 0.01 + i * 0.5) * 0.5 + 0.5;
          heightFactor = 0.16 + wave * 0.25;
        } else {
          const gentle = Math.sin(time * 0.003 + i * 0.35) * 0.5 + 0.5;
          heightFactor = 0.1 + gentle * 0.08;
        }

        barEl.style.transform = `scaleY(${Math.max(0.12, Math.min(1, heightFactor)).toFixed(3)})`;
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [micLevelRef, playerRef, status]);

  const isGlitch = bargeInMs !== null;
  const activeColor =
    status === "error"
      ? "#EF4444"
      : status === "text_only"
      ? "#F59E0B"
      : status === "speaking"
      ? "#22D3EE"
      : status === "listening"
      ? "#A78BFA"
      : "#22D3EE";

  const statusLabel =
    status === "connecting"
      ? reconnectLabel || "Connecting to Gemini Live…"
      : status === "speaking"
      ? labels?.speaking || "Speaking"
      : status === "listening"
      ? labels?.listening || "Listening"
      : status === "text_only"
      ? labels?.textMode || "Text mode"
      : status === "error"
      ? errorMessage || "Connection error — tap Retry"
      : labels?.tapOnceTalk || "Tap once, then just talk";

  const subLabel =
    status === "idle"
      ? "Starts hands-free voice + barge-in"
      : status === "connecting"
      ? reconnectLabel
        ? "Auto-retrying live WebSocket handshake…"
        : "10s live handshake timeout active"
      : status === "listening" || status === "speaking"
      ? "Tap orb to end call · Interrupt anytime"
      : status === "text_only"
      ? "Type below or send an HMI alarm frame"
      : "Tap orb to retry live connection";

  return (
    <div className="flex flex-col items-center justify-center py-2 select-none">
      {/* Main Interactive Orb Button (220px mobile, 280px desktop) */}
      <div className="relative flex items-center justify-center">
        <button
          type="button"
          onClick={onOrbClick}
          aria-label={statusLabel}
          className={`relative w-[220px] h-[220px] sm:w-[250px] sm:h-[250px] lg:w-[272px] lg:h-[272px] rounded-full flex items-center justify-center cursor-pointer transition-transform active:scale-[0.97] ${
            isGlitch ? "animate-orb-glitch" : ""
          }`}
        >
          {/* Ambient Core Radial Glow */}
          <div
            ref={coreGlowRef}
            className="absolute inset-4 rounded-full pointer-events-none transition-colors duration-300"
            style={{
              background: `radial-gradient(circle, ${activeColor}36 0%, ${activeColor}10 52%, transparent 74%)`,
            }}
          />

          {/* Reactive Outer Ring */}
          <div
            ref={outerRingRef}
            className="absolute inset-1 rounded-full border pointer-events-none transition-colors duration-300"
            style={{
              borderColor: `${activeColor}4D`,
              boxShadow: `0 0 36px ${activeColor}22`,
            }}
          />

          {/* Layered SVG Counter-Rotating Dashed Rings + Progress Arc */}
          <svg
            viewBox="0 0 280 280"
            className="absolute inset-0 w-full h-full pointer-events-none"
            aria-hidden="true"
          >
            {/* Outer dashed ring */}
            <g className="orb-spin-slow" style={{ transformOrigin: "140px 140px" }}>
              <circle
                cx="140"
                cy="140"
                r="128"
                fill="none"
                stroke={activeColor}
                strokeOpacity={status === "idle" ? 0.35 : 0.72}
                strokeWidth="2"
                strokeDasharray="12 10 4 10"
                style={{
                  animation: `spin ${status === "connecting" ? "3s" : "18s"} linear infinite`,
                  transformOrigin: "140px 140px",
                }}
              />
            </g>

            {/* Inner counter-rotating dashed ring */}
            <g className="orb-spin-reverse" style={{ transformOrigin: "140px 140px" }}>
              <circle
                cx="140"
                cy="140"
                r="106"
                fill="none"
                stroke={status === "listening" ? "#22D3EE" : activeColor}
                strokeOpacity={status === "idle" ? 0.25 : 0.55}
                strokeWidth="1.75"
                strokeDasharray="24 14"
                style={{
                  animation: `spin ${status === "connecting" ? "2s" : "12s"} linear infinite reverse`,
                  transformOrigin: "140px 140px",
                }}
              />
            </g>

            {/* Connecting Progress Arc */}
            {status === "connecting" && (
              <circle
                cx="140"
                cy="140"
                r="118"
                fill="none"
                stroke="#22D3EE"
                strokeWidth="4"
                strokeLinecap="round"
                strokeDasharray="190 560"
                style={{
                  animation: "spin 1.1s linear infinite",
                  transformOrigin: "140px 140px",
                }}
              />
            )}
          </svg>

          {/* Inner Core Sphere */}
          <div
            className="relative z-10 w-[144px] h-[144px] sm:w-[164px] sm:h-[164px] rounded-full border flex flex-col items-center justify-center gap-2 px-3 text-center transition-colors duration-300"
            style={{
              background:
                "radial-gradient(circle at 35% 30%, rgba(255,255,255,0.12), rgba(13,17,23,0.92) 72%)",
              borderColor: `${activeColor}88`,
              boxShadow: `inset 0 1px 12px ${activeColor}40, 0 0 28px ${activeColor}26`,
            }}
          >
            {status === "connecting" ? (
              <RefreshCw className="w-8 h-8 text-[#22D3EE] animate-spin" strokeWidth={1.75} />
            ) : status === "speaking" ? (
              <Volume2 className="w-8 h-8 text-[#22D3EE]" strokeWidth={1.75} />
            ) : status === "listening" ? (
              <Mic className="w-8 h-8 text-[#A78BFA]" strokeWidth={1.75} />
            ) : status === "text_only" ? (
              <Keyboard className="w-8 h-8 text-[#F59E0B]" strokeWidth={1.75} />
            ) : status === "error" ? (
              <AlertTriangle className="w-8 h-8 text-[#EF4444]" strokeWidth={1.75} />
            ) : (
              <Mic className="w-8 h-8 text-[#22D3EE]" strokeWidth={1.75} />
            )}

            <span className="text-xs font-mono uppercase tracking-wider text-slate-200 leading-tight">
              {status === "listening"
                ? labels?.listening || "LIVE AUDIO"
                : status === "speaking"
                ? labels?.speaking || "SPEAKING"
                : status === "connecting"
                ? "HANDSHAKE"
                : status === "text_only"
                ? labels?.textMode || "TEXT MODE"
                : status === "error"
                ? "RETRY"
                : labels?.startCall || "START CALL"}
            </span>

            {(status === "listening" || status === "speaking") && (
              <span className="inline-flex items-center gap-1 text-[11px] font-mono text-red-300">
                <MicOff className="w-3 h-3" /> Tap to stop
              </span>
            )}
          </div>
        </button>

        {/* Barge-in Chip */}
        {bargeInMs !== null && (
          <div className="absolute -bottom-2 z-20 px-3 py-1 rounded-full bg-[#0D1117] border border-[#22D3EE] text-[#22D3EE] text-xs font-mono font-semibold shadow-lg inline-flex items-center gap-1.5">
            <Zap className="w-3.5 h-3.5" />
            <span>Barge-in · stopped in {bargeInMs} ms</span>
          </div>
        )}
      </div>

      {/* Status Label + 32-Bar Waveform Strip */}
      <div className="mt-4 text-center max-w-sm">
        <div
          className="text-base font-display font-semibold"
          style={{ color: status === "idle" ? "var(--hud-text)" : activeColor }}
        >
          {statusLabel}
        </div>
        <div className="text-xs text-[var(--hud-text-muted)] mt-0.5">{subLabel}</div>
      </div>

      {/* 32-Bar Audio-Reactive Waveform */}
      <div
        className="mt-3.5 w-full max-w-[300px] h-9 px-3 rounded-xl border border-[var(--hud-border)] bg-[var(--hud-surface-subtle)] flex items-center justify-between gap-[3px]"
        aria-hidden="true"
      >
        {Array.from({ length: BAR_COUNT }).map((_, i) => (
          <div
            key={i}
            ref={(el) => {
              waveBarsRef.current[i] = el;
            }}
            className="flex-1 h-6 rounded-full origin-center transition-colors duration-200"
            style={{
              backgroundColor: activeColor,
              opacity: status === "idle" ? 0.35 : 0.85,
              transform: "scaleY(0.16)",
            }}
          />
        ))}
      </div>

      {/* Retry Mic / Retry Connect inline actions when needed */}
      {status === "text_only" && (
        <button
          type="button"
          onClick={onRetryMic}
          className="hud-btn mt-3 min-h-[56px] px-5 py-2.5 rounded-xl bg-[#F59E0B] hover:bg-amber-400 text-xs font-bold text-[#07090D] inline-flex items-center gap-2 shadow-md"
        >
          <Mic className="w-4 h-4" />
          <span>{labels?.retryMic || "Retry mic"}</span>
        </button>
      )}
    </div>
  );
};
