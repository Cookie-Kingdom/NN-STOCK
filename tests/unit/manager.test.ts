import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { noteTags } from "@/components/organisms/shared/noteText";
import { accountById } from "@/lib/accounts";
import { dropFiltered, fieldOptions, fields } from "@/lib/forms";
import { today } from "@/lib/format";
import {
  appendManagerState,
  appendState,
  loadState,
  openLocalDb,
  readState,
  replaceState,
  saveState,
} from "@/lib/local-db.server";
import { barFor, navFor } from "@/lib/nav";
import { managerScope, scopeDatabase, scopeManager } from "@/lib/role-scope";
import {
  adjustStock,
  advances,
  branchItem,
  branches,
  cashBetween,
  deleteLot,
  editBlock,
  editMeatStock,
  entryBy,
  entryKinds,
  kindsFor,
  ingredientList,
  kindsForPage,
  liveEntries,
  materialList,
  meatTypes,
  mutate,
  plBetween,
  renameLot,
  seed,
  sheetItems,
  stockLines,
  supplierBalances,
  todos,
  voidBlock,
  type Database,
  type Entry,
  type Values,
} from "@/lib/store";
import { sampleData } from "@/lib/store/demo";

/* The Manager account: everything but the shop's money in, its own money-out notes and the stock
 * that is not meat. The SQL side runs the same state and cases (supabase/tests/manager_test.sql). */
const owner = accountById("owner")!;
const manager = accountById("manager")!;
const minburi = accountById("minburi")!;
const day = today();
const sqlTest = "supabase/tests/manager_test.sql";
const tagged = (file: string, tag: string) =>
  JSON.parse(readFileSync(file, "utf8").split(`$${tag}$`)[1]);
const stored = (payload: Database) => {
  const db = openLocalDb(":memory:");
  replaceState(db, payload);
  return db;
};
const last = (db: Database) => db.entries.at(-1)!;
const errorOf = (run: () => unknown) => {
  try {
    run();
    return "";
  } catch (error) {
    return (error as Error).message;
  }
};

describe("what a Manager receives", () => {
  test("managerScope equals the rule JSON in the migration", () => {
    expect(managerScope).toEqual(
      tagged("supabase/migrations/20261221000000_projects.sql", "rules"),
    );
  });

  test("every entry kind is either sent or hidden", () => {
    const hidden = [
      "income",
      "quotation",
      "goodsReceipt",
      // A ใบกำกับภาษี is money in, like the other two documents.
      "taxInvoice",
      "config",
      "editRequest",
      "editDecision",
    ];
    // Sent with the entry they name.
    const changes = ["entryEdit", "void"];
    expect([...managerScope.kinds, ...hidden, ...changes].sort()).toEqual(
      [...entryKinds].sort(),
    );
  });

  test("the copy is what the SQL test expects", () => {
    const state: Database = tagged(sqlTest, "state");
    const sees: [string, Values | null][] = tagged(sqlTest, "sees");
    const { payload } = loadState(stored(state), manager);
    expect(payload.entries).toEqual(
      sees.map(([id, values]) => {
        const entry = state.entries.find((e) => e.id === id)!;
        return values ? { ...entry, values } : entry;
      }),
    );
    const { packKg, materialList: list, materialListAfter } = state.config;
    expect(payload.config).toEqual({
      packKg,
      materialList: list,
      materialListAfter,
    });
    expect(payload.lots).toEqual([
      { ...state.lots[0], config: { packKg: "0.12" } },
      state.lots[1],
    ]);
    expect(JSON.stringify(payload)).not.toContain("9999");
  });

  test("every stock and money-out figure reads as the Owner's, and no money in is there", () => {
    let full = sampleData(day);
    // A sale corrected, and that undone: its pieces move stock either way.
    const sale = full.entries.find((e) => e.kind === "sale")!;
    const edit = (boxes: string) =>
      (full = mutate(
        full,
        owner,
        "entryEdit",
        {
          targetId: sale.id,
          values: JSON.stringify({ boxes, lineMan: "9999", expense: "70" }),
        },
        "",
        day,
      ));
    edit("3");
    edit("4");
    full = mutate(full, owner, "void", { targetId: last(full).id }, "", day);
    const copy = scopeManager(full);

    expect(copy.entries.length).toBeLessThan(full.entries.length);
    expect(stockLines(copy, day)).toEqual(stockLines(full, day));
    for (const branch of branches)
      for (const sheet of ["meat", "materials"] as const) {
        expect(sheetItems(copy, sheet)).toEqual(sheetItems(full, sheet));
        for (const { id } of sheetItems(full, sheet))
          expect(branchItem(copy, branch, id, day)).toEqual(
            branchItem(full, branch, id, day),
          );
      }
    expect(supplierBalances(copy)).toEqual(supplierBalances(full));
    expect(advances(copy)).toEqual(advances(full));
    const [mine, all] = [copy, full].map((db) => cashBetween(db, "", "~"));
    for (const key of ["paid", "company", "advanced", "repaid", "out"] as const)
      expect(mine[key]).toEqual(all[key]);
    expect(all.received.isZero()).toBe(false);
    expect(mine.received.isZero()).toBe(true);
    const pl = plBetween(copy, "", "~");
    expect(pl.boxes).toEqual(plBetween(full, "", "~").boxes);
    expect(Object.values(pl.byBranch).every((m) => m.isZero())).toBe(true);

    const json = JSON.stringify(copy);
    for (const secret of ["lineMan", "salesTotal", "boxPrice", "LM-PAYOUT"])
      // `missing` may name the field left empty, never its amount.
      expect(json.replaceAll('"missing":"lineMan"', "")).not.toContain(secret);
  });
});

describe("what a Manager may write", () => {
  const start = () => sampleData(day);
  const jot = (db: Database, kind: Entry["kind"], input: Values, lotId = "") =>
    mutate(db, manager, kind, input, lotId, day);

  test("its kinds, pages and menu", () => {
    expect(kindsFor(manager).toSorted()).toEqual([
      "expense",
      "pay",
      "reimburse",
      "stockAdjust",
      "transfer",
    ]);
    expect(
      [
        "accounting",
        "finance",
        "projectFinance",
        "stock",
        "lots",
        "meatStock",
        "sales",
      ].map((page) => kindsForPage(manager, page)),
    ).toEqual([
      ["expense", "pay"],
      ["pay", "reimburse"],
      ["expense"],
      ["transfer"],
      [],
      ["transfer"],
      [],
    ]);
    expect(navFor(manager)).toEqual([
      "accounting",
      "lots",
      "meatStock",
      "stock",
      "log",
      "finance",
      "projectFinance",
      "projectMeatStock",
      "projectStock",
      "projectSettings",
    ]);
    expect(barFor(manager)).toEqual([
      "accounting",
      "lots",
      "meatStock",
      "stock",
    ]);
  });

  test("a note is the shop's, says the Manager wrote it, and the server takes it as mutate stamps it", () => {
    const db = stored(start());
    const save = (run: (copy: Database) => Database) => {
      const { payload, revision } = loadState(db, manager);
      const next = run(payload);
      appendManagerState(
        db,
        manager,
        next.entries.slice(payload.entries.length),
        revision,
      );
      return last(next);
    };
    const pay = save((copy) =>
      jot(copy, "pay", {
        category: "packaging",
        amount: "100",
        item: "m1",
        qty: "5",
        branch: "มีนบุรี",
      }),
    );
    expect(pay).toMatchObject({
      role: "owner",
      actor: "manager",
      branch: "มีนบุรี",
    });
    expect(entryBy(pay)).toBe("Manager");
    // The branch gets its stock line of it.
    expect(
      loadState(db, minburi).payload.entries.find((e) => e.id === pay.id)
        ?.values,
    ).toEqual({
      category: "packaging",
      item: "m1",
      qty: "5",
      branch: "มีนบุรี",
    });
    for (const category of ["meat", "smoke"])
      save((copy) =>
        jot(copy, "pay", { category, amount: "1", supplier: "Foodiva" }),
      );
    save((copy) => jot(copy, "reimburse", { payer: "น้องฝน", amount: "1" }));
    const expense = save((copy) =>
      jot(copy, "expense", {
        itemType: "วัสดุบรรจุภัณฑ์",
        item: "ถุงกระดาษ",
        purpose: "project",
        project: "nn-x-delivery",
        warehouse: "มีนบุรี",
        qty: "10",
        amount: "50",
      }),
    );
    const edit = save((copy) =>
      jot(copy, "entryEdit", {
        targetId: expense.id,
        values: JSON.stringify({ amount: "60" }),
      }),
    );
    save((copy) => jot(copy, "void", { targetId: edit.id }));
    save((copy) => jot(copy, "void", { targetId: expense.id }));
    const { sku } = materialList(start()).find((m) => m.id === "m1")!;
    save((copy) =>
      adjustStock(
        copy,
        manager,
        { sku, place: "มีนบุรี", qty: "500", note: "นับ" },
        day,
      ),
    );
    save((copy) =>
      jot(copy, "transfer", {
        item: "กล่องบรรจุ",
        from: "มีนบุรี",
        to: "ศาลาแดง",
        qty: "3",
        receive: "now",
      }),
    );
    const { payload } = readState(db);
    expect(branchItem(payload, "มีนบุรี", "m1", day).adjusted.isZero()).toBe(
      false,
    );
    // The Owner saves over them, and may change any.
    const next = mutate(payload, owner, "void", { targetId: pay.id }, "", day);
    saveState(db, owner, next, readState(db).revision);
    expect(last(next).actor).toBeUndefined();
  });

  test("no meat, no lot, no setting", () => {
    const db = start();
    db.config.meatTypes = seed.config.meatTypes;
    const meat = meatTypes(db.config).find((t) => t.stage === "cooked")!;
    const lot = db.lots.find((l) => l.kind === "shipment")!;
    const noMeat = "สต๊อกเนื้อให้ Owner จัดสรร บัญชีนี้ดูได้อย่างเดียว";
    const no = "บัญชีนี้ไม่มีสิทธิ์จดรายการนี้";
    const stock = (sku: string) => () =>
      adjustStock(
        db,
        manager,
        { sku, place: "ศาลาแดง", qty: "1", note: "x" },
        day,
      );
    expect(errorOf(stock(meat.code))).toBe(noMeat);
    expect(
      errorOf(() =>
        jot(db, "transfer", {
          meatType: meat.id,
          from: "central",
          to: "มีนบุรี",
          qty: "1",
        }),
      ),
    ).toBe(noMeat);
    expect(
      errorOf(() =>
        jot(
          db,
          "transfer",
          { to: "มีนบุรี", qty: "1", receive: "now" },
          lot.id,
        ),
      ),
    ).toBe(noMeat);
    const moved = jot(db, "transfer", {
      item: "ถุงกระดาษ",
      from: "central",
      to: "มีนบุรี",
      qty: "1",
    });
    expect(
      errorOf(() =>
        jot(moved, "entryEdit", {
          targetId: last(moved).id,
          values: JSON.stringify({ meatType: meat.id }),
        }),
      ),
    ).toBe(noMeat);
    for (const run of [
      () => jot(db, "income", { item: "x", amount: "1" }),
      () => jot(db, "purchase", {}),
      () => jot(db, "meatStock", { meatType: meat.id, qty: "1", note: "x" }),
      () => jot(db, "sale", { boxes: "1" }),
      () => jot(db, "config", { packKg: "1" }),
      () => jot(db, "archive", { targetLotId: lot.id }),
      () => renameLot(db, manager, lot.id, "X", day),
      () => deleteLot(db, manager, lot.id, day),
      () =>
        editMeatStock(
          db,
          manager,
          meat.id,
          {
            name: "x",
            kg: "1",
            note: "x",
            previousName: meat.name,
            previousKg: "0",
          },
          day,
        ),
    ])
      expect(errorOf(run), run.toString()).toBe(no);
  });

  test("an item Settings does not hold is added, as the Owner's note adds it", () => {
    for (const [itemType, code] of [
      ["วัสดุบรรจุภัณฑ์", "MAT-0024"],
      ["วัตถุดิบ", "ING-0001"],
    ]) {
      const server = stored({ ...seed, entries: [] });
      const { payload, revision } = loadState(server, manager);
      const bought = { itemType, item: "ของใหม่", amount: "1" };
      const next = jot(payload, "expense", bought);
      expect(next.entries.map((e) => [e.kind, e.actor])).toEqual([
        ["config", "manager"],
        ["expense", "manager"],
      ]);
      expect(last(next).values.sku).toBe(code);
      expect(
        last(mutate(payload, owner, "expense", bought, "", day)).values.sku,
      ).toBe(code);
      appendManagerState(server, manager, next.entries, revision);
      const reload = loadState(server, manager).payload;
      for (const read of [
        materialList,
        (db: Database) => ingredientList(db.config),
      ])
        expect(read(reload)).toEqual(read(next));
      // Bought again, it is there already.
      expect(jot(reload, "expense", bought).entries).toHaveLength(2);
    }
  });

  test("Settings: it adds a material or an ingredient, and changes none", () => {
    const db = start();
    // A branch's row, laid over the stored list, stays apart from what a Manager adds.
    db.entries.push({
      id: "st",
      kind: "stockItem",
      role: "branch",
      branch: "มีนบุรี",
      lotId: "",
      date: day,
      at: "",
      values: { id: "mb", name: "ของสาขา", unit: "ชิ้น", sku: "MAT-0050" },
    });
    const server = stored(db);
    const { payload, revision } = loadState(server, manager);
    const had = materialList(payload);
    const save = (rows: object[], key = "materialList") =>
      jot(payload, "config", { [key]: JSON.stringify(rows) });
    // As the Settings popup sends it: the new row first, with no code.
    const next = save([{ id: "mnew", name: " ซองใส ", unit: "ซอง" }, ...had]);
    const row = { id: "mnew", code: "MAT-0051", name: "ซองใส", unit: "ซอง" };
    expect(last(next)).toMatchObject({
      kind: "config",
      role: "owner",
      actor: "manager",
      branch: "",
      lotId: "",
      values: { materialList: JSON.stringify([row]) },
    });
    expect(Object.keys(last(next).values)).toEqual(["materialList"]);
    expect(next.config.materialListAfter).toBe(
      payload.config.materialListAfter,
    );
    appendManagerState(server, manager, [last(next)], revision);
    const reload = loadState(server, manager).payload;
    expect(materialList(reload)).toEqual(materialList(next));
    expect(materialList(reload)).toHaveLength(had.length + 1);
    expect(reload.entries.some((e) => e.kind === "config")).toBe(false);
    // Nothing else of the settings moved, the prices the Manager is not sent included.
    expect({ ...readState(server).payload.config, materialList: "" }).toEqual({
      ...db.config,
      materialList: "",
    });
    // The branches list it.
    expect(
      materialList(loadState(server, minburi).payload).map((m) => m.id),
    ).toContain("mnew");
    expect(editBlock(next, last(next), manager)).not.toBe("");
    expect(voidBlock(next, last(next), manager)).not.toBe("");

    const fresh = { id: "mx", name: "ใหม่", unit: "ชิ้น" };
    const only =
      "บัญชีนี้เพิ่มรายการใหม่ได้อย่างเดียว แก้ไขหรือลบรายการเดิมไม่ได้";
    const [first, second, ...rest] = had;
    for (const rows of [
      [{ ...first, name: "ชื่ออื่น" }, second, ...rest, fresh],
      [{ ...first, unit: "ลัง" }, second, ...rest, fresh],
      [{ ...first, removed: "1" }, second, ...rest, fresh],
      [second, first, ...rest, fresh],
      [second, ...rest, fresh],
    ])
      expect(errorOf(() => save(rows))).toBe(only);
    expect(errorOf(() => save(had))).toBe("ไม่มีรายการใหม่ให้เพิ่ม");
    for (const name of [first.name, "ของสาขา"])
      expect(errorOf(() => save([...had, { ...fresh, name }]))).toContain(
        "มีรายการนี้อยู่แล้ว",
      );
    const ingredients = ingredientList(payload.config);
    const salt = { id: "ing-1", name: "เกลือหิมาลัย" };
    const { values } = last(save([...ingredients, salt], "ingredientList"));
    expect(Object.keys(values)).toEqual(["ingredientList"]);
    expect(JSON.parse(values.ingredientList)).toEqual([
      { ...salt, code: expect.stringMatching(/^ING-\d{4}$/), unit: "ชิ้น" },
    ]);
    for (const key of ["meatTypes", "suppliers", "products", "payCategories"])
      expect(errorOf(() => save([], key))).toBe(
        "บัญชีนี้ไม่มีสิทธิ์จดรายการนี้",
      );
  });

  test("it changes its own notes and changes only", () => {
    let db = start();
    const theirs = db.entries.find((e) => e.kind === "expense")!;
    const branch = db.entries.find((e) => e.kind === "sale")!;
    for (const target of [theirs, branch]) {
      expect(editBlock(db, target, manager)).not.toBe("");
      expect(voidBlock(db, target, manager)).not.toBe("");
    }
    db = jot(db, "expense", { itemType: "อื่นๆ", item: "x", amount: "1" });
    const mine = last(db);
    expect(editBlock(db, mine, manager)).toBe("");
    // The Owner's edit of it stands: the Manager edits on top, and does not undo it.
    db = mutate(
      db,
      owner,
      "entryEdit",
      { targetId: mine.id, values: JSON.stringify({ amount: "2" }) },
      "",
      day,
    );
    expect(voidBlock(db, last(db), manager)).not.toBe("");
    db = jot(db, "entryEdit", {
      targetId: mine.id,
      values: JSON.stringify({ amount: "3" }),
    });
    expect(liveEntries(db).find((e) => e.id === mine.id)?.values.amount).toBe(
      "3",
    );
    expect(voidBlock(db, last(db), manager)).toBe("");
    // What the Owner deleted stays deleted.
    db = mutate(db, owner, "void", { targetId: mine.id }, "", day);
    expect(voidBlock(db, last(db), manager)).not.toBe("");
  });

  test("the server's guards are the SQL's, on the same cases", () => {
    const state: Database = tagged(sqlTest, "state");
    const appends: [Partial<Entry>, string][] = tagged(sqlTest, "appends");
    const db = stored(state);
    for (const [over, error] of appends)
      expect(
        errorOf(() =>
          appendManagerState(
            db,
            manager,
            [
              {
                kind: "expense",
                role: "owner",
                actor: "manager",
                lotId: "",
                branch: "",
                date: "2026-09-10",
                at: "",
                values: { item: "กระดาษ", amount: "5" },
                ...over,
              },
            ],
            readState(db).revision,
          ),
        ),
        JSON.stringify(over),
      ).toBe(error);
    const { payload, revision } = readState(db);
    expect(
      payload.entries.slice(state.entries.length).map((e) => e.id),
    ).toEqual("a1,a2,a3,a4,a5,a6,e1,e2,v1,v2,v3,k1,k2,k4,k3".split(","));
    const lists = tagged(sqlTest, "lists");
    for (const key of ["materialList", "ingredientList"])
      expect(JSON.parse(payload.config[key])).toEqual(lists[key]);
    expect({ ...payload.config, ...state.config, ingredientList: "" }).toEqual({
      ...state.config,
      ingredientList: "",
    });
    // A list the app shows defaults for is never written over.
    for (const materialList of [undefined, "x", "{}"])
      expect(
        errorOf(() => {
          const db = stored({
            ...state,
            config: { materialList } as unknown as Values,
          });
          const entry = payload.entries.find((e) => e.id === "k1")!;
          appendManagerState(db, manager, [entry], readState(db).revision);
        }),
      ).toBe("The Owner must save this list in Settings first");
    expect(
      errorOf(() => appendManagerState(db, manager, [], revision - 1)),
    ).toBe("State changed on another device. Reload and try again.");
    for (const other of [owner, minburi])
      expect(errorOf(() => appendManagerState(db, other, [], revision))).toBe(
        "Only a manager account appends these entries",
      );
    expect(errorOf(() => saveState(db, manager, payload, revision))).toBe(
      "Account is not active",
    );
    expect(errorOf(() => appendState(db, manager, [], [], revision))).not.toBe(
      "",
    );
    // The Owner stamps no entry as the Manager's.
    const forged = { ...payload.entries.at(-1)!, id: "o1" };
    expect(
      errorOf(() =>
        saveState(
          db,
          owner,
          { ...payload, entries: [...payload.entries, forged] },
          revision,
        ),
      ),
    ).toBe("Entry actor does not match signed-in account");
  });
});

test("the Manager's bell: the month's rent and the gaps of its own notes", () => {
  let db = structuredClone(seed);
  db = mutate(db, owner, "smokeOrder", { rawKg: "10" }, "", day);
  db = mutate(db, owner, "expense", { itemType: "" }, "", day);
  expect(todos(db, manager, day).map((t) => [t.kind, t.category])).toEqual([
    ["pay", "rent"],
  ]);
  db = mutate(db, manager, "pay", { category: "rent" }, "", day);
  const mine = last(db).id;
  db = mutate(db, owner, "pay", { category: "rent", amount: "5" }, "", day);
  expect(todos(db, manager, day).map((t) => t.editId)).toEqual([mine]);
  expect(scopeDatabase(db, ["มีนบุรี"]).entries).toEqual([]);
});

test("a Manager's stock forms offer no meat, the Owner's do", () => {
  const db = structuredClone(seed);
  for (const kind of ["transfer", "stockAdjust"] as const) {
    const codes = (by: typeof owner) =>
      fields(kind, db, by)
        .find((field) => field.key === "item")!
        .options!.map((option) => option.label);
    expect(codes(manager).some((code) => /^(RM|CM)-/.test(code))).toBe(false);
    expect(codes(owner).some((code) => code.startsWith("CM-"))).toBe(true);
  }
});
test("จัดสรร takes meat and goods in one รายการ, narrowed by a ประเภท that is not saved", () => {
  let db = structuredClone(seed);
  const list = fields("transfer", db, owner);
  const pick = (values: Values, key: string, value: string) =>
    dropFiltered(list, { ...values, [key]: value }, key);
  const item = list.find((field) => field.key === "item")!;
  // In the order of the Stock page's tables, Inventory's materials last.
  const stocked = structuredClone(seed);
  stocked.config.ingredientList = JSON.stringify([
    { id: "ing-a", code: "ING-0001", name: "พริก", unit: "กก." },
    { id: "ing-pd-a", code: "PD-0001", name: "น้ำพริก", unit: "ขวด" },
  ]);
  expect(
    fields("transfer", stocked, owner)
      .find((field) => field.key === "itemType")!
      .options!.map((option) => option.label ?? option.value),
  ).toEqual([
    "ทั้งหมด",
    "เนื้อ",
    "สินค้าสำเร็จรูป",
    "วัตถุดิบ",
    "วัสดุบรรจุภัณฑ์",
  ]);
  // Stock has no packaging to pick; Inventory has nothing else, so no ประเภท to narrow by.
  const on = (sheet: "meat" | "materials") => {
    const list = fields("transfer", stocked, owner, "", {}, sheet);
    const find = (key: string) => list.find((field) => field.key === key)!;
    return {
      types: [...new Set(find("item").options!.flatMap((o) => o.groups))],
      hidden: find("itemType").hidden,
    };
  };
  expect(on("meat")).toEqual({
    types: ["เนื้อ", "สินค้าสำเร็จรูป", "วัตถุดิบ"],
    hidden: false,
  });
  expect(on("materials")).toEqual({ types: ["วัสดุบรรจุภัณฑ์"], hidden: true });
  const meat = pick(pick({}, "itemType", "เนื้อ"), "item", "เนื้อรมควัน");
  expect(meat.meatType).toBe("meat-cooked");
  expect(fieldOptions(item, meat).map((option) => option.value)).toEqual([
    "เนื้อรมควัน",
  ]);
  // Another ประเภท drops the item, and the kind of meat with it.
  const other = pick(meat, "itemType", "วัสดุบรรจุภัณฑ์");
  expect([other.item, other.meatType]).toEqual(["", ""]);
  db = mutate(
    db,
    owner,
    "meatStock",
    { meatType: "meat-cooked", qty: "10", note: "ตั้งยอด" },
    "",
    day,
  );
  // The same place at both ends swaps them; with none before, the other is left to pick.
  const ends = { from: "central", to: "nn-x-prg" };
  expect(
    dropFiltered(list, { ...ends, to: "central" }, "to", "nn-x-prg"),
  ).toMatchObject({ from: "nn-x-prg", to: "central" });
  expect(
    dropFiltered(list, { ...ends, from: "nn-x-prg" }, "from", "central"),
  ).toMatchObject({ from: "nn-x-prg", to: "central" });
  expect(
    dropFiltered(list, { from: "central", to: "central" }, "to"),
  ).toMatchObject({ from: "", to: "central" });
  const sent = { ...meat, from: "central", to: "ศาลาแดง", receive: "now" };
  expect(() =>
    mutate(db, owner, "transfer", { ...sent, qty: "11" }, "", day),
  ).toThrow("ไม่พอ");
  db = mutate(db, owner, "transfer", { ...sent, qty: "4" }, "", day);
  expect(last(db).values).not.toHaveProperty("itemType");
  expect(last(db).values.missing).toBeUndefined();
  expect(branchItem(db, "ศาลาแดง", "meat-cooked", day).remaining.value).toBe(4);
});
test("a Manager's row of a sale does not call the withheld money not jotted", () => {
  const entry = {
    id: "s",
    kind: "sale",
    role: "branch",
    branch: "ศาลาแดง",
    lotId: "",
    date: today(),
    at: "",
    values: { missing: "sales.lineman,boxes" },
  } as Entry;
  const tags = (id: "owner" | "manager") =>
    noteTags(sampleData(today()), entry, accountById(id)!);
  expect(tags("owner")).toHaveLength(2);
  expect(tags("manager")).toHaveLength(1);
});
