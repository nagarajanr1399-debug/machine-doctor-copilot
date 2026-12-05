import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Circle,
  Film,
  Loader2,
  RotateCcw,
  SendHorizontal,
  Square,
  Upload,
  Video,
} from "lucide-react";
import { Sheet } from "../calm/Sheet";

const MAX_RECORD_SECONDS = 30;
const MAX_VIDEO_BYTES = 50 * 1024 * 1024;

export interface MediaAnalyzeResponse {
  mediaId: string;
  kind: "video" | "image";
  machine: string;
  summary: string;
  findings: string[];
  durationSec?: number;
  sizeBytes: number;
  storageUrl?: string | null;
  createdAt: string;
}

export interface VideoCaptureSheetProps {
  open: boolean;
  onClose: () => void;
  activeMachine: string;
  onAnalyzed: (result: MediaAnalyzeResponse, fileName: string) => void;
  onError: (msg: string) => void;
}

function pickSupportedRecorderMime(): string {
  if (typeof MediaRecorder === "undefined") return "";
  const candidates = [
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm",
    "video/mp4",
  ];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c)) return c;
  }
  return "";
}

export const VideoCaptureSheet: React.FC<VideoCaptureSheetProps> = ({
  open,
  onClose,
  activeMachine,
  onAnalyzed,
  onError,
}) => {
  const [phase, setPhase] = useState<"idle" | "camera" | "recording" | "preview" | "uploading">(
    "idle"
  );
  const [remainingSec, setRemainingSec] = useState(MAX_RECORD_SECONDS);
  const [recordedSec, setRecordedSec] = useState(0);
  const [blobState, setBlobState] = useState<{
    blob: Blob;
    url: string;
    fileName: string;
    mimeType: string;
  } | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  const liveVideoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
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
      setRecordedSec(0);
      setLocalError(null);
    }
  }, [open, stopCameraTracks, clearPreview]);

  useEffect(() => {
    return () => {
      stopCameraTracks();
      if (blobState?.url) URL.revokeObjectURL(blobState.url);
    };
  }, [stopCameraTracks, blobState?.url]);

  const openRecorderCamera = async () => {
    setLocalError(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setLocalError("MediaRecorder unavailable — use file upload (MP4/WebM/MOV).");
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
      setLocalError("Camera/mic denied — pick a video file (max 50 MB).");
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
      rec = new MediaRecorder(streamRef.current);
    }
    recorderRef.current = rec;
    startTimeRef.current = Date.now();
    setRemainingSec(MAX_RECORD_SECONDS);
    setRecordedSec(0);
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
      setRecordedSec(elapsed);
      const outMime = (rec.mimeType || mime || "video/webm").split(";")[0];
      const ext = outMime.includes("mp4") ? "mp4" : "webm";
      const blob = new Blob(chunksRef.current, { type: outMime });
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      if (blob.size > MAX_VIDEO_BYTES) {
        setLocalError("50 MB max");
        setPhase("idle");
        return;
      }
      const url = URL.createObjectURL(blob);
      setBlobState({
        blob,
        url,
        fileName: `${activeMachine.toLowerCase()}-${Date.now()}.${ext}`,
        mimeType: outMime,
      });
      setPhase("preview");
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
    const lower = file.name.toLowerCase();
    const okMime =
      file.type === "video/mp4" ||
      file.type === "video/webm" ||
      file.type === "video/quicktime" ||
      lower.endsWith(".mp4") ||
      lower.endsWith(".webm") ||
      lower.endsWith(".mov");

    if (!okMime) {
      setLocalError("MP4 / WebM / MOV");
      return;
    }
    if (file.size > MAX_VIDEO_BYTES) {
      setLocalError("50 MB max");
      return;
    }
    stopCameraTracks();
    clearPreview();
    const resolvedMime =
      file.type ||
      (lower.endsWith(".mov")
        ? "video/quicktime"
        : lower.endsWith(".webm")
        ? "video/webm"
        : "video/mp4");
    const url = URL.createObjectURL(file);
    setBlobState({
      blob: file,
      url,
      fileName: file.name,
      mimeType: resolvedMime,
    });
    setPhase("preview");
  };

  const sendVideoForAnalysis = async () => {
    if (!blobState) return;
    setLocalError(null);
    setPhase("uploading");
    try {
      const res = await fetch("/api/media/analyze", {
        method: "POST",
        headers: {
          "Content-Type": blobState.mimeType,
          "x-file-name": encodeURIComponent(blobState.fileName),
          "x-machine-id": activeMachine,
          ...(recordedSec > 0 ? { "x-duration-sec": String(recordedSec) } : {}),
        },
        body: blobState.blob,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      onAnalyzed(data as MediaAnalyzeResponse, blobState.fileName);
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Upload failed";
      setLocalError(msg);
      setPhase("preview");
      onError(msg);
    }
  };

  const r = 24;
  const circ = 2 * Math.PI * r;
  const progress = (MAX_RECORD_SECONDS - remainingSec) / MAX_RECORD_SECONDS;
  const strokeOffset = circ * (1 - progress);

  return (
    <Sheet open={open} onClose={onClose} title={activeMachine} subtitle="≤ 30s · ≤ 50 MB">
      <div className="space-y-4">
        <input
          ref={fileInputRef}
          type="file"
          accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"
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
            className="rounded-2xl border-2 border-[#EF4444] bg-[#EF4444]/15 px-3.5 py-2.5 text-xs font-mono font-bold text-[var(--calm-text)]"
          >
            {localError}
          </div>
        )}

        {/* IDLE: Two BIG >= 64px Icon Buttons (Record or Pick File) */}
        {phase === "idle" && (
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => void openRecorderCamera()}
              aria-label="Record video"
              className="calm-btn min-h-[112px] rounded-3xl border-2 border-[#EF4444]/60 bg-[#EF4444]/15 text-[var(--calm-text)] flex flex-col items-center justify-center gap-2 p-4"
            >
              <div className="w-14 h-14 rounded-full bg-[#EF4444] text-white flex items-center justify-center shadow-lg">
                <Video className="w-7 h-7" />
              </div>
              <span className="font-mono text-xs font-extrabold">30s REC</span>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              aria-label="Upload video file"
              className="calm-btn min-h-[112px] rounded-3xl border-2 border-[#22D3EE]/50 bg-[#22D3EE]/12 text-[var(--calm-text)] flex flex-col items-center justify-center gap-2 p-4"
            >
              <div className="w-14 h-14 rounded-full bg-[#22D3EE] text-[#0B0D10] flex items-center justify-center shadow-lg">
                <Upload className="w-7 h-7" />
              </div>
              <span className="font-mono text-xs font-extrabold">MP4 / WEBM</span>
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
                      strokeDashoffset={strokeOffset}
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
            <div className="rounded-3xl overflow-hidden bg-black aspect-video border border-[var(--calm-border-strong)]">
              <video
                src={blobState.url}
                controls
                playsInline
                className="w-full h-full object-contain"
              />
            </div>

            <div className="flex items-center justify-between text-xs font-mono text-[var(--calm-text-muted)] px-1">
              <span className="inline-flex items-center gap-1.5 truncate">
                <Film className="w-4 h-4 text-[#22D3EE]" />
                <span className="truncate">{blobState.fileName}</span>
              </span>
              <span className="shrink-0 tabular-nums">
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
                className="calm-btn min-h-[64px] rounded-2xl border-2 border-[var(--calm-border-strong)] bg-[var(--calm-chip-bg)] text-[var(--calm-text)] font-bold flex items-center justify-center gap-2 disabled:opacity-45"
              >
                <RotateCcw className="w-6 h-6" />
              </button>

              <button
                type="button"
                disabled={phase === "uploading"}
                onClick={() => void sendVideoForAnalysis()}
                aria-label="Send video"
                className="calm-btn min-h-[64px] rounded-2xl bg-[#22C55E] text-[#052E16] font-extrabold flex items-center justify-center gap-2 shadow-lg disabled:opacity-65"
              >
                {phase === "uploading" ? (
                  <Loader2 className="w-7 h-7 animate-spin" />
                ) : (
                  <>
                    <SendHorizontal className="w-6 h-6" />
                    <CheckCircle2 className="w-5 h-5" />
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
