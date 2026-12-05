import express from "express";
import http from "http";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  buildStorageInfo,
  createAdminVerifyHandler,
  createManualUploadHandler,
  createStorageInfoHandler,
  requireAdminCodeForUpload,
} from "../server/adminStorage.ts";

async function startTestApp() {
  const app = express();
  app.use(express.json({ limit: "5mb" }));
  app.get("/api/storage/info", createStorageInfoHandler());
  app.post("/api/admin/verify", createAdminVerifyHandler());
  app.post("/api/manuals/upload", requireAdminCodeForUpload, createManualUploadHandler());

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const addr = server.address();
  if (!addr || typeof addr === "string") {
    throw new Error("Failed to bind ephemeral test port");
  }
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return {
    baseUrl,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

describe("Admin access control & storage transparency", () => {
  const originalAdminCode = process.env.ADMIN_CODE;

  beforeEach(() => {
    process.env.ADMIN_CODE = "test-secret-admin-42";
  });

  afterEach(() => {
    if (originalAdminCode === undefined) {
      delete process.env.ADMIN_CODE;
    } else {
      process.env.ADMIN_CODE = originalAdminCode;
    }
  });

  it("rejects POST /api/manuals/upload without x-admin-code when ADMIN_CODE is set", async () => {
    const srv = await startTestApp();
    try {
      const res = await fetch(`${srv.baseUrl}/api/manuals/upload`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fileName: "TEST-SOP.md",
          mimeType: "text/markdown",
          textContent: "[[PAGE 1]]\nVMC-2 test procedure for alarm 2001.",
        }),
      });
      expect(res.status).toBe(401);
      const body = (await res.json()) as { error?: string };
      expect(body.error).toMatch(/x-admin-code/i);
    } finally {
      await srv.close();
    }
  });

  it("rejects POST /api/manuals/upload with an incorrect x-admin-code", async () => {
    const srv = await startTestApp();
    try {
      const res = await fetch(`${srv.baseUrl}/api/manuals/upload`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-admin-code": "wrong-code",
        },
        body: JSON.stringify({
          fileName: "TEST-SOP.md",
          mimeType: "text/markdown",
          textContent: "[[PAGE 1]]\nVMC-2 test procedure for alarm 2001.",
        }),
      });
      expect(res.status).toBe(401);
    } finally {
      await srv.close();
    }
  });

  it("accepts POST /api/manuals/upload with valid x-admin-code when ADMIN_CODE is set", async () => {
    const srv = await startTestApp();
    try {
      const res = await fetch(`${srv.baseUrl}/api/manuals/upload`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-admin-code": "test-secret-admin-42",
        },
        body: JSON.stringify({
          fileName: "SHOP-TEST-SOP.md",
          mimeType: "text/markdown",
          textContent:
            "[[PAGE 1]]\nMachine: VMC-2\nAlarm 2099: Coolant pressure switch check and filter cleaning.",
        }),
      });
      expect(res.status).toBe(200);
      const body = (await res.json()) as { ok?: boolean; chunksAdded?: number };
      expect(body.ok).toBe(true);
      expect((body.chunksAdded ?? 0) >= 1).toBe(true);
    } finally {
      await srv.close();
    }
  });

  it("returns read-only storage metadata without secrets on GET /api/storage/info", async () => {
    const srv = await startTestApp();
    try {
      const res = await fetch(`${srv.baseUrl}/api/storage/info`);
      expect(res.status).toBe(200);
      const rawText = await res.text();
      expect(rawText).not.toContain("test-secret-admin-42");

      const data = JSON.parse(rawText) as ReturnType<typeof buildStorageInfo>;
      expect(data.knowledgeBase.manualsDir).toBe("data/knowledge");
      expect(data.knowledgeBase.embeddingCache).toBe(".cache/embeddings.json");
      expect(data.knowledgeBase.uploadedPersistent).toBe(false);
      expect(Array.isArray(data.knowledgeBase.manuals)).toBe(true);
      expect(data.runtimeDir).toBe("data/runtime");
      expect(Array.isArray(data.runtimeFiles)).toBe(true);
      expect(data.persistent).toBe(false);
      expect(data.systemOfRecord).toMatch(/MaintainX \(durable\)|Local mock \(ephemeral\)/);
      expect(typeof data.outboxSize).toBe("number");
      expect(data.note).toContain("Container disk is ephemeral");
    } finally {
      await srv.close();
    }
  });
});
