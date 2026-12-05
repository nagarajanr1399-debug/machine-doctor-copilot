import React from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react";
import { ToastItem } from "../../types";

interface ToastProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

export const Toast: React.FC<ToastProps> = ({ toasts, onDismiss }) => {
  const prefersReduced = Boolean(useReducedMotion());

  return (
    <div
      aria-live="polite"
      className="fixed bottom-24 md:bottom-5 right-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] pointer-events-none"
    >
      <AnimatePresence initial={false}>
        {toasts.map((t) => {
          const border =
            t.tone === "success"
              ? "border-[#22C55E]/45"
              : t.tone === "warning"
              ? "border-[#F59E0B]/50"
              : t.tone === "error"
              ? "border-[#EF4444]/50"
              : "border-[var(--calm-border-strong)]";

          const Icon =
            t.tone === "success"
              ? CheckCircle2
              : t.tone === "warning"
              ? AlertTriangle
              : t.tone === "error"
              ? XCircle
              : Info;

          const iconColor =
            t.tone === "success"
              ? "text-[#22C55E]"
              : t.tone === "warning"
              ? "text-[#F59E0B]"
              : t.tone === "error"
              ? "text-[#EF4444]"
              : "text-[#22D3EE]";

          return (
            <motion.div
              key={t.id}
              initial={prefersReduced ? false : { opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={prefersReduced ? undefined : { opacity: 0, y: 8, scale: 0.98 }}
              transition={{ duration: 0.18 }}
              className={`pointer-events-auto rounded-2xl border bg-[var(--calm-bg-elevated)] shadow-2xl px-4 py-3 flex items-start gap-3 ${border}`}
            >
              <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${iconColor}`} />
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-[var(--calm-text)] leading-snug">
                  {t.title}
                </div>
                {t.detail && (
                  <div className="text-xs text-[var(--calm-text-muted)] mt-0.5 leading-snug">
                    {t.detail}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => onDismiss(t.id)}
                aria-label="Dismiss notification"
                className="min-h-[36px] min-w-[36px] rounded-xl flex items-center justify-center text-[var(--calm-text-muted)] hover:text-[var(--calm-text)] shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
};
