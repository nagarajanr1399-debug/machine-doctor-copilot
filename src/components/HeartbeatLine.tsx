import React, { useEffect, useState } from "react";
import { ConnectionStatus } from "../types";

interface Props {
  status: ConnectionStatus;
  safetyFlatlineAt: number;
}

export const HeartbeatLine: React.FC<Props> = ({ status, safetyFlatlineAt }) => {
  const [flatlining, setFlatlining] = useState(false);

  useEffect(() => {
    if (!safetyFlatlineAt) return;
    setFlatlining(true);
    const id = window.setTimeout(() => setFlatlining(false), 600);
    return () => window.clearTimeout(id);
  }, [safetyFlatlineAt]);

  // Keep the compact header status pill tooltip synced with live status & model name
  useEffect(() => {
    const pillBtn = document.querySelector<HTMLButtonElement>(
      "header > div > div:last-child > button:first-child"
    );
    if (!pillBtn) return;

    const syncTooltip = () => {
      const labelSpan = pillBtn.querySelectorAll("span")[1];
      const text = labelSpan?.textContent?.trim();
      if (text) {
        pillBtn.title = text;
        pillBtn.setAttribute("aria-label", text);
      }
    };

    syncTooltip();
    const observer = new MutationObserver(syncTooltip);
    observer.observe(pillBtn, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, [status]);

  const isSpeaking = status === "speaking";
  const isListening = status === "listening" || status === "connecting";

  const speedClass = flatlining
    ? "ecg-flatline"
    : isSpeaking
    ? "ecg-fast"
    : isListening
    ? "ecg-medium"
    : "ecg-slow";

  const strokeColor = flatlining
    ? "var(--triage-critical)"
    : isSpeaking
    ? "#22D3EE"
    : status === "error"
    ? "var(--triage-critical)"
    : "var(--vital-teal)";

  return (
    <div
      className="relative w-full h-5 overflow-hidden border-b border-[var(--hud-border)] bg-[var(--hud-surface-subtle)] pointer-events-none select-none no-print"
      aria-hidden="true"
    >
      <div className={`ecg-track flex w-[200%] h-full ${speedClass}`}>
        {[0, 1].map((dup) => (
          <svg
            key={dup}
            viewBox="0 0 600 24"
            preserveAspectRatio="none"
            className="w-1/2 h-full"
          >
            {flatlining ? (
              <line
                x1="0"
                y1="12"
                x2="600"
                y2="12"
                stroke={strokeColor}
                strokeWidth="2"
              />
            ) : (
              <polyline
                fill="none"
                stroke={strokeColor}
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                points="0,12 110,12 122,12 128,6 134,19 140,2 146,22 152,10 158,12 290,12 302,12 308,7 314,18 320,3 326,21 332,10 338,12 470,12 482,12 488,6 494,18 500,3 506,21 512,10 518,12 600,12"
              />
            )}
          </svg>
        ))}
      </div>
    </div>
  );
};
