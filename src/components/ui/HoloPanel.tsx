import React from "react";

export type HoloTone = "cyan" | "violet" | "emerald" | "amber" | "red" | "neutral";

export interface HoloPanelProps extends React.HTMLAttributes<HTMLElement> {
  as?: "div" | "section" | "article";
  tone?: HoloTone;
  edgeGlow?: boolean;
  lift?: boolean;
  grid?: boolean;
  brackets?: boolean;
  padding?: "none" | "sm" | "md" | "lg";
}

const TONE_EDGE: Record<HoloTone, string> = {
  cyan: "border-[#22D3EE]/28 shadow-[0_0_24px_rgba(34,211,238,0.08),inset_0_1px_0_rgba(34,211,238,0.22)]",
  violet: "border-[#A78BFA]/30 shadow-[0_0_24px_rgba(167,139,250,0.08),inset_0_1px_0_rgba(167,139,250,0.22)]",
  emerald: "border-[#22C55E]/32 shadow-[0_0_24px_rgba(34,197,94,0.09),inset_0_1px_0_rgba(34,197,94,0.22)]",
  amber: "border-[#F59E0B]/35 shadow-[0_0_24px_rgba(245,158,11,0.09),inset_0_1px_0_rgba(245,158,11,0.22)]",
  red: "border-[#EF4444]/38 shadow-[0_0_24px_rgba(239,68,68,0.10),inset_0_1px_0_rgba(239,68,68,0.24)]",
  neutral: "border-[var(--hud-border-strong)] shadow-[inset_0_1px_0_var(--hud-highlight)]",
};

const BRACKET_COLOR: Record<HoloTone, string> = {
  cyan: "border-[#22D3EE]/55",
  violet: "border-[#A78BFA]/55",
  emerald: "border-[#22C55E]/60",
  amber: "border-[#F59E0B]/60",
  red: "border-[#EF4444]/65",
  neutral: "border-[#22D3EE]/40",
};

const PAD_CLASS: Record<NonNullable<HoloPanelProps["padding"]>, string> = {
  none: "",
  sm: "p-3.5",
  md: "p-4 sm:p-5",
  lg: "p-5 sm:p-6",
};

export const HoloPanel: React.FC<HoloPanelProps> = ({
  as = "div",
  tone = "cyan",
  edgeGlow = false,
  lift = false,
  grid = true,
  brackets = true,
  padding = "md",
  className = "",
  children,
  ...rest
}) => {
  const Tag = as;
  const bracketCls = BRACKET_COLOR[tone];

  return (
    <Tag
      className={`holo-panel-shell hud-panel holo-glass relative overflow-hidden ${TONE_EDGE[tone]} ${
        edgeGlow ? "holo-edge" : ""
      } ${lift ? "hud-panel-lift" : ""} ${PAD_CLASS[padding]} ${className}`}
      {...rest}
    >
      {grid && <div className="holo-panel-grid" aria-hidden="true" />}

      {brackets && (
        <>
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute top-2 left-2 w-2.5 h-2.5 border-t-[1.5px] border-l-[1.5px] rounded-tl-[2px] ${bracketCls}`}
          />
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute top-2 right-2 w-2.5 h-2.5 border-t-[1.5px] border-r-[1.5px] rounded-tr-[2px] ${bracketCls}`}
          />
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute bottom-2 left-2 w-2.5 h-2.5 border-b-[1.5px] border-l-[1.5px] rounded-bl-[2px] ${bracketCls}`}
          />
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute bottom-2 right-2 w-2.5 h-2.5 border-b-[1.5px] border-r-[1.5px] rounded-br-[2px] ${bracketCls}`}
          />
        </>
      )}

      <div className="relative z-10">{children}</div>
    </Tag>
  );
};
