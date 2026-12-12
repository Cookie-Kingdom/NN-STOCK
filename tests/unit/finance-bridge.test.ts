import { describe, expect, it } from "vitest";
import {
  balanceSheet,
  financeBridge,
} from "@/components/organisms/owner/FinanceBridge";
import { accountById } from "@/lib/accounts";
import { sampleData } from "@/lib/store/demo";
import {
  inventoryOverview,
  mutate,
  owedAt,
  salesChannels,
  seed,
  stockValueAt,
  type Database,
  type Values,
} from "@/lib/store";

const owner = accountById("owner")!;
const saladaeng = accountById("saladaeng")!;
const day = "2026-11-28";
const today = "2026-12-12";
const sample = sampleData(today);
const channels = (payDays: string) =>
  mutate(
    seed,
    owner,
    "config",
    {
      salesChannels: JSON.stringify([
        { key: "lineMan", name: "LINE MAN", gp: "10", payDays },
      ]),
    },
    "",
    day,
  );
const capital = (db: Database, amount: string, date: string) =>
  mutate(
    db,
    owner,
    "income",
    { incomeType: "capital", amount } as Values,
    "",
    date,
  );

describe("payout days per sales channel", () => {
  it("reads and checks เงินเข้ากี่วัน", () => {
    expect(salesChannels(channels("3").config)[0].payDays).toBe(3);
    expect(salesChannels(channels("365").config)[0].payDays).toBe(365);
    expect(salesChannels(channels("").config)[0].payDays).toBe(0);
    expect(salesChannels(seed.config)[0].payDays).toBe(0);
    for (const bad of ["1.5", "-1", "x", "366"])
      expect(() => channels(bad)).toThrow(/เงินเข้ากี่วัน/);
  });

  it("owes a sale after GP until its payout day", () => {
    const db = mutate(
      channels("3"),
      saladaeng,
      "sale",
      { lineMan: "1000" },
      "",
      day,
    );
    expect(owedAt(db, "2026-11-27")).toBe(0);
    expect(owedAt(db, day)).toBeCloseTo(900);
    expect(owedAt(db, "2026-11-30")).toBeCloseTo(900);
    expect(owedAt(db, "2026-12-01")).toBe(0);
    // Paid the same day: never owed at a day's end.
    const now = mutate(
      channels(""),
      saladaeng,
      "sale",
      { lineMan: "1000" },
      "",
      day,
    );
    expect(owedAt(now, day)).toBe(0);
  });
});

describe("profit → cash and the balance sheet", () => {
  it("values the stock at a date as Inventory does today", () => {
    const value = inventoryOverview(sample, today).reduce(
      (a, r) => a + (r.value ?? 0),
      0,
    );
    expect(stockValueAt(sample, today)).toBeCloseTo(value, 2);
  });

  it("adds the steps up to the expected cash; the gap is the rest", () => {
    for (const key of ["2026-11", "2026"]) {
      const b = financeBridge(sample, key, today);
      const sum = Object.values(b.steps).reduce((a, x) => a + x, b.start);
      expect(b.expected).toBeCloseTo(sum, 6);
      expect(b.gap).toBeCloseTo(b.actual - b.expected, 6);
    }
  });

  it("balances capital put in as cash, and explains it", () => {
    const db = capital(seed, "100000", "2026-11-05");
    const b = financeBridge(db, "2026-11", today);
    expect([b.start, b.steps.invested, b.expected, b.actual, b.gap]).toEqual([
      0, 100000, 100000, 100000, 0,
    ]);
    const s = balanceSheet(db, "2026-11", today);
    expect(s.assets.cash).toBe(100000);
    expect([s.totalAssets, s.equity, s.balanced]).toEqual([
      100000,
      100000,
      true,
    ]);
  });

  it("flags cash no capital or profit explains", () => {
    const db = mutate(
      capital(seed, "100000", "2026-11-05"),
      owner,
      "expense",
      { source: "transfer", itemType: "ถอนทุน", amount: "30000" } as Values,
      "",
      "2026-11-20",
    );
    const s = balanceSheet(db, "2026-11", today);
    expect([s.withdrawn, s.equity, s.balanced]).toEqual([30000, 70000, true]);
    // Cash out with no note behind it in the profit (a ยอดยกมา with no capital).
    const opening: Database = {
      ...db,
      config: {
        ...db.config,
        cashOpeningBalances: JSON.stringify([
          {
            id: "o1",
            date: "2026-11-01",
            amount: "5000",
            purpose: "company",
            project: "",
            note: "",
          },
        ]),
      },
    };
    const off = balanceSheet(opening, "2026-11", today);
    expect(off.balanced).toBe(false);
    expect(off.gap).toBeCloseTo(5000);
  });
});
