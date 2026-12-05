import React from "react";
import { CalmTone, Surface } from "./Surface";

export interface StatTileProps {
  label: string;
  value: React.ReactNode;
  sublabel?: React.ReactNode;
  badge?: React.ReactNode;
  icon?: React.ReactNode;
  sparkline?: number[];
  tone?: CalmTone;
  className?: string;
}

const SPARK_STROKE: Record<CalmTone, string> = {
  default: "#22D3EE",
  accent: "#22D3EE",
  safe: "#22C55E",
  caution: "#F59E0B",
  danger: "#EF4444",
};

const VALUE_COLOR: Record<CalmTone, string> = {
  default: "text-[var(--calm-text)]",
  accent: "text-[#22D3EE]",
  safe: "text-[#22C55E]",
  caution: "text-[#F59E0B]",
  danger: "text-[#EF4444]",
};

export const StatTile: React.FC<StatTileProps> = ({
  label,
  value,
  sublabel,
  badge,
  icon,
  sparkline,
  tone = "default",
  className = "",
}) => {
  const stroke = SPARK_STROKE[tone];
  const hasSpark = Array.isArray(sparkline) && sparkline.length >= 2;
  let pts = "";
  if (hasSpark && sparkline) {
    const min = Math.min(...sparkline);
    const max = Math.max(...sparkline);
    const range = Math.max(1, max - min);
    pts = sparkline
      .map((v, i) => {
        const x = (i / (sparkline.length - 1)) * 72 + 2;
        const y = 20 - ((v - min) / range) * 16;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");
  }

  return (
    <Surface tone={tone} padding="md" className={`flex flex-col justify-between gap-2.5 ${className}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--calm-text-muted)]">
          {icon}
          <span>{label}</span>
        </span>
        {badge}
      </div>

      <div className="flex items-end justify-between gap-2">
        <div className={`text-2xl sm:text-[28px] font-semibold tracking-tight tabular-nums leading-none ${VALUE_COLOR[tone]}`}>
          {value}
        </div>
        {hasSpark && (
          <svg viewBox="0 0 76 22" className="w-[72px] h-5 shrink-0" aria-hidden="true">
            <polyline
              fill="none"
              stroke={stroke}
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={pts}
            />
          </svg>
        )}
      </div>

      {sublabel && (
        <div className="text-xs text-[var(--calm-text-muted)] leading-snug tabular-nums">
          {sublabel}
        </div>
      )}
    </Surface>
  );
};
