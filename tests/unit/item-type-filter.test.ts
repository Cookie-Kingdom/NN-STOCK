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
