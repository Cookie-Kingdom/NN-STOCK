import { filled } from "../fixtures/ledger";
import { describe, expect, it, vi } from "vitest";
import { accountById } from "@/lib/accounts";
import { fields } from "@/lib/forms";
import {
  ingredientList,
  materialList,
  mutate,
  seed,
  skuCatalogue,
  skuName,
  ledgerRows,
  entries,
  removeSku,
  purgeSku,
  type Database,
} from "@/lib/store";
import { nextSku } from "@/lib/store/ledger";
import { editDiff } from "@/components/organisms/shared/noteText";
import {
  newProduct,
  productDrafts,
  productInput,
} from "@/components/organisms/owner/ProductDialog";

// ProductDialog reads the cache for a new product's code.
vi.mock("@/lib/persistence", () => ({ latestDatabase: () => seed }));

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
    ).toThrow("หน้าตั้งค่า");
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
      code: "MAT-0040",
      name: "ของเดิม",
      unit: "ชิ้น",
    });
  });

  it("keeps an asset's code when a note of it is edited after a rename", () => {
    let db = saveSku(seed, "ชื่อเดิม");
    const code = skuCatalogue(db).find((row) => row.name === "ชื่อเดิม")!.sku;
    db = mutate(
      db,
      owner,
      "expense",
      filled("expense", {
        item: "ชื่อเดิม",
        itemType: "สินทรัพย์",
        amount: "100",
      }),
      "",
      day,
    );
    const id = db.entries.at(-1)!.id;
    db = mutate(
      db,
      owner,
      "config",
      { skuNames: JSON.stringify([{ sku: code, name: "ชื่อปัจจุบัน" }]) },
      "",
      day,
    );
    const saved = mutate(
      db,
      owner,
      "entryEdit",
      {
        targetId: id,
        values: JSON.stringify({ item: "ชื่อปัจจุบัน", amount: "110" }),
      },
      "",
      day,
    );
    expect(entries(saved, "expense")[0].values).toMatchObject({
      sku: code,
      item: "ชื่อปัจจุบัน",
      amount: "110",
    });
    expect(() =>
      mutate(
        db,
        owner,
        "entryEdit",
        { targetId: id, values: JSON.stringify({ item: "ชื่อใหม่" }) },
        "",
        day,
      ),
    ).toThrow();
  });

  it("an old note's code of no list shows the typed name with no code, and an edit drops it", () => {
    const db = structuredClone(seed);
    db.entries.push({
      id: "legacy",
      kind: "expense",
      role: "owner",
      branch: "",
      lotId: "",
      date: day,
      at: `${day}T00:00:00Z`,
      values: filled("expense", {
        item: "ชื่อเก่า",
        sku: "SKU-0040",
        itemType: "อื่นๆ",
        amount: "100",
      }),
    });
    expect(skuName(db, "SKU-0040", "ชื่อเก่า")).toBe("ชื่อเก่า");
    expect(ledgerRows(db).find((row) => row.id === "legacy")).toMatchObject({
      item: "ชื่อเก่า",
      sku: "",
    });
    const edited = mutate(
      db,
      owner,
      "entryEdit",
      { targetId: "legacy", values: JSON.stringify({ amount: "110" }) },
      "",
      day,
    );
    expect(entries(edited, "expense")[0].values.sku).toBe("");
    // The edit's before → after does not show the dropped code.
    const change = edited.entries.at(-1)!;
    expect(change.kind).toBe("entryEdit");
    const labels = editDiff(edited, change, owner).map(([label]) => label);
    expect(labels).toContain("ยอดจ่าย");
    expect(labels).not.toContain("รหัส");
  });

  it("a new expense of a typed item saves no code and issues none", () => {
    const db = mutate(
      seed,
      owner,
      "expense",
      filled("expense", { item: "ค่าน้ำมัน", itemType: "อื่นๆ", amount: "50" }),
      "",
      day,
    );
    expect(db.entries.at(-1)!.values.sku).toBe("");
    expect(skuCatalogue(db)).toEqual(skuCatalogue(seed));
    expect(nextSku(db)).toBe(nextSku(seed));
  });

  it("a new material takes the next MAT- code, never an asset's", () => {
    const db = saveSku(seed, "เครื่องชั่ง");
    const saved = mutate(
      db,
      owner,
      "config",
      {
        materialList: JSON.stringify([
          ...materialList(db),
          { id: "new-material", name: "ถุงใหม่", unit: "ชิ้น" },
        ]),
      },
      "",
      day,
    );
    expect(materialList(saved).at(-1)!.code).toBe(nextSku(db, "MAT"));
    expect(() =>
      mutate(
        db,
        owner,
        "config",
        {
          materialList: JSON.stringify([
            ...materialList(db),
            { id: "same-name", name: "เครื่องชั่ง", unit: "ชิ้น" },
          ]),
        },
        "",
        day,
      ),
    ).toThrow("มีรายการนี้อยู่แล้ว");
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
    // An old code of no list is not shown.
    expect(field.options).toContainEqual({
      value: "ชื่อเก่า",
      label: "ชื่อเก่า",
      hint: "รายการเดิม",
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

  it("purges an unused asset", () => {
    const db = saveSku(seed, "อุปกรณ์ใหม่");
    const sku = skuCatalogue(db).find((row) => row.name === "อุปกรณ์ใหม่")!.sku;
    const removed = removeSku(db, owner, sku, true, day);
    expect(
      skuCatalogue(purgeSku(removed, owner, sku, day)).some(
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

// Menu & Recipe 2026-12-13: Settings' product popup saves the whole list, so a menu's หมวด, its
// projects and its ฿ / % other cost go through it untouched.
describe("a menu saved again from Settings", () => {
  it("keeps the หมวด, the projects and the % other cost", () => {
    const delivery = "Nerdnuea x LINE MAN";
    const menu = mutate(
      seed,
      owner,
      "config",
      {
        products: JSON.stringify([
          { id: "box", name: "กล่องมาตรฐาน", items: [] },
          {
            id: "p1",
            name: "ซี่โครง",
            category: "ข้าวกล่อง",
            projects: [delivery],
            items: [{ id: "meat", qty: "150" }],
          },
        ]),
        productMoney: JSON.stringify([
          {
            id: "p1",
            cost: "10",
            otherMode: "pct",
            prices: { lineMan: "200", "sales.grab": "250" },
          },
        ]),
      },
      "",
      day,
    );
    const draft = productDrafts(menu).find((p) => p.id === "p1")!;
    expect(draft).toMatchObject({
      category: "ข้าวกล่อง",
      projects: [delivery],
      otherMode: "pct",
    });
    const renamed = mutate(
      menu,
      owner,
      "config",
      productInput(menu, { ...draft, name: "ซี่โครงรมควัน" }),
      "",
      day,
    );
    const p1 = productDrafts(renamed).find((p) => p.id === "p1")!;
    expect(p1).toMatchObject({
      name: "ซี่โครงรมควัน",
      code: draft.code,
      category: "ข้าวกล่อง",
      projects: [delivery],
      otherMode: "pct",
    });
    // A product Settings adds is of no project: the menu rules do not apply to it.
    expect(newProduct().projects).toBeNull();
  });
});
