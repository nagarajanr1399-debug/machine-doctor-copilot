import React, { useEffect, useRef } from "react";
import { useReducedMotion } from "motion/react";
import { AudioWaveform, Mic, MicOff, Volume2 } from "lucide-react";
import type { Pcm24kPlayer } from "../../lib/audioClient";
import type { ConnectionStatus } from "../../types";
import type { UiStrings } from "../../i18n/strings";
import type { ShieldPulseMode } from "../avatar/HoloTechnicianAvatar";

export interface LiveOrbProps {
  status: ConnectionStatus;
  isThinking: boolean;
  lotoConfirmed: boolean;
  shieldPulse: ShieldPulseMode;
  bargeInMs: number | null;
  micLevelRef: React.MutableRefObject<number>;
  playerRef: React.MutableRefObject<Pcm24kPlayer | null>;
  reconnectLabel: string | null;
  labels: UiStrings;
  lastLatencyMs: number | null;
  p50LatencyMs: number | null;
  rnnoiseOn: boolean;
  rnnoiseReady: boolean | null;
  noiseOn: boolean;
  cameraActive: boolean;
  camStream: MediaStream | null;
  onOrbClick: () => void;
  onToggleRnnoise: () => void;
  onToggleNoise: () => void;
}

export const LiveOrb: React.FC<LiveOrbProps> = ({
  status,
  isThinking,
  lotoConfirmed,
  shieldPulse,
  bargeInMs,
  micLevelRef,
  playerRef,
  reconnectLabel,
  labels,
  lastLatencyMs,
  p50LatencyMs,
  rnnoiseOn,
  rnnoiseReady,
  noiseOn,
  cameraActive,
  camStream,
  onOrbClick,
  onToggleRnnoise,
  onToggleNoise,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const bgVideoRef = useRef<HTMLVideoElement | null>(null);
  const prefersReduced = Boolean(useReducedMotion());

  // Attach live camera stream as soft blurred background behind Orb during call
  useEffect(() => {
    const vid = bgVideoRef.current;
    if (!vid) return;
    if (cameraActive && camStream) {
      if (vid.srcObject !== camStream) {
        vid.srcObject = camStream;
      }
      void vid.play().catch(() => undefined);
    } else {
      vid.srcObject = null;
    }
  }, [cameraActive, camStream]);

  // Canvas 60fps fluid sphere animation (pauses when reduced-motion or tab hidden)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const size = 240;
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    let rafId = 0;
    let smoothLevel = 0;

    const drawFrame = (nowMs: number) => {
      const t = nowMs * 0.001;
      const cx = size / 2;
      const cy = size / 2;

      const out = playerRef.current?.getOutputLevel() || { level: 0, isPlaying: false, bars: [] };
      const mic = Math.min(1, Math.max(0, micLevelRef.current || 0));
      const rawEnergy =
        status === "speaking" || out.isPlaying
          ? Math.max(out.level, 0.28)
          : status === "listening"
          ? mic
          : isThinking
          ? 0.35
          : 0.06;
      smoothLevel += (rawEnergy - smoothLevel) * 0.16;

      ctx.clearRect(0, 0, size, size);

      // Ambient outer aura
      const auraR = 92 + (prefersReduced ? 0 : Math.sin(t * 1.4) * 4 + smoothLevel * 18);
      const auraGrad = ctx.createRadialGradient(cx, cy, 24, cx, cy, auraR + 20);
      if (shieldPulse === "red" || status === "error") {
        auraGrad.addColorStop(0, "rgba(239, 68, 68, 0.32)");
        auraGrad.addColorStop(0.6, "rgba(239, 68, 68, 0.10)");
        auraGrad.addColorStop(1, "rgba(239, 68, 68, 0)");
      } else if (isThinking) {
        auraGrad.addColorStop(0, "rgba(139, 92, 246, 0.34)");
        auraGrad.addColorStop(0.6, "rgba(34, 211, 238, 0.12)");
        auraGrad.addColorStop(1, "rgba(139, 92, 246, 0)");
      } else {
        auraGrad.addColorStop(0, "rgba(34, 211, 238, 0.28)");
        auraGrad.addColorStop(0.55, "rgba(139, 92, 246, 0.14)");
        auraGrad.addColorStop(1, "rgba(34, 211, 238, 0)");
      }
      ctx.fillStyle = auraGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, auraR + 20, 0, Math.PI * 2);
      ctx.fill();

      // Listening / speaking concentric ripples
      if (!prefersReduced && (status === "listening" || status === "speaking" || out.isPlaying)) {
        const ringCount = 2;
        for (let i = 0; i < ringCount; i++) {
          const phase = (t * (status === "speaking" ? 0.9 : 0.65) + i * 0.5) % 1;
          const r = 68 + phase * (34 + smoothLevel * 22);
          const alpha = (1 - phase) * (0.28 + smoothLevel * 0.35);
          ctx.strokeStyle =
            status === "speaking" || out.isPlaying
              ? `rgba(34, 211, 238, ${alpha.toFixed(3)})`
              : `rgba(139, 92, 246, ${alpha.toFixed(3)})`;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // Main fluid gradient sphere
      const baseR =
        66 +
        (prefersReduced
          ? 0
          : status === "speaking" || out.isPlaying
          ? smoothLevel * 12 + Math.sin(t * 6) * 2.5
          : status === "listening"
          ? smoothLevel * 9 + Math.sin(t * 2.2) * 2
          : Math.sin(t * 1.3) * 2.5);

      ctx.save();
      ctx.beginPath();
      const steps = 64;
      for (let i = 0; i <= steps; i++) {
        const angle = (i / steps) * Math.PI * 2;
        const wobble = prefersReduced
          ? 0
          : isThinking
          ? Math.sin(angle * 3 + t * 3.6) * 4.5 + Math.cos(angle * 2 - t * 2.4) * 3
          : status === "speaking" || out.isPlaying
          ? Math.sin(angle * 4 + t * 5.2) * (2.5 + smoothLevel * 7)
          : status === "listening"
          ? Math.sin(angle * 3 - t * 3.2) * (1.8 + smoothLevel * 5.5)
          : Math.sin(angle * 2 + t * 1.1) * 1.8;
        const r = baseR + wobble;
        const x = cx + Math.cos(angle) * r;
        const y = cy + Math.sin(angle) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();

      const shiftX = prefersReduced ? -18 : Math.cos(t * (isThinking ? 2.4 : 0.7)) * 22;
      const shiftY = prefersReduced ? -18 : Math.sin(t * (isThinking ? 2.1 : 0.6)) * 22;
      const sphereGrad = ctx.createRadialGradient(
        cx + shiftX - 10,
        cy + shiftY - 12,
        8,
        cx,
        cy,
        baseR + 12
      );
      if (shieldPulse === "red" || status === "error") {
        sphereGrad.addColorStop(0, "#FCA5A5");
        sphereGrad.addColorStop(0.45, "#EF4444");
        sphereGrad.addColorStop(1, "#7F1D1D");
      } else if (isThinking) {
        sphereGrad.addColorStop(0, "#C4B5FD");
        sphereGrad.addColorStop(0.45, "#8B5CF6");
        sphereGrad.addColorStop(1, "#164E63");
      } else {
        sphereGrad.addColorStop(0, "#67E8F9");
        sphereGrad.addColorStop(0.45, "#22D3EE");
        sphereGrad.addColorStop(0.82, "#8B5CF6");
        sphereGrad.addColorStop(1, "#1E1B4B");
      }
      ctx.fillStyle = sphereGrad;
      ctx.fill();

      // Subtle glass specular highlight
      const spec = ctx.createRadialGradient(cx - 22, cy - 26, 2, cx - 18, cy - 22, baseR * 0.72);
      spec.addColorStop(0, "rgba(255, 255, 255, 0.42)");
      spec.addColorStop(0.45, "rgba(255, 255, 255, 0.08)");
      spec.addColorStop(1, "rgba(255, 255, 255, 0)");
      ctx.fillStyle = spec;
      ctx.fill();
      ctx.restore();

      // Safety Ring Overlay (LOTO locked amber / Safety block red / LOTO confirmed subtle green)
      if (shieldPulse === "red" || status === "error") {
        const flashAlpha = prefersReduced ? 0.95 : 0.65 + 0.35 * Math.abs(Math.sin(t * 7));
        ctx.strokeStyle = `rgba(239, 68, 68, ${flashAlpha.toFixed(2)})`;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(cx, cy, baseR + 15, 0, Math.PI * 2);
        ctx.stroke();
      } else if (!lotoConfirmed || shieldPulse === "amber") {
        ctx.strokeStyle = "rgba(245, 158, 11, 0.78)";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(cx, cy, baseR + 14, 0, Math.PI * 2);
        ctx.stroke();
      } else if (lotoConfirmed) {
        ctx.strokeStyle = "rgba(34, 197, 94, 0.65)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx, cy, baseR + 14, 0, Math.PI * 2);
        ctx.stroke();
      }

      if (!prefersReduced && !document.hidden) {
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    drawFrame(performance.now());
    if (!prefersReduced) {
      rafId = requestAnimationFrame(drawFrame);
    }

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [status, isThinking, lotoConfirmed, shieldPulse, micLevelRef, playerRef, prefersReduced]);

  const statusText = reconnectLabel
    ? reconnectLabel
    : status === "speaking"
    ? labels.speaking
    : status === "listening"
    ? labels.listening
    : status === "connecting"
    ? "…"
    : status === "text_only"
    ? labels.textMode
    : labels.tapOnceTalk;

  const latencySec = lastLatencyMs !== null ? (lastLatencyMs / 1000).toFixed(2) : null;
  const p50Sec = p50LatencyMs !== null ? (p50LatencyMs / 1000).toFixed(2) : null;
  const latencyTone =
    lastLatencyMs === null
      ? "border-[var(--calm-border)] bg-[var(--calm-chip-bg)] text-[var(--calm-text-muted)]"
      : lastLatencyMs < 1000
      ? "border-[#22C55E]/40 bg-[#22C55E]/12 text-[#22C55E]"
      : lastLatencyMs < 1500
      ? "border-[#F59E0B]/45 bg-[#F59E0B]/12 text-[#F59E0B]"
      : "border-[#EF4444]/45 bg-[#EF4444]/12 text-[#EF4444]";

  const isLive = status === "listening" || status === "speaking" || status === "connecting";

  return (
    <div className="relative rounded-[20px] border border-[var(--calm-border)] bg-[var(--calm-surface)] overflow-hidden p-4 sm:p-5 flex flex-col items-center gap-3.5">
      {/* Live Camera Full-Bleed Blurred Background Behind Orb When Active */}
      {cameraActive && camStream && (
        <div className="absolute inset-0 pointer-events-none overflow-hidden" aria-hidden="true">
          <video
            ref={bgVideoRef}
            autoPlay
            playsInline
            muted
            className="w-full h-full object-cover scale-110 blur-xl opacity-35"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-[#0B0D10]/50 via-[#0B0D10]/35 to-[#0B0D10]/80" />
        </div>
      )}

      {/* Interactive Fluid Orb */}
      <button
        type="button"
        onClick={onOrbClick}
        aria-label={isLive ? "End call" : labels.startCall}
        className="relative z-10 group rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#22D3EE] transition-transform active:scale-[0.98]"
      >
        <canvas
          ref={canvasRef}
          className="w-[196px] h-[196px] sm:w-[228px] sm:h-[228px] block"
        />
        <span className="sr-only">{isLive ? "End call" : labels.startCall}</span>
      </button>

      {/* Status + Barge-in */}
      <div className="relative z-10 flex flex-col items-center gap-1 text-center">
        <div className="inline-flex items-center gap-2 text-sm font-medium text-[var(--calm-text)]">
          <span
            className={`w-2 h-2 rounded-full ${
              status === "error"
                ? "bg-[#EF4444]"
                : status === "speaking" || status === "listening"
                ? "bg-[#22D3EE]"
                : status === "text_only"
                ? "bg-[#F59E0B]"
                : "bg-slate-400"
            }`}
          />
          <span>{statusText}</span>
        </div>
        {bargeInMs !== null && (
          <span className="text-[11px] font-mono text-[#22D3EE] tabular-nums">
            ⚡ {bargeInMs} ms
          </span>
        )}
      </div>

      {/* Compact Latency Chip + RNNoise & Factory Noise Controls */}
      <div className="relative z-10 w-full flex flex-wrap items-center justify-center gap-2 pt-1">
        <div
          className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full border text-xs font-mono tabular-nums ${latencyTone}`}
          title="Last reply latency / session p50"
        >
          <span className="font-semibold">{latencySec !== null ? `${latencySec}s` : "—"}</span>
          <span className="opacity-60">·</span>
          <span className="text-[11px] opacity-85">
            p50 {p50Sec !== null ? `${p50Sec}s` : "—"}
          </span>
        </div>

        <button
          type="button"
          onClick={onToggleRnnoise}
          aria-pressed={rnnoiseOn}
          title={
            rnnoiseReady === false
              ? "RNNoise fallback"
              : rnnoiseOn
              ? "RNNoise ON"
              : "RNNoise OFF"
          }
          className={`calm-btn min-h-[56px] px-3 rounded-2xl border text-xs font-mono inline-flex items-center gap-1.5 ${
            rnnoiseOn
              ? "border-[#22D3EE]/50 bg-[#22D3EE]/12 text-[#22D3EE]"
              : "border-[var(--calm-border)] bg-[var(--calm-chip-bg)] text-[var(--calm-text-muted)]"
          }`}
        >
          {rnnoiseOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
          <span>RNNoise</span>
        </button>

        <button
          type="button"
          onClick={onToggleNoise}
          aria-pressed={noiseOn}
          title={labels.factoryNoise}
          className={`calm-btn min-h-[56px] px-3 rounded-2xl border text-xs inline-flex items-center gap-1.5 ${
            noiseOn
              ? "border-[#F59E0B]/55 bg-[#F59E0B]/14 text-[#F59E0B]"
              : "border-[var(--calm-border)] bg-[var(--calm-chip-bg)] text-[var(--calm-text-muted)]"
          }`}
        >
          {noiseOn ? <Volume2 className="w-4 h-4" /> : <AudioWaveform className="w-4 h-4" />}
          <span className="truncate max-w-[110px]">{labels.factoryNoise}</span>
        </button>
      </div>
    </div>
  );
};
