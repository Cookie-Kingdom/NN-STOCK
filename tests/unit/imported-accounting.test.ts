import { filled } from "../fixtures/ledger";
import { describe, expect, it } from "vitest";
import { withSku } from "../fixtures/catalogue";
import {
  cashBetween,
  ledgerRows,
  mutate,
  seed,
  type Database,
  type Values,
} from "../../src/lib/store";
import { importedAccounting } from "../../src/lib/store/imported-accounting";

const owner = { role: "owner" } as const;
const date = "2026-10-01";
const original = {
  sourceLabel: "โอนจากบัญชีร้าน",
  itemType: "ค่าแรง",
  sku: "",
  purposeLabel: "",
  statusLabel: "รอตรวจสลิป",
};
const start = () =>
  mutate(
    mutate(
      withSku(seed, "ค่าแรง", date),
      owner,
      "config",
      {
        suppliers: JSON.stringify([
          { id: "foodiva", name: "Foodiva" },
          { id: "sup-staff", name: "พี่หญิง" },
        ]),
      },
      "",
      date,
    ),
    owner,
    "expense",
    filled("expense", {
      // ค่าแรง has no item list and keeps no detail or vendor: the row is jotted as a
      // standalone SKU (สินทรัพย์) while its imported cells still read ค่าแรง.
      item: "ค่าแรง",
      itemType: "สินทรัพย์",
      detail: "ต้นฉบับ",
      vendor: "พี่หญิง",
      amount: "20000",
      status: "paid",
      source: "credit",
      purpose: "project",
      project: "Nerdnuea x LINE MAN",
      importedAccounting: JSON.stringify(original),
    }),
    "",
    date,
  );
const edit = (db: Database, patch: Values) =>
  mutate(
    db,
    owner,
    "entryEdit",
    { targetId: ledgerRows(db)[0].id, values: JSON.stringify(patch) },
    "",
    date,
  );

describe("Accounting source cells", () => {
  it("keeps source labels and explicit blanks while native fields determine calculations", () => {
    const db = start();
    expect(ledgerRows(db)[0]).toMatchObject({
      ...original,
      statusLabel: "จ่ายแล้ว",
      item: "ค่าแรง",
      detail: "ต้นฉบับ",
      vendor: "พี่หญิง",
      status: "paid",
      purpose: "project",
      paid: 20000,
    });
    expect(cashBetween(db, "", "2026~").paid).toBe(20000);
    const income = mutate(
      seed,
      owner,
      "income",
      filled("income", {
        incomeType: "sales",
        channel: "lineMan",
        item: "อื่นๆ",
        amount: "730",
        status: "paid",
        importedAccounting: JSON.stringify({
          sourceLabel: "ยอดจาก Statement",
          itemType: "รายรับรอตรวจ",
          statusLabel: "รอยืนยันเหตุผลการโอน",
          sku: "",
          purposeLabel: "",
        }),
      }),
      "",
      date,
    );
    expect(ledgerRows(income)[0]).toMatchObject({
      item: "อื่นๆ",
      sourceLabel: "ยอดจาก Statement",
      itemType: "รายรับรอตรวจ",
      statusLabel: "รับแล้ว",
      sku: "",
      purposeLabel: "",
    });
    expect(cashBetween(income, "", "2026~").received).toBe(730);
    const changedIncome = edit(income, { incomeType: "other" });
    expect(ledgerRows(changedIncome)[0]).toMatchObject({
      itemType: "รายได้อื่น",
      sourceLabel: "ยอดจาก Statement",
      statusLabel: "รับแล้ว",
    });
  });

  it("keeps unaffected original cells on manual edits and replaces only changed cells", () => {
    let db = edit(start(), { note: "เพิ่มหมายเหตุ" });
    expect(ledgerRows(db)[0]).toMatchObject({
      ...original,
      statusLabel: "จ่ายแล้ว",
    });
    db = edit(db, { source: "transfer" });
    expect(ledgerRows(db)[0]).toMatchObject({
      sourceLabel: "เงินโอน",
      statusLabel: "จ่ายแล้ว",
      purposeLabel: "",
      sku: "",
    });
    // An expense has no สถานะ: it stays paid.
    db = edit(db, { status: "pending", itemType: "อื่นๆ" });
    expect(ledgerRows(db)[0]).toMatchObject({
      statusLabel: "จ่ายแล้ว",
      itemType: "อื่นๆ",
      purposeLabel: "",
      sku: "",
    });
    db = edit(withSku(db, "รายการใหม่", date), {
      item: "รายการใหม่",
      itemType: "สินทรัพย์",
      qty: "1",
      purpose: "company",
      project: "",
    });
    expect(ledgerRows(db)[0].sku).not.toBe("");
    expect(ledgerRows(db)[0].purposeLabel).toBeUndefined();
  });

  it.each([
    ["expense", "paid", "จ่ายแล้ว"],
    ["income", "paid", "รับแล้ว"],
  ] as const)(
    "uses native %s status %s despite imported wording",
    (kind, status, label) => {
      const db = mutate(
        withSku(seed, "Imported transaction", date),
        owner,
        kind,
        filled(kind, {
          item: kind === "income" ? "อื่นๆ" : "Imported transaction",
          ...(kind === "expense" && { itemType: "สินทรัพย์" }),
          amount: "730",
          status,
          importedAccounting: JSON.stringify(original),
        }),
        "",
        date,
      );
      expect(ledgerRows(db)[0]).toMatchObject({ status, statusLabel: label });
      expect(
        importedAccounting(db.entries.at(-1)!.values.importedAccounting!),
      ).toEqual(original);
    },
  );

  it("rejects malformed or unauthorized display overrides", () => {
    for (const value of [
      "null",
      "[]",
      '{"paid":"900"}',
      '{"statusLabel":false}',
      '{"purpose":"company"}',
    ]) {
      expect(() => importedAccounting(value)).toThrow();
      expect(() => edit(start(), { importedAccounting: value })).toThrow();
    }
    expect(() => edit(start(), { importedAccounting: "{" })).toThrow();
  });
});
