import express from "express";
import fs from "fs";
import http from "http";
import path from "path";
import { afterAll, describe, expect, it } from "vitest";
import {
  MAX_DOCUMENT_BYTES,
  splitMarkdownOrTextIntoPages,
  validateDocumentInput,
} from "../server/documents.ts";
import { ragEngine } from "../server/rag.ts";

const uploadedChunksFile = path.resolve(process.cwd(), "data/runtime/uploaded_chunks.json");
const prevUploadedBackup = fs.existsSync(uploadedChunksFile)
  ? fs.readFileSync(uploadedChunksFile, "utf-8")
  : null;

afterAll(() => {
  if (prevUploadedBackup !== null) {
    fs.writeFileSync(uploadedChunksFile, prevUploadedBackup);
  } else if (fs.existsSync(uploadedChunksFile)) {
    fs.unlinkSync(uploadedChunksFile);
  }
  ragEngine.loadKnowledgeFiles();
});

describe("Document Upload & Knowledge Lab Manual Indexing (C3)", () => {
  it("rejects files over 15 MB with HTTP 413 and unsupported file types with HTTP 400", async () => {
    // 1. Direct validator checks
    const badExt = validateDocumentInput({
      fileName: "malware.exe",
      mimeType: "application/octet-stream",
      dataBase64: Buffer.from("hello").toString("base64"),
    });
    expect(badExt.ok).toBe(false);
    if (!badExt.ok) expect(badExt.status).toBe(400);

    const oversizedBuf = Buffer.alloc(MAX_DOCUMENT_BYTES + 1024, 65);
    const tooBig = validateDocumentInput({
      fileName: "huge-manual.pdf",
      mimeType: "application/pdf",
      dataBase64: oversizedBuf.toString("base64"),
    });
    expect(tooBig.ok).toBe(false);
    if (!tooBig.ok) expect(tooBig.status).toBe(413);

    // 2. Express HTTP status checks matching /api/documents/analyze
    const app = express();
    app.use(express.json({ limit: "25mb" }));
    app.post("/api/documents/analyze", (req, res) => {
      const validated = validateDocumentInput(req.body || {});
      if (!validated.ok) {
        res.status(validated.status).json({ error: validated.error });
        return;
      }
      res.json({ ok: true });
    });

    const server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });
    try {
      const port = (server.address() as { port: number }).port;

      const badRes = await fetch(`http://127.0.0.1:${port}/api/documents/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fileName: "script.zip",
          mimeType: "application/zip",
          dataBase64: Buffer.from("PK").toString("base64"),
        }),
      });
      expect(badRes.status).toBe(400);

      const bigRes = await fetch(`http://127.0.0.1:${port}/api/documents/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fileName: "oversized.txt",
          mimeType: "text/plain",
          dataBase64: oversizedBuf.toString("base64"),
        }),
      });
      expect(bigRes.status).toBe(413);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it("indexes an uploaded text manual with [[PAGE n]] markers and returns exact page citations in search", async () => {
    const manualContent = [
      "doc_id: TEST-CHILLER-900",
      "title: Chiller Unit 900 Field Manual",
      "machine_id: VMC-2",
      "[[PAGE 1]]",
      "Overview and daily coolant temperature inspection checklist.",
      "[[PAGE 2]]",
      "Alarms: 4099",
      "Alarm 4099 indicates Chiller Compressor Relay Overload. Inspect thermal trip relay K4 and replace fuse F2.",
    ].join("\n");

    const parsed = splitMarkdownOrTextIntoPages(manualContent, "chiller-900.md");
    expect(parsed.docId).toBe("TEST-CHILLER-900");
    expect(parsed.pages).toHaveLength(2);

    const added = await ragEngine.addUploadedManualChunks({
      docId: parsed.docId,
      title: parsed.title,
      machineIds: parsed.machineIds,
      pages: parsed.pages,
    });
    expect(added).toHaveLength(2);

    const searchRes = await ragEngine.search(
      "Chiller Compressor Relay Overload alarm 4099",
      "VMC-2",
      "4099",
      3
    );
    expect(searchRes.status).toBe("ok");
    const hit = searchRes.hits.find((h) => h.doc_id === "TEST-CHILLER-900");
    expect(hit).toBeDefined();
    expect(hit?.page).toBe(2);
    expect(hit?.source).toBe("uploaded");
  });
});
