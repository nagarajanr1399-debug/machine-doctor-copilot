import React from "react";
import {
  Camera,
  Film,
  Keyboard,
  Mic,
  MicOff,
  Paperclip,
  PhoneOff,
  SendHorizontal,
  SlidersHorizontal,
  Video,
  VideoOff,
} from "lucide-react";
import type { UiStrings } from "../../i18n/strings";

export interface CallBottomDockProps {
  inCall: boolean;
  connecting: boolean;
  micMuted: boolean;
  cameraActive: boolean;
  analyzingDoc: boolean;
  keyboardOpen: boolean;
  textOnlyMode: boolean;
  textInput: string;
  textInputRef: React.RefObject<HTMLInputElement | null>;
  htmlLang: string;
  ui: UiStrings;
  lastLatencyMs: number | null;
  onTextInputChange: (val: string) => void;
  onSendText: (text: string) => void;
  onEndCall: () => void;
  onToggleMicMute: () => void;
  onToggleCamera: () => void;
  onTakePhoto: () => void;
  onOpenVideoSheet: () => void;
  onUploadFile: () => void;
  onToggleKeyboard: () => void;
  onOpenSettings: () => void;
}

export const CallBottomDock: React.FC<CallBottomDockProps> = ({
  inCall,
  connecting,
  micMuted,
  cameraActive,
  analyzingDoc,
  keyboardOpen,
  textOnlyMode,
  textInput,
  textInputRef,
  htmlLang,
  ui,
  lastLatencyMs,
  onTextInputChange,
  onSendText,
  onEndCall,
  onToggleMicMute,
  onToggleCamera,
  onTakePhoto,
  onOpenVideoSheet,
  onUploadFile,
  onToggleKeyboard,
  onOpenSettings,
}) => {
  // Text input is ALWAYS visible when idle, in textOnlyMode, or when Keyboard button is active (never 0x0)
  const showTextBar = !inCall || textOnlyMode || keyboardOpen;

  const latencyDot =
    lastLatencyMs === null
      ? "bg-slate-400"
      : lastLatencyMs < 1000
      ? "bg-[#22C55E]"
      : lastLatencyMs < 1500
      ? "bg-[#F59E0B]"
      : "bg-[#EF4444]";

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!textInput.trim()) return;
    onSendText(textInput);
  };

  return (
    <div className="rounded-[26px] border border-[var(--calm-border-strong)] bg-[var(--calm-surface-strong)] backdrop-blur-xl p-3 space-y-3 shadow-xl">
      {/* Always-reachable Text Bar (visible in idle, text mode, or when keyboard toggled) */}
      {showTextBar && (
        <form onSubmit={handleSubmit} className="flex items-center gap-2">
          <input
            ref={textInputRef}
            type="text"
            value={textInput}
            lang={htmlLang}
            onChange={(e) => onTextInputChange(e.target.value)}
            placeholder={ui.typePlaceholder}
            aria-label={ui.typePlaceholder}
            className="flex-1 min-w-0 min-h-[56px] px-4 rounded-2xl border border-[var(--calm-border-strong)] bg-[var(--calm-input-bg)] text-sm sm:text-base text-[var(--calm-text)] placeholder:text-[var(--calm-text-muted)]"
          />
          <button
            type="submit"
            disabled={!textInput.trim()}
            aria-label={ui.sendBtn}
            className="calm-btn min-h-[56px] min-w-[64px] px-4 rounded-2xl bg-[#22D3EE] disabled:opacity-40 text-[#0B0D10] font-extrabold inline-flex items-center justify-center shrink-0"
          >
            <SendHorizontal className="w-6 h-6" />
          </button>
        </form>
      )}

      {/* In-Call Big RED End-Call + >= 64px Pictogram Controls */}
      <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-2.5">
        {inCall && (
          <button
            type="button"
            onClick={onToggleMicMute}
            aria-pressed={micMuted}
            aria-label={micMuted ? "Unmute mic" : "Mute mic"}
            className={`calm-btn min-h-[64px] min-w-[64px] rounded-2xl border-2 flex items-center justify-center ${
              micMuted
                ? "bg-[#EF4444]/20 border-[#EF4444] text-[#EF4444]"
                : "bg-[var(--calm-chip-bg)] border-[var(--calm-border)] text-[var(--calm-text)]"
            }`}
          >
            {micMuted ? <MicOff className="w-7 h-7" /> : <Mic className="w-7 h-7" />}
          </button>
        )}

        <button
          type="button"
          onClick={onToggleCamera}
          aria-pressed={cameraActive}
          aria-label="Camera"
          className={`calm-btn min-h-[64px] min-w-[64px] rounded-2xl border-2 flex items-center justify-center ${
            cameraActive
              ? "bg-[#22D3EE]/20 border-[#22D3EE] text-[#22D3EE]"
              : "bg-[var(--calm-chip-bg)] border-[var(--calm-border)] text-[var(--calm-text)]"
          }`}
        >
          {cameraActive ? <Video className="w-7 h-7" /> : <VideoOff className="w-7 h-7" />}
        </button>

        <button
          type="button"
          onClick={onTakePhoto}
          aria-label={ui.takePhoto}
          className="calm-btn min-h-[64px] min-w-[64px] rounded-2xl border-2 border-[var(--calm-border)] bg-[var(--calm-chip-bg)] text-[var(--calm-text)] flex items-center justify-center"
        >
          <Camera className="w-7 h-7" />
        </button>

        <button
          type="button"
          onClick={onOpenVideoSheet}
          aria-label="Video"
          className="calm-btn min-h-[64px] min-w-[64px] rounded-2xl border-2 border-[#8B5CF6]/55 bg-[#8B5CF6]/15 text-[#A78BFA] flex items-center justify-center"
        >
          <Film className="w-7 h-7" />
        </button>

        <button
          type="button"
          disabled={analyzingDoc}
          onClick={onUploadFile}
          aria-label={ui.uploadLabel}
          className="calm-btn min-h-[64px] min-w-[64px] rounded-2xl border-2 border-[var(--calm-border)] bg-[var(--calm-chip-bg)] text-[var(--calm-text)] disabled:opacity-50 flex items-center justify-center"
        >
          <Paperclip className="w-7 h-7" />
        </button>

        <button
          type="button"
          onClick={onToggleKeyboard}
          aria-pressed={showTextBar}
          aria-label="Keyboard"
          className={`calm-btn min-h-[64px] min-w-[64px] rounded-2xl border-2 flex items-center justify-center ${
            showTextBar
              ? "bg-[#22D3EE]/18 border-[#22D3EE] text-[#22D3EE]"
              : "bg-[var(--calm-chip-bg)] border-[var(--calm-border)] text-[var(--calm-text)]"
          }`}
        >
          <Keyboard className="w-7 h-7" />
        </button>

        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="Settings"
          className="calm-btn relative min-h-[64px] min-w-[64px] rounded-2xl border-2 border-[var(--calm-border)] bg-[var(--calm-chip-bg)] text-[var(--calm-text)] flex items-center justify-center"
        >
          <SlidersHorizontal className="w-6 h-6" />
          <span
            className={`absolute top-2 right-2 w-2.5 h-2.5 rounded-full ${latencyDot}`}
            aria-hidden="true"
          />
        </button>

        {(inCall || connecting) && (
          <button
            type="button"
            onClick={onEndCall}
            aria-label="End call"
            className="calm-btn min-h-[64px] min-w-[72px] px-4 rounded-full bg-[#EF4444] hover:bg-[#DC2626] text-white flex items-center justify-center shadow-lg shadow-[#EF4444]/35"
          >
            <PhoneOff className="w-7 h-7" strokeWidth={2.4} />
          </button>
        )}
      </div>
    </div>
  );
};
