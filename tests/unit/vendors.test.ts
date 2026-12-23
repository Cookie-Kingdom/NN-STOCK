import { describe, expect, test } from "vitest";
import { smokeOrderPrintRows } from "@/components/organisms/shared/documentRows";
import { accountById } from "@/lib/accounts";
import { defaults, fields } from "@/lib/forms";
import {
  defaultVendor,
  deleteLot,
  moveConfigRow,
  mutate,
  newProjectSlug,
  purgeBlock,
  restoreConfigRow,
  seed,
  suppliers,
  titles,
  type Database,
  type Values,
} from "@/lib/store";

/* Vendors and service providers are one list the Owner adds to (2026-12-23): Foodiva and Chef
 * House are only its first rows, and a new PO starts at the vendor its kind used last. */
const owner = accountById("owner")!;
const day = "2026-12-23";
const foodiva = { id: "foodiva", name: "Foodiva" };
const chefHouse = { id: "chef-house", name: "Chef House" };
const siam = { id: "sup-siam", name: "สยามมีท" };
const listed = (db: Database, ...rows: Values[]) =>
  mutate(db, owner, "config", { suppliers: JSON.stringify(rows) }, "", day);
const jot = (
  db: Database,
  kind: "purchase" | "smokeOrder",
  values: Values,
  date = day,
) => mutate(db, owner, kind, values, "", date);
const both = (db: Database) => [
  defaultVendor(db, "purchase"),
  defaultVendor(db, "smokeOrder"),
];
const ids = (db: Database) => suppliers(db.config).map((row) => row.id);
const three = listed(seed, foodiva, siam, chefHouse);

describe("the vendor a new PO starts with", () => {
  test("no PO yet: Foodiva for the meat, Chef House for the smoking", () => {
    expect(both(seed)).toEqual(["Foodiva", "Chef House"]);
    expect(defaults("purchase").supplier).toBe("Foodiva");
    expect(defaults("smokeOrder").smoker).toBe("Chef House");
  });
  test("then the one its own kind of PO used last, by the log, not by the date", () => {
    let db = jot(three, "purchase", { supplier: "สยามมีท" });
    expect(both(db)).toEqual(["สยามมีท", "Chef House"]);
    expect(defaults("purchase", db).supplier).toBe("สยามมีท");
    db = jot(db, "smokeOrder", { smoker: "Foodiva" });
    expect(both(db)).toEqual(["สยามมีท", "Foodiva"]);
    expect(defaults("smokeOrder", db).smoker).toBe("Foodiva");
    db = jot(db, "purchase", { supplier: "Foodiva" }, "2026-01-01");
    expect(both(db)).toEqual(["Foodiva", "Foodiva"]);
  });
  test("one deleted from the list is passed over", () => {
    let db = jot(three, "purchase", { supplier: "Chef House" });
    db = jot(db, "purchase", { supplier: "สยามมีท" });
    db = listed(db, foodiva, { ...siam, removed: "1" }, chefHouse);
    expect(defaultVendor(db, "purchase")).toBe("Chef House");
  });
  test("a deleted PO is not one used", () => {
    const db = jot(three, "purchase", { supplier: "สยามมีท" });
    const gone = deleteLot(db, owner, db.lots.at(-1)!.id, day).db;
    expect(defaultVendor(gone, "purchase")).toBe("Foodiva");
  });
  test("the first vendors by the name they have now; deleted, the first row left; none, empty", () => {
    const renamed = listed(
      jot(three, "purchase", { supplier: "Foodiva" }),
      { ...foodiva, name: "ฟู้ดดีว่า" },
      siam,
      { ...chefHouse, name: "เชฟเฮาส์" },
    );
    expect(both(renamed)).toEqual(["ฟู้ดดีว่า", "เชฟเฮาส์"]);
    const off = { removed: "1" };
    const left = listed(seed, { ...foodiva, ...off }, siam, {
      ...chefHouse,
      ...off,
    });
    expect(both(left)).toEqual(["สยามมีท", "สยามมีท"]);
    const none = listed(seed, { ...foodiva, ...off }, { ...chefHouse, ...off });
    expect(both(none)).toEqual(["", ""]);
  });
});

describe("Chef House in a list saved before it", () => {
  test("it reads last, moves and is deleted like any row, and stays deleted", () => {
    const old = listed(seed, foodiva, siam);
    expect(old.config.suppliers).not.toContain("chef-house");
    expect(ids(old)).toEqual(["foodiva", "sup-siam", "chef-house"]);
    expect(
      ids(moveConfigRow(old, owner, "suppliers", "chef-house", 0, day)),
    ).toEqual(["chef-house", "foodiva", "sup-siam"]);
    const gone = listed(old, foodiva, siam, { ...chefHouse, removed: "1" });
    expect(suppliers(gone.config).filter((row) => !row.removed)).toHaveLength(
      2,
    );
    expect(purgeBlock(gone, "suppliers", "chef-house")).toBe(
      "รายการตั้งต้น ลบถาวรไม่ได้",
    );
    const back = restoreConfigRow(gone, owner, "suppliers", "chef-house", day);
    expect(suppliers(back.config).at(-1)).toMatchObject(chefHouse);
  });
  test("a row the Owner added by that name is the one: no second, live or deleted", () => {
    const own = { id: "sup-ch", name: " chef house" };
    const old = listed(seed, foodiva, own);
    expect(ids(old)).toEqual(["foodiva", "sup-ch"]);
    expect(defaultVendor(old, "smokeOrder")).toBe("chef house");
    const gone = listed(old, foodiva, { ...own, removed: "1" });
    expect(ids(gone)).toEqual(["foodiva", "sup-ch"]);
    // Dropped for good, the first one would be back.
    expect(purgeBlock(gone, "suppliers", "sup-ch")).toBeDefined();
  });
});

describe("a PO รมควัน's smoker is picked from the vendors", () => {
  const options = (db: Database, kept?: Values) =>
    fields("smokeOrder", db, owner, undefined, kept)
      .find((f) => f.key === "smoker")!
      .options!.map((o) => o.value);
  test("only a live one on a new PO; an old PO keeps its own when edited", () => {
    expect(options(three)).toEqual(["Foodiva", "สยามมีท", "Chef House"]);
    expect(() => jot(three, "smokeOrder", { smoker: "โรงอื่น" })).toThrow();
    const db = listed(
      jot(three, "smokeOrder", { smoker: "สยามมีท", rawKg: "10" }),
      foodiva,
      { ...siam, name: "สยามสโมค" },
    );
    const order = db.entries.find((e) => e.kind === "smokeOrder")!;
    expect(options(db, order.values)).toContain("สยามมีท");
    const edited = mutate(
      db,
      owner,
      "entryEdit",
      {
        targetId: order.id,
        values: JSON.stringify({ ...order.values, rawKg: "12" }),
      },
      "",
      day,
    );
    expect(edited.entries.at(-1)!.values["to.rawKg"]).toBe("12");
    expect(edited.entries.at(-1)!.values["to.smoker"]).toBeUndefined();
  });
  test("a smoker a PO names is not deleted for good", () => {
    const db = listed(
      jot(three, "smokeOrder", { smoker: "สยามมีท" }),
      foodiva,
      { ...siam, removed: "1" },
    );
    expect(purgeBlock(db, "suppliers", siam.id)).toMatch("มีบันทึก 1 รายการ");
  });
  test("its document prints the vendor's contact and address, what the PO types first", () => {
    const db = listed(seed, foodiva, {
      ...chefHouse,
      contact: "คุณเชฟ",
      address: "9 เชียงใหม่",
    });
    const printed = (values: Values) => {
      const rows = new Map(
        smokeOrderPrintRows(db, undefined, { date: day, values }),
      );
      return ["Supplier", "ผู้รับออเดอร์", "ที่อยู่ผู้ให้บริการ"].map((key) =>
        rows.get(key),
      );
    };
    // An old PO with no smoker is Chef House's.
    expect(printed({})).toEqual(["Chef House", "คุณเชฟ", "9 เชียงใหม่"]);
    expect(printed({ smoker: "Chef House", smokerContact: "คุณบี" })).toEqual([
      "Chef House",
      "คุณบี",
      "9 เชียงใหม่",
    ]);
    expect(printed({ smoker: "โรงเก่า" })).toEqual(["โรงเก่า", "—", "—"]);
  });
});

test("no title names a vendor, and no two titles are the same", () => {
  const all = Object.values(titles);
  expect(all.join()).not.toMatch(/foodiva|chef house/i);
  expect(new Set(all).size).toBe(all.length);
});

test("a project is never at `foodiva`, the place its meat is kept", () => {
  expect(newProjectSlug(seed.config, "Foodiva")).toBe("foodiva-2");
});
