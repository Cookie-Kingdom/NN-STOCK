import { describe, expect, it } from "vitest";
import { plStatement } from "@/components/organisms/owner/AccountingPl";
import { costBreakdown } from "@/components/organisms/owner/CostBreakdownPage";
import { sampleData } from "@/lib/store/demo";
import {
  assetDepreciation,
  assetType,
  centralPlace,
  depreciation,
  ledgerAssets,
  ledgerRows,
  mutate,
  legacySale,
  profitWaterfall,
  salesChannels,
  wasteValue,
  type Database,
  type LedgerRow,
  channelSales,
} from "@/lib/store";
import { filled } from "../fixtures/ledger";

const owner = { role: "owner" as const };
const today = "2026-12-07";
const bought = (date: string, paid: number) => ({ date, paid }) as LedgerRow;
/** An asset expense of the sample's ตู้เย็น, 12,000 บาท, with `terms`. */
const asset = (db: Database, terms: Record<string, string>, date = today) =>
  mutate(
    db,
    owner,
    "expense",
    filled("expense", {
      itemType: assetType,
      item: "ตู้เย็น",
      amount: "12000",
      warehouse: centralPlace,
      ...terms,
    }),
    "",
    date,
  );

describe("Accounting: an asset's own terms", () => {
  it("takes its own life in months, its in-use month and its salvage", () => {
    const fridge = bought("2026-01-10", 12000);
    // 60 months, 1,200 salvage: (12,000 − 1,200) ÷ 60 = 180 a month, from March.
    const terms = { months: 60, inUse: "2026-03-01", salvage: 1200 };
    expect(depreciation(fridge, "", "2026-02", today, terms).period).toBe(0);
    expect(depreciation(fridge, "", "2026-12", today, terms)).toMatchObject({
      period: 180,
      accumulated: 180 * 10,
      book: 12000 - 1800,
      monthly: 180,
    });
    // Its own life wins over the code's years.
    expect(depreciation(fridge, "1", "2026-03", today, terms).monthly).toBe(
      180,
    );
  });

  it("never goes below its salvage, and stops on a sale with its gain or loss", () => {
    const one = bought("2024-01-15", 1300);
    expect(
      depreciation(one, "", "2025-06", today, { months: 12, salvage: 100 }),
    ).toMatchObject({ accumulated: 1200, book: 100, period: 0 });
    // Sold in June 2024 for 800: 6 months of 100 worn, book 700, gain 100.
    const sold = { months: 12, salvage: 100, disposedOn: "2024-06-20" };
    const june = depreciation(one, "", "2024-06", today, {
      ...sold,
      disposedFor: 800,
    });
    expect(june).toMatchObject({ accumulated: 600, book: 0, disposal: 100 });
    // Thrown away: the book value is the loss; no more wear after.
    expect(
      depreciation(one, "", "2024-06", today, { ...sold, disposedFor: 0 })
        .disposal,
    ).toBe(-700);
    expect(
      depreciation(one, "", "2024-07", today, { ...sold, disposedFor: 800 }),
    ).toMatchObject({ period: 0, book: 0, disposal: 0 });
    expect(
      depreciation(one, "", "2024-05", today, { ...sold, disposedFor: 800 })
        .book,
    ).toBe(800);
  });

  it("reads the terms from the asset's note", () => {
    const d = asset(sampleData(today), {
      assetKind: "equip",
      assetLife: "60",
      inUse: today,
      salvage: "0",
    });
    const id = d.entries.at(-1)!.id;
    const worn = assetDepreciation(d, "2026-12", today).find(
      (x) => x.row.id === id,
    )!;
    expect(worn.terms).toMatchObject({
      kind: "equip",
      months: 60,
      inUse: today,
    });
    expect(worn.period).toBe(200);
  });

  it("refuses terms that cannot be", () => {
    const db = sampleData(today);
    expect(() => asset(db, { assetLife: "1.5" })).toThrow("จำนวนเต็ม");
    expect(() => asset(db, { assetKind: "equip", assetLife: "24" })).toThrow(
      "ไม่ต่ำกว่า 60 เดือน",
    );
    expect(() =>
      asset(db, { assetKind: "fitout", assetLife: "24" }),
    ).not.toThrow();
    expect(() => asset(db, { salvage: "12000" })).toThrow("มูลค่าซาก");
    expect(() => asset(db, { inUse: "2026-12-01" })).toThrow(
      "วันที่เริ่มใช้งาน",
    );
    expect(() => asset(db, { disposedOn: "2026-12-01" })).toThrow(
      "วันที่ขาย / ตัดจำหน่าย",
    );
    expect(() => asset(db, { disposedOn: today })).toThrow("กรอกขายได้");
    expect(() =>
      asset(db, { disposedOn: today, disposedFor: "0" }),
    ).not.toThrow();
  });
});

describe("Accounting: the P&L statement", () => {
  const db = sampleData(today);
  const key = "2026-12";

  it("sells by channel before GP, less GP and the recipe cost of what was sold", () => {
    const s = plStatement(db, key, today);
    const c = costBreakdown(db, key);
    expect(s.sales).toBeCloseTo(
      Object.values(s.channels).reduce((a, x) => a + x, 0),
    );
    // After GP it is the points' sale lines (2026-12-13), as the Overview counts them.
    expect(s.sales - s.gp).toBeCloseTo(
      channelSales(db, key, `${key}~`).reduce((a, r) => a + r.net, 0),
    );
    expect(s.cogs).toBeCloseTo(c.branches.reduce((a, b) => a + b.cost, 0));
    expect(s.grossProfit).toBeCloseTo(s.sales - s.gp - s.cogs);
    expect(
      Object.keys(s.channels).every((name) =>
        salesChannels(db.config).some((ch) => ch.name === name),
      ),
    ).toBe(true);
  });

  it("leaves stock bought out of the expenses, and adds depreciation and Waste", () => {
    const spend = (d: Database, itemType: string, item: string) =>
      mutate(
        d,
        owner,
        "expense",
        filled("expense", {
          itemType,
          item,
          amount: "1000",
          warehouse: centralPlace,
        }),
        "",
        today,
      );
    const before = plStatement(db, key, today);
    let d = spend(db, "อื่นๆ", "ค่าไฟ");
    d = spend(d, "ค่าแรง", "สมชาย");
    const after = plStatement(d, key, today);
    expect(after.expenses - before.expenses).toBeCloseTo(2000);
    expect(after.wages - before.wages).toBeCloseTo(1000);
    // An asset bought is no expense until it wears.
    const withAsset = asset(d, { assetLife: "12" });
    const s = plStatement(withAsset, key, today);
    expect(s.depreciation - after.depreciation).toBeCloseTo(1000);
    expect(s.expenses - after.expenses).toBeCloseTo(1000);
    expect(s.waste).toBeCloseTo(wasteValue(withAsset, key).value);
    expect(s.net).toBeCloseTo(
      s.grossProfit +
        s.otherIncome -
        (Object.values(s.opex).reduce((a, x) => a + x, 0) +
          s.wages +
          s.depreciation +
          s.waste +
          s.writtenOff),
    );
    // No category of stock, of an asset or of capital out is an expense line.
    for (const name of Object.keys(s.opex))
      expect([
        "วัตถุดิบ",
        "สินทรัพย์",
        "เนื้อ",
        "ค่ารม",
        "ถอนทุน",
      ]).not.toContain(name);
  });

  it("counts a sale's money once: its income note, less the book value written off", () => {
    const d = asset(db, { assetLife: "12" }, "2026-11-10");
    const id = d.entries.at(-1)!.id;
    const held = plStatement(d, key, today);
    // Sold on 5 Dec for 5,000 (Nov and Dec worn: book 10,000), the money jotted as income.
    const sold = mutate(
      mutate(
        d,
        owner,
        "entryEdit",
        {
          targetId: id,
          values: JSON.stringify({
            ...d.entries.at(-1)!.values,
            disposedOn: "2026-12-05",
            disposedFor: "5000",
          }),
        },
        "",
        today,
      ),
      owner,
      "income",
      filled("income", {
        incomeType: "other",
        item: "อื่นๆ",
        amount: "5000",
        purpose: "company",
      }),
      "",
      "2026-12-05",
    );
    const s = plStatement(sold, key, today);
    expect(s.writtenOff).toBeCloseTo(10000);
    expect(s.otherIncome - held.otherIncome).toBeCloseTo(5000);
    expect(s.net - held.net).toBeCloseTo(5000 - 10000);
  });

  it("depreciates a project's own assets only, and the shop's sales are the shop project's", () => {
    const s = plStatement(db, key, today, "ไม่มีโปรเจกต์นี้");
    expect(s.sales).toBe(0);
    expect(s.cogs).toBe(0);
    expect(s.waste).toBe(0);
    expect(s.depreciation).toBe(0);
    expect(ledgerAssets(ledgerRows(db)).length).toBeGreaterThan(0);
  });
});

describe("old-books sale money (review 2026-12-13)", () => {
  it("is revenue in the statement as in the waterfall: waterfall net + other income = statement net", () => {
    const sample = sampleData(today);
    const db: Database = {
      ...sample,
      entries: [
        ...sample.entries,
        {
          id: "legacy-sale",
          at: `${today}T15:00:00.000Z`,
          kind: "sale",
          role: "branch",
          lotId: "",
          branch: "ศาลาแดง",
          date: today,
          values: { [legacySale.key]: "18000" },
        },
      ],
    };
    const key = today.slice(0, 7);
    const s = plStatement(db, key, today);
    expect(s.channels[legacySale.name]).toBe(18000);
    const wf = profitWaterfall(db, {}, key, s.expenses);
    expect(wf.gross).toBeCloseTo(s.sales);
    expect(wf.net! + s.otherIncome).toBeCloseTo(s.net);
  });
});
