import { describe, expect, it } from "vitest";
import {
  assetType,
  expenseTypeOf,
  ledgerAssets,
  ledgerBook,
  ledgerPayables,
  ledgerRows,
  mutate,
  type Actor,
  type LedgerRow,
} from "@/lib/store";
import { sampleData } from "@/lib/store/demo";
import { filled } from "../fixtures/ledger";
import { firstMaterial, receivedPo, withSeller } from "../fixtures/supply";

const row = (r: Partial<LedgerRow>) =>
  ({
    id: "x",
    date: "2026-11-01",
    direction: "out",
    origin: "manual",
    status: "paid",
    poAmount: null,
    paid: null,
    itemType: "",
    ...r,
  }) as LedgerRow;

describe("ledgerBook", () => {
  it("counts only money that moved, oldest first: no owed row, none awaited or cancelled", () => {
    // Newest first, as ledgerRows gives them.
    const rows = [
      row({ id: "cancel", status: "cancelled", paid: 999 }),
      row({ id: "awaited", direction: "in", status: "pending", paid: 70 }),
      row({
        id: "part",
        origin: "po",
        status: "pending",
        poAmount: 1000,
        paid: 400,
      }),
      row({ id: "po", origin: "po", status: "paid", poAmount: 500, paid: 500 }),
      row({ id: "bill", origin: "payable", poAmount: 80, paid: 0 }),
      row({ id: "payment", origin: "finance", paid: 400 }),
      row({ id: "manual", paid: 200 }),
      row({ id: "in", direction: "in", paid: 3000 }),
    ];
    const book = ledgerBook(rows, 100);
    expect(
      book.map((b) => [b.row.id, b.amountIn, b.amountOut, b.balance]),
    ).toEqual([
      ["payment", null, 400, 2500],
      ["manual", null, 200, 2900],
      ["in", 3000, null, 3100],
    ]);
  });
});

describe("ledgerPayables", () => {
  it("lists what is still owed: a PO's remainder only, never an old payable or an expense", () => {
    const rows = [
      row({
        id: "part",
        origin: "po",
        status: "pending",
        poAmount: 1000,
        paid: 400,
        vendor: "Foodiva",
        lotId: "part",
      }),
      row({
        id: "full",
        origin: "po",
        status: "pending",
        poAmount: 300,
        paid: 300,
      }),
      row({
        id: "bill",
        origin: "payable",
        status: "pending",
        poAmount: 500,
        paid: 100,
        vendor: "ร้าน",
        item: "โต๊ะ",
      }),
      // An old expense jotted รอจ่าย reads as paid (ledgerRows): never owed.
      row({ id: "exp", status: "pending", paid: 250 }),
      row({ id: "paid", status: "paid", paid: 50 }),
    ];
    expect(ledgerPayables(rows)).toMatchObject([
      { id: "part", amount: 600, to: "Foodiva", lotId: "part" },
    ]);
    expect(ledgerPayables(rows)).toHaveLength(1);
  });
});

describe("asset location", () => {
  const db = sampleData("2026-09-09");
  const owner: Actor = { role: "owner" };
  const asset = filled("expense", {
    itemType: assetType,
    item: "ตู้เย็น",
    vendor: "โฮมโปร",
    amount: "100",
  });
  it("is the asset's สถานที่ (warehouse), read into the row and the assets list", () => {
    const d = mutate(
      db,
      owner,
      "expense",
      { ...asset, warehouse: "มีนบุรี" },
      "",
      "2026-09-09",
    );
    const e = d.entries.at(-1)!;
    expect(e.values.warehouse).toBe("มีนบุรี");
    // One field for every type now: a branch named is stamped on the note.
    expect(e.branch).toBe("มีนบุรี");
    const found = ledgerRows(d).find((r) => r.id === e.id)!;
    expect(found.location).toBe("มีนบุรี");
    expect(ledgerAssets(ledgerRows(d)).some((r) => r.id === e.id)).toBe(true);
  });
  it("refuses a place that does not exist; an older note's location still reads", () => {
    expect(() =>
      mutate(
        db,
        owner,
        "expense",
        { ...asset, warehouse: "ดาวอังคาร" },
        "",
        "2026-09-09",
      ),
    ).toThrow("เลือกสถานที่");
    const d = mutate(db, owner, "expense", asset, "", "2026-09-09");
    const e = d.entries.at(-1)!;
    delete e.values.warehouse;
    e.values.location = "ศาลาแดง";
    expect(ledgerRows(d).find((r) => r.id === e.id)!.location).toBe("ศาลาแดง");
  });
});

describe.each([
  ["expense", "รายจ่ายของ", { itemType: "อื่นๆ" }],
  ["income", "รายรับของ", { item: "อื่นๆ" }],
] as const)("%s: %s", (kind, label, rest) => {
  const db = sampleData("2026-09-09");
  const owner: Actor = { role: "owner" };
  const jot = (input: Record<string, string>) =>
    mutate(
      db,
      owner,
      kind,
      filled(kind, { ...rest, ...input }),
      "",
      "2026-09-09",
    ).entries.at(-1)!.values;
  it("is บริษัท or a project picked by its name, saved as purpose and project", () => {
    expect(jot({ purpose: "Nerdnuea x Paragon" })).toMatchObject({
      purpose: "project",
      project: "Nerdnuea x Paragon",
    });
    expect(jot({ purpose: "company" }).purpose).toBe("company");
    expect(jot({ purpose: "company" }).project).toBeUndefined();
    expect(() => jot({ purpose: "งานที่ไม่มี" })).toThrow(`เลือก${label}`);
  });
  it("reads the saved shape a caller gives (Finance's รับเงิน)", () => {
    expect(
      jot({ purpose: "project", project: "Nerdnuea x LINE MAN" }),
    ).toMatchObject({ purpose: "project", project: "Nerdnuea x LINE MAN" });
  });
});

describe("expenseTypeOf", () => {
  it("folds every P&L category into a ประเภท of the expense form", () => {
    expect(
      Object.fromEntries(
        [
          "meat",
          "smoke",
          "ingredient",
          "packaging",
          "payroll",
          "rent",
          "capex",
          "transport",
          "marketing",
          "other",
          "custom-1",
          "ค่าใช้จ่ายรายเดือน",
          "ค่าแรง",
        ].map((id) => [id, expenseTypeOf(id)]),
      ),
    ).toEqual({
      meat: "วัตถุดิบ",
      smoke: "วัตถุดิบ",
      ingredient: "วัตถุดิบ",
      packaging: "วัสดุบรรจุภัณฑ์",
      payroll: "ค่าแรง",
      rent: "ค่าใช้จ่ายรายเดือน",
      capex: "สินทรัพย์",
      transport: "อื่นๆ",
      marketing: "อื่นๆ",
      other: "อื่นๆ",
      "custom-1": "อื่นๆ",
      ค่าใช้จ่ายรายเดือน: "ค่าใช้จ่ายรายเดือน",
      ค่าแรง: "ค่าแรง",
    });
  });
});

describe("supply POs in ค้างชำระ (Inventory 2026-12-13)", () => {
  it("a received PO is the seller's bill, due after its credit; a pay fills the oldest first", () => {
    let db = withSeller(sampleData("2026-12-07"), "ร้านทดสอบ", "10");
    const item = firstMaterial(db).id;
    const a = receivedPo(
      db,
      "ร้านทดสอบ",
      [{ item, qty: "10", price: "10" }],
      "2026-12-01",
      "2026-12-02",
    );
    const b = receivedPo(
      a.db,
      "ร้านทดสอบ",
      [{ item, qty: "20", price: "10" }],
      "2026-12-03",
      "2026-12-04",
    );
    db = mutate(
      b.db,
      { role: "owner" },
      "pay",
      {
        supplier: "ร้านทดสอบ",
        amount: "150",
        category: "packaging",
        source: "transfer",
      },
      "",
      "2026-12-05",
    );
    const owed = ledgerPayables(ledgerRows(db));
    expect(owed.find((p) => p.id === a.id)).toBeUndefined();
    expect(owed.find((p) => p.id === b.id)).toMatchObject({
      amount: 150,
      due: "2026-12-14",
    });
  });
});
