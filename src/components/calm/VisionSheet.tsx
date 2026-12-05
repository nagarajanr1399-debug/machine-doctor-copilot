import React from "react";
import { Camera, Image as ImageIcon, ImagePlus, Radio, ScanLine, Video } from "lucide-react";
import type { UiStrings } from "../../i18n/strings";
import { PrimaryButton } from "./Buttons";
import { Sheet } from "./Sheet";

export type AlarmPresetKey = "vmc2_2001" | "vmc3_2001" | "im1_3010";

export interface AlarmPresetInfo {
  machine: string;
  alarm: string;
  title: string;
  detail: string;
  metric: string;
}

export interface VisionSheetProps {
  open: boolean;
  onClose: () => void;
  visionMode: "simulator" | "camera" | "photo";
  selectedPreset: AlarmPresetKey;
  presets: Record<AlarmPresetKey, AlarmPresetInfo>;
  cameraActive: boolean;
  continuousCam: boolean;
  photoPreviewUrl: string | null;
  analyzingDoc: boolean;
  frameSentFlash: boolean;
  dragOverVision: boolean;
  simCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  ui: UiStrings;
  htmlLang: string;
  onSelectSim: () => void;
  onStartCamera: () => void;
  onTakePhoto: () => void;
  onUploadFile: () => void;
  onSelectPreset: (key: AlarmPresetKey) => void;
  onToggleContinuousCamera: () => void;
  onSendAlarmFrame: () => void;
  onDragOverChange: (over: boolean) => void;
  onDropFile: (file: File) => void;
}

export const VisionSheet: React.FC<VisionSheetProps> = ({
  open,
  onClose,
  visionMode,
  selectedPreset,
  presets,
  cameraActive,
  continuousCam,
  photoPreviewUrl,
  analyzingDoc,
  frameSentFlash,
  dragOverVision,
  simCanvasRef,
  videoRef,
  ui,
  htmlLang,
  onSelectSim,
  onStartCamera,
  onTakePhoto,
  onUploadFile,
  onSelectPreset,
  onToggleContinuousCamera,
  onSendAlarmFrame,
  onDragOverChange,
  onDropFile,
}) => {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      keepMounted
      title={ui.sendAlarmFrame}
      subtitle={`${presets[selectedPreset].machine} · ${presets[selectedPreset].alarm}`}
    >
      <div className="space-y-4">
        {/* 2x2 Mode Selector */}
        <div className="grid grid-cols-2 gap-2">
          <PrimaryButton
            variant="secondary"
            active={visionMode === "simulator"}
            onClick={onSelectSim}
          >
            <ScanLine className="w-4 h-4 shrink-0" />
            <span>HMI</span>
          </PrimaryButton>
          <PrimaryButton
            variant="secondary"
            active={visionMode === "camera"}
            onClick={onStartCamera}
          >
            <Video className="w-4 h-4 shrink-0" />
            <span>1fps</span>
          </PrimaryButton>
          <PrimaryButton
            variant="secondary"
            active={visionMode === "photo"}
            onClick={onTakePhoto}
          >
            <Camera className="w-4 h-4 shrink-0" />
            <span lang={htmlLang}>{ui.takePhoto}</span>
          </PrimaryButton>
          <PrimaryButton
            variant="secondary"
            disabled={analyzingDoc}
            onClick={onUploadFile}
          >
            <ImagePlus className="w-4 h-4 shrink-0" />
            <span lang={htmlLang}>{ui.uploadLabel}</span>
          </PrimaryButton>
        </div>

        {/* HMI Presets */}
        {visionMode === "simulator" && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {(Object.keys(presets) as AlarmPresetKey[]).map((key) => {
              const active = selectedPreset === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => onSelectPreset(key)}
                  className={`calm-btn min-h-[56px] px-3 rounded-2xl border text-xs font-mono ${
                    active
                      ? "border-[#22D3EE] bg-[#22D3EE]/12 text-[#22D3EE] font-semibold"
                      : "border-[var(--calm-border)] bg-[var(--calm-chip-bg)] text-[var(--calm-text-secondary)]"
                  }`}
                >
                  {presets[key].machine} · {presets[key].alarm}
                </button>
              );
            })}
          </div>
        )}

        {/* 1fps Stream Toggle when Camera Active */}
        {visionMode === "camera" && cameraActive && (
          <PrimaryButton
            variant={continuousCam ? "danger" : "secondary"}
            fullWidth
            onClick={onToggleContinuousCamera}
          >
            <Radio className="w-4 h-4" />
            <span>{continuousCam ? "1fps ■" : "1fps ▶"}</span>
          </PrimaryButton>
        )}

        {/* Clean Viewport (zero HUD corner brackets / scanlines; canvas & video stay mounted) */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            onDragOverChange(true);
          }}
          onDragLeave={() => onDragOverChange(false)}
          onDrop={(e) => {
            e.preventDefault();
            onDragOverChange(false);
            const file = e.dataTransfer.files?.[0];
            if (file) onDropFile(file);
          }}
          className={`relative rounded-[20px] overflow-hidden bg-[#05080F] border transition-colors ${
            dragOverVision
              ? "border-[#22D3EE] ring-2 ring-[#22D3EE]/35"
              : "border-[var(--calm-border)]"
          }`}
        >
          <div className={visionMode === "photo" && photoPreviewUrl ? "block" : "hidden"}>
            <div className="aspect-video flex items-center justify-center bg-black">
              {photoPreviewUrl && (
                <img
                  src={photoPreviewUrl}
                  alt=""
                  className="w-full h-full object-contain"
                />
              )}
            </div>
          </div>

          <div className={visionMode === "simulator" ? "block" : "hidden"}>
            <canvas ref={simCanvasRef} width={640} height={240} className="w-full block" />
          </div>

          <div className={visionMode === "camera" ? "block" : "hidden"}>
            <div className="aspect-video flex items-center justify-center bg-black">
              <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
            </div>
          </div>
        </div>

        {/* Send Alarm Frame Action */}
        <PrimaryButton variant="gradient" fullWidth onClick={onSendAlarmFrame}>
          {visionMode === "photo" ? (
            <ImageIcon className="w-4 h-4" />
          ) : (
            <Camera className="w-4 h-4" />
          )}
          <span lang={htmlLang}>
            {frameSentFlash ? "✓ 1024px JPEG" : ui.sendAlarmFrame}
          </span>
        </PrimaryButton>
      </div>
    </Sheet>
  );
};
