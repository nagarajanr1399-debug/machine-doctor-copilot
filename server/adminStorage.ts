import crypto from "crypto";
import express from "express";
import fs from "fs";
import path from "path";
import { cmms } from "./cmms/index.ts";
import { CONFIG } from "./config.ts";
import { extractManualPagesWithGemini, validateDocumentInput } from "./documents.ts";
import { getDurableStorageSummary, DurableStorageSummary } from "./durableStorage.ts";
import { metricsBus } from "./metrics.ts";
import { ragEngine } from "./rag.ts";
import { store } from "./store.ts";

export interface RuntimeFileSummary {
  name: string;
  sizeBytes: number;
}

export interface StorageInfoPayload {
  knowledgeBase: {
    manualsDir: string;
    manuals: string[];
    embeddingModel: string;
    embeddingCache: string;
    uploadedChunks: number;
    uploadedPersistent: boolean;
  };
  runtimeDir: string;
  runtimeFiles: RuntimeFileSummary[];
  persistent: boolean;
  systemOfRecord: string;
  outboxSize: number;
  adminProtected: boolean;
  durableStorage: DurableStorageSummary;
  note: string;
}

export function getConfiguredAdminCode(): string {
  // Read process.env dynamically so runtime secrets and test overrides are respected immediately.
  if (typeof process.env.ADMIN_CODE === "string") {
    return process.env.ADMIN_CODE.trim();
  }
  return CONFIG.adminCode;
}

export function isAdminCodeValid(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export const requireAdminCodeForUpload: express.RequestHandler = (req, res, next) => {
  const expected = getConfiguredAdminCode();
  if (!expected) {
    next();
    return;
  }
  const provided = String(req.header("x-admin-code") || "").trim();
  if (!isAdminCodeValid(provided, expected)) {
    res.status(401).json({ error: "Invalid or missing x-admin-code header." });
    return;
  }
  next();
};

export function createAdminVerifyHandler(): express.RequestHandler {
  return (req, res) => {
    const expected = getConfiguredAdminCode();
    if (!expected) {
      res.json({ ok: true, configured: false });
      return;
    }
    const provided = String(req.header("x-admin-code") || "").trim();
    if (!isAdminCodeValid(provided, expected)) {
      res.status(401).json({ ok: false, configured: true, error: "Invalid admin code." });
      return;
    }
    res.json({ ok: true, configured: true });
  };
}

export function buildStorageInfo(): StorageInfoPayload {
  const resolvedRuntimeDir = path.resolve(
    process.env.MD_RUNTIME_DIR || path.join(process.cwd(), "data/runtime")
  );
  const runtimeFiles: RuntimeFileSummary[] = [];

  try {
    if (fs.existsSync(resolvedRuntimeDir)) {
      const entries = fs.readdirSync(resolvedRuntimeDir, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isFile()) continue;
        const fullPath = path.resolve(resolvedRuntimeDir, entry.name);
        if (!fullPath.startsWith(resolvedRuntimeDir + path.sep)) continue;
        try {
          const stat = fs.statSync(fullPath);
          runtimeFiles.push({ name: entry.name, sizeBytes: stat.size });
        } catch {
          // Skip files removed concurrently
        }
      }
      runtimeFiles.sort((a, b) => a.name.localeCompare(b.name));
    }
  } catch {
    // Directory unreadable or not yet created
  }

  const stats = ragEngine.getKnowledgeStats();
  const manuals = ragEngine.listKnowledgeDocs().map((d) => d.doc_id);
  const cmmsStats = cmms.getStats();
  const durableStorage = getDurableStorageSummary();
  const systemOfRecord =
    cmms.provider === "maintainx" ? "MaintainX (durable)" : "Local mock (ephemeral)";

  return {
    knowledgeBase: {
      manualsDir: "data/knowledge",
      manuals,
      embeddingModel: CONFIG.embedModel,
      embeddingCache: ".cache/embeddings.json",
      uploadedChunks: stats.uploadedChunks ?? 0,
      uploadedPersistent: durableStorage.persistent,
    },
    runtimeDir: "data/runtime",
    runtimeFiles,
    persistent: durableStorage.persistent,
    systemOfRecord,
    outboxSize: cmmsStats.outboxSize,
    adminProtected: Boolean(getConfiguredAdminCode()),
    durableStorage,
    note: durableStorage.persistent
      ? `Durable GCS bucket (${durableStorage.bucket}) enabled for media replication; MaintainX holds durable work orders; manuals ship with the code.`
      : "Container disk is ephemeral: runtime files reset on restart/redeploy; set GCS_BUCKET for durable media storage; MaintainX holds durable work orders; manuals ship with the code.",
  };
}

export function createStorageInfoHandler(): express.RequestHandler {
  return (_req, res) => {
    res.json(buildStorageInfo());
  };
}

export function createManualUploadHandler(): express.RequestHandler {
  return async (req, res) => {
    const start = Date.now();
    const body = (req.body || {}) as {
      fileName?: string;
      mimeType?: string;
      dataBase64?: string;
      textContent?: string;
    };

    const validated = validateDocumentInput(body);
    if (validated.ok === false) {
      res.status(validated.status).json({ error: validated.error });
      return;
    }

    try {
      const parsed = await extractManualPagesWithGemini(validated);
      const added = await ragEngine.addUploadedManualChunks({
        docId: parsed.docId,
        title: parsed.title,
        machineIds: parsed.machineIds,
        pages: parsed.pages,
      });
      const latencyMs = Date.now() - start;
      const evt = store.addEvent({
        session_id: "knowledge_lab",
        tool: "manual_upload",
        args: { doc_id: parsed.docId, pages: parsed.pages.length, chunks: added.length },
        status: "ok",
        summary: `Indexed manual ${parsed.docId} (${parsed.pages.length} p.)`,
        latency_ms: latencyMs,
      });
      metricsBus.emitToolEvent(evt);

      res.json({
        ok: true,
        doc_id: parsed.docId,
        title: parsed.title,
        machine_ids: parsed.machineIds,
        pagesIndexed: parsed.pages.length,
        chunksAdded: added.length,
        knowledgeStats: ragEngine.getKnowledgeStats(),
        docs: ragEngine.listKnowledgeDocs(),
        latencyMs,
      });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : "Failed to index manual";
      res.status(500).json({
        error:
          "Could not read this PDF manual — try uploading a Markdown/Text export or shorter PDF (max 30 pages).",
        detail: errMsg,
      });
    }
  };
}
