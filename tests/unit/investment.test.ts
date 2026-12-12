import { describe, expect, it, vi } from "vitest";

// The page imports the workspace's parts, whose attachments import the Supabase client: local mode.
vi.hoisted(() => {
  process.env.NEXT_PUBLIC_LOCAL_DB = "1";
});
import { accountById } from "@/lib/accounts";
import { fields } from "@/lib/forms";
import {
  capitalOutType,
  capitalSummary,
  cashBetween,
  incomeTypes,
  ledgerRows,
  monthPl,
  mutate,
  seed,
  type Database,
} from "@/lib/store";

const owner = accountById("owner")!;
const jot = (
  db: Database,
  kind: "income" | "expense",
  values: Record<string, string>,
  date: string,
) => mutate(db, owner, kind, values, "", date);

let db = jot(
  seed,
  "income",
  { incomeType: "capital", amount: "100000", detail: "คุณเอ" },
  "2026-10-05",
);
db = jot(
  db,
  "income",
  { incomeType: "capital", amount: "50000", detail: "คุณบี" },
  "2026-11-02",
);
db = jot(
  db,
  "expense",
  {
    source: "transfer",
    itemType: capitalOutType,
    amount: "30000",
    detail: "คืนคุณเอ",
  },
  "2026-11-20",
);
// Revenue and an expense beside them, which the P&L does count.
db = jot(
  db,
  "income",
  { incomeType: "other", item: "อื่นๆ", amount: "1000", purpose: "company" },
  "2026-11-03",
);

describe("Investment: capital in and out", () => {
  it("sums the period, and the balance up to its end", () => {
    const nov = capitalSummary(db, "2026-11");
    expect(nov.invested).toBe(50000);
    expect(nov.withdrawn).toBe(30000);
    expect(nov.net).toBe(20000);
    expect(nov.balance).toBe(120000);
    expect(nov.rows.map((r) => r.itemType)).toEqual([
      capitalOutType,
      incomeTypes.capital,
    ]);
    const oct = capitalSummary(db, "2026-10");
    expect([oct.invested, oct.withdrawn, oct.balance]).toEqual([
      100000, 0, 100000,
    ]);
    const year = capitalSummary(db, "2026");
    expect([year.invested, year.withdrawn, year.net]).toEqual([
      150000, 30000, 120000,
    ]);
    expect(capitalSummary(seed, "2026-11")).toMatchObject({
      rows: [],
      invested: 0,
      withdrawn: 0,
      balance: 0,
    });
  });

  it("is never in the P&L, but is cash in and out", () => {
    const pl = monthPl(db, "2026-11");
    expect(pl.income).toBe(1000);
    expect(pl.otherIncome).toBe(1000);
    expect(pl.byCategory[capitalOutType]).toBeUndefined();
    expect(pl.opex).toBe(0);
    expect(pl.profit).toBe(1000);
    const cash = cashBetween(db, "2026-11", "2026-11~");
    expect(cash.received).toBe(51000);
    expect(cash.paid).toBe(30000);
  });

  it("lists in Accounting under its own type", () => {
    const types = ledgerRows(db).map((r) => r.itemType);
    expect(types).toContain(incomeTypes.capital);
    expect(types).toContain(capitalOutType);
  });

  it("asks no item, project, place or payer of a capital row", () => {
    const shown = (
      kind: "income" | "expense",
      values: Record<string, string>,
    ) =>
      fields(kind, seed, owner)
        .filter((f) => !f.when || f.when(values))
        .map((f) => f.key);
    const income = shown("income", { incomeType: "capital" });
    expect(income).not.toContain("item");
    expect(income).not.toContain("purpose");
    expect(income).not.toContain("customer");
    expect(income).toContain("detail");
    const expense = shown("expense", { itemType: capitalOutType });
    for (const key of ["item", "purpose", "warehouse", "qty", "vendor"])
      expect(expense).not.toContain(key);
    expect(expense).toContain("detail");
  });
});
