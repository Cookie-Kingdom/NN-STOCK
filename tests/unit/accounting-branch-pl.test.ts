import { describe, expect, it } from "vitest";
import { branchPl } from "@/components/organisms/owner/AccountingPl";
import { costBreakdown } from "@/components/organisms/owner/CostBreakdownPage";
import { sampleData } from "@/lib/store/demo";
import { branches, seed, type Database } from "@/lib/store";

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

const db = withFixed(sampleData("2026-12-07"));

describe("Accounting: profit by branch", () => {
  it("takes each branch's own fixed costs, then ส่วนกลาง once", () => {
    const pl = branchPl(db, "2026-12", "2026-12-07");
    const c = costBreakdown(db, "2026-12");
    const fixed: Record<string, number> = { ศาลาแดง: 30000, มีนบุรี: 20000 };
    for (const r of pl.rows) {
      const b = c.branches.find((x) => x.branch === r.branch)!;
      expect(r.net).toBeCloseTo(b.net);
      expect(r.cost).toBeCloseTo(b.cost);
      expect(r.fixed).toBe(fixed[r.branch] ?? 0);
      expect(r.profit).toBeCloseTo(b.contribution - r.fixed);
    }
    expect(pl.rows.map((r) => r.branch).slice(0, 2)).toEqual(branches);
    expect(pl.totals.fixed).toBe(50000);
    expect(pl.central).toBe(10000);
    expect(pl.net).toBeCloseTo(pl.totals.profit - 10000);
    expect(pl.totals.profit).toBeCloseTo(
      pl.totals.net - pl.totals.cost - pl.totals.fixed,
    );
  });

  it("waits for a branch's sales money, keeping the numbers (UX-18)", () => {
    const pl = branchPl(db, "2026", "2026-12-07");
    const c = costBreakdown(db, "2026");
    for (const r of pl.rows)
      expect(r.pending).toBe(
        c.branches.find((b) => b.branch === r.branch)!.pending,
      );
    expect(pl.rows.some((r) => r.pending)).toBe(true);
    expect(pl).toMatchObject({ pending: true, totals: { pending: true } });
    expect(typeof pl.net).toBe("number");
    expect(branchPl(withFixed(seed), "2026-12", "2026-12-07").pending).toBe(
      false,
    );
  });

  it("counts the months a year has run", () => {
    const pl = branchPl(db, "2026", "2026-03-15");
    expect(pl.totals.fixed).toBe(150000);
    expect(pl.central).toBe(30000);
  });

  it("is the fixed costs alone with no sales", () => {
    const pl = branchPl(withFixed(seed), "2026-12", "2026-12-07");
    expect(pl.totals.profit).toBe(-50000);
    expect(pl.net).toBe(-60000);
  });
});
