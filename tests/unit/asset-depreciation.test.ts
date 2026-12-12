import { describe, expect, it } from "vitest";
import { branchPl } from "@/components/organisms/owner/AccountingPl";
import { sampleData } from "@/lib/store/demo";
import { nextSku } from "@/lib/store/ledger";
import {
  assetDepreciation,
  boughtBy,
  depreciation,
  mutate,
  seed,
  skuCatalogue,
  skuNames,
  type Database,
  type LedgerRow,
  type Values,
} from "@/lib/store";

const owner = { role: "owner" as const };
const today = "2026-12-07";
const config = (d: Database, input: Values) =>
  mutate(d, owner, "config", input, "", today);
const rows = (d: Database) => JSON.parse(d.config.skuNames || "[]") as Values[];
/** The sample's fridge (AST-0002, 25,800 บาท bought 2026-11-26) with a life of `life` years. */
const withLife = (life: string) => {
  const d = sampleData(today);
  return config(d, {
    skuNames: JSON.stringify(
      rows(d).map((row) => (row.sku === "AST-0002" ? { ...row, life } : row)),
    ),
  });
};
const bought = (date: string, paid: number) => ({ date, paid }) as LedgerRow;

describe("Accounting: asset codes and useful life", () => {
  it("issues AST- codes, and an ITM- row of before keeps working", () => {
    expect(nextSku(seed)).toBe("AST-0001");
    const old = {
      ...seed,
      config: {
        ...seed.config,
        skuNames: JSON.stringify([{ sku: "ITM-0001", name: "ตู้แช่" }]),
      },
    };
    let d = config(old, {
      skuNames: JSON.stringify([
        ...rows(old),
        { sku: "", name: "เครื่องรมควัน" },
      ]),
    });
    expect(rows(d).map((row) => row.sku)).toEqual(["ITM-0001", "AST-0001"]);
    // A rename and a life on the old code.
    d = config(d, {
      skuNames: JSON.stringify(
        rows(d).map((row) =>
          row.sku === "ITM-0001"
            ? { ...row, name: "ตู้แช่ใหญ่", life: "5" }
            : row,
        ),
      ),
    });
    expect(skuNames(d.config).get("ITM-0001")).toEqual({
      name: "ตู้แช่ใหญ่",
      life: "5",
    });
    expect(skuCatalogue(d).map((item) => item.sku)).toContain("ITM-0001");
    expect(nextSku(d)).toBe("AST-0002");
  });

  it("takes a life that is empty or a number above 0", () => {
    // Under half a month rounds to 0 months: refused.
    for (const life of ["0", "-1", "abc", "0.04"])
      expect(() => withLife(life)).toThrow("อายุการใช้งาน");
    expect(skuNames(withLife("").config).get("AST-0002")).toEqual({
      name: "ตู้เย็น",
    });
    expect(skuNames(withLife("2").config).get("AST-0002")?.life).toBe("2");
    expect(skuNames(withLife("0.05").config).get("AST-0002")?.life).toBe(
      "0.05",
    );
  });
});

describe("Accounting: straight-line depreciation", () => {
  const fridge = bought("2026-11-26", 25800);
  it("cost ÷ (life × 12) a month from the purchase month, to today's month", () => {
    expect(depreciation(fridge, "2", "2026-12", today)).toEqual({
      cost: 25800,
      period: 1075,
      accumulated: 2150,
      book: 23650,
      monthly: 1075,
      disposal: 0,
    });
    expect(depreciation(fridge, "2", "2026-11", today)).toMatchObject({
      period: 1075,
      accumulated: 1075,
    });
    expect(depreciation(fridge, "2", "2026", today).period).toBe(2150);
    // Before the purchase (not held then: all 0), after today, no life: nothing.
    expect(depreciation(fridge, "2", "2026-10", today)).toEqual({
      cost: 0,
      period: 0,
      accumulated: 0,
      book: 0,
      monthly: 0,
      disposal: 0,
    });
    expect(boughtBy(fridge, "2026-10")).toBe(false);
    expect(boughtBy(fridge, "2026")).toBe(true);
    expect(depreciation(fridge, "2", "2027-01", today).period).toBe(0);
    expect(depreciation(fridge, "", "2026-12", today).period).toBe(0);
  });

  it("stops at the end of its life, never below zero", () => {
    const one = bought("2024-01-15", 1200);
    expect(depreciation(one, "1", "2024-12", today)).toMatchObject({
      period: 100,
      accumulated: 1200,
      book: 0,
    });
    expect(depreciation(one, "1", "2025-01", today)).toMatchObject({
      period: 0,
      accumulated: 1200,
      book: 0,
    });
    expect(depreciation(one, "1", "2024", today).period).toBe(1200);
  });

  it("depreciates each purchase by its code's life; the branch P&L takes it once", () => {
    const d = withLife("2");
    const worn = assetDepreciation(d, "2026-12", today);
    expect(worn.find((x) => x.row.sku === "AST-0002")).toMatchObject({
      life: "2",
      period: 1075,
    });
    expect(worn.reduce((a, x) => a + x.period, 0)).toBe(1075);
    const pl = branchPl(d, "2026-12", today);
    expect(pl.depreciation).toBe(1075);
    expect(pl.net).toBeCloseTo(pl.totals.profit - pl.central - 1075, 6);
    expect(branchPl(sampleData(today), "2026-12", today).depreciation).toBe(0);
  });
});
