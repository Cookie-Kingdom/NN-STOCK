import { describe, expect, test } from "vitest";
import { accountById } from "@/lib/accounts";
import { dropFiltered, fields } from "@/lib/forms";
import {
  adjustStock,
  branchItem,
  cashBetween,
  centralMeatStock,
  deleteLot,
  mutate,
  ownerOf,
  pendingTransfers,
  placeLabel,
  places,
  plBetween,
  projects,
  purgeBlock,
  seed,
  shopProject,
  stockLines,
  supplierBalances,
  undoGroup,
  type Database,
  type NoteKind,
  type Values,
} from "@/lib/store";
import { editDiff } from "@/components/organisms/shared/noteText";
import { toPayOf } from "@/components/organisms/owner/overviewParts";
import { sampleData } from "@/lib/store/demo";
import { rawCookedStockDb } from "../../.storybook/fixtures";
import { Money, Quantity } from "@/lib/units";

/* System Restructure, 2026-12-23: every project is a place of stock, and what goes into the
 * central warehouse is the company's cost. */
const owner = accountById("owner")!;
const day = "2026-12-01";
const box = "กล่องบรรจุ";
const prg = "nn-x-prg";
const jot = (
  db: Database,
  kind: NoteKind,
  values: Values,
  lotId = "",
  date = day,
) => mutate(db, owner, kind, values, lotId, date);
const buy = (db: Database, qty: string, values: Values = {}) =>
  jot(db, "expense", {
    itemType: "วัสดุบรรจุภัณฑ์",
    item: box,
    qty,
    amount: "100",
    purpose: "company",
    warehouse: "central",
    ...values,
  });
const send = (db: Database, from: string, to: string, qty: string, more = {}) =>
  jot(db, "transfer", { item: box, from, to, qty, ...more });
const edit = (db: Database, targetId: string, values: Values) =>
  mutate(
    db,
    owner,
    "entryEdit",
    { targetId, values: JSON.stringify(values) },
    "",
    day,
  );
const at = (db: Database) =>
  Object.fromEntries(
    Object.entries(
      stockLines(db, day).find((line) => line.sku === "MAT-0001")!.at,
    ).map(([place, qty]) => [place, qty.value]),
  );
const saveProjects = (db: Database, rows: Values[]) =>
  mutate(db, owner, "config", { projects: JSON.stringify(rows) }, "", day);
const setProject = (db: Database, slug: string, change: Values) =>
  saveProjects(
    db,
    projects(db.config).map((p) => (p.slug === slug ? { ...p, ...change } : p)),
  );
const addProject = (db: Database, name: string) =>
  saveProjects(db, [...projects(db.config), { name }]);
const last = (db: Database) => db.entries.at(-1)!;
/** `db` with the last entry's values changed, as an old save left them. */
const asOld = (db: Database, values: Values): Database => ({
  ...db,
  entries: [
    ...db.entries.slice(0, -1),
    { ...last(db), values: { ...last(db).values, ...values } },
  ],
});

describe("every project is a place", () => {
  test("one made later is a place, by its name", () => {
    expect(places(seed.config)).toEqual(["central", "ศาลาแดง", "มีนบุรี", prg]);
    const db = addProject(seed, "Nerdnuea x ICONSIAM");
    expect(places(db.config).at(-1)).toBe("nerdnuea-x-iconsiam");
    expect(placeLabel(db.config, "nerdnuea-x-iconsiam")).toBe(
      "Nerdnuea x ICONSIAM",
    );
    expect(placeLabel(db.config, "ศาลาแดง")).toBe("สาขาศาลาแดง");
    expect(places(setProject(seed, prg, { removed: "1" }).config)).toHaveLength(
      3,
    );
  });

  test("goods go from the central warehouse to a new project, a branch, and back", () => {
    const slug = "nerdnuea-x-iconsiam";
    let db = buy(addProject(seed, "Nerdnuea x ICONSIAM"), "10");
    db = send(db, "central", slug, "6");
    expect(last(db).branch).toBe("");
    db = send(db, slug, "ศาลาแดง", "1");
    db = send(db, "ศาลาแดง", prg, "1");
    db = send(db, slug, "central", "2");
    expect(at(db)).toEqual({
      central: 6,
      ศาลาแดง: 0,
      มีนบุรี: 0,
      [prg]: 1,
      [slug]: 3,
    });
    // Moving goods moves no money.
    expect(plBetween(db, day, day, slug).opex).toEqual(Money.zero);
    // Never below zero there either.
    expect(() => send(db, slug, "central", "4")).toThrow("ไม่พอ");
    // The Owner sets its balance.
    db = adjustStock(
      db,
      owner,
      { sku: "MAT-0001", place: slug, qty: "8", note: "นับจริง" },
      day,
    );
    expect(last(db).branch).toBe("");
    expect(at(db)[slug]).toBe(8);
  });

  test("cooked meat goes to a project and back", () => {
    const meat = { meatType: "meat-cooked" };
    let db = mutate(
      seed,
      owner,
      "config",
      {
        meatTypes: JSON.stringify([
          { id: "meat", code: "RM-0001", name: "เนื้อ", stage: "raw" },
          { id: "meat-cooked", name: "เนื้อรมควัน", stage: "cooked" },
        ]),
      },
      "",
      day,
    );
    db = jot(db, "meatStock", { ...meat, qty: "20", note: "ยกมา" });
    db = jot(db, "transfer", { ...meat, from: "central", to: prg, qty: "5" });
    const kg = (x: Database) =>
      branchItem(x, prg, "meat-cooked", day).remaining.value;
    expect(kg(db)).toBe(5);
    db = jot(db, "transfer", { ...meat, from: prg, to: "central", qty: "2" });
    expect(kg(db)).toBe(3);
    expect(() => setProject(db, prg, { removed: "1" })).toThrow(
      "ยังมีของคงเหลือ",
    );
  });

  test("the smoked meat of a PO may go straight to a project", () => {
    const db = sampleData(day);
    const { id } = db.lots.find((lot) => lot.kind)!;
    const to = fields("transfer", db, owner, id, {}).find(
      (f) => f.key === "to",
    )!;
    expect(to.options!.map((o) => o.value)).toEqual([
      "ศาลาแดง",
      "มีนบุรี",
      prg,
    ]);
  });

  test("nothing sent to a project waits for a receipt", () => {
    const sent = send(buy(seed, "10"), "central", prg, "4", {
      receive: "confirm",
    });
    expect(last(sent).values.receive).toBeUndefined();
    // One saved with it all the same.
    const stale = asOld(sent, { receive: "confirm" });
    expect(at(stale)).toMatchObject({ central: 6, [prg]: 4 });
    expect(pendingTransfers(stale, prg)).toEqual([]);
  });

  test("another project's purchase lands at its own place, whatever warehouse is stored", () => {
    const db = buy(seed, "7", { purpose: "project", project: prg });
    expect(last(db).values.warehouse).toBeUndefined();
    for (const x of [db, asOld(db, { warehouse: "central" })])
      expect(at(x)).toMatchObject({ central: 0, [prg]: 7 });
    expect(ownerOf(db, last(db))).toBe(prg);
  });

  test("a project that holds stock is not deleted; empty, it is, and its old notes still save", () => {
    let db = send(buy(seed, "10"), "central", prg, "4");
    const sent = last(db).id;
    expect(() => setProject(db, prg, { removed: "1" })).toThrow(
      "โปรเจกต์「Nerdnuea x Paragon」ยังมีของคงเหลือ ให้จัดสรรกลับคลังกลางก่อน",
    );
    // A rename is no delete.
    expect(() => setProject(db, prg, { name: "Paragon" })).not.toThrow();
    db = setProject(send(db, prg, "central", "4"), prg, { removed: "1" });
    // No new note goes there; an old one keeps it.
    expect(() => send(db, "central", prg, "1")).toThrow("คลังปลายทาง");
    expect(last(edit(db, sent, { note: "x" })).values["to.note"]).toBe("x");
    // Named by a transfer: never deleted for good.
    expect(purgeBlock(db, "projects", prg)).toMatch("ลบถาวรไม่ได้");
  });
});

describe("a deleted project's place", () => {
  const remove = (db: Database) => setProject(db, prg, { removed: "1" });
  const drop = (db: Database, targetId: string) =>
    mutate(db, owner, "void", { targetId }, "", day);
  const refused = "กู้คืนโปรเจกต์ก่อน";
  const buyOn = (db: Database, date: string) =>
    jot(
      db,
      "expense",
      { item: box, qty: "10", purpose: "company", warehouse: "central" },
      "",
      date,
    );

  test("no edit, delete or undo puts goods back at it", () => {
    const goods = { item: box, from: "central", to: prg, qty: "6" };
    // Each step on a day of its own: a set balance is that of the end of its day.
    let db = jot(
      buyOn(seed, "2026-11-01"),
      "transfer",
      goods,
      "",
      "2026-11-02",
    );
    const sent = last(db).id;
    // The Owner's count took 2, then 4 went back.
    db = adjustStock(
      db,
      owner,
      { sku: "MAT-0001", place: prg, qty: "4", note: "นับจริง" },
      "2026-11-03",
    );
    const counted = last(db).id;
    db = send(db, prg, "central", "4");
    const back = last(db).id;
    // While the project is there, all of it is allowed.
    expect(at(drop(db, back))[prg]).toBe(4);
    db = remove(db);
    expect(() => drop(db, back)).toThrow(refused);
    expect(() => edit(db, back, { qty: "3" })).toThrow(refused);
    expect(() => drop(db, counted)).toThrow(refused);
    // What changes no balance still saves.
    expect(() => edit(db, back, { note: "x" })).not.toThrow();
    expect(() => edit(db, sent, { note: "x" })).not.toThrow();
    // Restored, it may.
    expect(at(drop(setProject(db, prg, { removed: "" }), back))[prg]).toBe(4);
  });

  test("goods an old purchase left there block nothing else", () => {
    const db = buy(buy(seed, "10"), "7", { purpose: "project", project: prg });
    const { id } = last(db);
    // Deleted before a project was a place.
    const old: Database = {
      ...db,
      config: {
        ...db.config,
        projects: JSON.stringify(
          projects(db.config).map((p) =>
            p.slug === prg ? { ...p, removed: "1" } : p,
          ),
        ),
      },
    };
    expect(at(send(old, "central", "ศาลาแดง", "1")).ศาลาแดง).toBe(1);
    expect(() => edit(old, id, { amount: "200" })).not.toThrow();
    expect(() => edit(old, id, { qty: "5" })).toThrow(refused);
    expect(() => drop(old, id)).not.toThrow();
  });

  test("the PO whose smoked meat went there and back is still deleted, and undone", () => {
    const sample = rawCookedStockDb(day);
    const lot = sample.lots.find((lot) => lot.kind)!;
    const meatType = "meat-cooked";
    const kg = (x: Database, place: string) =>
      branchItem(x, place, meatType, day).remaining.value;
    let db = jot(sample, "transfer", { to: prg, qty: "2" }, lot.id);
    const sent = last(db).id;
    expect(kg(db, prg)).toBe(2);
    db = jot(db, "transfer", { meatType, from: prg, to: "central", qty: "2" });
    db = remove(db);
    const gone = deleteLot(db, owner, lot.id, day);
    expect(kg(gone.db, prg)).toBe(0);
    expect(centralMeatStock(gone.db, meatType)).toEqual(
      centralMeatStock(db, meatType),
    );
    expect(kg(undoGroup(gone.db, owner, gone.group, day), prg)).toBe(0);
    // Its transfer alone may not go: the place would be 2 kg short.
    expect(() => drop(db, sent)).toThrow();
  });
});

describe("the central warehouse is the company's cost", () => {
  test("the company buys into the central warehouse: stock and code there, the cost its own", () => {
    const db = buy(seed, "5", { item: "ถุงใหม่" });
    const { sku } = last(db).values;
    expect(sku).toMatch(/^MAT-/);
    expect(
      stockLines(db, day).find((line) => line.sku === sku)!.at.central,
    ).toEqual(Quantity.of(5, "ชิ้น"));
    expect(plBetween(db, day, day, "").opex).toEqual(Money.of(100));
    expect(plBetween(db, day, day, shopProject).opex).toEqual(Money.zero);
  });

  test("the shop buys into a branch only; an old note of it into the central warehouse is the company's", () => {
    const shop = { purpose: "project", project: shopProject };
    for (const warehouse of ["", "central"])
      expect(() => buy(seed, "5", { ...shop, warehouse })).toThrow(
        "บริษัทส่วนกลาง",
      );
    const branch = buy(seed, "5", { ...shop, warehouse: "ศาลาแดง" });
    expect(last(branch).branch).toBe("ศาลาแดง");
    expect(at(branch)).toMatchObject({ central: 0, ศาลาแดง: 5 });
    expect(ownerOf(branch, last(branch))).toBe(shopProject);
    // What is no stock is the shop's, with no warehouse to pick.
    const service = jot(seed, "expense", {
      ...shop,
      itemType: "การตลาด",
      item: "ค่าทำป้าย",
      amount: "100",
    });
    expect(ownerOf(service, last(service))).toBe(shopProject);
    const old = asOld(buy(seed, "5"), { ...shop, warehouse: "" });
    expect(at(old).central).toBe(5);
    expect(ownerOf(old, last(old))).toBe("");
    expect(at(edit(old, last(old).id, { qty: "6" })).central).toBe(6);
  });

  test("a payment for meat or smoking is the company's; rent and a branch's are the shop's", () => {
    const db = sampleData(day);
    const supplier = db.entries.find((e) => e.kind === "purchase")!.values
      .supplier;
    const of = (values: Values) => {
      const next = jot(db, "pay", { amount: "10", ...values });
      return ownerOf(next, last(next));
    };
    expect(of({ category: "meat" })).toBe("");
    expect(of({ category: "smoke" })).toBe("");
    expect(
      of({ category: "other", supplier: ` ${supplier.toUpperCase()} ` }),
    ).toBe("");
    expect(of({ category: "rent" })).toBe(shopProject);
    expect(of({ category: "other", supplier: "ตลาดไท" })).toBe(shopProject);
    const branch = mutate(
      db,
      accountById("saladaeng")!,
      "pay",
      { category: "ingredient", amount: "10" },
      "",
      day,
    );
    expect(ownerOf(branch, last(branch))).toBe(shopProject);
  });

  test("a payment to a new vendor is the company's once it smokes a PO รมควัน", () => {
    const smoker = "โรงรมควันใหม่";
    // A PO รมควัน picks its smoker from the vendors (2026-12-23).
    const listed = mutate(
      seed,
      owner,
      "config",
      {
        suppliers: JSON.stringify([
          { id: "foodiva", name: "Foodiva" },
          { id: "sup-new", name: smoker },
        ]),
      },
      "",
      day,
    );
    const paid = jot(listed, "pay", {
      category: "other",
      supplier: smoker,
      amount: "10",
    });
    const { id } = last(paid);
    const of = (db: Database) =>
      ownerOf(
        db,
        db.entries.find((e) => e.id === id)!,
      );
    expect(of(paid)).toBe(shopProject);
    expect(of(jot(paid, "smokeOrder", { smoker, rawKg: "10" }))).toBe("");
  });

  test("the projects and the company add up to the whole", () => {
    let db = buy(sampleData(day), "3", { purpose: "project", project: prg });
    db = jot(db, "income", {
      item: "บูธ",
      amount: "5000",
      status: "paid",
      purpose: "project",
      project: prg,
    });
    const owners = [...projects(db.config).map((p) => p.slug), ""];
    const addsUp = (figure: (project?: string) => Money) =>
      expect(Money.sum(owners.map(figure))).toEqual(figure());
    const span = ["2026-01", "2026-12~"] as const;
    for (const key of [
      "sales",
      "gp",
      "otherIncome",
      "opex",
      "capex",
      "profit",
    ] as const)
      addsUp((project) => plBetween(db, ...span, project)[key]);
    for (const key of [
      "received",
      "paid",
      "company",
      "advanced",
      "repaid",
      "net",
    ] as const)
      addsUp((project) => cashBetween(db, ...span, project)[key]);
    // Each side has a cost of its own, so the sum says something.
    for (const project of owners)
      expect(plBetween(db, ...span, project).opex.isPositive()).toBe(true);
    // The company owes the POs' bills, the shop none of them.
    const names = (project: string) =>
      supplierBalances(db, project).map((b) => b.supplier);
    const { supplier } = db.entries.find((e) => e.kind === "purchase")!.values;
    expect(names("")).toContain(supplier);
    expect(names(shopProject)).not.toContain(supplier);
  });

  test("an edit's history names the branch an expense was bought into", () => {
    const db = buy(seed, "5", {
      purpose: "project",
      project: shopProject,
      warehouse: "ศาลาแดง",
    });
    const change = last(
      edit(db, last(db).id, { purpose: "company", warehouse: "central" }),
    );
    expect(editDiff(db, change, owner)).toContainEqual([
      "คลัง",
      "สาขาศาลาแดง → คลังกลาง",
    ]);
  });

  test("a project's 「ยังไม่ได้จ่าย」 is its own suppliers and people, not the POs", () => {
    const db = jot(sampleData(day), "pay", {
      category: "other",
      supplier: "ผู้ให้เช่า",
      fullAmount: "500",
      amount: "200",
    });
    const before = toPayOf(sampleData(day), shopProject);
    expect(toPayOf(db, shopProject)).toEqual({
      amount: before.amount.plus(Money.of(300)),
      count: before.count + 1,
    });
  });

  test("the form: another purpose or project keeps no warehouse it does not offer", () => {
    const list = fields("expense", seed, owner, "", {});
    const set = (values: Values, key: string, value: string) =>
      dropFiltered(list, { ...values, [key]: value }, key).warehouse;
    const project = { purpose: "project", project: prg, warehouse: "central" };
    expect(set(project, "project", shopProject)).toBe("");
    expect(
      set(
        { ...project, project: shopProject, warehouse: "ศาลาแดง" },
        "purpose",
        "company",
      ),
    ).toBe("central");
  });
});
