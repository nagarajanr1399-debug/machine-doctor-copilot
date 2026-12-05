import fs from "fs";
import os from "os";
import path from "path";
import { describe, expect, it } from "vitest";
import { Store } from "../server/store.ts";

describe("Store (Seeded CMMS & Parts Inventory)", () => {
  it("continues WO numbering from seed at WO-0043", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "md-store-"));
    const testStore = new Store(tmpDir);

    const wo = testStore.createWorkOrder({
      machine_id: "VMC-2",
      fault_summary: "Alarm 2001 spindle overload",
      parts_needed: ["SP-FAN-24V"],
      priority: "high",
      loto_confirmed: true,
    });

    expect(wo.wo_id).toBe("WO-0043");
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("looks up fan motor stock 2 bin B-14 and bearing stock 0 with P5 alternative", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "md-store-"));
    const testStore = new Store(tmpDir);

    const fans = testStore.findParts("fan motor", "VMC-2");
    expect(fans.length).toBeGreaterThan(0);
    expect(fans[0].part_no).toBe("SP-FAN-24V");
    expect(fans[0].stock).toBe(2);
    expect(fans[0].bin).toBe("B-14");

    const bearings = testStore.findParts("bearing", "VMC-2");
    expect(bearings.length).toBeGreaterThan(0);
    expect(bearings[0].part_no).toBe("SP-BRG-7014");
    expect(bearings[0].stock).toBe(0);
    expect(bearings[0].alternative).toContain("SP-BRG-7014-P5");

    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("resets demo work orders cleanly back to WO-0043 seed baseline (A7)", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "md-store-"));
    const testStore = new Store(tmpDir);

    const wo1 = testStore.createWorkOrder({
      machine_id: "VMC-2",
      fault_summary: "Alarm 2001",
      priority: "high",
      loto_confirmed: true,
    });
    expect(wo1.wo_id).toBe("WO-0043");

    const wo2 = testStore.createWorkOrder({
      machine_id: "IM-1",
      fault_summary: "Alarm 3010",
      priority: "medium",
      loto_confirmed: true,
    });
    expect(wo2.wo_id).toBe("WO-0044");

    const resetRes = testStore.resetDemoWorkOrders();
    expect(resetRes.nextWoId).toBe("WO-0043");
    expect(testStore.listWorkOrders().length).toBe(3);

    const woAfterReset = testStore.createWorkOrder({
      machine_id: "VMC-2",
      fault_summary: "Alarm 2001",
      priority: "high",
      loto_confirmed: true,
    });
    expect(woAfterReset.wo_id).toBe("WO-0043");

    fs.rmSync(tmpDir, { recursive: true, force: true });
  });
});
