import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  Circle,
  Film,
  Loader2,
  RotateCcw,
  Square,
  Video,
} from "lucide-react";
import {
  inspectVideoBlob,
  isVideoFile,
  MAX_CLIENT_VIDEO_BYTES,
  MediaAnalyzeResponse,
  resolveVideoMimeType,
  uploadVideoWithProgress,
} from "../../lib/videoUpload";
import { Sheet } from "../calm/Sheet";

export type { MediaAnalyzeResponse };

const MAX_RECORD_SECONDS = 30;

export interface VideoCaptureSheetProps {
  open: boolean;
  onClose: () => void;
  activeMachine: string;
  onAnalyzed: (result: MediaAnalyzeResponse, fileName: string) => void;
  onError: (msg: string) => void;
  onAnalyzingChange?: (busy: boolean) => void;
}

function pickSupportedRecorderMime(): string {
  if (typeof MediaRecorder === "undefined") return "";
  const candidates = [
    "video/webm;codecs=vp9,opus",
    "video/webm",
    "video/mp4",
  ];
  for (const c of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(c)) return c;
    } catch {
      // ignore unsupported mime query
    }
  }
  return "";
}

export const VideoCaptureSheet: React.FC<VideoCaptureSheetProps> = ({
  open,
  onClose,
  activeMachine,
  onAnalyzed,
  onError,
  onAnalyzingChange,
}) => {
  const [phase, setPhase] = useState<
    "idle" | "camera" | "recording" | "preview" | "uploading"
  >("idle");
  const [remainingSec, setRemainingSec] = useState(MAX_RECORD_SECONDS);
  const [uploadPct, setUploadPct] = useState(0);
  const [blobState, setBlobState] = useState<{
    blob: Blob;
    url: string;
    fileName: string;
    mimeType: string;
    durationSec?: number;
    thumbnailUrl?: string;
  } | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  const liveVideoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const nativeCaptureInputRef = useRef<HTMLInputElement | null>(null);
  const startTimeRef = useRef<number>(0);

  const stopCameraTracks = useCallback(() => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      try {
        recorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    recorderRef.current = null;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }, []);

  const clearPreview = useCallback(() => {
    setBlobState((prev) => {
      if (prev?.url) URL.revokeObjectURL(prev.url);
      return null;
    });
  }, []);

  useEffect(() => {
    if (!open) {
      stopCameraTracks();
      clearPreview();
      setPhase("idle");
      setRemainingSec(MAX_RECORD_SECONDS);
      setUploadPct(0);
      setLocalError(null);
      onAnalyzingChange?.(false);
    }
  }, [open, stopCameraTracks, clearPreview, onAnalyzingChange]);

  useEffect(() => {
    return () => {
      stopCameraTracks();
      if (blobState?.url) URL.revokeObjectURL(blobState.url);
    };
  }, [stopCameraTracks, blobState?.url]);

  const preparePreviewFromBlob = useCallback(
    async (blob: Blob, fileName: string, mimeType: string, knownDurationSec?: number) => {
      setLocalError(null);
      const inspected = await inspectVideoBlob(blob, knownDurationSec);
      if (!inspected.ok) {
        const msg =
          inspected.code === "size"
            ? `≤ 50 MB (${inspected.message})`
            : inspected.code === "duration"
            ? `≤ 60s (${inspected.message})`
            : "MP4 / WebM / MOV";
        setLocalError(msg);
        onError(msg);
        setPhase("idle");
        return;
      }

      stopCameraTracks();
      clearPreview();
      const url = URL.createObjectURL(blob);
      setBlobState({
        blob,
        url,
        fileName,
        mimeType,
        durationSec: inspected.durationSec ?? knownDurationSec,
        thumbnailUrl: inspected.thumbnailUrl,
      });
      setPhase("preview");
    },
    [clearPreview, onError, stopCameraTracks]
  );

  const openRecorderCamera = async () => {
    setLocalError(null);
    // Fallback to native camera capture input when MediaRecorder or getUserMedia is unavailable
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      nativeCaptureInputRef.current?.click();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: true,
      });
      streamRef.current = stream;
      setPhase("camera");
      window.setTimeout(() => {
        if (liveVideoRef.current) {
          liveVideoRef.current.srcObject = stream;
          void liveVideoRef.current.play().catch(() => undefined);
        }
      }, 40);
    } catch {
      // iOS/Android webviews or denied inline camera: fallback to phone's native video camera input
      nativeCaptureInputRef.current?.click();
    }
  };

  const stopRecording = useCallback(() => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state === "recording") {
      try {
        recorderRef.current.stop();
      } catch {
        // ignore
      }
    }
  }, []);

  const startRecording = () => {
    if (!streamRef.current) return;
    setLocalError(null);
    chunksRef.current = [];
    const mime = pickSupportedRecorderMime();
    let rec: MediaRecorder;
    try {
      rec = mime
        ? new MediaRecorder(streamRef.current, { mimeType: mime, videoBitsPerSecond: 1_500_000 })
        : new MediaRecorder(streamRef.current);
    } catch {
      try {
        rec = new MediaRecorder(streamRef.current);
      } catch {
        stopCameraTracks();
        nativeCaptureInputRef.current?.click();
        return;
      }
    }
    recorderRef.current = rec;
    startTimeRef.current = Date.now();
    setRemainingSec(MAX_RECORD_SECONDS);
    setPhase("recording");

    rec.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        chunksRef.current.push(ev.data);
      }
    };

    rec.onstop = () => {
      const elapsed = Math.max(
        1,
        Math.min(MAX_RECORD_SECONDS, Math.round((Date.now() - startTimeRef.current) / 1000))
      );
      const outMime = (rec.mimeType || mime || "video/webm").split(";")[0];
      const ext = outMime.includes("mp4") ? "mp4" : "webm";
      const blob = new Blob(chunksRef.current, { type: outMime });
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      if (blob.size > MAX_CLIENT_VIDEO_BYTES) {
        const msg = "≤ 50 MB";
        setLocalError(msg);
        onError(msg);
        setPhase("idle");
        return;
      }
      void preparePreviewFromBlob(
        blob,
        `${activeMachine.toLowerCase()}-${Date.now()}.${ext}`,
        outMime,
        elapsed
      );
    };

    rec.start(500);
    timerRef.current = window.setInterval(() => {
      const elapsedSec = Math.floor((Date.now() - startTimeRef.current) / 1000);
      const left = Math.max(0, MAX_RECORD_SECONDS - elapsedSec);
      setRemainingSec(left);
      if (left <= 0) {
        stopRecording();
      }
    }, 250);
  };

  const handlePickFile = (file: File) => {
    setLocalError(null);
    if (!isVideoFile(file)) {
      const msg = "MP4 / WebM / MOV";
      setLocalError(msg);
      onError(msg);
      return;
    }
    const resolvedMime = resolveVideoMimeType(file, file.name);
    void preparePreviewFromBlob(file, file.name, resolvedMime);
  };

  const sendVideoForAnalysis = async () => {
    if (!blobState) return;
    setLocalError(null);
    setUploadPct(0);
    setPhase("uploading");
    onAnalyzingChange?.(true);
    try {
      const data = await uploadVideoWithProgress({
        blob: blobState.blob,
        fileName: blobState.fileName,
        machineId: activeMachine,
        mimeType: blobState.mimeType,
        durationSec: blobState.durationSec,
        onProgress: (pct) => setUploadPct(pct),
      });
      onAnalyzed(
        {
          ...data,
          durationSec: data.durationSec ?? blobState.durationSec,
          thumbnailUrl: blobState.thumbnailUrl,
        },
        blobState.fileName
      );
      onAnalyzingChange?.(false);
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Upload failed";
      setLocalError(msg);
      setPhase("preview");
      onAnalyzingChange?.(false);
      onError(msg);
    }
  };

  const r = 24;
  const circ = 2 * Math.PI * r;
  const recProgress = (MAX_RECORD_SECONDS - remainingSec) / MAX_RECORD_SECONDS;
  const recStrokeOffset = circ * (1 - recProgress);

  const upR = 26;
  const upCirc = 2 * Math.PI * upR;
  const upStrokeOffset = upCirc * (1 - uploadPct / 100);

  return (
    <Sheet open={open} onClose={onClose} title={activeMachine} subtitle="≤ 30s REC · ≤ 60s · ≤ 50 MB">
      <div className="space-y-4">
        {/* Native phone camera capture fallback (iOS/Android webviews) */}
        <input
          ref={nativeCaptureInputRef}
          type="file"
          accept="video/*"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) handlePickFile(file);
          }}
        />
        {/* Pick from gallery input */}
        <input
          ref={galleryInputRef}
          type="file"
          accept="video/mp4,video/webm,video/quicktime,video/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) handlePickFile(file);
          }}
        />

        {localError && (
          <div
            role="alert"
            className="rounded-2xl border-2 border-[#EF4444] bg-[#EF4444]/15 px-3.5 py-2.5 text-xs font-mono font-bold text-[var(--calm-text)] flex items-center gap-2"
          >
            <AlertTriangle className="w-4 h-4 text-[#EF4444] shrink-0" />
            <span>{localError}</span>
          </div>
        )}

        {/* IDLE: Two BIG >= 64px Pictogram Buttons (RECORD & PICK FROM GALLERY) */}
        {phase === "idle" && (
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => void openRecorderCamera()}
              aria-label="Record video"
              className="calm-btn min-h-[116px] rounded-3xl border-2 border-[#EF4444]/60 bg-[#EF4444]/15 text-[var(--calm-text)] flex flex-col items-center justify-center gap-2 p-4"
            >
              <div className="w-16 h-16 rounded-full bg-[#EF4444] text-white flex items-center justify-center shadow-lg">
                <Video className="w-8 h-8" />
              </div>
              <span className="font-mono text-xs font-extrabold tabular-nums">30s</span>
            </button>

            <button
              type="button"
              onClick={() => galleryInputRef.current?.click()}
              aria-label="Pick video from gallery"
              className="calm-btn min-h-[116px] rounded-3xl border-2 border-[#22D3EE]/55 bg-[#22D3EE]/12 text-[var(--calm-text)] flex flex-col items-center justify-center gap-2 p-4"
            >
              <div className="w-16 h-16 rounded-full bg-[#22D3EE] text-[#0B0D10] flex items-center justify-center shadow-lg">
                <Film className="w-8 h-8" />
              </div>
              <span className="font-mono text-xs font-extrabold tabular-nums">≤ 50 MB</span>
            </button>
          </div>
        )}

        {/* CAMERA READY / RECORDING */}
        {(phase === "camera" || phase === "recording") && (
          <div className="space-y-3">
            <div className="relative rounded-3xl overflow-hidden bg-black aspect-[4/3] border border-[var(--calm-border-strong)]">
              <video
                ref={liveVideoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover"
              />
              {phase === "recording" && (
                <div className="absolute top-3 right-3 w-16 h-16 rounded-full bg-black/70 flex items-center justify-center">
                  <svg viewBox="0 0 60 60" className="w-16 h-16 -rotate-90">
                    <circle
                      cx="30"
                      cy="30"
                      r={r}
                      fill="none"
                      stroke="rgba(255,255,255,0.22)"
                      strokeWidth="5"
                    />
                    <circle
                      cx="30"
                      cy="30"
                      r={r}
                      fill="none"
                      stroke="#EF4444"
                      strokeWidth="5"
                      strokeLinecap="round"
                      strokeDasharray={circ}
                      strokeDashoffset={recStrokeOffset}
                    />
                  </svg>
                  <span className="absolute font-mono text-sm font-extrabold text-white tabular-nums">
                    {remainingSec}s
                  </span>
                </div>
              )}
            </div>

            <div className="flex items-center justify-center gap-4">
              {phase === "camera" ? (
                <button
                  type="button"
                  onClick={startRecording}
                  aria-label="Start recording"
                  className="calm-btn min-h-[72px] min-w-[72px] rounded-full bg-[#EF4444] text-white border-4 border-white/80 flex items-center justify-center shadow-xl"
                >
                  <Circle className="w-8 h-8 fill-white" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopRecording}
                  aria-label="Stop recording"
                  className="calm-btn min-h-[72px] min-w-[72px] rounded-full bg-[#EF4444] text-white border-4 border-white/80 flex items-center justify-center shadow-xl"
                >
                  <Square className="w-7 h-7 fill-white" />
                </button>
              )}
            </div>
          </div>
        )}

        {/* PREVIEW / UPLOADING */}
        {(phase === "preview" || phase === "uploading") && blobState && (
          <div className="space-y-3">
            <div className="relative rounded-3xl overflow-hidden bg-black aspect-video border border-[var(--calm-border-strong)]">
              <video
                src={blobState.url}
                poster={blobState.thumbnailUrl}
                controls={phase !== "uploading"}
                playsInline
                className="w-full h-full object-contain"
              />

              {/* Upload Progress Ring Overlay */}
              {phase === "uploading" && (
                <div className="absolute inset-0 bg-black/70 backdrop-blur-sm flex flex-col items-center justify-center gap-2">
                  <div className="relative w-20 h-20 flex items-center justify-center">
                    <svg viewBox="0 0 64 64" className="w-20 h-20 -rotate-90">
                      <circle
                        cx="32"
                        cy="32"
                        r={upR}
                        fill="none"
                        stroke="rgba(255,255,255,0.2)"
                        strokeWidth="5"
                      />
                      <circle
                        cx="32"
                        cy="32"
                        r={upR}
                        fill="none"
                        stroke="#22D3EE"
                        strokeWidth="5"
                        strokeLinecap="round"
                        strokeDasharray={upCirc}
                        strokeDashoffset={upStrokeOffset}
                      />
                    </svg>
                    <div className="absolute inset-0 flex items-center justify-center">
                      {uploadPct >= 100 ? (
                        <Loader2 className="w-7 h-7 text-[#22D3EE] animate-spin" />
                      ) : (
                        <span className="font-mono text-sm font-extrabold text-white tabular-nums">
                          {uploadPct}%
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between text-xs font-mono text-[var(--calm-text-muted)] px-1">
              <span className="inline-flex items-center gap-1.5 truncate">
                <Film className="w-4 h-4 text-[#22D3EE]" />
                <span className="truncate">{blobState.fileName}</span>
              </span>
              <span className="shrink-0 tabular-nums">
                {blobState.durationSec ? `${blobState.durationSec}s · ` : ""}
                {(blobState.blob.size / (1024 * 1024)).toFixed(1)} MB
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                disabled={phase === "uploading"}
                onClick={() => {
                  clearPreview();
                  setPhase("idle");
                }}
                aria-label="Retake"
                className="calm-btn min-h-[68px] rounded-2xl border-2 border-[var(--calm-border-strong)] bg-[var(--calm-chip-bg)] text-[var(--calm-text)] font-bold flex items-center justify-center gap-2 disabled:opacity-45"
              >
                <RotateCcw className="w-7 h-7" />
              </button>

              <button
                type="button"
                disabled={phase === "uploading"}
                onClick={() => void sendVideoForAnalysis()}
                aria-label="Send video"
                className="calm-btn min-h-[68px] rounded-2xl bg-[#22C55E] text-[#052E16] font-extrabold text-2xl flex items-center justify-center gap-2 shadow-lg disabled:opacity-65"
              >
                {phase === "uploading" ? (
                  <Loader2 className="w-7 h-7 animate-spin" />
                ) : (
                  <>
                    <Check className="w-8 h-8" strokeWidth={3.2} />
                    <span>✓</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    </Sheet>
  );
};
