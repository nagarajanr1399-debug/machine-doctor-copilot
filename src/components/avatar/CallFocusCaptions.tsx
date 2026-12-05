import React, { useEffect, useRef, useState } from "react";
import { getLanguageMeta, LanguageCode } from "../../i18n/languages";

interface Props {
  userLine: string;
  agentLine: string;
  userLang: LanguageCode;
  agentLang: LanguageCode;
  activityTick: number;
}

export const CallFocusCaptions: React.FC<Props> = ({
  userLine,
  agentLine,
  userLang,
  agentLang,
  activityTick,
}) => {
  const [visible, setVisible] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!userLine && !agentLine) {
      setVisible(false);
      return;
    }
    setVisible(true);
    const id = window.setTimeout(() => {
      setVisible(false);
    }, 6000);
    return () => window.clearTimeout(id);
  }, [userLine, agentLine, activityTick]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [userLine, agentLine]);

  if (!userLine && !agentLine) {
    return null;
  }

  return (
    <div
      ref={scrollRef}
      aria-live="polite"
      className={`w-full max-w-2xl mx-auto rounded-2xl border border-[var(--hud-border)] bg-[var(--hud-bg-elevated)]/85 px-4 py-3 space-y-1.5 transition-opacity duration-500 overflow-y-auto max-h-32 ${
        visible ? "opacity-100" : "opacity-0 pointer-events-none"
      }`}
    >
      {userLine && (
        <p
          lang={getLanguageMeta(userLang).htmlLang}
          className="text-xs sm:text-sm text-[var(--hud-text-muted)] opacity-75 line-clamp-2"
        >
          {userLine}
        </p>
      )}
      {agentLine && (
        <p
          lang={getLanguageMeta(agentLang).htmlLang}
          className="text-sm sm:text-base font-medium text-[var(--hud-text)] line-clamp-2"
        >
          {agentLine}
        </p>
      )}
    </div>
  );
};
