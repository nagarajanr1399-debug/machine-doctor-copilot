import React from "react";

export type CalmTone = "default" | "accent" | "safe" | "caution" | "danger";

export interface SurfaceProps extends React.HTMLAttributes<HTMLDivElement> {
  as?: "div" | "section" | "article" | "aside";
  tone?: CalmTone;
  padding?: "none" | "sm" | "md" | "lg";
  interactive?: boolean;
}

const TONE_CLASSES: Record<CalmTone, string> = {
  default: "border-[var(--calm-border)]",
  accent: "border-[#22D3EE]/28",
  safe: "border-[#22C55E]/35",
  caution: "border-[#F59E0B]/45",
  danger: "border-[#EF4444]/45",
};

const PAD_CLASSES = {
  none: "",
  sm: "p-3.5",
  md: "p-4 sm:p-5",
  lg: "p-5 sm:p-6",
};

export const Surface: React.FC<SurfaceProps> = ({
  as = "div",
  tone = "default",
  padding = "md",
  interactive = false,
  className = "",
  children,
  ...rest
}) => {
  const Tag = as;
  return (
    <Tag
      className={`calm-surface ${TONE_CLASSES[tone]} ${PAD_CLASSES[padding]} ${
        interactive ? "transition-colors hover:border-[var(--calm-border-strong)]" : ""
      } ${className}`}
      {...rest}
    >
      {children}
    </Tag>
  );
};
