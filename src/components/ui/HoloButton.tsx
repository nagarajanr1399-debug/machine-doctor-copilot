import React from "react";

export type HoloButtonVariant = "primary" | "secondary" | "amber" | "violet" | "danger" | "ghost";

export interface HoloButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: HoloButtonVariant;
  active?: boolean;
  fullWidth?: boolean;
}

const VARIANT_CLASSES: Record<HoloButtonVariant, string> = {
  primary:
    "bg-[#22D3EE] hover:bg-cyan-300 text-[#07090D] border-[#22D3EE] font-bold shadow-[0_0_20px_rgba(34,211,238,0.3)]",
  secondary:
    "bg-[var(--hud-chip-bg)] hover:border-[#22D3EE]/60 text-[var(--hud-text)] border-[var(--hud-border-strong)] font-semibold",
  amber:
    "bg-[#F59E0B] hover:bg-amber-400 text-[#07090D] border-[#F59E0B] font-bold shadow-[0_0_18px_rgba(245,158,11,0.28)]",
  violet:
    "bg-[#A78BFA]/15 hover:bg-[#A78BFA]/24 text-[var(--hud-text)] border-[#A78BFA]/55 font-semibold",
  danger:
    "bg-[#EF4444]/14 hover:bg-[#EF4444]/24 text-[#EF4444] border-[#EF4444]/55 font-semibold",
  ghost:
    "bg-transparent hover:bg-white/5 text-[var(--hud-text-secondary)] border-[var(--hud-border)] font-medium",
};

export const HoloButton: React.FC<HoloButtonProps> = ({
  variant = "secondary",
  active = false,
  fullWidth = false,
  className = "",
  type = "button",
  children,
  ...rest
}) => {
  const activeCls = active
    ? "border-[#22D3EE] bg-[#22D3EE]/18 text-[#22D3EE] shadow-[0_0_16px_rgba(34,211,238,0.22)]"
    : VARIANT_CLASSES[variant];

  return (
    <button
      type={type}
      className={`hud-btn min-h-[56px] px-4 py-2.5 rounded-xl border text-xs sm:text-sm inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${activeCls} ${
        fullWidth ? "w-full" : ""
      } ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
};
