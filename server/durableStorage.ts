import fs from "fs";
import path from "path";
import { errMessage, log } from "./log.ts";

export interface StoredMediaRecord {
  mediaId: string;
  kind: "video" | "image";
  mimeType: string;
  fileName: string;
  storedFileName: string;
  machine: string;
  summary: string;
  findings: string[];
  durationSec?: number;
  sizeBytes: number;
  storageBackend: "gcs" | "local";
  storageUrl: string;
  gcsUri?: string;
  createdAt: string;
}

export interface DurableStorageSummary {
  backend: "gcs" | "local";
  bucket: string | null;
  persistent: boolean;
  mediaDir: string;
  mediaCount: number;
}

const MAX_LOCAL_MEDIA_FILES = 60;
const SAFE_MEDIA_ID_RE = /^med_[a-zA-Z0-9_-]{4,64}$/;

export function getRuntimeRootDir(): string {
  return path.resolve(process.env.MD_RUNTIME_DIR || path.join(process.cwd(), "data/runtime"));
}

export function getMediaStorageDir(): string {
  return path.resolve(getRuntimeRootDir(), "media");
}

function getMediaLogPath(): string {
  return path.resolve(getRuntimeRootDir(), "media_log.json");
}

export function getConfiguredGcsBucket(): string | null {
  const b = (process.env.GCS_BUCKET || "").trim().replace(/^gs:\/\//i, "").replace(/\/+$/, "");
  return b || null;
}

export function isValidMediaId(mediaId: string): boolean {
  return SAFE_MEDIA_ID_RE.test(mediaId);
}

function ensureDirs(): void {
  fs.mkdirSync(getMediaStorageDir(), { recursive: true });
}

function mimeToExt(mimeType: string): string {
  const base = mimeType.toLowerCase().split(";")[0].trim();
  if (base === "video/mp4") return "mp4";
  if (base === "video/webm") return "webm";
  if (base === "video/quicktime") return "mov";
  if (base === "image/png") return "png";
  if (base === "image/webp") return "webp";
  return "jpg";
}

async function getGcsAccessToken(): Promise<string | null> {
  const envToken = (process.env.GCS_ACCESS_TOKEN || "").trim();
  if (envToken) return envToken;

  // Attempt Cloud Run / GCE metadata server token (short 1.2s timeout)
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1200);
  try {
    const res = await fetch(
      "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token",
      {
        headers: { "Metadata-Flavor": "Google" },
        signal: controller.signal,
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { access_token?: string };
    return data.access_token || null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function tryUploadToGcs(
  bucket: string,
  objectName: string,
  buffer: Buffer,
  contentType: string
): Promise<string | null> {
  const token = await getGcsAccessToken();
  if (!token) return null;

  const url = `https://storage.googleapis.com/upload/storage/v1/b/${encodeURIComponent(
    bucket
  )}/o?uploadType=media&name=${encodeURIComponent(objectName)}`;

  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": contentType,
    },
    body: new Uint8Array(buffer),
  });
  if (!res.ok) {
    log.warn("gcs_upload_failed", `GCS upload HTTP ${res.status}`, { bucket, objectName });
    return null;
  }
  return `gs://${bucket}/${objectName}`;
}

export function readMediaLog(): StoredMediaRecord[] {
  const logPath = getMediaLogPath();
  try {
    if (!fs.existsSync(logPath)) return [];
    const raw = fs.readFileSync(logPath, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StoredMediaRecord[]) : [];
  } catch {
    return [];
  }
}

function writeMediaLog(records: StoredMediaRecord[]): void {
  ensureDirs();
  const logPath = getMediaLogPath();
  const tmpPath = `${logPath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(records, null, 2), "utf8");
  fs.renameSync(tmpPath, logPath);
}

export async function saveMediaArtifact(input: {
  mediaId: string;
  kind: "video" | "image";
  mimeType: string;
  fileName: string;
  machine: string;
  summary: string;
  findings: string[];
  durationSec?: number;
  buffer: Buffer;
  createdAt: string;
}): Promise<StoredMediaRecord> {
  if (!isValidMediaId(input.mediaId)) {
    throw new Error("Invalid mediaId format");
  }
  ensureDirs();

  const ext = mimeToExt(input.mimeType);
  const storedFileName = `${input.mediaId}.${ext}`;
  const mediaDir = getMediaStorageDir();
  const localPath = path.resolve(mediaDir, storedFileName);
  if (!localPath.startsWith(mediaDir + path.sep)) {
    throw new Error("Media path escaped storage directory");
  }

  // Always cache locally so Supervisor preview works immediately even without public GCS ACLs
  fs.writeFileSync(localPath, input.buffer);

  let storageBackend: "gcs" | "local" = "local";
  let gcsUri: string | undefined;
  const bucket = getConfiguredGcsBucket();
  if (bucket) {
    try {
      const uploaded = await tryUploadToGcs(
        bucket,
        `media/${storedFileName}`,
        input.buffer,
        input.mimeType
      );
      if (uploaded) {
        storageBackend = "gcs";
        gcsUri = uploaded;
      }
    } catch (err) {
      log.warn("gcs_upload_error", errMessage(err), { bucket, mediaId: input.mediaId });
    }
  }

  const record: StoredMediaRecord = {
    mediaId: input.mediaId,
    kind: input.kind,
    mimeType: input.mimeType,
    fileName: input.fileName,
    storedFileName,
    machine: input.machine,
    summary: input.summary,
    findings: input.findings,
    ...(typeof input.durationSec === "number" ? { durationSec: input.durationSec } : {}),
    sizeBytes: input.buffer.length,
    storageBackend,
    storageUrl: `/api/media/file/${input.mediaId}`,
    ...(gcsUri ? { gcsUri } : {}),
    createdAt: input.createdAt,
  };

  const existing = readMediaLog();
  const next = [record, ...existing].slice(0, MAX_LOCAL_MEDIA_FILES);
  writeMediaLog(next);

  // Best-effort sync of media_log.json to GCS if configured
  if (bucket && storageBackend === "gcs") {
    void tryUploadToGcs(
      bucket,
      "runtime/media_log.json",
      Buffer.from(JSON.stringify(next, null, 2), "utf8"),
      "application/json"
    ).catch(() => undefined);
  }

  return record;
}

export function resolveLocalMediaFile(mediaId: string): {
  filePath: string;
  mimeType: string;
  sizeBytes: number;
} | null {
  if (!isValidMediaId(mediaId)) return null;
  const records = readMediaLog();
  const match = records.find((r) => r.mediaId === mediaId);
  if (!match) return null;

  const safeName = path.basename(match.storedFileName);
  const mediaDir = getMediaStorageDir();
  const resolved = path.resolve(mediaDir, safeName);
  if (!resolved.startsWith(mediaDir + path.sep)) return null;
  if (!fs.existsSync(resolved)) return null;

  const stat = fs.statSync(resolved);
  if (!stat.isFile()) return null;
  return {
    filePath: resolved,
    mimeType: match.mimeType,
    sizeBytes: stat.size,
  };
}

export function getDurableStorageSummary(): DurableStorageSummary {
  const bucket = getConfiguredGcsBucket();
  const records = readMediaLog();
  return {
    backend: bucket ? "gcs" : "local",
    bucket,
    persistent: Boolean(bucket),
    mediaDir: "data/runtime/media",
    mediaCount: records.length,
  };
}
