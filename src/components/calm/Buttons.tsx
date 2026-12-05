import React from "react";

export interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  active?: boolean;
  tone?: "default" | "accent" | "safe" | "caution" | "danger";
  size?: "md" | "lg";
}

export const IconButton: React.FC<IconButtonProps> = ({
  active = false,
  tone = "default",
  size = "md",
  className = "",
  children,
  ...rest
}) => {
  const sizeCls = size === "lg" ? "min-h-[64px] min-w-[64px]" : "min-h-[56px] min-w-[56px]";
  const toneCls = active
    ? tone === "danger"
      ? "border-[#EF4444]/60 bg-[#EF4444]/16 text-[#EF4444]"
      : tone === "caution"
      ? "border-[#F59E0B]/60 bg-[#F59E0B]/16 text-[#F59E0B]"
      : tone === "safe"
      ? "border-[#22C55E]/60 bg-[#22C55E]/16 text-[#22C55E]"
      : "border-[#22D3EE]/60 bg-[#22D3EE]/16 text-[#22D3EE]"
    : "border-[var(--calm-border)] bg-[var(--calm-chip-bg)] text-[var(--calm-text-secondary)] hover:border-[var(--calm-border-strong)] hover:text-[var(--calm-text)]";

  return (
    <button
      type="button"
      className={`calm-btn ${sizeCls} rounded-2xl border inline-flex items-center justify-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed ${toneCls} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
};

export interface PrimaryButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "gradient" | "secondary" | "safe" | "caution" | "danger" | "ghost";
  fullWidth?: boolean;
  active?: boolean;
}

const VARIANT_CLASSES: Record<NonNullable<PrimaryButtonProps["variant"]>, string> = {
  gradient:
    "calm-accent-gradient border-transparent text-[#0B0D10] font-semibold shadow-[0_8px_24px_rgba(34,211,238,0.22)] hover:brightness-110",
  secondary:
    "border-[var(--calm-border)] bg-[var(--calm-chip-bg)] text-[var(--calm-text)] hover:border-[var(--calm-border-strong)]",
  safe: "border-[#22C55E]/50 bg-[#22C55E] text-[#0B0D10] font-semibold hover:brightness-105",
  caution:
    "border-[#F59E0B]/50 bg-[#F59E0B]/14 text-[#F59E0B] font-semibold hover:bg-[#F59E0B]/20",
  danger:
    "border-[#EF4444]/50 bg-[#EF4444]/14 text-[#EF4444] font-semibold hover:bg-[#EF4444]/22",
  ghost:
    "border-transparent bg-transparent text-[var(--calm-text-secondary)] hover:bg-[var(--calm-chip-bg)] hover:text-[var(--calm-text)]",
};

export const PrimaryButton: React.FC<PrimaryButtonProps> = ({
  variant = "gradient",
  fullWidth = false,
  active = false,
  className = "",
  type = "button",
  children,
  ...rest
}) => {
  return (
    <button
      type={type}
      className={`calm-btn min-h-[56px] px-4 py-2.5 rounded-2xl border text-sm font-medium inline-flex items-center justify-center gap-2 whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed ${
        VARIANT_CLASSES[variant]
      } ${active ? "border-[#22D3EE]/60 bg-[#22D3EE]/12 text-[#22D3EE]" : ""} ${
        fullWidth ? "w-full" : ""
      } ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
};
