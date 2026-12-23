import { expect, it } from "vitest";
import { Money } from "@/lib/units";
import {
  advances,
  cashBetween,
  cashCarried,
  mutate,
  seed,
  type Database,
  type Values,
} from "../../src/lib/store";

const owner = { role: "owner" } as const;
const project = "nn-x-delivery";
const add = (
  db: Database,
  kind: "expense" | "income",
  values: Values,
  date: string,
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
  const cash = cashBetween(db, period, `${period}~`);
  return cashCarried(db, period).plus(cash.received).minus(cash.paid);
};

it("money held before the web is an earlier month's income, and an advance comes off the month it was spent in", () => {
  let db = add(
    seed,
    "income",
    { incomeType: "other", item: "ยอดยกมา", amount: "1000" },
    "2026-09-30",
  );
  expect(cashCarried(db, "2026-09")).toEqual(Money.zero);
  expect(cashCarried(db, "2026-10")).toEqual(Money.of(1000));
  expect(cashCarried(db, "2026-10", project)).toEqual(Money.of(1000));
  expect(cashCarried(db, "2026-10", "nn-x-prg")).toEqual(Money.zero);
  db = add(
    db,
    "income",
    { incomeType: "other", item: "receipt", amount: "300" },
    "2026-10-02",
  );
  db = add(
    db,
    "expense",
    { itemType: "ขนส่ง", amount: "100", source: "transfer" },
    "2026-10-02",
  );
  db = add(
    db,
    "expense",
    { itemType: "ขนส่ง", amount: "40", source: "advance", payer: "พี่หญิง" },
    "2026-11-02",
  );
  db = mutate(
    db,
    owner,
    "reimburse",
    { payer: "พี่หญิง", amount: "10" },
    "",
    "2026-11-03",
  );
  expect(close(db, "2026-10")).toEqual(Money.of(1200));
  expect(close(db, "2026-11")).toEqual(Money.of(1160));
  expect(close(db, "2026")).toEqual(Money.of(1160));
  expect(advances(db, project)[0].left).toEqual(Money.of(30));
});
