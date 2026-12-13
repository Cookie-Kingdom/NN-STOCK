import { describe, expect, it } from "vitest";
import { sampleData } from "@/lib/store/demo";
import { stockTypes } from "@/lib/store/derived";
import { itemBalances, unitCost } from "@/lib/store/ledger";
import {
  branches,
  centralPlace,
  editBlock,
  inventoryItems,
  ledgerPayables,
  ledgerRows,
  mutate,
  nextNumberPreview,
  stockCard,
  supplierBalances,
  supplyOrders,
  voidBlock,
  type Actor,
  type Database,
  type Values,
} from "@/lib/store";

const today = "2026-12-07";
const owner: Actor = { role: "owner" };
const [saladaeng] = branches;
const base = sampleData(today);
const last = (db: Database) => db.entries.at(-1)!;
const items = inventoryItems(base);
const material = items.find((i) => i.group === "material" && i.code)!;
const ingredient = items.find((i) => i.group === "ingredient" && i.code)!;
const supplier = "แพ็คดี";
const lines = (...rows: Values[]) => JSON.stringify(rows);
const order = (db: Database, values: Values, date = "2026-12-01") =>
  mutate(
    db,
    owner,
    "supplyOrder",
    {
      supplier,
      to: centralPlace,
      lines: lines(
        { item: material.id, qty: "100", price: "2" },
        { item: ingredient.id, qty: "10", price: "50" },
      ),
      ...values,
    },
    "",
    date,
  );
const receive = (db: Database, orderId: string, values: Values, date = today) =>
  mutate(db, owner, "supplyReceive", { orderId, ...values }, "", date);
const credit = (db: Database, days: string) =>
  mutate(
    db,
    owner,
    "config",
    {
      suppliers: JSON.stringify(
        JSON.parse(db.config.suppliers).map((row: Values) =>
          row.name === supplier ? { ...row, creditDays: days } : row,
        ),
      ),
    },
    "",
    "2026-11-01",
  );

describe("supplyOrder", () => {
  it("numbers PS-YYYY-NNNN, stamps each line's code, name and unit, drops qty 0", () => {
    expect(nextNumberPreview(base, "supplyOrder", "2026-12-01")).toBe(
      "PS-2026-0001",
    );
    const d = order(base, {
      lines: lines(
        { item: material.id, qty: "100", price: "2" },
        { item: ingredient.id, qty: "0", price: "50" },
      ),
    });
    const v = last(d).values;
    expect(v.orderNumber).toBe("PS-2026-0001");
    expect(JSON.parse(v.lines)).toEqual([
      {
        item: material.id,
        sku: material.code,
        name: material.name,
        unit: material.unit,
        qty: 100,
        price: 2,
      },
    ]);
    expect(last(order(d, {})).values.orderNumber).toBe("PS-2026-0002");
    expect(supplyOrders(d)[0]).toMatchObject({ status: "ordered", value: 200 });
  });

  it("refuses no line, a negative, a duplicate, an unknown item, no seller or place", () => {
    const one = (row: Values) => order(base, { lines: lines(row) });
    expect(() => one({ item: material.id, qty: "0", price: "1" })).toThrow(
      "ใส่จำนวนอย่างน้อย 1 รายการ",
    );
    expect(() => one({ item: material.id, qty: "-1", price: "1" })).toThrow();
    expect(() => one({ item: material.id, qty: "1", price: "-1" })).toThrow();
    expect(() => one({ item: material.id, qty: "1", price: "" })).toThrow(
      "ใส่ราคาต่อหน่วย",
    );
    expect(() => one({ item: "nope", qty: "1", price: "1" })).toThrow(
      "ไม่พบรายการนี้",
    );
    expect(() =>
      order(base, {
        lines: lines(
          { item: material.id, qty: "1", price: "1" },
          { item: material.id, qty: "2", price: "1" },
        ),
      }),
    ).toThrow("มีรายการซ้ำกัน");
    expect(() => order(base, { supplier: "" })).toThrow("เลือกผู้ขาย");
    expect(() => order(base, { to: "" })).toThrow("เลือกที่ส่งของ");
    // A branch jots none.
    expect(() =>
      mutate(
        base,
        { role: "branch", branch: saladaeng },
        "supplyOrder",
        {
          supplier,
          to: saladaeng,
          lines: lines({ item: material.id, qty: "1", price: "1" }),
        },
        "",
        today,
      ),
    ).toThrow();
  });

  it("a PO to a point is stamped with it", () => {
    const d = order(base, { to: saladaeng });
    expect(last(d).branch).toBe(saladaeng);
    const id = last(d).id;
    const r = receive(d, id, {
      lines: lines(
        { item: material.id, qty: "100" },
        { item: ingredient.id, qty: "10" },
      ),
    });
    expect(last(r).branch).toBe(saladaeng);
    expect(
      itemBalances(r, material.id, today).at[saladaeng] -
        itemBalances(d, material.id, today).at[saladaeng],
    ).toBe(100);
  });
});

describe("supplyReceive", () => {
  const ordered = order(base, {});
  const id = last(ordered).id;
  const full = lines(
    { item: material.id, qty: "100" },
    { item: ingredient.id, qty: "10" },
  );

  it("refuses over the order, a missing qty, all zero, a past expiry, before the PO", () => {
    expect(() =>
      receive(ordered, id, {
        lines: lines(
          { item: material.id, qty: "101" },
          { item: ingredient.id, qty: "10" },
        ),
      }),
    ).toThrow("จำนวนรับต้องไม่เกินที่สั่ง");
    expect(() =>
      receive(ordered, id, {
        lines: lines({ item: material.id, qty: "100" }),
      }),
    ).toThrow("ใส่จำนวนที่รับจริงทุกรายการ");
    expect(() =>
      receive(ordered, id, {
        lines: lines(
          { item: material.id, qty: "0" },
          { item: ingredient.id, qty: "0" },
        ),
      }),
    ).toThrow("ยังไม่ได้รับของเลย");
    expect(() =>
      receive(ordered, id, {
        lines: lines(
          { item: material.id, qty: "100", expiry: today },
          { item: ingredient.id, qty: "10" },
        ),
      }),
    ).toThrow("ใส่วันหมดอายุที่ยังไม่ถึง");
    expect(() => receive(ordered, id, { lines: full }, "2026-11-30")).toThrow(
      "วันที่รับต้องไม่ก่อนวันที่สั่ง",
    );
  });

  it("brings the stock in, at the PO's price, and closes the PO", () => {
    const r = receive(ordered, id, {
      lines: lines(
        { item: material.id, qty: "80", expiry: "2027-01-01" },
        { item: ingredient.id, qty: "10" },
      ),
      invoiceNumber: "INV-9",
    });
    const o = supplyOrders(r).find((x) => x.entry.id === id)!;
    expect(o).toMatchObject({ status: "partial", receivedValue: 80 * 2 + 500 });
    expect(o.lines[0]).toMatchObject({ received: 80, expiry: "2027-01-01" });
    const before = itemBalances(ordered, material.id, today).at[centralPlace];
    expect(itemBalances(r, material.id, today).at[centralPlace]).toBe(
      before + 80,
    );
    const card = stockCard(r, material.id, centralPlace, "9999-12-31");
    expect(card.rows.at(-1)).toMatchObject({ type: stockTypes.po, qty: 80 });
    // The only purchase of the ingredient: its cost is the PO's price.
    if (unitCost(ordered, ingredient.id) === null)
      expect(unitCost(r, ingredient.id)).toBe(50);
    // One receipt: a second is refused, so is a cancel or a delete of the PO.
    expect(() => receive(r, id, { lines: full })).toThrow(
      "ใบสั่งซื้อนี้รับของแล้ว",
    );
    const po = r.entries.find((e) => e.id === id)!;
    expect(editBlock(r, po, owner)).toBeTruthy();
    expect(voidBlock(r, po, owner)).toBeTruthy();
    // Deleting the receipt opens the PO again.
    const undone = mutate(
      r,
      owner,
      "void",
      { targetId: last(r).id },
      "",
      today,
    );
    expect(supplyOrders(undone).find((x) => x.entry.id === id)?.status).toBe(
      "ordered",
    );
    // Received again: the deleted receipt cannot come back on top of it.
    const again = receive(undone, id, { lines: full });
    expect(voidBlock(again, last(undone), owner)).toBe(
      "ใบสั่งซื้อนี้รับของแล้ว ลบการรับของใหม่ก่อน",
    );
  });

  it("a point that has ended takes no receipt", () => {
    const listed = JSON.parse(base.config.projects);
    const pt = listed
      .flatMap((p: { points: Values[] }) => p.points)
      .find((p: Values) => p.to && p.to < today);
    expect(pt).toBeTruthy();
    const at = mutate(
      base,
      owner,
      "supplyOrder",
      {
        supplier,
        to: pt.id,
        lines: lines({ item: material.id, qty: "1", price: "1" }),
      },
      "",
      pt.to,
    );
    const after = new Date(Date.parse(pt.to) + 86400000)
      .toISOString()
      .slice(0, 10);
    expect(() =>
      receive(
        at,
        last(at).id,
        { lines: lines({ item: material.id, qty: "1" }) },
        after,
      ),
    ).toThrow("จุดขายนี้จบแล้ว");
  });

  it("a cancelled PO takes no receipt and brings nothing", () => {
    const c = mutate(
      ordered,
      owner,
      "entryEdit",
      { targetId: id, values: JSON.stringify({ cancelled: "1" }) },
      "",
      today,
    );
    expect(supplyOrders(c).find((x) => x.entry.id === id)?.status).toBe(
      "cancelled",
    );
    expect(() => receive(c, id, { lines: full })).toThrow(
      "ใบสั่งซื้อนี้ยกเลิกแล้ว",
    );
  });
});

describe("supply PO payable", () => {
  it("is owed from the receipt, due after the seller's credit days, paid oldest first", () => {
    const withCredit = credit(base, "30");
    const d = order(withCredit, {});
    const id = last(d).id;
    const r = receive(d, id, {
      lines: lines(
        { item: material.id, qty: "100" },
        { item: ingredient.id, qty: "10" },
      ),
    });
    const owed = ledgerPayables(ledgerRows(r)).find((p) => p.id === id)!;
    expect(owed).toMatchObject({
      to: supplier,
      amount: 700,
      due: "2027-01-06",
      label: "PS-2026-0001",
    });
    // The row holds no SKU: the goods' cost is the receipt's, never counted twice.
    expect(ledgerRows(r).find((row) => row.id === id)).toMatchObject({
      origin: "po",
      sku: "",
      qty: null,
    });
    expect(
      supplierBalances(r).find((s) => s.supplier === supplier),
    ).toMatchObject({ billed: 700, left: 700 });
    const paid = mutate(
      r,
      owner,
      "pay",
      { supplier, amount: "300", category: "packaging", source: "transfer" },
      "",
      today,
    );
    expect(
      ledgerPayables(ledgerRows(paid)).find((p) => p.id === id)?.amount,
    ).toBe(400);
    expect(
      supplierBalances(paid).find((s) => s.supplier === supplier)?.left,
    ).toBe(400);
  });

  it("refuses credit days that are not whole days 0–365", () => {
    expect(() => credit(base, "1.5")).toThrow("เครดิต");
    expect(() => credit(base, "400")).toThrow("เครดิต");
    expect(credit(base, "").config.suppliers).toBeTruthy();
  });
});
