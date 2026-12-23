import { describe, expect, test, vi } from "vitest";
import {
  purchaseOrderRows,
  smokeOrderPrintRows,
} from "@/components/organisms/shared/documentRows";
import { accountById } from "@/lib/accounts";
import { defaults, fields } from "@/lib/forms";
import {
  defaultVendor,
  deleteLot,
  entries,
  fillRemembered,
  forgetName,
  mutate,
  newProjectSlug,
  seed,
  suppliers,
  titles,
  rememberedNames,
  rememberedParts,
  type Database,
  type Values,
} from "@/lib/store";

/* A vendor is typed on any form and remembered from the notes; Foodiva and Chef House are only
 * the first two known, and a new PO starts at the vendor its kind used last (2026-12-23). */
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
const forget = (db: Database, name: string) =>
  forgetName(db, owner, "vendor", name, day);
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
  test("one forgotten is passed over; with none left, empty", () => {
    let db = jot(three, "purchase", { supplier: "Chef House" });
    db = jot(db, "purchase", { supplier: "สยามมีท" });
    db = forget(db, "สยามมีท");
    expect(defaultVendor(db, "purchase")).toBe("Chef House");
    expect(both(forget(forget(seed, "Foodiva"), "Chef House"))).toEqual([
      "",
      "",
    ]);
  });
  test("a deleted PO is not one used", () => {
    const db = jot(three, "purchase", { supplier: "สยามมีท" });
    const gone = deleteLot(db, owner, db.lots.at(-1)!.id, day).db;
    expect(defaultVendor(gone, "purchase")).toBe("Foodiva");
  });
  test("a list saved before Chef House still has it, by the name of a row the Owner added", () => {
    expect(ids(listed(seed, foodiva, siam))).toEqual([
      "foodiva",
      "sup-siam",
      "chef-house",
    ]);
    const old = listed(seed, foodiva, { id: "sup-ch", name: " chef house" });
    expect(ids(old)).toEqual(["foodiva", "sup-ch"]);
    expect(defaultVendor(old, "smokeOrder")).toBe("chef house");
  });
});

describe("a PO's vendor, contact and address", () => {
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

describe("the vendors every form remembers", () => {
  const forms = [
    ["purchase", "supplier"],
    ["smokeOrder", "smoker"],
    ["pay", "supplier"],
    ["expense", "vendor"],
  ] as const;
  const expense = (db: Database, vendor: string) =>
    mutate(db, owner, "expense", { item: "ถุง", amount: "5", vendor }, "", day);

  test("the same label and names on each: the last used first, each once", () => {
    let db = expense(three, "ตลาดไท");
    db = jot(db, "purchase", { supplier: "ร้านใหม่" });
    db = expense(db, " foodiva ");
    for (const [kind, key] of forms) {
      const field = fields(kind, db, owner).find((f) => f.key === key)!;
      expect(field).toMatchObject({
        label: "ผู้ขาย / ผู้ให้บริการ",
        history: "vendor",
      });
      expect(field.options!.map((o) => o.value)).toEqual([
        "foodiva",
        "ร้านใหม่",
        "ตลาดไท",
        "สยามมีท",
        "Chef House",
      ]);
    }
  });
  test("one forgotten keeps its notes and is back once a later note names it; the Owner's to do", () => {
    vi.useFakeTimers();
    let db = expense(seed, "ตลาดไทย");
    vi.advanceTimersByTime(1000);
    db = forget(db, "ตลาดไทย");
    expect(rememberedNames(db, "vendor")).toEqual(["Foodiva", "Chef House"]);
    expect(entries(db, "expense")[0].values.vendor).toBe("ตลาดไทย");
    vi.advanceTimersByTime(1000);
    db = expense(db, "ตลาดไทย");
    expect(rememberedNames(db, "vendor")).toContain("ตลาดไทย");
    vi.advanceTimersByTime(1000);
    expect(rememberedNames(forget(db, "ตลาดไทย"), "vendor")).not.toContain(
      "ตลาดไทย",
    );
    expect(() =>
      forgetName(
        db,
        { role: "branch", branch: "ศาลาแดง" },
        "vendor",
        "ตลาดไทย",
        day,
      ),
    ).toThrow();
    vi.useRealTimers();
  });
  test("a PO's contact and address are the last its vendor had, forgotten or not", () => {
    const kept = listed(seed, { ...foodiva, contact: "คุณไก่", address: "1" });
    expect(defaults("purchase", kept)).toMatchObject({
      supplierContact: "คุณไก่",
      supplierAddress: "1",
    });
    let db = jot(kept, "purchase", {
      supplier: "Foodiva",
      supplierContact: "คุณเป็ด",
    });
    db = jot(db, "smokeOrder", { smoker: "foodiva", smokerAddress: "2" });
    db = forget(db, "Foodiva");
    expect(rememberedParts(db, "vendor", " FOODIVA")).toEqual({
      contact: "คุณเป็ด",
      address: "2",
    });
    expect(rememberedParts(db, "vendor", "")).toEqual({});
    const paper = new Map(purchaseOrderRows(db, entries(db, "purchase")[0]));
    expect(paper.get("ผู้รับออเดอร์")).toBe("คุณเป็ด");
    expect(paper.get("ที่อยู่ผู้ให้บริการ")).toBe("1");
  });
});

describe("customers and people", () => {
  const quote = {
    customer: "ร้านเอ",
    customerAddress: "1 สีลม",
    customerTaxId: "111",
    signer: "สมชาย",
    signerPosition: "ผู้จัดการ",
  };
  const db = mutate(seed, owner, "quotation", quote, "", day);

  test("a name brings what was jotted with it, on any document that asks for it", () => {
    expect(
      fillRemembered(db, "taxInvoice", {}, "customer", " ร้านเอ"),
    ).toMatchObject({ customerAddress: "1 สีลม", customerTaxId: "111" });
    expect(
      fillRemembered(db, "quotation", {}, "signer", "สมชาย").signerPosition,
    ).toBe("ผู้จัดการ");
    // A vendor form is not offered a customer.
    expect(rememberedNames(db, "vendor")).not.toContain("ร้านเอ");
    expect(rememberedNames(db, "customer")).toEqual(["ร้านเอ"]);
    expect(rememberedNames(db, "person")).toEqual(["สมชาย", "บริษัท"]);
  });
  test("what was typed stays; what a name brought goes with it, but not from a saved note", () => {
    const typed = { customer: "", customerAddress: "ที่อื่น" };
    expect(
      fillRemembered(db, "quotation", typed, "customer", "ร้านเอ"),
    ).toMatchObject({ customerAddress: "ที่อื่น", customerTaxId: "111" });
    expect(
      fillRemembered(db, "quotation", quote, "customer", "ร้านบี"),
    ).toMatchObject({ customerAddress: "", customerTaxId: "" });
    expect(
      fillRemembered(db, "quotation", quote, "customer", "ร้านเอ 1", true),
    ).toMatchObject({ customerAddress: "1 สีลม", customerTaxId: "111" });
  });
  test("each group forgets its own names, and both are kept", () => {
    let next = forgetName(db, owner, "customer", "ร้านเอ", day);
    next = forgetName(next, owner, "person", "สมชาย", day);
    expect(rememberedNames(next, "customer")).toEqual([]);
    expect(rememberedNames(next, "person")).toEqual(["บริษัท"]);
    expect(entries(next, "quotation")[0].values.customer).toBe("ร้านเอ");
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
