import { describe, expect, it } from "vitest";
import {
  feasibility,
  fixedMonths,
} from "@/components/organisms/owner/FeasibilityPage";
import { sampleData } from "@/lib/store/demo";
import {
  channelSales,
  legacySale,
  seed,
  soldPieces,
  type Database,
} from "@/lib/store";

const db = sampleData("2026-12-07");

/** `db` with 「ค่าใช้จ่ายคงที่ต่อเดือน」: 30,000 + 20,000 of the branches, 10,000 ส่วนกลาง,
 *  and a removed row that must not count. */
const withFixed = (base: Database): Database => ({
  ...base,
  config: {
    ...base.config,
    fixedCosts: JSON.stringify([
      {
        id: "fc-1",
        name: "ค่าเช่าศาลาแดง",
        amount: "30000",
        branch: "ศาลาแดง",
      },
      {
        id: "fc-2",
        name: "ค่าเช่ามีนบุรี",
        amount: "20000",
        branch: "มีนบุรี",
      },
      { id: "fc-3", name: "เงินเดือนออฟฟิศ", amount: "10000", branch: "" },
      { id: "fc-4", name: "เก่า", amount: "99999", branch: "", removed: "1" },
    ]),
  },
});

describe("Feasibility break-even", () => {
  it("shows nothing to break even on without sales", () => {
    const f = feasibility(seed, "2026-12");
    expect(f).toMatchObject({ pieces: 0, net: 0, cost: 0, margin: null });
    expect(f.needed).toBeNull();
    expect(f.neededPerDay).toBeNull();
  });

  it("counts a month once, and a year up to today's month", () => {
    expect(fixedMonths("2026-03", "2026-12-07")).toBe(1);
    expect(fixedMonths("2026", "2026-12-07")).toBe(12);
    expect(fixedMonths("2026", "2026-03-15")).toBe(3);
    expect(fixedMonths("2025", "2026-03-15")).toBe(12);
  });

  it("shows the fixed costs as 0 while Settings lists none", () => {
    const f = feasibility(db, "2026-12", "2026-12-07");
    expect(f.fixed).toEqual({ branch: 0, central: 0 });
    expect(f.fixedTotal).toBe(0);
  });

  it("covers the Settings fixed costs with the margin a piece leaves", () => {
    const year = "2026";
    const f = feasibility(withFixed(db), year, "2026-03-15");
    const sold = [...soldPieces(db).values()].reduce((a, b) => a + b, 0);
    expect(sold).toBeGreaterThan(0);
    expect(f.pieces).toBeLessThanOrEqual(sold);
    expect(f.net).toBeCloseTo(
      channelSales(db, year, `${year}~`).reduce((a, c) => a + c.net, 0),
    );
    expect(f.margin).toBeCloseTo((f.net - f.cost) / f.pieces);
    // January to March: three months of the live rows, the removed one left out.
    expect(f.months).toBe(3);
    expect(f.fixed).toEqual({ branch: 150000, central: 30000 });
    expect(f.fixedTotal).toBe(180000);
    expect(f.monthDays).toBe(31 + 28 + 31);
    expect(f.margin).toBeGreaterThan(0);
    expect(f.needed).toBe(Math.ceil(f.fixedTotal / f.margin!));
    expect(f.neededPerDay).toBe(Math.ceil(f.needed! / f.monthDays));
  });

  it("counts a month's fixed costs once over its days", () => {
    const f = feasibility(withFixed(db), "2026-02", "2026-12-07");
    expect(f.fixedTotal).toBe(60000);
    expect(f.monthDays).toBe(28);
  });

  it("keeps an old-books sale (ยอดเดิม), money and pieces, out of the margin", () => {
    const before = feasibility(db, "2026");
    const withLegacy = {
      ...db,
      entries: [
        ...db.entries,
        {
          id: "legacy-sale",
          at: "2026-12-07T15:00:00.000Z",
          kind: "sale" as const,
          role: "branch" as const,
          lotId: "",
          branch: "",
          date: "2026-12-07",
          values: { boxes: "120", [legacySale.key]: "50000" },
        },
      ],
    };
    const f = feasibility(withLegacy, "2026");
    expect(f.unpieced).toBe(50000);
    expect(f.pieces).toBe(before.pieces);
    expect(f.cost).toBeCloseTo(before.cost);
    expect(f.net).toBeCloseTo(before.net);
    expect(f.margin).toBeCloseTo(before.margin!);
    expect(f.needed).toBe(before.needed);
  });
});
