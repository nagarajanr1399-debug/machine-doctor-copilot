import express from "express";
import fs from "fs";
import { getDurableStorageSummary } from "./durableStorage.ts";
import { errMessage } from "./log.ts";
import {
  analyzeMediaBuffer,
  getStoredMediaFile,
  listMediaRecords,
  MediaTimeoutError,
  ValidatedMediaInput,
  validateMediaUpload,
} from "./media.ts";
import { metricsBus } from "./metrics.ts";
import { store } from "./store.ts";

export interface MediaRouterOptions {
  runModel?: (validated: ValidatedMediaInput, prompt: string) => Promise<string>;
  timeoutMs?: number;
}

export function createMediaRouter(opts?: MediaRouterOptions): express.Router {
  const router = express.Router();

  const mediaRawParser = express.raw({
    type: ["video/*", "image/*", "application/octet-stream"],
    limit: "60mb",
  });

  // POST /api/media/analyze?kind=video&machine=VMC-2&name=clip.webm (raw binary <= 60 MB or JSON base64)
  router.post(
    "/api/media/analyze",
    (req, res, next) => {
      const contentLength = Number(req.header("content-length") || "0");
      if (Number.isFinite(contentLength) && contentLength > 60 * 1024 * 1024) {
        res.status(413).json({
          error: "Media file exceeds the 60 MB maximum limit.",
        });
        return;
      }

      mediaRawParser(req, res, (err) => {
        if (err) {
          const status =
            typeof (err as { status?: number }).status === "number"
              ? (err as { status: number }).status
              : 413;
          res.status(status === 413 ? 413 : 400).json({
            error:
              status === 413
                ? "Media file exceeds the 60 MB maximum limit."
                : "Invalid media payload.",
          });
          return;
        }
        next();
      });
    },
    async (req, res) => {
      const start = Date.now();
      let buffer: Buffer | undefined;
      let mimeType = "";
      let fileName = "clip.webm";
      let machineHint = "";
      let durationSec: number | undefined;
      let sessionId = "http_media";

      const queryName = typeof req.query.name === "string" ? req.query.name : "";
      const queryMachine = typeof req.query.machine === "string" ? req.query.machine : "";
      const queryDuration = Number(req.query.durationSec || req.query.duration || "");

      if (Buffer.isBuffer(req.body)) {
        buffer = req.body;
        mimeType = String(req.header("content-type") || "");
        const rawFileName = queryName || String(req.header("x-file-name") || "clip.webm");
        try {
          fileName = decodeURIComponent(rawFileName);
        } catch {
          fileName = rawFileName;
        }
        machineHint = queryMachine || String(req.header("x-machine-id") || "");
        const durVal = Number.isFinite(queryDuration) && queryDuration > 0
          ? queryDuration
          : Number(req.header("x-duration-sec") || "");
        if (Number.isFinite(durVal) && durVal > 0) durationSec = durVal;
        sessionId = String(req.header("x-session-id") || "http_media");
      } else if (req.body && typeof req.body === "object") {
        const body = req.body as {
          fileName?: string;
          mimeType?: string;
          dataBase64?: string;
          machineId?: string;
          durationSec?: number;
          sessionId?: string;
        };
        if (typeof body.dataBase64 === "string" && body.dataBase64.trim()) {
          const cleanB64 = body.dataBase64.replace(/^data:[^;]+;base64,/, "");
          buffer = Buffer.from(cleanB64, "base64");
        }
        mimeType = String(body.mimeType || req.header("content-type") || "");
        fileName = String(body.fileName || queryName || "clip.webm");
        machineHint = String(body.machineId || queryMachine || "");
        if (typeof body.durationSec === "number" && Number.isFinite(body.durationSec)) {
          durationSec = body.durationSec;
        } else if (Number.isFinite(queryDuration) && queryDuration > 0) {
          durationSec = queryDuration;
        }
        if (body.sessionId) sessionId = String(body.sessionId);
      }

      const validated = validateMediaUpload({
        buffer,
        mimeType,
        fileName,
        machineHint,
        durationSec,
      });
      if (validated.ok === false) {
        res.status(validated.status).json({ error: validated.error });
        return;
      }

      try {
        const analysis = await analyzeMediaBuffer(validated, {
          runModel: opts?.runModel,
          timeoutMs: opts?.timeoutMs,
        });
        const latencyMs = Date.now() - start;
        const evt = store.addEvent({
          session_id: sessionId,
          tool: "media_analyze",
          args: {
            mediaId: analysis.mediaId,
            kind: analysis.kind,
            machine_id: analysis.machine,
            sizeBytes: analysis.sizeBytes,
          },
          status: "ok",
          summary: `Analysed ${analysis.kind} on ${analysis.machine} (${(
            analysis.sizeBytes /
            (1024 * 1024)
          ).toFixed(1)} MB)`,
          latency_ms: latencyMs,
        });
        metricsBus.emitToolEvent(evt);
        res.json(analysis);
      } catch (err) {
        const latencyMs = Date.now() - start;
        const detail = errMessage(err);
        const isTimeout = err instanceof MediaTimeoutError;
        const evt = store.addEvent({
          session_id: sessionId,
          tool: "media_analyze",
          args: { fileName: validated.fileName, kind: validated.kind },
          status: "error",
          summary: isTimeout
            ? `Media analyze timed out (90s): ${validated.fileName}`
            : `Media analyze failed: ${validated.fileName}`,
          latency_ms: latencyMs,
        });
        metricsBus.emitToolEvent(evt);
        res.status(isTimeout ? 504 : 500).json({
          error: isTimeout
            ? "Video analysis timed out after 90 seconds — try a shorter clip."
            : "Could not analyse media clip — try a shorter clip or photo.",
          detail,
        });
      }
    }
  );

  // Read-only list of uploaded/analysed field media for Supervisor Media Inbox
  router.get("/api/media/list", (_req, res) => {
    res.json({
      items: listMediaRecords(),
      storage: getDurableStorageSummary(),
    });
  });

  // Read-only media streaming handler with strict ID validation, path confinement & Range support
  const streamMediaFile: express.RequestHandler = (req, res) => {
    const mediaId = String(req.params.id || req.params.mediaId || "");
    const resolved = getStoredMediaFile(mediaId);
    if (!resolved) {
      res.status(404).json({ error: "Media file not found." });
      return;
    }

    const { filePath, mimeType, sizeBytes } = resolved;
    const range = req.headers.range;
    res.setHeader("Content-Type", mimeType);
    res.setHeader("Accept-Ranges", "bytes");
    res.setHeader("X-Content-Type-Options", "nosniff");

    if (range) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
      if (!m) {
        res.status(416).end();
        return;
      }
      const startByte = m[1] ? Number(m[1]) : 0;
      const endByte = m[2] ? Math.min(Number(m[2]), sizeBytes - 1) : sizeBytes - 1;
      if (
        !Number.isFinite(startByte) ||
        !Number.isFinite(endByte) ||
        startByte < 0 ||
        startByte > endByte ||
        startByte >= sizeBytes
      ) {
        res.status(416).end();
        return;
      }
      res.status(206);
      res.setHeader("Content-Range", `bytes ${startByte}-${endByte}/${sizeBytes}`);
      res.setHeader("Content-Length", String(endByte - startByte + 1));
      fs.createReadStream(filePath, { start: startByte, end: endByte }).pipe(res);
      return;
    }

    res.setHeader("Content-Length", String(sizeBytes));
    fs.createReadStream(filePath).pipe(res);
  };

  router.get("/api/media/:id/file", streamMediaFile);
  router.get("/api/media/file/:mediaId", streamMediaFile);

  return router;
}
