import { filled } from "../fixtures/ledger";
import { describe, expect, it } from "vitest";
import {
  archivedLots,
  boxCost,
  branchSalesSummary,
  cashBetween,
  channelPrice,
  branchItem,
  entries,
  giftBoxes,
  kindsForPage,
  legacySale,
  ledgerRows,
  ledgerBook,
  ledgerPayables,
  deleteLot,
  logRows,
  ledgerSummary,
  projectAssets,
  receivables,
  shopProject,
  liveEntries,
  lotInfo,
  missingKeys,
  meatTypeOf,
  meatTypes,
  ingredientList,
  materialList,
  meatStock,
  monthPl,
  payCategories,
  plBetween,
  mutate,
  netSalesByBranch,
  poInfo,
  productCosts,
  pieceUnit,
  products,
  purchaseLots,
  saleDue,
  saleMoney,
  salePreview,
  salesChannels,
  seed as currentSeed,
  sheetNote,
  shipments,
  sheetItems,
  skuCatalogue,
  skuFor,
  stockLines,
  supplierBalances,
  suppliers,
  todoOpens,
  todos,
  visibleEntries,
  visibleNotes,
  wasteWeek,
  live,
  moveConfigRow,
  restoreConfigRow,
  type Actor,
  type Database,
  type Entry,
  type NoteKind,
  type Values,
  receiptLines,
  receiptTotals,
} from "@/lib/store";
import { nextSku } from "@/lib/store/ledger";
import { defaults, fields } from "@/lib/forms";
import { navFor } from "@/lib/nav";
import { purchaseOrderRows } from "@/components/organisms/shared/documentRows";
import {
  fieldLabel,
  fieldText,
  noteLine,
} from "@/components/organisms/shared/noteText";
import { scopeDatabase } from "@/lib/role-scope";
import { sampleData } from "@/lib/store/demo";
import { outflows } from "@/lib/store/derived";

// Smoke checks of the domain on the approved sample. The figures do not depend on the date.
const day = "2026-09-09";
// These scenarios describe the pre-split ledger; new cooked behavior has its own suite.
const seed: Database = {
  ...currentSeed,
  config: {
    ...currentSeed.config,
    meatTypes: '[{"id":"meat","code":"RM-0001","name":"เนื้อ"}]',
    boxRecipe: "[]",
  },
};
const db = sampleData(day);
const owner: Actor = { role: "owner" };
const saladaeng: Actor = { role: "branch", branch: "ศาลาแดง" };
const minburi: Actor = { role: "branch", branch: "มีนบุรี" };
const last = (d: Database) => d.entries.at(-1)!;
/** `d` with its last entry, a transfer, as saved before 2026-12-08 with 「รอสาขายืนยันรับ」. */
// A move saved before 2026-12-12 has no `receipt` (T10): it arrived on its own date.
const oldConfirm = (d: Database): Database => ({
  ...d,
  entries: d.entries.map((e, i, all) => {
    if (i !== all.length - 1) return e;
    const values: Values = { ...e.values, receive: "confirm" };
    delete values.receipt;
    delete values.transferNumber;
    return { ...e, values };
  }),
});
/** T10: every move still waiting for a branch's receipt, received whole on its own date (the
 *  Owner for the branch). */
const receiveAll = (d: Database): Database =>
  entries(d, "transfer")
    .filter(
      (e) =>
        e.values.receipt === "1" &&
        !entries(d, "transferReceive").some(
          (r) => r.values.transferId === e.id,
        ),
    )
    .reduce(
      (db, e) =>
        mutate(
          db,
          { role: "branch", branch: e.values.to, actor: "owner" },
          "transferReceive",
          { transferId: e.id, receiver: "ผู้รับ" },
          "",
          e.date,
        ),
      d,
    );
// Financial fixtures register their master data through Product before recording a note.
const registeredItems = (
  db: Database,
  values: Values,
  date: string,
): Database => {
  let d = db;
  const name = values.item?.trim();
  const save = (input: Values) => {
    d = mutate(d, owner, "config", input, "", date);
  };
  for (const name of [values.vendor, values.supplier].filter(Boolean)) {
    const rows = suppliers(d.config);
    if (!rows.some((row) => row.name === name))
      save({
        suppliers: JSON.stringify([
          ...rows,
          { id: `sup-test-${rows.length}`, name },
        ]),
      });
  }
  if (!name) return d;
  if (values.itemType === "วัตถุดิบ") {
    const rows = ingredientList(d.config);
    if (!rows.some((row) => row.name.toLowerCase() === name.toLowerCase()))
      save({
        ingredientList: JSON.stringify([
          ...rows,
          { id: `ing-test-${rows.length}`, name, unit: "ชิ้น" },
        ]),
      });
  } else if (values.itemType === "วัสดุบรรจุภัณฑ์") {
    const rows = materialList(d);
    if (!rows.some((row) => row.name.toLowerCase() === name.toLowerCase()))
      save({
        materialList: JSON.stringify([
          ...rows,
          { id: `material-test-${rows.length}`, name, unit: "ชิ้น" },
        ]),
      });
  } else if (
    !skuCatalogue(d).some(
      (row) => row.name.toLowerCase() === name.toLowerCase(),
    )
  ) {
    save({
      skuNames: JSON.stringify([
        ...skuCatalogue(d).filter((row) => !row.material && !row.ingredient),
        { sku: "", name },
      ]),
    });
  }
  return d;
};
// Historical list notes stay readable; current branches no longer create these entries.
const historicalMaterial = (
  db: Database,
  by: Actor,
  values: Values,
): Database => {
  const had = materialList(db).find((row) => row.id === values.id);
  return {
    ...db,
    entries: [
      ...db.entries,
      {
        id: `old-stock-item-${db.entries.length}`,
        at: `${day}T00:00:00Z`,
        kind: "stockItem",
        role: by.role,
        branch: by.branch || "",
        lotId: "",
        date: day,
        values: {
          ...values,
          id: values.id || `old-material-${db.entries.length}`,
          sku: had?.code || nextSku(db, "ITM"),
          name: values.name.trim(),
        },
      },
    ],
  };
};
// Imported historical notes bypass today's cooked-only creation boundary.
const historicalReceive = (d: Database, meatType: string): Database => ({
  ...d,
  entries: [
    ...d.entries,
    {
      id: `legacy-receive-${d.entries.length}`,
      kind: "receive",
      role: "branch",
      branch: "มีนบุรี",
      lotId: "",
      date: day,
      at: `${day}T00:00:00Z`,
      values: { kg: "5", meatType },
    },
  ],
});

describe("sample: Lots", () => {
  const [lot1, lot2] = shipments(db).map((lot) => lotInfo(db, lot.id));

  it("costs the complete Lot", () => {
    expect(lot1).toMatchObject({
      sentKg: 200,
      backKg: 104,
      yield: 0.52,
      meatCost: 140000,
      fee: 24000,
      shippingFee: 6000,
      centralKg: 14,
      complete: true,
    });
    // (140000 + 24000 + 6000) / 104
    expect(lot1.costPerKg).toBeCloseTo(1634.62, 2);
    expect(lot1.meatPerBox).toBeCloseTo(196.15, 2);
    expect(lot1.costPerBox).toBeCloseTo(221.15, 2);
  });

  it("counts what is yellow on the others", () => {
    expect(lot2.missing).toEqual(["smoked", "return", "smokingInvoice"]);
    expect(lot2.unlinked).toBeUndefined();
    expect(lot2.yellow).toBe(3);
    expect(lot2.costPerBox).toBeNull();
  });

  it("knows what each PO still holds", () => {
    const [po1, po2] = purchaseLots(db).map((lot) => poInfo(db, lot.id));
    // Waste is part of the meat kg: 220 − 20 − 200 sent, 150 − 15 − 100 sent.
    expect(po1.heldKg).toBe(0);
    expect(po2.heldKg).toBe(35);
  });
});

it("sample: balance per supplier", () => {
  expect(supplierBalances(db)).toEqual([
    { supplier: "Foodiva", billed: 140000, paid: 70000, left: 70000 },
    { supplier: "Chef House", billed: 24000, paid: 24000, left: 0 },
    { supplier: "โรงพิมพ์กล่อง", billed: 149400, paid: 103750, left: 45650 },
  ]);
});

describe("mutate", () => {
  const pay = (by: Actor, values: Record<string, string>, date = day) =>
    mutate(db, by, "pay", values, "", date);

  it("refuses a negative number, a future date and what an account may not jot", () => {
    expect(() => pay(owner, { category: "other", amount: "-5" })).toThrow(
      "ยอดจ่าย: ใส่เป็นตัวเลข 0 ขึ้นไป",
    );
    expect(() =>
      pay(owner, { category: "other", amount: "5" }, "2999-01-01"),
    ).toThrow("วันที่อยู่ในอนาคต เลือกวันนี้หรือวันก่อนหน้า");
    const forbidden = "บัญชีนี้ไม่มีสิทธิ์จดรายการนี้";
    expect(() =>
      mutate(db, owner, "sale", { branch: "ศาลาแดง", boxes: "1" }, "", day),
    ).toThrow(forbidden);
    expect(() => pay(saladaeng, { category: "meat", amount: "1" })).toThrow(
      forbidden,
    );
    // Packing List and Foodiva's freezer are retired (2026-10-20) too.
    for (const kind of [
      "closeDay",
      "packingList",
      "foodivaReturnReceive",
    ] as const)
      expect(() => mutate(db, owner, kind, {}, "", day)).toThrow(
        "รายการชนิดนี้เลิกใช้แล้ว",
      );
    // V2-RUL-01: what is not a plain number, and a day that is not on the calendar.
    for (const amount of ["abc", "1e3", "0x10", "1,000"])
      expect(() => pay(owner, { category: "other", amount })).toThrow(
        "ใส่เป็นตัวเลข 0 ขึ้นไป",
      );
    for (const date of ["", "2026-02-31", "09/09/2026", "2019-12-31"])
      expect(() =>
        pay(owner, { category: "other", amount: "5" }, date),
      ).toThrow("เลือกวันที่");
    // V2-RUL-04: any earlier day is taken.
    expect(
      last(pay(owner, { category: "other", amount: "5" }, "2020-01-01")).date,
    ).toBe("2020-01-01");
  });

  it("V2-ACC: what each account may jot and change", () => {
    const forbidden = "บัญชีนี้ไม่มีสิทธิ์จดรายการนี้";
    const jot = (by: Actor, kind: NoteKind, values: Record<string, string>) =>
      last(mutate(db, by, kind, values, "", day));
    // V2-ACC-02: the Owner pays payroll as a ค่าแรง expense; a new payroll pay is refused.
    expect(
      jot(owner, "expense", {
        source: "transfer",
        itemType: "ค่าแรง",
        item: "x",
        amount: "1",
        status: "paid",
        purpose: "company",
        warehouse: "central",
      }).values,
    ).toMatchObject({ itemType: "ค่าแรง", item: "x" });
    expect(() =>
      jot(owner, "pay", { category: "payroll", amount: "1", employee: "x" }),
    ).toThrow(forbidden);
    // V2-ACC-03, 04: a branch's kinds are the branch's alone, the Owner jots none for it.
    for (const [kind, values] of [
      ["sale", { "qty.box.lineMan": "1", lineMan: "350" }],
      ["receive", { kg: "1" }],
      ["influencerBox", { influencer: "x", boxes: "1" }],
      ["daily", { sheet: "meat", "used.meat": "1" }],
    ] as const) {
      expect(() => jot(owner, kind, { ...values, branch: "มีนบุรี" })).toThrow(
        forbidden,
      );
      expect(jot(minburi, kind, values)).toMatchObject({
        role: "branch",
        branch: "มีนบุรี",
      });
    }
    // The counts are retired: nobody jots one any more.
    for (const kind of ["meatCount", "materials"] as const)
      expect(() => mutate(db, minburi, kind, { kg: "1" }, "", day)).toThrow(
        "รายการชนิดนี้เลิกใช้แล้ว",
      );
    // V2-ACC-07, 08: a branch pays in four categories, into its own branch; nothing of the centre.
    for (const category of ["ingredient", "packaging", "transport", "other"])
      expect(
        jot(saladaeng, "pay", { category, amount: "1", branch: "มีนบุรี" }),
      ).toMatchObject({ role: "branch", branch: "ศาลาแดง" });
    for (const category of ["smoke", "payroll", "rent", "marketing", "capex"])
      expect(() => jot(saladaeng, "pay", { category, amount: "1" })).toThrow(
        forbidden,
      );
    for (const kind of [
      "purchase",
      "smokeOrder",
      "smoked",
      "cmReceive",
    ] as const)
      expect(() => jot(saladaeng, kind, {})).toThrow(forbidden);
    expect(() =>
      mutate(db, saladaeng, "config", { boxPrice: "1" }, "", day),
    ).toThrow(forbidden);
    // Changes: a branch none of the centre's.
    const pays = entries(db, "pay");
    const transport = pays.find((e) => e.values.category === "transport")!;
    const edit = (by: Actor, targetId: string, values = '{"amount":"9"}') =>
      mutate(db, by, "entryEdit", { targetId, values }, "", day);
    expect(() => edit(saladaeng, transport.id)).toThrow(
      "แก้ไขได้เฉพาะรายการของบัญชีนี้",
    );
    expect(() =>
      mutate(db, saladaeng, "void", { targetId: transport.id }, "", day),
    ).toThrow("ลบได้เฉพาะรายการของบัญชีนี้");
    // No payment moves into or out of payroll (no new payroll pay is jotted at all).
    const capex = pays.find((e) => e.values.category === "capex")!;
    expect(() => edit(owner, capex.id, '{"category":"payroll"}')).toThrow(
      forbidden,
    );
    // An older payroll payment (jotted before ค่าแรง moved to the expense form) keeps its category.
    const withPayroll: Database = {
      ...db,
      entries: [
        ...db.entries,
        {
          id: "old-payroll",
          kind: "pay",
          role: "owner",
          lotId: "",
          branch: "",
          date: day,
          at: `${day}T12:00:00.000Z`,
          values: { category: "payroll", amount: "1", employee: "x" },
        },
      ],
    };
    expect(() =>
      mutate(
        withPayroll,
        owner,
        "entryEdit",
        { targetId: "old-payroll", values: '{"category":"other"}' },
        "",
        day,
      ),
    ).toThrow("แก้หมวดค่าแรงไม่ได้ ให้ลบแล้วจดใหม่");
  });

  it("saves an empty core field and lists it in missing", () => {
    const saved = last(
      mutate(db, owner, "purchase", { supplier: "Foodiva" }, "", day),
    );
    expect(saved.values).toMatchObject({
      orderedKg: "",
      price: "",
      missing: "orderedKg,price",
    });
  });

  it("stamps a branch's note with its own branch, never the input's", () => {
    const own = last(
      mutate(
        db,
        saladaeng,
        "daily",
        { sheet: "meat", "used.meat": "5", branch: "มีนบุรี" },
        "",
        day,
      ),
    );
    expect(own).toMatchObject({ role: "branch", branch: "ศาลาแดง" });
    expect(own.actor).toBeUndefined();
  });

  it("a payment with a quantity goes into the branch's stock", () => {
    const before = branchItem(db, "มีนบุรี", "m1", day);
    const paid = pay(owner, {
      category: "packaging",
      amount: "100",
      item: "m1",
      qty: "50",
      branch: "มีนบุรี",
    });
    expect(last(paid)).toMatchObject({ role: "owner", branch: "มีนบุรี" });
    expect(branchItem(paid, "มีนบุรี", "m1", day)).toMatchObject({
      opening: before.opening,
      autoReceived: 50,
      remaining: before.remaining + 50,
    });
    // Not a stock category: the item, the quantity and the branch are not saved.
    const other = last(
      pay(owner, { category: "other", amount: "1", item: "m1", qty: "5" }),
    );
    expect(other.branch).toBe("");
    expect(other.values.qty).toBeUndefined();
  });

  it("edits, deletes and undoes", () => {
    // A sale with LINE MAN's report left empty: the edit fills it and clears `missing`.
    const jotted = mutate(
      db,
      saladaeng,
      "sale",
      { "qty.box.lineMan": "5" },
      "",
      day,
    );
    const sale = last(jotted);
    expect(sale.values.missing).toBe("lineMan");
    const edited = mutate(
      jotted,
      saladaeng,
      "entryEdit",
      { targetId: sale.id, values: JSON.stringify({ lineMan: "9000" }) },
      "",
      day,
    );
    expect(last(edited).values).toMatchObject({
      "to.lineMan": "9000",
      "to.missing": "",
      targetKind: "sale",
    });
    const live = (d: Database) =>
      entries(d, "sale").find((e) => e.id === sale.id);
    expect(live(edited)?.values).toMatchObject({
      lineMan: "9000",
      missing: "",
    });
    const undone = mutate(
      edited,
      saladaeng,
      "void",
      { targetId: last(edited).id },
      "",
      day,
    );
    expect(live(undone)?.values.missing).toBe(sale.values.missing);

    // A receipt deleted takes back what it brought; put back, it brings it again.
    const meat = (d: Database) => branchItem(d, "ศาลาแดง", "meat", day).opening;
    const before = meat(db);
    const count = entries(db, "receive").find((e) => e.branch === "ศาลาแดง")!;
    const deleted = mutate(
      db,
      saladaeng,
      "void",
      { targetId: count.id, reason: "จดซ้ำ" },
      "",
      day,
    );
    expect(meat(deleted)).toBeCloseTo(before - Number(count.values.kg), 10);
    const back = mutate(
      deleted,
      saladaeng,
      "void",
      { targetId: last(deleted).id },
      "",
      day,
    );
    expect(meat(back)).toBe(before);
    // Another branch's entry.
    expect(() =>
      mutate(db, minburi, "void", { targetId: count.id }, "", day),
    ).toThrow();
    // 2026-11-29: the Owner edits, deletes and undoes a branch's note too; the note keeps its
    // role and branch, and the branch reads the Owner's change.
    const fixed = mutate(
      db,
      owner,
      "entryEdit",
      { targetId: count.id, values: '{"kg":"1"}', reason: "แก้" },
      "",
      day,
    );
    expect(
      entries(fixed, "receive").find((e) => e.id === count.id),
    ).toMatchObject({
      role: "branch",
      branch: "ศาลาแดง",
      values: { kg: "1" },
    });
    expect(
      visibleEntries(fixed, saladaeng).some((e) => e.id === last(fixed).id),
    ).toBe(true);
    expect(
      meat(
        mutate(
          db,
          owner,
          "void",
          { targetId: count.id, reason: "ลบ" },
          "",
          day,
        ),
      ),
    ).not.toBe(before);
    // The branch's own delete and edit the Owner undoes; the branch does not undo the Owner's.
    expect(
      meat(
        mutate(deleted, owner, "void", { targetId: last(deleted).id }, "", day),
      ),
    ).toBe(before);
    mutate(edited, owner, "void", { targetId: last(edited).id }, "", day);
    expect(() =>
      mutate(fixed, saladaeng, "void", { targetId: last(fixed).id }, "", day),
    ).toThrow("ลบได้เฉพาะรายการของบัญชีนี้");
    // A branch that edits again after the Owner: the later edit wins, as any two edits.
    const again = mutate(
      fixed,
      saladaeng,
      "entryEdit",
      { targetId: count.id, values: '{"kg":"2"}', reason: "แก้" },
      "",
      day,
    );
    expect(
      entries(again, "receive").find((e) => e.id === count.id)?.values.kg,
    ).toBe("2");
  });

  it("a refused list setting says what is wrong", () => {
    const channels = (...more: object[]) =>
      mutate(
        db,
        owner,
        "config",
        {
          salesChannels: JSON.stringify([
            { key: "lineMan", name: "LINE MAN", gp: "10" },
            ...more,
          ]),
        },
        "",
        day,
      );
    expect(() => channels({ key: "sales.a", name: " ", gp: "5" })).toThrow(
      "ช่องทางขาย: มีแถวที่ยังไม่ได้ใส่ชื่อ",
    );
    expect(() =>
      channels({ key: "sales.a", name: "LINE MAN", gp: "5" }),
    ).toThrow("ช่องทางขาย: 「LINE MAN」มีรายการนี้อยู่แล้ว");
    expect(() => channels({ key: "sales.a", name: "Grab", gp: "" })).toThrow(
      "ช่องทางขาย: ยังไม่ได้ใส่ GP % ของ「Grab」",
    );
    expect(() => channels({ key: "sales.a", name: "Grab", gp: "-1" })).toThrow(
      "ช่องทางขาย: GP % ของ「Grab」ใส่เป็นตัวเลข 0 ขึ้นไป",
    );
    expect(() =>
      mutate(db, owner, "config", { boxPrice: "x" }, "", day),
    ).toThrow("ราคากล่อง: ใส่เป็นตัวเลข 0 ขึ้นไป");
    // The key of the old books' money is no channel's.
    expect(() =>
      channels({ key: legacySale.key, name: "Grab", gp: "0" }),
    ).toThrow("ช่องทางขาย: อ่านรายการไม่ได้");
    expect(
      salesChannels(channels({ key: "sales.a", name: "Grab", gp: "0" }).config),
    ).toHaveLength(2);
  });

  it("deleting a PO leaves its Lot unlinked, and putting it back links it again", () => {
    const [po1] = purchaseLots(db);
    const [lot1] = shipments(db);
    const purchase = entries(db, "purchase", po1.id)[0];
    const deleted = mutate(
      db,
      owner,
      "void",
      { targetId: purchase.id },
      "",
      day,
    );
    expect(purchaseLots(deleted).map((lot) => lot.id)).not.toContain(po1.id);
    expect(lotInfo(deleted, lot1.id)).toMatchObject({
      linked: false,
      yellow: 1,
    });
    const back = mutate(
      deleted,
      owner,
      "void",
      { targetId: last(deleted).id },
      "",
      day,
    );
    expect(lotInfo(back, lot1.id).complete).toBe(true);
  });
});

it("todos: what each account still has to jot", () => {
  const texts = (by: Actor) => todos(db, by, day).map((todo) => todo.text);
  expect(texts(owner)).toEqual(
    expect.arrayContaining([
      "ศาลาแดง: ยอดขาย วันนี้",
      "SO-2026-0002 รอบ TR-2026-0002: ยังไม่ได้จด น้ำหนักหลังรมควัน",
      "เนื้อรอรับ PO-2026-0002 15 กก.",
    ]),
  );
  // V2-PAY-04: the sample's rent is dated the month before.
  expect(texts(owner)).toContain("ค่าเช่า/น้ำไฟ ของกันยายน 2569");
  const branch = texts(saladaeng);
  expect(branch).toContain("ยอดขาย วันนี้");
  expect(branch.join()).not.toMatch(/SO-|PO-|มีนบุรี|ศาลาแดง|ค่าเช่า/);
  // มีนบุรี: no note today, and closed two days before (jotted as not selling): no sale is due. Its
  // sheet of the day before has a waste with no reason, no longer asked for (2026-11-25). A
  // sheet not saved today is no line.
  expect(texts(minburi)).toEqual([]);
  // The Owner may not change a branch's note: its gaps are on the branch's bell alone.
  expect(texts(owner).join()).not.toMatch(/ยังไม่ได้จด \d+ ช่อง/);
  expect(texts(owner).join()).not.toMatch(/มีนบุรี: ยอดขาย|ยังไม่ได้บันทึก/);
  // A sale is due only for a day the branch jotted something else on: nothing jotted in the
  // last 7 days is nothing to do, and the Owner's own notes are no trace of a branch.
  const sales = (from: Database, by: Actor = saladaeng) =>
    todos(from, by, day)
      .map((todo) => todo.text)
      .filter((text) => /ยอดขาย/.test(text));
  expect(todos(seed, saladaeng, day)).toEqual([]);
  const paid = mutate(
    seed,
    owner,
    "pay",
    { category: "ingredient", amount: "100", branch: "ศาลาแดง" },
    "",
    day,
  );
  expect(sales(paid, owner)).toEqual([]);
  // The day's sheet saved is a trace: that day's sale is due, for the branch and the Owner,
  // and for no other day or branch.
  const open = mutate(
    seed,
    saladaeng,
    "daily",
    { sheet: "meat", reporter: "ฝน" },
    "",
    "2026-09-07",
  );
  expect(saleDue(open, "ศาลาแดง", "2026-09-07")).toBe(true);
  expect(saleDue(open, "ศาลาแดง", day)).toBe(false);
  expect(saleDue(open, "มีนบุรี", "2026-09-07")).toBe(false);
  expect(sales(open)).toEqual(["ยอดขาย 7 ก.ย."]);
  expect(sales(open, owner)).toEqual(["ศาลาแดง: ยอดขาย 7 ก.ย."]);
  expect(sales(open, minburi)).toEqual([]);
  // The sale jotted, or the trace deleted, takes the line away.
  const sold = mutate(
    open,
    saladaeng,
    "sale",
    { "qty.box.lineMan": "20", lineMan: "7000" },
    "",
    "2026-09-07",
  );
  expect(saleDue(sold, "ศาลาแดง", "2026-09-07")).toBe(false);
  // The day's total is no longer asked for (2026-11-25): pieces and their report lack nothing.
  expect(sales(sold)).toEqual([]);
  const closed = mutate(
    open,
    saladaeng,
    "void",
    { targetId: last(open).id, reason: "จดผิดวัน" },
    "",
    day,
  );
  expect(saleDue(closed, "ศาลาแดง", "2026-09-07")).toBe(false);
  // The delete is dated today and is no note of today.
  expect(todos(closed, saladaeng, day)).toEqual([]);
  // A note with a core field empty is a line that opens its edit, on the branch's bell only.
  const gap = mutate(
    db,
    saladaeng,
    "sale",
    { "qty.box.lineMan": "1" },
    "",
    day,
  );
  expect(
    todos(gap, saladaeng, day).find((todo) => todo.editId === last(gap).id),
  ).toMatchObject({ text: expect.stringMatching(/ยังไม่ได้จด 1 ช่อง$/) });
  expect(
    todos(gap, owner, day).some((todo) => todo.editId === last(gap).id),
  ).toBe(false);
  // A branch's line opens its form; for the Owner the same line is a status and opens nothing.
  const line = (by: Actor, text: string) =>
    todos(db, by, day).find((todo) => todo.text === text)!;
  expect(line(saladaeng, "ยอดขาย วันนี้")).toMatchObject({
    kind: "sale",
    date: day,
  });
  expect(todoOpens(line(owner, "ศาลาแดง: ยอดขาย วันนี้"))).toBe(false);
  expect(
    todos(db, owner, day)
      .filter((todo) => todo.text.endsWith("ยังไม่ได้จด 1 ช่อง"))
      .some(todoOpens),
  ).toBe(false);
});

it("kindsForPage: the jot buttons of each page, per account", () => {
  // A branch: its Stock and its Inventory, with `pay` on both (it has no Finance), and its
  // Sales, the Owner's of which offers nothing.
  expect(kindsForPage(saladaeng, "meatStock")).toEqual([
    "receive",
    "pay",
    "workDay",
  ]);
  // 2026-12-13: a gift is a line of the sale; the gift note is on no page.
  expect(kindsForPage(saladaeng, "sales")).toEqual(["sale"]);
  expect(kindsForPage(owner, "sales")).toEqual([]);
  expect(navFor(saladaeng)).toEqual(["sales", "meatStock", "projectLog"]);
  // The receipt of a transfer is on no page's buttons; nor are the daily sheet and a list
  // item, which the sheet on the page saves.
  expect(kindsForPage(saladaeng, "stock")).toEqual(["pay"]);
  expect(kindsForPage(owner, "meatStock")).toEqual([]);
  // Inventory: stock moves between the warehouses.
  expect(kindsForPage(owner, "stock")).toEqual(["transfer"]);
  expect(kindsForPage(owner, "finance")).toEqual(["pay"]);
  expect(kindsForPage(owner, "paragonFinance")).toEqual([]);
  expect(kindsForPage(owner, "accounting")).toEqual(["expense", "income"]);
  expect(kindsForPage(owner, "lots")).toHaveLength(11);
  // Daily Log is for looking: no account jots from it.
  for (const by of [owner, saladaeng])
    for (const page of ["log", "projectLog"])
      expect(kindsForPage(by, page)).toEqual([]);
});

it("edit, undo, delete and put back: one kind of each group", () => {
  const cases: [NoteKind, string, string, Actor][] = [
    ["smoked", "smokedKg", "100", owner], // Lot
    ["pay", "amount", "999", owner], // เงิน
    ["cmReceive", "receivedKg", "198", owner], // จดเพิ่มได้
    ["receive", "kg", "41", saladaeng], // สาขา
  ];
  for (const [kind, key, value, by] of cases) {
    // The centre's accounts change the centre's notes only (a branch's `pay` is the branch's).
    const target = visibleNotes(db, by).find(
      (e) => e.kind === kind && e.role === by.role,
    )!;
    const now = (d: Database) =>
      liveEntries(d).find((e) => e.id === target.id)?.values[key];
    const undo = (d: Database) =>
      mutate(d, by, "void", { targetId: last(d).id }, "", day);
    const edited = mutate(
      db,
      by,
      "entryEdit",
      { targetId: target.id, values: JSON.stringify({ [key]: value }) },
      "",
      day,
    );
    expect(now(edited), kind).toBe(value);
    const unedited = undo(edited);
    expect(now(unedited), kind).toBe(target.values[key]);
    const deleted = mutate(
      unedited,
      by,
      "void",
      { targetId: target.id },
      "",
      day,
    );
    expect(now(deleted), kind).toBeUndefined();
    const back = undo(deleted);
    expect(now(back), kind).toBe(target.values[key]);
    // An undo is not undone, and a deleted entry is not edited.
    expect(() => undo(back)).toThrow(
      "รายการนี้ย้อนกลับไม่ได้ ให้แก้ไขหรือลบใหม่แทน",
    );
    expect(() =>
      mutate(
        deleted,
        by,
        "entryEdit",
        { targetId: target.id, values: "{}" },
        "",
        day,
      ),
    ).toThrow("รายการนี้ถูกลบแล้ว");
  }
  // The figures follow: the edited weight is the Lot's yield, and an edit can re-date a note.
  const [lot1] = shipments(db);
  const smoked = entries(db, "smoked", lot1.id)[0];
  const moved = mutate(
    db,
    owner,
    "entryEdit",
    {
      targetId: smoked.id,
      values: '{"smokedKg":"100"}',
      toDate: "2026-08-01",
    },
    "",
    day,
  );
  expect(lotInfo(moved, lot1.id).yield).toBe(0.5);
  expect(entries(moved, "smoked", lot1.id)[0].date).toBe("2026-08-01");
});

it("visibleEntries and visibleNotes: what each account sees of the log", () => {
  // The log holds an Owner's correction of a branch's sale from before a branch's notes
  // became the branch's alone: it still applies. The Owner deletes a payroll payment (a ค่าแรง
  // expense) and a transport payment.
  const sale = entries(db, "sale", undefined, "ศาลาแดง").at(-1)!;
  const pays = entries(db, "pay");
  const payroll = entries(db, "expense").find(
    (e) => e.values.itemType === "ค่าแรง",
  )!;
  const transport = pays.find((e) => e.values.category === "transport")!;
  const saleEdit = "old-owner-edit";
  let changed: Database = {
    ...db,
    entries: [
      ...db.entries,
      {
        id: saleEdit,
        kind: "entryEdit",
        role: "owner",
        lotId: "",
        branch: "",
        date: day,
        at: `${day}T12:00:00.000Z`,
        values: {
          targetId: sale.id,
          targetKind: "sale",
          targetRole: "branch",
          targetBranch: "ศาลาแดง",
          "to.boxes": "1",
        },
      },
    ],
  };
  // The Owner's old edit of a branch's sale it may undo now (2026-11-29).
  mutate(changed, owner, "void", { targetId: saleEdit }, "", day);
  changed = mutate(changed, owner, "void", { targetId: payroll.id }, "", day);
  changed = mutate(changed, owner, "void", { targetId: transport.id }, "", day);
  const transportVoid = last(changed).id;
  const ids = (by: Actor) => visibleEntries(changed, by).map((e) => e.id);

  expect(visibleEntries(changed, owner)).toBe(changed.entries);
  // V2-ACC-05..07: a branch sees what is stamped with it and the changes to that, nothing else.
  for (const [by, other] of [
    [saladaeng, "มีนบุรี"],
    [minburi, "ศาลาแดง"],
  ] as const) {
    const seen = visibleEntries(changed, by);
    for (const e of seen.filter((e) => e.kind !== "entryEdit"))
      expect([e.role, e.branch]).toEqual(["branch", by.branch]);
    expect(JSON.stringify(seen)).not.toContain(other);
    expect(seen.some((e) => e.id === transportVoid)).toBe(false);
  }
  expect(ids(saladaeng)).toContain(saleEdit);
  expect(ids(minburi)).not.toContain(saleEdit);

  // The Daily Log: live notes only, the edit laid over, newest day first.
  const notes = visibleNotes(changed, saladaeng);
  expect(notes.find((e) => e.id === sale.id)?.values.boxes).toBe("1");
  expect(
    notes.some((e) => ["entryEdit", "void", "config"].includes(e.kind)),
  ).toBe(false);
  const dates = notes.map((e) => e.date);
  expect(dates).toEqual([...dates].sort().reverse());
  expect(visibleNotes(changed, owner).map((e) => e.id)).not.toContain(
    payroll.id,
  );
  // What the Owner paid for the branch (stock only) is not in the branch's log.
  expect(notes.filter((e) => e.kind === "pay")).toHaveLength(1);
});

/* V2-CAL-01..14 on a small log with fixed dates: one PO, one Lot, one branch's week. */
describe("figures (V2-CAL)", () => {
  let d = mutate(
    seed,
    owner,
    "config",
    {
      salesChannels: JSON.stringify([
        { key: "lineMan", name: "LINE MAN", gp: "10" },
        { key: "sales.grab", name: "Grab", gp: "30" },
      ]),
      ingredientList: JSON.stringify([
        { id: "ing-rice", name: "ข้าวเหนียวดิบ", unit: "กก." },
        { id: "ing-chili", name: "น้ำพริก", unit: "หลอด" },
      ]),
    },
    "",
    "2026-08-01",
  );
  const jot = (
    by: Actor,
    kind: NoteKind,
    date: string,
    values: Record<string, string>,
    lotId = "",
  ) => {
    if (kind === "pay")
      d = registeredItems(d, { supplier: values.supplier || "" }, date);
    d = mutate(d, by, kind, values, lotId, date);
    return last(d);
  };
  const paid = (date: string, values: Record<string, string>) =>
    jot(owner, "pay", date, values);
  /** A sale as saved before its lines (2026-12-13): boxes and money typed, laid in by hand. */
  const oldSale = (date: string, values: Record<string, string>) => {
    jot(saladaeng, "sale", date, {});
    d = { ...d, entries: [...d.entries.slice(0, -1), { ...last(d), values }] };
    return last(d);
  };
  paid("2026-08-31", { category: "other", amount: "300" });
  const po = jot(owner, "purchase", "2026-09-01", {
    supplier: "Foodiva",
    orderedKg: "100",
    price: "500",
  }).lotId;
  jot(
    owner,
    "meatInvoice",
    "2026-09-01",
    { invoiceNumber: "F1", netPayable: "50000" },
    po,
  );
  const lot = jot(owner, "smokeOrder", "2026-09-02", { rawKg: "60" }).lotId;
  jot(owner, "dispatch", "2026-09-03", { dispatchKg: "60", poLotId: po }, lot);
  jot(owner, "cmReceive", "2026-09-04", { receivedKg: "60" }, lot);
  jot(owner, "smoked", "2026-09-05", { smokedKg: "30", boxes: "10" }, lot);
  jot(owner, "return", "2026-09-05", { returnKg: "30", shippingFee: "0" }, lot);
  jot(
    owner,
    "smokingInvoice",
    "2026-09-06",
    { netPayable: "6000", invoiceNumber: "X1" },
    lot,
  );
  jot(saladaeng, "receive", "2026-09-07", { kg: "10" }, lot);
  // A branch starts empty: its first chili and materials come in typed on a sheet.
  jot(saladaeng, "daily", "2026-09-07", {
    sheet: "meat",
    "used.meat": "2",
    "received.ing-chili": "50",
    reporter: "ฝน",
  });
  jot(saladaeng, "daily", "2026-09-08", {
    sheet: "materials",
    "received.m1": "50",
    "received.m2": "20",
    reporter: "ฝน",
  });
  jot(saladaeng, "receive", "2026-09-09", { kg: "5" });
  const sale = oldSale("2026-09-10", {
    boxes: "10",
    lineMan: "1000",
    "sales.grab": "500",
    expense: "100",
  });
  const sheet10 = jot(saladaeng, "daily", "2026-09-10", {
    sheet: "meat",
    "used.meat": "1.5",
    "waste.meat": "0.3",
    "reason.meat": "ตกพื้น",
    "used.ing-chili": "4",
    reporter: "ฝน",
  });
  jot(saladaeng, "daily", "2026-09-10", {
    sheet: "materials",
    "used.m1": "10",
    "received.m2": "5",
    "used.m2": "3",
    reporter: "ฝน",
  });
  oldSale("2026-09-11", { boxes: "5" });
  const sheet11 = jot(saladaeng, "daily", "2026-09-11", {
    sheet: "meat",
    "used.meat": "1",
    "used.ing-chili": "2",
    "waste.ing-chili": "2",
    reporter: "ฝน",
  });
  const gift = jot(saladaeng, "influencerBox", "2026-09-12", {
    influencer: "@x",
    boxes: "2",
    shippingFee: "50",
  });
  paid("2026-09-10", { category: "rent", amount: "2000" });
  paid("2026-09-11", { category: "capex", amount: "5000" });
  paid("2026-09-12", {
    category: "meat",
    amount: "20000",
    supplier: "Foodiva",
  });
  paid("2026-09-12", {
    category: "packaging",
    amount: "900",
    item: "m1",
    qty: "100",
    branch: "ศาลาแดง",
    supplier: "โรงพิมพ์",
    fullAmount: "3000",
  });
  jot(saladaeng, "pay", "2026-09-13", {
    category: "ingredient",
    amount: "200",
    item: "ing-chili",
    qty: "10",
  });
  /** `from` with `chiliAddons` laid on the notes of `tubes` (by entry id) by hand: the forms
   *  had a field for tubes sold apart once, and the notes saved then still hold it. */
  const withTubes = (from: Database, tubes: Record<string, string>) => ({
    ...from,
    entries: from.entries.map((e) =>
      tubes[e.id]
        ? { ...e, values: { ...e.values, chiliAddons: tubes[e.id] } }
        : e,
    ),
  });
  const built = withTubes(d, { [sale.id]: "4", [gift.id]: "3" });

  it("CAL-01: GP is each channel's sales × its GP %", () => {
    expect(saleMoney(built.config, sale)).toEqual({ sales: 1500, gp: 250 });
  });

  it("CAL-01: a sale's money is its lines, pieces × the price stamped on the day; an old note's is the money typed", () => {
    const money = (prices: Values) =>
      JSON.stringify([{ id: "box", price: "350", cost: "25", prices }]);
    const priced = mutate(
      built,
      owner,
      "config",
      { productMoney: money({ "sales.grab": "400" }) },
      "",
      "2026-09-01",
    );
    const jotted = last(
      mutate(
        priced,
        saladaeng,
        "sale",
        {
          "qty.box.lineMan": "2",
          "qty.box.sales.grab": "1",
          "gift.box": "1",
          lineMan: "690",
          "sales.grab": "400",
        },
        "",
        day,
      ),
    );
    expect(jotted.values).toMatchObject({
      "price.box.lineMan": "350",
      "price.box.sales.grab": "400",
    });
    // 2 × 350 at 10 % GP and 1 × 400 at 30 %; the gift is no money; the report is a check.
    expect(saleMoney(priced.config, jotted)).toEqual({ sales: 1100, gp: 190 });
    // A later price leaves the day's own.
    const later = mutate(
      priced,
      owner,
      "config",
      { productMoney: money({ "sales.grab": "500" }) },
      "",
      day,
    );
    expect(saleMoney(later.config, jotted)).toEqual({ sales: 1100, gp: 190 });
    // Saved before the lines: typed with the channels, the total wins; the channels still
    // take their GP.
    expect(
      saleMoney(built.config, {
        ...sale,
        values: { ...sale.values, salesTotal: "2000" },
      }),
    ).toEqual({ sales: 2000, gp: 250 });
    // An old note that still lists it reads as jotted.
    expect(missingKeys({ missing: "salesTotal" }, "sale")).toEqual([]);
  });

  it("CAL-01: money from the old books is a sale with no GP, with or without a branch", () => {
    // Nobody jots one (the form has no such field): laid in as the import does.
    const old = (id: string, branch: string, money: string): Entry => ({
      id,
      at: "2026-08-01T10:00:00.000Z",
      kind: "sale",
      role: "branch",
      lotId: "",
      branch,
      date: "2026-08-01",
      values: { boxes: "2", [legacySale.key]: money },
    });
    const none = old("old-none", "", "900");
    const own = old("old-own", "ศาลาแดง", "100");
    const withOld = { ...built, entries: [...built.entries, none, own] };
    expect(saleMoney(built.config, none)).toEqual({ sales: 900, gp: 0 });
    // 2026-10-14: a sale is no money of the P&L (the sales receipts are), only its boxes and
    // its branch's share.
    expect(monthPl(withOld, "2026-08")).toMatchObject({
      sales: 0,
      gp: 0,
      boxes: 4,
      byBranch: { "": 900, ศาลาแดง: 100 },
      byChannel: {},
    });
    expect(monthPl(withOld, "2026-08", "อื่น").byBranch).toEqual({});
    expect(netSalesByBranch(withOld, "2026-08", "2026-08~")).toEqual({
      "": 900,
      ศาลาแดง: 100,
    });
    // The form's `sales.legacy` is dropped from a new note; a branch's edit keeps the money
    // and does not list the channel's as missing.
    const jotted = mutate(
      built,
      saladaeng,
      "sale",
      { boxes: "1", [legacySale.key]: "5" },
      "",
      "2026-08-02",
    );
    expect(last(jotted).values[legacySale.key]).toBeUndefined();
    const edited = mutate(
      withOld,
      saladaeng,
      "entryEdit",
      { targetId: own.id, values: JSON.stringify({ boxes: "3" }) },
      "",
      "2026-08-02",
    );
    expect(
      entries(edited, "sale").find((e) => e.id === own.id)?.values,
    ).toMatchObject({
      boxes: "3",
      [legacySale.key]: "100",
    });
    expect(last(edited).values["to.missing"]).toBeUndefined();
  });

  it("CAL-02: a month's P&L counts payments by their date, capex apart", () => {
    expect(monthPl(built, "2026-09")).toMatchObject({
      sales: 0,
      gp: 0,
      byCategory: {
        meat: 20000,
        packaging: 900,
        ingredient: 200,
        rent: 2000,
        marketing: 50, // V2-PAY-06: the gift's shipping fee
        other: 100, // V2-PAY-06: the sale's branch expense
        capex: 5000,
        payroll: 0,
      },
      opex: 23250,
      profit: -23250,
      capex: 5000,
    });
    expect(monthPl(built, "2026-08")).toMatchObject({
      sales: 0,
      opex: 300,
      profit: -300,
      capex: 0,
    });
    // A year is a prefix as a month is; a span of days counts its two ends.
    expect(monthPl(built, "2026").opex).toBe(23550);
    expect(plBetween(built, sale.date, sale.date)).toMatchObject({
      sales: 0,
      boxes: Number(sale.values.boxes || 0),
    });
    expect(plBetween(built, "2026-09", "2026-08~").sales).toBe(0);
  });

  it("CAL-03..06, 08: a Lot's yield, meat cost, cost per box and central stock", () => {
    expect(lotInfo(built, lot)).toMatchObject({
      yield: 0.5, // 30 / 60
      meatCost: 30000, // 60 กก. × 500
      costPerKg: 1200, // (30000 + 6000) / 30
      meatPerBox: 144, // × 0.12
      costPerBox: 169, // + 25
      centralKg: 20, // 30 − 10
      complete: true,
    });
    expect(boxCost(built)).toEqual({
      lotId: lot,
      meat: 144,
      pack: 25,
      total: 169,
    });
    // V2-LOT-03: a dispatch's PO เนื้อ lines are required and add up to what was sent.
    const dispatch = entries(built, "dispatch", lot)[0];
    expect(() =>
      mutate(
        built,
        owner,
        "entryEdit",
        { targetId: dispatch.id, values: '{"poLines":""}' },
        "",
        "2026-09-14",
      ),
    ).toThrow("เลือก PO เนื้อที่ส่งไปรม");
  });

  it("CAL-07: a PO holds what was ordered less what went to the smoker", () => {
    expect(poInfo(built, po)).toMatchObject({
      orderedKg: 100,
      price: 500,
      sentKg: 60,
      heldKg: 40,
      lotIds: [lot],
      wasteKg: 0,
      wasteReceivedKg: 0,
      wastePending: false,
    });
  });

  const item = (id: string, date: string, from = built) =>
    branchItem(from, "ศาลาแดง", id, date);

  it("CAL-10: remaining = opening + what came in by itself − what the sales cut; the daily sheet moves nothing (2026-12-13)", () => {
    // Every item starts from 0; a receipt comes in by itself.
    expect(item("meat", "2026-09-07")).toEqual({
      opening: 0,
      adjusted: 0,
      autoReceived: 10,
      received: 0,
      used: 0,
      waste: 0,
      reason: "",
      remaining: 10,
      saved: false,
      sold: 0,
      set: true,
      weigh: false,
    });
    // The 8th opens with the 10 the 7th left, the 9th takes in 5.
    expect(item("meat", "2026-09-09")).toMatchObject({
      opening: 10,
      autoReceived: 5,
      remaining: 15,
    });
    // The sheets' used and waste take nothing.
    expect(item("meat", "2026-09-13")).toMatchObject({
      opening: 15,
      remaining: 15,
    });
    // Typed in on a sheet: nothing came in.
    expect(item("m2", "2026-09-10")).toMatchObject({
      opening: 0,
      received: 0,
      used: 0,
      remaining: 0,
    });
    expect(branchItem(built, "มีนบุรี", "meat", "2026-09-13")).toMatchObject({
      opening: 0,
      remaining: 0,
    });
  });

  it("CAL-10: a payment with a quantity comes in by itself, the Owner's and the branch's own", () => {
    // The 100 the Owner bought for the branch on the 12th.
    expect(item("m1", "2026-09-12")).toMatchObject({
      opening: 0,
      autoReceived: 100,
      remaining: 100,
    });
    expect(item("m1", "2026-09-13").opening).toBe(100);
    // The 10 tubes the branch bought on the 13th (the tubes old notes sold apart are the
    // retired `chili` row's).
    expect(item("ing-chili", "2026-09-13")).toMatchObject({
      opening: 0,
      autoReceived: 10,
      remaining: 10,
    });
    expect(branchItem(built, "มีนบุรี", "m1", "2026-09-13").remaining).toBe(0);
  });

  /** `from` with the old 「สูตรต่อกล่อง」 stored and no 「รายการสินค้า」 saved yet: [item id,
   *  quantity a box] rows. Nothing writes the key any more, so it is laid in by hand. */
  const withRecipe = (
    from: Database,
    ...rows: [string, string][]
  ): Database => ({
    ...from,
    config: {
      ...from.config,
      boxRecipe: JSON.stringify(rows.map(([id, qty]) => ({ id, qty }))),
    },
  });
  type Row = {
    id: string;
    name: string;
    unit?: string;
    code?: string;
    off?: boolean;
    items?: [string, string][];
  };
  /** `from` with 「รายการสินค้า」 saved: each product with its [item id, quantity] components. */
  const withProducts = (from: Database, rows: Row[], money?: object[]) =>
    mutate(
      from,
      owner,
      "config",
      {
        products: JSON.stringify(
          rows.map(({ items = [], ...row }) => ({
            ...row,
            items: items.map(([id, qty]) => ({ id, qty })),
          })),
        ),
        ...(money && { productMoney: JSON.stringify(money) }),
        // T15: the recipe and the cost hold for every sale of these tests.
        effectiveFrom: "2026-01-01",
      },
      "",
      day,
    );
  const box: Row = { id: "box", name: "กล่องมาตรฐาน" };

  it("CAL-10: with no product list saved it is the standard box alone, which takes nothing; tubes of an old note are taken all the same", () => {
    expect(products(built.config)).toEqual([
      {
        ...box,
        code: "",
        unit: "กล่อง",
        off: false,
        removed: false,
        category: "",
        projects: null,
        items: new Map(),
      },
    ]);
    const jotted = (
      [
        ["sale", { "qty.box.lineMan": "30", chiliAddons: "9", lineMan: "1" }],
        ["influencerBox", { influencer: "@y", boxes: "8", chiliAddons: "8" }],
      ] as const
    ).reduce(
      (next, [kind, values]) =>
        mutate(next, saladaeng, kind, values, "", "2026-09-12"),
      built,
    );
    // The forms have no such field any more: a new note saves no tubes.
    const [a, b] = jotted.entries.slice(-2);
    expect([a.values.chiliAddons, b.values.chiliAddons]).toEqual([
      undefined,
      undefined,
    ]);
    const more = withTubes(jotted, { [a.id]: "9", [b.id]: "8" });
    for (const id of ["meat", "m1", "m2"]) {
      expect(item(id, "2026-09-12", more).sold).toBe(0);
      expect(item(id, "2026-09-13", more)).toEqual(item(id, "2026-09-13"));
    }
    // The 3 tubes of the gift box already there, then 9 + 8: on the retired `chili` row.
    expect(item("chili", "2026-09-12", more).sold).toBe(20);
    expect(item("ing-chili", "2026-09-12", more).sold).toBe(0);
    // An edit of such a note keeps its tubes.
    const edited = mutate(
      more,
      saladaeng,
      "entryEdit",
      { targetId: a.id, "qty.box.lineMan": "31", lineMan: "1" },
      "",
      "2026-09-12",
    );
    expect(item("chili", "2026-09-12", edited).sold).toBe(20);
    // A row at 0 or left empty is not in the recipe.
    const none = withRecipe(built, ["m1", "0"], ["meat", ""]);
    expect(item("m1", "2026-09-10", none).sold).toBe(0);
    expect(item("meat", "2026-09-10", none).sold).toBe(0);
    // 2026-12-13: the sale form asks the pieces per channel of the point, the gifts and
    // what each channel reported.
    expect(fields("sale", built, saladaeng).map((f) => f.key)).toEqual([
      "qty.box.lineMan",
      "qty.box.sales.grab",
      "gift.box",
      "giftTo",
      "lineMan",
      "sales.grab",
      "closed",
      "attachment",
      "note",
    ]);
  });

  it("a product is counted in the unit the Owner typed, กล่อง for the standard box and ชิ้น for another with none; the sale form's field says it", () => {
    const set = withProducts(built, [
      box,
      { id: "pack", name: "น้ำพริกแพ็กคู่" },
      { id: "tube", name: "น้ำพริกหลอด", unit: " หลอด " },
    ]);
    expect(products(set.config).map((p) => p.unit)).toEqual([
      "กล่อง",
      "ชิ้น",
      "หลอด",
    ]);
    expect(
      fields("sale", set, saladaeng)
        .filter((f) => /^qty..*.lineMan$/.test(f.key))
        .map((f) => [f.key, f.unit]),
    ).toEqual([
      ["qty.box.lineMan", "กล่อง"],
      ["qty.pack.lineMan", "ชิ้น"],
      ["qty.tube.lineMan", "หลอด"],
    ]);
    // The box's unit is the Owner's too, and one product alone names every total.
    const tubes = withProducts(built, [{ ...box, unit: "หลอด" }]);
    expect(fields("sale", tubes, saladaeng)[0].unit).toBe("หลอด");
    expect(pieceUnit(products(tubes.config))).toBe("หลอด");
    expect(pieceUnit(products(set.config))).toBe("ชิ้น");
  });

  it("BR-13: the sale form's preview says what the typed products take of each item and what is left; an edited sale is not counted twice; a sale lacks a channel's report only when it sold on it", () => {
    const set = withProducts(built, [
      {
        ...box,
        items: [
          ["m1", "2"],
          ["meat", "120"],
          ["ing-chili", "1"],
        ],
      },
      { id: "pack", name: "น้ำพริกแพ็กคู่", items: [["ing-chili", "2"]] },
    ]);
    const preview = (values: Values, date: string, saved?: Entry) =>
      salePreview(set, "ศาลาแดง", values, date, saved);
    const left = (id: string, date: string) => item(id, date, set).remaining;
    // Nothing typed, or a product with no component: no line.
    expect(preview({}, "2026-09-13")).toEqual([]);
    expect(
      salePreview(built, "ศาลาแดง", { "qty.box.lineMan": "5" }, "2026-09-13"),
    ).toEqual([]);
    // 5 boxes and 3 packs: 5 × 120 g, 5 + 3 × 2 tubes, 5 × 2 of the material; sheet order.
    const lines = preview(
      { "qty.box.lineMan": "5", "qty.pack.sales.grab": "3" },
      "2026-09-13",
    );
    expect(lines.map((l) => [l.id, l.unit, l.take])).toEqual([
      ["meat", "กก.", 0.6],
      ["ing-chili", "หลอด", 11],
      ["m1", lines[2].unit, 10],
    ]);
    // 2026-12-13: the meat is taken by the recipe too.
    expect(lines[0].weigh).toBe(false);
    for (const l of lines)
      expect(l.left).toBeCloseTo(left(l.id, "2026-09-13") - l.take);
    // More than the branch holds is told, below zero.
    expect(
      preview({ "qty.box.lineMan": "1000" }, "2026-09-13")[2].left,
    ).toBeLessThan(0);
    // The sale of the 10th (saved before the lines), opened to edit: the stock already
    // counts its 10 boxes.
    const sold = entries(set, "sale", undefined, "ศาลาแดง").find(
      (e) => e.date === "2026-09-10",
    )!;
    expect(sold.values.boxes).toBe("10");
    const m1 = (values: Values, date: string) =>
      preview(values, date, sold).find((l) => l.id === "m1")!.left;
    expect(m1(sold.values, "2026-09-10")).toBe(left("m1", "2026-09-10"));
    expect(m1({ "qty.box.lineMan": "12" }, "2026-09-10")).toBe(
      left("m1", "2026-09-10") - 4,
    );
    // Moved to the day before, where the stock does not count it yet.
    expect(m1({ "qty.box.lineMan": "12" }, "2026-09-09")).toBe(
      left("m1", "2026-09-09") - 24,
    );
    // 2026-12-13: no piece is asked for; a channel sold on with no report is missing.
    const missing = (values: Values) =>
      mutate(set, saladaeng, "sale", values, "", day).entries.at(-1)!.values
        .missing;
    expect(missing({ "qty.pack.lineMan": "3", lineMan: "1" })).toBeUndefined();
    expect(missing({ "qty.pack.lineMan": "3" })).toBe("lineMan");
    // Money with no piece is refused (review 2026-12-13).
    expect(() => missing({ lineMan: "1" })).toThrow(
      "ใส่จำนวนที่ขายของ LINE MAN ที่มียอดตามรายงาน",
    );
    // A gift box still asks for the first product.
    expect(
      mutate(
        set,
        saladaeng,
        "influencerBox",
        { influencer: "@a", "product.pack": "1" },
        "",
        day,
      ).entries.at(-1)!.values.missing,
    ).toBe("boxes");
  });

  it("CAL-10: the old box recipe stands as the box's components until a product list is saved: a sale and a gift box take boxes × it, the meat too, and the next day opens without it", () => {
    const set = withRecipe(
      built,
      ["m1", "2"],
      ["meat", "120"],
      ["ing-rice", "0.08"],
      ["ing-chili", "1"],
    );
    // 10 boxes on the 10th: 20 sold, below zero (the sheets bring nothing in).
    expect(item("m1", "2026-09-10", set)).toMatchObject({
      opening: 0,
      used: 0,
      sold: 20,
      remaining: -20,
    });
    // The 11th has a sale (5 boxes).
    expect(item("m1", "2026-09-11", set)).toMatchObject({
      opening: -20,
      sold: 10,
      remaining: -30,
    });
    // A gift box takes as a sale does: 2 boxes, beside the 100 bought that day.
    expect(item("m1", "2026-09-12", set)).toMatchObject({
      opening: -30,
      autoReceived: 100,
      sold: 4,
      remaining: 66,
    });
    expect(item("m1", "2026-09-13", set).opening).toBe(66);
    // An ingredient is typed in its own unit a box: 10 × 0.08 kg. 2026-12-13: the meat is
    // taken by the boxes too: 10 × 120 g.
    expect(item("meat", "2026-09-10", set)).toMatchObject({
      opening: 15,
      sold: 1.2,
      remaining: 13.8,
      weigh: false,
    });
    expect(item("ing-rice", "2026-09-10", set).sold).toBe(0.8);
    // Chili: a tube a box (the tubes old notes sold apart are not this row's): 10, then 2.
    expect(item("ing-chili", "2026-09-10", set).sold).toBe(10);
    expect(item("ing-chili", "2026-09-12", set).sold).toBe(2);
    // − 10 − 5 − 2.
    expect(item("ing-chili", "2026-09-13", set).opening).toBe(-17);
    // The same components saved as the box of 「รายการสินค้า」 give the same sheet.
    const saved = withProducts(built, [
      {
        ...box,
        items: [
          ["m1", "2"],
          ["meat", "120"],
          ["ing-rice", "0.08"],
          ["ing-chili", "1"],
        ],
      },
    ]);
    for (const id of ["m1", "meat", "ing-rice", "ing-chili"])
      for (const date of ["2026-09-10", "2026-09-12", "2026-09-13"])
        expect(item(id, date, saved)).toEqual(item(id, date, set));
    // A branch's copy holds the recipe: its sheet reads as the Owner's.
    expect(item("m1", "2026-09-10", scopeDatabase(set, ["ศาลาแดง"])).sold).toBe(
      20,
    );
    // An item out of the recipe is not taken.
    expect(item("m2", "2026-09-10", set).sold).toBe(0);
    // The other branch sold nothing.
    expect(branchItem(set, "มีนบุรี", "m1", "2026-09-13")).toMatchObject({
      sold: 0,
      remaining: 0,
    });
  });

  const tube: Row = {
    id: "p1",
    name: "น้ำพริกหลอด",
    items: [["ing-chili", "1"]],
  };
  const two = withProducts(
    built,
    [
      {
        ...box,
        name: "กล่องใหญ่",
        items: [
          ["meat", "200"],
          ["ing-chili", "1"],
          ["m1", "1"],
        ],
      },
      { ...tube, items: [...tube.items!, ["m2", "0.5"]] },
    ],
    [
      { id: "box", price: "400", cost: "30" },
      { id: "p1", price: "30", cost: "12" },
    ],
  );

  it("CAL-10: each product has its own count field, and takes stock by its own components", () => {
    expect(fields("sale", two, saladaeng).map((f) => [f.key, f.label])).toEqual(
      expect.arrayContaining([
        ["qty.box.lineMan", "กล่องใหญ่ · LINE MAN"],
        ["qty.p1.lineMan", "น้ำพริกหลอด · LINE MAN"],
      ]),
    );
    // Only the first product's field is core, on the gift form as well.
    expect(
      fields("influencerBox", two, saladaeng)
        .filter((f) => f.core)
        .map((f) => f.key),
    ).toEqual(["influencer", "boxes"]);
    const sold = mutate(
      two,
      saladaeng,
      "sale",
      {
        "qty.box.lineMan": "3",
        "qty.p1.sales.grab": "5",
        lineMan: "1",
        "sales.grab": "1",
      },
      "",
      "2026-09-14",
    );
    const on = (id: string) => item(id, "2026-09-14", sold).sold;
    // 3 boxes of 200 g; a tube a box and a tube a tube; a box each; half a bag a tube.
    expect(on("meat")).toBeCloseTo(0.6, 10);
    expect(on("ing-chili")).toBe(8);
    expect(on("m1")).toBe(3);
    expect(on("m2")).toBe(2.5);
    // Pieces sold count every product.
    expect(plBetween(sold, "2026-09-14", "2026-09-14").boxes).toBe(8);
    // A product removed: what the notes hold of it is counted nowhere.
    const removed = withProducts(sold, [box]);
    expect(plBetween(removed, "2026-09-14", "2026-09-14").boxes).toBe(3);
    expect(item("ing-chili", "2026-09-14", removed).sold).toBe(0);
  });

  it("CAL-06: a product costs its meat at the newest PO รมควัน's cost per kg plus its own other cost", () => {
    // Nothing saved: the box at the old settings, 0.12 kg (packKg) × 1,200 + ฿25, sold at ฿350.
    expect(productCosts(built)).toEqual([
      {
        id: "box",
        name: "กล่องมาตรฐาน",
        price: 350,
        meat: 144,
        other: 25,
        total: 169,
        lotId: lot,
      },
    ]);
    // Components with no meat among them: the box still falls back to packKg.
    expect(
      productCosts(withProducts(built, [{ ...box, items: [["m1", "1"]] }]))[0],
    ).toMatchObject({ meat: 144, other: 25, total: 169 });
    // Its own meat (200 g) and its own money; a product with no meat costs its other cost.
    expect(productCosts(two)).toMatchObject([
      { id: "box", price: 400, meat: 240, other: 30, total: 270 },
      { id: "p1", price: 30, meat: 0, other: 12, total: 12, lotId: null },
    ]);
    // The Lots page's cost per box and boxCost stay about the box.
    expect(lotInfo(two, lot)).toMatchObject({
      meatPerBox: 240,
      costPerBox: 270,
    });
    expect(boxCost(two)).toMatchObject({ meat: 240, pack: 30, total: 270 });
    // A price or a cost left empty is not set: no price, and no other cost.
    const bare = withProducts(
      two,
      [box, tube],
      [{ id: "p1", price: "", cost: "" }],
    );
    expect(productCosts(bare)[1]).toMatchObject({
      price: null,
      other: 0,
      total: 0,
    });
    // With no PO รมควัน to cost the meat from, a product with meat has no cost.
    const none = withProducts(seed, [box, tube]);
    expect(productCosts(none)).toMatchObject([
      { id: "box", meat: null, total: null },
      { id: "p1", meat: 0, total: 0 },
    ]);
  });

  it("CAL-14: the gift value is each product given away at its own cost", () => {
    const given = mutate(
      two,
      saladaeng,
      "influencerBox",
      { influencer: "@y", boxes: "1", "product.p1": "4" },
      "",
      "2026-09-14",
    );
    // The 2 boxes already given and this one at ฿270, the 4 tubes at ฿12.
    expect(giftBoxes(given, "2026-09")).toEqual({ boxes: 7, value: 858 });
    expect(giftBoxes(seed, "2026-09")).toEqual({ boxes: 0, value: null });
  });

  it("Settings refuses a product list no form or figure could read", () => {
    const refused = (rows: Row[], message: string, money?: object[]) =>
      expect(() => withProducts(built, rows, money)).toThrow(
        `รายการสินค้า: ${message}`,
      );
    // The standard box is never removed.
    refused([tube], "อ่านรายการไม่ได้");
    refused([box, tube, tube], "อ่านรายการไม่ได้");
    refused(
      [
        {
          ...box,
          items: [
            ["m1", "1"],
            ["m1", "2"],
          ],
        },
      ],
      "อ่านรายการไม่ได้",
    );
    refused([box, { ...tube, name: " " }], "มีสินค้าที่ยังไม่ได้ใส่ชื่อ");
    refused(
      [
        { ...box, name: "Box" },
        { ...tube, name: "box " },
      ],
      "「Box」มีรายการนี้อยู่แล้ว",
    );
    for (const qty of ["-1", "สอง"])
      refused(
        [{ ...box, items: [["m1", qty]] }],
        "จำนวนส่วนประกอบของ「กล่องมาตรฐาน」ใส่เป็นตัวเลข 0 ขึ้นไป",
      );
    for (const price of ["-1", "x"]) {
      refused([box], "ราคาและต้นทุนใส่เป็นตัวเลข 0 ขึ้นไป", [
        { id: "box", price, cost: "" },
      ]);
      // A sales channel's price as well.
      refused([box], "ราคาและต้นทุนใส่เป็นตัวเลข 0 ขึ้นไป", [
        { id: "box", price: "350", cost: "", prices: { lineMan: price } },
      ]);
    }
    refused([box], "อ่านรายการไม่ได้", [
      { id: "box", price: "1", cost: "" },
      { id: "box", price: "2", cost: "" },
    ]);
    // A branch may not save one.
    expect(() =>
      mutate(built, saladaeng, "config", { products: "[]" }, "", day),
    ).toThrow();
  });

  it("a product's code is issued when the list is saved, kept through a rename, and the next is past the list's highest", () => {
    const codes = (db: Database) => products(db.config).map((p) => p.code);
    expect(codes(two)).toEqual(["SKU-0001", "SKU-0002"]);
    // A rename keeps it, whatever code is sent.
    expect(
      codes(
        withProducts(two, [box, { ...tube, name: "หลอด", code: "SKU-0009" }]),
      ),
    ).toEqual(["SKU-0001", "SKU-0002"]);
    // A product taken out of the list gave its code back: the next one gets it.
    const next = withProducts(withProducts(two, [box]), [
      box,
      { id: "p2", name: "ข้าวเหนียว" },
    ]);
    expect(codes(next)).toEqual(["SKU-0001", "SKU-0002"]);
    // A list saved before codes has none until any save of it.
    const old: Database = {
      ...built,
      config: { ...built.config, products: JSON.stringify([box, tube]) },
    };
    expect(codes(old)).toEqual(["", ""]);
    expect(codes(withProducts(old, [box, tube]))).toEqual([
      "SKU-0001",
      "SKU-0002",
    ]);
  });

  it("a stopped product is off a new sale or gift; a note that holds it is still edited and still counted", () => {
    const sold = mutate(
      two,
      saladaeng,
      "sale",
      { "qty.box.lineMan": "3", "qty.p1.lineMan": "5", lineMan: "1" },
      "",
      "2026-09-14",
    );
    const sale = sold.entries.at(-1)!;
    const rows = (off: string) =>
      products(two.config).map((p) => ({
        id: p.id,
        name: p.name,
        off: p.id === off,
        items: [...p.items].map(([id, qty]): [string, string] => [
          id,
          String(qty),
        ]),
      }));
    const stopped = withProducts(sold, rows("p1"));
    const keys = (kind: "sale" | "influencerBox", kept?: Values) =>
      fields(kind, stopped, saladaeng, undefined, kept).map((f) => f.key);
    expect(keys("sale")).not.toContain("qty.p1.lineMan");
    expect(keys("influencerBox")).not.toContain("product.p1");
    // The note that holds a count of it keeps the field.
    expect(keys("sale", sale.values)).toContain("qty.p1.lineMan");
    // What was jotted still takes stock and still counts as pieces.
    const chili = (db: Database) => item("ing-chili", "2026-09-14", db).sold;
    expect(chili(stopped)).toBe(8);
    expect(plBetween(stopped, "2026-09-14", "2026-09-14").boxes).toBe(8);
    // An edit keeps its count, or changes it.
    const edit = (values: Values) =>
      mutate(
        stopped,
        saladaeng,
        "entryEdit",
        { targetId: sale.id, values: JSON.stringify(values) },
        "",
        day,
      );
    expect(chili(edit({ "qty.box.lineMan": "4" }))).toBe(9);
    expect(chili(edit({ "qty.p1.lineMan": "6" }))).toBe(9);
    // A new note refuses a count of it (2026-12-13).
    expect(() =>
      mutate(
        stopped,
        saladaeng,
        "sale",
        { "qty.box.lineMan": "1", "qty.p1.lineMan": "5", lineMan: "1" },
        "",
        "2026-09-15",
      ),
    ).toThrow("เมนูนี้ไม่ได้ขายที่จุดขายนี้");
    // The standard box stopped: the next product still on sale is the core one.
    expect(
      fields("influencerBox", withProducts(sold, rows("box")), saladaeng)
        .filter((f) => f.core)
        .map((f) => f.key),
    ).toEqual(["influencer", "product.p1"]);
  });

  it("a product's price on a sales channel is its own there, else its base price", () => {
    const priced = withProducts(
      built,
      [box],
      [
        {
          id: "box",
          price: "350",
          cost: "25",
          prices: { lineMan: "380", "sales.grab": "" },
        },
      ],
    );
    expect(channelPrice(priced.config, "box", "lineMan")).toBe(380);
    expect(channelPrice(priced.config, "box", "sales.grab")).toBe(350);
    expect(channelPrice(priced.config, "box", "sales.other")).toBe(350);
    // A row saved before channel prices: the base price everywhere.
    expect(channelPrice(two.config, "box", "lineMan")).toBe(400);
    expect(channelPrice(two.config, "p9", "lineMan")).toBeNull();
  });

  it("a branch's copy holds the products and their prices and costs (branches see cost, 2026-12-13)", () => {
    const scoped = scopeDatabase(two, ["ศาลาแดง"]);
    expect(scoped.config.products).toBe(two.config.products);
    // A sale stamps its channel price from the point's own copy (channelPrice).
    expect(scoped.config.productMoney).toBe(two.config.productMoney);
    expect(item("m1", "2026-09-10", scoped).sold).toBe(10);
  });

  it("CAL-10: an edited sale takes what it now says, a deleted one nothing", () => {
    const set = withRecipe(built, ["m1", "2"]);
    const edited = mutate(
      set,
      saladaeng,
      "entryEdit",
      { targetId: sale.id, values: JSON.stringify({ boxes: "20" }) },
      "",
      day,
    );
    expect(item("m1", "2026-09-10", edited)).toMatchObject({
      sold: 40,
      remaining: -40,
    });
    const gone = mutate(set, saladaeng, "void", { targetId: sale.id }, "", day);
    expect(item("m1", "2026-09-10", gone)).toMatchObject({
      sold: 0,
      remaining: 0,
    });
    expect(item("m1", "2026-09-11", gone).opening).toBe(0);
  });

  it("CAL-10: an item is set once anything moved it", () => {
    // Nothing moved m3.
    expect(item("m3", "2026-09-13")).toMatchObject({
      set: false,
      remaining: 0,
    });
    expect(branchItem(built, "มีนบุรี", "m1", "2026-09-13").set).toBe(false);
    // Before the receipt of the 7th the meat was not there either.
    expect(item("meat", "2026-09-06").set).toBe(false);
    expect(item("meat", "2026-09-07").set).toBe(true);
    // m1: nothing until the Owner's payment of the 12th (a sheet brings nothing in).
    expect(item("m1", "2026-09-08").set).toBe(false);
    expect(item("m1", "2026-09-12").set).toBe(true);
    // A box sold moved it.
    expect(
      item("m3", "2026-09-13", withRecipe(built, ["m3", "1"])),
    ).toMatchObject({ set: true, remaining: -17 });
  });

  it("CAL-10: saving a day again edits that day's note; no sheet moves stock (2026-12-13)", () => {
    // The sheet finds the day's note and edits it.
    expect(sheetNote(built, "daily", "ศาลาแดง", "meat", "2026-09-10")?.id).toBe(
      sheet10.id,
    );
    expect(
      sheetNote(built, "daily", "ศาลาแดง", "materials", "2026-09-11"),
    ).toBeUndefined();
    expect(
      sheetNote(built, "daily", "มีนบุรี", "meat", "2026-09-10"),
    ).toBeUndefined();
    const again = mutate(
      built,
      saladaeng,
      "entryEdit",
      {
        targetId: sheet10.id,
        values: JSON.stringify({ "used.meat": "2" }),
        reason: "นับใหม่",
      },
      "",
      "2026-09-10",
    );
    expect(item("meat", "2026-09-10", again)).toEqual(
      item("meat", "2026-09-10"),
    );
    // The change stays in the log, and its undo puts the day back.
    expect(last(again)).toMatchObject({
      kind: "entryEdit",
      values: { "from.used.meat": "1.5", "to.used.meat": "2" },
    });
    const undone = mutate(
      again,
      saladaeng,
      "void",
      { targetId: last(again).id },
      "",
      "2026-09-10",
    );
    expect(item("meat", "2026-09-10", undone).remaining).toBe(15);
    // A second note of the same day is not refused: the later one is the day's.
    const twice = mutate(
      built,
      saladaeng,
      "daily",
      { sheet: "meat", "used.meat": "3", reporter: "ฝน" },
      "",
      "2026-09-10",
    );
    expect(item("meat", "2026-09-10", twice).remaining).toBe(15);
    expect(sheetNote(twice, "daily", "ศาลาแดง", "meat", "2026-09-10")?.id).toBe(
      last(twice).id,
    );
  });

  it("CAL-10: a branch starts empty: what was sent is what it holds, and the retired opening is refused and read as nothing", () => {
    // มีนบุรี holds nothing; the Owner sends it 5 กก. of smoked meat.
    const sent = receiveAll(
      mutate(
        built,
        owner,
        "transfer",
        { to: "มีนบุรี", qty: "5", receive: "now" },
        lot,
        "2026-09-12",
      ),
    );
    expect(branchItem(sent, "มีนบุรี", "meat", "2026-09-12")).toMatchObject({
      opening: 0,
      autoReceived: 5,
      remaining: 5,
      set: true,
    });
    expect(branchItem(sent, "มีนบุรี", "meat", "2026-09-13")).toMatchObject({
      opening: 5,
      remaining: 5,
    });
    // Nobody jots an opening any more.
    expect(() =>
      mutate(
        built,
        saladaeng,
        "opening" as NoteKind,
        { sheet: "meat", "qty.meat": "20" },
        "",
        day,
      ),
    ).toThrow("รายการชนิดนี้เลิกใช้แล้ว");
    // An old one still in the log moves nothing: no double count of what came in.
    const old: Database = {
      ...sent,
      entries: [
        ...sent.entries,
        {
          ...last(sent),
          id: "old-opening",
          kind: "opening",
          role: "branch",
          branch: "มีนบุรี",
          lotId: "",
          date: "2026-09-12",
          values: { sheet: "meat", "qty.meat": "5" },
        },
      ],
    };
    expect(branchItem(old, "มีนบุรี", "meat", "2026-09-13").remaining).toBe(5);
  });

  it("RUL-05: a sheet refuses nothing: a waste with no reason and an empty reporter are listed as missing, and remaining may go below zero", () => {
    expect(sheet10.values.missing).toBeUndefined();
    // A waste reason and the reporter are no longer asked for (2026-11-25).
    expect(sheet11.values.missing).toBeUndefined();
    const bare = mutate(
      built,
      saladaeng,
      "daily",
      { sheet: "meat", "used.meat": "99", "waste.meat": "0" },
      "",
      "2026-09-13",
    );
    expect(last(bare).values.missing).toBeUndefined();
    // 2026-12-13: what it says was used takes nothing.
    expect(item("meat", "2026-09-13", bare).remaining).toBe(15);
    expect(() =>
      mutate(built, saladaeng, "daily", { "used.meat": "1" }, "", day),
    ).toThrow("เลือกใบสต๊อก");
    expect(() =>
      mutate(
        built,
        saladaeng,
        "daily",
        { sheet: "meat", "used.meat": "-1" },
        "",
        day,
      ),
    ).toThrow("ใส่เป็นตัวเลข 0 ขึ้นไป");
  });

  it("the Overview's waste: a branch's 7 days, per item with dates and reasons, and the days with a saved sheet", () => {
    expect(wasteWeek(built, "ศาลาแดง", "2026-09-13")).toEqual({
      saved: { meat: 3, materials: 2 },
      items: [
        {
          id: "meat",
          code: "",
          name: "เนื้อ",
          unit: "กก.",
          total: 0.3,
          days: [{ date: "2026-09-10", waste: 0.3, reason: "ตกพื้น" }],
        },
        {
          id: "ing-chili",
          code: "ING-0002",
          name: "น้ำพริก",
          unit: "หลอด",
          total: 2,
          days: [{ date: "2026-09-11", waste: 2, reason: "" }],
        },
      ],
    });
    // The 7 days end on the date: the 10th and 11th are out of the week of the 18th.
    expect(wasteWeek(built, "ศาลาแดง", "2026-09-18")).toEqual({
      saved: { meat: 0, materials: 0 },
      items: [],
    });
    expect(wasteWeek(built, "มีนบุรี", "2026-09-13").items).toEqual([]);
    // A material's waste, newest day first.
    const more = (
      [
        ["2026-09-12", "4", "เปียกน้ำ"],
        ["2026-09-13", "1", "ขาด"],
      ] as const
    ).reduce(
      (next, [date, waste, reason]) =>
        mutate(
          next,
          saladaeng,
          "daily",
          { sheet: "materials", "waste.m4": waste, "reason.m4": reason },
          "",
          date,
        ),
      built,
    );
    expect(wasteWeek(more, "ศาลาแดง", "2026-09-13")).toMatchObject({
      saved: { meat: 3, materials: 4 },
      items: [
        {},
        {},
        {
          id: "m4",
          name: "ถุงกระดาษ",
          unit: "ถุง",
          total: 5,
          days: [
            { date: "2026-09-13", waste: 1, reason: "ขาด" },
            { date: "2026-09-12", waste: 4, reason: "เปียกน้ำ" },
          ],
        },
      ],
    });
  });

  it("Accounting uses an ingredient created in Product without adding another row", () => {
    const registered = registeredItems(
      seed,
      { item: "ข้าวเหนียว", itemType: "วัตถุดิบ" },
      day,
    );
    const [rice] = ingredientList(registered.config);
    expect(rice.code).toBe("ING-0001");
    const d = mutate(
      registered,
      owner,
      "expense",
      filled("expense", {
        item: "ข้าวเหนียว",
        itemType: "วัตถุดิบ",
        qty: "20",
        purpose: "project",
        project: "Nerdnuea x LINE MAN",
      }),
      "",
      day,
    );
    expect(ingredientList(d.config)).toEqual(ingredientList(registered.config));
    expect(last(d).values.sku).toBe(rice.code);
    const sent = receiveAll(
      mutate(
        d,
        owner,
        "transfer",
        { from: "central", to: "ศาลาแดง", item: "ข้าวเหนียว", qty: "3" },
        "",
        day,
      ),
    );
    expect(branchItem(sent, "ศาลาแดง", rice.id, day).remaining).toBe(3);
    expect(
      stockLines(sent, day).find((line) => line.sku === rice.code)!.at,
    ).toMatchObject({ central: 17, ศาลาแดง: 3 });
    expect(() =>
      mutate(
        d,
        owner,
        "expense",
        filled("expense", { item: "เกลือใหม่", itemType: "วัตถุดิบ" }),
        "",
        day,
      ),
    ).toThrow();
    expect(ingredientList(d.config)).toHaveLength(1);
  });

  it("a kind of meat has an RM code: meat is RM-0001, a new kind the next past the list's highest", () => {
    expect(meatTypes(seed.config)[0]).toEqual({
      id: "meat",
      code: "RM-0001",
      name: "เนื้อ",
      unit: "กก.",
      stage: "raw",
    });
    const save = (d: Database, rows: Values[]) =>
      mutate(d, owner, "config", { meatTypes: JSON.stringify(rows) }, "", day);
    // A list stored before codes: meat reads as RM-0001, so a new kind is RM-0002.
    let d = save(
      {
        ...seed,
        config: { ...seed.config, meatTypes: '[{"id":"meat","name":"เนื้อ"}]' },
      },
      [
        { id: "meat", name: "เนื้อ", unit: "กก." },
        { id: "meat-a", name: "วากิว", unit: "กก." },
      ],
    );
    expect(meatTypes(d.config).map((m) => m.code)).toEqual([
      "RM-0001",
      "RM-0002",
    ]);
    d = save(d, [{ id: "meat", name: "เนื้อ", unit: "กก." }]);
    d = save(d, [
      { id: "meat", name: "เนื้อ", unit: "กก." },
      { id: "meat-b", name: "ออสเตรเลีย", unit: "กก." },
    ]);
    // meat-a is out of the list: its RM-0002 is free again.
    expect(meatTypes(d.config)[1].code).toBe("RM-0002");
  });

  it("CAL-13: a supplier's balance is its bills less what was paid to it", () => {
    expect(supplierBalances(built)).toEqual([
      { supplier: "Foodiva", billed: 50000, paid: 20000, left: 30000 },
      { supplier: "Chef House", billed: 6000, paid: 0, left: 6000 },
      { supplier: "โรงพิมพ์", billed: 3000, paid: 900, left: 2100 },
    ]);
  });

  it("CAL-14: gift boxes are a figure of their own and leave the P&L alone", () => {
    expect(giftBoxes(built, "2026-09")).toEqual({ boxes: 2, value: 338 });
    const more = mutate(
      built,
      saladaeng,
      "influencerBox",
      { influencer: "@y", boxes: "8" },
      "",
      "2026-09-14",
    );
    expect(giftBoxes(more, "2026-09")).toEqual({ boxes: 10, value: 1690 });
    expect(monthPl(more, "2026-09")).toEqual(monthPl(built, "2026-09"));
  });
});

describe("SKU: materials and ledger items", () => {
  const jot = (d: Database, item: string, by: Actor = owner) =>
    mutate(
      registeredItems(d, { item, amount: "10" }, day),
      by,
      "expense",
      // A standalone SKU is an asset (สินทรัพย์): its type's list holds it.
      filled("expense", { item, itemType: "สินทรัพย์", amount: "10" }),
      "",
      day,
    );
  const sku = (d: Database) => last(d).values.sku;
  const config = (d: Database, input: Values, by: Actor = owner) =>
    mutate(d, by, "config", input, "", day);
  const edit = (d: Database, id: string, values: Values) =>
    mutate(
      d,
      owner,
      "entryEdit",
      { targetId: id, values: JSON.stringify(values) },
      "",
      day,
    );
  const skuOf = (d: Database, id: string) =>
    entries(d, "expense").find((e) => e.id === id)!.values.sku;
  const name = (d: Database, code: string) =>
    skuCatalogue(d).find((item) => item.sku === code)?.name;

  it("the seed's materials are MAT-0001 to MAT-0023, each with its unit, and a new asset is the next AST-", () => {
    expect(materialList(seed).map((m) => m.code)).toEqual(
      Array.from(
        { length: 23 },
        (_, i) => `MAT-${String(i + 1).padStart(4, "0")}`,
      ),
    );
    expect(materialList(seed)[0]).toEqual({
      id: "m1",
      code: "MAT-0001",
      name: "กล่องบรรจุ",
      unit: "กล่อง",
    });
    expect(materialList(seed).at(-1)).toMatchObject({
      name: "ถุงหิ้วพลาสติกใส 12x20",
      unit: "ห่อ",
    });
    let d = jot(seed, "กระดาษ A4");
    expect(sku(d)).toBe("AST-0001");
    d = jot(d, "ปากกา", owner);
    expect(sku(d)).toBe("AST-0002");
    // The same name, trimmed, any case: the same item.
    d = jot(d, "  กระดาษ a4 ");
    expect(sku(d)).toBe("AST-0001");
    // A name of no list gets no code: an asset is added in รายการสินทรัพย์ first.
    expect(skuFor(d, "ยางลบ")).toEqual({ sku: "", isNew: false });
    expect(skuFor(d, " ")).toEqual({ sku: "", isNew: false });
  });

  it("an expense named as a material carries the material's SKU and moves no stock", () => {
    const before = branchItem(seed, "ศาลาแดง", "m3", day);
    const input = {
      item: " ซองข้าวเหนียว",
      itemType: "วัสดุบรรจุภัณฑ์",
      qty: "500",
      amount: "900",
    };
    const d = mutate(
      registeredItems(seed, input, day),
      owner,
      "expense",
      filled("expense", input),
      "",
      day,
    );
    expect(sku(d)).toBe("MAT-0003");
    expect(skuFor(d, "ซองข้าวเหนียว")).toEqual({
      sku: "MAT-0003",
      isNew: false,
    });
    expect(branchItem(d, "ศาลาแดง", "m3", day)).toEqual(before);
    // The form offers the materials under วัสดุบรรจุภัณฑ์, each under its SKU.
    expect(
      fields("expense", d, owner).find(
        (f) => f.key === "item" && f.when?.({ itemType: "วัสดุบรรจุภัณฑ์" }),
      )!.options,
    ).toContainEqual({
      value: "ซองข้าวเหนียว",
      label: "ซองข้าวเหนียว",
      hint: "MAT-0003",
    });
  });

  it("never gives a number twice: not a deleted entry's, an edited-away one's or a removed material's", () => {
    let d = jot(seed, "กระดาษ A4");
    d = jot(d, "ปากกา");
    d = mutate(d, owner, "void", { targetId: last(d).id }, "", day);
    d = jot(d, "ยางลบ");
    expect(sku(d)).toBe("AST-0003");
    // Deleting a purchase leaves the explicitly registered Product item intact.
    expect(skuFor(d, "ปากกา")).toEqual({ sku: "AST-0002", isNew: false });
    const id = last(d).id;
    // An edit that keeps the name keeps the SKU; a new name gets a new one; a name that
    // exists gets that item's.
    d = edit(d, id, { item: "ยางลบ", qty: "2" });
    expect(skuOf(d, id)).toBe("AST-0003");
    d = registeredItems(d, { item: "คลิปหนีบ" }, day);
    d = edit(d, id, { item: "คลิปหนีบ" });
    expect(skuOf(d, id)).toBe("AST-0004");
    d = edit(d, id, { item: "กระดาษ a4" });
    expect(skuOf(d, id)).toBe("AST-0001");
    expect(nextSku(d)).toBe("AST-0005");
    // A material added in Settings takes the next number, whatever the save sends; one
    // taken out of the list gives its number back.
    const rows = JSON.parse(d.config.materialList);
    d = config(d, {
      materialList: JSON.stringify([
        ...rows,
        { id: "mx", code: "MAT-0001", name: "เชือก", unit: "ชิ้น", perBox: "" },
        { id: "my", name: "เทป", unit: "ชิ้น", perBox: "" },
      ]),
    });
    expect(materialList(d).slice(-3)).toMatchObject([
      { id: "m23", code: "MAT-0023" },
      { id: "mx", code: "MAT-0024" },
      { id: "my", code: "MAT-0025" },
    ]);
    d = config(d, { materialList: JSON.stringify(rows) });
    expect(jot(d, "ลวดเย็บ").entries.at(-1)!.values.sku).toBe("AST-0005");
  });

  it("a rename keeps the SKU: a material in its list, a ledger item in skuNames", () => {
    let d = jot(seed, "กระดาษ A4");
    const id = last(d).id;
    const rows: Values[] = JSON.parse(d.config.materialList);
    d = config(d, {
      materialList: JSON.stringify(
        rows.map((row) =>
          row.id === "m3" ? { ...row, name: "ซองข้าว", code: "" } : row,
        ),
      ),
    });
    expect(materialList(d)[2]).toMatchObject({
      id: "m3",
      code: "MAT-0003",
      name: "ซองข้าว",
    });
    d = config(d, {
      skuNames: JSON.stringify([{ sku: "AST-0001", name: " A4 80 แกรม " }]),
    });
    expect(name(d, "AST-0001")).toBe("A4 80 แกรม");
    // The old row shows the new name; its entry keeps what was typed.
    expect(ledgerRows(d).find((row) => row.id === id)).toMatchObject({
      item: "A4 80 แกรม",
      sku: "AST-0001",
    });
    // The new name is that item; the old name is now a new one.
    expect(sku(jot(d, "a4 80 แกรม"))).toBe("AST-0001");
    expect(sku(jot(d, "กระดาษ A4"))).toBe("AST-0002");
    // An edit that leaves the item as typed keeps its SKU.
    expect(skuOf(edit(d, id, { qty: "3" }), id)).toBe("AST-0001");
  });

  it("refuses a name used twice in the catalogue, an empty one, and a rename by anyone but the Owner", () => {
    const d = jot(jot(seed, "กระดาษ A4"), "ปากกา");
    const rename = (to: string, by?: Actor) =>
      config(
        d,
        {
          skuNames: JSON.stringify([
            { sku: "AST-0001", name: to },
            { sku: "AST-0002", name: "ปากกา" },
          ]),
        },
        by,
      );
    expect(() => rename("ปากกา")).toThrow("มีรายการนี้อยู่แล้ว");
    // A material's name is taken too, in any case.
    expect(() => rename("ซองข้าวเหนียว")).toThrow("มีรายการนี้อยู่แล้ว");
    expect(() => rename(" ")).toThrow("ยังไม่ได้ใส่ชื่อ");
    expect(() => config(d, { skuNames: "x" })).toThrow("อ่านรายการไม่ได้");
    // 2026-12-08: a material never takes an asset's code; an asset's name is taken.
    const rows: Values[] = JSON.parse(d.config.materialList);
    expect(() =>
      config(d, {
        materialList: JSON.stringify([
          ...rows,
          { id: "mz", name: "ปากกา", unit: "ชิ้น", perBox: "" },
        ]),
      }),
    ).toThrow("มีรายการนี้อยู่แล้ว");
  });

  it("a materials list stored before SKUs has none until it is saved again", () => {
    const old: Database = {
      ...seed,
      config: {
        ...seed.config,
        materialList: JSON.stringify([
          { id: "m1", name: "กล่อง", perBox: "1" },
        ]),
      },
    };
    expect(materialList(old)[0].code).toBe("");
    const saved = config(old, { materialList: old.config.materialList });
    expect(materialList(saved)[0].code).toBe("MAT-0001");
  });

  it("is jotted by the Owner only", () => {
    expect(() => jot(seed, "กระดาษ", saladaeng)).toThrow();
  });

  it("historical branch material notes remain readable, but new ones are refused", () => {
    const added = historicalMaterial(seed, saladaeng, {
      name: "ช้อนพลาสติก",
      unit: "แพ็ค",
    });
    const row = materialList(added).at(-1)!;
    expect(row).toMatchObject({
      name: "ช้อนพลาสติก",
      unit: "แพ็ค",
      code: "ITM-0001",
    });
    const renamed = historicalMaterial(added, minburi, {
      id: row.id,
      name: "ช้อน",
      unit: "กล่อง",
    });
    expect(materialList(renamed).at(-1)).toEqual({
      ...row,
      name: "ช้อน",
      unit: "กล่อง",
    });
    expect(stockLines(added, day).at(-1)).toMatchObject({
      sku: row.code,
      materialId: row.id,
    });
    for (const by of [owner, saladaeng, minburi]) {
      expect(() =>
        mutate(added, by, "stockItem", { name: "ของใหม่" }, "", day),
      ).toThrow("หน้าตั้งค่า");
      expect(() =>
        mutate(
          added,
          by,
          "stockItem",
          { id: row.id, name: "ชื่อใหม่" },
          "",
          day,
        ),
      ).toThrow("หน้าตั้งค่า");
    }
    const gone = mutate(
      added,
      saladaeng,
      "void",
      { targetId: last(added).id },
      "",
      day,
    );
    expect(materialList(gone)).toHaveLength(23);
  });

  it("a Settings save keeps historical branch list overlays readable", () => {
    const item = (d: Database, by: Actor, values: Values) =>
      historicalMaterial(d, by, values);
    let d = item(seed, saladaeng, { name: "ช้อน", unit: "แพ็ค" });
    const id = last(d).values.id;
    d = item(d, minburi, { id: "m2", name: "ซองเนื้อใหญ่" });
    // The Owner saves the list it sees, less a row, with the branch's row renamed.
    d = config(d, {
      materialList: JSON.stringify(
        materialList(d)
          .filter((m) => m.id !== "m3")
          .map((m) => (m.id === id ? { ...m, name: "ช้อนส้อม" } : m)),
      ),
    });
    expect(materialList(d)).toHaveLength(23);
    expect(materialList(d).map((m) => m.id)).not.toContain("m3");
    expect(materialList(d).find((m) => m.id === id)).toEqual({
      id,
      code: "ITM-0001",
      name: "ช้อนส้อม",
      unit: "แพ็ค",
    });
    expect(materialList(d)[1].name).toBe("ซองเนื้อใหญ่");
    // A row jotted after the save applies again.
    d = item(d, minburi, { id, name: "ช้อนไม้" });
    d = item(d, minburi, { name: "หลอด", unit: "ห่อ" });
    expect(materialList(d).slice(-2)).toMatchObject([
      { id, name: "ช้อนไม้", code: "ITM-0001" },
      { name: "หลอด", unit: "ห่อ", code: "ITM-0002" },
    ]);
    // A branch's copy holds the same list.
    expect(materialList(scopeDatabase(d, ["ศาลาแดง"]))).toEqual(
      materialList(d),
    );
  });

  it("a branch cannot issue a SKU from its scoped copy", () => {
    const d = jot(seed, "กระดาษ A4");
    const copy = scopeDatabase(d, ["มีนบุรี"]);
    expect(JSON.stringify(copy.entries)).not.toContain("AST-0001");
    expect(() =>
      mutate(copy, minburi, "stockItem", { name: "หลอด" }, "", day),
    ).toThrow("หน้าตั้งค่า");
  });
});

describe("ledger: PO rows", () => {
  const rows = ledgerRows(db).filter((row) => row.source === "po");

  it("lists every PO เนื้อ and PO รมควัน with its amount", () => {
    expect(rows).toHaveLength(purchaseLots(db).length + shipments(db).length);
    const [po1] = purchaseLots(db);
    const [lot1] = shipments(db);
    // The Foodiva invoice; the Chef House invoice.
    expect(rows.find((row) => row.lotId === po1.id)!.poAmount).toBe(140000);
    expect(rows.find((row) => row.lotId === lot1.id)!.poAmount).toBe(24000);
  });

  it("spreads a supplier's payments over its POs oldest first", () => {
    const [po1, po2] = purchaseLots(db);
    const [lot1] = shipments(db);
    const row = (id: string) => rows.find((r) => r.lotId === id)!;
    expect(row(lot1.id)).toMatchObject({ paid: 24000, status: "paid" });
    expect(row(po1.id)).toMatchObject({ paid: 70000, status: "pending" });
    expect(row(po2.id)).toMatchObject({ paid: 0, status: "pending" });
    // Paying the rest and more: the first fills up, the second gets what is over.
    const d = mutate(
      db,
      owner,
      "pay",
      { category: "meat", amount: "80000", supplier: "Foodiva" },
      "",
      day,
    );
    const after = (id: string) => ledgerRows(d).find((r) => r.lotId === id)!;
    expect(after(po1.id)).toMatchObject({ paid: 140000, status: "paid" });
    expect(after(po2.id)).toMatchObject({ paid: 10000, status: "pending" });
  });

  it("drops a deleted PO", () => {
    const [po1] = purchaseLots(db);
    const purchase = entries(db, "purchase", po1.id)[0];
    const d = mutate(db, owner, "void", { targetId: purchase.id }, "", day);
    expect(ledgerRows(d).some((row) => row.lotId === po1.id)).toBe(false);
  });
});

describe("ledger: Finance rows (V2-LED-18)", () => {
  const finance = (d: Database) =>
    ledgerRows(d).filter((row) => row.origin === "finance");
  /** What the Finance rows (the payments toward POs included) say was paid, against the money out. */
  const paid = (d: Database) =>
    ledgerRows(d)
      .filter((row) => row.origin === "finance")
      .reduce((a, row) => a + row.paid!, 0);
  const out = (d: Database) => outflows(d).reduce((a, o) => a + o.amount, 0);
  const pay = (d: Database, values: Record<string, string>, by = owner) =>
    mutate(
      registeredItems(d, { supplier: values.supplier || "" }, day),
      by,
      "pay",
      values,
      "",
      day,
    );

  it("puts every money-out line on a row, none of it twice", () => {
    expect(finance(db).length).toBeGreaterThan(0);
    expect(paid(db)).toBe(out(db));
    expect(
      finance(db).every((row) => !row.entry && row.status === "paid"),
    ).toBe(true);
    // Only a row of a `pay` note carries it (its attached file).
    expect(finance(db).some((row) => row.payNote)).toBe(true);
    expect(
      finance(db).every((row) => (row.payNote?.kind ?? "pay") === "pay"),
    ).toBe(true);
    // A branch's payment and a gift box's shipping fee are the shop project's.
    const d = mutate(
      pay(db, { category: "other", amount: "40" }, saladaeng),
      saladaeng,
      "influencerBox",
      { influencer: "ช่อง ก", boxes: "1", shippingFee: "60" },
      "",
      day,
    );
    expect(paid(d)).toBe(out(d));
    expect(finance(d).slice(0, 2)).toMatchObject([
      { item: "ค่าส่งกล่องแจก", itemType: "อื่นๆ", paid: 60 },
      { itemType: "อื่นๆ", paid: 40, purpose: "project", detail: "ศาลาแดง" },
    ]);
  });

  it("fills the supplier's POs first: only what they did not take is a row", () => {
    let d = mutate(
      seed,
      owner,
      "purchase",
      { supplier: "Foodiva", orderedKg: "10", price: "100" },
      "",
      day,
    );
    d = pay(d, { category: "meat", amount: "600", supplier: "Foodiva" });
    // The part a PO took: a row named as the PO, on the payment's date.
    expect(finance(d)).toMatchObject([
      { paid: 600, itemType: "วัตถุดิบ", vendor: "Foodiva", detail: "" },
    ]);
    d = pay(d, { category: "meat", amount: "700", supplier: "Foodiva" });
    // A supplier with no PO, and no supplier at all: the whole payment.
    d = pay(d, { category: "meat", amount: "50", supplier: "ร้านอื่น" });
    d = pay(d, { category: "rent", amount: "20", detail: "ค่าไฟ" });
    expect(ledgerRows(d).find((row) => row.source === "po")).toMatchObject({
      paid: 1000,
      status: "paid",
    });
    expect(finance(d)).toMatchObject([
      { paid: 20, item: "ค่าเช่า/น้ำไฟ", detail: "ค่าไฟ", purpose: "project" },
      { paid: 50, vendor: "ร้านอื่น", detail: "" },
      { paid: 300, vendor: "Foodiva", itemType: "วัตถุดิบ" },
      { paid: 400, vendor: "Foodiva", itemType: "วัตถุดิบ" },
      { paid: 600, vendor: "Foodiva", itemType: "วัตถุดิบ" },
    ]);
    expect(finance(d)[2].detail).toContain("700");
    expect(paid(d)).toBe(out(d));
    expect(ledgerSummary(ledgerRows(d), day.slice(0, 7))).toEqual({
      reserved: 0,
      waiting: 0,
      paid: 1370,
      paidBefore: 0,
      received: 0,
      receivedBefore: 0,
      pendingIn: { count: 0, amount: 0 },
    });
  });

  it("names the type after the pay category's nearest expense-form ประเภท", () => {
    const custom = { id: "consult", name: "ค่าที่ปรึกษา" };
    const d0 = {
      ...seed,
      config: {
        ...seed.config,
        payCategories: JSON.stringify([...payCategories(seed.config), custom]),
      },
    };
    // A new payroll pay is refused (ค่าแรง is an expense now); an older one is laid in the log.
    const oldPayroll: Database = {
      ...d0,
      entries: [
        ...d0.entries,
        {
          id: "old-payroll",
          kind: "pay",
          role: "owner",
          lotId: "",
          branch: "",
          date: day,
          at: `${day}T12:00:00.000Z`,
          values: { category: "payroll", amount: "1" },
        },
      ],
    };
    const types = Object.fromEntries(
      payCategories(d0.config).map((c) => [
        c.id,
        finance(
          c.id === "payroll"
            ? oldPayroll
            : pay(d0, { category: c.id, amount: "1" }),
        )[0].itemType,
      ]),
    );
    expect(types).toEqual({
      meat: "วัตถุดิบ",
      smoke: "วัตถุดิบ",
      packaging: "วัสดุบรรจุภัณฑ์",
      ingredient: "วัตถุดิบ",
      payroll: "ค่าแรง",
      rent: "ค่าใช้จ่ายรายเดือน",
      transport: "อื่นๆ",
      marketing: "อื่นๆ",
      capex: "สินทรัพย์",
      other: "อื่นๆ",
      consult: "อื่นๆ",
    });
    // The hand-jotted form offers its own seven types only; it does not offer the PO source.
    const form = fields("expense", seed, owner);
    expect(
      form.find((f) => f.key === "itemType")!.options!.map((o) => o.value),
    ).toEqual([
      "วัสดุบรรจุภัณฑ์",
      "วัตถุดิบ",
      "สินทรัพย์",
      "ค่าแรง",
      "ค่าใช้จ่ายรายเดือน",
      "อื่นๆ",
      "ถอนทุน",
    ]);
    expect(
      form.find((f) => f.key === "source")!.options!.map((o) => o.value),
    ).toEqual(["transfer", "credit"]);
  });

  it("reads the pay note's source, เงินโอน when it has none, always the project's", () => {
    // The pay form offers the expense form's sources, starts at เงินโอน, and none is fine.
    const source = (kind: "pay" | "expense") =>
      fields(kind, seed, owner).find((f) => f.key === "source");
    expect(source("pay")!.options).toEqual(source("expense")!.options);
    expect(source("pay")!.label).toBe("ประเภทบิล");
    expect(source("expense")!.label).toBe("ประเภทบิล");
    expect(defaults("pay")).toEqual({ source: "transfer" });
    let d = pay(seed, { category: "rent", amount: "1", source: "credit" });
    expect(d.entries.at(-1)!.values.missing).toBeUndefined();
    d = pay(d, { category: "other", amount: "2", source: "credit" }, saladaeng);
    d = pay(d, { category: "rent", amount: "3" });
    expect(d.entries.at(-1)!.values).toMatchObject({ source: "" });
    expect(d.entries.at(-1)!.values.missing).toBeUndefined();
    // A sale saved before 2026-12-13 with its branch expense (the form asks none now).
    d = mutate(d, saladaeng, "sale", {}, "", day);
    d = {
      ...d,
      entries: [
        ...d.entries.slice(0, -1),
        { ...d.entries.at(-1)!, values: { boxes: "1", expense: "4" } },
      ],
    };
    expect(
      finance(d).map((row) => [row.paid, row.source, row.sourceLabel]),
    ).toEqual([
      [4, "transfer", "เงินโอน"],
      [3, "transfer", "เงินโอน"],
      [2, "credit", "บัตรเครดิต"],
      [1, "credit", "บัตรเครดิต"],
    ]);
    expect(
      finance(d).every(
        (row) =>
          row.purpose === "project" && row.project === "Nerdnuea x LINE MAN",
      ),
    ).toBe(true);
    expect(() => pay(seed, { category: "rent", source: "po" })).toThrow();
  });

  it("stays out of Inventory", () => {
    const d = pay(seed, {
      category: "packaging",
      amount: "500",
      item: "m1",
      qty: "10",
      branch: "ศาลาแดง",
    });
    expect(finance(d)).toMatchObject([
      { item: "กล่องบรรจุ", qty: 10, project: "Nerdnuea x LINE MAN" },
    ]);
    expect(projectAssets(d)).toEqual([]);
  });
});

describe("ledger: summary", () => {
  it("holds the pending POs' unpaid remainders, and sums what was paid per month", () => {
    const rows = ledgerRows(db);
    const waiting = rows.filter(
      (row) => row.source === "po" && row.status === "pending",
    );
    expect(waiting.length).toBeGreaterThan(0);
    expect(ledgerSummary(rows, "2026-09")).toMatchObject({
      waiting: waiting.length,
      reserved: 322000 - 70000,
    });

    const jot = (d: Database, date: string, values: Record<string, string>) =>
      mutate(
        registeredItems(d, { item: "x", ...values }, date),
        owner,
        "expense",
        filled("expense", { item: "x", ...values }),
        "",
        date,
      );
    let d = jot(seed, "2026-01-05", { amount: "100" });
    d = jot(d, "2025-12-20", { amount: "50" });
    // The month before January is December of the year before.
    expect(ledgerSummary(ledgerRows(d), "2026-01")).toEqual({
      reserved: 0,
      waiting: 0,
      paid: 100,
      paidBefore: 50,
      received: 0,
      receivedBefore: 0,
      pendingIn: { count: 0, amount: 0 },
    });
  });

  it("keeps a row saved with the retired เงินสดย่อย source, with no source", () => {
    const d = mutate(
      registeredItems(seed, { item: "x" }, day),
      owner,
      "expense",
      filled("expense", { item: "x" }),
      "",
      day,
    );
    const old = {
      ...d,
      entries: d.entries.map((e) => ({
        ...e,
        values: { ...e.values, source: "petty" },
      })),
    };
    expect(ledgerRows(old)[0].source).toBe("");
    expect(() =>
      mutate(
        registeredItems(seed, { item: "x", source: "petty" }, day),
        owner,
        "expense",
        filled("expense", { item: "x", source: "petty" }),
        "",
        day,
      ),
    ).toThrow();
  });
});

describe("ค้างชำระ: an old payable (retired 2026-12-07)", () => {
  const date = "2026-09-03";
  // Laid in as an old note: no account may jot one any more.
  const billed: Database = {
    ...seed,
    entries: [
      ...seed.entries,
      {
        id: "old-payable",
        at: `${date}T09:00:00.000Z`,
        kind: "payable",
        role: "owner",
        lotId: "",
        branch: "",
        date,
        values: {
          itemType: "สินทรัพย์",
          item: "ค่าซ่อมตู้แช่",
          amount: "1000",
          vendor: "Foodiva",
        },
      },
    ],
  };
  const id = "old-payable";

  it("is jotted by nobody and offered nowhere", () => {
    for (const by of [owner, saladaeng])
      expect(() =>
        mutate(seed, by, "payable" as NoteKind, {}, "", date),
      ).toThrow("รายการชนิดนี้เลิกใช้แล้ว");
    expect(kindsForPage(owner, "accounting")).not.toContain("payable");
    expect(fields("pay", seed, owner).some((f) => f.key === "payableId")).toBe(
      false,
    );
  });

  it("is listed under ค้างชำระ no more, and an old payment naming it still pays it", () => {
    expect(ledgerPayables(ledgerRows(billed))).toEqual([]);
    const paid: Database = {
      ...billed,
      entries: [
        ...billed.entries,
        {
          id: "old-pay",
          at: "2026-09-05T09:00:00.000Z",
          kind: "pay",
          role: "owner",
          lotId: "",
          branch: "",
          date: "2026-09-05",
          values: { category: "other", payableId: id, amount: "400" },
        },
      ],
    };
    expect(ledgerPayables(ledgerRows(paid))).toEqual([]);
    expect(ledgerBook(ledgerRows(paid), 0)).toMatchObject([
      { amountOut: 400, row: { item: "ค่าซ่อมตู้แช่", vendor: "Foodiva" } },
    ]);
    // An edit of that old payment keeps the payable it paid; a new one names none.
    const edited = mutate(
      paid,
      owner,
      "entryEdit",
      { targetId: "old-pay", values: '{"amount":"300"}' },
      "",
      date,
    );
    expect(
      entries(edited, "pay").find((e) => e.id === "old-pay")?.values,
    ).toMatchObject({ payableId: id, amount: "300" });
    const fresh = mutate(
      seed,
      owner,
      "pay",
      { category: "other", payableId: id, amount: "50" },
      "",
      date,
    );
    expect(fresh.entries.at(-1)?.values.payableId).toBeUndefined();
  });
});

describe("ค้างชำระ: a payment from a PO's row pays that PO alone", () => {
  const po = (d: Database, kg: string) =>
    mutate(
      d,
      owner,
      "purchase",
      { supplier: "Foodiva", orderedKg: kg, price: "100" },
      "",
      "2026-09-01",
    );
  // Two POs of one supplier: 1000 (older) and 500.
  const two = po(po(seed, "10"), "5");
  const [older, newer] = purchaseLots(two).map((lot) => lot.id);
  const pay = (d: Database, amount: string, poLotId?: string) =>
    mutate(
      d,
      owner,
      "pay",
      {
        category: "meat",
        supplier: "Foodiva",
        amount,
        ...(poLotId && { poLotId }),
      },
      "",
      "2026-09-04",
    );
  const left = (d: Database) =>
    Object.fromEntries(
      ledgerPayables(ledgerRows(d)).map((x) => [x.lotId, x.amount]),
    );

  it("fills the PO it names, not the oldest of its supplier", () => {
    const d = pay(two, "200", newer);
    expect(last(d).values.poLotId).toBe(newer);
    expect(left(d)).toEqual({ [older]: 1000, [newer]: 300 });
    // A payment from Finance (no PO named) still fills oldest first.
    expect(left(pay(two, "200"))).toEqual({ [older]: 800, [newer]: 500 });
    // Finance's balance goes by supplier: the same either way.
    expect(supplierBalances(d)).toEqual(supplierBalances(pay(two, "200")));
  });

  it("closes the PO paid in full; what it does not take is a row of its own", () => {
    const d = pay(two, "600", newer);
    expect(left(d)).toEqual({ [older]: 1000 });
    const rows = ledgerRows(d);
    expect(rows.find((r) => r.origin === "po" && r.id === newer)).toMatchObject(
      {
        status: "paid",
        paid: 500,
      },
    );
    expect(
      rows
        .filter((r) => r.payNote?.id === last(d).id)
        .map((r) => r.paid)
        .sort(),
    ).toEqual([100, 500]);
  });

  it("falls back to the supplier's oldest PO once its PO is gone", () => {
    const d = pay(two, "200", newer);
    const gone = deleteLot(d, owner, newer, "2026-09-05").db;
    expect(left(gone)).toEqual({ [older]: 800 });
  });
});

describe("the book: only money that really moved", () => {
  it("one supplier payment filling two POs gives a row per PO", () => {
    const po = (d: Database) =>
      mutate(
        d,
        owner,
        "purchase",
        { supplier: "Foodiva", orderedKg: "10", price: "100" },
        "",
        "2026-09-01",
      );
    let d = po(po(seed));
    // Nothing paid: the POs are owed, not in the book.
    expect(ledgerBook(ledgerRows(d), 0)).toEqual([]);
    d = mutate(
      d,
      owner,
      "pay",
      { category: "meat", amount: "1500", supplier: "Foodiva" },
      "",
      "2026-09-04",
    );
    const book = ledgerBook(ledgerRows(d), 0);
    expect(book.map((line) => line.row.paid)).toEqual([500, 1000]);
    expect(
      book.every(
        (line) =>
          line.row.date === "2026-09-04" &&
          line.row.itemType === "วัตถุดิบ" &&
          line.row.vendor === "Foodiva" &&
          line.row.payNote?.id === last(d).id,
      ),
    ).toBe(true);
    expect(new Set(book.map((line) => line.row.id)).size).toBe(2);
    expect(book[0].balance).toBe(-1500);
  });

  it("counts an old expense jotted รอจ่าย as paid", () => {
    const d = mutate(
      registeredItems(seed, { item: "x" }, day),
      owner,
      "expense",
      filled("expense", { item: "x", amount: "250" }),
      "",
      day,
    );
    const old = {
      ...d,
      entries: d.entries.map((e) =>
        e.kind === "expense"
          ? { ...e, values: { ...e.values, status: "pending" } }
          : e,
      ),
    };
    expect(ledgerRows(old)[0]).toMatchObject({ status: "paid", paid: 250 });
    expect(ledgerBook(ledgerRows(old), 0)[0].balance).toBe(-250);
    expect(ledgerPayables(ledgerRows(old))).toEqual([]);
    // The form has no สถานะ any more.
    expect(fields("expense", seed, owner).some((f) => f.key === "status")).toBe(
      false,
    );
  });
});

describe("Inventory: what the project owns", () => {
  it("lists only packaging bought for the project and preserves other Accounting rows", () => {
    const buy = (d: Database, values: Record<string, string>) =>
      mutate(
        registeredItems(
          d,
          { purpose: "project", project: "Nerdnuea x LINE MAN", ...values },
          "2026-01-05",
        ),
        owner,
        "expense",
        filled("expense", {
          purpose: "project",
          project: "Nerdnuea x LINE MAN",
          ...values,
        }),
        "",
        "2026-01-05",
      );
    let d = buy(seed, {
      itemType: "สินทรัพย์",
      item: "ตู้เย็น",
      amount: "9000",
    });
    d = buy(d, {
      itemType: "วัสดุบรรจุภัณฑ์",
      item: "กล่องบรรจุ",
      qty: "50",
      amount: "500",
    });
    d = buy(d, {
      itemType: "วัสดุบรรจุภัณฑ์",
      item: "กล่องบรรจุ",
      qty: "30",
      amount: "300",
    });
    // Not the project's: the office's, another project's.
    d = buy(d, {
      itemType: "สินทรัพย์",
      item: "โต๊ะ",
      amount: "1500",
      purpose: "company",
    });
    d = buy(d, {
      itemType: "สินทรัพย์",
      item: "ป้าย",
      amount: "800",
      project: "Nerdnuea x Paragon",
    });
    // ค่าแรง (the employee) and อื่นๆ are typed: never stock.
    for (const [itemType, item] of [
      ["ค่าแรง", "พี่เอ"],
      ["ค่าแรง", "น้องฝน"],
      ["อื่นๆ", "expense-อื่นๆ"],
      ["อื่นๆ", "ค่าเดินทาง"],
    ]) {
      d = buy(d, { itemType, item, qty: "1", amount: "100" });
    }
    const accounting = ledgerRows(d);
    expect(projectAssets(d)).toMatchObject([
      {
        type: "วัสดุบรรจุภัณฑ์",
        // The material of Settings: its SKU.
        rows: [{ sku: "MAT-0001", qty: 80, paid: 800, times: 2 }],
      },
    ]);
    expect(projectAssets(d)).toHaveLength(1);
    expect(ledgerRows(d)).toEqual(accounting);
    expect(ledgerSummary(ledgerRows(d), "2026-01")).toMatchObject({
      paid: 12500,
    });
    expect(accounting.find((row) => row.item === "ตู้เย็น")).toMatchObject({
      paid: 9000,
    });
    expect(accounting.filter((row) => row.paid === 100)).toHaveLength(4);
  });
});

describe("central warehouse: stock per place", () => {
  // A standalone SKU (ตู้เย็น, เก้าอี้) is bought as an asset; a material names its type.
  const buy = (d: Database, values: Values, date = "2026-09-01") =>
    mutate(
      registeredItems(
        d,
        {
          purpose: "project",
          project: "Nerdnuea x LINE MAN",
          itemType: "สินทรัพย์",
          ...values,
        },
        date,
      ),
      owner,
      "expense",
      filled("expense", {
        purpose: "project",
        project: "Nerdnuea x LINE MAN",
        itemType: "สินทรัพย์",
        ...values,
      }),
      "",
      date,
    );
  const send = (d: Database, values: Values, date = "2026-09-02") =>
    mutate(d, owner, "transfer", { from: "central", ...values }, "", date);
  const receive = (d: Database, by: Actor, transferId: string) =>
    mutate(d, by, "transferReceive", { transferId }, "", "2026-09-04");
  const edit = (d: Database, id: string, values: Values) =>
    mutate(
      d,
      owner,
      "entryEdit",
      { targetId: id, values: JSON.stringify(values), reason: "แก้ไข" },
      "",
      day,
    );
  const line = (d: Database, sku: string) =>
    stockLines(d, day).find((row) => row.sku === sku)!;
  // The first ledger item bought on the seed (the materials hold MAT-0001 to MAT-0023).
  const fridge = "AST-0001";

  it("an expense of the project goes into its warehouse, the central one unless it names a branch", () => {
    let d = buy(seed, { item: "ตู้เย็น", qty: "3" });
    expect(last(d).branch).toBe("");
    d = buy(d, { item: "ตู้เย็น", qty: "2", warehouse: "มีนบุรี" });
    // Stamped with the branch, so its stock line reaches that branch's copy.
    expect(last(d).branch).toBe("มีนบุรี");
    // Not stock: the office's, another project's. One with no quantity is refused.
    d = buy(d, { item: "ตู้เย็น", qty: "9", purpose: "company" });
    d = buy(d, { item: "ตู้เย็น", qty: "9", project: "Nerdnuea x Paragon" });
    expect(() => buy(d, { item: "ตู้เย็น", qty: "" })).toThrow(
      "กรอกจำนวน/น้ำหนัก",
    );
    expect(line(d, fridge)).toEqual({
      sku: fridge,
      name: "ตู้เย็น",
      materialId: "",
      // The seed's Paragon booth (pt-1) is a place too.
      at: { central: 3, ศาลาแดง: 0, มีนบุรี: 2, "pt-1": 0 },
    });
    // Every Settings material is a line, bought or not.
    expect(stockLines(seed, day)).toHaveLength(23);
    expect(line(seed, "MAT-0001")).toMatchObject({
      name: "กล่องบรรจุ",
      materialId: "m1",
      at: { central: 0, ศาลาแดง: 0, มีนบุรี: 0 },
    });
  });

  it("an edited or deleted expense moves the balance with it", () => {
    let d = buy(seed, { item: "ตู้เย็น", qty: "3" });
    const id = last(d).id;
    d = edit(d, id, { qty: "5" });
    expect(line(d, fridge).at.central).toBe(5);
    // Into a branch it goes by a transfer: the entry's branch is fixed when it is saved.
    expect(() => edit(d, id, { warehouse: "มีนบุรี" })).toThrow(
      "แก้เป็นคลังของสาขาอื่นไม่ได้",
    );
    d = mutate(d, owner, "void", { targetId: id }, "", day);
    // Nothing names the SKU any more.
    expect(line(d, fridge)).toBeUndefined();
    // One bought into a branch may be edited back to the central warehouse.
    d = buy(seed, { item: "ตู้เย็น", qty: "2", warehouse: "มีนบุรี" });
    d = edit(d, last(d).id, { warehouse: "central" });
    expect(line(d, fridge).at).toMatchObject({ central: 2, มีนบุรี: 0 });
  });

  it("a move is saved only whole: item, source, destination and quantity (UX-07)", () => {
    const d = buy(seed, { item: "ตู้เย็น", qty: "3" });
    const whole = { item: "ตู้เย็น", to: "ศาลาแดง", qty: "1" };
    expect(() => send(d, { ...whole, item: "" })).toThrow("กรอกรายการ");
    expect(() => send(d, { ...whole, from: "" })).toThrow("เลือกต้นทาง");
    expect(() => send(d, { ...whole, to: "" })).toThrow("เลือกปลายทาง");
    expect(() => send(d, { ...whole, qty: "" })).toThrow("กรอกจำนวน");
    expect(last(send(d, whole)).values.missing ?? "").toBe("");
  });

  it("a transfer to a branch arrives by its receipt (T10), an old one at once; a balance may go below zero", () => {
    let d = buy(seed, { item: "ตู้เย็น", qty: "3" });
    d = send(d, { item: "ตู้เย็น", to: "ศาลาแดง", qty: "1" });
    expect(last(d)).toMatchObject({
      role: "owner",
      branch: "",
      values: {
        item: "ตู้เย็น",
        itemName: "ตู้เย็น",
        sku: fridge,
        from: "central",
        to: "ศาลาแดง",
        receipt: "1",
        transferNumber: "MV-2026-0001",
      },
    });
    d = receiveAll(d);
    expect(line(d, fridge).at).toEqual({
      central: 2,
      ศาลาแดง: 1,
      มีนบุรี: 0,
      "pt-1": 0,
    });
    // Over-allocated. One saved before 2026-12-12 (no `receipt`) is there at once.
    d = oldConfirm(send(d, { item: "ตู้เย็น", to: "มีนบุรี", qty: "4" }));
    const sent = last(d).id;
    expect(line(d, fridge).at).toEqual({
      central: -2,
      ศาลาแดง: 1,
      มีนบุรี: 4,
      "pt-1": 0,
    });
    // It waits for no receipt: one is refused. The Owner's own account jots none.
    expect(() => receive(d, minburi, sent)).toThrow(
      "ไม่พบรายการย้ายที่รอสาขานี้ยืนยันรับ",
    );
    expect(() => receive(d, owner, sent)).toThrow(
      "บัญชีนี้ไม่มีสิทธิ์จดรายการนี้",
    );
    // An old receipt stays readable and moves nothing. Only the Owner edits it, its date
    // and note, never the transfer it is of; the branch or the Owner deletes it.
    const got: Database = {
      ...d,
      entries: [
        ...d.entries,
        {
          id: "old-receipt",
          kind: "transferReceive",
          role: "branch",
          lotId: "",
          branch: "มีนบุรี",
          date: "2026-09-04",
          at: "09:00",
          values: { transferId: sent },
        },
      ],
    };
    expect(line(got, fridge)).toEqual(line(d, fridge));
    const receipt = { targetId: "old-receipt" };
    expect(() => mutate(got, minburi, "entryEdit", receipt, "", day)).toThrow(
      "รายการชนิดนี้แก้ไขย้อนหลังไม่ได้",
    );
    expect(
      last(
        mutate(
          got,
          owner,
          "entryEdit",
          { ...receipt, values: '{"note":"x"}', reason: "แก้" },
          "",
          day,
        ),
      ).values["to.note"],
    ).toBe("x");
    const back = mutate(
      got,
      minburi,
      "void",
      { ...receipt, reason: "ลบ" },
      "",
      day,
    );
    expect(line(back, fridge)).toEqual(line(d, fridge));
    // Branch to branch (by its receipt), and back to the central warehouse (there at once,
    // whatever is asked).
    d = receiveAll(
      send(got, {
        item: "ตู้เย็น",
        from: "ศาลาแดง",
        to: "มีนบุรี",
        qty: "1",
      }),
    );
    d = send(d, {
      item: "ตู้เย็น",
      from: "มีนบุรี",
      to: "central",
      qty: "2",
      receive: "confirm",
    });
    // The retired 「การรับของ」 is no field: a value given for it is not saved.
    expect(last(d).values.receive).toBeUndefined();
    expect(line(d, fridge).at).toEqual({
      central: 0,
      ศาลาแดง: 0,
      มีนบุรี: 3,
      "pt-1": 0,
    });
    // The Owner edits and deletes one.
    expect(line(edit(d, last(d).id, { qty: "3" }), fridge).at.central).toBe(1);
    const gone = mutate(
      d,
      owner,
      "void",
      { targetId: last(d).id, reason: "ลบ" },
      "",
      day,
    );
    expect(line(gone, fridge).at).toMatchObject({ central: -2, มีนบุรี: 5 });
  });

  it("a material's transfers come in by themselves on its sheet on their date", () => {
    const m1 = (x: Database, date = day) =>
      branchItem(x, "ศาลาแดง", "m1", date);
    // The material's name: its SKU.
    let d = buy(seed, {
      itemType: "วัสดุบรรจุภัณฑ์",
      item: "กล่องบรรจุ",
      qty: "100",
    });
    expect(last(d).values.sku).toBe("MAT-0001");
    d = receiveAll(
      send(d, { item: "กล่องบรรจุ", to: "ศาลาแดง", qty: "40" }, "2026-09-02"),
    );
    expect(m1(d, "2026-09-02")).toMatchObject({
      opening: 0,
      autoReceived: 40,
      remaining: 40,
    });
    // Sent back to the central warehouse: out of the branch that day.
    d = send(
      d,
      { item: "กล่องบรรจุ", from: "ศาลาแดง", to: "central", qty: "5" },
      "2026-09-04",
    );
    expect(m1(d, "2026-09-04")).toMatchObject({
      opening: 40,
      autoReceived: -5,
      remaining: 35,
    });
    d = buy(
      d,
      {
        itemType: "วัสดุบรรจุภัณฑ์",
        item: "กล่องบรรจุ",
        qty: "20",
        warehouse: "ศาลาแดง",
      },
      "2026-09-05",
    );
    // One saved before 2026-12-12 (no `receipt`): in on its own date all the same.
    d = oldConfirm(
      send(d, { item: "กล่องบรรจุ", to: "ศาลาแดง", qty: "7" }, "2026-09-05"),
    );
    expect(m1(d, "2026-09-05").autoReceived).toBe(27);
    expect(m1(d).remaining).toBe(62);
    expect(line(d, "MAT-0001")).toMatchObject({
      materialId: "m1",
      at: { central: 58, ศาลาแดง: 62, มีนบุรี: 0 },
    });
    expect(branchItem(d, "มีนบุรี", "m1", day).remaining).toBe(0);
  });

  it("mutate refuses a place or an item that is not there, the same place twice, and the wrong account", () => {
    const d = buy(seed, { item: "ตู้เย็น", qty: "3" });
    const refused: [Values, string][] = [
      [{ item: "โต๊ะ", to: "มีนบุรี", qty: "1" }, "ไม่พบรายการนี้"],
      [
        { item: "ตู้เย็น", from: "ลาดพร้าว", to: "มีนบุรี", qty: "1" },
        "ไม่พบต้นทางที่เลือก",
      ],
      [{ item: "ตู้เย็น", to: "ลาดพร้าว", qty: "1" }, "ไม่พบปลายทางที่เลือก"],
      [
        { item: "ตู้เย็น", to: "central", qty: "1" },
        "ต้นทางและปลายทางเป็นที่เดียวกันไม่ได้",
      ],
      [{ item: "ตู้เย็น", to: "มีนบุรี", qty: "x" }, "จำนวน"],
    ];
    for (const [values, message] of refused)
      expect(() => send(d, values), JSON.stringify(values)).toThrow(message);
    expect(() =>
      mutate(
        d,
        minburi,
        "transfer",
        { item: "ตู้เย็น", to: "มีนบุรี" },
        "",
        day,
      ),
    ).toThrow("บัญชีนี้ไม่มีสิทธิ์จดรายการนี้");
    // A move is saved only whole (UX-07, 2026-12-12).
    expect(() => mutate(d, owner, "transfer", {}, "", day)).toThrow(
      "กรอกรายการ",
    );
    // Matched as a ledger item is: outer spaces and case aside.
    expect(
      last(send(d, { item: " ตู้เย็น ", to: "มีนบุรี", qty: "1" })).values,
    ).toMatchObject({ item: "ตู้เย็น", sku: fridge });
    // An edit that changes the item takes its SKU and name along; a rename does not stop one.
    let other = buy(d, { item: "เก้าอี้", qty: "1" });
    other = send(other, { item: "ตู้เย็น", to: "มีนบุรี", qty: "1" });
    const moved = last(other).id;
    other = edit(other, moved, { item: "เก้าอี้" });
    expect(entries(other, "transfer")[0].values).toMatchObject({
      item: "เก้าอี้",
      itemName: "เก้าอี้",
      sku: "AST-0002",
    });
    other = mutate(
      other,
      owner,
      "config",
      { skuNames: JSON.stringify([{ sku: "AST-0002", name: "เก้าอี้พับ" }]) },
      "",
      day,
    );
    other = edit(other, moved, { qty: "2" });
    expect(entries(other, "transfer")[0].values).toMatchObject({
      itemName: "เก้าอี้พับ",
      sku: "AST-0002",
      qty: "2",
    });
    expect(() => edit(other, moved, { item: "ไม่มี" })).toThrow(
      "ไม่พบรายการนี้",
    );
    // A receipt names a move waiting for this branch: not another branch's, not none.
    const now = send(d, { item: "ตู้เย็น", to: "มีนบุรี", qty: "1" });
    expect(() => receive(now, saladaeng, last(now).id)).toThrow(
      "ไม่พบรายการย้ายที่รอสาขานี้ยืนยันรับ",
    );
    expect(() => receive(now, minburi, "")).toThrow(
      "ไม่พบรายการย้ายที่รอสาขานี้ยืนยันรับ",
    );
    expect(() => receive(now, minburi, "nope")).toThrow(
      "ไม่พบรายการย้ายที่รอสาขานี้ยืนยันรับ",
    );
  });

  it("a branch's copy works out its own stock and names what it was sent", () => {
    let d = buy(seed, { item: "ตู้เย็น", qty: "3", amount: "9000" });
    d = buy(d, {
      item: "เก้าอี้",
      qty: "4",
      warehouse: "มีนบุรี",
      amount: "800",
    });
    d = receiveAll(send(d, { item: "ตู้เย็น", to: "มีนบุรี", qty: "1" }));
    d = oldConfirm(send(d, { item: "ตู้เย็น", to: "มีนบุรี", qty: "2" }));
    d = receiveAll(send(d, { item: "ตู้เย็น", to: "ศาลาแดง", qty: "1" }));
    const copy = scopeDatabase(d, ["มีนบุรี"]);
    expect(copy.entries.some((entry) => entry.branch === "ศาลาแดง")).toBe(
      false,
    );
    expect(
      copy.entries.some(
        (entry) =>
          entry.values.amount === "9000" || entry.values.amount === "800",
      ),
    ).toBe(false);
    const own = (x: Database) =>
      stockLines(x, day)
        .filter((row) => !row.materialId)
        .map((row) => [row.name, row.at["มีนบุรี"]]);
    expect(own(copy)).toEqual([
      ["เก้าอี้", 4],
      ["ตู้เย็น", 3],
    ]);
    expect(own(d).sort()).toEqual(own(copy).sort());
  });
});

describe("Old lots", () => {
  it("a note on an old PO leaves it old", () => {
    const po = purchaseLots(db)[0];
    const flagged: Database = {
      ...db,
      lots: db.lots.map((lot) =>
        lot.id === po.id ? { ...lot, old: true } : lot,
      ),
    };
    const target = entries(flagged, "purchase", po.id).at(-1)!;
    const next = mutate(
      flagged,
      owner,
      "entryEdit",
      { targetId: target.id, values: JSON.stringify({ note: "จากไฟล์เดิม" }) },
      "",
      day,
    );
    expect(next.lots.find((lot) => lot.id === po.id)).toMatchObject({
      old: true,
      values: { note: "จากไฟล์เดิม" },
    });
  });

  it("an old PO raises no to-do", () => {
    // A PO เนื้อ with no weight and no price, a PO รมควัน with no round.
    let d = mutate(seed, owner, "purchase", { supplier: "Foodiva" }, "", day);
    d = mutate(d, owner, "smokeOrder", { rawKg: "60" }, "", day);
    const about = (from: Database) =>
      todos(from, owner, day)
        .filter((todo) => todo.lotId || todo.editId)
        .map((todo) => todo.text);
    expect(about(d)).toEqual(
      expect.arrayContaining([
        `${shipments(d)[0].poId}: ยังไม่ได้จด ส่งไปรมควัน`,
        expect.stringMatching(/^PO เนื้อ .*: ยังไม่ได้จด 2 ช่อง$/),
      ]),
    );
    const flagged: Database = {
      ...d,
      lots: d.lots.map((lot) => ({ ...lot, old: true })),
    };
    expect(about(flagged)).toEqual([]);
    expect(todos(flagged, owner, day)).toHaveLength(
      todos(d, owner, day).length - about(d).length,
    );
  });

  it("an old lot holds no stock, and keeps its own figures", () => {
    // Twice the same: a PO เนื้อ of 100 kg, 60 sent, 30 back, 10 received by the branch.
    let d = seed;
    const jot = (
      by: Actor,
      kind: NoteKind,
      values: Record<string, string>,
      lotId = "",
    ) => {
      d = mutate(d, by, kind, values, lotId, day);
      return d.entries.at(-1)!.lotId;
    };
    const chain = () => {
      const po = jot(owner, "purchase", { orderedKg: "100", price: "500" });
      const lot = jot(owner, "smokeOrder", { rawKg: "60" });
      jot(owner, "dispatch", { dispatchKg: "60", poLotId: po }, lot);
      jot(owner, "smoked", { smokedKg: "30", boxes: "10" }, lot);
      jot(owner, "smokingInvoice", { netPayable: "6000" }, lot);
      jot(saladaeng, "receive", { kg: "10" }, lot);
      return [po, lot];
    };
    const old = chain();
    const [po, lot] = chain();
    const ids = (from: Database) => {
      const { held, central } = meatStock(from);
      return [
        ...held.map((row) => row.lot.id),
        ...central.map((i) => i.lot.id),
      ];
    };
    expect(ids(d)).toEqual([old[0], po, old[1], lot]);
    const meat = (from: Database) =>
      branchItem(from, "ศาลาแดง", "meat", day).remaining;
    expect(meat(d)).toBe(20);

    const flagged: Database = {
      ...d,
      lots: d.lots.map((each) =>
        old.includes(each.id) ? { ...each, old: true } : each,
      ),
    };
    // The Stock page: only the new PO เนื้อ (40 kg at the seller) and PO รมควัน (20 kg).
    const stock = meatStock(flagged);
    expect(stock.held.map((row) => [row.lot.id, row.kg])).toEqual([[po, 40]]);
    expect(stock.central.map((info) => [info.lot.id, info.centralKg])).toEqual([
      [lot, 20],
    ]);
    // A receipt of the old lot adds nothing to the branch; the scoped copy says the same.
    expect(meat(flagged)).toBe(10);
    expect(meat(scopeDatabase(flagged, ["ศาลาแดง"]))).toBe(10);
    // Cost and money read the same figures as before.
    for (const id of old) {
      expect(poInfo(flagged, id)).toEqual(poInfo(d, id));
      expect(lotInfo(flagged, id)).toEqual({
        ...lotInfo(d, id),
        lot: flagged.lots.find((each) => each.id === id),
      });
    }
    expect(lotInfo(flagged, old[1])).toMatchObject({
      backKg: 30,
      centralKg: 20,
      costPerKg: 1200,
    });
    expect(poInfo(flagged, old[0]).heldKg).toBe(40);
    expect(boxCost(flagged)).toEqual(boxCost(d));
    expect(supplierBalances(flagged)).toEqual(supplierBalances(d));
    expect(monthPl(flagged, day.slice(0, 7))).toEqual(
      monthPl(d, day.slice(0, 7)),
    );
  });
});

describe("income (V2-PAY-09)", () => {
  const month = "2026-09";
  const span = [month, `${month}~`] as const;
  // LINE MAN takes 10%: of the ฿1,000 sold it owes ฿900.
  // A sale saved before the lines, LINE MAN's money as jotted.
  const jotted = mutate(seed, saladaeng, "sale", {}, "", day);
  const sold: Database = {
    ...jotted,
    entries: [
      ...jotted.entries.slice(0, -1),
      { ...jotted.entries.at(-1)!, values: { lineMan: "1000" } },
    ],
  };
  const income = (values: Values, d = sold, date = day) =>
    mutate(d, owner, "income", filled("income", values), "", date);
  const lineMan = (d: Database) =>
    receivables(d).channels.find((c) => c.key === "lineMan")!;

  it("is the Owner's: a branch may not jot it, and never receives it", () => {
    expect(() =>
      mutate(
        sold,
        saladaeng,
        "income",
        filled("income", { amount: "1" }),
        "",
        day,
      ),
    ).toThrow("บัญชีนี้ไม่มีสิทธิ์จดรายการนี้");
    const d = income({ item: "สาขาศาลาแดง", amount: "500" });
    expect(scopeDatabase(d, ["ศาลาแดง"]).entries.map((e) => e.kind)).toEqual([
      "sale",
    ]);
  });

  it("other income raises the revenue and the profit, not the sales", () => {
    const before = monthPl(sold, month);
    const d = income({ item: "สาขาศาลาแดง", amount: "500" });
    expect(monthPl(d, month)).toEqual({
      ...before,
      otherIncome: 500,
      byIncome: { สาขาศาลาแดง: 500 },
      income: 500,
      profit: before.profit + 500,
    });
    expect(cashBetween(d, ...span)).toMatchObject({
      salesReceived: 0,
      otherReceived: 500,
      received: 500,
      paid: 0,
    });
  });

  it("a sales receipt is the revenue (after GP), and lowers what its channel owes", () => {
    expect(lineMan(sold)).toEqual({
      key: "lineMan",
      name: "LINE MAN",
      sold: 900,
      received: 0,
      left: 900,
      jotted: false,
      complete: true,
    });
    const d = income({
      incomeType: "sales",
      channel: "lineMan",
      amount: "600",
    });
    // Every field shown is filled: nothing is left to jot.
    expect(last(d).values.missing).toBeUndefined();
    const before = monthPl(sold, month);
    expect(monthPl(d, month)).toEqual({
      ...before,
      sales: 600,
      income: 600,
      byChannel: { lineMan: 600 },
      profit: before.profit + 600,
    });
    expect(cashBetween(d, ...span)).toMatchObject({
      salesReceived: 600,
      otherReceived: 0,
      received: 600,
    });
    expect(lineMan(d)).toMatchObject({
      received: 600,
      left: 300,
      jotted: true,
    });
    // One row per channel of Settings: the seed has four (2026-12-13).
    expect(receivables(d).channels).toHaveLength(4);
    // A new one must name its channel; an older one naming none has a row of its own.
    expect(() => income({ incomeType: "sales", amount: "50" }, d)).toThrow(
      "เลือกช่องทางขาย",
    );
    const loose = {
      ...d,
      entries: [
        ...d.entries,
        {
          ...last(d),
          id: "loose",
          values: { ...last(d).values, channel: "", amount: "50" },
        },
      ],
    };
    expect(receivables(loose).channels.at(-1)).toEqual({
      key: "",
      name: "ไม่ระบุช่องทาง",
      sold: 0,
      received: 50,
      left: -50,
      jotted: true,
      // Money in against nothing sold: the base is missing, no รับเกิน yet (UX-15).
      complete: false,
    });
    // The old books' sales, already after GP, are what that row sold.
    const old = {
      ...loose,
      entries: [
        ...loose.entries,
        {
          ...loose.entries.find((e) => e.kind === "sale")!,
          id: "old",
          values: { "sales.legacy": "50" },
        },
      ],
    };
    expect(receivables(old).channels.at(-1)).toMatchObject({
      sold: 50,
      left: 0,
      complete: true,
    });
    expect(receivables(old).since).toBe(day);
    // A sale with pieces and no money leaves every row waiting for its base (T05).
    const noPrice = mutate(
      old,
      owner,
      "config",
      { productMoney: JSON.stringify([{ id: "box", price: "", cost: "" }]) },
      "",
      day,
    );
    const unpriced = mutate(
      noPrice,
      saladaeng,
      "sale",
      { "qty.box.lineMan": "10" },
      "",
      day,
    );
    expect(last(unpriced).values["price.box.lineMan"]).toBe("");
    expect(receivables(unpriced).channels.every((c) => !c.complete)).toBe(true);
    expect(lineMan(old).sold).toBe(900);
  });

  it("has no สถานะ, and one without an amount is refused", () => {
    // A status typed in is not a field of the form: it is not saved.
    const d = income({ item: "อื่นๆ", amount: "70", status: "pending" });
    expect(last(d).values.status).toBeUndefined();
    expect(() => income({ item: "อื่นๆ", amount: "" }, sold)).toThrow(
      "กรอกยอดรับ",
    );
  });

  it("a project's P&L leaves out the office's income", () => {
    let d = income({ item: "อื่นๆ", amount: "40" });
    d = income(
      {
        item: "อื่นๆ",
        amount: "500",
        purpose: "project",
        project: shopProject,
      },
      d,
    );
    d = income(
      {
        item: "อื่นๆ",
        amount: "7",
        purpose: "project",
        project: "Nerdnuea x Paragon",
      },
      d,
    );
    expect(monthPl(d, month).otherIncome).toBe(547);
    expect(monthPl(d, month, shopProject)).toMatchObject({
      sales: 0,
      otherIncome: 500,
      byIncome: { อื่นๆ: 500 },
      income: 500,
    });
  });

  it("an expense paid on Accounting is money out: of its project, and all of them in the shop's", () => {
    const expense = (values: Values, d: Database) =>
      mutate(
        registeredItems(d, values, day),
        owner,
        "expense",
        filled("expense", values),
        "",
        day,
      );
    const project = { purpose: "project", project: shopProject };
    let d = expense(
      {
        ...project,
        itemType: "วัสดุบรรจุภัณฑ์",
        item: "กล่องบรรจุ",
        amount: "300",
      },
      seed,
    );
    d = expense(
      { ...project, itemType: "สินทรัพย์", item: "ตู้เย็น", amount: "1000" },
      d,
    );
    d = expense(
      {
        ...project,
        itemType: "ค่าแรง",
        item: "พี่เอ",
        amount: "50",
      },
      d,
    );
    d = expense({ itemType: "อื่นๆ", amount: "70" }, d); // บริษัทส่วนกลาง
    expect(monthPl(d, month, shopProject)).toMatchObject({
      byCategory: { packaging: 300, capex: 1000, payroll: 50 },
      opex: 350,
      capex: 1000,
      profit: -350,
    });
    expect(monthPl(d, month)).toMatchObject({ opex: 420, profit: -420 });
    expect(cashBetween(d, ...span, shopProject).paid).toBe(1350);
    expect(cashBetween(d, ...span).paid).toBe(1420);
  });

  it("a project's cash counts only the money in jotted for it, sales receipts too", () => {
    const mine = { purpose: "project", project: shopProject };
    let d = income({ item: "อื่นๆ", amount: "40" });
    d = income({ item: "อื่นๆ", amount: "500", ...mine }, d);
    d = income(
      {
        item: "อื่นๆ",
        amount: "7",
        purpose: "project",
        project: "Nerdnuea x Paragon",
      },
      d,
    );
    d = income(
      { incomeType: "sales", channel: "lineMan", amount: "600", ...mine },
      d,
    );
    d = income({ incomeType: "sales", channel: "lineMan", amount: "90" }, d);
    d = mutate(d, owner, "pay", { amount: "30" }, "", day);
    expect(cashBetween(d, ...span)).toMatchObject({ received: 1237, paid: 30 });
    expect(cashBetween(d, ...span, shopProject)).toMatchObject({
      salesReceived: 600,
      otherReceived: 500,
      received: 1100,
      paid: 30,
    });
  });

  it("is a money-in row of the ledger, apart from what was paid", () => {
    let d = mutate(
      registeredItems(sold, { item: "a", amount: "80" }, day),
      owner,
      "expense",
      filled("expense", { itemType: "อื่นๆ", item: "a", amount: "80" }),
      "",
      day,
    );
    d = income({ item: "สาขาศาลาแดง", customer: "LINE MAN", amount: "500" }, d);
    d = income({ incomeType: "sales", channel: "lineMan", amount: "600" }, d);
    d = income({ item: "อื่นๆ", amount: "5" }, d, "2026-08-31");
    const rows = ledgerRows(d);
    expect(rows.filter((row) => row.direction === "in")).toMatchObject([
      // A sales receipt's item is picked now (it was its channel's name when empty).
      { itemType: "ยอดขาย", item: "อื่นๆ", paid: 600 },
      {
        origin: "manual",
        itemType: "อื่นๆ",
        item: "สาขาศาลาแดง",
        vendor: "LINE MAN",
        paid: 500,
        statusLabel: "รับแล้ว",
        purpose: "company",
      },
      { item: "อื่นๆ" },
    ]);
    expect(rows.find((row) => row.item === "a")).toMatchObject({
      direction: "out",
      statusLabel: "จ่ายแล้ว",
    });
    expect(ledgerSummary(rows, month)).toMatchObject({
      paid: 80,
      received: 1100,
      receivedBefore: 5,
      pendingIn: { count: 0, amount: 0 },
    });
    expect(projectAssets(d)).toEqual([]);
  });

  it("the sample: LINE MAN has paid all but the last week", () => {
    const { channels, pending } = receivables(db);
    expect(channels.map((c) => c.key)).toEqual([
      "lineMan",
      "sales.grab",
      "sales.cash",
      "sales.qr",
    ]);
    expect(channels[0].jotted).toBe(true);
    expect(channels[0].received).toBeCloseTo(469917, 0);
    // 2026-12-13: sold is the pieces × price after GP (saleLines), not what LINE MAN reported.
    expect(channels[0].left).toBeCloseTo(121023, 1);
    expect(pending).toEqual({ count: 0, amount: 0 });
    expect(plBetween(db, "2026", "2026~").otherIncome).toBeCloseTo(34662.35, 2);
    expect(plBetween(db, "2026", "2026~", shopProject).otherIncome).toBe(34250);
  });
});

describe("Stock: จัดสรร smoked meat from Foodiva to a branch", () => {
  const lot = shipments(db).map((l) => lotInfo(db, l.id))[0];
  const meat = (d: Database, branch: string) =>
    branchItem(d, branch, "meat", day).remaining;
  const send = (d: Database, values: Values) =>
    mutate(d, owner, "transfer", values, lot.lot.id, day);

  it("leaves Foodiva at once and reaches the branch by its receipt (an old one at once)", () => {
    expect(lot.centralKg).toBe(14);
    let d = send(db, { to: "ศาลาแดง", qty: "5" });
    expect(last(d)).toMatchObject({
      lotId: lot.lot.id,
      values: {
        from: "foodiva",
        sku: "",
        itemName: `เนื้อรมควัน ${lot.lot.poId}`,
        receipt: "1",
      },
    });
    d = receiveAll(d);
    expect(lotInfo(d, lot.lot.id).centralKg).toBe(9);
    expect(meat(d, "ศาลาแดง")).toBe(meat(receiveAll(db), "ศาลาแดง") + 5);
    // No SKU: no warehouse's balance moves.
    expect(stockLines(d, day)).toEqual(stockLines(receiveAll(db), day));
    d = oldConfirm(send(d, { to: "มีนบุรี", qty: "4" }));
    expect(lotInfo(d, lot.lot.id).centralKg).toBe(5);
    expect(meat(d, "มีนบุรี")).toBe(meat(receiveAll(db), "มีนบุรี") + 4);
    // Only a branch: the central warehouse is no place for smoked meat.
    expect(() => send(db, { to: "central", qty: "1" })).toThrow();
  });
});

describe("PO เนื้อ: เนื้อสไลด์ and the Waste of slicing", () => {
  const buy = (values: Values) =>
    mutate(
      seed,
      owner,
      "purchase",
      {
        supplier: "Foodiva",
        orderedKg: "1100",
        wasteKg: "100",
        price: "500",
        ...values,
      },
      "",
      day,
    );
  const info = (d: Database) => poInfo(d, last(d).lotId);

  it("sends what was sliced and counts what the saw took", () => {
    // 1100 bought, 900 sliced, 100 waiting for the Owner → 100 lost.
    expect(info(buy({ slicedKg: "900" }))).toMatchObject({
      heldKg: 900,
      slicedKg: 900,
      lossKg: 100,
      wasteKg: 100,
    });
    // Not typed: as before, all but the waiting meat, nothing lost.
    expect(info(buy({}))).toMatchObject({
      heldKg: 1000,
      slicedKg: null,
      lossKg: null,
    });
  });
});

describe("Stock: a round waits for its after-smoking note", () => {
  it("lists the round until a smoked weight is jotted, then its meat is stock", () => {
    const bought = mutate(
      seed,
      owner,
      "purchase",
      { supplier: "Foodiva", orderedKg: "100", price: "500" },
      "",
      day,
    );
    const po = last(bought).lotId;
    const ordered = mutate(
      bought,
      owner,
      "smokeOrder",
      { rawKg: "100" },
      "",
      day,
    );
    const lot = last(ordered).lotId;
    let d = mutate(
      ordered,
      owner,
      "dispatch",
      {
        dispatchKg: "100",
        poLines: JSON.stringify([{ poLotId: po, kg: 100 }]),
      },
      lot,
      day,
    );
    const dispatchId = last(d).id;
    expect(meatStock(d).waiting.map((w) => w.round.dispatch.id)).toEqual([
      dispatchId,
    ]);
    expect(meatStock(d).central).toEqual([]);
    d = mutate(d, owner, "smoked", { dispatchId, smokedKg: "60" }, lot, day);
    expect(meatStock(d).waiting).toEqual([]);
    expect(meatStock(d).central.map((info) => info.centralKg)).toEqual([60]);
  });
});

describe("รายการเนื้อ: each kind of meat bought, smoked and stocked apart", () => {
  const types = JSON.stringify([
    { id: "meat", name: "เนื้อ", unit: "กก." },
    { id: "meat-wagyu", name: "วากิว · ใบพาย", unit: "กก." },
  ]);
  const listed = mutate(seed, owner, "config", { meatTypes: types }, "", day);
  const buy = (d: Database, meatType: string) =>
    mutate(
      d,
      owner,
      "purchase",
      { supplier: "Foodiva", orderedKg: "100", price: "500", meatType },
      "",
      day,
    );
  let d = buy(buy(listed, "meat"), "meat-wagyu");
  const [beef, wagyu] = purchaseLots(d).map((lot) => lot.id);
  d = mutate(
    d,
    owner,
    "smokeOrder",
    { rawKg: "100", backKg: "60", meatType: "meat-wagyu" },
    "",
    day,
  );
  const lot = last(d).lotId;
  const send = (po: string) =>
    mutate(
      d,
      owner,
      "dispatch",
      { dispatchKg: "50", poLines: JSON.stringify([{ poLotId: po, kg: 50 }]) },
      lot,
      day,
    );

  it("always offers a searchable meat choice for a purchase, and a Lot takes its PO รมควัน's", () => {
    const ask = (db: Database) =>
      fields("purchase", db, owner).some((f) => f.key === "meatType");
    expect(ask(seed)).toBe(true);
    expect(ask(listed)).toBe(true);
    expect(
      fields("purchase", listed, owner).find((f) => f.key === "meatType"),
    ).toMatchObject({
      type: "select",
      search: true,
      options: [
        { value: "meat", label: "RM-0001 · เนื้อ" },
        { value: "meat-wagyu", label: "RM-0002 · วากิว · ใบพาย" },
      ],
    });
    expect(defaults("purchase", listed.config).meatType).toBe("meat");
    expect(d.lots.find((l) => l.id === lot)?.values).toEqual({
      meatType: "meat-wagyu",
    });
    expect(meatTypeOf(d.lots.find((l) => l.id === wagyu))).toBe("meat-wagyu");
  });

  it("sends only PO เนื้อ of the Lot's kind to the smoker", () => {
    expect(() => send(beef)).toThrow("ไม่พบ PO เนื้อที่เลือก");
    expect(poInfo(send(wagyu), wagyu).sentKg).toBe(50);
  });

  it("stocks a branch per kind, and a product's meat is costed per kind", () => {
    let s = send(wagyu);
    s = receiveAll(
      mutate(s, owner, "transfer", { to: "มีนบุรี", qty: "20" }, lot, day),
    );
    s = historicalReceive(s, "meat");
    expect(sheetItems(s, "meat").map((i) => i.id)).toEqual([
      "meat",
      "meat-wagyu",
    ]);
    expect(branchItem(s, "มีนบุรี", "meat-wagyu", day).remaining).toBe(20);
    expect(branchItem(s, "มีนบุรี", "meat", day).remaining).toBe(5);
    // A branch's copy keeps the list and the Lot's kind.
    const scoped = scopeDatabase(s, ["มีนบุรี"]);
    expect(scoped.config.meatTypes).toBe(s.config.meatTypes);
    expect(branchItem(scoped, "มีนบุรี", "meat-wagyu", day).remaining).toBe(20);
  });

  it("keeps `meat` first in the list", () => {
    const save = (rows: object[]) =>
      mutate(
        seed,
        owner,
        "config",
        { meatTypes: JSON.stringify(rows) },
        "",
        day,
      );
    expect(() =>
      save([{ id: "meat-wagyu", name: "วากิว", unit: "กก." }]),
    ).toThrow("รายการเนื้อ: อ่านรายการไม่ได้");
    expect(() =>
      save([
        { id: "meat", name: "เนื้อ", unit: "กก." },
        { id: "x", name: "y" },
      ]),
    ).toThrow("รายการเนื้อ: อ่านรายการไม่ได้");
  });
});

describe("สรุปยอดขายสาขา", () => {
  it("rows per day or month and branch, newest first, live sales only; the totals match byBranch", () => {
    let d = seed;
    // Sales saved before their lines (2026-12-13): boxes and the day's total, laid in.
    const sell = (by: Actor, date: string, boxes: string, total: string) => {
      d = mutate(d, by, "sale", {}, "", date);
      d = {
        ...d,
        entries: [
          ...d.entries.slice(0, -1),
          { ...last(d), values: { boxes, salesTotal: total } },
        ],
      };
    };
    sell(minburi, "2026-09-01", "3", "300");
    sell(saladaeng, "2026-09-01", "2", "200");
    sell(saladaeng, "2026-09-01", "1", "100");
    sell(saladaeng, "2026-09-02", "4", "400");
    sell(saladaeng, "2026-08-31", "9", "900");
    sell(saladaeng, "2026-09-02", "5", "500");
    // A deleted sale is not counted.
    d = mutate(
      d,
      saladaeng,
      "void",
      { targetId: last(d).id },
      "",
      "2026-09-02",
    );
    const box = products(d.config)[0].id;

    const days = branchSalesSummary(d, "2026-09", "day");
    expect(days.rows).toEqual([
      {
        key: "2026-09-02",
        branch: "ศาลาแดง",
        counts: { [box]: 4 },
        money: 400,
      },
      {
        key: "2026-09-01",
        branch: "ศาลาแดง",
        counts: { [box]: 3 },
        money: 300,
      },
      {
        key: "2026-09-01",
        branch: "มีนบุรี",
        counts: { [box]: 3 },
        money: 300,
      },
    ]);
    expect(days.total).toMatchObject({ counts: { [box]: 10 }, money: 1000 });

    const year = branchSalesSummary(d, "2026", "month");
    expect(year.rows.map((r) => [r.key, r.branch, r.money])).toEqual([
      ["2026-09", "ศาลาแดง", 700],
      ["2026-09", "มีนบุรี", 300],
      ["2026-08", "ศาลาแดง", 900],
    ]);
    const byBranch = monthPl(d, "2026", shopProject).byBranch;
    expect(year.total.money).toBe(
      Object.values(byBranch).reduce((a, b) => a + b, 0),
    );
    expect(branchSalesSummary(d, "2026-10", "day").rows).toEqual([]);
  });

  it("the sample's month agrees with ยอดขายแยกสาขา", () => {
    const month = day.slice(0, 7);
    const byBranch = monthPl(db, month, shopProject).byBranch;
    const { rows, total } = branchSalesSummary(db, month, "month");
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) expect(row.money).toBe(byBranch[row.branch]);
    expect(total.money).toBe(
      Object.values(byBranch).reduce((a, b) => a + b, 0),
    );
  });
});

describe("Settings: a row deleted stays in its list, so what was jotted of it still counts", () => {
  const save = (d: Database, values: Values) =>
    mutate(d, owner, "config", values, "", day);
  const keys = (d: Database, kind: NoteKind, kept?: Values) =>
    fields(kind, d, kind === "sale" ? saladaeng : owner, undefined, kept).map(
      (f) => f.key,
    );

  it("a kind of meat: no longer offered, still named and stocked", () => {
    const wagyu = { id: "meat-wagyu", name: "วากิว", unit: "กก." };
    let d = save(seed, {
      meatTypes: JSON.stringify([
        { id: "meat", name: "เนื้อ", unit: "กก." },
        wagyu,
      ]),
    });
    d = historicalReceive(d, wagyu.id);
    d = save(d, {
      meatTypes: JSON.stringify([
        { id: "meat", name: "เนื้อ", unit: "กก." },
        { ...wagyu, removed: "1" },
      ]),
    });
    // One kind left: a new PO still offers it, with no explicit default.
    expect(keys(d, "purchase")).toContain("meatType");
    expect(defaults("purchase", d.config).meatType).toBeFalsy();
    // A note of it still offers it, under its name.
    const field = fields("purchase", d, owner, undefined, {
      meatType: wagyu.id,
    }).find((f) => f.key === "meatType");
    expect(field?.options?.map((o) => o.value)).toEqual(["meat", wagyu.id]);
    expect(meatTypes(d.config)[1]).toMatchObject({ ...wagyu, removed: "1" });
    expect(branchItem(d, "มีนบุรี", wagyu.id, day).remaining).toBe(5);
    // Its code stays its own.
    expect(meatTypes(d.config)[1].code).toBe("RM-0002");
  });

  it("a product: no field on a new sale, its counts still counted", () => {
    const tube = { id: "p1", name: "น้ำพริกหลอด", items: [] };
    const box = { id: "box", name: "กล่องมาตรฐาน", items: [] };
    let d = save(seed, { products: JSON.stringify([box, tube]) });
    d = mutate(
      d,
      saladaeng,
      "sale",
      { "qty.box.lineMan": "3", "qty.p1.lineMan": "5", lineMan: "1" },
      "",
      day,
    );
    d = save(d, {
      products: JSON.stringify([box, { ...tube, removed: true }]),
    });
    expect(keys(d, "sale")).not.toContain("qty.p1.lineMan");
    expect(keys(d, "sale", { "qty.p1.lineMan": "5" })).toContain(
      "qty.p1.lineMan",
    );
    expect(plBetween(d, day, day).boxes).toBe(8);
    expect(products(d.config)[1]).toMatchObject({
      name: tube.name,
      removed: true,
    });
  });

  it("a sales channel and a category: no longer offered, their money still counted", () => {
    const grab = { key: "sales.grab", name: "Grab", gp: "30" };
    const lineMan = { key: "lineMan", name: "LINE MAN", gp: "0" };
    let d = save(seed, { salesChannels: JSON.stringify([lineMan, grab]) });
    d = mutate(
      d,
      saladaeng,
      "sale",
      { "qty.box.sales.grab": "1", [grab.key]: "100" },
      "",
      day,
    );
    const sale = last(d);
    d = save(d, {
      salesChannels: JSON.stringify([lineMan, { ...grab, removed: "1" }]),
      payCategories: JSON.stringify([
        ...payCategories(seed.config),
        { id: "c1", name: "ภาษี", removed: "1" },
      ]),
    });
    expect(keys(d, "sale")).not.toContain(grab.key);
    expect(keys(d, "sale", { [grab.key]: "100" })).toContain(grab.key);
    // One box at 350, Grab's 30 % of it.
    expect(saleMoney(d.config, sale)).toEqual({ sales: 350, gp: 105 });
    const category = fields("pay", d, owner).find((f) => f.key === "category");
    expect(category?.options?.map((o) => o.value)).not.toContain("c1");
  });

  it("deletes, restores and reorders the rows old notes name, which stay in their list", () => {
    // 2026-11-29: any row may be deleted (and put back); `meat`, the box, `lineMan` and the
    // seed's categories stay in their list, as rows deleted or not, in any order.
    const d = save(seed, {
      meatTypes: JSON.stringify([
        { id: "meat-a", name: "วากิว", unit: "กก." },
        { id: "meat", name: "เนื้อ", unit: "กก.", removed: "1" },
      ]),
      products: JSON.stringify([
        { id: "box", name: "กล่องมาตรฐาน", removed: true, items: [] },
        { id: "p1", name: "ข้าวกล่อง", items: [] },
      ]),
      salesChannels: JSON.stringify([
        { key: "sales.grab", name: "Grab", gp: "30" },
        { key: "lineMan", name: "LINE MAN", gp: "0", removed: "1" },
      ]),
      payCategories: JSON.stringify(
        payCategories(seed.config).map((c, at) =>
          at ? c : { ...c, removed: "1" },
        ),
      ),
    });
    expect(meatTypes(d.config).map((t) => t.id)).toEqual(["meat-a", "meat"]);
    expect(defaults("receive", d.config).meatType).toBeUndefined();
    expect(products(d.config)[0]).toMatchObject({ id: "box", removed: true });
    // Old notes still count: the box's `boxes`, LINE MAN's money.
    expect(
      saleMoney(d.config, { values: { lineMan: "100" } } as never).sales,
    ).toBe(100);
    for (const [rows, error] of [
      [
        { meatTypes: '[{"id":"meat-a","name":"วากิว"}]' },
        "รายการเนื้อ: อ่านรายการไม่ได้",
      ],
      [
        { products: '[{"id":"p1","name":"ข้าว","items":[]}]' },
        "รายการสินค้า: อ่านรายการไม่ได้",
      ],
      [
        { salesChannels: '[{"key":"sales.grab","name":"Grab","gp":"1"}]' },
        "ช่องทางขาย: อ่านรายการไม่ได้",
      ],
      [
        { payCategories: '[{"id":"c1","name":"ภาษี"}]' },
        "หมวดจ่ายเงิน: หมวดตั้งต้นต้องอยู่ในรายการ",
      ],
    ] as const)
      expect(() => save(seed, rows), JSON.stringify(rows)).toThrow(error);
    // Put back, and moved.
    const back = restoreConfigRow(d, owner, "meatTypes", "meat", day);
    expect(live(meatTypes(back.config)).map((t) => t.id)).toEqual([
      "meat-a",
      "meat",
    ]);
    expect(
      meatTypes(
        moveConfigRow(back, owner, "meatTypes", "meat", 0, day).config,
      ).map((t) => t.id),
    ).toEqual(["meat", "meat-a"]);
    expect(() =>
      restoreConfigRow(back, owner, "meatTypes", "meat", day),
    ).toThrow("แถวนี้ยังไม่ได้ลบ");
    expect(
      products(restoreConfigRow(d, owner, "products", "box", day).config)[0]
        .removed,
    ).toBe(false);
    const moved = moveConfigRow(seed, owner, "materialList", "m3", 0, day);
    expect(
      materialList(moved)
        .slice(0, 2)
        .map((m) => m.id),
    ).toEqual(["m3", "m1"]);
    expect(materialList(moved)[0].code).toBe("MAT-0003");
  });
});

describe("รายชื่อผู้ขาย", () => {
  const save = (d: Database, rows: Values[]) =>
    mutate(d, owner, "config", { suppliers: JSON.stringify(rows) }, "", day);
  const listed = save(seed, [
    { id: "foodiva", name: "Foodiva", contact: "ก", address: "1" },
    { id: "sup-a", name: "สยามมีท", contact: "คุณวิภา", address: "12 บางนา" },
    { id: "sup-b", name: "ฟาร์มเหนือ", contact: "", address: "", removed: "1" },
  ]);

  it("a config saved before the list reads as Foodiva with its old contact and address", () => {
    const config: Values = { ...seed.config, foodivaContact: "คุณสมชาย" };
    expect(suppliers(config)).toEqual([
      {
        id: "foodiva",
        name: "Foodiva",
        contact: "คุณสมชาย",
        address: "",
        creditDays: null,
      },
    ]);
    delete config.suppliers;
    expect(suppliers(config)[0].contact).toBe("คุณสมชาย");
  });

  it("Foodiva stays in the list, deleted or not, in any order; a row needs a name", () => {
    const sup = { id: "sup-a", name: "สยามมีท" };
    expect(() => save(seed, [sup])).toThrow("อ่านรายการไม่ได้");
    const moved = save(seed, [
      sup,
      { id: "foodiva", name: "Foodiva", removed: "1" },
    ]);
    expect(suppliers(moved.config).map((s) => s.id)).toEqual([
      "sup-a",
      "foodiva",
    ]);
    expect(defaults("purchase", moved.config).supplier).toBe("สยามมีท");
    expect(() =>
      save(seed, [
        { id: "foodiva", name: "Foodiva" },
        { ...sup, name: " " },
      ]),
    ).toThrow("ยังไม่ได้ใส่ชื่อ");
    expect(suppliers(listed.config).length).toBe(3);
  });

  it("the PO เนื้อ form picks a live supplier, and keeps an old one on its own note", () => {
    const options = (kept?: Values) =>
      fields("purchase", listed, owner, undefined, kept)
        .find((f) => f.key === "supplier")!
        .options!.map((o) => o.value);
    expect(options()).toEqual(["Foodiva", "สยามมีท"]);
    expect(options({ supplier: "ร้านเก่า" })).toEqual([
      "Foodiva",
      "สยามมีท",
      "ร้านเก่า",
    ]);
    expect(defaults("purchase", listed.config).supplier).toBe("Foodiva");
    expect(() =>
      mutate(listed, owner, "purchase", { supplier: "ฟาร์มเหนือ" }, "", day),
    ).toThrow();
  });

  it("the PO document prints the chosen supplier's contact and address", () => {
    const rows = new Map(
      purchaseOrderRows(listed, {
        date: day,
        values: { supplier: " สยามมีท" },
      }),
    );
    expect(rows.get("ผู้รับออเดอร์")).toBe("คุณวิภา");
    expect(rows.get("ที่อยู่ผู้ให้บริการ")).toBe("12 บางนา");
    const other = new Map(
      purchaseOrderRows(listed, { date: day, values: { supplier: "อื่น" } }),
    );
    expect(other.get("ผู้รับออเดอร์")).toBe("—");
  });
});

describe("V2-DOC-05: Archive a whole PO", () => {
  const lot = shipments(db)[0];
  const po = purchaseLots(db)[0];
  const archiveOf = (d: Database, by: Actor, targetLotId: string) =>
    mutate(d, by, "archive", { targetLotId }, targetLotId, day);
  const archived = archiveOf(archiveOf(db, owner, lot.id), owner, po.id);
  const archive = archived.entries.at(-2)!;
  const unarchive = (d: Database) =>
    mutate(d, owner, "void", { targetId: archive.id }, "", day);

  it("hides the PO and changes no figure", () => {
    expect(archive).toMatchObject({
      kind: "archive",
      role: "owner",
      lotId: lot.id,
      values: { targetLotId: lot.id },
    });
    expect(archivedLots(db).size).toBe(0);
    expect(archivedLots(archived).get(lot.id)).toBe(archive.id);
    expect(archivedLots(archived).has(po.id)).toBe(true);
    for (const l of shipments(db))
      expect(lotInfo(archived, l.id)).toEqual(lotInfo(db, l.id));
    for (const l of purchaseLots(db))
      expect(poInfo(archived, l.id)).toEqual(poInfo(db, l.id));
    expect(ledgerRows(archived)).toEqual(ledgerRows(db));
    expect(supplierBalances(archived)).toEqual(supplierBalances(db));
    expect(monthPl(archived, day.slice(0, 7))).toEqual(
      monthPl(db, day.slice(0, 7)),
    );
    // Not a note: no page lists it.
    expect(visibleNotes(archived, owner)).toEqual(visibleNotes(db, owner));
  });

  it("raises nothing in the bell about an archived PO", () => {
    const all = [...shipments(db), ...purchaseLots(db)].filter((l) => !l.old);
    const onLots = new Set(all.map((l) => l.id));
    const notesOn = new Set(
      liveEntries(db)
        .filter((e) => onLots.has(e.lotId))
        .map((e) => e.id),
    );
    const about = (d: Database) =>
      todos(d, owner, day).filter(
        (t) =>
          onLots.has(t.lotId ?? "") ||
          notesOn.has(t.editId ?? "") ||
          all.some((l) => t.text.includes(l.poId)),
      );
    expect(about(db).length).toBeGreaterThan(0);
    const hidden = all.reduce((d, l) => archiveOf(d, owner, l.id), db);
    expect(about(hidden)).toEqual([]);
  });

  it("Unarchive is its void, and it can be archived again", () => {
    const back = unarchive(archived);
    expect(archivedLots(back).has(lot.id)).toBe(false);
    expect(archivedLots(archiveOf(back, owner, lot.id)).has(lot.id)).toBe(true);
  });

  it("the Owner archives a live PO, once, not an old one", () => {
    expect(() => archiveOf(db, saladaeng, lot.id)).toThrow(
      "บัญชีนี้ไม่มีสิทธิ์จดรายการนี้",
    );
    expect(() => archiveOf(archived, owner, lot.id)).toThrow(
      "PO นี้ Archive แล้ว",
    );
    expect(() => archiveOf(db, owner, "nope")).toThrow(
      "ไม่พบ PO ที่จะ Archive",
    );
    const withOld: Database = {
      ...db,
      lots: db.lots.map((l) => (l.id === lot.id ? { ...l, old: true } : l)),
    };
    expect(() => archiveOf(withOld, owner, lot.id)).toThrow(
      "ไม่พบ PO ที่จะ Archive",
    );
  });

  it("the Daily Log reads Archive, Unarchive and Archive again; no branch receives it", () => {
    const back = unarchive(archived);
    const again = mutate(
      back,
      owner,
      "void",
      { targetId: last(back).id },
      "",
      day,
    );
    const [redo, undo, row] = logRows(again, owner, "lot");
    expect(redo).toMatchObject({
      label: "Archive",
      action: "undo",
      note: { id: archive.id, lotId: lot.id },
    });
    expect(undo).toMatchObject({
      label: "Unarchive",
      action: "undo",
      later: "undone",
      note: { id: archive.id, lotId: lot.id },
    });
    expect(logRows(back, owner, "lot")[2]).toMatchObject({
      label: "Archive",
      action: "jot",
      later: "undone",
      note: { id: archive.id, lotId: lot.id },
    });
    expect(archivedLots(again).has(lot.id)).toBe(true);
    expect(row.entry.kind).toBe("archive");
    expect(scopeDatabase(archived, ["ศาลาแดง"]).entries).not.toContainEqual(
      expect.objectContaining({ kind: "archive" }),
    );
  });
});

describe("income and expense: every field outside 「เพิ่มเติม」 is filled", () => {
  const expense = (values: Values) =>
    mutate(seed, owner, "expense", filled("expense", values), "", day);
  it("refuses an empty one on create and on edit, and keeps 「เพิ่มเติม」 optional", () => {
    expect(() => expense({ amount: "" })).toThrow("กรอกยอดจ่าย");
    expect(() => expense({ warehouse: "" })).toThrow("เลือกสถานที่");
    expect(() => expense({ source: "advance", payer: "" })).toThrow(
      "เลือกประเภทบิล",
    );
    // เลขที่อ้างอิง, รายละเอียด and หมายเหตุ may stay empty.
    const d = expense({ reference: "", detail: "", note: "" });
    const saved = last(d);
    expect(saved.values.missing).toBeUndefined();
    const edit = (values: Values) =>
      mutate(
        d,
        owner,
        "entryEdit",
        { targetId: saved.id, values: JSON.stringify(values) },
        "",
        day,
      );
    expect(() => edit({ amount: "" })).toThrow("กรอกยอดจ่าย");
    expect(() => edit({ note: "", reference: "" })).not.toThrow();
    // An income's เลขที่อ้างอิง is in 「เพิ่มเติม」 as the expense's: it may stay empty.
    expect(() =>
      mutate(
        seed,
        owner,
        "income",
        filled("income", { reference: "" }),
        "",
        day,
      ),
    ).not.toThrow();
    // A type whose รายการ has nothing to pick saves without one.
    expect(() =>
      expense({ itemType: "ค่าใช้จ่ายรายเดือน", item: "" }),
    ).not.toThrow();
  });

  it("no longer takes สำรองจ่าย or a reimbursement (2026-12-07); an older advanced expense keeps both on edit", () => {
    expect(() =>
      mutate(
        seed,
        owner,
        "reimburse",
        { payer: "พี่หญิง", amount: "1" },
        "",
        day,
      ),
    ).toThrow("รายการชนิดนี้เลิกใช้แล้ว");
    expect(
      fields("expense", seed, owner)
        .find((f) => f.key === "source")!
        .options!.map((o) => o.value),
    ).toEqual(["transfer", "credit"]);
    // A payer typed on a new expense is dropped: the field is asked of an older advance only.
    expect(last(expense({ payer: "พี่หญิง" })).values.payer).toBeUndefined();
    // An older note, saved before สำรองจ่าย was retired.
    const d = expense({});
    const old = last(d);
    old.values = { ...old.values, source: "advance", payer: "พี่หญิง" };
    const edited = mutate(
      d,
      owner,
      "entryEdit",
      { targetId: old.id, values: JSON.stringify({ note: "แก้" }) },
      "",
      day,
    );
    expect(entries(edited, "expense")[0].values).toMatchObject({
      source: "advance",
      payer: "พี่หญิง",
      note: "แก้",
    });
  });
});

describe("ใบรับสินค้า (goodsReceipt): a document only", () => {
  const items = JSON.stringify([
    { name: "เนื้อวัวส่วนอก", unit: "กก.", qty: "10", price: "120" },
    { name: "", unit: "", qty: "", price: "" },
  ]);
  const receipt = (d: Database, values: Values = {}, date = day) =>
    mutate(
      d,
      owner,
      "goodsReceipt",
      { vendor: "Foodiva", items, ...values },
      "",
      date,
    );
  const number = (d: Database) => last(d).values.receiptNumber;

  it("numbers GR-YYYY-NNNN by the receipt's year, past every number held, a deleted one's too", () => {
    const one = receipt(db);
    expect(number(one)).toBe("GR-2026-0001");
    expect(last(one)).toMatchObject({ lotId: "", branch: "", role: "owner" });
    // An empty line is dropped; figures are numbers.
    expect(JSON.parse(last(one).values.items)).toEqual([
      { name: "เนื้อวัวส่วนอก", unit: "กก.", qty: "10", price: "120" },
    ]);
    const two = receipt(one);
    expect(number(two)).toBe("GR-2026-0002");
    const deleted = mutate(
      two,
      owner,
      "void",
      { targetId: last(two).id },
      "",
      day,
    );
    expect(number(receipt(deleted))).toBe("GR-2026-0003");
    expect(number(receipt(deleted, {}, "2025-12-31"))).toBe("GR-2025-0001");
    expect(() =>
      receipt(db, { items: JSON.stringify([{ name: "x", qty: "abc" }]) }),
    ).toThrow("จำนวน: ใส่เป็นตัวเลข 0 ขึ้นไป");
  });

  it("keeps its number on an edit, and a branch may not jot it", () => {
    const one = receipt(db);
    const saved = last(one);
    const edited = mutate(
      one,
      owner,
      "entryEdit",
      {
        targetId: saved.id,
        values: JSON.stringify({
          vendor: "ร้านใหม่",
          receiptNumber: "GR-2026-0999",
        }),
        toDate: "2025-01-02",
      },
      "",
      day,
    );
    const live = entries(edited, "goodsReceipt").at(-1)!;
    expect(live.values).toMatchObject({
      vendor: "ร้านใหม่",
      receiptNumber: "GR-2026-0001",
    });
    expect(live.date).toBe("2025-01-02");
    expect(() =>
      mutate(db, saladaeng, "goodsReceipt", { vendor: "x" }, "", day),
    ).toThrow("บัญชีนี้ไม่มีสิทธิ์จดรายการนี้");
    expect(kindsForPage(owner, "lots")).toContain("goodsReceipt");
    expect(kindsForPage(saladaeng, "lots")).not.toContain("goodsReceipt");
    // A branch's copy never holds one.
    expect(
      scopeDatabase(one, ["ศาลาแดง"]).entries.some(
        (e) => e.kind === "goodsReceipt",
      ),
    ).toBe(false);
  });

  it("reads in a row: number, seller and total; its lines and number labelled", () => {
    const saved = last(receipt(db, { vatRate: "7" }));
    // 10 × 120 = 1,200 plus 7% VAT.
    expect(noteLine(db, saved)).toBe("GR-2026-0001 · Foodiva · ฿1,284.00");
    const list = fields("goodsReceipt", db, owner);
    const items = list.find((f) => f.key === "items");
    expect(fieldText(db, items, saved.values.items)).toBe(
      "เนื้อวัวส่วนอก 10 กก. × ฿120.00",
    );
    expect(fieldLabel(list, "receiptNumber")).toBe("เลขที่เอกสาร");
  });

  it("takes VAT as a rate in %: 7, any other, 0 for none; an older `vat` reads as 7 or 0", () => {
    const total = (values: Values) => noteLine(db, last(receipt(db, values)));
    expect(total({ vatRate: "7" })).toBe("GR-2026-0001 · Foodiva · ฿1,284.00");
    expect(total({ vatRate: "10" })).toBe("GR-2026-0001 · Foodiva · ฿1,320.00");
    expect(total({ vatRate: "0" })).toBe("GR-2026-0001 · Foodiva · ฿1,200.00");
    expect(total({})).toBe("GR-2026-0001 · Foodiva · ฿1,200.00");
    for (const bad of ["abc", "-5"])
      expect(() => receipt(db, { vatRate: bad })).toThrow(
        "ภาษีมูลค่าเพิ่ม: ใส่เป็นตัวเลข 0 ขึ้นไป",
      );
    const lines = [{ name: "x", unit: "", qty: "10", price: "120" }];
    expect(receiptTotals(lines, { vat: "1" })).toMatchObject({
      rate: 7,
      vat: 84,
      total: 1284,
    });
    expect(receiptTotals(lines, { vat: "" })).toMatchObject({
      rate: 0,
      vat: 0,
    });
    expect(receiptTotals(lines, { vatRate: "7.5" })).toMatchObject({
      rate: 7.5,
      vat: 90,
    });
    // A receipt saved before the rate keeps its `vat` and still reads 7%.
    const old = last(receipt(db));
    const legacy = { ...old, values: { ...old.values, vat: "1" } };
    expect(noteLine(db, legacy)).toBe("GR-2026-0001 · Foodiva · ฿1,284.00");
  });

  it("changes no figure: stock, money, ledger or bell", () => {
    const after = receipt(db, { vatRate: "7" });
    const item = sheetItems(db, "meat")[0].id;
    for (const [name, read] of [
      ["monthPl", (d: Database) => monthPl(d, day.slice(0, 7))],
      ["ledgerRows", (d: Database) => ledgerRows(d)],
      ["stockLines", (d: Database) => stockLines(d, day)],
      ["supplierBalances", (d: Database) => supplierBalances(d)],
      ["branchItem", (d: Database) => branchItem(d, "ศาลาแดง", item, day)],
      ["todos", (d: Database) => todos(d, owner, day)],
      ["lots", (d: Database) => d.lots],
    ] as const)
      expect(read(after), name).toEqual(read(db));
  });
});

describe("ใบเสนอราคา (quotation): a document only", () => {
  const items = JSON.stringify([
    {
      name: "เนื้อวัวรมควัน",
      detail: "(ราคาต่อกิโลกรัม)",
      unit: "กก.",
      qty: "10",
      price: "120",
    },
    { name: "ค่าขนส่ง", detail: " ", unit: "", qty: "", price: "" },
    { name: "", detail: "", unit: "", qty: "", price: "" },
  ]);
  const quote = (d: Database, values: Values = {}, date = day) =>
    mutate(
      d,
      owner,
      "quotation",
      { customer: "ร้านลูกค้า", items, ...values },
      "",
      date,
    );
  const number = (d: Database) => last(d).values.quotationNumber;

  it("numbers QT-YYYY-NNNN by its year, past every number held, a deleted one's too; a line keeps its detail", () => {
    const one = quote(db);
    expect(number(one)).toBe("QT-2026-0001");
    expect(last(one)).toMatchObject({ lotId: "", branch: "", role: "owner" });
    expect(JSON.parse(last(one).values.items)).toEqual([
      {
        name: "เนื้อวัวรมควัน",
        detail: "(ราคาต่อกิโลกรัม)",
        unit: "กก.",
        qty: "10",
        price: "120",
      },
      { name: "ค่าขนส่ง", unit: "", qty: "", price: "" },
    ]);
    expect(receiptLines(last(one).values.items)[0].detail).toBe(
      "(ราคาต่อกิโลกรัม)",
    );
    // A receipt's numbers are its own.
    expect(
      number(mutate(one, owner, "goodsReceipt", { items }, "", day)),
    ).toBeUndefined();
    const two = quote(one);
    expect(number(two)).toBe("QT-2026-0002");
    const deleted = mutate(
      two,
      owner,
      "void",
      { targetId: last(two).id },
      "",
      day,
    );
    expect(number(quote(deleted))).toBe("QT-2026-0003");
    expect(number(quote(deleted, {}, "2025-12-31"))).toBe("QT-2025-0001");
    expect(() =>
      quote(db, { items: JSON.stringify([{ name: "x", price: "abc" }]) }),
    ).toThrow("ราคาต่อหน่วย: ใส่เป็นตัวเลข 0 ขึ้นไป");
    expect(() => quote(db, { vatRate: "-1" })).toThrow(
      "ภาษีมูลค่าเพิ่ม: ใส่เป็นตัวเลข 0 ขึ้นไป",
    );
  });

  it("keeps its number on an edit, and a branch may not jot it", () => {
    const one = quote(db);
    const edited = mutate(
      one,
      owner,
      "entryEdit",
      {
        targetId: last(one).id,
        values: JSON.stringify({
          customer: "ลูกค้าใหม่",
          quotationNumber: "QT-2026-0999",
        }),
        toDate: "2025-01-02",
      },
      "",
      day,
    );
    const live = entries(edited, "quotation").at(-1)!;
    expect(live.values).toMatchObject({
      customer: "ลูกค้าใหม่",
      quotationNumber: "QT-2026-0001",
    });
    expect(live.date).toBe("2025-01-02");
    expect(() =>
      mutate(db, saladaeng, "quotation", { customer: "x" }, "", day),
    ).toThrow("บัญชีนี้ไม่มีสิทธิ์จดรายการนี้");
    expect(kindsForPage(owner, "lots")).toContain("quotation");
    expect(kindsForPage(saladaeng, "lots")).not.toContain("quotation");
    expect(
      scopeDatabase(one, ["ศาลาแดง"]).entries.some(
        (e) => e.kind === "quotation",
      ),
    ).toBe(false);
  });

  it("reads in a row: number, customer and total; its number labelled", () => {
    const saved = last(quote(db, { vatRate: "7" }));
    expect(noteLine(db, saved)).toBe("QT-2026-0001 · ร้านลูกค้า · ฿1,284.00");
    expect(fieldLabel(fields("quotation", db, owner), "quotationNumber")).toBe(
      "เลขที่เอกสาร",
    );
  });

  it("changes no figure: stock, money, ledger or bell", () => {
    const after = quote(db, { vatRate: "7" });
    const item = sheetItems(db, "meat")[0].id;
    for (const [name, read] of [
      ["monthPl", (d: Database) => monthPl(d, day.slice(0, 7))],
      ["ledgerRows", (d: Database) => ledgerRows(d)],
      ["stockLines", (d: Database) => stockLines(d, day)],
      ["supplierBalances", (d: Database) => supplierBalances(d)],
      ["branchItem", (d: Database) => branchItem(d, "ศาลาแดง", item, day)],
      ["todos", (d: Database) => todos(d, owner, day)],
      ["lots", (d: Database) => d.lots],
    ] as const)
      expect(read(after), name).toEqual(read(db));
  });
});
