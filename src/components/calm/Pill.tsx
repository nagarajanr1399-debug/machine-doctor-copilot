import React from "react";

export type PillTone = "neutral" | "accent" | "safe" | "caution" | "danger" | "violet";

export interface PillProps {
  tone?: PillTone;
  dot?: boolean;
  pulse?: boolean;
  mono?: boolean;
  className?: string;
  title?: string;
  children: React.ReactNode;
}

const PILL_STYLES: Record<PillTone, string> = {
  neutral:
    "border-[var(--calm-border)] bg-[var(--calm-chip-bg)] text-[var(--calm-text-secondary)]",
  accent: "border-[#22D3EE]/35 bg-[#22D3EE]/12 text-[#22D3EE]",
  violet: "border-[#8B5CF6]/35 bg-[#8B5CF6]/12 text-[#A78BFA]",
  safe: "border-[#22C55E]/35 bg-[#22C55E]/12 text-[#22C55E]",
  caution: "border-[#F59E0B]/40 bg-[#F59E0B]/12 text-[#F59E0B]",
  danger: "border-[#EF4444]/40 bg-[#EF4444]/12 text-[#EF4444]",
};

const DOT_STYLES: Record<PillTone, string> = {
  neutral: "bg-slate-400",
  accent: "bg-[#22D3EE]",
  violet: "bg-[#8B5CF6]",
  safe: "bg-[#22C55E]",
  caution: "bg-[#F59E0B]",
  danger: "bg-[#EF4444]",
};

export const Pill: React.FC<PillProps> = ({
  tone = "neutral",
  dot = false,
  pulse = false,
  mono = false,
  className = "",
  title,
  children,
}) => {
  return (
    <span
      title={title}
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-medium whitespace-nowrap ${
        mono ? "font-mono" : ""
      } ${PILL_STYLES[tone]} ${className}`}
    >
      {dot && (
        <span
          aria-hidden="true"
          className={`w-2 h-2 rounded-full shrink-0 ${DOT_STYLES[tone]} ${
            pulse ? "animate-pulse" : ""
          }`}
        />
      )}
      {children}
    </span>
  );
};
