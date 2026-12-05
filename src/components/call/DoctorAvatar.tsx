import React, { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import type { Pcm24kPlayer } from "../../lib/audioClient";

export type DoctorAvatarState =
  | "idle"
  | "listening"
  | "thinking"
  | "speaking"
  | "stop"
  | "wo_created"
  | "reconnecting"
  | "error";

export type AvatarLookDirection = "center" | "left" | "right" | "up";

export interface DoctorAvatarProps {
  state: DoctorAvatarState;
  lookDirection?: AvatarLookDirection;
  micLevelRef: React.MutableRefObject<number>;
  playerRef: React.MutableRefObject<Pcm24kPlayer | null>;
  size?: "hero" | "call" | "compact";
  className?: string;
}

type MouthShape = "smile" | "closed" | "small" | "medium" | "wide" | "round" | "concerned";

const RING_COLORS: Record<DoctorAvatarState, { stroke: string; glow: string; bg: string }> = {
  idle: {
    stroke: "#22D3EE",
    glow: "rgba(34, 211, 238, 0.25)",
    bg: "from-[#0F172A] via-[#131C2E] to-[#0B1120]",
  },
  listening: {
    stroke: "#22D3EE",
    glow: "rgba(34, 211, 238, 0.42)",
    bg: "from-[#0B1928] via-[#0F2438] to-[#0B1120]",
  },
  thinking: {
    stroke: "#8B5CF6",
    glow: "rgba(139, 92, 246, 0.40)",
    bg: "from-[#17122B] via-[#1C1638] to-[#0F0E1D]",
  },
  speaking: {
    stroke: "#2DD4BF",
    glow: "rgba(45, 212, 191, 0.45)",
    bg: "from-[#0B1F26] via-[#102A33] to-[#0B1219]",
  },
  stop: {
    stroke: "#EF4444",
    glow: "rgba(239, 68, 68, 0.55)",
    bg: "from-[#2A0E12] via-[#221014] to-[#140A0C]",
  },
  wo_created: {
    stroke: "#22C55E",
    glow: "rgba(34, 197, 94, 0.50)",
    bg: "from-[#0A2416] via-[#0F2C1C] to-[#091810]",
  },
  reconnecting: {
    stroke: "#F59E0B",
    glow: "rgba(245, 158, 11, 0.42)",
    bg: "from-[#23190A] via-[#1D160B] to-[#120E08]",
  },
  error: {
    stroke: "#EF4444",
    glow: "rgba(239, 68, 68, 0.45)",
    bg: "from-[#271014] via-[#1D0D10] to-[#130A0C]",
  },
};

function renderMouth(shape: MouthShape) {
  switch (shape) {
    case "closed":
      return (
        <path
          d="M 142 183 Q 160 189 178 183"
          fill="none"
          stroke="#5C2D1B"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
      );
    case "smile":
      return (
        <g>
          <path
            d="M 139 180 Q 160 198 181 180 Q 160 185 139 180 Z"
            fill="#FFFFFF"
            stroke="#5C2D1B"
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
        </g>
      );
    case "small":
      return (
        <ellipse
          cx="160"
          cy="185"
          rx="11"
          ry="5.5"
          fill="#5C1D19"
          stroke="#4A2215"
          strokeWidth="2.2"
        />
      );
    case "medium":
      return (
        <g>
          <path
            d="M 143 180 Q 160 178 177 180 Q 175 196 160 196 Q 145 196 143 180 Z"
            fill="#5C1D19"
            stroke="#4A2215"
            strokeWidth="2.2"
          />
          <path d="M 147 181 L 173 181 L 171 185 L 149 185 Z" fill="#FFFFFF" />
          <ellipse cx="160" cy="193" rx="8" ry="3.2" fill="#D97777" />
        </g>
      );
    case "wide":
      return (
        <g>
          <path
            d="M 139 179 Q 160 176 181 179 Q 179 201 160 201 Q 141 201 139 179 Z"
            fill="#521614"
            stroke="#4A2215"
            strokeWidth="2.4"
          />
          <path d="M 144 180 L 176 180 L 174 186 L 146 186 Z" fill="#FFFFFF" />
          <ellipse cx="160" cy="197" rx="10" ry="4" fill="#E07B7B" />
        </g>
      );
    case "round":
      return (
        <g>
          <ellipse
            cx="160"
            cy="187"
            rx="10.5"
            ry="11"
            fill="#521614"
            stroke="#4A2215"
            strokeWidth="2.4"
          />
          <ellipse cx="160" cy="194" rx="5.5" ry="3" fill="#E07B7B" />
        </g>
      );
    case "concerned":
      return (
        <path
          d="M 144 190 Q 160 181 176 190"
          fill="none"
          stroke="#5C2D1B"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
      );
  }
}

export const DoctorAvatar: React.FC<DoctorAvatarProps> = ({
  state,
  lookDirection = "center",
  micLevelRef,
  playerRef,
  size = "call",
  className = "",
}) => {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const [mouthShape, setMouthShape] = useState<MouthShape>("smile");
  const [blinking, setBlinking] = useState(false);
  const [initialWave, setInitialWave] = useState(true);
  const [isMicHot, setIsMicHot] = useState(false);

  // Direct DOM refs for 60fps smooth transforms without React re-render overhead
  const breathGroupRef = useRef<SVGGElement | null>(null);
  const headGroupRef = useRef<SVGGElement | null>(null);
  const speakHandRef = useRef<SVGGElement | null>(null);
  const pulseRingRef = useRef<SVGCircleElement | null>(null);
  const lastMouthRef = useRef<MouthShape>("smile");
  const lastMicHotRef = useRef(false);

  // Gentle greeting wave on first load when idle
  useEffect(() => {
    if (prefersReducedMotion) {
      setInitialWave(false);
      return;
    }
    const timer = window.setTimeout(() => setInitialWave(false), 3600);
    return () => window.clearTimeout(timer);
  }, [prefersReducedMotion]);

  // Natural blinking every 3-6 seconds
  useEffect(() => {
    if (prefersReducedMotion) return;
    let blinkTimeout: number | null = null;
    let openTimeout: number | null = null;

    const scheduleNext = () => {
      const delay = 3000 + Math.random() * 3000;
      blinkTimeout = window.setTimeout(() => {
        setBlinking(true);
        openTimeout = window.setTimeout(() => {
          setBlinking(false);
          scheduleNext();
        }, 145);
      }, delay);
    };

    scheduleNext();
    return () => {
      if (blinkTimeout) window.clearTimeout(blinkTimeout);
      if (openTimeout) window.clearTimeout(openTimeout);
    };
  }, [prefersReducedMotion]);

  // 60fps loop: read-only AnalyserNode lip-sync + breathing + subtle nod/gesture
  useEffect(() => {
    let rafId = 0;

    const setMouthIfChanged = (next: MouthShape) => {
      if (lastMouthRef.current !== next) {
        lastMouthRef.current = next;
        setMouthShape(next);
      }
    };

    const tick = (now: number) => {
      const out = playerRef.current?.getOutputLevel() || { level: 0, isPlaying: false, bars: [] };
      const mic = micLevelRef.current || 0;
      const micHot = mic > 0.08;
      if (micHot !== lastMicHotRef.current) {
        lastMicHotRef.current = micHot;
        setIsMicHot(micHot);
      }

      // Determine 6-shape lip-sync from output audio amplitude
      if (state === "stop" || state === "error" || state === "reconnecting") {
        setMouthIfChanged("concerned");
      } else if (state === "speaking" || out.isPlaying) {
        const amp = out.level;
        const lowEnergy = out.bars.length > 4 ? (out.bars[1] + out.bars[2]) * 0.5 : 0;
        const highEnergy = out.bars.length > 10 ? (out.bars[6] + out.bars[7]) * 0.5 : 0;
        if (amp < 0.06) {
          setMouthIfChanged("closed");
        } else if (amp < 0.19) {
          setMouthIfChanged("small");
        } else if (amp < 0.36) {
          setMouthIfChanged(lowEnergy > highEnergy * 1.35 ? "round" : "medium");
        } else if (amp < 0.56) {
          setMouthIfChanged(lowEnergy > highEnergy * 1.25 ? "round" : "wide");
        } else {
          setMouthIfChanged("wide");
        }
      } else if (state === "thinking") {
        setMouthIfChanged("closed");
      } else if (state === "wo_created") {
        setMouthIfChanged("smile");
      } else {
        setMouthIfChanged("smile");
      }

      if (!prefersReducedMotion) {
        const t = now * 0.001;
        // Subtle breathing
        const breathY = Math.sin(t * 1.7) * 2.1;
        if (breathGroupRef.current) {
          breathGroupRef.current.setAttribute("transform", `translate(0, ${breathY.toFixed(2)})`);
        }

        // Head micro-motion: lean-in/nod while listening, slight tilt while thinking
        let headX = 0;
        let headY = breathY * 0.6;
        let headRot = 0;
        if (state === "listening") {
          headY += micHot ? Math.sin(t * 5.2) * 2.4 + 2.5 : Math.sin(t * 2.1) * 1.1 + 1.5;
          headRot = micHot ? Math.sin(t * 2.6) * 2.8 : 1.5;
        } else if (state === "thinking") {
          headRot = -3.2;
          headY -= 1.5;
        } else if (state === "speaking") {
          headRot = Math.sin(t * 3.1) * (1.2 + out.level * 3.2);
          headY += Math.sin(t * 4.4) * (0.8 + out.level * 1.8);
        } else if (state === "stop") {
          headRot = 0;
        } else if (state === "wo_created") {
          headRot = Math.sin(t * 4) * 2.5;
        } else if (state === "reconnecting" || state === "error") {
          headRot = Math.sin(t * 1.6) * 2;
        } else {
          headRot = Math.sin(t * 0.9) * 1.2;
        }

        if (headGroupRef.current) {
          headGroupRef.current.setAttribute(
            "transform",
            `translate(${headX.toFixed(2)}, ${headY.toFixed(2)}) rotate(${headRot.toFixed(2)} 160 155)`
          );
        }

        if (speakHandRef.current && state === "speaking") {
          const gY = -out.level * 12 + Math.sin(t * 5.5) * 3.5;
          const gRot = Math.sin(t * 4.2) * (4 + out.level * 10);
          speakHandRef.current.setAttribute(
            "transform",
            `translate(0, ${gY.toFixed(2)}) rotate(${gRot.toFixed(2)} 245 270)`
          );
        }

        if (pulseRingRef.current) {
          const energy =
            state === "speaking" ? out.level : state === "listening" ? mic : 0;
          const sw = 4 + energy * 7;
          pulseRingRef.current.setAttribute("stroke-width", sw.toFixed(2));
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [micLevelRef, playerRef, prefersReducedMotion, state]);

  // Eye pupil offsets
  const resolvedLook: AvatarLookDirection = state === "thinking" ? "up" : lookDirection;
  const pupilOffset =
    resolvedLook === "left"
      ? { x: -3.2, y: 0.5 }
      : resolvedLook === "right"
      ? { x: 3.2, y: 0.5 }
      : resolvedLook === "up"
      ? { x: 1.5, y: -3.2 }
      : { x: 0, y: 0 };

  const ring = RING_COLORS[state];
  const sizeClass =
    size === "hero"
      ? "w-64 h-64 sm:w-72 sm:h-72"
      : size === "compact"
      ? "w-44 h-44"
      : "w-full max-w-[330px] aspect-[320/335]";

  const showWave = state === "idle" && initialWave && !prefersReducedMotion;
  const showEarCup = state === "listening" && isMicHot;
  const showChinHand = state === "thinking";
  const showStopPalm = state === "stop";
  const showThumbsUp = state === "wo_created";
  const showSpeakingHand = state === "speaking";
  const showSpinner = state === "reconnecting" || state === "error";

  return (
    <div
      className={`relative mx-auto flex items-center justify-center select-none ${sizeClass} ${className}`}
      role="img"
      aria-label={`Machine Doctor AI engineer — ${state}`}
    >
      {/* Ambient radial glow matching active state */}
      <div
        className="absolute inset-3 rounded-full pointer-events-none transition-colors duration-300"
        style={{
          background: `radial-gradient(circle, ${ring.glow} 0%, transparent 72%)`,
        }}
        aria-hidden="true"
      />

      {/* Crisp AI Assistant Badge — unmistakable AI disclosure */}
      <div
        className="absolute top-2.5 right-2.5 z-20 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#0F172A]/95 border-2 border-[#22D3EE] text-[#F8FAFC] text-[11px] font-mono font-extrabold tracking-wider shadow-lg"
        title="AI Assistant"
      >
        <span className="w-2 h-2 rounded-full bg-[#22D3EE]" aria-hidden="true" />
        <span>AI</span>
      </div>

      {/* Main Portrait Frame */}
      <div
        className={`relative w-full h-full rounded-[32px] overflow-hidden bg-gradient-to-b ${ring.bg} border-2 shadow-2xl transition-colors duration-300`}
        style={{ borderColor: ring.stroke }}
      >
        <svg viewBox="0 0 320 340" className="w-full h-full block" aria-hidden="true">
          <defs>
            <linearGradient id="md-skin" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#D19461" />
              <stop offset="100%" stopColor="#B87643" />
            </linearGradient>
            <linearGradient id="md-skin-shadow" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#A96839" />
              <stop offset="100%" stopColor="#8F542A" />
            </linearGradient>
            <linearGradient id="md-helmet" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FDE047" />
              <stop offset="55%" stopColor="#FACC15" />
              <stop offset="100%" stopColor="#CA8A04" />
            </linearGradient>
            <linearGradient id="md-vest" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#BEF264" />
              <stop offset="100%" stopColor="#84CC16" />
            </linearGradient>
            <linearGradient id="md-shirt" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1E3A5F" />
              <stop offset="100%" stopColor="#0F1F38" />
            </linearGradient>
          </defs>

          {/* Subtle Workshop Bokeh Backdrop */}
          <circle cx="52" cy="64" r="36" fill={ring.stroke} fillOpacity="0.08" />
          <circle cx="272" cy="96" r="46" fill={ring.stroke} fillOpacity="0.06" />

          {/* Reactive Energy Halo Ring behind Engineer */}
          <circle
            ref={pulseRingRef}
            cx="160"
            cy="158"
            r="116"
            fill="none"
            stroke={ring.stroke}
            strokeOpacity={state === "stop" || state === "wo_created" ? "0.75" : "0.35"}
            strokeWidth="4"
          />

          {/* Spinner Arc for Reconnecting / Error */}
          {showSpinner && (
            <g className={prefersReducedMotion ? "" : "origin-center animate-spin"} style={{ transformOrigin: "160px 158px" }}>
              <circle
                cx="160"
                cy="158"
                r="122"
                fill="none"
                stroke={ring.stroke}
                strokeWidth="5"
                strokeLinecap="round"
                strokeDasharray="95 290"
              />
            </g>
          )}

          {/* Shoulders, Shirt & Hi-Vis Safety Vest (Breathing Group) */}
          <g ref={breathGroupRef}>
            {/* Dark Navy Work Shirt Base */}
            <path
              d="M 52 340 C 56 266 90 236 160 236 C 230 236 264 266 268 340 Z"
              fill="url(#md-shirt)"
            />

            {/* Shirt Collar */}
            <path d="M 134 236 L 160 264 L 186 236 Z" fill="#0B1628" />
            <path d="M 132 235 L 154 256 L 141 264 L 122 246 Z" fill="#2B4F7E" />
            <path d="M 188 235 L 166 256 L 179 264 L 198 246 Z" fill="#2B4F7E" />

            {/* Hi-Vis Safety Vest Left & Right Panels */}
            <path
              d="M 68 340 L 76 260 C 90 245 108 240 124 238 L 146 286 L 146 340 Z"
              fill="url(#md-vest)"
            />
            <path
              d="M 252 340 L 244 260 C 230 245 212 240 196 238 L 174 286 L 174 340 Z"
              fill="url(#md-vest)"
            />
            {/* Vest Center Zipper Seam */}
            <line x1="160" y1="268" x2="160" y2="340" stroke="#334155" strokeWidth="3" />

            {/* Reflective Silver Safety Stripes */}
            <path d="M 88 248 L 116 242 L 130 340 L 106 340 Z" fill="#E2E8F0" fillOpacity="0.88" />
            <path d="M 232 248 L 204 242 L 190 340 L 214 340 Z" fill="#E2E8F0" fillOpacity="0.88" />
            <rect x="70" y="302" width="76" height="14" rx="2" fill="#F8FAFC" fillOpacity="0.9" />
            <rect x="174" y="302" width="76" height="14" rx="2" fill="#F8FAFC" fillOpacity="0.9" />

            {/* Lanyard & ID Badge with Wrench Icon */}
            <path
              d="M 132 238 L 114 294"
              stroke="#0EA5E9"
              strokeWidth="4"
              strokeLinecap="round"
            />
            <g transform="translate(96, 286)">
              <rect
                x="0"
                y="0"
                width="36"
                height="44"
                rx="6"
                fill="#FFFFFF"
                stroke="#0F172A"
                strokeWidth="2"
              />
              <rect x="0" y="0" width="36" height="10" rx="4" fill="#0284C7" />
              {/* Tiny Wrench Icon inside ID Badge */}
              <path
                d="M 22 18 a 4.5 4.5 0 0 0 -5.6 5.6 l -5.4 5.4 a 1.8 1.8 0 0 0 2.5 2.5 l 5.4 -5.4 a 4.5 4.5 0 0 0 5.6 -5.6 l -2.4 2.4 l -2.5 -2.5 z"
                fill="#0F172A"
              />
              <rect x="6" y="36" width="24" height="3" rx="1.5" fill="#94A3B8" />
            </g>

            {/* Neck */}
            <path
              d="M 140 208 L 180 208 L 184 244 Q 160 258 136 244 Z"
              fill="url(#md-skin-shadow)"
            />
          </g>

          {/* Head + Helmet + Face Group */}
          <g ref={headGroupRef}>
            {/* Ears */}
            <ellipse cx="103" cy="154" rx="10" ry="16" fill="#B87643" />
            <ellipse cx="217" cy="154" rx="10" ry="16" fill="#B87643" />
            <path d="M 101 148 Q 97 154 102 160" fill="none" stroke="#8F542A" strokeWidth="2.2" />
            <path d="M 219 148 Q 223 154 218 160" fill="none" stroke="#8F542A" strokeWidth="2.2" />

            {/* Head Oval */}
            <path
              d="M 106 132 C 106 94 214 94 214 132 C 214 186 196 220 160 220 C 124 220 106 186 106 132 Z"
              fill="url(#md-skin)"
            />

            {/* Short Neat Dark Hair Sideburns under Helmet */}
            <path d="M 105 118 Q 108 142 113 148 L 116 122 Z" fill="#1E1B18" />
            <path d="M 215 118 Q 212 142 207 148 L 204 122 Z" fill="#1E1B18" />

            {/* Warm Cheek Shading */}
            <ellipse cx="128" cy="168" rx="11" ry="6" fill="#D97757" fillOpacity="0.22" />
            <ellipse cx="192" cy="168" rx="11" ry="6" fill="#D97757" fillOpacity="0.22" />

            {/* Eyebrows — adapt to state */}
            {state === "stop" || state === "error" ? (
              <>
                <path
                  d="M 122 132 Q 135 130 147 137"
                  fill="none"
                  stroke="#1E1B18"
                  strokeWidth="4.6"
                  strokeLinecap="round"
                />
                <path
                  d="M 198 132 Q 185 130 173 137"
                  fill="none"
                  stroke="#1E1B18"
                  strokeWidth="4.6"
                  strokeLinecap="round"
                />
              </>
            ) : state === "reconnecting" ? (
              <>
                <path
                  d="M 122 136 Q 134 128 146 131"
                  fill="none"
                  stroke="#1E1B18"
                  strokeWidth="4.4"
                  strokeLinecap="round"
                />
                <path
                  d="M 198 136 Q 186 128 174 131"
                  fill="none"
                  stroke="#1E1B18"
                  strokeWidth="4.4"
                  strokeLinecap="round"
                />
              </>
            ) : (
              <>
                <path
                  d="M 122 134 Q 135 126 148 132"
                  fill="none"
                  stroke="#1E1B18"
                  strokeWidth="4.6"
                  strokeLinecap="round"
                />
                <path
                  d="M 198 134 Q 185 126 172 132"
                  fill="none"
                  stroke="#1E1B18"
                  strokeWidth="4.6"
                  strokeLinecap="round"
                />
              </>
            )}

            {/* Eyes with Blink + Pupil Tracking */}
            {blinking ? (
              <>
                <path
                  d="M 124 148 Q 136 153 148 148"
                  fill="none"
                  stroke="#1E1B18"
                  strokeWidth="3.4"
                  strokeLinecap="round"
                />
                <path
                  d="M 172 148 Q 184 153 196 148"
                  fill="none"
                  stroke="#1E1B18"
                  strokeWidth="3.4"
                  strokeLinecap="round"
                />
              </>
            ) : (
              <>
                {/* Left Eye */}
                <ellipse cx="136" cy="148" rx="11.5" ry="9.2" fill="#FFFFFF" />
                <circle
                  cx={136 + pupilOffset.x}
                  cy={148 + pupilOffset.y}
                  r="5.6"
                  fill="#231812"
                />
                <circle
                  cx={138 + pupilOffset.x * 0.7}
                  cy={145.8 + pupilOffset.y * 0.7}
                  r="2.1"
                  fill="#FFFFFF"
                />
                {/* Right Eye */}
                <ellipse cx="184" cy="148" rx="11.5" ry="9.2" fill="#FFFFFF" />
                <circle
                  cx={184 + pupilOffset.x}
                  cy={148 + pupilOffset.y}
                  r="5.6"
                  fill="#231812"
                />
                <circle
                  cx={186 + pupilOffset.x * 0.7}
                  cy={145.8 + pupilOffset.y * 0.7}
                  r="2.1"
                  fill="#FFFFFF"
                />
              </>
            )}

            {/* Nose */}
            <path
              d="M 160 147 L 156 165 Q 160 169 166 165"
              fill="none"
              stroke="#8F542A"
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* Neat Friendly Mustache */}
            <path
              d="M 140 176 Q 150 168 160 173 Q 170 168 180 176 Q 170 175 160 177 Q 150 175 140 176 Z"
              fill="#1E1B18"
            />

            {/* Dynamic 6-Shape Mouth */}
            {renderMouth(mouthShape)}

            {/* Yellow Industrial Safety Helmet */}
            <g>
              {/* Dome */}
              <path
                d="M 98 116 C 98 62 126 42 160 42 C 194 42 222 62 222 116 Z"
                fill="url(#md-helmet)"
                stroke="#A16207"
                strokeWidth="2.5"
              />
              {/* Center Helmet Ridge */}
              <path
                d="M 146 44 C 146 40 174 40 174 44 L 178 106 L 142 106 Z"
                fill="#FEF08A"
                fillOpacity="0.65"
              />
              {/* Reflective Front Safety Band */}
              <rect x="134" y="82" width="52" height="11" rx="5.5" fill="#F8FAFC" fillOpacity="0.92" />
              {/* Small Safety Cross Emblem on Helmet */}
              <rect x="157" y="57" width="6" height="16" rx="1.5" fill="#0F172A" fillOpacity="0.75" />
              <rect x="152" y="62" width="16" height="6" rx="1.5" fill="#0F172A" fillOpacity="0.75" />
              {/* Helmet Brim */}
              <path
                d="M 88 115 Q 160 100 232 115 Q 234 124 222 125 Q 160 112 98 125 Q 86 124 88 115 Z"
                fill="#EAB308"
                stroke="#A16207"
                strokeWidth="2.2"
              />
            </g>
          </g>

          {/* ===== STATE GESTURE OVERLAYS (Communicate clearly even without reading) ===== */}

          {/* 1) IDLE FIRST LOAD: Gentle Waving Hand */}
          {showWave && (
            <motion.g
              initial={{ rotate: -10, y: 12 }}
              animate={{ rotate: [0, 18, -8, 16, 0], y: 0 }}
              transition={{ duration: 1.4, repeat: 2, ease: "easeInOut" }}
              style={{ transformOrigin: "264px 270px" }}
            >
              <path
                d="M 244 268 C 238 250 242 224 252 222 C 258 221 259 235 260 240 C 261 224 268 216 273 219 C 278 221 275 238 274 242 C 277 228 284 224 288 228 C 292 232 286 248 283 254 C 287 248 294 247 296 253 C 298 259 286 278 272 284 C 256 289 248 282 244 268 Z"
                fill="url(#md-skin)"
                stroke="#8F542A"
                strokeWidth="2.4"
              />
            </motion.g>
          )}

          {/* 2) LISTENING (Mic active): Hand Cupped to Ear */}
          {showEarCup && (
            <motion.g
              initial={prefersReducedMotion ? false : { opacity: 0, x: 16, y: 20 }}
              animate={{ opacity: 1, x: 0, y: 0 }}
              transition={{ duration: 0.25 }}
            >
              <path
                d="M 222 156 C 234 140 246 142 248 156 C 250 172 240 188 224 188 C 218 188 216 176 220 166 Z"
                fill="url(#md-skin)"
                stroke="#8F542A"
                strokeWidth="2.4"
              />
              {/* Sound wave arcs near ear */}
              <path
                d="M 258 148 Q 268 160 258 174"
                fill="none"
                stroke="#22D3EE"
                strokeWidth="3.5"
                strokeLinecap="round"
              />
              <path
                d="M 269 140 Q 283 160 269 182"
                fill="none"
                stroke="#22D3EE"
                strokeOpacity="0.6"
                strokeWidth="3.5"
                strokeLinecap="round"
              />
            </motion.g>
          )}

          {/* 3) THINKING: Hand on Chin + Animated Floating Dots */}
          {showChinHand && (
            <g>
              <path
                d="M 142 226 C 142 214 156 212 168 214 C 180 216 184 226 176 236 C 166 246 146 242 142 226 Z"
                fill="url(#md-skin)"
                stroke="#8F542A"
                strokeWidth="2.4"
              />
              <path
                d="M 148 218 L 146 206 C 146 202 153 202 154 206 L 156 216"
                fill="url(#md-skin)"
                stroke="#8F542A"
                strokeWidth="2.2"
              />
              {/* Thought Dots */}
              {[0, 1, 2].map((idx) => (
                <motion.circle
                  key={idx}
                  cx={246 + idx * 18}
                  cy={84 - idx * 8}
                  r={5 + idx * 1.4}
                  fill="#A78BFA"
                  animate={
                    prefersReducedMotion
                      ? undefined
                      : { opacity: [0.35, 1, 0.35], y: [0, -5, 0] }
                  }
                  transition={{
                    duration: 1.1,
                    repeat: Infinity,
                    delay: idx * 0.22,
                    ease: "easeInOut",
                  }}
                />
              ))}
            </g>
          )}

          {/* 4) SPEAKING: Expressive Open Hand Gesture */}
          {showSpeakingHand && (
            <g ref={speakHandRef}>
              <path
                d="M 232 278 C 228 262 238 244 252 246 C 264 248 272 260 266 276 C 261 288 238 292 232 278 Z"
                fill="url(#md-skin)"
                stroke="#8F542A"
                strokeWidth="2.4"
              />
            </g>
          )}

          {/* 5) LOTO REQUIRED / SAFETY BLOCK: Raised Open Palm STOP Gesture */}
          {showStopPalm && (
            <motion.g
              initial={prefersReducedMotion ? false : { scale: 0.75, y: 24 }}
              animate={{ scale: 1, y: 0 }}
              transition={{ type: "spring", stiffness: 320, damping: 20 }}
              style={{ transformOrigin: "248px 232px" }}
            >
              {/* Red Stop Halo behind Palm */}
              <circle
                cx="250"
                cy="228"
                r="46"
                fill="#EF4444"
                fillOpacity="0.22"
                stroke="#EF4444"
                strokeWidth="3.5"
              />
              {/* Open Palm Stop Hand */}
              <path
                d="M 224 246 L 222 212 C 222 206 230 206 231 212 L 233 226 L 234 196 C 234 190 243 190 243 196 L 244 224 L 247 192 C 247 186 256 186 256 192 L 256 224 L 260 198 C 260 192 268 193 268 199 L 266 232 L 273 219 C 276 214 284 218 280 225 L 270 250 C 264 264 232 264 224 246 Z"
                fill="url(#md-skin)"
                stroke="#7F1D1D"
                strokeWidth="2.8"
                strokeLinejoin="round"
              />
            </motion.g>
          )}

          {/* 6) WORK ORDER CREATED: Big Friendly Thumbs-Up */}
          {showThumbsUp && (
            <motion.g
              initial={prefersReducedMotion ? false : { scale: 0.7, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              transition={{ type: "spring", stiffness: 340, damping: 18 }}
              style={{ transformOrigin: "252px 236px" }}
            >
              <circle
                cx="252"
                cy="236"
                r="42"
                fill="#22C55E"
                fillOpacity="0.22"
                stroke="#22C55E"
                strokeWidth="3.5"
              />
              <path
                d="M 232 240 L 246 240 L 252 212 C 254 204 263 204 264 214 L 262 232 L 274 232 C 280 232 282 239 278 245 L 274 259 C 272 264 266 266 260 266 L 232 266 Z"
                fill="url(#md-skin)"
                stroke="#14532D"
                strokeWidth="2.6"
                strokeLinejoin="round"
              />
            </motion.g>
          )}
        </svg>
      </div>
    </div>
  );
};
