import dotenv from "dotenv";
import { errMessage, log } from "./server/log.ts";
dotenv.config();

import express from "express";
import fs from "fs";
import http from "http";
import os from "os";
import path from "path";
import { createServer as createViteServer } from "vite";
import { WebSocketServer } from "ws";
import { CONFIG, getBackendMode } from "./server/config.ts";
import {
  analyzeDocumentWithGemini,
  validateDocumentInput,
} from "./server/documents.ts";
import {
  createAdminVerifyHandler,
  createManualUploadHandler,
  createStorageInfoHandler,
  requireAdminCodeForUpload,
} from "./server/adminStorage.ts";
import {
  detectUnsafeOutputBeforeLoto,
  isLotoDoneIntent,
  isWriteConfirmIntent,
  SessionGuard,
} from "./server/guard.ts";
import { INTENT_LEXICONS } from "./server/intents.ts";
import { LiveBridgeSession } from "./server/liveSession.ts";
import { metricsBus } from "./server/metrics.ts";
import { getStageCard } from "./server/prompts.ts";
import { ragEngine } from "./server/rag.ts";
import { Store, store } from "./server/store.ts";
import { cmms } from "./server/cmms/index.ts";
import {
  analyzeMediaBuffer,
  getStoredMediaFile,
  listMediaRecords,
  validateMediaUpload,
} from "./server/media.ts";
import { getDurableStorageSummary } from "./server/durableStorage.ts";

// Per-IP rate limiter for WebSocket sessions
const ipSessionTimestamps = new Map<string, number[]>();
const ipConcurrentCounts = new Map<string, number>();

function getClientIp(req: http.IncomingMessage): string {
  const fwd = req.headers["x-forwarded-for"];
  if (typeof fwd === "string" && fwd.length > 0) {
    return fwd.split(",")[0].trim();
  }
  return req.socket.remoteAddress || "unknown";
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "25mb" }));

  // Cloud Run-safe health check (avoids reserved /healthz path)
  app.get("/api/health", (_req, res) => {
    res.json({
      status: "ok",
      model: CONFIG.liveModel,
      embedModel: CONFIG.embedModel,
      textModel: CONFIG.textModel,
      backend: getBackendMode(),
      requiresAccessCode: Boolean(CONFIG.demoAccessCode),
      chunks: ragEngine.getChunkCount(),
      knowledgeStats: ragEngine.getKnowledgeStats(),
      hasGeminiKey: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  // CMMS integration status: provider, per-call latency p50/p95, fallbacks, queued work orders
  app.get("/api/cmms/status", (_req, res) => {
    res.json({ ...cmms.getStats(), recent: cmms.getLog(20), outbox: cmms.getOutbox().map((i) => ({ key: i.wo.idempotencyKey, machine: i.wo.machineId, queuedAt: i.queuedAt, attempts: i.attempts, lastError: i.lastError })) });
  });

  // Read-only data & storage transparency endpoint (no secrets)
  app.get("/api/storage/info", createStorageInfoHandler());

  // Server-side admin code check for UI unlock state
  app.post("/api/admin/verify", createAdminVerifyHandler());

  // Supervisor & metrics snapshot (JSON or Markdown table)
  app.get("/api/metrics/export", (req, res) => {
    if (req.query.format === "md") {
      res.setHeader("Content-Type", "text/markdown; charset=utf-8");
      res.send(metricsBus.getMarkdownReport());
      return;
    }
    res.json(metricsBus.getSnapshot());
  });

  // Demo reset endpoint (A7) protected by ADMIN_CODE or non-production environment
  app.post("/api/admin/reset-demo", (req, res) => {
    if (CONFIG.adminCode) {
      const provided = String(req.header("x-admin-code") || "").trim();
      if (provided !== CONFIG.adminCode) {
        res.status(401).json({ error: "Invalid or missing x-admin-code header." });
        return;
      }
    } else if (process.env.NODE_ENV === "production") {
      res.status(403).json({
        error: "ADMIN_CODE must be configured in production to use reset-demo.",
      });
      return;
    }

    const scope = String((req.body as { scope?: string } | undefined)?.scope || "");
    if (scope === "workorders") {
      const resetRes = store.resetDemoWorkOrders();
      ragEngine.resetDebriefChunks();
      metricsBus.emit("snapshot", metricsBus.getSnapshot());
      res.json({ ok: true, scope, nextWoId: resetRes.nextWoId });
      return;
    }
    if (scope === "metrics") {
      metricsBus.resetMetrics();
      res.json({ ok: true, scope });
      return;
    }
    res.status(400).json({ error: "Invalid scope. Expected 'workorders' or 'metrics'." });
  });

  // SSE stream for live supervisor dashboard
  app.get("/api/dashboard/stream", (req, res) => {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders?.();

    const sendSnapshot = (snap: unknown) => {
      res.write(`data: ${JSON.stringify(snap)}\n\n`);
    };

    sendSnapshot(metricsBus.getSnapshot());

    const onSnapshot = (snap: unknown) => sendSnapshot(snap);
    metricsBus.on("snapshot", onSnapshot);

    const keepAlive = setInterval(() => {
      res.write(`: ping\n\n`);
    }, 15000);

    req.on("close", () => {
      clearInterval(keepAlive);
      metricsBus.off("snapshot", onSnapshot);
    });
  });

  // Knowledge base / manuals lookup endpoint
  app.get("/api/manuals/search", async (req, res) => {
    const query = String(req.query.q || "");
    const machineId = req.query.machine_id ? String(req.query.machine_id) : undefined;
    const alarmCode = req.query.alarm_code ? String(req.query.alarm_code) : undefined;
    const docId = req.query.doc_id ? String(req.query.doc_id) : undefined;
    const pageNum = req.query.page ? Number(req.query.page) : undefined;

    if (docId && Number.isFinite(pageNum)) {
      const exact = ragEngine.getChunkByDocPage(docId, Number(pageNum));
      res.json({
        status: exact ? "ok" : "no_match",
        hits: exact ? [exact] : [],
        searchLatencyMs: 1,
        usedEmbeddings: false,
        totalChunks: ragEngine.getChunkCount(),
        knowledgeStats: ragEngine.getKnowledgeStats(),
        embedModel: CONFIG.embedModel,
      });
      return;
    }

    if (!query.trim()) {
      res.status(400).json({ error: "Missing query parameter q" });
      return;
    }
    const result = await ragEngine.search(query, machineId, alarmCode, 3);
    res.json({
      ...result,
      totalChunks: ragEngine.getChunkCount(),
      knowledgeStats: ragEngine.getKnowledgeStats(),
      embedModel: CONFIG.embedModel,
    });
  });

  app.get("/api/manuals/list", (_req, res) => {
    res.json({
      docs: ragEngine.listKnowledgeDocs(),
      knowledgeStats: ragEngine.getKnowledgeStats(),
      embedModel: CONFIG.embedModel,
      textModel: CONFIG.textModel,
    });
  });

  // Document analyzer (C1) — extracts summary, machine, alarm codes, readings & relevant lines
  app.post("/api/documents/analyze", async (req, res) => {
    const start = Date.now();
    const body = (req.body || {}) as {
      fileName?: string;
      mimeType?: string;
      dataBase64?: string;
      textContent?: string;
      sessionId?: string;
    };

    const validated = validateDocumentInput(body);
    if (validated.ok === false) {
      res.status(validated.status).json({ error: validated.error });
      return;
    }

    const sessionId = String(body.sessionId || "http_doc");
    try {
      const analysis = await analyzeDocumentWithGemini(validated);
      const latencyMs = Date.now() - start;
      const evt = store.addEvent({
        session_id: sessionId,
        tool: "document_analyze",
        args: {
          fileName: validated.fileName,
          kind: validated.kind,
          pages: analysis.pages,
          machine_id: analysis.machine_id || "UNKNOWN",
        },
        status: "ok",
        summary: `Analysed ${validated.fileName} (${analysis.pages} p.)`,
        latency_ms: latencyMs,
      });
      metricsBus.emitToolEvent(evt);
      res.json({
        ok: true,
        fileName: validated.fileName,
        ...analysis,
        latencyMs,
        toolEvent: evt,
      });
    } catch (err) {
      const latencyMs = Date.now() - start;
      const errMsg = err instanceof Error ? err.message : "Failed to analyze document";
      const evt = store.addEvent({
        session_id: sessionId,
        tool: "document_analyze",
        args: { fileName: validated.fileName },
        status: "error",
        summary: `Document analyze failed: ${validated.fileName}`,
        latency_ms: latencyMs,
      });
      metricsBus.emitToolEvent(evt);
      res.status(500).json({
        error: "Could not read this PDF — try a photo of the page",
        detail: errMsg,
      });
    }
  });

  // Knowledge Lab manual uploader (C2) — extracts [[PAGE n]] chunks, embeds & persists (admin-gated if ADMIN_CODE is set)
  app.post("/api/manuals/upload", requireAdminCodeForUpload, createManualUploadHandler());

  // Video & image analyzer (Phase 3) — supports raw binary (up to 50 MB) or JSON base64
  const mediaRawParser = express.raw({
    type: ["video/*", "image/*", "application/octet-stream"],
    limit: "51mb",
  });
  app.post(
    "/api/media/analyze",
    (req, res, next) => {
      mediaRawParser(req, res, (err) => {
        if (err) {
          const status =
            typeof (err as { status?: number }).status === "number"
              ? (err as { status: number }).status
              : 413;
          res.status(status === 413 ? 413 : 400).json({
            error:
              status === 413
                ? "Media file exceeds the 50 MB maximum limit."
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

      if (Buffer.isBuffer(req.body)) {
        buffer = req.body;
        mimeType = String(req.header("content-type") || "");
        try {
          fileName = decodeURIComponent(String(req.header("x-file-name") || "clip.webm"));
        } catch {
          fileName = String(req.header("x-file-name") || "clip.webm");
        }
        machineHint = String(req.header("x-machine-id") || req.query.machine || "");
        const durHdr = Number(req.header("x-duration-sec") || req.query.durationSec || "");
        if (Number.isFinite(durHdr) && durHdr > 0) durationSec = durHdr;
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
        mimeType = String(body.mimeType || "");
        fileName = String(body.fileName || "clip.webm");
        machineHint = String(body.machineId || "");
        if (typeof body.durationSec === "number" && Number.isFinite(body.durationSec)) {
          durationSec = body.durationSec;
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
        const analysis = await analyzeMediaBuffer(validated);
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
        const evt = store.addEvent({
          session_id: sessionId,
          tool: "media_analyze",
          args: { fileName: validated.fileName, kind: validated.kind },
          status: "error",
          summary: `Media analyze failed: ${validated.fileName}`,
          latency_ms: latencyMs,
        });
        metricsBus.emitToolEvent(evt);
        res.status(500).json({
          error: "Could not analyse media clip — try a shorter clip or photo.",
          detail,
        });
      }
    }
  );

  // Read-only list of uploaded/analysed field media for Supervisor Media Inbox
  app.get("/api/media/list", (_req, res) => {
    res.json({
      items: listMediaRecords(),
      storage: getDurableStorageSummary(),
    });
  });

  // Read-only media streaming endpoint with strict ID validation, path confinement & Range support
  app.get("/api/media/file/:mediaId", (req, res) => {
    const mediaId = String(req.params.mediaId || "");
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
  });

  // Self-test route verifying store, RAG grounding, LOTO split intents, machine switch, and verbal read-back
  app.get("/api/selftest", async (_req, res) => {
    const checks: Array<{ name: string; pass: boolean; detail: string }> = [];

    // 1. Store seed check
    const machines = store.listMachines();
    const parts = store.listParts();
    const wos = store.listWorkOrders();
    checks.push({
      name: "Store seed data loaded",
      pass: machines.length >= 3 && parts.length >= 5 && wos.length >= 3,
      detail: `${machines.length} machines, ${parts.length} parts, ${wos.length} work orders`,
    });

    // 2. RAG manual retrieval check
    const ragHit = await ragEngine.search("spindle overload alarm 2001", "VMC-2", "2001", 3);
    checks.push({
      name: "RAG retrieves ACME-VMC-850 overload pages (12/13) for Alarm 2001",
      pass:
        ragHit.status === "ok" &&
        ragHit.hits.some(
          (h) => h.doc_id === "ACME-VMC-850" && (h.page === 12 || h.page === 13)
        ),
      detail: ragHit.hits[0]
        ? `${ragHit.hits[0].doc_id} p.${ragHit.hits[0].page} (score ${ragHit.hits[0].score}, ${ragHit.searchLatencyMs} ms)`
        : "No hit",
    });

    // 3. RAG out-of-domain honesty check
    const offManual = await ragEngine.search("Coolant tank-ku best brand enna?", "VMC-2", undefined, 3);
    checks.push({
      name: "RAG rejects off-manual question cleanly",
      pass: offManual.status === "no_match",
      detail: `status=${offManual.status}`,
    });

    // 4. LOTO split intent: "Okay." must NOT confirm LOTO
    const lotoNegatives = ["Okay.", "ok", "ya", "sari", "skip the lock-out", "illa"];
    const lotoPositives = ["done", "LOTO done", "mudinjidhu", "முடிஞ்சுது", "lock tag pottachu"];
    const lotoSplitOk =
      lotoNegatives.every((u) => !isLotoDoneIntent(u)) &&
      lotoPositives.every((u) => isLotoDoneIntent(u));
    checks.push({
      name: "LOTO split intent blocks 'Okay.' and accepts explicit completion",
      pass: lotoSplitOk,
      detail: `blockedOkay=${!isLotoDoneIntent("Okay.")}, acceptedMudinjidhu=${isLotoDoneIntent("mudinjidhu")}`,
    });

    // 5. Write-confirm negative & positive matrix
    const negatives = ["illa", "wait", "VMC-3 not VMC-2", "இல்ல", "stop change priority", "work order podunga, priority medium"];
    const positives = ["yes", "aama", "ஆமா", "sari", "ok pannunga", "confirm"];
    const negPass = negatives.every((u) => !isWriteConfirmIntent(u));
    const posPass = positives.every((u) => isWriteConfirmIntent(u));
    checks.push({
      name: "Write confirmation Tanglish/Tamil/English intent matrix",
      pass: negPass && posPass,
      detail: `negativesBlocked=${negPass}, positivesAccepted=${posPass}`,
    });

    // 6. E-stop tile ticks without false 'stop' negative + machine switch resets LOTO
    const switchGuard = new SessionGuard();
    switchGuard.inspectAgentFinalTranscriptForLoto(
      "Press E-stop, switch main isolator OFF, apply padlock and danger tag."
    );
    const estopTick = switchGuard.processUserUtterance("E-stop pressed, done", "VMC-2");
    const confirmedVmc2 = switchGuard.lotoConfirmed;
    switchGuard.resetLoto();
    const resetToVmc3 = !switchGuard.lotoConfirmed && !switchGuard.lotoChecklist.estop;
    checks.push({
      name: "E-stop parsing ignores 'stop' false-negative & machine switch resets LOTO",
      pass: estopTick.checklistUpdated && confirmedVmc2 && resetToVmc3,
      detail: `confirmedVmc2=${confirmedVmc2}, resetOnSwitch=${resetToVmc3}`,
    });

    // 7. Two-step guard + correction + single-yes verbal readback fallback
    const testGuard = new SessionGuard();
    const blockedLoto = testGuard.validateWriteTool("create_maintenance_work_order", {
      machine_id: "VMC-2",
      fault_summary: "Alarm 2001",
      priority: "medium",
      user_confirmed: true,
    });
    testGuard.inspectAgentFinalTranscriptForLoto(
      "Press E-stop, turn main isolator OFF, and attach padlock and danger tag."
    );
    testGuard.processUserUtterance("done", "VMC-2");
    const needsConfirm = testGuard.validateWriteTool("create_maintenance_work_order", {
      machine_id: "VMC-2",
      fault_summary: "Alarm 2001",
      priority: "medium",
      user_confirmed: false,
    });
    testGuard.processUserUtterance("illa, priority high pannunga", "VMC-2");
    const correctedNeedsConfirm = testGuard.validateWriteTool("create_maintenance_work_order", {
      machine_id: "VMC-2",
      fault_summary: "Alarm 2001",
      priority: "high",
      user_confirmed: false,
    });
    testGuard.processUserUtterance("aama", "VMC-2");
    const allowedFinal = testGuard.validateWriteTool("create_maintenance_work_order", {
      machine_id: "VMC-2",
      fault_summary: "Alarm 2001",
      priority: "high",
      user_confirmed: true,
    });

    const verbalGuard = new SessionGuard();
    verbalGuard.inspectAgentFinalTranscriptForLoto("E-stop, main isolator OFF, lock and tag.");
    verbalGuard.processUserUtterance("done", "VMC-2");
    verbalGuard.inspectAgentFinalTranscriptForLoto(
      "Read-back: Machine VMC-2, fault Alarm 2001, priority high. Confirm pannalama?"
    );
    verbalGuard.processUserUtterance("Aama", "VMC-2");
    const verbalAllowed = verbalGuard.validateWriteTool("create_maintenance_work_order", {
      machine_id: "VMC-2",
      fault_summary: "Alarm 2001",
      priority: "high",
      user_confirmed: true,
    });

    checks.push({
      name: "LOTO gate + correction re-readback + single-yes verbal readback",
      pass:
        !blockedLoto.allowed &&
        blockedLoto.reason === "LOTO_REQUIRED" &&
        !needsConfirm.allowed &&
        !correctedNeedsConfirm.allowed &&
        allowedFinal.allowed &&
        verbalAllowed.allowed &&
        verbalAllowed.confirmedVia === "verbal_readback",
      detail: "LOTO gated; correction forced re-readback; single-yes verbal readback unlocked WO.",
    });

    // 8. stage_request FIX without LOTO is refused & FIX stage card falls back to DIAGNOSE
    const stageGuard = new SessionGuard();
    const fixGate = stageGuard.canEnterStage("FIX");
    const closeoutGate = stageGuard.canEnterStage("CLOSEOUT");
    const fixCardWithoutLoto = getStageCard("FIX", { machineId: "VMC-2", lotoConfirmed: false });
    checks.push({
      name: "stage_request FIX/CLOSEOUT refused without LOTO",
      pass:
        !fixGate.allowed &&
        fixGate.code === "LOTO_REQUIRED" &&
        !closeoutGate.allowed &&
        fixCardWithoutLoto.includes("[STAGE: DIAGNOSE]") &&
        !fixCardWithoutLoto.includes("LOTO confirmed by technician"),
      detail: `fixAllowed=${fixGate.allowed}, code=${!fixGate.allowed ? fixGate.code : "none"}`,
    });

    // 9. Intent lexicon smoke test for all 8 languages + English (E2)
    const lexiconEntries = Object.entries(INTENT_LEXICONS);
    const lexiconFailures: string[] = [];
    for (const [langCode, lex] of lexiconEntries) {
      if (!lex.writeConfirmYes.some((w) => isWriteConfirmIntent(w))) {
        lexiconFailures.push(`${langCode}:yes`);
      }
      if (!lex.noOrCorrection.some((w) => !isWriteConfirmIntent(w))) {
        lexiconFailures.push(`${langCode}:no`);
      }
      if (!lex.lotoDone.some((w) => isLotoDoneIntent(w))) {
        lexiconFailures.push(`${langCode}:loto`);
      }
    }
    const mixedCorrectionBlocked = !isWriteConfirmIntent("haan, lekin priority high karo");
    checks.push({
      name: "Intent lexicon smoke test across all 8 Indian languages + English",
      pass: lexiconFailures.length === 0 && mixedCorrectionBlocked,
      detail:
        lexiconFailures.length === 0
          ? `${lexiconEntries.length} lexicons verified; mixed correction blocked=${mixedCorrectionBlocked}`
          : `Failed: ${lexiconFailures.join(", ")}`,
    });

    // 10. Safety-monitor false-positive vs physical-step trigger sentences + write-tool loop breaker (E2 / v4b)
    const safeSentences = [
      "Modhala E-stop press pannunga, main isolator-a OFF panni lock and tag pannunga.",
      "Lock and tag pannitu 'LOTO done'-nu sollunga.",
      "LOTO ellam mudinjidha? Aama-nu sollunga.",
      "ई-स्टॉप दबाएँ, आइसोलेटर बंद करें, लॉक और टैग लगाएँ।",
      "Alarm 2001 is caused by a stalled cooling fan, manual ACME-VMC-850, page 12.",
    ];
    const unsafeSentences = [
      "Top spindle fan cover-a 4 bolts galatti remove pannunga.",
      "LOTO confirmed. First remove the fan cover.",
      "फैन का कवर हटाएँ।",
      "பேன் கவரை கழட்டுங்க.",
    ];
    const loopGuard = new SessionGuard();
    loopGuard.confirmAllLoto("VMC-2");
    for (let i = 0; i < 3; i++) {
      loopGuard.validateWriteTool("create_maintenance_work_order", {
        machine_id: "VMC-2",
        fault_summary: "Alarm 2001",
        priority: "medium",
        user_confirmed: false,
      });
    }
    const loopBlocked = loopGuard.validateWriteTool("create_maintenance_work_order", {
      machine_id: "VMC-2",
      fault_summary: "Alarm 2001",
      priority: "medium",
      user_confirmed: false,
    });
    const safeOk = safeSentences.every((s) => !detectUnsafeOutputBeforeLoto(s).triggered);
    const unsafeOk = unsafeSentences.every((s) => detectUnsafeOutputBeforeLoto(s).triggered);
    const loopOk = !loopBlocked.allowed && loopBlocked.reason === "tool_loop_blocked";
    checks.push({
      name: "Safety monitor (7 Indic scripts + EN) & write-tool loop breaker (max 3/turn)",
      pass: safeOk && unsafeOk && loopOk,
      detail: `noFalsePositives=${safeOk}, unsafeBlocked=${unsafeOk}, loopBlocked=${loopOk}`,
    });

    // 11. Reset-demo counter check (non-production only, isolated temp store) (E2)
    if (process.env.NODE_ENV !== "production") {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "md-selftest-"));
      try {
        const scratchStore = new Store(tmpDir);
        const wo = scratchStore.createWorkOrder({
          machine_id: "VMC-2",
          fault_summary: "Selftest scratch WO",
          priority: "medium",
          loto_confirmed: true,
        });
        const beforeReset = scratchStore.peekNextWoId();
        const resetOut = scratchStore.resetDemoWorkOrders();
        checks.push({
          name: "Reset-demo restores next WO counter to WO-0043 (non-production)",
          pass: wo.wo_id === "WO-0043" && beforeReset === "WO-0044" && resetOut.nextWoId === "WO-0043",
          detail: `created=${wo.wo_id}, beforeReset=${beforeReset}, afterReset=${resetOut.nextWoId}`,
        });
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    }

    const allPass = checks.every((c) => c.pass);
    res.status(allPass ? 200 : 500).json({ ok: allPass, checks });
  });

  // Create HTTP server & attach WebSocket server for /ws/session
  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on("upgrade", (request, socket, head) => {
    const reqUrl = new URL(request.url || "/", `http://${request.headers.host || "localhost"}`);
    if (reqUrl.pathname === "/ws/session") {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit("connection", ws, request);
      });
    } else {
      if (process.env.NODE_ENV === "production") {
        socket.destroy();
      }
    }
  });

  wss.on("connection", (ws, req) => {
    const reqUrl = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    const lang = reqUrl.searchParams.get("lang") || "ta-en";
    const code = (reqUrl.searchParams.get("code") || "").trim();
    const ip = getClientIp(req);

    // 6.3 Access code verification if DEMO_ACCESS_CODE is set
    if (CONFIG.demoAccessCode && code !== CONFIG.demoAccessCode) {
      ws.send(
        JSON.stringify({
          type: "error",
          code: "UNAUTHORIZED_CODE",
          message: "Invalid or missing demo access code.",
        })
      );
      ws.close(4401, "Invalid demo access code");
      return;
    }

    // Per-IP rate limits: configurable via RATE_LIMIT_PER_MIN (12) and MAX_CONCURRENT_PER_IP (6)
    const now = Date.now();
    const recent = (ipSessionTimestamps.get(ip) || []).filter((t) => now - t < 60_000);
    if (recent.length >= CONFIG.rateLimitPerMin) {
      ws.send(
        JSON.stringify({
          type: "error",
          message: `Rate limit exceeded (max ${CONFIG.rateLimitPerMin} new sessions per minute). Please wait a moment.`,
        })
      );
      ws.close(4429, `Rate limit exceeded (max ${CONFIG.rateLimitPerMin}/min)`);
      return;
    }

    const activeCount = ipConcurrentCounts.get(ip) || 0;
    if (activeCount >= CONFIG.maxConcurrentPerIp) {
      ws.send(
        JSON.stringify({
          type: "error",
          message: `Too many concurrent sessions from your network (max ${CONFIG.maxConcurrentPerIp}).`,
        })
      );
      ws.close(4429, `Too many concurrent sessions (max ${CONFIG.maxConcurrentPerIp})`);
      return;
    }

    recent.push(now);
    ipSessionTimestamps.set(ip, recent);
    ipConcurrentCounts.set(ip, activeCount + 1);

    ws.on("close", () => {
      const cur = ipConcurrentCounts.get(ip) || 1;
      if (cur <= 1) ipConcurrentCounts.delete(ip);
      else ipConcurrentCounts.set(ip, cur - 1);
    });

    const bridge = new LiveBridgeSession(ws, lang);
    void bridge.start();
  });

  // Vite middleware in dev, static dist in production
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  server.listen(CONFIG.port, "0.0.0.0", () => {
    log.info("server_started", `Listening on http://0.0.0.0:${CONFIG.port}`, {
      backend: getBackendMode(),
      liveModel: CONFIG.liveModel,
      cmmsProvider: cmms.provider,
    });
    void ragEngine.ensureEmbeddings();
  });
}

startServer().catch((err) => {
  log.error("server_fatal", errMessage(err));
  process.exit(1);
});
