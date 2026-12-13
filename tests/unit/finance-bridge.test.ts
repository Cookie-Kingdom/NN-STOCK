import { describe, expect, it } from "vitest";
import { filled } from "../fixtures/ledger";
import {
  balanceSheet,
  checkBalance,
  financeBridge,
} from "@/components/organisms/owner/FinanceBridge";
import { accountById } from "@/lib/accounts";
import { sampleData } from "@/lib/store/demo";
import {
  assetType,
  centralPlace,
  inventoryOverview,
  mutate,
  owedAt,
  salesChannels,
  seed,
  stockValueAt,
  supplierBalances,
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
      { "qty.box.lineMan": "2", lineMan: "700" },
      "",
      day,
    );
    expect(owedAt(db, "2026-11-27")).toBe(0);
    // 2 × 350 less LINE MAN's 10 %.
    expect(owedAt(db, day)).toBeCloseTo(630);
    expect(owedAt(db, "2026-11-30")).toBeCloseTo(630);
    expect(owedAt(db, "2026-12-01")).toBe(0);
    // Paid the same day: never owed at a day's end.
    const now = mutate(
      channels(""),
      saladaeng,
      "sale",
      { "qty.box.lineMan": "2", lineMan: "700" },
      "",
      day,
    );
    expect(owedAt(now, day)).toBe(0);
  });
});

const opening = (db: Database, amount: string, date: string): Database => ({
  ...db,
  config: {
    ...db.config,
    cashOpeningBalances: JSON.stringify([
      { id: "o1", date, amount, purpose: "company", project: "", note: "" },
    ]),
  },
});
const note = (db: Database, kind: "income" | "expense", values: Values) =>
  mutate(
    db,
    owner,
    kind,
    filled(kind, { purpose: "company", status: "paid", ...values }),
    "",
    "2026-11-10",
  );

describe("profit → cash and the balance sheet", () => {
  it("values the stock at a date as Inventory does today, costed items only", () => {
    const rows = inventoryOverview(sample, today);
    const value = rows.reduce((a, r) => a + (r.value ?? 0), 0);
    const missing = rows
      .filter((r) => r.total !== 0 && r.value === null)
      .map((r) => r.item.name);
    const at = stockValueAt(sample, today);
    expect(at.value).toBeCloseTo(value, 2);
    expect(at.missing).toEqual(missing);
    expect(at.complete).toBe(!missing.length);
  });

  it("adds the steps up to the expected cash, and the sample's rows explain all of it", () => {
    for (const key of ["2026-11", "2026"]) {
      const b = financeBridge(sample, key, today);
      const sum = Object.values(b.steps).reduce((a, x) => a + x, b.start);
      expect(b.expected).toBeCloseTo(sum, 6);
      expect(b.gap).toBeCloseTo(0, 6);
    }
  });

  it("T06: opening 1,000, received 500, operating 200, equipment 100 → 1,200", () => {
    let db = mutate(
      opening(seed, "1000", "2026-10-01"),
      owner,
      "config",
      { skuNames: JSON.stringify([{ sku: "", name: "ตู้แช่" }]) },
      "",
      day,
    );
    db = note(db, "income", {
      incomeType: "other",
      purpose: "company",
      item: "อื่นๆ",
      amount: "500",
    });
    db = note(db, "expense", {
      source: "transfer",
      itemType: "อื่นๆ",
      amount: "200",
    });
    db = note(db, "expense", {
      source: "transfer",
      itemType: "สินทรัพย์",
      item: "ตู้แช่",
      amount: "100",
    });
    const b = financeBridge(db, "2026-11", today);
    // The equipment is its own step, not an expense of the P&L.
    expect(b.steps).toEqual({
      profit: 300,
      assets: -100,
      invested: 0,
      withdrawn: -0,
      opening: 0,
    });
    expect([b.start, b.expected, b.actual, b.gap]).toEqual([
      1000, 1200, 1200, 0,
    ]);
  });

  it("balances capital put in as cash", () => {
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
    const out = mutate(
      db,
      owner,
      "expense",
      { source: "transfer", itemType: "ถอนทุน", amount: "30000" } as Values,
      "",
      "2026-11-20",
    );
    const after = balanceSheet(out, "2026-11", today);
    expect([after.withdrawn, after.equity, after.balanced]).toEqual([
      30000,
      70000,
      true,
    ]);
  });

  it("puts the ยอดยกมา under ทุนยกมา, in the bridge as its own step", () => {
    const db = opening(seed, "5000", "2026-11-01");
    expect(financeBridge(db, "2026-11", today).steps.opening).toBe(5000);
    const s = balanceSheet(db, "2026-11", today);
    expect([s.opening, s.equity, s.balanced]).toEqual([5000, 5000, true]);
  });

  it("T08: assets 1,000 = debt 400 + equity 600; without the debt a gap of 400, nothing added", () => {
    // ยอดยกมา 1,100; a bill of 500 to Foodiva, 100 of it paid.
    const db = mutate(
      opening(seed, "1100", "2026-10-01"),
      owner,
      "pay",
      { supplier: "Foodiva", amount: "100", fullAmount: "500" },
      "",
      "2026-11-10",
    );
    const s = balanceSheet(db, "2026-11", today);
    expect([s.totalAssets, s.payables, s.equity, s.balanced]).toEqual([
      1000,
      400,
      600,
      true,
    ]);
    // The same figures with the debt left out: the gap is shown, never filled by a note.
    expect(checkBalance(s.totalAssets, 0, s.equity)).toEqual({
      gap: 400,
      balanced: false,
    });
    expect(db.entries).toHaveLength(1);
  });
});

describe("supplierBalances as of a day (balance sheet of a past period)", () => {
  it("counts only the bills and payments dated on or before it", () => {
    const now = supplierBalances(sample);
    expect(supplierBalances(sample, today)).toEqual(now);
    expect(supplierBalances(sample, "2000-01-01")).toEqual([]);
    const dates = sample.entries.map((e) => e.date).sort();
    const mid = dates[Math.floor(dates.length / 2)];
    for (const past of supplierBalances(sample, mid)) {
      const all = now.find((s) => s.supplier === past.supplier)!;
      expect(past.billed).toBeLessThanOrEqual(all.billed);
      expect(past.paid).toBeLessThanOrEqual(all.paid);
    }
  });
});

describe("an asset sold or written off (Accounting 2026-12-12)", () => {
  it("still balances: the book value written off leaves the equity too", () => {
    let db = mutate(
      seed,
      owner,
      "config",
      { skuNames: JSON.stringify([{ sku: "", name: "ตู้เย็น" }]) },
      "",
      "2026-11-01",
    );
    db = capital(db, "100000", "2026-11-05");
    const fridge = filled("expense", {
      itemType: assetType,
      item: "ตู้เย็น",
      amount: "12000",
      warehouse: centralPlace,
      assetLife: "12",
    });
    db = mutate(db, owner, "expense", fridge, "", "2026-11-10");
    const id = db.entries.at(-1)!.id;
    expect(balanceSheet(db, "2026-12", today).balanced).toBe(true);
    // Sold on 5 Dec for 5,000, the money jotted as other income: 2 months worn, book 10,000.
    const sold = (d: Database, disposedFor: string) =>
      mutate(
        d,
        owner,
        "entryEdit",
        {
          targetId: id,
          values: JSON.stringify({
            ...fridge,
            disposedOn: "2026-12-05",
            disposedFor,
          }),
        },
        "",
        today,
      );
    const withMoney = mutate(
      sold(db, "5000"),
      owner,
      "income",
      {
        incomeType: "other",
        item: "อื่นๆ",
        amount: "5000",
        purpose: "company",
      } as Values,
      "",
      "2026-12-05",
    );
    for (const d of [withMoney, sold(db, "0")]) {
      const s = balanceSheet(d, "2026-12", today);
      expect(s.assets.equipment).toBe(0);
      expect(s.balanced).toBe(true);
    }
    expect(balanceSheet(withMoney, "2026-12", today).assets.cash).toBe(93000);
  });
});
