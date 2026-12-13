import { describe, expect, it } from "vitest";
import { costBreakdown } from "@/components/organisms/owner/CostBreakdownPage";
import { feasibility } from "@/components/organisms/owner/FeasibilityPage";
import { sampleData } from "@/lib/store/demo";
import { legacySale, netSalesByBranch, seed } from "@/lib/store";
import { unpricedSales } from "@/lib/store/derived";

const db = sampleData("2026-12-07");
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

describe("Cost Breakdown", () => {
  it("shows no product and nothing per branch without sales", () => {
    const c = costBreakdown(seed, "2026-12");
    expect(c.rows).toEqual([]);
    for (const b of c.branches)
      expect(b).toMatchObject({ pieces: 0, net: 0, cost: 0, contribution: 0 });
  });

  it("splits a piece's cost by component and agrees with Feasibility", () => {
    const c = costBreakdown(db, "2026");
    const f = feasibility(db, "2026");
    expect(c.rows.length).toBeGreaterThan(0);
    for (const r of c.rows) {
      expect(r.meat + r.ingredients + r.materials + r.other).toBeCloseTo(
        r.perPiece,
      );
      // The gifts cost as pieces do (the mockup's ต้นทุนขาย).
      expect(r.cost).toBeCloseTo((r.pieces + r.gifts) * r.perPiece);
    }
    expect(sum(c.rows.map((r) => r.pieces))).toBe(f.pieces);
    // Feasibility's cost carries the gifts too.
    expect(sum(c.rows.map((r) => r.gifts))).toBeGreaterThan(0);
    expect(sum(c.rows.map((r) => r.cost))).toBeCloseTo(f.cost);
    // The branches share out the same pieces, cost and sales after GP.
    expect(sum(c.branches.map((b) => b.pieces))).toBe(f.pieces);
    expect(sum(c.branches.map((b) => b.cost))).toBeCloseTo(f.cost);
    expect(sum(c.branches.map((b) => b.net))).toBeCloseTo(f.net);
    for (const b of c.branches) {
      expect(b.contribution).toBeCloseTo(b.net - b.cost);
      expect(b.net + b.unpieced).toBeCloseTo(
        netSalesByBranch(db, "2026", "2026~")[b.branch] ?? 0,
      );
    }
  });

  it("marks a branch whose pieces have no money yet, and a product with no recipe (UX-18)", () => {
    const c = costBreakdown(db, "2026");
    const short = unpricedSales(db, "2026", "2026~").branches;
    expect(short.length).toBeGreaterThan(0);
    for (const b of c.branches)
      expect(b.pending).toBe(short.includes(b.branch));
    for (const r of c.rows)
      if (r.noRecipe) expect(r).toMatchObject({ incomplete: true, meat: 0 });
  });

  it("keeps an old-books sale (ยอดเดิม) out of pieces and cost, its money apart", () => {
    const before = costBreakdown(db, "2026");
    const c = costBreakdown(
      {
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
      },
      "2026",
    );
    expect(c.rows).toEqual(before.rows);
    const old = c.branches.find((b) => b.branch === "")!;
    expect(old).toMatchObject({ pieces: 0, net: 0, cost: 0, unpieced: 50000 });
  });
});
