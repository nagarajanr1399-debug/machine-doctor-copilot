import React from "react";
import {
  Camera,
  HeartPulse,
  ImagePlus,
  Keyboard,
  Mic,
  PhoneOff,
  Send,
  Video,
} from "lucide-react";
import type { UiStrings } from "../../i18n/strings";
import { IconButton } from "./Buttons";

export interface BottomDockProps {
  connected: boolean;
  connecting: boolean;
  cameraActive: boolean;
  analyzingDoc: boolean;
  textInput: string;
  textInputRef: React.RefObject<HTMLInputElement | null>;
  htmlLang: string;
  ui: UiStrings;
  onTextInputChange: (v: string) => void;
  onSendText: (text: string) => void;
  onToggleCall: () => void;
  onOpenVisionSheet: () => void;
  onTakePhoto: () => void;
  onUploadFile: () => void;
  onOpenVitalsSheet: () => void;
}

export const BottomDock: React.FC<BottomDockProps> = ({
  connected,
  connecting,
  cameraActive,
  analyzingDoc,
  textInput,
  textInputRef,
  htmlLang,
  ui,
  onTextInputChange,
  onSendText,
  onToggleCall,
  onOpenVisionSheet,
  onTakePhoto,
  onUploadFile,
  onOpenVitalsSheet,
}) => {
  const isLive = connected || connecting;

  return (
    <div className="rounded-[20px] border border-[var(--calm-border)] bg-[var(--calm-surface-strong)] backdrop-blur-xl p-3.5 sm:p-4 space-y-3">
      {/* Always-Visible Text Input Row (never hidden / never 0x0 in any mode) */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSendText(textInput);
        }}
        className="flex items-center gap-2 w-full"
      >
        <input
          ref={textInputRef}
          type="text"
          lang={htmlLang}
          value={textInput}
          onChange={(e) => onTextInputChange(e.target.value)}
          placeholder={ui.typePlaceholder}
          aria-label={ui.typePlaceholder}
          className="flex-1 min-w-0 min-h-[56px] px-4 py-2 text-[15px] rounded-2xl border border-[var(--calm-border-strong)] bg-[var(--calm-input-bg)] text-[var(--calm-text)] placeholder:text-[var(--calm-text-muted)] focus:border-[#22D3EE] focus:outline-none"
        />
        <button
          type="submit"
          lang={htmlLang}
          className="calm-btn min-h-[56px] px-5 rounded-2xl calm-accent-gradient text-[#0B0D10] text-sm font-semibold inline-flex items-center gap-2 shrink-0"
        >
          <Send className="w-4 h-4" />
          <span>{ui.sendBtn}</span>
        </button>
      </form>

      {/* Scrollable Quick Chips */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
        {ui.quickChips.map((phrase) => (
          <button
            key={phrase}
            type="button"
            lang={htmlLang}
            onClick={() => onSendText(phrase)}
            className="calm-btn min-h-[44px] px-3.5 py-1.5 rounded-full border border-[var(--calm-border)] bg-[var(--calm-chip-bg)] hover:border-[#22D3EE]/55 text-xs text-[var(--calm-text-secondary)] hover:text-[var(--calm-text)] whitespace-nowrap shrink-0"
          >
            {phrase}
          </button>
        ))}
      </div>

      {/* Bottom Action Dock: Primary 72px Talk/End + Camera + Photo + Upload + Keyboard + Mobile Vitals */}
      <div className="flex items-center justify-center gap-2.5 sm:gap-3 pt-1 border-t border-[var(--calm-border)]">
        <IconButton
          active={cameraActive}
          tone="accent"
          onClick={onOpenVisionSheet}
          aria-label={ui.sendAlarmFrame}
          title={ui.sendAlarmFrame}
        >
          <Video className="w-5 h-5" />
        </IconButton>

        <IconButton
          onClick={onTakePhoto}
          aria-label={ui.takePhoto}
          title={ui.takePhoto}
        >
          <Camera className="w-5 h-5" />
        </IconButton>

        {/* Primary 72px Talk / End Call Button */}
        <button
          type="button"
          onClick={onToggleCall}
          aria-label={isLive ? "End" : ui.startCall}
          title={isLive ? "End" : ui.startCall}
          className={`calm-btn w-[72px] h-[72px] rounded-full inline-flex items-center justify-center shrink-0 transition-transform active:scale-95 ${
            isLive
              ? "bg-[#EF4444] text-white shadow-[0_8px_28px_rgba(239,68,68,0.4)]"
              : "calm-accent-gradient text-[#0B0D10] shadow-[0_10px_30px_rgba(34,211,238,0.3)]"
          }`}
        >
          {isLive ? <PhoneOff className="w-7 h-7" /> : <Mic className="w-7 h-7" />}
        </button>

        <IconButton
          disabled={analyzingDoc}
          onClick={onUploadFile}
          aria-label={ui.uploadLabel}
          title={ui.uploadLabel}
        >
          <ImagePlus className="w-5 h-5" />
        </IconButton>

        <IconButton
          onClick={() => textInputRef.current?.focus()}
          aria-label={ui.textMode}
          title={ui.textMode}
        >
          <Keyboard className="w-5 h-5" />
        </IconButton>

        <IconButton
          onClick={onOpenVitalsSheet}
          aria-label="Vitals"
          title="Vitals"
          className="xl:hidden"
        >
          <HeartPulse className="w-5 h-5" />
        </IconButton>
      </div>
    </div>
  );
};
