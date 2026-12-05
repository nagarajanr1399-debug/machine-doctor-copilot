import React from "react";
import { HoloTone } from "./HoloPanel";

export interface HoloChipProps {
  children: React.ReactNode;
  tone?: HoloTone;
  dot?: boolean;
  pulse?: boolean;
  icon?: React.ReactNode;
  onClick?: () => void;
  title?: string;
  className?: string;
}

const CHIP_STYLES: Record<HoloTone, string> = {
  cyan: "border-[#22D3EE]/50 bg-[#22D3EE]/14 text-[#22D3EE]",
  violet: "border-[#A78BFA]/50 bg-[#A78BFA]/14 text-[#A78BFA]",
  emerald: "border-[#22C55E]/55 bg-[#22C55E]/14 text-[#22C55E]",
  amber: "border-[#F59E0B]/55 bg-[#F59E0B]/15 text-[#F59E0B]",
  red: "border-[#EF4444]/60 bg-[#EF4444]/15 text-[#EF4444]",
  neutral: "border-[var(--hud-border-strong)] bg-[var(--hud-chip-bg)] text-[var(--hud-text-secondary)]",
};

const DOT_COLOR: Record<HoloTone, string> = {
  cyan: "bg-[#22D3EE]",
  violet: "bg-[#A78BFA]",
  emerald: "bg-[#22C55E]",
  amber: "bg-[#F59E0B]",
  red: "bg-[#EF4444]",
  neutral: "bg-slate-400",
};

export const HoloChip: React.FC<HoloChipProps> = ({
  children,
  tone = "cyan",
  dot = false,
  pulse = false,
  icon,
  onClick,
  title,
  className = "",
}) => {
  const base = `inline-flex items-center gap-1.5 rounded-full border font-mono font-semibold whitespace-nowrap ${CHIP_STYLES[tone]} ${className}`;

  const inner = (
    <>
      {dot && (
        <span
          aria-hidden="true"
          className={`w-2 h-2 rounded-full shrink-0 ${DOT_COLOR[tone]} ${pulse ? "animate-pulse" : ""}`}
        />
      )}
      {icon}
      <span>{children}</span>
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        title={title}
        className={`hud-btn min-h-[56px] px-4 py-2 text-xs ${base}`}
      >
        {inner}
      </button>
    );
  }

  return (
    <span title={title} className={`px-2.5 py-0.5 text-[11px] ${base}`}>
      {inner}
    </span>
  );
};
