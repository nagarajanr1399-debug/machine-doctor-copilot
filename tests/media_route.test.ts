import express from "express";
import fs from "fs";
import http from "http";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createMediaRouter } from "../server/mediaRoutes.ts";

describe("HTTP /api/media/analyze & /api/media/:id/file routes", () => {
  const prevRuntimeDir = process.env.MD_RUNTIME_DIR;
  let tmpDir: string;
  let server: http.Server;
  let baseUrl: string;

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "md-media-route-"));
    process.env.MD_RUNTIME_DIR = tmpDir;

    const app = express();
    app.use(express.json({ limit: "25mb" }));
    app.use(
      createMediaRouter({
        runModel: async (_validated, _prompt) =>
          JSON.stringify({
            machine: "VMC-2",
            summary:
              "Spindle cooling fan appears stalled with Alarm 2001 on HMI. Complete LOTO first before any inspection.",
            findings: ["ALARM 2001 visible", "Fan blades stationary", "LOTO required first"],
          }),
      })
    );

    await new Promise<void>((resolve) => {
      server = app.listen(0, "127.0.0.1", () => {
        const addr = server.address();
        if (addr && typeof addr === "object") {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    if (prevRuntimeDir === undefined) delete process.env.MD_RUNTIME_DIR;
    else process.env.MD_RUNTIME_DIR = prevRuntimeDir;
    if (tmpDir && fs.existsSync(tmpDir)) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("accepts a small raw binary video/webm buffer, mocks Gemini, and streams via Range", async () => {
    const sampleWebm = Buffer.from("WEBM_MOCK_BINARY_PAYLOAD_1234567890");
    const res = await fetch(
      `${baseUrl}/api/media/analyze?kind=video&machine=VMC-2&name=spindle-check.webm&durationSec=10`,
      {
        method: "POST",
        headers: { "content-type": "video/webm" },
        body: sampleWebm,
      }
    );

    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      mediaId: string;
      kind: string;
      machine: string;
      summary: string;
      findings: string[];
      durationSec?: number;
      sizeBytes: number;
      storageUrl: string;
    };
    expect(json.kind).toBe("video");
    expect(json.machine).toBe("VMC-2");
    expect(json.sizeBytes).toBe(sampleWebm.length);
    expect(json.durationSec).toBe(10);
    expect(json.summary).toMatch(/LOTO/i);
    expect(json.findings.length).toBeGreaterThan(0);
    expect(json.storageUrl).toMatch(/^\/api\/media\//);

    // Verify GET /api/media/list includes the uploaded clip
    const listRes = await fetch(`${baseUrl}/api/media/list`);
    expect(listRes.status).toBe(200);
    const listJson = (await listRes.json()) as { items: Array<{ mediaId: string }> };
    expect(listJson.items.some((i) => i.mediaId === json.mediaId)).toBe(true);

    // Verify GET /api/media/:id/file supports HTTP Range requests (206 Partial Content)
    const rangeRes = await fetch(`${baseUrl}/api/media/${json.mediaId}/file`, {
      headers: { Range: "bytes=0-9" },
    });
    expect(rangeRes.status).toBe(206);
    expect(rangeRes.headers.get("accept-ranges")).toBe("bytes");
    expect(rangeRes.headers.get("content-range")).toBe(`bytes 0-9/${sampleWebm.length}`);
    const chunk = Buffer.from(await rangeRes.arrayBuffer());
    expect(chunk.toString("utf8")).toBe("WEBM_MOCK_");
  });

  it("rejects payloads over 60 MB with HTTP 413", async () => {
    const res = await new Promise<{ status: number; body: string }>((resolve, reject) => {
      const url = new URL(`${baseUrl}/api/media/analyze?kind=video&machine=VMC-2&name=huge.mp4`);
      const req = http.request(
        {
          hostname: url.hostname,
          port: url.port,
          path: url.pathname + url.search,
          method: "POST",
          headers: {
            "Content-Type": "video/mp4",
            "Content-Length": String(61 * 1024 * 1024),
          },
        },
        (r) => {
          let data = "";
          r.on("data", (d) => (data += d));
          r.on("end", () => resolve({ status: r.statusCode || 0, body: data }));
        }
      );
      req.on("error", (err) => {
        // If server responds 413 immediately before body finishes, ignore EPIPE/ECONNRESET
        if (!res) reject(err);
      });
      req.end();
    });

    expect(res.status).toBe(413);
    expect(res.body).toMatch(/60 MB/i);
  });

  it("rejects unsupported MIME types with HTTP 400", async () => {
    const res = await fetch(`${baseUrl}/api/media/analyze?kind=video&name=script.sh`, {
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: "#!/bin/sh\necho hi",
    });

    expect(res.status).toBe(400);
    const json = (await res.json()) as { error?: string };
    expect(json.error).toBeTruthy();
  });
});
