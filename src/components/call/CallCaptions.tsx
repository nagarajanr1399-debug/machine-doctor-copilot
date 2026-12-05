import React, { useEffect, useState } from "react";
import { MessageSquareText } from "lucide-react";

export interface CallCaptionsProps {
  userLine: string;
  agentLine: string;
  userHtmlLang: string;
  agentHtmlLang: string;
  activityTick: number;
  transcriptCount: number;
  onOpenTranscript: () => void;
}

export const CallCaptions: React.FC<CallCaptionsProps> = ({
  userLine,
  agentLine,
  userHtmlLang,
  agentHtmlLang,
  activityTick,
  transcriptCount,
  onOpenTranscript,
}) => {
  const [faded, setFaded] = useState(false);

  // Auto-fade captions after 6 seconds of inactivity
  useEffect(() => {
    setFaded(false);
    if (!userLine && !agentLine) return;
    const timer = window.setTimeout(() => setFaded(true), 6000);
    return () => window.clearTimeout(timer);
  }, [activityTick, userLine, agentLine]);

  if (!userLine && !agentLine) {
    return null;
  }

  return (
    <div
      className={`w-full max-w-xl mx-auto rounded-2xl border border-[var(--calm-border)] bg-[var(--calm-surface-strong)] backdrop-blur-md px-3.5 py-2.5 flex items-center gap-2.5 transition-opacity duration-500 ${
        faded ? "opacity-45 hover:opacity-100" : "opacity-100"
      }`}
      aria-live="polite"
    >
      <div className="flex-1 min-w-0 space-y-1">
        {userLine && (
          <p
            lang={userHtmlLang}
            className="text-xs sm:text-sm text-[var(--calm-text-muted)] truncate leading-snug"
          >
            {userLine}
          </p>
        )}
        {agentLine && (
          <p
            lang={agentHtmlLang}
            className="text-sm sm:text-base font-semibold text-[var(--calm-text)] line-clamp-2 leading-snug"
          >
            {agentLine}
          </p>
        )}
      </div>

      {transcriptCount > 0 && (
        <button
          type="button"
          onClick={onOpenTranscript}
          aria-label="Transcript"
          className="calm-btn min-h-[48px] min-w-[48px] rounded-xl border border-[var(--calm-border)] bg-[var(--calm-chip-bg)] flex items-center justify-center text-[var(--calm-text-secondary)] shrink-0"
        >
          <MessageSquareText className="w-5 h-5" />
        </button>
      )}
    </div>
  );
};
