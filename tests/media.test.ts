import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, describe, expect, it } from "vitest";
import {
  getDurableStorageSummary,
  isValidMediaId,
  readMediaLog,
  resolveLocalMediaFile,
  saveMediaArtifact,
} from "../server/durableStorage.ts";
import {
  INLINE_MEDIA_THRESHOLD_BYTES,
  MAX_MEDIA_BYTES,
  MEDIA_ANALYSIS_PROMPT,
  shouldUseFilesApi,
  validateMediaUpload,
} from "../server/media.ts";

describe("Media upload validation & Gemini routing", () => {
  it("accepts mp4/webm/mov video and jpeg/png/webp image uploads", () => {
    const buf = Buffer.from("fake-media-bytes");
    const vid = validateMediaUpload({
      buffer: buf,
      mimeType: "video/webm;codecs=vp8,opus",
      fileName: "vmc2-clip.webm",
      machineHint: "VMC-2",
      durationSec: 12,
    });
    expect(vid.ok).toBe(true);
    if (vid.ok) {
      expect(vid.kind).toBe("video");
      expect(vid.mimeType).toBe("video/webm");
      expect(vid.durationSec).toBe(12);
    }

    const mov = validateMediaUpload({
      buffer: buf,
      mimeType: "application/octet-stream",
      fileName: "spindle.MOV",
    });
    expect(mov.ok).toBe(true);
    if (mov.ok) {
      expect(mov.kind).toBe("video");
      expect(mov.mimeType).toBe("video/quicktime");
    }

    const img = validateMediaUpload({
      buffer: buf,
      mimeType: "image/jpeg",
      fileName: "hmi.jpg",
    });
    expect(img.ok).toBe(true);
    if (img.ok) {
      expect(img.kind).toBe("image");
    }
  });

  it("rejects empty, unsupported, and >50MB payloads cleanly", () => {
    const empty = validateMediaUpload({ buffer: Buffer.alloc(0), mimeType: "video/mp4" });
    expect(empty.ok).toBe(false);
    if (!empty.ok) expect(empty.status).toBe(400);

    const badMime = validateMediaUpload({
      buffer: Buffer.from("<html>bad</html>"),
      mimeType: "text/html",
      fileName: "exploit.html",
    });
    expect(badMime.ok).toBe(false);
    if (!badMime.ok) expect(badMime.status).toBe(400);

    const fakeOversize = { length: MAX_MEDIA_BYTES + 1 } as Buffer;
    const tooLarge = validateMediaUpload({
      buffer: fakeOversize,
      mimeType: "video/mp4",
      fileName: "huge.mp4",
    });
    expect(tooLarge.ok).toBe(false);
    if (!tooLarge.ok) expect(tooLarge.status).toBe(413);
  });

  it("routes <=20MB to inlineData and >20MB to Gemini Files API", () => {
    expect(shouldUseFilesApi(1024)).toBe(false);
    expect(shouldUseFilesApi(INLINE_MEDIA_THRESHOLD_BYTES)).toBe(false);
    expect(shouldUseFilesApi(INLINE_MEDIA_THRESHOLD_BYTES + 1)).toBe(true);
  });

  it("enforces LOTO-first safety instructions in the analysis prompt", () => {
    expect(MEDIA_ANALYSIS_PROMPT).toMatch(/LOTO first/i);
    expect(MEDIA_ANALYSIS_PROMPT).toMatch(/Do NOT suggest repair/i);
    expect(MEDIA_ANALYSIS_PROMPT).toMatch(/vibration|leak|smoke|sparks/i);
  });
});

describe("Durable media storage & path confinement", () => {
  const prevRuntimeDir = process.env.MD_RUNTIME_DIR;
  const prevBucket = process.env.GCS_BUCKET;
  let tmpDir: string | null = null;

  afterEach(() => {
    if (prevRuntimeDir === undefined) delete process.env.MD_RUNTIME_DIR;
    else process.env.MD_RUNTIME_DIR = prevRuntimeDir;
    if (prevBucket === undefined) delete process.env.GCS_BUCKET;
    else process.env.GCS_BUCKET = prevBucket;
    if (tmpDir && fs.existsSync(tmpDir)) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
      tmpDir = null;
    }
  });

  it("rejects path traversal media IDs", () => {
    expect(isValidMediaId("med_abc123_xyz")).toBe(true);
    expect(isValidMediaId("../etc/passwd")).toBe(false);
    expect(isValidMediaId("med_../../secret")).toBe(false);
    expect(isValidMediaId("med_a/b")).toBe(false);
    expect(isValidMediaId("")).toBe(false);
  });

  it("persists artifacts locally, reads media log, and reports storage backend", async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "md-media-test-"));
    process.env.MD_RUNTIME_DIR = tmpDir;
    delete process.env.GCS_BUCKET;

    const payload = Buffer.from("sample-video-binary-content");
    const saved = await saveMediaArtifact({
      mediaId: "med_test1234",
      kind: "video",
      mimeType: "video/mp4",
      fileName: "vmc2-alarm.mp4",
      machine: "VMC-2",
      summary: "Spindle fan stalled. LOTO first before physical check.",
      findings: ["Alarm 2001 visible", "Fan not spinning"],
      durationSec: 8,
      buffer: payload,
      createdAt: new Date().toISOString(),
    });

    expect(saved.storageBackend).toBe("local");
    expect(saved.storageUrl).toBe("/api/media/file/med_test1234");

    const log = readMediaLog();
    expect(log.length).toBe(1);
    expect(log[0].mediaId).toBe("med_test1234");

    const resolved = resolveLocalMediaFile("med_test1234");
    expect(resolved).not.toBeNull();
    expect(resolved?.sizeBytes).toBe(payload.length);
    expect(resolveLocalMediaFile("../etc/passwd")).toBeNull();

    const summaryLocal = getDurableStorageSummary();
    expect(summaryLocal.backend).toBe("local");
    expect(summaryLocal.persistent).toBe(false);
    expect(summaryLocal.mediaCount).toBe(1);

    process.env.GCS_BUCKET = "plant-media-archive";
    const summaryGcs = getDurableStorageSummary();
    expect(summaryGcs.backend).toBe("gcs");
    expect(summaryGcs.bucket).toBe("plant-media-archive");
    expect(summaryGcs.persistent).toBe(true);
  });
});
