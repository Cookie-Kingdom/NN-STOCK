import { filled } from "../fixtures/ledger";
import { describe, expect, it } from "vitest";
import { withSku } from "../fixtures/catalogue";
import {
  materialList,
  meatTypes,
  mutate,
  nameTaken,
  products,
  purgeBlock,
  purgeConfigRow,
  purgeSku,
  removeSku,
  restoreConfigRow,
  salesChannels,
  seed,
  skuPurgeBlock,
  suppliers,
  type Actor,
  type Database,
  type Values,
} from "@/lib/store";

const owner: Actor = { role: "owner" };
const saladaeng: Actor = { role: "branch", branch: "ศาลาแดง" };
const day = "2026-09-09";
const save = (d: Database, values: Values) =>
  mutate(d, owner, "config", values, "", day);
const lastId = (d: Database) => d.entries.at(-1)!.id;
const voided = (d: Database, id: string) =>
  mutate(d, owner, "void", { targetId: id }, "", day);
const wagyu = { id: "meat-a", name: "วากิว", unit: "กก." };
const withWagyu = save(seed, {
  meatTypes: JSON.stringify([
    { id: "meat", name: "เนื้อ", unit: "กก." },
    wagyu,
  ]),
});
const wagyuGone = save(withWagyu, {
  meatTypes: JSON.stringify([
    { id: "meat", name: "เนื้อ", unit: "กก." },
    { ...wagyu, removed: "1" },
  ]),
});

describe("ลบถาวร: a deleted Settings row taken out of its list", () => {
  it("only a deleted row, never a row old rules hang on", () => {
    expect(purgeBlock(withWagyu, "meatTypes", wagyu.id)).toBe(
      "ลบรายการนี้ก่อน จึงลบถาวรได้",
    );
    expect(purgeBlock(seed, "meatTypes", "nope")).toBe("ไม่พบแถวนี้ในรายการ");
    const fixed = save(seed, {
      meatTypes: JSON.stringify([
        { id: "meat", name: "เนื้อ", unit: "กก.", removed: "1" },
      ]),
      salesChannels: JSON.stringify([
        { key: "lineMan", name: "LINE MAN", gp: "10", removed: "1" },
      ]),
      suppliers: JSON.stringify([
        { id: "foodiva", name: "Foodiva", removed: "1" },
      ]),
    });
    for (const [key, id] of [
      ["meatTypes", "meat"],
      ["salesChannels", "lineMan"],
      ["suppliers", "foodiva"],
    ] as const)
      expect(purgeBlock(fixed, key, id)).toBe("รายการตั้งต้น ลบถาวรไม่ได้");
  });

  it("a row a live note names stays; once the note is deleted it goes, with its code", () => {
    let d = mutate(
      withWagyu,
      owner,
      "purchase",
      { orderedKg: "5", meatType: wagyu.id },
      "",
      day,
    );
    const note = lastId(d);
    d = save(d, { meatTypes: wagyuGone.config.meatTypes });
    expect(purgeBlock(d, "meatTypes", wagyu.id)).toBe(
      "ลบถาวรไม่ได้: มีบันทึก 1 รายการที่ใช้รายการนี้อยู่",
    );
    expect(() => purgeConfigRow(d, owner, "meatTypes", wagyu.id, day)).toThrow(
      "มีบันทึก 1 รายการ",
    );
    d = voided(d, note);
    expect(purgeBlock(d, "meatTypes", wagyu.id)).toBeUndefined();
    d = purgeConfigRow(d, owner, "meatTypes", wagyu.id, day);
    expect(meatTypes(d.config).map((m) => m.id)).toEqual(["meat"]);
    // Its RM-0002 is free again; the name too.
    d = save(d, {
      meatTypes: JSON.stringify([
        { id: "meat", name: "เนื้อ", unit: "กก." },
        { id: "meat-b", name: "วากิว", unit: "กก." },
      ]),
    });
    expect(meatTypes(d.config)[1].code).toBe("RM-0002");
    // A branch may not.
    expect(() =>
      purgeConfigRow(wagyuGone, saladaeng, "meatTypes", wagyu.id, day),
    ).toThrow();
  });

  it("a seller is named by its name, a channel by its key, a material by its SKU or a product", () => {
    let d = save(seed, {
      suppliers: JSON.stringify([
        { id: "foodiva", name: "Foodiva" },
        { id: "sup-a", name: "สยามมีท" },
      ]),
      salesChannels: JSON.stringify([
        { key: "lineMan", name: "LINE MAN", gp: "10" },
        { key: "sales.grab", name: "Grab", gp: "30" },
      ]),
    });
    d = mutate(d, owner, "purchase", { supplier: "สยามมีท" }, "", day);
    d = mutate(d, saladaeng, "sale", { "sales.grab": "100" }, "", day);
    d = mutate(
      d,
      owner,
      "expense",
      filled("expense", {
        itemType: "วัสดุบรรจุภัณฑ์",
        item: "กล่องบรรจุ",
        amount: "9",
      }),
      "",
      day,
    );
    d = save(d, {
      suppliers: JSON.stringify([
        { id: "foodiva", name: "Foodiva" },
        { id: "sup-a", name: "สยามมีท", removed: "1" },
      ]),
      salesChannels: JSON.stringify([
        { key: "lineMan", name: "LINE MAN", gp: "10" },
        { key: "sales.grab", name: "Grab", gp: "30", removed: "1" },
      ]),
    });
    d = removeSku(d, owner, "MAT-0001", true, day);
    const used = "ลบถาวรไม่ได้: มีบันทึก 1 รายการที่ใช้รายการนี้อยู่";
    expect(purgeBlock(d, "suppliers", "sup-a")).toBe(used);
    expect(purgeBlock(d, "salesChannels", "sales.grab")).toBe(used);
    expect(purgeBlock(d, "materialList", "m1")).toBe(used);
    expect(skuPurgeBlock(d, "MAT-0001")).toBe(used);
    // A ledger item lives on its notes: never deleted for good.
    const ledger = mutate(
      withSku(d, "ตู้", day),
      owner,
      "expense",
      filled("expense", { itemType: "สินทรัพย์", item: "ตู้", amount: "1" }),
      "",
      day,
    );
    const item = ledger.entries.at(-1)!.values.sku;
    expect(skuPurgeBlock(removeSku(ledger, owner, item, true, day), item)).toBe(
      used,
    );
    // A material in a product's components stays too.
    const inBox = save(removeSku(seed, owner, "MAT-0002", true, day), {
      products: JSON.stringify([
        { id: "box", name: "กล่องมาตรฐาน", items: [{ id: "m2", qty: "1" }] },
      ]),
    });
    expect(purgeBlock(inBox, "materialList", "m2")).toBe(
      "ลบถาวรไม่ได้: เป็นส่วนประกอบของสินค้า「กล่องมาตรฐาน」",
    );
    // Gone from the log: out of its list.
    const clean = removeSku(seed, owner, "MAT-0023", true, day);
    const purged = purgeSku(clean, owner, "MAT-0023", day);
    expect(materialList(purged).map((m) => m.code)).not.toContain("MAT-0023");
    expect(suppliers(d.config)).toHaveLength(2);
    expect(salesChannels(d.config)).toHaveLength(2);
  });

  it("codes restart from the highest the list holds", () => {
    // Materials: MAT-0024 added, deleted, deleted for good, given again.
    const rows = materialList(seed);
    let d = save(seed, {
      materialList: JSON.stringify([
        ...rows,
        { id: "mx", name: "เชือก", unit: "ชิ้น" },
      ]),
    });
    expect(materialList(d).at(-1)!.code).toBe("MAT-0024");
    d = purgeSku(
      removeSku(d, owner, "MAT-0024", true, day),
      owner,
      "MAT-0024",
      day,
    );
    d = save(d, {
      materialList: JSON.stringify([
        ...rows,
        { id: "my", name: "เทป", unit: "ชิ้น" },
      ]),
    });
    expect(materialList(d).at(-1)!.code).toBe("MAT-0024");
    // Products: the deleted one still holds its code until it is deleted for good.
    const box = { id: "box", name: "กล่องมาตรฐาน", items: [] };
    d = save(seed, {
      products: JSON.stringify([box, { id: "p1", name: "หลอด", items: [] }]),
    });
    d = save(d, {
      products: JSON.stringify([
        box,
        { id: "p1", name: "หลอด", removed: true, items: [] },
        { id: "p2", name: "ถ้วย", items: [] },
      ]),
    });
    expect(products(d.config).map((p) => p.code)).toEqual([
      "SKU-0001",
      "SKU-0002",
      "SKU-0003",
    ]);
    // ถ้วย deleted, then deleted for good: SKU-0003 is free again.
    d = save(d, {
      products: JSON.stringify([
        box,
        { id: "p1", name: "หลอด", removed: true, items: [] },
        { id: "p2", name: "ถ้วย", removed: true, items: [] },
      ]),
    });
    d = purgeConfigRow(d, owner, "products", "p2", day);
    d = save(d, {
      products: JSON.stringify([
        box,
        { id: "p1", name: "หลอด", removed: true, items: [] },
        { id: "p3", name: "ถ้วย", items: [] },
      ]),
    });
    expect(products(d.config).map((p) => p.code)).toEqual([
      "SKU-0001",
      "SKU-0002",
      "SKU-0003",
    ]);
  });
});

describe("a name a list already holds", () => {
  it("nameTaken: another row's, a deleted one's said apart", () => {
    const rows = [
      { id: "a", name: "Grab" },
      { id: "b", name: "Shopee", removed: "1" },
    ];
    expect(nameTaken(rows, "new", " grab ")).toBe("มีรายการนี้อยู่แล้ว");
    expect(nameTaken(rows, "new", "SHOPEE")).toBe(
      "มีรายการนี้อยู่แล้ว (ลบไว้ กู้คืนได้)",
    );
    expect(nameTaken(rows, "a", "Grab")).toBe("");
    expect(nameTaken(rows, "new", "Lazada")).toBe("");
  });

  it("refuses a new row or a rename to it, a deleted row's included", () => {
    expect(() =>
      save(wagyuGone, {
        meatTypes: JSON.stringify([
          { id: "meat", name: "เนื้อ", unit: "กก." },
          { ...wagyu, removed: "1" },
          { id: "meat-b", name: " วากิว", unit: "กก." },
        ]),
      }),
    ).toThrow("รายการเนื้อ: 「วากิว」มีรายการนี้อยู่แล้ว (ลบไว้ กู้คืนได้)");
    const box = { id: "box", name: "กล่องมาตรฐาน", items: [] };
    const tube = { id: "p1", name: "หลอด", removed: true, items: [] };
    const d = save(seed, { products: JSON.stringify([box, tube]) });
    expect(() =>
      save(d, {
        products: JSON.stringify([box, tube, { id: "p2", name: "หลอด" }]),
      }),
    ).toThrow("(ลบไว้ กู้คืนได้)");
    expect(() =>
      save(d, {
        products: JSON.stringify([{ ...box, name: "หลอด" }, tube]),
      }),
    ).toThrow("รายการสินค้า: 「หลอด」มีรายการนี้อยู่แล้ว");
    // A material, against a deleted one, in any case.
    const [first, ...rest] = materialList(seed);
    expect(() =>
      save(seed, {
        materialList: JSON.stringify([
          { ...first, removed: "1" },
          ...rest,
          { id: "m-new", name: first.name.toUpperCase() },
        ]),
      }),
    ).toThrow("มีรายการนี้อยู่แล้ว");
  });

  it("a list that already holds a name twice still saves; restoring the deleted twin does not", () => {
    const old: Database = {
      ...seed,
      config: {
        ...seed.config,
        salesChannels: JSON.stringify([
          { key: "lineMan", name: "LINE MAN", gp: "10" },
          { key: "sales.a", name: "Grab", gp: "30" },
          { key: "sales.b", name: "Grab", gp: "30", removed: "1" },
        ]),
      },
    };
    const renamed = save(old, {
      salesChannels: JSON.stringify([
        { key: "lineMan", name: "LINE MAN (ใหม่)", gp: "10" },
        { key: "sales.a", name: "Grab", gp: "30" },
        { key: "sales.b", name: "Grab", gp: "30", removed: "1" },
      ]),
    });
    expect(salesChannels(renamed.config)[0].name).toBe("LINE MAN (ใหม่)");
    expect(() =>
      restoreConfigRow(old, owner, "salesChannels", "sales.b", day),
    ).toThrow("ช่องทางขาย: 「Grab」มีรายการนี้อยู่แล้ว");
  });
});
