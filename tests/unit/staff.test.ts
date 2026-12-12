import { describe, expect, it, vi } from "vitest";

// The page renders the note list, whose attachments import the Supabase client: local mode.
vi.hoisted(() => {
  process.env.NEXT_PUBLIC_LOCAL_DB = "1";
});
import { staffWages } from "@/components/organisms/owner/StaffPage";
import { sampleData } from "@/lib/store/demo";
import {
  channelSales,
  expenseTypeOf,
  labourType,
  monthPl,
  seed,
} from "@/lib/store";

const db = sampleData("2026-12-07");

describe("Staff wages", () => {
  it("shows no wages and no share without notes", () => {
    const w = staffWages(seed, "2026-12");
    expect(w).toMatchObject({ total: 0, sales: 0, share: null });
    expect(w.ids.size).toBe(0);
  });

  it("counts the ค่าแรง lines the P&L counts, split by place, against sales after GP", () => {
    const year = "2026";
    const w = staffWages(db, year);
    const pl = Object.entries(monthPl(db, year).byCategory)
      .filter(([category]) => expenseTypeOf(category) === labourType)
      .reduce((a, [, amount]) => a + amount, 0);
    expect(w.total).toBeGreaterThan(0);
    expect(w.total).toBeCloseTo(pl);
    expect(Object.values(w.byPlace).reduce((a, b) => a + b, 0)).toBeCloseTo(
      w.total,
    );
    expect(w.sales).toBeCloseTo(
      channelSales(db, year, `${year}~`).reduce((a, c) => a + c.net, 0),
    );
    expect(w.share).toBeCloseTo(w.total / w.sales);
    expect(w.ids.size).toBeGreaterThan(0);
  });

  it("waits for the sales money while pieces sold have none (T01)", () => {
    const w = staffWages(db, "2026");
    expect(w.unpriced).toBeGreaterThan(0);
    expect(staffWages(seed, "2026").unpriced).toBe(0);
  });

  it("counts an old expense typed payroll as ค่าแรง, as the P&L does", () => {
    const before = staffWages(db, "2026");
    const withOld = {
      ...db,
      entries: [
        ...db.entries,
        {
          id: "old-payroll",
          at: "2026-12-07T15:00:00.000Z",
          kind: "expense" as const,
          role: "owner" as const,
          lotId: "",
          branch: "",
          date: "2026-12-07",
          values: { itemType: "payroll", item: "พี่เอ", amount: "1000" },
        },
      ],
    };
    const w = staffWages(withOld, "2026");
    expect(w.total).toBeCloseTo(before.total + 1000);
    expect(w.ids.has("old-payroll")).toBe(true);
    const pl = Object.entries(monthPl(withOld, "2026").byCategory)
      .filter(([category]) => expenseTypeOf(category) === labourType)
      .reduce((a, [, amount]) => a + amount, 0);
    expect(w.total).toBeCloseTo(pl);
  });
});
