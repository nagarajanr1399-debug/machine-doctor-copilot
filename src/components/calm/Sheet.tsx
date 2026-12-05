import React, { useEffect } from "react";
import { X } from "lucide-react";

export interface SheetProps {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  /** Keeps children mounted in the DOM even when closed (useful for canvas/video refs). */
  keepMounted?: boolean;
  children: React.ReactNode;
}

export const Sheet: React.FC<SheetProps> = ({
  open,
  onClose,
  title,
  subtitle,
  keepMounted = false,
  children,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open && !keepMounted) return null;

  return (
    <div
      role="dialog"
      aria-modal={open ? "true" : undefined}
      aria-hidden={!open}
      onClick={onClose}
      className={`fixed inset-0 z-50 transition-opacity duration-200 ${
        open
          ? "opacity-100 pointer-events-auto bg-black/60 backdrop-blur-sm"
          : "opacity-0 pointer-events-none"
      } flex items-end md:items-stretch md:justify-end`}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full md:max-w-lg max-h-[88vh] md:max-h-full md:h-full bg-[var(--calm-bg-elevated)] border-t md:border-t-0 md:border-l border-[var(--calm-border-strong)] rounded-t-[24px] md:rounded-t-none shadow-2xl flex flex-col overflow-hidden transition-transform duration-200 ${
          open ? "translate-y-0 md:translate-x-0" : "translate-y-full md:translate-y-0 md:translate-x-full"
        }`}
      >
        {/* Mobile grab handle */}
        <div className="md:hidden flex justify-center pt-2.5 pb-1 shrink-0" aria-hidden="true">
          <span className="w-10 h-1 rounded-full bg-[var(--calm-border-strong)]" />
        </div>

        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-[var(--calm-border)] shrink-0">
          <div className="min-w-0">
            <h2 className="text-base font-semibold truncate text-[var(--calm-text)]">{title}</h2>
            {subtitle && (
              <p className="text-xs text-[var(--calm-text-muted)] truncate mt-0.5">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="calm-btn min-h-[56px] min-w-[56px] rounded-2xl border border-[var(--calm-border)] bg-[var(--calm-chip-bg)] flex items-center justify-center text-[var(--calm-text-secondary)] hover:text-[var(--calm-text)] shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto thin-scrollbar p-5">{children}</div>
      </div>
    </div>
  );
};
