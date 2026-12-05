import React from "react";

export interface SectionHeaderProps {
  eyebrow?: string;
  eyebrowIcon?: React.ReactNode;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  as?: "h1" | "h2" | "h3";
  className?: string;
}

export const SectionHeader: React.FC<SectionHeaderProps> = ({
  eyebrow,
  eyebrowIcon,
  title,
  subtitle,
  actions,
  as = "h2",
  className = "",
}) => {
  const Heading = as;
  const titleClass =
    as === "h1"
      ? "text-2xl sm:text-[26px] font-display font-bold tracking-tight text-balance"
      : as === "h2"
      ? "text-base sm:text-lg font-display font-bold tracking-tight"
      : "text-sm sm:text-base font-display font-bold tracking-tight";

  return (
    <div className={`flex flex-wrap items-start justify-between gap-3 ${className}`}>
      <div className="min-w-0 space-y-0.5">
        {eyebrow && (
          <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-[0.14em] text-[#22D3EE]">
            {eyebrowIcon}
            <span className="truncate">{eyebrow}</span>
          </div>
        )}
        <Heading className={titleClass}>{title}</Heading>
        {subtitle && (
          <p className="text-xs text-[var(--hud-text-muted)] leading-relaxed">{subtitle}</p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
};
