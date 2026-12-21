import { expect, test } from "vitest";
import {
  adjustStock,
  cashCarried,
  centralPlace,
  ledgerRows,
  meatStock,
  meatTypes,
  mutate,
  seed,
  supplierBalances,
  type Actor,
} from "@/lib/store";
import { Money } from "@/lib/units";

const owner: Actor = { role: "owner" };
const saladaeng: Actor = { role: "branch", branch: "ศาลาแดง" };
const day = "2026-09-09";

test("a payment to a supplier's name in another case or spacing pays its PO", () => {
  let db = mutate(
    seed,
    owner,
    "purchase",
    { supplier: "Foodiva", orderedKg: "100", price: "10" },
    "",
    day,
  );
  db = mutate(
    db,
    owner,
    "meatInvoice",
    { netPayable: "1000" },
    db.lots[0].id,
    day,
  );
  db = mutate(
    db,
    owner,
    "pay",
    { supplier: " foodiva ", amount: "1000" },
    "",
    day,
  );
  expect(supplierBalances(db)).toEqual([
    {
      supplier: "Foodiva",
      billed: Money.of(1000),
      paid: Money.of(1000),
      left: Money.zero,
    },
  ]);
  expect(ledgerRows(db).find((row) => row.origin === "po")).toMatchObject({
    paid: Money.of(1000),
    status: "paid",
  });
});

test("a whole-number field refuses a fraction, but an old note's fraction may stay", () => {
  expect(() =>
    mutate(seed, saladaeng, "sale", { boxes: "2.5" }, "", day),
  ).toThrow("ใส่จำนวนเต็ม");
  const db = mutate(seed, saladaeng, "sale", { boxes: "2" }, "", day);
  const target = db.entries.at(-1)!;
  // As if saved before the check.
  const old = {
    ...db,
    entries: db.entries.map((e) =>
      e.id === target.id ? { ...e, values: { ...e.values, boxes: "2.5" } } : e,
    ),
  };
  const edit = (boxes: string) =>
    mutate(
      old,
      saladaeng,
      "entryEdit",
      {
        targetId: target.id,
        values: JSON.stringify({ boxes, lineMan: "100" }),
      },
      "",
      day,
    );
  expect(() => edit("2.5")).not.toThrow();
  expect(() => edit("3.5")).toThrow("ใส่จำนวนเต็ม");
});

test("a meat code cannot be counted at the central warehouse by hand", () => {
  for (const meat of meatTypes(seed.config).slice(0, 2))
    expect(() =>
      adjustStock(
        seed,
        owner,
        { sku: meat.code, place: centralPlace, qty: "2", note: "" },
        day,
      ),
    ).toThrow();
});

test("cashCarried is the money before the period plus the opening cash", () => {
  let db = mutate(
    seed,
    owner,
    "config",
    {
      cashOpeningBalances: JSON.stringify([
        {
          id: "a",
          date: "2026-09-15",
          amount: "500",
          purpose: "company",
          project: "",
        },
        {
          id: "b",
          date: "2026-09-01",
          amount: "70",
          purpose: "project",
          project: "nn-x-delivery",
        },
      ]),
    },
    "",
    day,
  );
  db = mutate(
    db,
    owner,
    "income",
    { item: "x", amount: "1000" },
    "",
    "2026-09-10",
  );
  db = mutate(
    db,
    owner,
    "income",
    { item: "y", amount: "200", purpose: "project", project: "nn-x-delivery" },
    "",
    "2026-09-11",
  );
  db = mutate(
    db,
    owner,
    "expense",
    { item: "z", amount: "300" },
    "",
    "2026-09-12",
  );
  // September: nothing before it, only the openings dated in it.
  expect(cashCarried(db, "2026-09")).toEqual(Money.of(570));
  // October: September's 1000 + 200 in, 300 out, both openings.
  expect(cashCarried(db, "2026-10")).toEqual(Money.of(1470));
  expect(cashCarried(db, "2027")).toEqual(Money.of(1470));
  expect(cashCarried(db, "2026")).toEqual(Money.of(570));
  // A project: its own income and opening; the shop's expense is not its.
  expect(cashCarried(db, "2026-10", "nn-x-delivery")).toEqual(Money.of(270));
});

test("ledgerRows and meatStock are worked out once per log, again after a change", () => {
  const db = mutate(
    seed,
    owner,
    "purchase",
    { supplier: "Foodiva", orderedKg: "10", price: "5" },
    "",
    day,
  );
  expect(ledgerRows(db)).toBe(ledgerRows(db));
  expect(meatStock(db)).toBe(meatStock(db));
  const next = mutate(
    db,
    owner,
    "pay",
    { supplier: "Foodiva", amount: "50" },
    "",
    day,
  );
  expect(ledgerRows(next)).not.toBe(ledgerRows(db));
  expect(ledgerRows(next)[0].paid).toEqual(Money.of(50));
  // A config-only change is not read from the old cache.
  const renamed = { ...db, config: { ...db.config } };
  expect(ledgerRows(renamed)).not.toBe(ledgerRows(db));
});
