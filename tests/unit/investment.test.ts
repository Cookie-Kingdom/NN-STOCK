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
  investmentSummary,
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
    for (const key of [
      "item",
      "purpose",
      "warehouse",
      "qty",
      "vendor",
      "investCategory",
    ])
      expect(expense).not.toContain(key);
    expect(expense).toContain("detail");
  });
});

describe("Investment: budgets per project and spending by category", () => {
  const budgets = (values: Record<string, number>, on = db) =>
    mutate(
      on,
      owner,
      "config",
      { investBudgets: JSON.stringify(values) },
      "",
      "2026-11-21",
    );
  const spend = (
    on: Database,
    purpose: string,
    investCategory: string,
    amount: string,
    extra: Record<string, string> = {},
  ) =>
    jot(
      on,
      "expense",
      {
        source: "transfer",
        itemType: "อื่นๆ",
        item: "ของลงทุน",
        amount,
        investCategory,
        purpose,
        warehouse: "central",
        ...extra,
      },
      "2026-11-22",
    );
  let inv = budgets({
    company: 20000,
    "Nerdnuea x LINE MAN": 60000,
    "Nerdnuea x Paragon": 10000,
  });
  inv = spend(inv, "company", "admin", "5000");
  inv = spend(inv, "Nerdnuea x LINE MAN", "equip", "30000");
  inv = spend(inv, "Nerdnuea x LINE MAN", "fitout", "8000");
  inv = spend(inv, "Nerdnuea x Paragon", "fitout", "12000");
  // Not tagged: not investment.
  inv = spend(inv, "company", "", "999");

  it("sums capital, allocation and spending to the period's end", () => {
    const s = investmentSummary(inv, "2026-11");
    expect([s.capitalIn, s.withdrawn, s.capital]).toEqual([
      150000, 30000, 120000,
    ]);
    expect([s.allocated, s.unallocated]).toEqual([90000, 30000]);
    expect([s.spent, s.left]).toEqual([55000, 65000]);
    expect(s.rows).toHaveLength(4);
    // Before the spending: nothing spent yet.
    expect(investmentSummary(inv, "2026-10").spent).toBe(0);
    // "" is all of it.
    expect(investmentSummary(inv, "").spent).toBe(55000);
  });

  it("splits by project with over-budget a warning, and by category", () => {
    const s = investmentSummary(inv, "2026");
    expect(
      s.byProject.map((p) => [p.key, p.name, p.budget, p.spent, p.over]),
    ).toEqual([
      ["company", "บริษัท", 20000, 5000, false],
      ["Nerdnuea x LINE MAN", "เนิร์ดเนื้อ Delivery", 60000, 38000, false],
      ["Nerdnuea x Paragon", "Nerdnuea x Paragon", 10000, 12000, true],
    ]);
    expect(s.byProject[1].topCats).toEqual([
      { category: "equip", label: "อุปกรณ์และเครื่องครัว", amount: 30000 },
      { category: "fitout", label: "ตกแต่งครัว / บูธ", amount: 8000 },
    ]);
    expect(s.byProject[2].left).toBe(-2000);
    expect(
      s.byCategory.filter((c) => c.amount).map((c) => [c.category, c.amount]),
    ).toEqual([
      ["equip", 30000],
      ["fitout", 20000],
      ["admin", 5000],
    ]);
    expect(s.byCategory.map((c) => c.category)).toEqual([
      "equip",
      "fitout",
      "deposit",
      "stock0",
      "mkt",
      "admin",
    ]);
  });

  it("changes nothing in the P&L", () => {
    const untagged = (on: Database) =>
      structuredClone(on).entries.map((e) => {
        delete e.values.investCategory;
        return e;
      });
    const plain = { ...inv, entries: untagged(inv) };
    expect(monthPl(inv, "2026-11")).toEqual(monthPl(plain, "2026-11"));
  });

  it("refuses a budget it cannot read, and a category it does not know", () => {
    expect(() => budgets({ ไม่มีโปรเจกต์: 1 })).toThrow(/ไม่พบโปรเจกต์/);
    expect(() =>
      mutate(
        db,
        owner,
        "config",
        { investBudgets: '{"company":"-5"}' },
        "",
        "2026-11-21",
      ),
    ).toThrow(/ตัวเลข 0 ขึ้นไป/);
    expect(() =>
      mutate(db, owner, "config", { investBudgets: "[]" }, "", "2026-11-21"),
    ).toThrow(/อ่านรายการไม่ได้/);
    expect(() => spend(db, "company", "travel", "100")).toThrow();
  });

  it("never tags ถอนทุน", () => {
    const out = jot(
      db,
      "expense",
      {
        source: "transfer",
        itemType: capitalOutType,
        amount: "100",
        investCategory: "equip",
      },
      "2026-11-23",
    );
    expect(out.entries.at(-1)!.values.investCategory).toBeUndefined();
  });
});
