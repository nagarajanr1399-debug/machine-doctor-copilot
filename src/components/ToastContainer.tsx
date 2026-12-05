import React from "react";
import { AnimatePresence, motion } from "motion/react";
import { AlertTriangle, CheckCircle2, Info, ShieldAlert, X } from "lucide-react";
import { ToastItem } from "../types";

interface Props {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

export const ToastContainer: React.FC<Props> = ({ toasts, onDismiss }) => {
  return (
    <div
      aria-live="polite"
      className="fixed bottom-20 left-4 right-4 md:bottom-auto md:top-20 md:left-auto md:right-6 z-50 flex flex-col gap-2.5 md:w-96 pointer-events-none"
    >
      <AnimatePresence initial={false}>
        {toasts.map((t) => {
          const toneClasses =
            t.tone === "success"
              ? "border-[#22C55E]/50 bg-[#0D1117]/95 text-emerald-100"
              : t.tone === "warning"
              ? "border-[#F59E0B]/55 bg-[#0D1117]/95 text-amber-100"
              : t.tone === "error"
              ? "border-[#EF4444]/60 bg-[#0D1117]/95 text-red-100"
              : "border-[#22D3EE]/50 bg-[#0D1117]/95 text-cyan-50";

          const Icon =
            t.tone === "success"
              ? CheckCircle2
              : t.tone === "warning"
              ? ShieldAlert
              : t.tone === "error"
              ? AlertTriangle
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
              initial={{ opacity: 0, y: 12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.96 }}
              transition={{ type: "spring", stiffness: 280, damping: 26 }}
              className={`pointer-events-auto rounded-2xl border px-4 py-3 shadow-2xl flex items-start gap-3 ${toneClasses}`}
            >
              <Icon className={`w-5 h-5 shrink-0 mt-0.5 ${iconColor}`} />
              <div className="flex-1 min-w-0">
                <div className="text-sm font-semibold leading-snug">{t.title}</div>
                {t.detail && (
                  <div className="text-xs opacity-80 mt-0.5 leading-snug">{t.detail}</div>
                )}
              </div>
              <button
                type="button"
                onClick={() => onDismiss(t.id)}
                aria-label="Dismiss notification"
                className="p-1 rounded-lg opacity-70 hover:opacity-100 shrink-0"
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
