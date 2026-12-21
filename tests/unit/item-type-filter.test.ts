import { describe, expect, it } from "vitest";
import { dropFiltered, fieldOptions, fields } from "@/lib/forms";
import { mutate, type Actor } from "@/lib/store";
import { sampleData } from "@/lib/store/demo";

const owner: Actor = { role: "owner" };
const day = "2026-09-09";

describe("an expense's รายการ narrowed by its ประเภทสินค้า", () => {
  let db = sampleData(day);
  for (const [item, itemType] of [
    ["ค่าไฟ", "อื่นๆ"],
    ["ค่าไฟ", " สินทรัพย์ "],
    ["เกลือ", "วัตถุดิบ"],
  ])
    db = mutate(db, owner, "expense", { item, itemType }, "", day);
  const field = fields("expense", db, owner).find((f) => f.key === "item")!;
  const names = (itemType: string) =>
    fieldOptions(field, { itemType }).map((o) => o.value);

  it("no type picked: every item", () => {
    expect(names("")).toEqual(field.options!.map((o) => o.value));
    expect(names("")).toEqual(
      expect.arrayContaining(["ข้าวเหนียวดิบ", "กล่องบรรจุ", "ค่าไฟ"]),
    );
  });

  it("a type picked: the catalogue's of that list and the names jotted with it", () => {
    const ingredient = names("วัตถุดิบ");
    expect(ingredient).toEqual(
      expect.arrayContaining(["ข้าวเหนียวดิบ", "เกลือ"]),
    );
    expect(ingredient).not.toContain("กล่องบรรจุ");
    expect(ingredient).not.toContain("ค่าไฟ");
    expect(names("วัสดุบรรจุภัณฑ์")).toContain("กล่องบรรจุ");
  });

  it("a name jotted under two types shows under each, trimmed and any case", () => {
    expect(names("อื่นๆ")).toContain("ค่าไฟ");
    expect(names("  สินทรัพย์")).toContain("ค่าไฟ");
    expect(names("ไม่มีประเภทนี้")).toEqual([]);
  });
});

describe("another ประเภทสินค้า drops a รายการ of the old one", () => {
  const list = fields("expense", sampleData(day), owner);
  const swap = (item: string, itemType: string) =>
    dropFiltered(list, { item, itemType }, "itemType").item;

  it("a picked item not of the new type is emptied", () => {
    expect(swap("ข้าวเหนียวดิบ", "วัสดุบรรจุภัณฑ์")).toBe("");
  });

  it("an item of the new type, a typed name and no type keep the item", () => {
    expect(swap("กล่องบรรจุ", "วัสดุบรรจุภัณฑ์")).toBe("กล่องบรรจุ");
    expect(swap("ของใหม่ที่พิมพ์เอง", "วัสดุบรรจุภัณฑ์")).toBe(
      "ของใหม่ที่พิมพ์เอง",
    );
    expect(swap("ข้าวเหนียวดิบ", "")).toBe("ข้าวเหนียวดิบ");
  });

  it("a change of another field leaves the item", () => {
    expect(
      dropFiltered(
        list,
        { item: "ข้าวเหนียวดิบ", itemType: "วัสดุบรรจุภัณฑ์" },
        "vendor",
      ).item,
    ).toBe("ข้าวเหนียวดิบ");
  });
});

describe("an expense of meat and the ประเภทสินค้า of Settings", () => {
  const manager: Actor = { role: "manager" };
  const base = sampleData(day);
  const db = {
    ...base,
    config: {
      ...base.config,
      meatTypes: JSON.stringify([
        { id: "meat", code: "RM-0001", name: "เนื้อ", stage: "raw" },
        { id: "meat-2", code: "CM-0001", name: "เนื้อรมควัน", stage: "cooked" },
        {
          id: "meat-3",
          code: "RM-0002",
          name: "เนื้อเลิกใช้",
          stage: "raw",
          removed: day,
        },
      ]),
      payCategories: JSON.stringify([
        ...JSON.parse(base.config.payCategories),
        { id: "pc-new", name: "ค่าซ่อม" },
        { id: "pc-old", name: "ค่าเลิกใช้", removed: day },
      ]),
    },
  };
  const options = (kept = {}) =>
    fields("expense", db, owner, undefined, kept).find(
      (f) => f.key === "item",
    )!;
  const names = (itemType: string, kept = {}) =>
    fieldOptions(options(kept), { itemType }).map((o) => o.value);

  it("เนื้อ offers every live kind of meat, raw and cooked, with its code", () => {
    expect(names("เนื้อ")).toEqual(["เนื้อ", "เนื้อรมควัน"]);
    expect(
      options()
        .options!.filter((o) => o.value.startsWith("เนื้อ"))
        .map((o) => o.label),
    ).toEqual(["RM-0001", "CM-0001"]);
    expect(names("วัตถุดิบ")).not.toContain("เนื้อ");
    expect(names("วัสดุบรรจุภัณฑ์")).not.toContain("เนื้อรมควัน");
  });

  it("a deleted kind of meat only on the note that names it", () => {
    expect(names("เนื้อ")).not.toContain("เนื้อเลิกใช้");
    expect(names("เนื้อ", { item: "เนื้อเลิกใช้" })).toContain("เนื้อเลิกใช้");
  });

  it("ประเภทสินค้า: a pay category added in Settings, not a deleted one", () => {
    const types = fields("expense", db, owner)
      .find((f) => f.key === "itemType")!
      .options!.map((o) => o.value);
    expect(types).toEqual(expect.arrayContaining(["เนื้อ", "ค่าซ่อม"]));
    expect(types).not.toContain("ค่าเลิกใช้");
  });

  it("an expense of meat saves with no code, for the Owner and the Manager", () => {
    for (const by of [owner, manager]) {
      const next = mutate(
        db,
        by,
        "expense",
        { item: "เนื้อรมควัน", itemType: "เนื้อ", amount: "500" },
        "",
        day,
      );
      expect(next.entries.at(-1)!.values.sku ?? "").toBe("");
    }
  });
});
