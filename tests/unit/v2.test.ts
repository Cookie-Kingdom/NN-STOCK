import { describe, expect, it } from "vitest";
import {
  advances,
  archivedLots,
  boxCost,
  branchSalesSummary,
  cashBetween,
  channelPrice,
  branchItem,
  entries,
  giftBoxes,
  kindsFor,
  kindsForPage,
  legacySale,
  ledgerRows,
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
  pendingTransfers,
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
  documentTotals,
  orderLines,
  poTerms,
  remainingKg,
  centralMeatStock,
  spreadFee,
  roundsOf,
} from "@/lib/store";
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
import { Money, Quantity, Weight } from "@/lib/units";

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
      sentKg: Weight.of(200),
      backKg: Weight.of(104),
      yield: 0.52,
      meatCost: Money.of(140000),
      fee: Money.of(24000),
      shippingFee: Money.of(6000),
      centralKg: Weight.of(14),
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
    expect(po1.heldKg).toEqual(Weight.of(0));
    expect(po2.heldKg).toEqual(Weight.of(35));
  });
});

it("sample: balance per supplier", () => {
  expect(supplierBalances(db)).toEqual([
    {
      supplier: "Foodiva",
      billed: Money.of(140000),
      paid: Money.of(70000),
      left: Money.of(70000),
    },
    {
      supplier: "Chef House",
      billed: Money.of(24000),
      paid: Money.of(24000),
      left: Money.zero,
    },
    {
      supplier: "โรงพิมพ์กล่อง",
      billed: Money.of(149400),
      paid: Money.of(103750),
      left: Money.of(45650),
    },
  ]);
});

describe("mutate", () => {
  const pay = (by: Actor, values: Record<string, string>, date = day) =>
    mutate(db, by, "pay", values, "", date);

  it("refuses a negative number, a future date and what an account may not jot", () => {
    expect(() => pay(owner, { category: "other", amount: "-5" })).toThrow(
      "ยอดค้างชำระ: ใส่เป็นตัวเลข 0 ขึ้นไป",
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
    // V2-ACC-02: the Owner pays payroll.
    expect(
      jot(owner, "pay", { category: "payroll", amount: "1", employee: "x" })
        .values,
    ).toMatchObject({ category: "payroll", employee: "x" });
    // V2-ACC-03, 04: a branch's kinds are the branch's alone, the Owner jots none for it.
    for (const [kind, values] of [
      ["sale", { boxes: "1", lineMan: "350" }],
      ["receive", { kg: "1" }],
      ["influencerBox", { influencer: "x", boxes: "1" }],
      ["daily", { sheet: "meat", "used.meat": "1" }],
      ["stockItem", { name: "ช้อนพลาสติก", unit: "แพ็ค" }],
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
    const payroll = pays.find((e) => e.values.category === "payroll")!;
    const transport = pays.find((e) => e.values.category === "transport")!;
    const edit = (by: Actor, targetId: string, values = '{"amount":"9"}') =>
      mutate(db, by, "entryEdit", { targetId, values }, "", day);
    expect(() => edit(saladaeng, transport.id)).toThrow(
      "แก้ไขได้เฉพาะรายการของบัญชีนี้",
    );
    expect(() =>
      mutate(db, saladaeng, "void", { targetId: transport.id }, "", day),
    ).toThrow("ลบได้เฉพาะรายการของบัญชีนี้");
    // No payment moves into or out of payroll.
    const capex = pays.find((e) => e.values.category === "capex")!;
    expect(() => edit(owner, capex.id, '{"category":"payroll"}')).toThrow(
      "แก้หมวดค่าแรงไม่ได้ ให้ลบแล้วจดใหม่",
    );
    expect(() => edit(owner, payroll.id, '{"category":"other"}')).toThrow(
      "แก้หมวดค่าแรงไม่ได้ ให้ลบแล้วจดใหม่",
    );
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
      autoReceived: Quantity.of(50, before.autoReceived.unit),
      remaining: before.remaining.plus(Quantity.of(50)),
    });
    // Not a stock category: the item, the quantity and the branch are not saved.
    const other = last(
      pay(owner, { category: "other", amount: "1", item: "m1", qty: "5" }),
    );
    expect(other.branch).toBe("");
    expect(other.values.qty).toBeUndefined();
  });

  it("edits, deletes and undoes", () => {
    // A sale with no product counted: the edit fills it and clears `missing`.
    const jotted = mutate(db, saladaeng, "sale", { lineMan: "9000" }, "", day);
    const sale = last(jotted);
    expect(sale.values.missing).toBe("boxes");
    const edited = mutate(
      jotted,
      saladaeng,
      "entryEdit",
      { targetId: sale.id, values: JSON.stringify({ boxes: "5" }) },
      "",
      day,
    );
    expect(last(edited).values).toMatchObject({
      "to.boxes": "5",
      "to.missing": "",
      targetKind: "sale",
    });
    const live = (d: Database) =>
      entries(d, "sale").find((e) => e.id === sale.id);
    expect(live(edited)?.values).toMatchObject({
      boxes: "5",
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

    // A daily sheet deleted gives back what it used; put back, it takes it again.
    const meat = (d: Database) => branchItem(d, "ศาลาแดง", "meat", day).opening;
    const before = meat(db);
    const count = sheetNote(db, "daily", "ศาลาแดง", "meat", "2026-09-08")!;
    const deleted = mutate(
      db,
      saladaeng,
      "void",
      { targetId: count.id },
      "",
      day,
    );
    expect(meat(deleted)).toEqual(
      before.plus(Weight.of(Number(count.values["used.meat"]))),
    );
    const back = mutate(
      deleted,
      saladaeng,
      "void",
      { targetId: last(deleted).id },
      "",
      day,
    );
    expect(meat(back)).toEqual(before);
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
      { targetId: count.id, values: '{"used.meat":"1"}' },
      "",
      day,
    );
    expect(
      entries(fixed, "daily").find((e) => e.id === count.id),
    ).toMatchObject({
      role: "branch",
      branch: "ศาลาแดง",
      values: { "used.meat": "1" },
    });
    expect(
      visibleEntries(fixed, saladaeng).some((e) => e.id === last(fixed).id),
    ).toBe(true);
    expect(
      meat(mutate(db, owner, "void", { targetId: count.id }, "", day)),
    ).not.toEqual(before);
    // The branch's own delete and edit the Owner undoes; the branch does not undo the Owner's.
    expect(
      meat(
        mutate(deleted, owner, "void", { targetId: last(deleted).id }, "", day),
      ),
    ).toEqual(before);
    mutate(edited, owner, "void", { targetId: last(edited).id }, "", day);
    expect(() =>
      mutate(fixed, saladaeng, "void", { targetId: last(fixed).id }, "", day),
    ).toThrow("ลบได้เฉพาะรายการของบัญชีนี้");
    // A branch that edits again after the Owner: the later edit wins, as any two edits.
    const again = mutate(
      fixed,
      saladaeng,
      "entryEdit",
      { targetId: count.id, values: '{"used.meat":"2"}' },
      "",
      day,
    );
    expect(
      entries(again, "daily").find((e) => e.id === count.id)?.values[
        "used.meat"
      ],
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
  // มีนบุรี: no note today, and closed two days before (no note at all): no sale is due. Its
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
    { boxes: "20" },
    "",
    "2026-09-07",
  );
  expect(saleDue(sold, "ศาลาแดง", "2026-09-07")).toBe(false);
  // The day's total is no longer asked for (2026-11-25): a sale of boxes alone lacks nothing.
  expect(sales(sold)).toEqual([]);
  const closed = mutate(
    open,
    saladaeng,
    "void",
    { targetId: last(open).id },
    "",
    day,
  );
  expect(saleDue(closed, "ศาลาแดง", "2026-09-07")).toBe(false);
  // The delete is dated today and is no note of today.
  expect(todos(closed, saladaeng, day)).toEqual([]);
  // A note with a core field empty is a line that opens its edit, on the branch's bell only.
  const gap = mutate(db, saladaeng, "sale", { lineMan: "1" }, "", day);
  expect(
    todos(gap, saladaeng, day).find((todo) => todo.editId === last(gap).id),
  ).toMatchObject({ text: expect.stringMatching(/ยังไม่ได้จด 1 ช่อง$/) });
  expect(todos(gap, owner, day).some((todo) => todo.editId)).toBe(false);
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
  expect(kindsForPage(saladaeng, "meatStock")).toEqual(["receive", "pay"]);
  expect(kindsForPage(saladaeng, "sales")).toEqual(["sale", "influencerBox"]);
  expect(kindsForPage(owner, "sales")).toEqual([]);
  expect(navFor(saladaeng)).toEqual(["sales", "meatStock", "stock", "log"]);
  expect(navFor(owner)).not.toContain("sales");
  // The receipt of a transfer is on no page's buttons; nor are the daily sheet and a list
  // item, which the sheet on the page saves.
  expect(kindsForPage(saladaeng, "stock")).toEqual(["pay"]);
  expect(kindsForPage(owner, "meatStock")).toEqual([]);
  // Inventory: stock moves between the warehouses.
  expect(kindsForPage(owner, "stock")).toEqual(["transfer"]);
  expect(kindsForPage(owner, "finance")).toEqual([
    "pay",
    "reimburse",
    "income",
  ]);
  expect(kindsForPage(owner, "accounting")).toEqual([
    "expense",
    "pay",
    "income",
  ]);
  // A project's own: a `pay` is never its (`ownerOf`).
  expect(kindsForPage(owner, "projectFinance")).toEqual(["expense", "income"]);
  // Its documents (ใบเสนอราคา, ใบกำกับภาษี, ใบรับสินค้า) are edited on their paper, not jotted.
  expect(kindsForPage(owner, "lots")).toHaveLength(9);
  // Daily Log is for looking: no account jots from it.
  for (const by of [owner, saladaeng])
    expect(kindsForPage(by, "log")).toEqual([]);
});

it("edit, undo, delete and put back: one kind of each group", () => {
  const cases: [NoteKind, string, string, Actor][] = [
    ["smokingInvoice", "netPayable", "999", owner], // Lot (a step that moves no stock: deleting the smoked weight already sent out is refused)
    ["pay", "amount", "999", owner], // เงิน
    ["cmReceive", "receivedKg", "198", owner], // จดเพิ่มได้
    ["receive", "kg", "30", saladaeng], // สาขา (within the 14 kg its PO รมควัน still holds)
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
  // became the branch's alone: it still applies. The Owner deletes a payroll payment and a
  // transport payment.
  const sale = entries(db, "sale", undefined, "ศาลาแดง").at(-1)!;
  const pays = entries(db, "pay");
  const payroll = pays.find((e) => e.values.category === "payroll")!;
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
    d = mutate(d, by, kind, values, lotId, date);
    return last(d);
  };
  const paid = (date: string, values: Record<string, string>) =>
    jot(owner, "pay", date, values);
  paid("2026-08-31", { category: "other", amount: "300", payer: "น้องฝน" });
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
  const sale = jot(saladaeng, "sale", "2026-09-10", {
    boxes: "10",
    lineMan: "1000",
    "sales.grab": "500",
    expense: "100",
    payer: "น้องฝน",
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
  jot(saladaeng, "sale", "2026-09-11", { boxes: "5" });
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
  paid("2026-09-10", { category: "rent", amount: "2000", payer: "บริษัท" });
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
    expect(saleMoney(built.config, sale)).toEqual({
      sales: Money.of(1500),
      gp: Money.of(250),
    });
  });

  it("CAL-01: the day's total is the sale's money, with or without channels in Settings", () => {
    const noChannels = {
      ...built,
      config: { ...built.config, salesChannels: "[]" },
    };
    expect(fields("sale", noChannels, saladaeng).map((f) => f.key)).toContain(
      "salesTotal",
    );
    const total = last(
      mutate(
        noChannels,
        saladaeng,
        "sale",
        { boxes: "2", salesTotal: "4200" },
        "",
        day,
      ),
    );
    expect(total.values.missing).toBeFalsy();
    expect(saleMoney(noChannels.config, total)).toEqual({
      sales: Money.of(4200),
      gp: Money.zero,
    });
    // Typed with the channels, the total wins; the channels still take their GP.
    expect(
      saleMoney(built.config, {
        ...sale,
        values: { ...sale.values, salesTotal: "2000" },
      }),
    ).toEqual({ sales: Money.of(2000), gp: Money.of(250) });
    // Neither typed: nothing is not jotted, the total is no longer asked for (2026-11-25).
    const none = last(
      mutate(noChannels, saladaeng, "sale", { boxes: "1" }, "", day),
    );
    expect(none.values.missing).toBeUndefined();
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
    expect(saleMoney(built.config, none)).toEqual({
      sales: Money.of(900),
      gp: Money.zero,
    });
    // 2026-10-14: a sale is no money of the P&L (the sales receipts are), only its boxes and
    // its branch's share.
    expect(monthPl(withOld, "2026-08")).toMatchObject({
      sales: Money.zero,
      gp: Money.zero,
      boxes: Quantity.of(4, "กล่อง"),
      byBranch: { "": Money.of(900), ศาลาแดง: Money.of(100) },
      byChannel: {},
    });
    expect(monthPl(withOld, "2026-08", "อื่น").byBranch).toEqual({});
    expect(netSalesByBranch(withOld, "2026-08", "2026-08~")).toEqual({
      "": Money.of(900),
      ศาลาแดง: Money.of(100),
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
      sales: Money.zero,
      gp: Money.zero,
      byCategory: {
        meat: Money.of(20000),
        packaging: Money.of(900),
        ingredient: Money.of(200),
        rent: Money.of(2000),
        marketing: Money.of(50), // V2-PAY-06: the gift's shipping fee
        other: Money.of(100), // V2-PAY-06: the sale's branch expense
        capex: Money.of(5000),
        payroll: Money.zero,
      },
      opex: Money.of(23250),
      profit: Money.of(-23250),
      capex: Money.of(5000),
    });
    expect(monthPl(built, "2026-08")).toMatchObject({
      sales: Money.zero,
      opex: Money.of(300),
      profit: Money.of(-300),
      capex: Money.zero,
    });
    // A year is a prefix as a month is; a span of days counts its two ends.
    expect(monthPl(built, "2026").opex).toEqual(Money.of(23550));
    expect(plBetween(built, sale.date, sale.date)).toMatchObject({
      sales: Money.zero,
      boxes: Quantity.of(Number(sale.values.boxes || 0), "กล่อง"),
    });
    expect(plBetween(built, "2026-09", "2026-08~").sales).toEqual(Money.zero);
    // V2-PAY-07: out of pocket, over payments and the sale's expense; the company is no advance.
    expect(advances(built)).toEqual([
      {
        payer: "น้องฝน",
        advanced: Money.of(400),
        repaid: Money.zero,
        left: Money.of(400),
      },
    ]);
  });

  it("PAY-08: paying a person back is money out of the shop, not an expense again", () => {
    // September: ฿28,250 paid in all, ฿100 of it out of น้องฝน's pocket (the sale's expense).
    const before = cashBetween(built, "2026-09", "2026-09~");
    expect(before).toEqual({
      paid: Money.of(28250),
      company: Money.of(28150),
      advanced: Money.of(100),
      repaid: Money.zero,
      out: Money.of(28150),
      salesReceived: Money.zero,
      otherReceived: Money.zero,
      received: Money.zero,
      net: Money.of(-28150),
    });
    const repaid = mutate(
      built,
      owner,
      "reimburse",
      { payer: "น้องฝน", amount: "150" },
      "",
      "2026-09-20",
    );
    expect(advances(repaid)).toEqual([
      {
        payer: "น้องฝน",
        advanced: Money.of(400),
        repaid: Money.of(150),
        left: Money.of(250),
      },
    ]);
    expect(cashBetween(repaid, "2026-09", "2026-09~")).toEqual({
      ...before,
      repaid: Money.of(150),
      out: Money.of(28300),
      net: Money.of(-28300),
    });
    // The P&L counted the expense when she paid: it does not move.
    expect(monthPl(repaid, "2026-09")).toEqual(monthPl(built, "2026-09"));
    expect(cashBetween(repaid, "2026-08", "2026-08~").repaid).toEqual(
      Money.zero,
    );
  });

  it("CAL-03..06, 08: a Lot's yield, meat cost, cost per box and central stock", () => {
    expect(lotInfo(built, lot)).toMatchObject({
      yield: 0.5, // 30 / 60
      meatCost: Money.of(30000), // 60 กก. × 500
      costPerKg: 1200, // (30000 + 6000) / 30
      meatPerBox: 144, // × 0.12
      costPerBox: 169, // + 25
      centralKg: Weight.of(20), // 30 − 10
      complete: true,
    });
    expect(boxCost(built)).toEqual({
      lotId: lot,
      meat: 144,
      pack: 25,
      total: Money.of(169),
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
      orderedKg: Weight.of(100),
      price: 500,
      sentKg: Weight.of(60),
      heldKg: Weight.of(40),
      lotIds: [lot],
      wasteKg: Weight.of(0),
      wasteReceivedKg: Weight.of(0),
      wastePending: false,
    });
  });

  const item = (id: string, date: string, from = built) =>
    branchItem(from, "ศาลาแดง", id, date);

  it("CAL-10: remaining = opening + auto received + typed received − used, and waste is part of used", () => {
    // Every item starts from 0; a receipt comes in by itself.
    expect(item("meat", "2026-09-07")).toEqual({
      opening: Weight.of(0),
      adjusted: Weight.of(0),
      autoReceived: Weight.of(10),
      received: Weight.of(0),
      used: Weight.of(2),
      waste: Weight.of(0),
      reason: "",
      remaining: Weight.of(8),
      saved: true,
      sold: Weight.of(0),
      set: true,
      weigh: false,
    });
    // The 8th opens with the 8 the 7th left, the 9th takes in 5.
    expect(item("meat", "2026-09-09")).toMatchObject({
      opening: Weight.of(8),
      autoReceived: Weight.of(5),
      remaining: Weight.of(13),
    });
    // 13 − 1.5 used: the 0.3 wasted is in the 1.5, not taken off again.
    expect(item("meat", "2026-09-10")).toEqual({
      opening: Weight.of(13),
      adjusted: Weight.of(0),
      autoReceived: Weight.of(0),
      received: Weight.of(0),
      used: Weight.of(1.5),
      waste: Weight.of(0.3),
      reason: "ตกพื้น",
      remaining: Weight.of(11.5),
      saved: true,
      sold: Weight.of(0),
      set: true,
      weigh: false,
    });
    // The next day opens with what the day before left.
    expect(item("meat", "2026-09-11")).toMatchObject({
      opening: Weight.of(11.5),
      used: Weight.of(1),
      remaining: Weight.of(10.5),
    });
    expect(item("meat", "2026-09-13")).toMatchObject({
      opening: Weight.of(10.5),
      remaining: Weight.of(10.5),
      saved: false,
    });
    // Typed on the sheet: 20 + 5 received − 3 used.
    expect(item("m2", "2026-09-10")).toMatchObject({
      opening: Quantity.of(20, "ซอง"),
      received: Quantity.of(5, "ซอง"),
      used: Quantity.of(3, "ซอง"),
      remaining: Quantity.of(22, "ซอง"),
      saved: true,
    });
    expect(branchItem(built, "มีนบุรี", "meat", "2026-09-13")).toMatchObject({
      opening: Weight.of(0),
      remaining: Weight.of(0),
      saved: false,
    });
  });

  it("CAL-10: a payment with a quantity comes in by itself, the Owner's and the branch's own", () => {
    // 50 − 10 used, then the 100 the Owner bought for the branch on the 12th.
    expect(item("m1", "2026-09-12")).toMatchObject({
      opening: Quantity.of(40, "กล่อง"),
      autoReceived: Quantity.of(100, "กล่อง"),
      remaining: Quantity.of(140, "กล่อง"),
      saved: false,
    });
    expect(item("m1", "2026-09-13").opening).toEqual(Quantity.of(140, "กล่อง"));
    // 50 − 4 − 2 used (the tubes old notes sold apart are the retired `chili` row's), then
    // the 10 tubes the branch bought on the 13th.
    expect(item("ing-chili", "2026-09-13")).toMatchObject({
      opening: Quantity.of(44, "หลอด"),
      autoReceived: Quantity.of(10, "หลอด"),
      remaining: Quantity.of(54, "หลอด"),
    });
    expect(branchItem(built, "มีนบุรี", "m1", "2026-09-13").remaining).toEqual(
      Quantity.of(0, "กล่อง"),
    );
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
        items: new Map(),
      },
    ]);
    const jotted = (
      [
        ["sale", { boxes: "30", chiliAddons: "9", lineMan: "1" }],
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
      expect(item(id, "2026-09-12", more).sold.isZero()).toBe(true);
      expect(item(id, "2026-09-13", more)).toEqual(item(id, "2026-09-13"));
    }
    // The 3 tubes of the gift box already there, then 9 + 8: on the retired `chili` row.
    expect(item("chili", "2026-09-12", more).sold).toEqual(Quantity.of(20));
    expect(item("ing-chili", "2026-09-12", more).sold).toEqual(
      Quantity.of(0, "หลอด"),
    );
    // An edit of such a note keeps its tubes.
    const edited = mutate(
      more,
      saladaeng,
      "entryEdit",
      { targetId: a.id, boxes: "31", lineMan: "1" },
      "",
      "2026-09-12",
    );
    expect(item("chili", "2026-09-12", edited).sold).toEqual(Quantity.of(20));
    // A row at 0 or left empty is not in the recipe.
    const none = withRecipe(built, ["m1", "0"], ["meat", ""]);
    expect(item("m1", "2026-09-10", none).sold).toEqual(
      Quantity.of(0, "กล่อง"),
    );
    expect(item("meat", "2026-09-10", none).sold).toEqual(Weight.of(0));
    // The sale form no longer asks for what the sheet holds.
    expect(fields("sale", built, saladaeng).map((f) => f.key)).toEqual([
      "boxes",
      "salesTotal",
      "lineMan",
      "sales.grab",
      "expense",
      "payer",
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
        .slice(0, 3)
        .map((f) => [f.key, f.unit]),
    ).toEqual([
      ["boxes", "กล่อง"],
      ["product.pack", "ชิ้น"],
      ["product.tube", "หลอด"],
    ]);
    // The box's unit is the Owner's too, and one product alone names every total.
    const tubes = withProducts(built, [{ ...box, unit: "หลอด" }]);
    expect(fields("sale", tubes, saladaeng)[0].unit).toBe("หลอด");
    expect(pieceUnit(products(tubes.config))).toBe("หลอด");
    expect(pieceUnit(products(set.config))).toBe("ชิ้น");
  });

  it("BR-13: the sale form's preview says what the typed products take of each item and what is left; an edited sale is not counted twice; a sale lacks its products only when none has a count", () => {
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
    expect(salePreview(built, "ศาลาแดง", { boxes: "5" }, "2026-09-13")).toEqual(
      [],
    );
    // 5 boxes and 3 packs: 5 × 120 g, 5 + 3 × 2 tubes, 5 × 2 of the material; sheet order.
    const lines = preview({ boxes: "5", "product.pack": "3" }, "2026-09-13");
    expect(lines.map((l) => [l.id, l.take])).toEqual([
      ["meat", Weight.of(0.6)],
      ["ing-chili", Quantity.of(11, "หลอด")],
      ["m1", Quantity.of(10, lines[2].take.unit)],
    ]);
    // The meat is not taken: the branch weighs what it used.
    expect(lines[0].weigh).toBe(true);
    for (const l of lines.slice(1))
      expect(l.left).toEqual(left(l.id, "2026-09-13").minus(l.take));
    // More than the branch holds is told, below zero.
    expect(preview({ boxes: "1000" }, "2026-09-13")[2].left.isNegative()).toBe(
      true,
    );
    // The sale of the 10th, opened to edit: the stock already counts its 10 boxes.
    const sold = entries(set, "sale", undefined, "ศาลาแดง").find(
      (e) => e.date === "2026-09-10",
    )!;
    expect(sold.values.boxes).toBe("10");
    const m1 = (values: Values, date: string) =>
      preview(values, date, sold).find((l) => l.id === "m1")!.left;
    expect(m1(sold.values, "2026-09-10")).toEqual(left("m1", "2026-09-10"));
    expect(m1({ boxes: "12" }, "2026-09-10")).toEqual(
      left("m1", "2026-09-10").minus(Quantity.of(4)),
    );
    // Moved to the day before, where the stock does not count it yet.
    expect(m1({ boxes: "12" }, "2026-09-09")).toEqual(
      left("m1", "2026-09-09").minus(Quantity.of(24)),
    );
    // The packs alone: no product is missing. No count at all: the first product is.
    const missing = (values: Values) =>
      mutate(set, saladaeng, "sale", values, "", day).entries.at(-1)!.values
        .missing;
    expect(missing({ "product.pack": "3", lineMan: "1" })).toBeUndefined();
    expect(missing({ lineMan: "1" })).toBe("boxes");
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

  it("CAL-10: the old box recipe stands as the box's components until a product list is saved: a sale and a gift box take boxes × it, beside what the sheet says was used, and the next day opens without it", () => {
    const set = withRecipe(
      built,
      ["m1", "2"],
      ["meat", "120"],
      ["ing-rice", "0.08"],
      ["ing-chili", "1"],
    );
    // 10 boxes on the 10th: 50 − 10 used − 20 sold.
    expect(item("m1", "2026-09-10", set)).toMatchObject({
      opening: Quantity.of(50, "กล่อง"),
      used: Quantity.of(10, "กล่อง"),
      sold: Quantity.of(20, "กล่อง"),
      remaining: Quantity.of(20, "กล่อง"),
    });
    // The 11th has a sale (5 boxes) and no materials sheet: it counts all the same.
    expect(item("m1", "2026-09-11", set)).toMatchObject({
      opening: Quantity.of(20, "กล่อง"),
      sold: Quantity.of(10, "กล่อง"),
      remaining: Quantity.of(10, "กล่อง"),
      saved: false,
    });
    // A gift box takes as a sale does: 2 boxes, beside the 100 bought that day.
    expect(item("m1", "2026-09-12", set)).toMatchObject({
      opening: Quantity.of(10, "กล่อง"),
      autoReceived: Quantity.of(100, "กล่อง"),
      sold: Quantity.of(4, "กล่อง"),
      remaining: Quantity.of(106, "กล่อง"),
    });
    expect(item("m1", "2026-09-13", set).opening).toEqual(
      Quantity.of(106, "กล่อง"),
    );
    // An ingredient is typed in its own unit a box: 10 × 0.08 kg. The meat is weighed, never
    // taken by the boxes: the sheet asks for it.
    expect(item("meat", "2026-09-10", set)).toMatchObject({
      opening: Weight.of(13),
      used: Weight.of(1.5),
      sold: Weight.of(0),
      remaining: Weight.of(11.5),
      weigh: true,
    });
    expect(item("ing-rice", "2026-09-10", set).sold).toEqual(Weight.of(0.8));
    // Chili: a tube a box (the tubes old notes sold apart are not this row's): 10, then 2.
    expect(item("ing-chili", "2026-09-10", set).sold).toEqual(
      Quantity.of(10, "หลอด"),
    );
    expect(item("ing-chili", "2026-09-12", set).sold).toEqual(
      Quantity.of(2, "หลอด"),
    );
    // 50 − (4 + 10) − (2 + 5) − 2.
    expect(item("ing-chili", "2026-09-13", set).opening).toEqual(
      Quantity.of(27, "หลอด"),
    );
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
    expect(
      item("m1", "2026-09-10", scopeDatabase(set, ["ศาลาแดง"])).sold,
    ).toEqual(Quantity.of(20, "กล่อง"));
    // An item out of the recipe is not taken.
    expect(item("m2", "2026-09-10", set).sold).toEqual(Quantity.of(0, "ซอง"));
    // The other branch sold nothing.
    expect(branchItem(set, "มีนบุรี", "m1", "2026-09-13")).toMatchObject({
      sold: Quantity.of(0, "กล่อง"),
      remaining: Quantity.of(0, "กล่อง"),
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
        ["boxes", "กล่องใหญ่"],
        ["product.p1", "น้ำพริกหลอด"],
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
      { boxes: "3", "product.p1": "5", lineMan: "1" },
      "",
      "2026-09-14",
    );
    const on = (id: string) => item(id, "2026-09-14", sold).sold;
    // 3 boxes of 200 g; a tube a box and a tube a tube; a box each; half a bag a tube.
    expect(on("meat")).toEqual(Weight.of(0));
    expect(on("ing-chili")).toEqual(Quantity.of(8, "หลอด"));
    expect(on("m1")).toEqual(Quantity.of(3, "กล่อง"));
    expect(on("m2")).toEqual(Quantity.of(2.5, "ซอง"));
    // Pieces sold count every product.
    expect(plBetween(sold, "2026-09-14", "2026-09-14").boxes).toEqual(
      Quantity.of(8, "ชิ้น"),
    );
    // A product removed: what the notes hold of it is counted nowhere.
    const removed = withProducts(sold, [box]);
    expect(plBetween(removed, "2026-09-14", "2026-09-14").boxes).toEqual(
      Quantity.of(3, "กล่อง"),
    );
    expect(item("ing-chili", "2026-09-14", removed).sold).toEqual(
      Quantity.of(0, "หลอด"),
    );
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
        total: Money.of(169),
        lotId: lot,
      },
    ]);
    // Components with no meat among them: the box still falls back to packKg.
    expect(
      productCosts(withProducts(built, [{ ...box, items: [["m1", "1"]] }]))[0],
    ).toMatchObject({ meat: 144, other: 25, total: Money.of(169) });
    // Its own meat (200 g) and its own money; a product with no meat costs its other cost.
    expect(productCosts(two)).toMatchObject([
      { id: "box", price: 400, meat: 240, other: 30, total: Money.of(270) },
      {
        id: "p1",
        price: 30,
        meat: 0,
        other: 12,
        total: Money.of(12),
        lotId: null,
      },
    ]);
    // The Lots page's cost per box and boxCost stay about the box.
    expect(lotInfo(two, lot)).toMatchObject({
      meatPerBox: 240,
      costPerBox: 270,
    });
    expect(boxCost(two)).toMatchObject({
      meat: 240,
      pack: 30,
      total: Money.of(270),
    });
    // A price or a cost left empty is not set: no price, and no other cost.
    const bare = withProducts(
      two,
      [box, tube],
      [{ id: "p1", price: "", cost: "" }],
    );
    expect(productCosts(bare)[1]).toMatchObject({
      price: null,
      other: 0,
      total: Money.zero,
    });
    // With no PO รมควัน to cost the meat from, a product with meat has no cost.
    const none = withProducts(seed, [box, tube]);
    expect(productCosts(none)).toMatchObject([
      { id: "box", meat: null, total: null },
      { id: "p1", meat: 0, total: Money.zero },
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
    expect(giftBoxes(given, "2026-09")).toEqual({
      boxes: Quantity.of(7, "ชิ้น"),
      value: Money.of(858),
    });
    expect(giftBoxes(seed, "2026-09")).toEqual({
      boxes: Quantity.of(0, "กล่อง"),
      value: null,
    });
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
    expect(codes(two)).toEqual(["PRD-0001", "PRD-0002"]);
    // A rename keeps it, whatever code is sent.
    expect(
      codes(
        withProducts(two, [box, { ...tube, name: "หลอด", code: "PRD-0009" }]),
      ),
    ).toEqual(["PRD-0001", "PRD-0002"]);
    // A product taken out of the list gave its code back: the next one gets it.
    const next = withProducts(withProducts(two, [box]), [
      box,
      { id: "p2", name: "ข้าวเหนียว" },
    ]);
    expect(codes(next)).toEqual(["PRD-0001", "PRD-0002"]);
    // A list saved before codes has none until any save of it.
    const old: Database = {
      ...built,
      config: { ...built.config, products: JSON.stringify([box, tube]) },
    };
    expect(codes(old)).toEqual(["", ""]);
    expect(codes(withProducts(old, [box, tube]))).toEqual([
      "PRD-0001",
      "PRD-0002",
    ]);
  });

  it("a stopped product is off a new sale or gift; a note that holds it is still edited and still counted", () => {
    const sold = mutate(
      two,
      saladaeng,
      "sale",
      { boxes: "3", "product.p1": "5", lineMan: "1" },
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
    expect(keys("sale")).not.toContain("product.p1");
    expect(keys("influencerBox")).not.toContain("product.p1");
    // The note that holds a count of it keeps the field.
    expect(keys("sale", sale.values)).toContain("product.p1");
    // What was jotted still takes stock and still counts as pieces.
    const chili = (db: Database) => item("ing-chili", "2026-09-14", db).sold;
    expect(chili(stopped)).toEqual(Quantity.of(8, "หลอด"));
    expect(plBetween(stopped, "2026-09-14", "2026-09-14").boxes).toEqual(
      Quantity.of(8, "ชิ้น"),
    );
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
    expect(chili(edit({ boxes: "4" }))).toEqual(Quantity.of(9, "หลอด"));
    expect(chili(edit({ "product.p1": "6" }))).toEqual(Quantity.of(9, "หลอด"));
    // A new note takes no count of it.
    const again = mutate(
      stopped,
      saladaeng,
      "sale",
      { boxes: "1", "product.p1": "5", lineMan: "1" },
      "",
      "2026-09-15",
    );
    expect(again.entries.at(-1)!.values["product.p1"]).toBeUndefined();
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

  it("a branch's copy holds the products and never their prices or costs", () => {
    const scoped = scopeDatabase(two, ["ศาลาแดง"]);
    expect(scoped.config.products).toBe(two.config.products);
    expect(scoped.config.productMoney).toBeUndefined();
    expect(JSON.stringify(scoped.config)).not.toContain("price");
    expect(item("m1", "2026-09-10", scoped).sold).toEqual(
      Quantity.of(10, "กล่อง"),
    );
  });

  it("CAL-10: an edited sale takes what it now says, a deleted one nothing", () => {
    const set = withRecipe(built, ["m1", "2"]);
    const edited = mutate(
      set,
      saladaeng,
      "entryEdit",
      { targetId: sale.id, values: JSON.stringify({ boxes: "15" }) },
      "",
      day,
    );
    expect(item("m1", "2026-09-10", edited)).toMatchObject({
      sold: Quantity.of(30, "กล่อง"),
      remaining: Quantity.of(10, "กล่อง"),
    });
    // 20 boxes would leave 0 on the 10th but take the 11th's use below zero (balanceBlock).
    expect(() =>
      mutate(
        set,
        saladaeng,
        "entryEdit",
        { targetId: sale.id, values: JSON.stringify({ boxes: "20" }) },
        "",
        day,
      ),
    ).toThrow("สาขาศาลาแดงมี กล่องบรรจุ ไม่พอ (มี 10 กล่อง ณ 11 ก.ย. 2569)");
    const gone = mutate(set, saladaeng, "void", { targetId: sale.id }, "", day);
    expect(item("m1", "2026-09-10", gone)).toMatchObject({
      sold: Quantity.of(0, "กล่อง"),
      remaining: Quantity.of(40, "กล่อง"),
    });
    expect(item("m1", "2026-09-11", gone).opening).toEqual(
      Quantity.of(40, "กล่อง"),
    );
  });

  it("CAL-10: an item is set once anything moved it", () => {
    // Nothing moved m3.
    expect(item("m3", "2026-09-13")).toMatchObject({
      set: false,
      remaining: Quantity.of(0, "ซอง"),
    });
    expect(branchItem(built, "มีนบุรี", "m1", "2026-09-13").set).toBe(false);
    // Before the receipt of the 7th the meat was not there either.
    expect(item("meat", "2026-09-06").set).toBe(false);
    expect(item("meat", "2026-09-07").set).toBe(true);
    // m1: nothing by the 7th, typed in on the 8th.
    expect(item("m1", "2026-09-07").set).toBe(false);
    expect(item("m1", "2026-09-08").set).toBe(true);
    // A box sold moved it.
    expect(
      item("m3", "2026-09-13", withRecipe(built, ["m3", "1"])),
    ).toMatchObject({ set: true, remaining: Quantity.of(-17, "ซอง") });
  });

  it("CAL-10: saving a day again changes that day, it does not take stock twice", () => {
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
      { targetId: sheet10.id, values: JSON.stringify({ "used.meat": "2" }) },
      "",
      "2026-09-10",
    );
    expect(item("meat", "2026-09-10", again)).toMatchObject({
      used: Weight.of(2),
      waste: Weight.of(0.3),
      remaining: Weight.of(11),
    });
    expect(item("meat", "2026-09-11", again).opening).toEqual(Weight.of(11));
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
    expect(item("meat", "2026-09-10", undone).remaining).toEqual(
      Weight.of(11.5),
    );
    // A second note of the same day is not refused: the later one is the day's.
    const twice = mutate(
      built,
      saladaeng,
      "daily",
      { sheet: "meat", "used.meat": "3", reporter: "ฝน" },
      "",
      "2026-09-10",
    );
    expect(item("meat", "2026-09-10", twice)).toMatchObject({
      used: Weight.of(3),
      waste: Weight.of(0),
      remaining: Weight.of(10),
    });
    expect(sheetNote(twice, "daily", "ศาลาแดง", "meat", "2026-09-10")?.id).toBe(
      last(twice).id,
    );
  });

  it("CAL-10: a branch starts empty: what was sent is what it holds, and the retired opening is refused and read as nothing", () => {
    // มีนบุรี holds nothing; the Owner sends it 5 กก. of smoked meat.
    const sent = mutate(
      built,
      owner,
      "transfer",
      { to: "มีนบุรี", qty: "5", receive: "now" },
      lot,
      "2026-09-12",
    );
    expect(branchItem(sent, "มีนบุรี", "meat", "2026-09-12")).toMatchObject({
      opening: Weight.of(0),
      autoReceived: Weight.of(5),
      remaining: Weight.of(5),
      set: true,
    });
    expect(branchItem(sent, "มีนบุรี", "meat", "2026-09-13")).toMatchObject({
      opening: Weight.of(5),
      remaining: Weight.of(5),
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
    expect(branchItem(old, "มีนบุรี", "meat", "2026-09-13").remaining).toEqual(
      Weight.of(5),
    );
  });

  it("RUL-05: a waste with no reason and an empty reporter are not missing, and a sheet that uses more than the branch holds is refused", () => {
    expect(sheet10.values.missing).toBeUndefined();
    // A waste reason and the reporter are no longer asked for (2026-11-25).
    expect(sheet11.values.missing).toBeUndefined();
    const bare = mutate(
      built,
      saladaeng,
      "daily",
      { sheet: "meat", "used.meat": "10", "waste.meat": "0" },
      "",
      "2026-09-13",
    );
    expect(last(bare).values.missing).toBeUndefined();
    expect(item("meat", "2026-09-13", bare).remaining).toEqual(Weight.of(0.5));
    // A balance never goes below zero (2026-12-18).
    expect(() =>
      mutate(
        built,
        saladaeng,
        "daily",
        { sheet: "meat", "used.meat": "99" },
        "",
        "2026-09-13",
      ),
    ).toThrow("สาขาศาลาแดงมี เนื้อ ไม่พอ (มี 10.5 กก. ณ 13 ก.ย. 2569)");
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
          sku: "",
          name: "เนื้อ",
          unit: "กก.",
          total: Weight.of(0.3),
          days: [
            { date: "2026-09-10", waste: Weight.of(0.3), reason: "ตกพื้น" },
          ],
        },
        {
          id: "ing-chili",
          sku: "ING-0002",
          name: "น้ำพริก",
          unit: "หลอด",
          total: Quantity.of(2, "หลอด"),
          days: [
            { date: "2026-09-11", waste: Quantity.of(2, "หลอด"), reason: "" },
          ],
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
          total: Quantity.of(5, "ถุง"),
          days: [
            { date: "2026-09-13", waste: Quantity.of(1, "ถุง"), reason: "ขาด" },
            {
              date: "2026-09-12",
              waste: Quantity.of(4, "ถุง"),
              reason: "เปียกน้ำ",
            },
          ],
        },
      ],
    });
  });

  it("an ingredient bought on Accounting joins 「รายชื่อวัตถุดิบ」 under an ING code and is stocked like a material", () => {
    const buy = (d: Database, values: Values) =>
      mutate(
        d,
        owner,
        "expense",
        {
          itemType: "วัตถุดิบ",
          qty: "10",
          // Into the central warehouse.
          purpose: "company",
          warehouse: "central",
          ...values,
        },
        "",
        day,
      );
    let d = buy(seed, { item: "ข้าวเหนียว " });
    const [rice] = ingredientList(d.config);
    expect(rice).toMatchObject({
      sku: "ING-0001",
      name: "ข้าวเหนียว",
      unit: "ชิ้น",
    });
    expect(rice.id).toMatch(/^ing-/);
    expect(last(d).values.sku).toBe("ING-0001");
    // Bought again under another case: the same row, the same code.
    d = buy(d, { item: "ข้าวเหนียว".toUpperCase() });
    expect(ingredientList(d.config)).toHaveLength(1);
    // A ledger item has no code; an old item edited into วัตถุดิบ joins as the next.
    d = mutate(d, owner, "expense", { item: "น้ำพริก", qty: "4" }, "", day);
    expect(last(d).values.sku).toBe("");
    d = mutate(
      d,
      owner,
      "entryEdit",
      {
        targetId: last(d).id,
        values: JSON.stringify({ itemType: "วัตถุดิบ" }),
      },
      "",
      day,
    );
    expect(ingredientList(d.config).map((i) => i.sku)).toEqual([
      "ING-0001",
      "ING-0002",
    ]);
    expect(entries(d, "expense").at(-1)!.values.sku).toBe("ING-0002");
    expect(skuFor(d, "ของใหม่").sku).toBe("");
    // On a branch's Stock sheet after the meat; moved there from the central warehouse.
    expect(sheetItems(d, "meat").map((row) => row.id)).toEqual([
      rice.id,
      ingredientList(d.config)[1].id,
    ]);
    d = mutate(
      d,
      owner,
      "transfer",
      { from: "central", to: "ศาลาแดง", item: "ข้าวเหนียว", qty: "3" },
      "",
      day,
    );
    expect(branchItem(d, "ศาลาแดง", rice.id, day).remaining).toEqual(
      Quantity.of(3, "ชิ้น"),
    );
    expect(
      stockLines(d, day).find((line) => line.sku === "ING-0001")!.at,
    ).toMatchObject({
      central: Quantity.of(17, "ชิ้น"),
      ศาลาแดง: Quantity.of(3, "ชิ้น"),
    });
    // A removed row's code is never given again.
    const removed = mutate(
      d,
      owner,
      "config",
      { ingredientList: JSON.stringify([{ ...rice, name: "ข้าว" }]) },
      "",
      day,
    );
    expect(buy(removed, { item: "เกลือป่น" }).config.ingredientList).toContain(
      "ING-0003",
    );
  });

  it("a kind of meat has an RM code: meat is RM-0001, a new kind the next past the list's highest", () => {
    expect(meatTypes(seed.config)[0]).toEqual({
      id: "meat",
      code: "RM-0001",
      name: "เนื้อ",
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
        { id: "meat", name: "เนื้อ" },
        { id: "meat-a", name: "วากิว" },
      ],
    );
    expect(meatTypes(d.config).map((m) => m.code)).toEqual([
      "RM-0001",
      "RM-0002",
    ]);
    d = save(d, [{ id: "meat", name: "เนื้อ" }]);
    d = save(d, [
      { id: "meat", name: "เนื้อ" },
      { id: "meat-b", name: "ออสเตรเลีย" },
    ]);
    // meat-a is out of the list: its RM-0002 is free again.
    expect(meatTypes(d.config)[1].code).toBe("RM-0002");
  });

  it("CAL-13: a supplier's balance is its bills less what was paid to it", () => {
    expect(supplierBalances(built)).toEqual([
      {
        supplier: "Foodiva",
        billed: Money.of(50000),
        paid: Money.of(20000),
        left: Money.of(30000),
      },
      {
        supplier: "Chef House",
        billed: Money.of(6000),
        paid: Money.zero,
        left: Money.of(6000),
      },
      {
        supplier: "โรงพิมพ์",
        billed: Money.of(3000),
        paid: Money.of(900),
        left: Money.of(2100),
      },
    ]);
  });

  it("CAL-14: gift boxes are a figure of their own and leave the P&L alone", () => {
    expect(giftBoxes(built, "2026-09")).toEqual({
      boxes: Quantity.of(2, "กล่อง"),
      value: Money.of(338),
    });
    const more = mutate(
      built,
      saladaeng,
      "influencerBox",
      { influencer: "@y", boxes: "8" },
      "",
      "2026-09-14",
    );
    expect(giftBoxes(more, "2026-09")).toEqual({
      boxes: Quantity.of(10, "กล่อง"),
      value: Money.of(1690),
    });
    expect(monthPl(more, "2026-09")).toEqual(monthPl(built, "2026-09"));
  });
});

describe("SKU: materials and ledger items", () => {
  const jot = (d: Database, item: string, by: Actor = owner) =>
    mutate(d, by, "expense", { item, amount: "10" }, "", day);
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

  it("the seed's materials are MAT-0001 to MAT-0023, each with its unit, and a ledger item has no code", () => {
    expect(materialList(seed).map((m) => m.sku)).toEqual(
      Array.from(
        { length: 23 },
        (_, i) => `MAT-${String(i + 1).padStart(4, "0")}`,
      ),
    );
    expect(materialList(seed)[0]).toEqual({
      id: "m1",
      sku: "MAT-0001",
      name: "กล่องบรรจุ",
      unit: "กล่อง",
    });
    expect(materialList(seed).at(-1)).toMatchObject({
      name: "ถุงหิ้วพลาสติกใส 12x20",
      unit: "ห่อ",
    });
    const d = jot(seed, "กระดาษ A4");
    expect(sku(d)).toBe("");
    expect(skuFor(d, "ยางลบ")).toEqual({ sku: "", isNew: false });
    expect(skuFor(d, " ")).toEqual({ sku: "", isNew: false });
  });

  it("an expense named as a material carries the material's SKU and moves no stock", () => {
    const before = branchItem(seed, "ศาลาแดง", "m3", day);
    const d = mutate(
      seed,
      owner,
      "expense",
      { item: " ซองข้าวเหนียว", qty: "500", amount: "900" },
      "",
      day,
    );
    expect(sku(d)).toBe("MAT-0003");
    expect(skuFor(d, "ซองข้าวเหนียว")).toEqual({
      sku: "MAT-0003",
      isNew: false,
    });
    expect(branchItem(d, "ศาลาแดง", "m3", day)).toEqual(before);
    // The form offers every item, the materials included, each under its SKU.
    expect(
      fields("expense", d, owner).find((f) => f.key === "item")!.options,
    ).toContainEqual(
      expect.objectContaining({ value: "ซองข้าวเหนียว", label: "MAT-0003" }),
    );
  });

  it("a material added in Settings takes the next MAT- number, whatever the save sends", () => {
    const d = jot(seed, "กระดาษ A4");
    const rows = JSON.parse(d.config.materialList);
    const added = config(d, {
      materialList: JSON.stringify([
        ...rows,
        { id: "mx", sku: "MAT-0001", name: "เชือก", perBox: "" },
        { id: "my", name: "เทป", perBox: "" },
      ]),
    });
    expect(materialList(added).slice(-3)).toMatchObject([
      { id: "m23", sku: "MAT-0023" },
      { id: "mx", sku: "MAT-0024" },
      { id: "my", sku: "MAT-0025" },
    ]);
  });

  it("a rename keeps a material's code; an old ledger code shows as the name typed", () => {
    let d = jot(seed, "กระดาษ A4");
    const id = last(d).id;
    const rows: Values[] = JSON.parse(d.config.materialList);
    d = config(d, {
      materialList: JSON.stringify(
        rows.map((row) =>
          row.id === "m3" ? { ...row, name: "ซองข้าว", sku: "" } : row,
        ),
      ),
    });
    expect(materialList(d)[2]).toMatchObject({
      id: "m3",
      sku: "MAT-0003",
      name: "ซองข้าว",
    });
    expect(skuOf(d, id)).toBe("");
    // A note saved before ledger items lost their codes: its row shows the name, no code.
    const old = structuredClone(d);
    old.entries.find((e) => e.id === id)!.values.sku = "SKU-0001";
    expect(ledgerRows(old).find((row) => row.id === id)).toMatchObject({
      item: "กระดาษ A4",
      sku: "",
    });
    expect(name(old, "SKU-0001")).toBeUndefined();
    expect(skuOf(edit(old, id, { qty: "3" }), id)).toBe("");
  });

  it("a new material named as a ledger item gets a MAT- code of its own", () => {
    const d = jot(seed, "ปากกา");
    const rows: Values[] = JSON.parse(d.config.materialList);
    const pen = config(d, {
      materialList: JSON.stringify([
        ...rows,
        { id: "mz", name: "ปากกา", perBox: "" },
      ]),
    });
    expect(materialList(pen).find((m) => m.id === "mz")?.sku).toBe("MAT-0024");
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
    expect(materialList(old)[0].sku).toBe("");
    const saved = config(old, { materialList: old.config.materialList });
    expect(materialList(saved)[0].sku).toBe("MAT-0001");
  });

  it("is jotted by the Owner only", () => {
    expect(() => jot(seed, "กระดาษ", saladaeng)).toThrow();
  });

  it("a branch adds a row to the material list, with its unit and the next SKU, and renames one", () => {
    const item = (d: Database, by: Actor, values: Values) =>
      mutate(d, by, "stockItem", values, "", day);
    const added = item(seed, saladaeng, {
      name: " ช้อนพลาสติก ",
      unit: "แพ็ค",
    });
    const row = materialList(added).at(-1)!;
    expect(row).toEqual({
      id: last(added).values.id,
      sku: "MAT-0024",
      name: "ช้อนพลาสติก",
      unit: "แพ็ค",
    });
    expect(row.id).toBeTruthy();
    expect(materialList(added)).toHaveLength(24);
    // A ledger item takes no code; the row is a line of the stock and of a sheet.
    expect(sku(jot(added, "กระดาษ A4"))).toBe("");
    expect(stockLines(added, day).at(-1)).toMatchObject({
      sku: "MAT-0024",
      materialId: row.id,
    });
    expect(fields("daily", added, minburi).map((f) => f.key)).toContain(
      `used.${row.id}`,
    );
    // The other branch renames it and changes its unit: the list is one for both.
    const renamed = item(added, minburi, {
      id: row.id,
      name: "ช้อน",
      unit: "กล่อง",
    });
    expect(materialList(renamed).at(-1)).toEqual({
      ...row,
      name: "ช้อน",
      unit: "กล่อง",
    });
    expect(materialList(renamed)).toHaveLength(24);
    // A seeded row too; a unit left empty stays as it was.
    const first = item(renamed, saladaeng, { id: "m1", name: "กล่องอาหาร" });
    expect(materialList(first)[0]).toEqual({
      id: "m1",
      sku: "MAT-0001",
      name: "กล่องอาหาร",
      unit: "กล่อง",
    });
    // Refused as a Settings row is: no name, a name twice, a row that is not there.
    expect(() => item(added, minburi, { name: " " })).toThrow(
      "รายชื่อวัสดุ: มีแถวที่ยังไม่ได้ใส่ชื่อ",
    );
    expect(() => item(added, minburi, { name: "ช้อนพลาสติก" })).toThrow(
      "รายชื่อวัสดุ: 「ช้อนพลาสติก」มีรายการนี้อยู่แล้ว",
    );
    expect(() => item(added, minburi, { id: "m1", name: "ซองเนื้อ" })).toThrow(
      "มีรายการนี้อยู่แล้ว",
    );
    expect(() => item(added, minburi, { id: "nope", name: "x" })).toThrow(
      "ไม่พบรายการนี้ในรายชื่อวัสดุ",
    );
    expect(() => item(seed, owner, { name: "x" })).toThrow(
      "บัญชีนี้ไม่มีสิทธิ์จดรายการนี้",
    );
    // Its own branch deletes the note: the row is gone, its number is not given again.
    const gone = mutate(
      added,
      saladaeng,
      "void",
      { targetId: last(added).id },
      "",
      day,
    );
    expect(materialList(gone)).toHaveLength(23);
    expect(last(item(gone, saladaeng, { name: "ตะเกียบ" })).values.sku).toBe(
      "MAT-0025",
    );
  });

  it("a Settings save is the material list from then on, and later rows of a branch go on top of it", () => {
    const item = (d: Database, by: Actor, values: Values) =>
      mutate(d, by, "stockItem", values, "", day);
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
      sku: "MAT-0024",
      name: "ช้อนส้อม",
      unit: "แพ็ค",
    });
    expect(materialList(d)[1].name).toBe("ซองเนื้อใหญ่");
    // A row jotted after the save applies again.
    d = item(d, minburi, { id, name: "ช้อนไม้" });
    d = item(d, minburi, { name: "หลอด", unit: "ห่อ" });
    expect(materialList(d).slice(-2)).toMatchObject([
      { id, name: "ช้อนไม้", sku: "MAT-0024" },
      { name: "หลอด", unit: "ห่อ", sku: "MAT-0025" },
    ]);
    // A branch's copy holds the same list.
    expect(materialList(scopeDatabase(d, ["ศาลาแดง"]))).toEqual(
      materialList(d),
    );
  });
});

describe("ledger: PO rows", () => {
  const rows = ledgerRows(db).filter((row) => row.source === "po");

  it("lists every PO เนื้อ and PO รมควัน with its amount", () => {
    expect(rows).toHaveLength(purchaseLots(db).length + shipments(db).length);
    const [po1] = purchaseLots(db);
    const [lot1] = shipments(db);
    // The Foodiva invoice; the Chef House invoice.
    expect(rows.find((row) => row.lotId === po1.id)!.poAmount).toEqual(
      Money.of(140000),
    );
    expect(rows.find((row) => row.lotId === lot1.id)!.poAmount).toEqual(
      Money.of(24000),
    );
  });

  it("spreads a supplier's payments over its POs oldest first", () => {
    const [po1, po2] = purchaseLots(db);
    const [lot1] = shipments(db);
    const row = (id: string) => rows.find((r) => r.lotId === id)!;
    expect(row(lot1.id)).toMatchObject({
      paid: Money.of(24000),
      status: "paid",
    });
    expect(row(po1.id)).toMatchObject({
      paid: Money.of(70000),
      status: "pending",
    });
    expect(row(po2.id)).toMatchObject({ paid: Money.zero, status: "pending" });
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
    expect(after(po1.id)).toMatchObject({
      paid: Money.of(140000),
      status: "paid",
    });
    expect(after(po2.id)).toMatchObject({
      paid: Money.of(10000),
      status: "pending",
    });
    // Each PO keeps the payments it took (their receipts show on the PO).
    const payment = d.entries.at(-1)!;
    expect(after(po1.id).payNotes).toContainEqual(payment);
    expect(after(po2.id).payNotes).toEqual([payment]);
    expect(row(po2.id).payNotes).toBeUndefined();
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
  /** What the PO rows and the Finance rows say was paid, against the money out. */
  const paid = (d: Database) =>
    Money.sum(
      ledgerRows(d)
        .filter((row) => row.origin !== "manual")
        .map((row) => row.paid!),
    );
  const out = (d: Database) => Money.sum(outflows(d).map((o) => o.amount));
  const pay = (d: Database, values: Record<string, string>, by = owner) =>
    mutate(d, by, "pay", values, "", day);

  it("puts every money-out line on a row, none of it twice", () => {
    expect(finance(db).length).toBeGreaterThan(0);
    expect(paid(db)).toEqual(out(db));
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
    expect(paid(d)).toEqual(out(d));
    expect(finance(d).slice(0, 2)).toMatchObject([
      { item: "ค่าส่งกล่องแจก", itemType: "การตลาด", paid: Money.of(60) },
      {
        itemType: "อื่นๆ",
        paid: Money.of(40),
        purpose: "project",
        detail: "ศาลาแดง",
      },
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
    expect(finance(d)).toEqual([]);
    d = pay(d, { category: "meat", amount: "700", supplier: "Foodiva" });
    // A supplier with no PO, and no supplier at all: the whole payment.
    d = pay(d, { category: "meat", amount: "50", supplier: "ร้านอื่น" });
    d = pay(d, { category: "rent", amount: "20", detail: "ค่าไฟ" });
    expect(ledgerRows(d).find((row) => row.source === "po")).toMatchObject({
      paid: Money.of(1000),
      status: "paid",
    });
    expect(finance(d)).toMatchObject([
      {
        paid: Money.of(20),
        item: "ค่าเช่า/น้ำไฟ",
        detail: "ค่าไฟ",
        purpose: "project",
      },
      { paid: Money.of(50), vendor: "ร้านอื่น", detail: "" },
      { paid: Money.of(300), vendor: "Foodiva", itemType: "เนื้อ" },
    ]);
    expect(finance(d)[2].detail).toContain("700");
    expect(paid(d)).toEqual(out(d));
    expect(ledgerSummary(ledgerRows(d))).toEqual({
      reserved: Money.zero,
      waiting: 0,
    });
  });

  it("names the type after the pay category", () => {
    const custom = { id: "consult", name: "ค่าที่ปรึกษา" };
    const d0 = {
      ...seed,
      config: {
        ...seed.config,
        payCategories: JSON.stringify([...payCategories(seed.config), custom]),
      },
    };
    const types = Object.fromEntries(
      payCategories(d0.config).map((c) => [
        c.id,
        finance(pay(d0, { category: c.id, amount: "1" }))[0].itemType,
      ]),
    );
    expect(types).toEqual({
      meat: "เนื้อ",
      smoke: "ค่ารม",
      packaging: "วัสดุบรรจุภัณฑ์",
      ingredient: "วัตถุดิบ",
      payroll: "ค่าแรง",
      rent: "ค่าเช่า/น้ำไฟ",
      transport: "ขนส่ง",
      marketing: "การตลาด",
      capex: "สินทรัพย์",
      other: "อื่นๆ",
      consult: "ค่าที่ปรึกษา",
    });
    // The hand-jotted form suggests them; it does not offer the PO source.
    const form = fields("expense", seed, owner);
    expect(
      form.find((f) => f.key === "itemType")!.options!.map((o) => o.value),
    ).toEqual(expect.arrayContaining(["อื่นๆ", "ค่าแรง", "การตลาด"]));
    expect(
      form.find((f) => f.key === "source")!.options!.map((o) => o.value),
    ).toEqual(["advance", "transfer", "credit"]);
  });

  it("reads the pay note's source, เงินโอน when it has none, always the project's", () => {
    // The pay form offers the expense form's sources, starts at เงินโอน, and none is fine.
    const source = (kind: "pay" | "expense") =>
      fields(kind, seed, owner).find((f) => f.key === "source");
    expect(source("pay")).toEqual(source("expense"));
    expect(defaults("pay")).toEqual({ source: "transfer" });
    let d = pay(seed, { category: "rent", amount: "1", source: "credit" });
    expect(d.entries.at(-1)!.values.missing).toBeUndefined();
    d = pay(
      d,
      { category: "other", amount: "2", source: "advance" },
      saladaeng,
    );
    d = pay(d, { category: "rent", amount: "3" });
    expect(d.entries.at(-1)!.values).toMatchObject({ source: "" });
    expect(d.entries.at(-1)!.values.missing).toBeUndefined();
    d = mutate(d, saladaeng, "sale", { boxes: "1", expense: "4" }, "", day);
    expect(
      finance(d).map((row) => [row.paid, row.source, row.sourceLabel]),
    ).toEqual([
      [Money.of(4), "transfer", "เงินโอน"],
      [Money.of(3), "transfer", "เงินโอน"],
      [Money.of(2), "advance", "พนักงานสำรองจ่าย"],
      [Money.of(1), "credit", "บัตรเครดิต"],
    ]);
    expect(
      finance(d).every(
        (row) => row.purpose === "project" && row.project === "nn-x-delivery",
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
      {
        item: "กล่องบรรจุ",
        qty: Quantity.of(10),
        project: "nn-x-delivery",
      },
    ]);
    expect(projectAssets(d)).toEqual([]);
  });
});

describe("ledger: summary", () => {
  it("holds the pending POs' unpaid remainders", () => {
    const rows = ledgerRows(db);
    const waiting = rows.filter(
      (row) => row.source === "po" && row.status === "pending",
    );
    expect(waiting.length).toBeGreaterThan(0);
    expect(ledgerSummary(rows)).toMatchObject({
      waiting: waiting.length,
      reserved: Money.of(322000 - 70000),
    });

    // Two POs of ฿1.005 (kg × price) hold ฿2.01: rounded once, not ฿1.01 each.
    const po = { supplier: "Foodiva", orderedKg: "0.15", price: "6.7" };
    const two = [1, 2].reduce(
      (x) => mutate(x, owner, "purchase", po, "", day),
      seed,
    );
    expect(ledgerRows(two)[0].poAmount).toEqual(Money.of(1.01));
    expect(ledgerSummary(ledgerRows(two)).reserved).toEqual(Money.of(2.01));
  });

  it("keeps a row saved with the retired เงินสดย่อย source, with no source", () => {
    const d = mutate(seed, owner, "expense", { item: "x" }, "", day);
    const old = {
      ...d,
      entries: d.entries.map((e) => ({
        ...e,
        values: { ...e.values, source: "petty" },
      })),
    };
    expect(ledgerRows(old)[0].source).toBe("");
    expect(() =>
      mutate(seed, owner, "expense", { item: "x", source: "petty" }, "", day),
    ).toThrow();
  });
});

describe("Inventory: what the project owns", () => {
  it("lists only packaging bought for the project and preserves other Accounting rows", () => {
    const buy = (d: Database, values: Record<string, string>) =>
      mutate(
        d,
        owner,
        "expense",
        { purpose: "project", project: "nn-x-delivery", ...values },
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
      warehouse: "ศาลาแดง",
      qty: "50",
      amount: "500",
    });
    d = buy(d, {
      itemType: "วัสดุบรรจุภัณฑ์",
      item: "กล่องบรรจุ",
      warehouse: "มีนบุรี",
      qty: "30",
      amount: "300",
    });
    // Not the project's: the central warehouse's, the office's, another project's, a
    // cancelled one.
    d = buy(d, {
      itemType: "วัสดุบรรจุภัณฑ์",
      item: "กล่องบรรจุ",
      purpose: "company",
      warehouse: "central",
      qty: "20",
      amount: "200",
    });
    d = buy(d, { itemType: "สินทรัพย์", item: "โต๊ะ", purpose: "company" });
    d = buy(d, { itemType: "สินทรัพย์", item: "ป้าย", project: "nn-x-prg" });
    d = buy(d, { itemType: "สินทรัพย์", item: "พัดลม", status: "cancelled" });
    for (const itemType of [
      "ค่าแรง",
      "ค่ารม",
      "ค่าเช่า/น้ำไฟ",
      "ภาษี",
      "โอนภายใน",
      "อื่นๆ",
      "",
    ]) {
      d = buy(d, {
        itemType,
        item: `expense-${itemType}`,
        qty: "1",
        amount: "100",
      });
    }
    const accounting = ledgerRows(d);
    expect(projectAssets(d, "nn-x-delivery")).toMatchObject([
      {
        type: "วัสดุบรรจุภัณฑ์",
        // The material of Settings: its SKU.
        rows: [
          {
            sku: "MAT-0001",
            qty: Quantity.of(80),
            paid: Money.of(800),
            times: 2,
          },
        ],
      },
    ]);
    expect(projectAssets(d, "nn-x-delivery")).toHaveLength(1);
    // With no project, all of it.
    expect(projectAssets(d)[0].rows).toMatchObject([
      { sku: "MAT-0001", qty: Quantity.of(100), paid: Money.of(1000) },
    ]);
    expect(ledgerRows(d)).toEqual(accounting);
    expect(accounting.find((row) => row.item === "ตู้เย็น")).toMatchObject({
      paid: Money.of(9000),
    });
    expect(
      accounting.filter((row) => row.item.startsWith("expense-")),
    ).toHaveLength(7);
  });
});

describe("central warehouse: stock per place", () => {
  const buy = (d: Database, values: Values, date = "2026-09-01") =>
    mutate(
      d,
      owner,
      "expense",
      {
        // Into the central warehouse it is the company's, into a branch the project's.
        ...(values.warehouse
          ? { purpose: "project", project: "nn-x-delivery" }
          : { purpose: "company", warehouse: "central" }),
        ...values,
      },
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
      { targetId: id, values: JSON.stringify(values) },
      "",
      day,
    );
  const line = (d: Database, sku: string) =>
    stockLines(d, day).find((row) => row.sku === sku)!;
  // A material: only an item with a code is stock (a ledger item has none).
  const box = "MAT-0001";

  it("an expense goes into the place it names: the company's the central warehouse, the shop's a branch, another project's its own", () => {
    let d = buy(seed, { item: "กล่องบรรจุ", qty: "3" });
    expect(last(d).branch).toBe("");
    d = buy(d, { item: "กล่องบรรจุ", qty: "2", warehouse: "มีนบุรี" });
    // Stamped with the branch, so its stock line reaches that branch's copy.
    expect(last(d).branch).toBe("มีนบุรี");
    d = buy(d, {
      item: "กล่องบรรจุ",
      qty: "9",
      purpose: "project",
      project: "nn-x-prg",
    });
    expect(last(d).values.warehouse).toBeUndefined();
    expect(last(d).branch).toBe("");
    // Not stock: the company's that names no warehouse (an old one), a cancelled one, one with
    // no quantity.
    d = buy(d, {
      item: "กล่องบรรจุ",
      qty: "9",
      warehouse: "",
      purpose: "company",
    });
    d = buy(d, { item: "กล่องบรรจุ", qty: "9", status: "cancelled" });
    d = buy(d, { item: "กล่องบรรจุ" });
    // A ledger item has no code: no line.
    d = buy(d, { item: "ตู้เย็น", qty: "3" });
    expect(stockLines(d, day).some((row) => row.name === "ตู้เย็น")).toBe(
      false,
    );
    expect(line(d, box)).toEqual({
      sku: box,
      name: "กล่องบรรจุ",
      materialId: "m1",
      at: {
        central: Quantity.of(3, "กล่อง"),
        ศาลาแดง: Quantity.of(0, "กล่อง"),
        มีนบุรี: Quantity.of(2, "กล่อง"),
        "nn-x-prg": Quantity.of(9, "กล่อง"),
      },
      inTransit: Quantity.of(0, "กล่อง"),
    });
    // Every Settings material is a line, bought or not.
    expect(stockLines(seed, day)).toHaveLength(23);
    expect(line(seed, "MAT-0001")).toMatchObject({
      name: "กล่องบรรจุ",
      materialId: "m1",
      at: {
        central: Quantity.of(0, "กล่อง"),
        ศาลาแดง: Quantity.of(0, "กล่อง"),
        มีนบุรี: Quantity.of(0, "กล่อง"),
      },
    });
  });

  it("an edited, cancelled or deleted expense moves the balance with it", () => {
    let d = buy(seed, { item: "กล่องบรรจุ", qty: "3" });
    const id = last(d).id;
    d = edit(d, id, { qty: "5" });
    expect(line(d, box).at.central).toEqual(Quantity.of(5, "กล่อง"));
    // Into a branch it goes by a transfer: the entry's branch is fixed when it is saved.
    expect(() =>
      edit(d, id, {
        purpose: "project",
        project: "nn-x-delivery",
        warehouse: "มีนบุรี",
      }),
    ).toThrow("แก้เป็นคลังของสาขาอื่นไม่ได้");
    // A cancelled or deleted one bought nothing.
    expect(line(edit(d, id, { status: "cancelled" }), box).at.central).toEqual(
      Quantity.of(0, "กล่อง"),
    );
    d = mutate(d, owner, "void", { targetId: id }, "", day);
    expect(line(d, box).at.central).toEqual(Quantity.of(0, "กล่อง"));
    // One bought into a branch may be edited back to the central warehouse, as the company's.
    d = buy(seed, { item: "กล่องบรรจุ", qty: "2", warehouse: "มีนบุรี" });
    expect(() => edit(d, last(d).id, { warehouse: "central" })).toThrow(
      "บริษัทส่วนกลาง",
    );
    d = edit(d, last(d).id, { purpose: "company", warehouse: "central" });
    expect(line(d, box).at).toMatchObject({
      central: Quantity.of(2, "กล่อง"),
      มีนบุรี: Quantity.of(0, "กล่อง"),
    });
  });

  it("a transfer arrives at once, or when the branch confirms; more than the place holds is refused", () => {
    let d = buy(seed, { item: "กล่องบรรจุ", qty: "7" });
    d = send(d, { item: "กล่องบรรจุ", to: "ศาลาแดง", qty: "1" });
    expect(last(d)).toMatchObject({
      role: "owner",
      branch: "",
      values: {
        item: "กล่องบรรจุ",
        itemName: "กล่องบรรจุ",
        sku: box,
        from: "central",
        to: "ศาลาแดง",
      },
    });
    expect(line(d, box).at).toEqual({
      central: Quantity.of(6, "กล่อง"),
      ศาลาแดง: Quantity.of(1, "กล่อง"),
      มีนบุรี: Quantity.of(0, "กล่อง"),
      "nn-x-prg": Quantity.of(0, "กล่อง"),
    });
    // A balance never goes below zero (2026-12-18).
    expect(() =>
      send(d, { item: "กล่องบรรจุ", to: "มีนบุรี", qty: "7" }),
    ).toThrow("คลังกลางมี กล่องบรรจุ ไม่พอ (มี 6 กล่อง ณ 2 ก.ย. 2569)");
    // Waiting for the branch: in neither place.
    d = send(d, {
      item: "กล่องบรรจุ",
      to: "มีนบุรี",
      qty: "4",
      receive: "confirm",
    });
    const sent = last(d).id;
    expect(line(d, box)).toMatchObject({
      at: {
        central: Quantity.of(2, "กล่อง"),
        ศาลาแดง: Quantity.of(1, "กล่อง"),
        มีนบุรี: Quantity.of(0, "กล่อง"),
      },
      inTransit: Quantity.of(4, "กล่อง"),
    });
    expect(pendingTransfers(d, "มีนบุรี").map((e) => e.id)).toEqual([sent]);
    expect(pendingTransfers(d, "ศาลาแดง")).toEqual([]);
    // Only the branch it was sent to confirms it, all of it, once.
    expect(() => receive(d, saladaeng, sent)).toThrow(
      "ไม่พบรายการจัดสรรที่รอสาขานี้ยืนยันรับ",
    );
    expect(() => receive(d, owner, sent)).toThrow(
      "บัญชีนี้ไม่มีสิทธิ์จดรายการนี้",
    );
    const got = receive(d, minburi, sent);
    expect(last(got)).toMatchObject({ role: "branch", branch: "มีนบุรี" });
    expect(line(got, box)).toMatchObject({
      at: {
        central: Quantity.of(2, "กล่อง"),
        ศาลาแดง: Quantity.of(1, "กล่อง"),
        มีนบุรี: Quantity.of(4, "กล่อง"),
      },
      inTransit: Quantity.of(0, "กล่อง"),
    });
    expect(pendingTransfers(got, "มีนบุรี")).toEqual([]);
    expect(() => receive(got, minburi, sent)).toThrow("รายการนี้ยืนยันรับแล้ว");
    // The receipt is the branch's (or the Owner's) to delete: the transfer waits again. Only
    // the Owner edits it, its date and note, never the transfer it is of.
    const receipt = { targetId: last(got).id };
    expect(
      pendingTransfers(mutate(got, owner, "void", receipt, "", day), "มีนบุรี"),
    ).toHaveLength(1);
    expect(() => mutate(got, minburi, "entryEdit", receipt, "", day)).toThrow(
      "รายการชนิดนี้แก้ไขย้อนหลังไม่ได้",
    );
    expect(
      last(
        mutate(
          got,
          owner,
          "entryEdit",
          { ...receipt, values: '{"note":"x"}' },
          "",
          day,
        ),
      ).values["to.note"],
    ).toBe("x");
    const back = mutate(got, minburi, "void", receipt, "", day);
    expect(line(back, box)).toMatchObject({
      at: { มีนบุรี: Quantity.of(0, "กล่อง") },
      inTransit: Quantity.of(4, "กล่อง"),
    });
    expect(pendingTransfers(back, "มีนบุรี").map((e) => e.id)).toEqual([sent]);
    // Branch to branch, and back to the central warehouse (there at once, whatever is asked).
    d = send(got, {
      item: "กล่องบรรจุ",
      from: "ศาลาแดง",
      to: "มีนบุรี",
      qty: "1",
    });
    // After the receipt of the 4th: มีนบุรี holds only 1 on the 2nd.
    d = send(
      d,
      {
        item: "กล่องบรรจุ",
        from: "มีนบุรี",
        to: "central",
        qty: "2",
        receive: "confirm",
      },
      "2026-09-05",
    );
    expect(last(d).values.receive).toBeUndefined();
    expect(line(d, box)).toMatchObject({
      at: {
        central: Quantity.of(4, "กล่อง"),
        ศาลาแดง: Quantity.of(0, "กล่อง"),
        มีนบุรี: Quantity.of(3, "กล่อง"),
      },
      inTransit: Quantity.of(0, "กล่อง"),
    });
    // The Owner edits and deletes one.
    expect(line(edit(d, last(d).id, { qty: "3" }), box).at.central).toEqual(
      Quantity.of(5, "กล่อง"),
    );
    const gone = mutate(d, owner, "void", { targetId: last(d).id }, "", day);
    expect(line(gone, box).at).toMatchObject({
      central: Quantity.of(2, "กล่อง"),
      มีนบุรี: Quantity.of(5, "กล่อง"),
    });
  });

  it("a material's transfers come in by themselves on its sheet, a waiting one on the day the branch confirms", () => {
    const m1 = (x: Database, date = day) =>
      branchItem(x, "ศาลาแดง", "m1", date);
    // The material's name: its SKU.
    let d = buy(seed, { item: "กล่องบรรจุ", qty: "100" });
    expect(last(d).values.sku).toBe("MAT-0001");
    d = mutate(
      d,
      saladaeng,
      "daily",
      { sheet: "materials", "received.m1": "10", reporter: "ฝน" },
      "",
      "2026-09-01",
    );
    d = send(d, { item: "กล่องบรรจุ", to: "ศาลาแดง", qty: "40" }, "2026-09-02");
    expect(m1(d, "2026-09-02")).toMatchObject({
      opening: Quantity.of(10, "กล่อง"),
      autoReceived: Quantity.of(40, "กล่อง"),
      remaining: Quantity.of(50, "กล่อง"),
    });
    d = mutate(
      d,
      saladaeng,
      "daily",
      { sheet: "materials", "used.m1": "5", reporter: "ฝน" },
      "",
      "2026-09-03",
    );
    expect(m1(d).remaining).toEqual(Quantity.of(45, "กล่อง"));
    // Sent back to the central warehouse: out of the branch that day.
    d = send(
      d,
      { item: "กล่องบรรจุ", from: "ศาลาแดง", to: "central", qty: "5" },
      "2026-09-04",
    );
    expect(m1(d, "2026-09-04")).toMatchObject({
      opening: Quantity.of(45, "กล่อง"),
      autoReceived: Quantity.of(-5, "กล่อง"),
      remaining: Quantity.of(40, "กล่อง"),
    });
    d = buy(
      d,
      { item: "กล่องบรรจุ", qty: "20", warehouse: "ศาลาแดง" },
      "2026-09-05",
    );
    // Sent with "confirm": not in the branch until it says so.
    d = send(
      d,
      { item: "กล่องบรรจุ", to: "ศาลาแดง", qty: "7", receive: "confirm" },
      "2026-09-05",
    );
    expect(m1(d, "2026-09-05").autoReceived).toEqual(Quantity.of(20, "กล่อง"));
    expect(m1(d).remaining).toEqual(Quantity.of(60, "กล่อง"));
    expect(line(d, "MAT-0001")).toMatchObject({
      materialId: "m1",
      at: {
        central: Quantity.of(58, "กล่อง"),
        ศาลาแดง: Quantity.of(60, "กล่อง"),
        มีนบุรี: Quantity.of(0, "กล่อง"),
      },
      inTransit: Quantity.of(7, "กล่อง"),
    });
    // Confirmed (the receipt is dated the 4th): it comes in on the receipt's day.
    const got = receive(d, saladaeng, pendingTransfers(d, "ศาลาแดง")[0].id);
    expect(m1(got, "2026-09-04").autoReceived).toEqual(Quantity.of(2, "กล่อง"));
    expect(m1(got).remaining).toEqual(Quantity.of(67, "กล่อง"));
    expect(line(got, "MAT-0001")).toMatchObject({
      at: { ศาลาแดง: Quantity.of(67, "กล่อง") },
      inTransit: Quantity.of(0, "กล่อง"),
    });
    expect(branchItem(d, "มีนบุรี", "m1", day).remaining).toEqual(
      Quantity.of(0, "กล่อง"),
    );
  });

  it("mutate refuses a place that is not there, the same place twice, and the wrong account", () => {
    // ซองเนื้อ too: an edit below takes a transfer over to it.
    const d = buy(buy(seed, { item: "กล่องบรรจุ", qty: "3" }), {
      item: "ซองเนื้อ",
      qty: "3",
    });
    const refused: [Values, string][] = [
      [
        { item: "กล่องบรรจุ", from: "ลาดพร้าว", to: "มีนบุรี" },
        "ไม่พบคลังต้นทางที่เลือก",
      ],
      [{ item: "กล่องบรรจุ", to: "ลาดพร้าว" }, "ไม่พบคลังปลายทางที่เลือก"],
      [
        { item: "กล่องบรรจุ", to: "central" },
        "คลังต้นทางและปลายทางเป็นที่เดียวกันไม่ได้",
      ],
      [{ item: "กล่องบรรจุ", to: "มีนบุรี", qty: "x" }, "จำนวน"],
    ];
    for (const [values, message] of refused)
      expect(() => send(d, values), JSON.stringify(values)).toThrow(message);
    expect(() =>
      mutate(
        d,
        minburi,
        "transfer",
        { item: "กล่องบรรจุ", to: "มีนบุรี" },
        "",
        day,
      ),
    ).toThrow("บัญชีนี้ไม่มีสิทธิ์จดรายการนี้");
    // An empty core field is saved and listed, and moves nothing.
    const empty = mutate(d, owner, "transfer", {}, "", day);
    expect(last(empty).values.missing).toBe("item,from,to,qty");
    // Matched by name: outer spaces and case aside.
    expect(
      last(send(d, { item: " กล่องบรรจุ ", to: "มีนบุรี" })).values,
    ).toMatchObject({ item: "กล่องบรรจุ", sku: box });
    // A ledger item goes as typed, with no code: nothing moves.
    expect(
      last(send(d, { item: " โต๊ะ ", to: "มีนบุรี", qty: "1" })).values,
    ).toMatchObject({ item: "โต๊ะ", itemName: "โต๊ะ", sku: "" });
    // An edit that changes the item takes its code and name along; a rename does not stop one.
    let other = send(d, { item: "กล่องบรรจุ", to: "มีนบุรี", qty: "1" });
    const moved = last(other).id;
    other = edit(other, moved, { item: "ซองเนื้อ" });
    expect(entries(other, "transfer")[0].values).toMatchObject({
      item: "ซองเนื้อ",
      itemName: "ซองเนื้อ",
      sku: "MAT-0002",
    });
    const rows: Values[] = JSON.parse(other.config.materialList);
    other = mutate(
      other,
      owner,
      "config",
      {
        materialList: JSON.stringify(
          rows.map((row) =>
            row.id === "m2" ? { ...row, name: "ซองเนื้อพับ" } : row,
          ),
        ),
      },
      "",
      day,
    );
    other = edit(other, moved, { qty: "2" });
    expect(entries(other, "transfer")[0].values).toMatchObject({
      itemName: "ซองเนื้อพับ",
      sku: "MAT-0002",
      qty: "2",
    });
    expect(
      entries(edit(other, moved, { item: "ไม่มี" }), "transfer")[0].values,
    ).toMatchObject({ item: "ไม่มี", sku: "" });
    expect(stockLines(empty, day)).toEqual(stockLines(d, day));
    // One that came in at once has nothing to confirm; nor has one that is not there.
    const now = send(d, { item: "กล่องบรรจุ", to: "มีนบุรี", qty: "1" });
    for (const transferId of [last(now).id, "nope", ""])
      expect(() => receive(now, minburi, transferId)).toThrow(
        "ไม่พบรายการจัดสรรที่รอสาขานี้ยืนยันรับ",
      );
  });

  it("a branch's copy works out its own stock and names what it was sent", () => {
    let d = buy(seed, { item: "กล่องบรรจุ", qty: "4", amount: "9000" });
    d = buy(d, {
      item: "ซองเนื้อ",
      qty: "4",
      warehouse: "มีนบุรี",
      amount: "800",
    });
    d = send(d, { item: "กล่องบรรจุ", to: "มีนบุรี", qty: "1" });
    d = send(d, {
      item: "กล่องบรรจุ",
      to: "มีนบุรี",
      qty: "2",
      receive: "confirm",
    });
    d = send(d, { item: "กล่องบรรจุ", to: "ศาลาแดง", qty: "1" });
    const copy = scopeDatabase(d, ["มีนบุรี"]);
    expect(JSON.stringify(copy)).not.toMatch(/9000|800|ศาลาแดง/);
    const own = (x: Database) =>
      stockLines(x, day)
        .filter((row) => row.sku === box || row.sku === "MAT-0002")
        .map((row) => [row.name, row.at["มีนบุรี"], row.inTransit]);
    expect(own(copy)).toEqual([
      ["กล่องบรรจุ", Quantity.of(1, "กล่อง"), Quantity.of(2, "กล่อง")],
      ["ซองเนื้อ", Quantity.of(4, "ซอง"), Quantity.of(0, "ซอง")],
    ]);
    expect(own(d)).toEqual(own(copy));
    expect(pendingTransfers(copy, "มีนบุรี")).toHaveLength(1);
    // Its receipt is checked on its copy.
    const got = receive(copy, minburi, pendingTransfers(copy, "มีนบุรี")[0].id);
    expect(line(got, box).at["มีนบุรี"]).toEqual(Quantity.of(3, "กล่อง"));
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
    expect(meat(d)).toEqual(Weight.of(20));

    const flagged: Database = {
      ...d,
      lots: d.lots.map((each) =>
        old.includes(each.id) ? { ...each, old: true } : each,
      ),
    };
    // The Stock page: only the new PO เนื้อ (40 kg at the seller) and PO รมควัน (20 kg).
    const stock = meatStock(flagged);
    expect(stock.held.map((row) => [row.lot.id, row.kg])).toEqual([
      [po, Weight.of(40)],
    ]);
    expect(stock.central.map((info) => [info.lot.id, info.centralKg])).toEqual([
      [lot, Weight.of(20)],
    ]);
    // A receipt of the old lot adds nothing to the branch; the scoped copy says the same.
    expect(meat(flagged)).toEqual(Weight.of(10));
    expect(meat(scopeDatabase(flagged, ["ศาลาแดง"]))).toEqual(Weight.of(10));
    // Cost and money read the same figures as before.
    for (const id of old) {
      expect(poInfo(flagged, id)).toEqual(poInfo(d, id));
      expect(lotInfo(flagged, id)).toEqual({
        ...lotInfo(d, id),
        lot: flagged.lots.find((each) => each.id === id),
      });
    }
    expect(lotInfo(flagged, old[1])).toMatchObject({
      backKg: Weight.of(30),
      centralKg: Weight.of(20),
      costPerKg: 1200,
    });
    expect(poInfo(flagged, old[0]).heldKg).toEqual(Weight.of(40));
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
  const sold = mutate(seed, saladaeng, "sale", { lineMan: "1000" }, "", day);
  const income = (values: Values, d = sold, date = day) =>
    mutate(d, owner, "income", values, "", date);
  const lineMan = (d: Database) =>
    receivables(d).channels.find((c) => c.key === "lineMan")!;

  it("is the Owner's: a branch may not jot it, and never receives it", () => {
    expect(() =>
      mutate(sold, saladaeng, "income", { amount: "1" }, "", day),
    ).toThrow("บัญชีนี้ไม่มีสิทธิ์จดรายการนี้");
    const d = income({ item: "ค่าสปอนเซอร์", amount: "500" });
    expect(scopeDatabase(d, ["ศาลาแดง"]).entries.map((e) => e.kind)).toEqual([
      "sale",
    ]);
  });

  it("other income raises the revenue and the profit, not the sales", () => {
    const before = monthPl(sold, month);
    const d = income({ item: "ค่าสปอนเซอร์", amount: "500" });
    expect(monthPl(d, month)).toEqual({
      ...before,
      otherIncome: Money.of(500),
      byIncome: { ค่าสปอนเซอร์: Money.of(500) },
      income: Money.of(500),
      profit: before.profit.plus(Money.of(500)),
    });
    expect(cashBetween(d, ...span)).toMatchObject({
      salesReceived: Money.zero,
      otherReceived: Money.of(500),
      received: Money.of(500),
      net: Money.of(500),
    });
  });

  it("a sales receipt is the revenue (after GP), and lowers what its channel owes", () => {
    expect(lineMan(sold)).toEqual({
      key: "lineMan",
      name: "LINE MAN",
      sold: Money.of(900),
      received: Money.zero,
      left: Money.of(900),
      jotted: false,
    });
    const d = income({
      incomeType: "sales",
      channel: "lineMan",
      amount: "600",
    });
    // Its channel stands for the item: nothing is left to jot.
    expect(last(d).values.missing).toBeUndefined();
    const before = monthPl(sold, month);
    expect(monthPl(d, month)).toEqual({
      ...before,
      sales: Money.of(600),
      income: Money.of(600),
      byChannel: { lineMan: Money.of(600) },
      profit: before.profit.plus(Money.of(600)),
    });
    expect(cashBetween(d, ...span)).toMatchObject({
      salesReceived: Money.of(600),
      otherReceived: Money.zero,
      received: Money.of(600),
    });
    expect(lineMan(d)).toMatchObject({
      received: Money.of(600),
      left: Money.of(300),
      jotted: true,
    });
    expect(receivables(d).channels).toHaveLength(1);
    // One naming no channel has a row of its own.
    const loose = income({ incomeType: "sales", amount: "50" }, d);
    expect(last(loose).values.missing).toBe("item");
    expect(receivables(loose).channels[1]).toEqual({
      key: "",
      name: "ไม่ระบุช่องทาง",
      sold: Money.zero,
      received: Money.of(50),
      left: Money.of(-50),
      jotted: true,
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
    expect(receivables(old).channels[1]).toMatchObject({
      sold: Money.of(50),
      left: Money.zero,
    });
    expect(lineMan(old).sold).toEqual(Money.of(900));
  });

  it("a pending one is only awaited, a cancelled one counts nowhere", () => {
    let d = income({ item: "x", amount: "70", status: "pending" });
    d = income(
      {
        incomeType: "sales",
        channel: "lineMan",
        amount: "30",
        status: "pending",
      },
      d,
    );
    d = income({ item: "y", amount: "999", status: "cancelled" }, d);
    // No amount typed: saved, listed as missing, and no money yet.
    d = income({ item: "z" }, d);
    expect(last(d).values.missing).toBe("amount");
    expect(monthPl(d, month)).toEqual(monthPl(sold, month));
    expect(cashBetween(d, ...span)).toEqual(cashBetween(sold, ...span));
    expect(receivables(d).pending).toEqual({ count: 2, amount: Money.of(100) });
    expect(lineMan(d)).toMatchObject({
      received: Money.zero,
      left: Money.of(900),
      jotted: true,
    });
  });

  it("a project's P&L leaves out the office's income", () => {
    let d = income({ item: "ดอกเบี้ยรับ", amount: "40" });
    d = income(
      { item: "x", amount: "500", purpose: "project", project: shopProject },
      d,
    );
    d = income(
      { item: "x", amount: "7", purpose: "project", project: "nn-x-prg" },
      d,
    );
    expect(monthPl(d, month).otherIncome).toEqual(Money.of(547));
    expect(monthPl(d, month, shopProject)).toMatchObject({
      sales: Money.zero,
      otherIncome: Money.of(500),
      byIncome: { x: Money.of(500) },
      income: Money.of(500),
    });
  });

  it("an expense paid on Accounting is money out: of its project, and all of them in the shop's", () => {
    const expense = (values: Values, d: Database) =>
      mutate(d, owner, "expense", values, "", day);
    const project = { purpose: "project", project: shopProject };
    let d = expense(
      { ...project, itemType: "วัสดุบรรจุภัณฑ์", amount: "300" },
      seed,
    );
    d = expense({ ...project, itemType: "สินทรัพย์", amount: "1000" }, d);
    d = expense(
      { ...project, itemType: "ค่าแรง", amount: "50", source: "advance" },
      d,
    );
    d = expense({ itemType: "อื่นๆ", amount: "70" }, d); // บริษัทส่วนกลาง
    d = expense({ ...project, amount: "999", status: "pending" }, d);
    d = expense({ ...project, amount: "888", status: "cancelled" }, d);
    expect(monthPl(d, month, shopProject)).toMatchObject({
      byCategory: {
        packaging: Money.of(300),
        capex: Money.of(1000),
        payroll: Money.of(50),
      },
      opex: Money.of(350),
      capex: Money.of(1000),
      profit: Money.of(-350),
    });
    expect(monthPl(d, month)).toMatchObject({
      opex: Money.of(420),
      profit: Money.of(-420),
    });
    expect(cashBetween(d, ...span, shopProject)).toMatchObject({
      company: Money.of(1300),
      advanced: Money.of(50),
      out: Money.of(1300),
    });
    expect(cashBetween(d, ...span).company).toEqual(Money.of(1370));
  });

  it("a project's cash counts only the money in jotted for it, sales receipts too", () => {
    const mine = { purpose: "project", project: shopProject };
    let d = income({ item: "ดอกเบี้ยรับ", amount: "40" });
    d = income({ item: "x", amount: "500", ...mine }, d);
    d = income(
      { item: "x", amount: "7", purpose: "project", project: "nn-x-prg" },
      d,
    );
    d = income(
      { incomeType: "sales", channel: "lineMan", amount: "600", ...mine },
      d,
    );
    d = income({ incomeType: "sales", channel: "lineMan", amount: "90" }, d);
    d = mutate(d, owner, "pay", { amount: "30" }, "", day);
    expect(cashBetween(d, ...span)).toMatchObject({
      received: Money.of(1237),
      out: Money.of(30),
    });
    expect(cashBetween(d, ...span, shopProject)).toMatchObject({
      salesReceived: Money.of(600),
      otherReceived: Money.of(500),
      received: Money.of(1100),
      out: Money.of(30),
      net: Money.of(1070),
    });
  });

  it("is a money-in row of the ledger, apart from what was paid", () => {
    let d = mutate(
      sold,
      owner,
      "expense",
      { item: "a", amount: "80" },
      "",
      day,
    );
    d = income({ item: "ค่าสปอนเซอร์", customer: "ช้าง", amount: "500" }, d);
    d = income({ incomeType: "sales", channel: "lineMan", amount: "600" }, d);
    d = income({ item: "รอ", amount: "70", status: "pending" }, d);
    d = income({ item: "เดือนก่อน", amount: "5" }, d, "2026-08-31");
    const rows = ledgerRows(d);
    expect(rows.filter((row) => row.direction === "in")).toMatchObject([
      { item: "รอ", status: "pending", statusLabel: "รอรับ" },
      {
        itemType: "ค่าขาย (หลังหัก GP)",
        item: "LINE MAN",
        paid: Money.of(600),
      },
      {
        origin: "manual",
        itemType: "รายได้อื่น",
        item: "ค่าสปอนเซอร์",
        vendor: "ช้าง",
        paid: Money.of(500),
        statusLabel: "รับแล้ว",
        purpose: "company",
      },
      { item: "เดือนก่อน" },
    ]);
    expect(rows.find((row) => row.item === "a")).toMatchObject({
      direction: "out",
      statusLabel: "จ่ายแล้ว",
    });
    expect(projectAssets(d)).toEqual([]);
  });

  it("the sample: LINE MAN has paid all but the last week, one income is awaited", () => {
    const { channels, pending } = receivables(db);
    expect(channels).toHaveLength(1);
    expect(channels[0].jotted).toBe(true);
    expect(channels[0].received.baht).toBeCloseTo(469917, 0);
    expect(channels[0].left.baht).toBeCloseTo(103701.6, 1);
    expect(pending).toEqual({ count: 1, amount: Money.of(2400) });
    expect(plBetween(db, "2026", "2026~").otherIncome.baht).toBeCloseTo(
      32262.35,
      2,
    );
    expect(plBetween(db, "2026", "2026~", shopProject).otherIncome).toEqual(
      Money.of(31850),
    );
  });
});

describe("Stock: จัดสรร smoked meat from Foodiva to a branch", () => {
  const lot = shipments(db).map((l) => lotInfo(db, l.id))[0];
  const meat = (d: Database, branch: string) =>
    branchItem(d, branch, "meat", day).remaining;
  const send = (d: Database, values: Values) =>
    mutate(d, owner, "transfer", values, lot.lot.id, day);

  it("leaves Foodiva at once and reaches the branch now or when it confirms", () => {
    expect(lot.centralKg).toEqual(Weight.of(14));
    let d = send(db, { to: "ศาลาแดง", qty: "5", receive: "now" });
    expect(last(d)).toMatchObject({
      lotId: lot.lot.id,
      values: {
        from: "foodiva",
        sku: "",
        itemName: `เนื้อรมควัน ${lot.lot.poId}`,
      },
    });
    expect(lotInfo(d, lot.lot.id).centralKg).toEqual(Weight.of(9));
    expect(meat(d, "ศาลาแดง")).toEqual(meat(db, "ศาลาแดง").plus(Weight.of(5)));
    // No SKU: no warehouse's balance moves.
    expect(stockLines(d, day)).toEqual(stockLines(db, day));
    d = send(d, { to: "มีนบุรี", qty: "4", receive: "confirm" });
    const id = last(d).id;
    expect(lotInfo(d, lot.lot.id).centralKg).toEqual(Weight.of(5));
    expect(meat(d, "มีนบุรี")).toEqual(meat(db, "มีนบุรี"));
    expect(pendingTransfers(d, "มีนบุรี").map((e) => e.id)).toEqual([id]);
    d = mutate(d, minburi, "transferReceive", { transferId: id }, "", day);
    expect(meat(d, "มีนบุรี")).toEqual(meat(db, "มีนบุรี").plus(Weight.of(4)));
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
      heldKg: Weight.of(900),
      slicedKg: Weight.of(900),
      lossKg: Weight.of(100),
      wasteKg: Weight.of(100),
    });
    // Not typed: as before, all but the waiting meat, nothing lost.
    expect(info(buy({}))).toMatchObject({
      heldKg: Weight.of(1000),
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
    expect(meatStock(d).central.map((info) => info.centralKg)).toEqual([
      Weight.of(60),
    ]);
  });
});

describe("รายการเนื้อ: each kind of meat bought, smoked and stocked apart", () => {
  const types = JSON.stringify([
    { id: "meat", name: "เนื้อ" },
    { id: "meat-wagyu", name: "วากิว · ใบพาย" },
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
    expect(defaults("purchase", listed).meatType).toBe("meat");
    expect(d.lots.find((l) => l.id === lot)?.values).toEqual({
      meatType: "meat-wagyu",
    });
    expect(meatTypeOf(d.lots.find((l) => l.id === wagyu))).toBe("meat-wagyu");
  });

  it("sends only PO เนื้อ of the Lot's kind to the smoker", () => {
    expect(() => send(beef)).toThrow("ไม่พบ PO เนื้อที่เลือก");
    expect(poInfo(send(wagyu), wagyu).sentKg).toEqual(Weight.of(50));
  });

  it("stocks a branch per kind, and a product's meat is costed per kind", () => {
    let s = send(wagyu);
    // Back from the smoker first: a PO รมควัน sends only the meat it holds (balanceBlock).
    s = mutate(s, owner, "smoked", { smokedKg: "30" }, lot, day);
    s = mutate(s, owner, "transfer", { to: "มีนบุรี", qty: "20" }, lot, day);
    s = historicalReceive(s, "meat");
    expect(sheetItems(s, "meat").map((i) => i.id)).toEqual([
      "meat",
      "meat-wagyu",
    ]);
    expect(branchItem(s, "มีนบุรี", "meat-wagyu", day).remaining).toEqual(
      Weight.of(20),
    );
    expect(branchItem(s, "มีนบุรี", "meat", day).remaining).toEqual(
      Weight.of(5),
    );
    // A branch's copy keeps the list and the Lot's kind.
    const scoped = scopeDatabase(s, ["มีนบุรี"]);
    expect(scoped.config.meatTypes).toBe(s.config.meatTypes);
    expect(branchItem(scoped, "มีนบุรี", "meat-wagyu", day).remaining).toEqual(
      Weight.of(20),
    );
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
    expect(() => save([{ id: "meat-wagyu", name: "วากิว" }])).toThrow(
      "รายการเนื้อ: อ่านรายการไม่ได้",
    );
    expect(() =>
      save([
        { id: "meat", name: "เนื้อ" },
        { id: "x", name: "y" },
      ]),
    ).toThrow("รายการเนื้อ: อ่านรายการไม่ได้");
  });
});

describe("สรุปยอดขายสาขา", () => {
  it("rows per day or month and branch, newest first, live sales only; the totals match byBranch", () => {
    let d = seed;
    const sell = (by: Actor, date: string, boxes: string, total: string) =>
      (d = mutate(d, by, "sale", { boxes, salesTotal: total }, "", date));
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
        counts: { [box]: Quantity.of(4, "กล่อง") },
        money: Money.of(400),
      },
      {
        key: "2026-09-01",
        branch: "ศาลาแดง",
        counts: { [box]: Quantity.of(3, "กล่อง") },
        money: Money.of(300),
      },
      {
        key: "2026-09-01",
        branch: "มีนบุรี",
        counts: { [box]: Quantity.of(3, "กล่อง") },
        money: Money.of(300),
      },
    ]);
    expect(days.total).toMatchObject({
      counts: { [box]: Quantity.of(10, "กล่อง") },
      money: Money.of(1000),
    });

    const year = branchSalesSummary(d, "2026", "month");
    expect(year.rows.map((r) => [r.key, r.branch, r.money])).toEqual([
      ["2026-09", "ศาลาแดง", Money.of(700)],
      ["2026-09", "มีนบุรี", Money.of(300)],
      ["2026-08", "ศาลาแดง", Money.of(900)],
    ]);
    const byBranch = monthPl(d, "2026", shopProject).byBranch;
    expect(year.total.money).toEqual(Money.sum(Object.values(byBranch)));
    expect(branchSalesSummary(d, "2026-10", "day").rows).toEqual([]);
  });

  it("the sample's month agrees with ยอดขายแยกสาขา", () => {
    const month = day.slice(0, 7);
    const byBranch = monthPl(db, month, shopProject).byBranch;
    const { rows, total } = branchSalesSummary(db, month, "month");
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) expect(row.money).toEqual(byBranch[row.branch]);
    expect(total.money).toEqual(Money.sum(Object.values(byBranch)));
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
    const wagyu = { id: "meat-wagyu", name: "วากิว" };
    let d = save(seed, {
      meatTypes: JSON.stringify([{ id: "meat", name: "เนื้อ" }, wagyu]),
    });
    d = historicalReceive(d, wagyu.id);
    d = save(d, {
      meatTypes: JSON.stringify([
        { id: "meat", name: "เนื้อ" },
        { ...wagyu, removed: "1" },
      ]),
    });
    // One kind left: a new PO still offers it, with no explicit default.
    expect(keys(d, "purchase")).toContain("meatType");
    expect(defaults("purchase", d).meatType).toBeFalsy();
    // A note of it still offers it, under its name.
    const field = fields("purchase", d, owner, undefined, {
      meatType: wagyu.id,
    }).find((f) => f.key === "meatType");
    expect(field?.options?.map((o) => o.value)).toEqual(["meat", wagyu.id]);
    expect(meatTypes(d.config)[1]).toMatchObject({ ...wagyu, removed: "1" });
    expect(branchItem(d, "มีนบุรี", wagyu.id, day).remaining).toEqual(
      Weight.of(5),
    );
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
      { boxes: "3", "product.p1": "5", lineMan: "1" },
      "",
      day,
    );
    d = save(d, {
      products: JSON.stringify([box, { ...tube, removed: true }]),
    });
    expect(keys(d, "sale")).not.toContain("product.p1");
    expect(keys(d, "sale", { "product.p1": "5" })).toContain("product.p1");
    expect(plBetween(d, day, day).boxes).toEqual(Quantity.of(8, "ชิ้น"));
    expect(products(d.config)[1]).toMatchObject({
      name: tube.name,
      removed: true,
    });
  });

  it("a sales channel and a category: no longer offered, their money still counted", () => {
    const grab = { key: "sales.grab", name: "Grab", gp: "30" };
    const lineMan = { key: "lineMan", name: "LINE MAN", gp: "0" };
    let d = save(seed, { salesChannels: JSON.stringify([lineMan, grab]) });
    d = mutate(d, saladaeng, "sale", { [grab.key]: "100" }, "", day);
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
    expect(saleMoney(d.config, sale)).toEqual({
      sales: Money.of(100),
      gp: Money.of(30),
    });
    const category = fields("pay", d, owner).find((f) => f.key === "category");
    expect(category?.options?.map((o) => o.value)).not.toContain("c1");
  });

  it("deletes, restores and reorders the rows old notes name, which stay in their list", () => {
    // 2026-11-29: any row may be deleted (and put back); `meat`, the box, `lineMan` and the
    // seed's categories stay in their list, as rows deleted or not, in any order.
    const d = save(seed, {
      meatTypes: JSON.stringify([
        { id: "meat-a", name: "วากิว" },
        { id: "meat", name: "เนื้อ", removed: "1" },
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
    expect(defaults("receive", d).meatType).toBeUndefined();
    expect(products(d.config)[0]).toMatchObject({ id: "box", removed: true });
    // Old notes still count: the box's `boxes`, LINE MAN's money.
    expect(
      saleMoney(d.config, { values: { lineMan: "100" } } as never).sales,
    ).toEqual(Money.of(100));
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
    expect(materialList(moved)[0].sku).toBe("MAT-0003");
  });
});

describe("ผู้ขาย / ผู้ให้บริการ", () => {
  const save = (d: Database, rows: Values[]) =>
    mutate(d, owner, "config", { suppliers: JSON.stringify(rows) }, "", day);
  const listed = save(seed, [
    { id: "foodiva", name: "Foodiva", contact: "ก", address: "1" },
    { id: "sup-a", name: "สยามมีท", contact: "คุณวิภา", address: "12 บางนา" },
    { id: "sup-b", name: "ฟาร์มเหนือ", contact: "", address: "", removed: "1" },
  ]);

  it("a config saved before the list reads as Foodiva with its old contact and address, and Chef House", () => {
    const config: Values = { ...seed.config, foodivaContact: "คุณสมชาย" };
    expect(suppliers(config)).toEqual([
      { id: "foodiva", name: "Foodiva", contact: "คุณสมชาย", address: "" },
      { id: "chef-house", name: "Chef House", contact: "", address: "" },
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
      "chef-house",
    ]);
    expect(defaults("purchase", moved).supplier).toBe("สยามมีท");
    expect(() =>
      save(seed, [
        { id: "foodiva", name: "Foodiva" },
        { ...sup, name: " " },
      ]),
    ).toThrow("ยังไม่ได้ใส่ชื่อ");
    expect(suppliers(listed.config).length).toBe(4);
  });

  it("the PO เนื้อ form picks a live supplier, and keeps an old one on its own note", () => {
    const options = (kept?: Values) =>
      fields("purchase", listed, owner, undefined, kept)
        .find((f) => f.key === "supplier")!
        .options!.map((o) => o.value);
    expect(options()).toEqual(["Foodiva", "สยามมีท", "Chef House"]);
    expect(options({ supplier: "ร้านเก่า" })).toEqual([
      "Foodiva",
      "สยามมีท",
      "Chef House",
      "ร้านเก่า",
    ]);
    expect(defaults("purchase", listed).supplier).toBe("Foodiva");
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
    expect(kindsFor(owner)).toContain("goodsReceipt");
    expect(kindsFor(saladaeng)).not.toContain("goodsReceipt");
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
      vat: Money.of(84),
      total: Money.of(1284),
    });
    expect(receiptTotals(lines, { vat: "" })).toMatchObject({
      rate: 0,
      vat: Money.zero,
    });
    expect(receiptTotals(lines, { vatRate: "7.5" })).toMatchObject({
      rate: 7.5,
      vat: Money.of(90),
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
    expect(kindsFor(owner)).toContain("quotation");
    expect(kindsFor(saladaeng)).not.toContain("quotation");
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

describe("multi-line PO เนื้อ and PO รมควัน (values.items)", () => {
  const types = JSON.stringify([
    { id: "meat", code: "RM-0001", name: "เนื้อ", stage: "raw" },
    { id: "meat-wagyu", code: "RM-0002", name: "วากิว", stage: "raw" },
    {
      id: "meat-cooked",
      code: "CM-0001",
      name: "เนื้อรมควัน",
      stage: "cooked",
    },
    {
      id: "meat-wagyu-cooked",
      code: "CM-0002",
      name: "วากิวรมควัน",
      stage: "cooked",
    },
  ]);
  const listed = mutate(
    currentSeed,
    owner,
    "config",
    { meatTypes: types },
    "",
    day,
  );
  const step = (
    d: Database,
    by: Actor,
    kind: NoteKind | "entryEdit",
    values: Values,
    lotId = "",
  ) => mutate(d, by, kind, values, lotId, day);
  let d = step(listed, owner, "purchase", {
    supplier: "Foodiva",
    items: JSON.stringify([
      { meatType: "meat", orderedKg: "100", price: "500", wasteKg: "10" },
      { meatType: "meat-wagyu", orderedKg: "50", price: "1000" },
    ]),
  });
  const po = last(d).lotId;
  d = step(d, owner, "smokeOrder", {
    items: JSON.stringify([
      { meatType: "meat", outputMeatType: "meat-cooked", rawKg: "80" },
      {
        meatType: "meat-wagyu",
        outputMeatType: "meat-wagyu-cooked",
        rawKg: "40",
      },
    ]),
  });
  const so = last(d).lotId;
  const send = (db: Database, lineId: string, poLineId: string, kg: string) =>
    step(
      db,
      owner,
      "dispatch",
      {
        lineId,
        dispatchKg: kg,
        poLines: JSON.stringify([{ poLotId: po, kg, poLineId }]),
      },
      so,
    );
  d = send(d, "L1", "L1", "60");
  const r1 = last(d).id;
  d = send(d, "L2", "L2", "40");
  const r2 = last(d).id;
  d = step(d, owner, "smoked", { dispatchId: r1, smokedKg: "30" }, so);
  d = step(d, owner, "smoked", { dispatchId: r2, smokedKg: "20" }, so);
  d = step(d, owner, "smokingInvoice", { netPayable: "10000" }, so);
  const built = d;

  it("keeps a PO saved before lines as one implicit L1 line, its figures unchanged", () => {
    const [sample] = purchaseLots(db);
    const values = entries(db, "purchase", sample.id)[0].values;
    expect(orderLines(values, "purchase")).toMatchObject([
      { id: "L1", orderedKg: values.orderedKg, price: values.price },
    ]);
    const info = poInfo(db, sample.id);
    expect(info.lines).toHaveLength(1);
    expect(info.lines[0]).toMatchObject({
      id: "L1",
      orderedKg: info.orderedKg,
      sentKg: info.sentKg,
      heldKg: info.heldKg,
    });
    const [lot1] = shipments(db).map((lot) => lotInfo(db, lot.id));
    expect(lot1.lines).toHaveLength(1);
    expect(lot1.lines[0]).toMatchObject({
      id: "L1",
      sentKg: lot1.sentKg,
      backKg: lot1.backKg,
      meatCost: lot1.meatCost,
      feeShare: lot1.fee,
      centralKg: lot1.centralKg,
      costPerKg: lot1.costPerKg,
    });
    expect(lot1.rounds.every((round) => round.lineId === "L1")).toBe(true);
  });

  it("counts a two-line PO เนื้อ's cost and stock per meat type, line 1 mirrored top-level", () => {
    const purchase = entries(built, "purchase", po)[0].values;
    expect(purchase).toMatchObject({ meatType: "meat", orderedKg: "100" });
    expect(orderLines(purchase, "purchase").map((l) => l.id)).toEqual([
      "L1",
      "L2",
    ]);
    expect(poTerms(built, po)).toMatchObject({
      meatKg: Weight.of(150),
      amount: Money.of(100000),
      priced: true,
    });
    expect(poTerms(built, po, "L2")).toMatchObject({
      meatKg: Weight.of(50),
      price: 1000,
    });
    const info = poInfo(built, po);
    expect(info.lines.map((l) => [l.meatType, l.sentKg, l.heldKg])).toEqual([
      ["meat", Weight.of(60), Weight.of(30)],
      ["meat-wagyu", Weight.of(40), Weight.of(10)],
    ]);
    expect(info.heldKg).toEqual(Weight.of(40));
    expect(
      meatStock(built).held.map((h) => [h.lineId, h.meatType, h.kg]),
    ).toEqual([
      ["L1", "meat", Weight.of(30)],
      ["L2", "meat-wagyu", Weight.of(10)],
    ]);
    expect(ledgerRows(built).find((row) => row.id === po)).toMatchObject({
      qty: Weight.of(150),
      poAmount: Money.of(100000),
    });
  });

  it("runs a two-line PO รมควัน's rounds, cost and fee share per line", () => {
    const so0 = entries(built, "smokeOrder", so)[0].values;
    // The tier and the estimate go by the whole PO's kg (120 kg: under 1,000).
    expect(so0).toMatchObject({ serviceRate: "220", estimatedCost: "26400" });
    // A branch's lot cache: the lines' kinds, no kg or price.
    expect(
      JSON.parse(built.lots.find((l) => l.id === so)!.values.items),
    ).toEqual([
      { id: "L1", meatType: "meat", outputMeatType: "meat-cooked" },
      { id: "L2", meatType: "meat-wagyu", outputMeatType: "meat-wagyu-cooked" },
    ]);
    expect(roundsOf(built, so).map((round) => round.lineId)).toEqual([
      "L1",
      "L2",
    ]);
    const info = lotInfo(built, so);
    expect(info).toMatchObject({
      capacityKg: Weight.of(120),
      sentKg: Weight.of(100),
      backKg: Weight.of(50),
    });
    expect(
      info.lines.map((l) => [
        l.id,
        l.sentKg,
        l.meatCost,
        l.feeShare,
        l.costPerKg,
      ]),
    ).toEqual([
      ["L1", Weight.of(60), Money.of(30000), Money.of(6000), 1200],
      ["L2", Weight.of(40), Money.of(40000), Money.of(4000), 2200],
    ]);
    expect(remainingKg(built, so, undefined, "L1")).toEqual(Weight.of(20));
    expect(remainingKg(built, so, undefined, "L2")).toEqual(Weight.of(0));
    expect(remainingKg(built, so)).toEqual(Weight.of(20));
    // The box holds meat-cooked: costed from line 1.
    expect(boxCost(built)).toMatchObject({ lotId: so, meat: 144 });
    // A branch picks the line it receives; with two lines it must.
    expect(() => step(built, saladaeng, "receive", { kg: "10" }, so)).toThrow(
      "เลือกรายการเนื้อใน PO รมควัน",
    );
    const got = step(
      built,
      saladaeng,
      "receive",
      { kg: "10", lineId: "L2" },
      so,
    );
    expect(
      branchItem(got, "ศาลาแดง", "meat-wagyu-cooked", day).remaining,
    ).toEqual(Weight.of(10));
    expect(branchItem(got, "ศาลาแดง", "meat-cooked", day).remaining).toEqual(
      Weight.of(0),
    );
    expect(lotInfo(got, so).lines.map((l) => l.centralKg)).toEqual([
      Weight.of(30),
      Weight.of(10),
    ]);
    expect(centralMeatStock(got, "meat-wagyu-cooked")).toEqual(Weight.of(10));
    expect(centralMeatStock(got, "meat-cooked")).toEqual(Weight.of(30));
    // The round's PO เนื้อ line must be of the raw kind the line sends.
    expect(() => send(built, "L1", "L2", "5")).toThrow(
      "เลือก PO เนื้อชนิดเดียวกับเนื้อดิบใน PO รมควัน",
    );
  });

  it("spreads the Chef House invoice to the satang, the parts adding up to it", () => {
    const parts = spreadFee(Money.of(10000), [1, 1, 1]);
    expect(parts).toEqual([
      Money.of(3333.33),
      Money.of(3333.33),
      Money.of(3333.34),
    ]);
    expect(Money.sum(parts)).toEqual(Money.of(10000));
    for (const [total, weights] of [
      [0.01, [1, 1, 1]],
      [0.02, [0, 0, 0]],
      [10000.01, [39.117, 27.3, 7.777]],
    ] as [number, number[]][])
      expect(Money.sum(spreadFee(Money.of(total), weights))).toEqual(
        Money.of(total),
      );
    const odd = step(built, owner, "entryEdit", {
      targetId: entries(built, "smokingInvoice", so)[0].id,
      values: JSON.stringify({ netPayable: "10000.01" }),
    });
    const shares = lotInfo(odd, so).lines.map((l) => l.feeShare);
    expect(shares).toEqual([Money.of(6000.01), Money.of(4000)]);
    expect(shares[0].plus(shares[1])).toEqual(Money.of(10000.01));
  });

  it("takes a Foodiva invoice's kg and price per line, a blank line the PO's", () => {
    const invoiced = step(
      built,
      owner,
      "meatInvoice",
      {
        invoiceNumber: "F9",
        lineTerms: JSON.stringify({ L2: { price: "900" } }),
      },
      po,
    );
    expect(poTerms(invoiced, po, "L1").price).toBe(500);
    expect(poTerms(invoiced, po, "L2").price).toBe(900);
    expect(poTerms(invoiced, po).amount).toEqual(Money.of(95000));
    expect(
      supplierBalances(invoiced).find((b) => b.supplier === "Foodiva")?.billed,
    ).toEqual(Money.of(95000));
    expect(lotInfo(invoiced, so).lines[1].meatCost).toEqual(Money.of(36000));
    expect(() =>
      step(
        built,
        owner,
        "meatInvoice",
        { lineTerms: '{"L9":{"price":"1"}}' },
        po,
      ),
    ).toThrow("ไม่พบรายการเนื้อนี้ใน PO เนื้อ");
  });

  it("refuses removing or retyping a used line, and takes a new one", () => {
    const purchase = entries(built, "purchase", po)[0];
    const lines = orderLines(purchase.values, "purchase");
    const edit = (target: Entry, items: unknown[]) =>
      step(built, owner, "entryEdit", {
        targetId: target.id,
        values: JSON.stringify({ items: JSON.stringify(items) }),
      });
    const used = "รายการนี้ถูกใช้แล้ว ลบหรือเปลี่ยนชนิดเนื้อไม่ได้";
    expect(() => edit(purchase, [lines[0]])).toThrow(used);
    expect(() =>
      edit(purchase, [{ ...lines[0], meatType: "meat-wagyu" }, lines[1]]),
    ).toThrow(used);
    const added = edit(purchase, [
      ...lines,
      { meatType: "meat", orderedKg: "5", price: "400" },
    ]);
    const now = orderLines(
      entries(added, "purchase", po)[0].values,
      "purchase",
    );
    expect(now.map((l) => l.id)).toEqual(["L1", "L2", "L3"]);
    // An unused line goes, and its id is not given again.
    const removed = step(added, owner, "entryEdit", {
      targetId: purchase.id,
      values: JSON.stringify({ items: JSON.stringify(now.slice(0, 2)) }),
    });
    expect(poInfo(removed, po).lines).toHaveLength(2);
    const order = entries(built, "smokeOrder", so)[0];
    const soLines = orderLines(order.values, "smokeOrder");
    expect(() =>
      edit(order, [
        soLines[0],
        { ...soLines[1], outputMeatType: "meat-cooked" },
      ]),
    ).toThrow(used);
  });

  it("reads old dispatches and receipts as of L1, and a PO given a second line keeps them", () => {
    let old = step(listed, owner, "purchase", {
      supplier: "Foodiva",
      orderedKg: "100",
      price: "500",
    });
    const oldPo = last(old).lotId;
    old = step(old, owner, "smokeOrder", {
      rawKg: "60",
      outputMeatType: "meat-cooked",
    });
    const oldSo = last(old).lotId;
    old = step(
      old,
      owner,
      "dispatch",
      { dispatchKg: "60", poLotId: oldPo },
      oldSo,
    );
    old = step(old, owner, "smoked", { smokedKg: "30" }, oldSo);
    old = step(old, saladaeng, "receive", { kg: "10" }, oldSo);
    const dispatch = entries(old, "dispatch", oldSo)[0];
    expect(dispatch.values.lineId).toBeUndefined();
    expect(entries(old, "receive", oldSo)[0].values.lineId).toBeUndefined();
    expect(roundsOf(old, oldSo)[0].lineId).toBe("L1");
    expect(lotInfo(old, oldSo).lines[0]).toMatchObject({
      id: "L1",
      sentKg: Weight.of(60),
      centralKg: Weight.of(20),
    });
    expect(poInfo(old, oldPo).lines[0].sentKg).toEqual(Weight.of(60));
    // The PO รมควัน gets a second line; the old round stays on L1.
    const order = entries(old, "smokeOrder", oldSo)[0];
    const grown = step(old, owner, "entryEdit", {
      targetId: order.id,
      values: JSON.stringify({
        items: JSON.stringify([
          ...orderLines(order.values, "smokeOrder"),
          { meatType: "meat", outputMeatType: "meat-cooked", rawKg: "20" },
        ]),
      }),
    });
    const info = lotInfo(grown, oldSo);
    expect(info.lines.map((l) => [l.id, l.capacityKg, l.sentKg])).toEqual([
      ["L1", Weight.of(60), Weight.of(60)],
      ["L2", Weight.of(20), Weight.of(0)],
    ]);
    expect(branchItem(grown, "ศาลาแดง", "meat-cooked", day).remaining).toEqual(
      Weight.of(10),
    );
    // The old round edited now: it stays on L1 and nothing reads as not jotted.
    for (const [kind, by] of [
      ["dispatch", owner],
      ["receive", owner],
    ] as const) {
      const target = entries(grown, kind, oldSo)[0];
      const edited = step(grown, by, "entryEdit", {
        targetId: target.id,
        values: JSON.stringify({ note: "แก้" }),
      });
      const saved = entries(edited, kind, oldSo)[0];
      expect(saved.values.lineId, kind).toBe("L1");
      expect(missingKeys(saved.values, kind), kind).toEqual([]);
    }
  });

  it("gives a one-line PO รมควัน the whole fee, unrounded, as before lines", () => {
    expect(spreadFee(Money.of(1000.005), [7])).toEqual([Money.of(1000.005)]);
    let one = step(listed, owner, "purchase", {
      supplier: "Foodiva",
      orderedKg: "100",
      price: "500",
    });
    const onePo = last(one).lotId;
    one = step(one, owner, "smokeOrder", {
      rawKg: "60",
      outputMeatType: "meat-cooked",
    });
    const oneSo = last(one).lotId;
    one = step(
      one,
      owner,
      "dispatch",
      { dispatchKg: "60", poLotId: onePo },
      oneSo,
    );
    one = step(one, owner, "smoked", { smokedKg: "30" }, oneSo);
    // Money is typed to the satang: a third decimal is refused, never rounded (2026-12-18).
    expect(() =>
      step(one, owner, "smokingInvoice", { netPayable: "1000.005" }, oneSo),
    ).toThrow("ยอดค่ารม: ใส่ทศนิยมได้ไม่เกิน 2 ตำแหน่ง");
    one = step(one, owner, "smokingInvoice", { netPayable: "1000.05" }, oneSo);
    const info = lotInfo(one, oneSo);
    expect(info.lines[0].feeShare).toEqual(Money.of(1000.05));
    expect(info.lines[0].costPerKg).toBe(info.costPerKg);
    expect(info.costPerKg).toBe((30000 + 1000.05) / 30);
  });
});

describe("Documents in Lots (2026-12-16): VAT modes and the ใบกำกับภาษี / ใบเสร็จ", () => {
  it("documentTotals: VAT added on top, included in the prices, or none", () => {
    const lines = [
      { qty: "10", price: "100" },
      { qty: "1", price: "" },
    ];
    expect(documentTotals(lines, "exclude", 7)).toEqual({
      subtotal: Money.of(1000),
      vat: Money.of(70),
      grand: Money.of(1070),
    });
    // Saved before the mode: VAT on top.
    expect(documentTotals(lines, undefined, "7").grand).toEqual(Money.of(1070));
    // A negative rate is none; a blank qty is no amount, as mutate reads it.
    expect(documentTotals(lines, "exclude", -5).vat).toEqual(Money.zero);
    expect(documentTotals([{ qty: " ", price: "5" }], "none", 7).grand).toEqual(
      Money.zero,
    );
    // Each line and the VAT to the satang, as History and print (receiptTotals) show them.
    const odd = [{ name: "x", unit: "", qty: "3", price: "0.335" }];
    expect(documentTotals(odd, "exclude", 7)).toEqual({
      subtotal: Money.of(1.01),
      vat: Money.of(0.07),
      grand: Money.of(1.08),
    });
    for (const vatMode of ["exclude", "include", "none"]) {
      const t = documentTotals(odd, vatMode, 7);
      expect(receiptTotals(odd, { vatRate: "7", vatMode })).toMatchObject({
        sum: t.subtotal,
        vat: t.vat,
        total: t.grand,
      });
    }
    expect(documentTotals([{ qty: "1", price: "100" }], "include", 7)).toEqual({
      subtotal: Money.of(93.46),
      vat: Money.of(6.54),
      grand: Money.of(100),
    });
    const include = documentTotals([{ qty: "1", price: "1070" }], "include", 7);
    expect(include.grand).toEqual(Money.of(1070));
    expect(include.subtotal).toEqual(Money.of(1000));
    expect(include.vat).toEqual(Money.of(70));
    expect(documentTotals(lines, "none", 7)).toEqual({
      subtotal: Money.of(1000),
      vat: Money.of(0),
      grand: Money.of(1000),
    });
  });

  it("numbers INV-YYYY-NNNN on the first save and keeps it on an edit; a branch never gets one", () => {
    const one = mutate(
      db,
      owner,
      "taxInvoice",
      {
        customer: "ร้านลูกค้า",
        vatMode: "include",
        vatRate: "7",
        terms: "ชำระภายใน 30 วัน",
        items: JSON.stringify([
          { name: "x", unit: "", qty: "1", price: "1070" },
        ]),
      },
      "",
      day,
    );
    expect(last(one).values).toMatchObject({
      taxInvoiceNumber: "INV-2026-0001",
      vatMode: "include",
      terms: "ชำระภายใน 30 วัน",
    });
    // Its row in History: VAT included, so the total is the prices'.
    expect(noteLine(one, last(one))).toBe(
      "INV-2026-0001 · ร้านลูกค้า · ฿1,070.00",
    );
    const edited = mutate(
      one,
      owner,
      "entryEdit",
      {
        targetId: last(one).id,
        values: JSON.stringify({
          customer: "ลูกค้าใหม่",
          taxInvoiceNumber: "INV-2026-0999",
        }),
      },
      "",
      day,
    );
    expect(entries(edited, "taxInvoice").at(-1)!.values).toMatchObject({
      customer: "ลูกค้าใหม่",
      taxInvoiceNumber: "INV-2026-0001",
    });
    expect(() =>
      mutate(one, owner, "taxInvoice", { vatMode: "half" }, "", day),
    ).toThrow();
    expect(() =>
      mutate(db, saladaeng, "taxInvoice", { customer: "x" }, "", day),
    ).toThrow("บัญชีนี้ไม่มีสิทธิ์จดรายการนี้");
    expect(
      scopeDatabase(one, ["ศาลาแดง"]).entries.some(
        (e) => e.kind === "taxInvoice",
      ),
    ).toBe(false);
  });
});
