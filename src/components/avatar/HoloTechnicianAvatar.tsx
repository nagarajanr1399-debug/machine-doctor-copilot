import React, { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Keyboard,
  Lock,
  Mic,
  MicOff,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Volume2,
  Zap,
} from "lucide-react";
import { Pcm24kPlayer } from "../../lib/audioClient";
import { ConnectionStatus } from "../../types";

export interface HoloOrbLabels {
  startCall: string;
  tapOnceTalk: string;
  listening: string;
  speaking: string;
  textMode: string;
  retryMic: string;
}

export type ShieldPulseMode = "none" | "amber" | "green" | "red";

interface Props {
  status: ConnectionStatus;
  isThinking: boolean;
  lotoConfirmed: boolean;
  shieldPulse: ShieldPulseMode;
  lotoShockwaveKey?: number;
  focusMode?: boolean;
  bargeInMs: number | null;
  micLevelRef: React.MutableRefObject<number>;
  playerRef: React.MutableRefObject<Pcm24kPlayer | null>;
  errorMessage?: string | null;
  reconnectLabel?: string | null;
  labels?: HoloOrbLabels;
  onOrbClick: () => void;
  onRetryMic: () => void;
}

const BAR_COUNT = 32;

// 6 distinct holographic mouth viseme paths centered around (160, 153)
const MOUTH_SHAPES = [
  "M 144 153 Q 160 155 176 153 Q 160 154 144 153 Z",
  "M 145 153 Q 160 148 175 153 Q 160 158 145 153 Z",
  "M 143 152 Q 160 144 177 152 Q 160 163 143 152 Z",
  "M 139 152 Q 160 145 181 152 Q 160 161 139 152 Z",
  "M 149 152 Q 160 141 171 152 Q 160 167 149 152 Z",
  "M 141 151 Q 160 139 179 151 Q 160 170 141 151 Z",
] as const;

const MOUTH_CORE_SHAPES = [
  "M 149 153 L 171 153",
  "M 149 153 Q 160 151 171 153",
  "M 148 153 Q 160 156 172 153",
  "M 145 153 Q 160 155 175 153",
  "M 152 153 Q 160 158 168 153",
  "M 147 153 Q 160 159 173 153",
] as const;

const PARTICLES = [
  { x: 64, y: 248, r: 1.6, delay: "0s" },
  { x: 92, y: 268, r: 1.3, delay: "0.9s" },
  { x: 118, y: 256, r: 1.8, delay: "1.7s" },
  { x: 204, y: 262, r: 1.4, delay: "0.4s" },
  { x: 228, y: 244, r: 1.7, delay: "1.3s" },
  { x: 252, y: 266, r: 1.2, delay: "2.1s" },
  { x: 78, y: 178, r: 1.3, delay: "1.9s" },
  { x: 242, y: 184, r: 1.4, delay: "0.7s" },
];

export const HoloTechnicianAvatar: React.FC<Props> = ({
  status,
  isThinking,
  lotoConfirmed,
  shieldPulse,
  lotoShockwaveKey = 0,
  focusMode = false,
  bargeInMs,
  micLevelRef,
  playerRef,
  errorMessage,
  reconnectLabel,
  labels,
  onOrbClick,
  onRetryMic,
}) => {
  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(() =>
    typeof window !== "undefined" &&
    Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches)
  );
  const [lowFpsStatic, setLowFpsStatic] = useState(false);

  const bustGroupRef = useRef<SVGGElement | null>(null);
  const headGroupRef = useRef<SVGGElement | null>(null);
  const visorBarRef = useRef<SVGRectElement | null>(null);
  const mouthOuterRef = useRef<SVGPathElement | null>(null);
  const mouthInnerRef = useRef<SVGPathElement | null>(null);
  const auraGlowRef = useRef<HTMLDivElement | null>(null);
  const waveBarsRef = useRef<Array<HTMLDivElement | null>>([]);
  const lastVisemeRef = useRef<number>(-1);
  const smoothTiltRef = useRef<number>(0);

  // Track prefers-reduced-motion dynamically
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = () => setPrefersReducedMotion(mq.matches);
    mq.addEventListener?.("change", onChange);
    return () => mq.removeEventListener?.("change", onChange);
  }, []);

  // 60fps animation & read-only AnalyserNode lip-sync + idle breathing when no call
  // Keeps Holo Technician avatar ALWAYS visible (freezes animation if reduced-motion or sustained <30 FPS)
  useEffect(() => {
    if (prefersReducedMotion || lowFpsStatic) return;

    let rafId = 0;
    let frames = 0;
    let windowStart = performance.now();
    let lowFpsAccumMs = 0;
    let warmupDone = false;
    const mountTime = windowStart;

    const tick = (now: number) => {
      rafId = window.requestAnimationFrame(tick);
      if (document.hidden) {
        windowStart = now;
        frames = 0;
        return;
      }

      frames += 1;
      const elapsed = now - windowStart;
      if (!warmupDone && now - mountTime > 1500) {
        warmupDone = true;
        windowStart = now;
        frames = 0;
      } else if (warmupDone && elapsed >= 1000) {
        const fps = (frames * 1000) / elapsed;
        if (fps < 24) {
          lowFpsAccumMs += elapsed;
          if (lowFpsAccumMs >= 3000) {
            setLowFpsStatic(true);
            return;
          }
        } else {
          lowFpsAccumMs = 0;
        }
        windowStart = now;
        frames = 0;
      }

      const playback = playerRef.current?.getOutputLevel() ?? {
        level: 0,
        isPlaying: false,
        bars: [],
      };
      const micNorm = Math.min(1, Math.max(0, micLevelRef.current));
      const energy = playback.isPlaying ? Math.max(0.18, playback.level) : micNorm;

      // Idle & active breathing (compositor transform only)
      const breatheY = Math.sin(now * 0.0022) * 3.4;
      if (bustGroupRef.current) {
        bustGroupRef.current.style.transform = `translate3d(0, ${breatheY.toFixed(2)}px, 0)`;
      }

      // Attentive head tilt when technician speaks, subtle idle sway otherwise
      const targetTilt =
        micNorm > 0.05 && !playback.isPlaying
          ? Math.sin(now * 0.0045) * Math.min(6.5, micNorm * 9.5)
          : Math.sin(now * 0.0014) * 1.2;
      smoothTiltRef.current += (targetTilt - smoothTiltRef.current) * 0.16;
      const headNodY = playback.isPlaying
        ? -playback.level * 2.5
        : micNorm > 0.06
        ? micNorm * 2.2
        : 0;
      if (headGroupRef.current) {
        headGroupRef.current.style.transform = `translate3d(0, ${headNodY.toFixed(2)}px, 0) rotate(${smoothTiltRef.current.toFixed(2)}deg)`;
      }

      if (visorBarRef.current) {
        visorBarRef.current.style.opacity = `${Math.min(1, 0.58 + energy * 0.42).toFixed(2)}`;
      }

      if (auraGlowRef.current) {
        const scale = 0.96 + energy * 0.16;
        auraGlowRef.current.style.transform = `scale(${scale.toFixed(3)})`;
        auraGlowRef.current.style.opacity = `${Math.min(0.95, 0.42 + energy * 0.53).toFixed(2)}`;
      }

      // 6-shape lip-sync driven by playback AnalyserNode frequency bins
      let viseme = 0;
      if (playback.isPlaying && playback.level > 0.035) {
        const b = playback.bars;
        const lowMid = b.length >= 4 ? (b[0] + b[1] + b[2] + b[3]) / 4 : playback.level;
        const highMid =
          b.length >= 12 ? (b[4] + b[6] + b[8] + b[10]) / 4 : playback.level * 0.6;

        if (playback.level > 0.62) {
          viseme = 5;
        } else if (playback.level > 0.4) {
          viseme = highMid > lowMid * 0.92 ? 3 : 4;
        } else if (playback.level > 0.2) {
          viseme = highMid > lowMid ? 3 : 2;
        } else {
          viseme = 1;
        }
      }

      if (viseme !== lastVisemeRef.current) {
        lastVisemeRef.current = viseme;
        if (mouthOuterRef.current) {
          mouthOuterRef.current.setAttribute("d", MOUTH_SHAPES[viseme]);
          mouthOuterRef.current.style.fillOpacity =
            viseme === 0 ? "0.18" : `${(0.28 + viseme * 0.1).toFixed(2)}`;
        }
        if (mouthInnerRef.current) {
          mouthInnerRef.current.setAttribute("d", MOUTH_CORE_SHAPES[viseme]);
          mouthInnerRef.current.style.opacity = viseme === 0 ? "0.45" : "1";
        }
      }

      // 32-bar audio waveform strip
      for (let i = 0; i < BAR_COUNT; i++) {
        const barEl = waveBarsRef.current[i];
        if (!barEl) continue;

        let heightFactor = 0.14;
        if (playback.isPlaying && playback.bars.length > 0) {
          const idx = Math.floor((i / BAR_COUNT) * playback.bars.length);
          const v = playback.bars[idx] ?? playback.level;
          heightFactor = 0.18 + Math.min(1, v * 1.35) * 0.82;
        } else if (status === "listening" || status === "speaking") {
          const wave = Math.sin(now * 0.008 + i * 0.45) * 0.5 + 0.5;
          heightFactor = 0.14 + micNorm * (0.35 + wave * 0.65);
        } else if (status === "connecting" || isThinking) {
          const wave = Math.sin(now * 0.01 + i * 0.5) * 0.5 + 0.5;
          heightFactor = 0.16 + wave * 0.28;
        } else {
          const gentle = Math.sin(now * 0.003 + i * 0.35) * 0.5 + 0.5;
          heightFactor = 0.1 + gentle * 0.08;
        }

        barEl.style.transform = `scaleY(${Math.max(0.12, Math.min(1, heightFactor)).toFixed(3)})`;
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [prefersReducedMotion, lowFpsStatic, micLevelRef, playerRef, status, isThinking]);

  const isGlitch = bargeInMs !== null;
  const activeColor =
    shieldPulse === "red" || status === "error"
      ? "#EF4444"
      : shieldPulse === "amber" || status === "text_only"
      ? "#F59E0B"
      : shieldPulse === "green"
      ? "#22C55E"
      : status === "speaking"
      ? "#22D3EE"
      : status === "listening"
      ? "#38BDF8"
      : "#22D3EE";

  const holoStroke =
    shieldPulse === "red"
      ? "#F87171"
      : shieldPulse === "amber"
      ? "#FBBF24"
      : "#22D3EE";

  const shieldStroke =
    shieldPulse === "red"
      ? "#EF4444"
      : shieldPulse === "green"
      ? "#22C55E"
      : "#F59E0B";

  const shieldInnerStroke =
    shieldPulse === "red"
      ? "#FCA5A5"
      : shieldPulse === "green"
      ? "#86EFAC"
      : "#FDE68A";

  const shieldFill =
    shieldPulse === "red"
      ? "rgba(239,68,68,0.08)"
      : shieldPulse === "green"
      ? "rgba(34,197,94,0.08)"
      : "rgba(245,158,11,0.08)";

  const shieldClass =
    shieldPulse === "red"
      ? "holo-shield-red"
      : shieldPulse === "green"
      ? "holo-shield-green"
      : "holo-shield-amber";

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

  const ctaLabel =
    status === "listening"
      ? labels?.listening || "LIVE AUDIO"
      : status === "speaking"
      ? labels?.speaking || "SPEAKING"
      : status === "connecting"
      ? "HANDSHAKE"
      : status === "text_only"
      ? labels?.textMode || "TEXT MODE"
      : status === "error"
      ? "RETRY"
      : labels?.startCall || "START CALL";

  const showRotatingHalo = isThinking || status === "connecting";
  const isIdle = status === "idle";
  const isLive = status === "listening" || status === "speaking";

  return (
    <div className="flex flex-col items-center justify-center py-1 select-none flex-1 min-w-0">
      {/* Holo Technician Hologram Stage + Attached Glowing CTA Dock */}
      <div className="relative flex flex-col items-center justify-center">
        {/* Interactive Hologram Projection Stage */}
        <div
          onClick={onOrbClick}
          role="presentation"
          className={`relative flex items-center justify-center cursor-pointer transition-transform duration-300 ${
            focusMode
              ? "h-[46vh] min-h-[250px] max-h-[54vh] aspect-square max-w-[84vw]"
              : "w-[236px] h-[236px] sm:w-[264px] sm:h-[264px]"
          } ${isGlitch ? "animate-orb-glitch" : ""}`}
        >
          {/* Reactive Ambient Hologram Aura */}
          <div
            ref={auraGlowRef}
            className="absolute inset-2 rounded-full pointer-events-none transition-colors duration-300"
            style={{
              background: `radial-gradient(circle, ${activeColor}36 0%, ${activeColor}12 52%, transparent 74%)`,
            }}
          />

          {/* Hologram Scanline Film Mask */}
          <div
            className="absolute inset-4 rounded-full pointer-events-none holo-scanlines opacity-45"
            aria-hidden="true"
          />

          {/* Stylized AI Technician Hologram SVG (ALWAYS rendered) */}
          <svg
            viewBox="0 0 320 320"
            className="relative z-10 w-full h-full pointer-events-none drop-shadow-[0_0_20px_rgba(34,211,238,0.3)]"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="holoBeamGrad" x1="0" y1="1" x2="0" y2="0">
                <stop offset="0%" stopColor={holoStroke} stopOpacity="0.34" />
                <stop offset="55%" stopColor={holoStroke} stopOpacity="0.09" />
                <stop offset="100%" stopColor={holoStroke} stopOpacity="0" />
              </linearGradient>
              <linearGradient id="holoBodyGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={holoStroke} stopOpacity="0.24" />
                <stop offset="100%" stopColor={holoStroke} stopOpacity="0.05" />
              </linearGradient>
              <linearGradient id="visorGrad" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor={holoStroke} stopOpacity="0.25" />
                <stop offset="50%" stopColor="#A5F3FC" stopOpacity="0.92" />
                <stop offset="100%" stopColor={holoStroke} stopOpacity="0.25" />
              </linearGradient>
            </defs>

            {/* Upward holographic projection cone from emitter base */}
            <polygon points="88,292 232,292 284,48 36,48" fill="url(#holoBeamGrad)" />

            {/* Emitter pedestal rings */}
            <ellipse
              cx="160"
              cy="292"
              rx="86"
              ry="12"
              fill="none"
              stroke={holoStroke}
              strokeOpacity="0.6"
              strokeWidth="1.8"
            />
            <ellipse
              cx="160"
              cy="292"
              rx="54"
              ry="6.5"
              fill="none"
              stroke={holoStroke}
              strokeOpacity="0.9"
              strokeWidth="1.6"
            />

            {/* Subtle rising holo particles */}
            {!prefersReducedMotion &&
              PARTICLES.map((p, idx) => (
                <circle
                  key={idx}
                  cx={p.x}
                  cy={p.y}
                  r={p.r}
                  fill={holoStroke}
                  className="holo-particle"
                  style={{ animationDelay: p.delay }}
                />
              ))}

            {/* Rotating Ring Halo during Thinking / Tool Call / Connecting */}
            <g
              className={
                prefersReducedMotion
                  ? undefined
                  : showRotatingHalo
                  ? "holo-ring-spin"
                  : "orb-spin-slow"
              }
              style={{ transformOrigin: "160px 146px" }}
            >
              <circle
                cx="160"
                cy="146"
                r={showRotatingHalo ? "128" : "136"}
                fill="none"
                stroke={showRotatingHalo ? "#22D3EE" : holoStroke}
                strokeOpacity={showRotatingHalo ? 0.85 : 0.26}
                strokeWidth={showRotatingHalo ? "2.6" : "1.25"}
                strokeDasharray={showRotatingHalo ? "28 14 8 14" : "8 16"}
              />
            </g>
            {showRotatingHalo && (
              <g
                className={prefersReducedMotion ? undefined : "holo-ring-spin-reverse"}
                style={{ transformOrigin: "160px 146px" }}
              >
                <circle
                  cx="160"
                  cy="146"
                  r="114"
                  fill="none"
                  stroke="#A78BFA"
                  strokeOpacity="0.78"
                  strokeWidth="2.2"
                  strokeDasharray="44 22"
                />
              </g>
            )}

            {/* Single radial shockwave burst when all 3 LOTO steps confirm */}
            {lotoShockwaveKey > 0 && shieldPulse === "green" && !prefersReducedMotion && (
              <circle
                key={lotoShockwaveKey}
                cx="160"
                cy="150"
                r="98"
                fill="none"
                stroke="#22C55E"
                strokeWidth="3.2"
                className="holo-shockwave"
                style={{ transformOrigin: "160px 150px" }}
              />
            )}

            {/* Safety Shield Pulse around avatar */}
            {shieldPulse !== "none" && (
              <g
                className={prefersReducedMotion ? undefined : shieldClass}
                style={{ transformOrigin: "160px 150px" }}
              >
                <path
                  d="M160 18 L272 78 L272 198 L160 282 L48 198 L48 78 Z"
                  fill={shieldFill}
                  stroke={shieldStroke}
                  strokeWidth="2.6"
                  strokeLinejoin="round"
                  className="transition-colors duration-300"
                />
                <path
                  d="M160 28 L262 84 L262 192 L160 270 L58 192 L58 84 Z"
                  fill="none"
                  stroke={shieldInnerStroke}
                  strokeOpacity="0.55"
                  strokeWidth="1.1"
                  strokeDasharray="10 8"
                  className="transition-colors duration-300"
                />
              </g>
            )}

            {/* Breathing Bust (Shoulders + Collar + Neck Struts + Head Group) */}
            <g ref={bustGroupRef}>
              <path
                d="M58 282 L76 226 Q82 210 104 202 L134 192 L138 176 L182 176 L186 192 L216 202 Q238 210 244 226 L262 282 Z"
                fill="url(#holoBodyGrad)"
                stroke={holoStroke}
                strokeWidth="1.9"
                strokeLinejoin="round"
              />
              <path
                d="M84 278 L98 228 L136 208 L160 226 L184 208 L222 228 L236 278"
                fill="none"
                stroke={holoStroke}
                strokeOpacity="0.45"
                strokeWidth="1.2"
              />
              <path
                d="M126 202 L160 248 L194 202"
                fill="none"
                stroke={holoStroke}
                strokeOpacity="0.7"
                strokeWidth="1.4"
              />
              <line x1="142" y1="184" x2="178" y2="184" stroke={holoStroke} strokeOpacity="0.5" strokeWidth="1.1" />
              <line x1="140" y1="194" x2="180" y2="194" stroke={holoStroke} strokeOpacity="0.45" strokeWidth="1.1" />
              <polygon
                points="160,234 170,248 160,262 150,248"
                fill={holoStroke}
                fillOpacity="0.22"
                stroke={holoStroke}
                strokeWidth="1.4"
              />

              {/* Head Group (tilts subtly with mic speech level) */}
              <g ref={headGroupRef} style={{ transformOrigin: "160px 140px" }}>
                <path
                  d="M106 112 C104 54, 216 54, 214 112"
                  fill="none"
                  stroke={holoStroke}
                  strokeOpacity="0.82"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
                <rect
                  x="98"
                  y="102"
                  width="12"
                  height="30"
                  rx="5"
                  fill={holoStroke}
                  fillOpacity="0.22"
                  stroke={holoStroke}
                  strokeWidth="1.6"
                />
                <rect
                  x="210"
                  y="102"
                  width="12"
                  height="30"
                  rx="5"
                  fill={holoStroke}
                  fillOpacity="0.22"
                  stroke={holoStroke}
                  strokeWidth="1.6"
                />
                <path
                  d="M104 128 Q112 154 140 156"
                  fill="none"
                  stroke={holoStroke}
                  strokeOpacity="0.75"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                />
                <circle cx="141" cy="156" r="2.6" fill={holoStroke} />

                <path
                  d="M114 102 C114 62, 206 62, 206 102 L203 142 C199 166, 178 182, 160 184 C142 182, 121 166, 117 142 Z"
                  fill="url(#holoBodyGrad)"
                  stroke={holoStroke}
                  strokeWidth="2"
                />

                <path
                  d="M160 66 L160 92 M132 76 L142 94 M188 76 L178 94 M118 128 L138 138 M202 128 L182 138 M136 164 L160 176 L184 164"
                  fill="none"
                  stroke={holoStroke}
                  strokeOpacity="0.34"
                  strokeWidth="1.1"
                />

                <rect
                  ref={visorBarRef}
                  x="124"
                  y="100"
                  width="72"
                  height="17"
                  rx="7"
                  fill="url(#visorGrad)"
                  stroke={holoStroke}
                  strokeWidth="1.5"
                />
                <rect x="135" y="106" width="16" height="4" rx="2" fill="#07090D" fillOpacity="0.65" />
                <rect x="169" y="106" width="16" height="4" rx="2" fill="#07090D" fillOpacity="0.65" />
                <line x1="160" y1="101" x2="160" y2="116" stroke="#07090D" strokeOpacity="0.45" strokeWidth="1.2" />

                <path
                  d="M160 120 L156 136 L164 136"
                  fill="none"
                  stroke={holoStroke}
                  strokeOpacity="0.6"
                  strokeWidth="1.3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />

                <path
                  ref={mouthOuterRef}
                  d={MOUTH_SHAPES[0]}
                  fill={holoStroke}
                  fillOpacity="0.18"
                  stroke={holoStroke}
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                />
                <path
                  ref={mouthInnerRef}
                  d={MOUTH_CORE_SHAPES[0]}
                  fill="none"
                  stroke="#E0F2FE"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
              </g>
            </g>
          </svg>

          {/* Top-right compact state icon badge inside avatar stage (icons only, zero new text) */}
          <div
            className="absolute top-2 right-2 z-20 w-10 h-10 rounded-full border bg-[#07090D]/85 flex items-center justify-center shadow-lg"
            style={{ borderColor: `${activeColor}88` }}
            aria-hidden="true"
          >
            {shieldPulse === "red" || status === "error" ? (
              <ShieldAlert className="w-5 h-5 text-[#EF4444]" />
            ) : shieldPulse === "green" || lotoConfirmed ? (
              <ShieldCheck className="w-5 h-5 text-[#22C55E]" />
            ) : shieldPulse === "amber" ? (
              <Lock className="w-5 h-5 text-[#F59E0B]" />
            ) : status === "connecting" || isThinking ? (
              <RefreshCw className="w-5 h-5 text-[#22D3EE] animate-spin" />
            ) : status === "speaking" ? (
              <Volume2 className="w-5 h-5 text-[#22D3EE]" />
            ) : status === "text_only" ? (
              <Keyboard className="w-5 h-5 text-[#F59E0B]" />
            ) : (
              <Mic className="w-5 h-5 text-[#22D3EE]" />
            )}
          </div>
        </div>

        {/* Glowing START CALL / Active Call Action Button docked directly to the avatar pedestal (>= 56px) */}
        <button
          type="button"
          onClick={onOrbClick}
          aria-label={statusLabel}
          className={`hud-btn relative z-20 -mt-3 min-h-[56px] min-w-[208px] px-6 py-3 rounded-2xl border-2 text-sm font-mono uppercase tracking-[0.12em] font-bold inline-flex items-center justify-center gap-2.5 cursor-pointer transition-all ${
            isIdle
              ? "bg-gradient-to-r from-[#22D3EE] via-cyan-300 to-[#38BDF8] text-[#07090D] border-cyan-200/80 holo-cta-glow hover:brightness-110"
              : isLive
              ? "bg-[#07090D]/92 text-[#22D3EE] border-[#22D3EE] shadow-[0_0_24px_rgba(34,211,238,0.38)] hover:bg-[#0D1117]"
              : status === "error"
              ? "bg-[#EF4444]/18 text-[#EF4444] border-[#EF4444] shadow-[0_0_20px_rgba(239,68,68,0.35)]"
              : status === "text_only"
              ? "bg-[#F59E0B]/18 text-[#F59E0B] border-[#F59E0B] shadow-[0_0_20px_rgba(245,158,11,0.3)]"
              : "bg-[#0D1117]/92 text-[#22D3EE] border-[#22D3EE]/80 shadow-[0_0_20px_rgba(34,211,238,0.28)]"
          }`}
        >
          {status === "connecting" ? (
            <RefreshCw className="w-4 h-4 animate-spin shrink-0" />
          ) : status === "speaking" ? (
            <Volume2 className="w-4 h-4 shrink-0" />
          ) : status === "listening" ? (
            <MicOff className="w-4 h-4 text-red-400 shrink-0" />
          ) : status === "text_only" ? (
            <Keyboard className="w-4 h-4 shrink-0" />
          ) : status === "error" ? (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          ) : (
            <Mic className="w-4 h-4 shrink-0" />
          )}
          <span>{ctaLabel}</span>
        </button>

        {/* Barge-in Chip */}
        {bargeInMs !== null && (
          <div className="mt-2.5 z-30 px-3 py-1 rounded-full bg-[#0D1117] border border-[#22D3EE] text-[#22D3EE] text-xs font-mono font-semibold shadow-lg inline-flex items-center gap-1.5">
            <Zap className="w-3.5 h-3.5" />
            <span>Barge-in · stopped in {bargeInMs} ms</span>
          </div>
        )}
      </div>

      {/* Status Label + 32-Bar Audio-Reactive Waveform */}
      <div className="mt-3 text-center max-w-sm">
        <div
          className="text-sm sm:text-base font-display font-semibold"
          style={{ color: status === "idle" ? "var(--hud-text)" : activeColor }}
        >
          {statusLabel}
        </div>
        <div className="text-xs text-[var(--hud-text-muted)] mt-0.5">{subLabel}</div>
      </div>

      <div
        className="mt-2.5 w-full max-w-[300px] h-9 px-3 rounded-xl border border-[var(--hud-border)] bg-[var(--hud-surface-subtle)] flex items-center justify-between gap-[3px]"
        aria-hidden="true"
      >
        {Array.from({ length: BAR_COUNT }).map((_, i) => (
          <div
            key={i}
            ref={(el) => {
              waveBarsRef.current[i] = el;
            }}
            className="flex-1 h-5 rounded-full origin-center transition-colors duration-200"
            style={{
              backgroundColor: activeColor,
              opacity: status === "idle" ? 0.35 : 0.85,
              transform: "scaleY(0.16)",
            }}
          />
        ))}
      </div>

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
