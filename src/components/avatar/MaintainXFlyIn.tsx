import React, { useEffect, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { ClipboardCheck, Database, ShieldCheck } from "lucide-react";

export interface FlyInTicketPayload {
  key: string;
  wo_id: string;
  machine_id: string;
  priority: string;
  cmms_provider?: string;
}

interface Props {
  ticket: FlyInTicketPayload | null;
  targetRef: React.RefObject<HTMLDivElement | null>;
  onComplete: () => void;
}

export const MaintainXFlyIn: React.FC<Props> = ({ ticket, targetRef, onComplete }) => {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const [phase, setPhase] = useState<"hold" | "fly">("hold");
  const [delta, setDelta] = useState<{ x: number; y: number }>({ x: 0, y: -220 });

  useEffect(() => {
    if (!ticket) return;
    setPhase("hold");

    if (prefersReducedMotion) {
      const doneTimer = window.setTimeout(onComplete, 900);
      return () => window.clearTimeout(doneTimer);
    }

    const holdTimer = window.setTimeout(() => {
      const rect = targetRef.current?.getBoundingClientRect();
      if (rect) {
        const startX = window.innerWidth / 2;
        const startY = Math.min(220, window.innerHeight * 0.34);
        const endX = rect.left + rect.width / 2;
        const endY = rect.top + rect.height / 2;
        setDelta({ x: endX - startX, y: endY - startY });
      } else {
        setDelta({ x: window.innerWidth * 0.25, y: -200 });
      }
      setPhase("fly");
    }, 1500);

    const completeTimer = window.setTimeout(() => {
      onComplete();
    }, 2150);

    return () => {
      window.clearTimeout(holdTimer);
      window.clearTimeout(completeTimer);
    };
  }, [ticket, targetRef, onComplete, prefersReducedMotion]);

  if (!ticket) return null;

  const isMaintainX = ticket.cmms_provider === "maintainx";

  return (
    <div
      className="fixed inset-0 z-50 pointer-events-none flex items-start justify-center"
      aria-hidden="true"
    >
      <motion.div
        key={ticket.key}
        style={{
          marginTop: "min(200px, 28vh)",
          transformOrigin: "center center",
        }}
        initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, scale: 0.85, y: 20 }}
        animate={
          phase === "fly" && !prefersReducedMotion
            ? {
                x: delta.x,
                y: delta.y,
                scale: 0.16,
                opacity: 0.2,
              }
            : { x: 0, y: 0, scale: 1, opacity: 1 }
        }
        transition={
          phase === "fly"
            ? { duration: 0.62, ease: [0.22, 1, 0.36, 1] }
            : { type: "spring", stiffness: 280, damping: 24 }
        }
        className="w-72 rounded-2xl border-2 border-[#22C55E] bg-[var(--hud-bg-elevated)] shadow-[0_0_32px_rgba(34,197,94,0.4)] p-4 space-y-2"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-sm font-mono font-bold text-[#22C55E]">
            <ClipboardCheck className="w-4 h-4 shrink-0" />
            <span>{ticket.wo_id}</span>
          </span>
          <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[#22C55E]">
            {isMaintainX ? (
              <span>MaintainX</span>
            ) : (
              <Database className="w-3.5 h-3.5 text-[var(--hud-text-muted)]" />
            )}
          </span>
        </div>

        <div className="flex items-center justify-between text-xs font-mono text-[var(--hud-text)]">
          <span>{ticket.machine_id}</span>
          <span className="uppercase text-[#22D3EE]">{ticket.priority}</span>
        </div>

        <div className="flex items-center gap-1 text-[11px] font-mono text-[#22C55E]">
          <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
          <span>LOTO ✓</span>
        </div>
      </motion.div>
    </div>
  );
};
