import React from "react";
import { HoloPanel, HoloTone } from "./HoloPanel";

export interface HoloStatProps {
  label: string;
  value: React.ReactNode;
  sublabel?: React.ReactNode;
  secondary?: React.ReactNode;
  tone?: HoloTone;
  sparkline?: number[];
  sparklineColor?: string;
  badge?: React.ReactNode;
  icon?: React.ReactNode;
  edgeGlow?: boolean;
  compact?: boolean;
  className?: string;
}

const VALUE_COLOR: Record<HoloTone, string> = {
  cyan: "text-[#22D3EE]",
  violet: "text-[#A78BFA]",
  emerald: "text-[#22C55E]",
  amber: "text-[#F59E0B]",
  red: "text-[#EF4444]",
  neutral: "text-[var(--hud-text)]",
};

const SPARK_COLOR: Record<HoloTone, string> = {
  cyan: "#22D3EE",
  violet: "#A78BFA",
  emerald: "#22C55E",
  amber: "#F59E0B",
  red: "#EF4444",
  neutral: "#22D3EE",
};

function StatSparkline({ values, color }: { values: number[]; color: string }) {
  if (values.length < 2) {
    return (
      <svg viewBox="0 0 68 22" className="w-16 h-5 shrink-0 opacity-45" aria-hidden="true">
        <line
          x1="2"
          y1="11"
          x2="66"
          y2="11"
          stroke={color}
          strokeWidth="1.4"
          strokeDasharray="3 3"
        />
      </svg>
    );
  }

  const recent = values.slice(-14);
  const min = Math.min(...recent);
  const max = Math.max(...recent);
  const span = Math.max(1, max - min);
  const pts = recent
    .map((v, i) => {
      const x = 2 + (i / (recent.length - 1)) * 64;
      const y = 19 - ((v - min) / span) * 15;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <svg viewBox="0 0 68 22" className="w-16 h-5 shrink-0" aria-hidden="true">
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={pts}
      />
    </svg>
  );
}

export const HoloStat: React.FC<HoloStatProps> = ({
  label,
  value,
  sublabel,
  secondary,
  tone = "cyan",
  sparkline,
  sparklineColor,
  badge,
  icon,
  edgeGlow = false,
  compact = false,
  className = "",
}) => {
  return (
    <HoloPanel
      tone={tone}
      edgeGlow={edgeGlow}
      lift
      grid
      brackets
      padding={compact ? "sm" : "md"}
      className={className}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-[11px] font-mono uppercase tracking-[0.12em] text-[var(--hud-text-muted)] leading-tight inline-flex items-center gap-1.5">
          {icon}
          <span>{label}</span>
        </span>
        {badge ? (
          <div className="shrink-0">{badge}</div>
        ) : sparkline ? (
          <StatSparkline values={sparkline} color={sparklineColor || SPARK_COLOR[tone]} />
        ) : null}
      </div>

      <div
        className={`${
          compact ? "mt-1 text-xl" : "mt-2 text-2xl sm:text-[26px]"
        } font-mono font-bold tabular-nums leading-tight ${VALUE_COLOR[tone]}`}
      >
        {value}
      </div>

      {sublabel && (
        <div className="mt-1 text-[11px] font-mono text-[var(--hud-text-muted)] leading-snug">
          {sublabel}
        </div>
      )}

      {secondary && (
        <div className="mt-0.5 text-[11px] font-mono text-[var(--hud-text-secondary)] leading-snug">
          {secondary}
        </div>
      )}
    </HoloPanel>
  );
};
