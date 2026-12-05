import React from "react";

export interface SectionTitleProps {
  eyebrow?: string;
  eyebrowIcon?: React.ReactNode;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  as?: "h1" | "h2" | "h3";
  className?: string;
}

export const SectionTitle: React.FC<SectionTitleProps> = ({
  eyebrow,
  eyebrowIcon,
  title,
  subtitle,
  actions,
  as = "h2",
  className = "",
}) => {
  const Heading = as;
  const titleCls =
    as === "h1"
      ? "text-2xl sm:text-[28px] font-semibold tracking-tight text-[var(--calm-text)]"
      : as === "h2"
      ? "text-base sm:text-lg font-semibold tracking-tight text-[var(--calm-text)]"
      : "text-sm sm:text-base font-semibold tracking-tight text-[var(--calm-text)]";

  return (
    <div className={`flex flex-wrap items-start justify-between gap-3 ${className}`}>
      <div className="min-w-0 space-y-1">
        {eyebrow && (
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--calm-text-muted)]">
            {eyebrowIcon}
            <span>{eyebrow}</span>
          </div>
        )}
        <Heading className={titleCls}>{title}</Heading>
        {subtitle && (
          <p className="text-xs sm:text-sm text-[var(--calm-text-muted)] leading-relaxed">
            {subtitle}
          </p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
};
