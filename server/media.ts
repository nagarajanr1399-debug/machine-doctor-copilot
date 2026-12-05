import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import { CONFIG, getGenAI } from "./config.ts";
import {
  readMediaLog,
  resolveLocalMediaFile,
  saveMediaArtifact,
  StoredMediaRecord,
} from "./durableStorage.ts";
import { errMessage, log } from "./log.ts";

export const MAX_MEDIA_BYTES = 60 * 1024 * 1024; // 60 MB server cap (client caps at 50 MB / 60 s)
export const INLINE_MEDIA_THRESHOLD_BYTES = 20 * 1024 * 1024; // <= 20 MB inlineData; > 20 MB Files API
export const MEDIA_ANALYSIS_TIMEOUT_MS = 90_000; // 90 second hard timeout

export class MediaTimeoutError extends Error {
  constructor(message = "Video analysis timed out after 90 seconds — try a shorter clip.") {
    super(message);
    this.name = "MediaTimeoutError";
  }
}

const ALLOWED_VIDEO_MIMES = new Set(["video/mp4", "video/webm", "video/quicktime"]);
const ALLOWED_IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);

export interface ValidatedMediaInput {
  ok: true;
  kind: "video" | "image";
  mimeType: string;
  fileName: string;
  buffer: Buffer;
  machineHint?: string;
  durationSec?: number;
}

export interface InvalidMediaInput {
  ok: false;
  status: number;
  error: string;
}

export interface MediaAnalysisOutput {
  mediaId: string;
  kind: "video" | "image";
  machine: string;
  summary: string;
  findings: string[];
  durationSec?: number;
  sizeBytes: number;
  storageUrl: string;
  createdAt: string;
}

export const MEDIA_ANALYSIS_PROMPT = `You are a factory maintenance diagnostics assistant analysing a shop-floor video or photo from a technician.
Inspect the media carefully and extract:
1) Machine visible (exact ID if visible such as VMC-2, VMC-3, IM-1, or nameplate/HMI model; otherwise use the provided machine hint or "UNKNOWN").
2) Alarm codes or HMI text visible on screen.
3) Any abnormal sound, vibration, oil/coolant leak, smoke, sparks, overheating, or mechanical obstruction seen or heard.
4) Likely fault category based only on observed evidence.
5) SAFETY RULE: Do NOT suggest repair or disassembly steps; always remind LOTO first (E-stop, main isolator OFF, padlock & danger tag).

Return ONLY strict JSON (no markdown fences) with this exact shape:
{
  "machine": "VMC-2",
  "summary": "2 concise sentences summarizing what is seen/heard, likely fault, and reminding LOTO first before any physical inspection.",
  "findings": ["short bullet 1", "short bullet 2", "short bullet 3"]
}`;

function inferMimeFromName(fileName: string): string {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".mp4")) return "video/mp4";
  if (lower.endsWith(".webm")) return "video/webm";
  if (lower.endsWith(".mov")) return "video/quicktime";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  return "";
}

export function shouldUseFilesApi(sizeBytes: number): boolean {
  return sizeBytes > INLINE_MEDIA_THRESHOLD_BYTES;
}

export function validateMediaUpload(input: {
  buffer?: Buffer;
  mimeType?: string;
  fileName?: string;
  machineHint?: string;
  durationSec?: number;
}): ValidatedMediaInput | InvalidMediaInput {
  const buffer = input.buffer;
  if (!buffer || buffer.length === 0) {
    return { ok: false, status: 400, error: "Empty media payload." };
  }
  if (buffer.length > MAX_MEDIA_BYTES) {
    return {
      ok: false,
      status: 413,
      error: "Media file exceeds the 60 MB maximum limit.",
    };
  }

  const fileName = String(input.fileName || "clip.webm")
    .replace(/[^\w.\-() ]+/g, "_")
    .slice(0, 120);
  const rawMime = String(input.mimeType || "")
    .toLowerCase()
    .split(";")[0]
    .trim();
  const normalizedMime =
    rawMime === "image/jpg"
      ? "image/jpeg"
      : ALLOWED_VIDEO_MIMES.has(rawMime) || ALLOWED_IMAGE_MIMES.has(rawMime)
      ? rawMime
      : inferMimeFromName(fileName);

  if (ALLOWED_VIDEO_MIMES.has(normalizedMime)) {
    return {
      ok: true,
      kind: "video",
      mimeType: normalizedMime,
      fileName,
      buffer,
      machineHint: input.machineHint?.trim() || undefined,
      durationSec:
        typeof input.durationSec === "number" && Number.isFinite(input.durationSec) && input.durationSec > 0
          ? Math.min(300, Math.round(input.durationSec))
          : undefined,
    };
  }

  if (ALLOWED_IMAGE_MIMES.has(normalizedMime)) {
    return {
      ok: true,
      kind: "image",
      mimeType: normalizedMime,
      fileName,
      buffer,
      machineHint: input.machineHint?.trim() || undefined,
    };
  }

  return {
    ok: false,
    status: 400,
    error: "Unsupported media type. Upload MP4, WebM, MOV video or JPEG, PNG, WebP image.",
  };
}

function parseMediaModelJson(
  rawText: string,
  fallbackMachine: string
): { machine: string; summary: string; findings: string[] } {
  const cleaned = rawText
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```\s*$/i, "")
    .trim();
  try {
    const parsed = JSON.parse(cleaned) as Record<string, unknown>;
    const machine =
      typeof parsed.machine === "string" && parsed.machine.trim()
        ? parsed.machine.trim().toUpperCase().slice(0, 32)
        : fallbackMachine;
    const summary =
      typeof parsed.summary === "string" && parsed.summary.trim()
        ? parsed.summary.trim().slice(0, 600)
        : "Media received. Verify LOTO (E-stop, main isolator OFF, padlock & tag) before inspection.";
    const findings = Array.isArray(parsed.findings)
      ? parsed.findings
          .map((f) => String(f || "").trim())
          .filter(Boolean)
          .slice(0, 8)
      : [];
    return { machine, summary, findings };
  } catch {
    return {
      machine: fallbackMachine,
      summary:
        cleaned.slice(0, 480) ||
        "Media received. Complete LOTO (E-stop, isolator OFF, lock & tag) before any physical check.",
      findings: ["LOTO required before physical inspection"],
    };
  }
}

async function analyzeWithFilesApi(validated: ValidatedMediaInput, prompt: string): Promise<string> {
  const ai = getGenAI();
  const ext =
    validated.mimeType.split("/")[1] === "quicktime"
      ? "mov"
      : validated.mimeType.split("/")[1] || "bin";
  const tmpPath = path.join(
    os.tmpdir(),
    `md-media-${Date.now()}-${crypto.randomBytes(4).toString("hex")}.${ext}`
  );
  let uploadedName: string | undefined;

  try {
    fs.writeFileSync(tmpPath, validated.buffer);
    const uploaded = await ai.files.upload({
      file: tmpPath,
      config: { mimeType: validated.mimeType },
    });
    uploadedName = uploaded.name;

    let fileState = uploaded;
    let attempts = 0;
    while (fileState.state === "PROCESSING" && attempts < 40 && uploadedName) {
      await new Promise((r) => setTimeout(r, 1500));
      fileState = await ai.files.get({ name: uploadedName });
      attempts++;
    }

    if (fileState.state === "FAILED" || !fileState.uri) {
      throw new Error(`Gemini Files processing failed (state=${fileState.state || "unknown"})`);
    }

    const res = await ai.models.generateContent({
      model: CONFIG.textModel,
      contents: [
        {
          role: "user",
          parts: [
            {
              fileData: {
                fileUri: fileState.uri,
                mimeType: validated.mimeType,
              },
            },
            { text: prompt },
          ],
        },
      ],
    });
    return res.text || "";
  } finally {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // ignore temp cleanup failure
    }
    if (uploadedName) {
      void ai.files.delete({ name: uploadedName }).catch(() => undefined);
    }
  }
}

async function runGeminiMediaAnalysis(
  validated: ValidatedMediaInput,
  prompt: string
): Promise<string> {
  if (shouldUseFilesApi(validated.buffer.length)) {
    return analyzeWithFilesApi(validated, prompt);
  }
  const ai = getGenAI();
  const res = await ai.models.generateContent({
    model: CONFIG.textModel,
    contents: [
      {
        role: "user",
        parts: [
          {
            inlineData: {
              mimeType: validated.mimeType,
              data: validated.buffer.toString("base64"),
            },
          },
          { text: prompt },
        ],
      },
    ],
  });
  return res.text || "";
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new MediaTimeoutError());
    }, timeoutMs);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

export async function analyzeMediaBuffer(
  validated: ValidatedMediaInput,
  opts?: {
    runModel?: (validated: ValidatedMediaInput, prompt: string) => Promise<string>;
    timeoutMs?: number;
  }
): Promise<MediaAnalysisOutput> {
  const fallbackMachine = (validated.machineHint || "UNKNOWN").toUpperCase();
  const prompt = validated.machineHint
    ? `${MEDIA_ANALYSIS_PROMPT}\n\nTechnician selected machine context: ${validated.machineHint}.`
    : MEDIA_ANALYSIS_PROMPT;

  const modelRunner = opts?.runModel || runGeminiMediaAnalysis;
  const timeoutMs = opts?.timeoutMs ?? MEDIA_ANALYSIS_TIMEOUT_MS;
  const rawText = await withTimeout(modelRunner(validated, prompt), timeoutMs);

  const parsed = parseMediaModelJson(rawText, fallbackMachine);
  // Enforce LOTO safety reminder in summary if model omitted it
  const safeSummary = /loto|lock.?out/i.test(parsed.summary)
    ? parsed.summary
    : `${parsed.summary} Complete LOTO first (E-stop, main isolator OFF, padlock & tag) before any physical work.`;

  const mediaId = `med_${Date.now().toString(36)}_${crypto.randomBytes(3).toString("hex")}`;
  const createdAt = new Date().toISOString();

  let storageUrl = `/api/media/file/${mediaId}`;
  try {
    const saved = await saveMediaArtifact({
      mediaId,
      kind: validated.kind,
      mimeType: validated.mimeType,
      fileName: validated.fileName,
      machine: parsed.machine,
      summary: safeSummary,
      findings: parsed.findings,
      durationSec: validated.durationSec,
      buffer: validated.buffer,
      createdAt,
    });
    storageUrl = saved.storageUrl;
  } catch (err) {
    log.warn("media_persist_failed", errMessage(err), { mediaId });
  }

  return {
    mediaId,
    kind: validated.kind,
    machine: parsed.machine,
    summary: safeSummary,
    findings: parsed.findings,
    ...(typeof validated.durationSec === "number" ? { durationSec: validated.durationSec } : {}),
    sizeBytes: validated.buffer.length,
    storageUrl,
    createdAt,
  };
}

export function listMediaRecords(): StoredMediaRecord[] {
  return readMediaLog();
}

export function getStoredMediaFile(mediaId: string) {
  return resolveLocalMediaFile(mediaId);
}
