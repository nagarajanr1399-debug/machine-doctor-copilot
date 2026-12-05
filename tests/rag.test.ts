import { describe, expect, it } from "vitest";
import { ragEngine } from "../server/rag.ts";

describe("RAG Engine over Synthetic Manuals", () => {
  it("returns ACME-VMC-850 page 12 or 13 first for 'spindle overload alarm 2001'", async () => {
    const res = await ragEngine.search("spindle overload alarm 2001", "VMC-2", "2001", 3);
    expect(res.status).toBe("ok");
    expect(res.hits.length).toBeGreaterThan(0);
    expect(res.hits[0].doc_id).toBe("ACME-VMC-850");
    expect([12, 13]).toContain(res.hits[0].page);
  });

  it("returns no_match for out-of-manual question 'Coolant tank-ku best brand enna?'", async () => {
    const res = await ragEngine.search("Coolant tank-ku best brand enna?", "VMC-2", undefined, 3);
    expect(res.status).toBe("no_match");
    expect(res.hits).toHaveLength(0);
  });

  it("returns APEX-IM-150 for IM-1 'hydraulic pressure low 3010'", async () => {
    const res = await ragEngine.search("hydraulic pressure low 3010", "IM-1", "3010", 3);
    expect(res.status).toBe("ok");
    expect(res.hits[0].doc_id).toBe("APEX-IM-150");
  });

  it("makes newly ingested technician debriefs immediately searchable for Alarm 2001", async () => {
    await ragEngine.addDebriefChunk({
      debrief_id: "DBR-TEST-99",
      machine_id: "VMC-3",
      alarm_code: "2001",
      text: "Alarms: 2001\nUnique tip: check loose WAGO 24V terminal block X12 inside top shroud.",
    });

    const res = await ragEngine.search("WAGO 24V terminal block alarm 2001", "VMC-3", "2001", 3);
    expect(res.status).toBe("ok");
    expect(res.hits.some((h) => h.source === "debrief" && h.text.includes("WAGO 24V"))).toBe(true);
  });
});
