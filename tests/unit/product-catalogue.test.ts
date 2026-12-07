import { filled } from "../fixtures/ledger";
import { describe, expect, it } from "vitest";
import { accountById } from "@/lib/accounts";
import { fields } from "@/lib/forms";
import {
  ingredientList,
  materialList,
  mutate,
  seed,
  skuCatalogue,
  entries,
  removeSku,
  purgeSku,
  type Database,
} from "@/lib/store";
import { nextSku } from "@/lib/store/ledger";

const owner = accountById("owner")!;
const branch = accountById("saladaeng")!;
const day = "2026-12-01";
const saveSku = (db: Database, name: string) =>
  mutate(
    db,
    owner,
    "config",
    {
      skuNames: JSON.stringify([
        ...skuCatalogue(db).filter((row) => !row.material && !row.ingredient),
        { sku: "", name },
      ]),
    },
    "",
    day,
  );

describe("Product-only catalogue creation", () => {
  it("creates standalone SKUs in Product and uses their existing code in Accounting", () => {
    const expected = nextSku(seed);
    const db = saveSku(seed, "กระดาษ A4");
    expect(skuCatalogue(db)).toContainEqual({
      sku: expected,
      name: "กระดาษ A4",
      material: false,
    });
    expect(nextSku(db)).not.toBe(expected);
    const saved = mutate(
      db,
      owner,
      "expense",
      filled("expense", { item: "กระดาษ A4", itemType: "สินทรัพย์" }),
      "",
      day,
    );
    expect(saved.entries.at(-1)?.values.sku).toBe(expected);
    expect(saved.config.skuNames).toBe(db.config.skuNames);
  });

  it.each(["วัสดุบรรจุภัณฑ์", "วัตถุดิบ", "สินทรัพย์"])(
    "refuses a new Accounting item of type %s without creating a list row",
    (itemType) => {
      const db = structuredClone(seed);
      const before = structuredClone(db);
      expect(() =>
        mutate(
          db,
          owner,
          "expense",
          filled("expense", { item: "ชื่อใหม่", itemType }),
          "",
          day,
        ),
      ).toThrow();
      expect(db).toEqual(before);
      expect(materialList(db)).toEqual(materialList(before));
      expect(ingredientList(db.config)).toEqual(ingredientList(before.config));
    },
  );

  it("refuses stockItem saves from branches while still reading old rows", () => {
    expect(() =>
      mutate(
        seed,
        branch,
        "stockItem",
        { name: "ของใหม่", unit: "ชิ้น" },
        "",
        day,
      ),
    ).toThrow("Product");
    const db = structuredClone(seed);
    db.entries.push({
      id: "old-item",
      kind: "stockItem",
      role: "branch",
      branch: branch.branch!,
      lotId: "",
      date: day,
      at: `${day}T00:00:00Z`,
      values: {
        id: "old-material",
        sku: "MAT-0040",
        name: "ของเดิม",
        unit: "ชิ้น",
      },
    });
    expect(materialList(db)).toContainEqual({
      id: "old-material",
      sku: "MAT-0040",
      name: "ของเดิม",
      unit: "ชิ้น",
    });
  });

  it("preserves the SKU when editing a legacy note after its item was renamed", () => {
    let db = structuredClone(seed);
    db.entries.push({
      id: "legacy",
      kind: "expense",
      role: "owner",
      branch: "",
      lotId: "",
      date: day,
      at: `${day}T00:00:00Z`,
      values: filled("expense", {
        item: "ชื่อเดิม",
        sku: "ITM-0040",
        itemType: "สินทรัพย์",
        amount: "100",
      }),
    });
    db = mutate(
      db,
      owner,
      "config",
      {
        skuNames: JSON.stringify([
          { sku: "ITM-0040", name: "ชื่อปัจจุบัน", removed: "1" },
        ]),
      },
      "",
      day,
    );
    const saved = mutate(
      db,
      owner,
      "entryEdit",
      {
        targetId: "legacy",
        values: JSON.stringify({ item: "ชื่อปัจจุบัน", amount: "110" }),
      },
      "",
      day,
    );
    expect(entries(saved, "expense")[0].values).toMatchObject({
      sku: "ITM-0040",
      item: "ชื่อปัจจุบัน",
      amount: "110",
    });
    expect(() =>
      mutate(
        db,
        owner,
        "entryEdit",
        { targetId: "legacy", values: JSON.stringify({ item: "ชื่อใหม่" }) },
        "",
        day,
      ),
    ).toThrow();
  });

  it("keeps Accounting item choices strict and includes an unchanged legacy item", () => {
    const field = fields("expense", seed, owner, "", {
      item: "ชื่อเก่า",
      sku: "ITM-0040",
      itemType: "สินทรัพย์",
    }).find(
      (row) => row.key === "item" && row.when?.({ itemType: "สินทรัพย์" }),
    )!;
    expect(field.type).toBe("select");
    expect(field.options).toContainEqual({
      value: "ชื่อเก่า",
      label: "ชื่อเก่า",
      hint: "ITM-0040",
    });
  });

  it("refuses blank or duplicate names and arbitrary new SKU codes", () => {
    expect(() => saveSku(seed, "")).toThrow();
    const db = saveSku(seed, "กระดาษ A4");
    expect(() => saveSku(db, " กระดาษ A4 ")).toThrow();
    expect(() =>
      mutate(
        seed,
        owner,
        "config",
        { skuNames: JSON.stringify([{ sku: "ITM-9999", name: "กำหนดเอง" }]) },
        "",
        day,
      ),
    ).toThrow();
  });

  it("offers ingredients separately and refuses changing a legacy SKU into an unregistered ingredient", () => {
    const db = saveSku(seed, "กระดาษ A4");
    const saved = mutate(
      db,
      owner,
      "expense",
      filled("expense", { item: "กระดาษ A4", itemType: "สินทรัพย์" }),
      "",
      day,
    );
    expect(() =>
      mutate(
        saved,
        owner,
        "entryEdit",
        {
          targetId: saved.entries.at(-1)!.id,
          values: JSON.stringify({ itemType: "วัตถุดิบ" }),
        },
        "",
        day,
      ),
    ).toThrow();
    const input = { itemType: "วัตถุดิบ" };
    const item = fields("expense", db, owner).find(
      (field) => field.key === "item" && (!field.when || field.when(input)),
    )!;
    expect(item.options?.some((row) => row.value === "กระดาษ A4")).toBe(false);
  });

  it("purges an unused standalone SKU and does not resurrect a SKU adopted as a material", () => {
    let db = saveSku(seed, "อุปกรณ์ใหม่");
    const sku = skuCatalogue(db).find((row) => row.name === "อุปกรณ์ใหม่")!.sku;
    const removed = removeSku(db, owner, sku, true, day);
    expect(
      skuCatalogue(purgeSku(removed, owner, sku, day)).some(
        (row) => row.sku === sku,
      ),
    ).toBe(false);
    db = mutate(
      db,
      owner,
      "config",
      {
        materialList: JSON.stringify([
          ...materialList(db),
          { id: "adopted", name: "อุปกรณ์ใหม่", unit: "ชิ้น" },
        ]),
      },
      "",
      day,
    );
    expect(JSON.parse(db.config.skuNames)).toEqual([]);
    db = removeSku(db, owner, sku, true, day);
    expect(
      skuCatalogue(purgeSku(db, owner, sku, day)).some(
        (row) => row.sku === sku,
      ),
    ).toBe(false);
  });

  it("allocates distinct codes when Product saves standalone SKUs and materials together", () => {
    const db = mutate(
      seed,
      owner,
      "config",
      {
        skuNames: JSON.stringify([{ sku: "", name: "Standalone" }]),
        materialList: JSON.stringify([
          ...materialList(seed),
          { id: "new-material", name: "Material", unit: "ชิ้น" },
        ]),
      },
      "",
      day,
    );
    const codes = skuCatalogue(db).map((row) => row.sku);
    expect(new Set(codes).size).toBe(codes.length);
    expect(codes).toHaveLength(skuCatalogue(seed).length + 2);
  });
});
