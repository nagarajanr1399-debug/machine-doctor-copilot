export const MAX_CLIENT_VIDEO_BYTES = 50 * 1024 * 1024; // 50 MB
export const MAX_CLIENT_VIDEO_SECONDS = 60; // 60 s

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
  thumbnailUrl?: string;
}

export interface VideoInspectionResult {
  ok: true;
  durationSec?: number;
  thumbnailUrl?: string;
}

export interface VideoInspectionError {
  ok: false;
  code: "size" | "duration" | "type";
  message: string;
}

export function isVideoFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  if (file.type && file.type.startsWith("video/")) return true;
  return lower.endsWith(".mp4") || lower.endsWith(".webm") || lower.endsWith(".mov");
}

export function resolveVideoMimeType(file: Blob, fileName: string): string {
  const raw = (file.type || "").toLowerCase().split(";")[0].trim();
  if (raw === "video/mp4" || raw === "video/webm" || raw === "video/quicktime") {
    return raw;
  }
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".mp4")) return "video/mp4";
  if (lower.endsWith(".mov")) return "video/quicktime";
  if (lower.endsWith(".webm")) return "video/webm";
  return raw.startsWith("video/") ? raw : "video/webm";
}

/**
 * Validates size (<= 50 MB), reads duration via a hidden <video> element (<= 60 s),
 * and captures a compressed JPEG first-frame thumbnail when the browser can decode it.
 */
export async function inspectVideoBlob(
  blob: Blob,
  knownDurationSec?: number
): Promise<VideoInspectionResult | VideoInspectionError> {
  if (blob.size <= 0) {
    return { ok: false, code: "type", message: "0 B" };
  }
  if (blob.size > MAX_CLIENT_VIDEO_BYTES) {
    return {
      ok: false,
      code: "size",
      message: `${(blob.size / (1024 * 1024)).toFixed(1)} MB > 50 MB`,
    };
  }
  if (typeof knownDurationSec === "number" && knownDurationSec > MAX_CLIENT_VIDEO_SECONDS) {
    return {
      ok: false,
      code: "duration",
      message: `${Math.round(knownDurationSec)}s > 60s`,
    };
  }

  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(blob);
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    video.playsInline = true;
    video.src = objectUrl;

    let settled = false;
    const finish = (res: VideoInspectionResult | VideoInspectionError) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      video.pause();
      video.removeAttribute("src");
      video.load();
      URL.revokeObjectURL(objectUrl);
      resolve(res);
    };

    const captureFrame = (duration?: number) => {
      let thumbnailUrl: string | undefined;
      try {
        const vw = video.videoWidth || 0;
        const vh = video.videoHeight || 0;
        if (vw > 0 && vh > 0) {
          const maxW = 480;
          const scale = vw > maxW ? maxW / vw : 1;
          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.round(vw * scale));
          canvas.height = Math.max(1, Math.round(vh * scale));
          const ctx = canvas.getContext("2d");
          if (ctx) {
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            thumbnailUrl = canvas.toDataURL("image/jpeg", 0.74);
          }
        }
      } catch {
        // Ignore cross-origin / codec frame capture errors
      }
      finish({ ok: true, durationSec: duration, thumbnailUrl });
    };

    // Fallback timeout if browser cannot decode metadata (e.g. HEVC .mov on desktop Chrome)
    const timer = window.setTimeout(() => {
      finish({
        ok: true,
        durationSec:
          typeof knownDurationSec === "number" && knownDurationSec > 0
            ? Math.round(knownDurationSec)
            : undefined,
      });
    }, 3500);

    video.onloadedmetadata = () => {
      const rawDur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : knownDurationSec;
      const roundedDur = typeof rawDur === "number" && rawDur > 0 ? Math.round(rawDur) : undefined;
      if (typeof rawDur === "number" && Number.isFinite(rawDur) && rawDur > MAX_CLIENT_VIDEO_SECONDS + 0.5) {
        finish({
          ok: false,
          code: "duration",
          message: `${Math.round(rawDur)}s > 60s`,
        });
        return;
      }

      if (video.readyState >= 2) {
        captureFrame(roundedDur);
        return;
      }
      video.onloadeddata = () => captureFrame(roundedDur);
      try {
        video.currentTime = Math.min(0.25, (rawDur || 1) / 4);
      } catch {
        // ignore seek error before loadeddata
      }
      video.onseeked = () => captureFrame(roundedDur);
    };

    video.onerror = () => {
      // Allow server-side validation for codecs the browser can't preview locally
      finish({
        ok: true,
        durationSec:
          typeof knownDurationSec === "number" && knownDurationSec > 0
            ? Math.round(knownDurationSec)
            : undefined,
      });
    };
  });
}

/**
 * Streams a raw binary video Blob/File to POST /api/media/analyze with XHR upload progress.
 */
export function uploadVideoWithProgress(input: {
  blob: Blob;
  fileName: string;
  machineId: string;
  mimeType?: string;
  durationSec?: number;
  onProgress?: (pct: number) => void;
}): Promise<MediaAnalyzeResponse> {
  return new Promise((resolve, reject) => {
    const params = new URLSearchParams({
      kind: "video",
      machine: input.machineId,
      name: input.fileName,
    });
    if (typeof input.durationSec === "number" && input.durationSec > 0) {
      params.set("durationSec", String(Math.round(input.durationSec)));
    }

    const xhr = new XMLHttpRequest();
    xhr.open("POST", `/api/media/analyze?${params.toString()}`, true);
    xhr.timeout = 95_000;
    const contentType = input.mimeType || resolveVideoMimeType(input.blob, input.fileName);
    xhr.setRequestHeader("Content-Type", contentType);

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && ev.total > 0) {
        const pct = Math.min(100, Math.round((ev.loaded / ev.total) * 100));
        input.onProgress?.(pct);
      }
    };

    xhr.upload.onload = () => {
      input.onProgress?.(100);
    };

    xhr.onload = () => {
      let data: Record<string, unknown> = {};
      try {
        data = JSON.parse(xhr.responseText || "{}") as Record<string, unknown>;
      } catch {
        // ignore non-JSON body
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(data as unknown as MediaAnalyzeResponse);
      } else {
        reject(new Error(String(data.error || `HTTP ${xhr.status}`)));
      }
    };

    xhr.onerror = () => {
      reject(new Error("Network error uploading video."));
    };

    xhr.ontimeout = () => {
      reject(new Error("Video analysis timed out (90s) — try a shorter clip."));
    };

    xhr.send(input.blob);
  });
}
