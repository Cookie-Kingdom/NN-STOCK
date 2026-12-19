import { describe, expect, it } from "vitest";
import { Money } from "@/lib/units";
import {
  advances,
  cashBetween,
  cashOpening,
  ledgerRows,
  monthPl,
  mutate,
  seed,
  type Database,
  type Values,
} from "../../src/lib/store";
import { scopeDatabase } from "../../src/lib/role-scope";

const owner = { role: "owner" } as const;
const project = "Nerdnuea x LINE MAN";
const opening = {
  id: "start",
  date: "2026-10-01",
  amount: "1000",
  purpose: "project",
  project,
};
const configure = (rows: unknown) =>
  mutate(
    seed,
    owner,
    "config",
    { cashOpeningBalances: JSON.stringify(rows) },
    "",
    "2026-10-01",
  );
const add = (
  db: Database,
  kind: "expense" | "income",
  values: Values,
  date = "2026-10-02",
) =>
  mutate(
    db,
    owner,
    kind,
    { purpose: "project", project, status: "paid", ...values },
    "",
    date,
  );
const close = (db: Database, period: string) => {
  const before = cashBetween(db, "", period);
  const cash = cashBetween(db, period, `${period}~`);
  return before.received
    .minus(before.paid)
    .plus(cashOpening(db, `${period}~`))
    .plus(cash.received)
    .minus(cash.paid);
};

describe("native opening cash", () => {
  it("starts on its effective date and rolls into later months/year exactly once without revenue", () => {
    let db = configure([opening]);
    expect(cashOpening(db, "2026-09-30")).toEqual(Money.zero);
    expect(cashOpening(db, "2026-10-01", project)).toEqual(Money.of(1000));
    expect(cashOpening(db, "2026-12-31", "Nerdnuea x Paragon")).toEqual(
      Money.zero,
    );
    expect(cashOpening(scopeDatabase(db, ["ศาลาแดง"]), "2026-12-31")).toEqual(
      Money.zero,
    );
    expect(ledgerRows(db)).toHaveLength(0);
    expect(cashBetween(db, "", "2026~").received).toEqual(Money.zero);
    expect(monthPl(db, "2026").income).toEqual(Money.zero);
    db = add(db, "income", {
      incomeType: "other",
      item: "receipt",
      amount: "300",
    });
    db = add(db, "expense", {
      itemType: "ขนส่ง",
      amount: "100",
      source: "transfer",
    });
    db = add(db, "expense", {
      itemType: "ขนส่ง",
      amount: "40",
      source: "advance",
      payer: "พี่หญิง",
    });
    expect(close(db, "2026-10")).toEqual(Money.of(1160));
    expect(close(db, "2026-11")).toEqual(Money.of(1160));
    expect(close(db, "2026")).toEqual(Money.of(1160));
    expect(
      Money.sum(
        ledgerRows(db)
          .filter((r) => r.direction === "out")
          .flatMap((r) => r.paid ?? []),
      ),
    ).toEqual(Money.of(140));
    expect(cashBetween(db, "", "2026~")).toMatchObject({
      received: Money.of(300),
      company: Money.of(100),
      advanced: Money.of(40),
      out: Money.of(100),
    });
    expect(advances(db, project)).toEqual([
      {
        payer: "พี่หญิง",
        advanced: Money.of(40),
        repaid: Money.zero,
        left: Money.of(40),
      },
    ]);
    expect(advances(db, "Nerdnuea x Paragon")).toEqual([]);
    db = mutate(
      db,
      owner,
      "reimburse",
      { payer: "พี่หญิง", amount: "10" },
      "",
      "2026-11-03",
    );
    expect(advances(db, project)[0].left).toEqual(Money.of(30));
    expect(close(db, "2026-10")).toEqual(Money.of(1160));
    expect(close(db, "2026-11")).toEqual(Money.of(1160));
    expect(close(db, "2026")).toEqual(Money.of(1160));
    expect(
      cashBetween(db, "", "2026~").net.plus(cashOpening(db, "2026~")),
    ).toEqual(Money.of(1190));
    expect(advances(db, "Nerdnuea x Paragon")).toEqual([]);
    expect(monthPl(db, "2026").opex).toEqual(Money.of(140));
  });

  it("deducts advances on the spending date rather than subtracting today's outstanding debt from every period", () => {
    let db = configure([opening]);
    db = add(
      db,
      "expense",
      { itemType: "ขนส่ง", amount: "40", source: "advance", payer: "พี่หญิง" },
      "2026-11-02",
    );
    expect(close(db, "2026-09")).toEqual(Money.zero);
    expect(close(db, "2026-10")).toEqual(Money.of(1000));
    expect(close(db, "2026-11")).toEqual(Money.of(960));
    db = mutate(
      db,
      owner,
      "reimburse",
      { payer: "พี่หญิง", amount: "10" },
      "",
      "2026-11-03",
    );
    expect(close(db, "2026-10")).toEqual(Money.of(1000));
    expect(close(db, "2026-11")).toEqual(Money.of(960));
    expect(advances(db, project)[0].left).toEqual(Money.of(30));
  });

  it("isolates company and project openings and rejects corrupt or ambiguous balances", () => {
    const db = configure([
      opening,
      {
        ...opening,
        id: "company",
        purpose: "company",
        project: "",
        amount: "50",
      },
    ]);
    expect(cashOpening(db, "2026~")).toEqual(Money.of(1050));
    expect(cashOpening(db, "2026~", project)).toEqual(Money.of(1000));
    for (const bad of [
      { ...opening, amount: "-1" },
      { ...opening, amount: "1.001" },
      { ...opening, date: "2026-02-30" },
      { ...opening, date: "2099-01-01" },
      { ...opening, project: "" },
    ])
      expect(() => configure([bad])).toThrow();
    expect(() => configure([{ ...opening, amount: "1.001" }])).toThrow(
      "ยอดเงินยกมา: ใส่ทศนิยมได้ไม่เกิน 2 ตำแหน่ง",
    );
    expect(() => configure([opening, { ...opening, id: "second" }])).toThrow();
    expect(() =>
      configure([opening, { ...opening, project: "Other" }]),
    ).toThrow();
    expect(
      cashOpening({ config: { cashOpeningBalances: "broken" } }, "2026~"),
    ).toEqual(Money.zero);
    expect(
      cashOpening(
        {
          config: {
            cashOpeningBalances: JSON.stringify([
              { ...opening, amount: "NaN" },
            ]),
          },
        },
        "2026~",
      ),
    ).toEqual(Money.zero);
  });
});
