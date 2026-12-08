import { describe, expect, it, vi } from "vitest";
import { addItemInput } from "@/components/organisms/owner/AddItemDialog";
import { sampleData } from "@/lib/store/demo";
import { stockTypes } from "@/lib/store/derived";
import {
  inventoryItems,
  itemBalances,
  roundUpQty,
  unitCost,
  usageBetween,
} from "@/lib/store/ledger";
import {
  branchItem,
  branches,
  centralMeatStock,
  centralPlace,
  dailyUse,
  inventoryOverview,
  lotInfo,
  minLevel,
  mutate,
  needRefill,
  shipments,
  stockCard,
  stockMinimumKey,
  stockMinimums,
  usageSummary,
  adjustStock,
  meatTypes,
  ingredientList,
  type Values,
  seed,
  type Database,
  type InventoryGroup,
} from "@/lib/store";

// AddItemDialog's module reads the saved database; addItemInput is given it.
vi.mock("@/lib/persistence", () => ({ latestDatabase: () => null }));

const owner = { role: "owner" as const };
const today = "2026-12-07";
const [saladaeng, minburi] = branches;
const ago = (days: number) =>
  new Date(Date.parse(today) - days * 86400000).toISOString().slice(0, 10);
/** The sample with a box that takes one กล่องบรรจุ (m1) and one ซองเนื้อ (m2). */
const withRecipe = (db: Database) =>
  mutate(
    db,
    owner,
    "config",
    {
      products: JSON.stringify([
        {
          id: "box",
          name: "กล่องมาตรฐาน",
          items: [
            { id: "m1", qty: "1" },
            { id: "m2", qty: "1" },
          ],
        },
      ]),
    },
    "",
    today,
  );
/** The sample's boxes of a day (demo.ts), 0 the day มีนบุรี was closed. */
const boxes = (d: number, bi: number) =>
  bi === 1 && d === 2 ? 0 : 20 + ((d * 37 + bi * 11) % 16);

describe("stock minimums", () => {
  it("reads the setting, {} when missing or unreadable", () => {
    expect(stockMinimums({})).toEqual({});
    expect(stockMinimums({ stockMinimums: "nope" })).toEqual({});
    expect(stockMinimums({ stockMinimums: '{"central|m1":"12.5"}' })).toEqual({
      "central|m1": 12.5,
    });
  });

  it("mutate refuses a bad place, a negative or a non-number", () => {
    const db = sampleData(today);
    const save = (value: unknown) =>
      mutate(
        db,
        owner,
        "config",
        { stockMinimums: JSON.stringify(value) },
        "",
        today,
      );
    expect(() => save({ "foodiva|m1": "1" })).toThrow("ขั้นต่ำสต็อก");
    expect(() => save({ "central|": "1" })).toThrow("ขั้นต่ำสต็อก");
    expect(() => save({ "central|m1": "-1" })).toThrow("ขั้นต่ำสต็อก");
    expect(() => save({ "central|m1": "x" })).toThrow("ขั้นต่ำสต็อก");
    expect(() => save([])).toThrow("ขั้นต่ำสต็อก");
    expect(() =>
      mutate(db, owner, "config", { stockMinimums: "{" }, "", today),
    ).toThrow("ขั้นต่ำสต็อก");
    const saved = save({ [stockMinimumKey(minburi, "m2")]: "0" });
    expect(stockMinimums(saved.config)).toMatchObject({ [`${minburi}|m2`]: 0 });
  });
});

describe("daily use, minimum and refill", () => {
  const db = withRecipe(sampleData(today));

  it("a branch's use is its last 14 days of boxes over 14; the centre's both", () => {
    // ศาลาแดง also gave 6 boxes away 3 days ago.
    const sold = (bi: number) =>
      Array.from({ length: 14 }, (_, i) => boxes(i + 1, bi)).reduce(
        (a, b) => a + b,
      );
    const sala = (sold(0) + 6) / 14;
    const min = sold(1) / 14;
    expect(dailyUse(db, saladaeng, "m1", today)).toBeCloseTo(sala);
    expect(dailyUse(db, minburi, "m1", today)).toBeCloseTo(min);
    expect(dailyUse(db, centralPlace, "m1", today)).toBeCloseTo(sala + min);
    // Nothing in the recipe, and no sale before the first.
    expect(dailyUse(db, saladaeng, "m4", today)).toBe(0);
    expect(dailyUse(db, saladaeng, "m1", ago(35))).toBe(0);
    // Two days after the first sale: over 2 days, not 14.
    expect(dailyUse(db, saladaeng, "m1", ago(33))).toBeCloseTo(
      (boxes(35, 0) + boxes(34, 0)) / 2,
    );
  });

  it("defaults the minimum to 2 days at a branch and 5 at the centre, rounded up", () => {
    const use = dailyUse(db, saladaeng, "m2", today);
    expect(minLevel(db, saladaeng, "m2", today)).toEqual({
      min: Math.ceil(use * 2),
      custom: false,
    });
    const central = dailyUse(db, centralPlace, "m2", today);
    expect(minLevel(db, centralPlace, "m2", today).min).toBe(
      Math.ceil(central * 5),
    );
    // The sample's own minimum wins.
    expect(minLevel(db, centralPlace, "m1", today)).toEqual({
      min: 500,
      custom: true,
    });
    expect(roundUpQty(1.21, "กก.")).toBe(1.3);
    expect(roundUpQty(1.21)).toBe(1.3);
    expect(roundUpQty(1.21, "ชิ้น")).toBe(2);
    expect(roundUpQty(3, "ชิ้น")).toBe(3);
    expect(Object.is(roundUpQty(0), 0)).toBe(true);
    expect(Object.is(roundUpQty(-0.5, "ชิ้น"), 0)).toBe(true);
  });

  it("marks out and low, the days left and what to refill", () => {
    const rows = inventoryOverview(db, today);
    const at = (id: string, place: string) =>
      rows
        .find((row) => row.item.id === id)!
        .places.find((p) => p.place === place)!;
    const m1 = at("m1", centralPlace);
    expect(m1).toMatchObject({ balance: 0, min: 500, status: "out" });
    expect(m1.refill).toBe(Math.max(500, Math.ceil(m1.dailyUse * 10)));
    const m2 = at("m2", saladaeng);
    expect(m2.balance).toBe(branchItem(db, saladaeng, "m2", today).remaining);
    expect(m2.daysLeft).toBeCloseTo(m2.balance / m2.dailyUse);
    expect(m2.refill).toBe(
      Math.max(0, Math.ceil(m2.dailyUse * 5 - m2.balance)),
    );
    // No minimum, no use, nothing there: no status.
    expect(at("m20", saladaeng).status).toBeNull();
    const refill = needRefill(rows);
    expect(
      refill.some((r) => r.item.id === "m1" && r.place === centralPlace),
    ).toBe(true);
    expect(refill.every((r) => r.status === "out" || r.status === "low")).toBe(
      true,
    );
  });

  it("refills up to the minimum when there is no use", () => {
    // The sample has no recipe: no use, but its own minimum of 500 at the centre.
    const plain = sampleData(today);
    const m1 = inventoryOverview(plain, today)
      .find((row) => row.item.id === "m1")!
      .places.find((p) => p.place === centralPlace)!;
    expect(m1).toMatchObject({
      dailyUse: 0,
      min: 500,
      balance: 0,
      status: "out",
      refill: 500,
    });
  });

  it("counts what is on its way to a branch as incoming, not at the branch", () => {
    // 300 ถุงสูญญากาศ sent to ศาลาแดง yesterday wait for its receipt.
    const bag = itemBalances(db, "demo-vacuum-bag", today);
    expect(bag.incoming[saladaeng]).toBe(300);
    expect(bag.inTransit).toBe(300);
    expect(bag.at[centralPlace]).toBe(700);
    expect(bag.at[saladaeng]).toBe(0);
  });
});

describe("stock card", () => {
  const db = sampleData(today);

  it("lists the centre's purchase and transfer out of a material", () => {
    const card = stockCard(db, "m4", centralPlace, today);
    expect(card.rows.map((r) => [r.date, r.type, r.qty, r.balance])).toEqual([
      [ago(12), stockTypes.buy, 2000, 2000],
      [ago(8), stockTypes.out, -500, 1500],
    ]);
    expect(card).toMatchObject({ opening: 0, balance: 1500 });
    expect(card.rows[0].entryId).toBeTruthy();
  });

  it("a count at the centre holds; the overview's balance is the card's", () => {
    const counted = adjustStock(
      db,
      owner,
      { sku: "MAT-0004", place: centralPlace, qty: "1200", note: "นับ" },
      ago(10),
    );
    const card = stockCard(counted, "m4", centralPlace, today);
    expect(card.rows.map((r) => [r.type, r.qty, r.balance])).toEqual([
      [stockTypes.buy, 2000, 2000],
      [stockTypes.set, -800, 1200],
      [stockTypes.out, -500, 700],
    ]);
    expect(itemBalances(counted, "m4", today).at[centralPlace]).toBe(700);
  });

  it("walks a branch's sheet to its balance today, waste on a line of its own", () => {
    const card = stockCard(db, "m4", saladaeng, today);
    expect(card.opening).toBe(0);
    expect(card.balance).toBe(branchItem(db, saladaeng, "m4", today).remaining);
    expect(card.rows.at(-1)!.balance).toBe(card.balance);
    expect(card.rows).toContainEqual(
      expect.objectContaining({
        date: ago(8),
        type: stockTypes.in,
        qty: 500,
        internal: true,
      }),
    );
    expect(card.rows).toContainEqual(
      expect.objectContaining({
        date: ago(4),
        type: stockTypes.waste,
        qty: -4,
        ref: "ถุงเปียกน้ำ",
      }),
    );
    expect(card.rows).toContainEqual(
      expect.objectContaining({
        date: ago(4),
        type: stockTypes.used,
        qty: -10,
      }),
    );
  });

  it("the shop as a whole leaves out the moves between its places", () => {
    const all = stockCard(db, "demo-vacuum-bag", "all", today);
    expect(all.rows.some((r) => r.internal)).toBe(false);
    expect(all.rows.map((r) => [r.type, r.qty])).toEqual([
      [stockTypes.buy, 1000],
    ]);
    // 700 at the centre and 300 on its way.
    expect(all).toMatchObject({ opening: 0, balance: 1000 });
    const central = stockCard(db, "demo-vacuum-bag", centralPlace, today);
    expect(central.rows.at(-1)).toMatchObject({
      type: stockTypes.transit,
      qty: -300,
      balance: 700,
    });
  });

  it("the centre's meat comes back smoked and leaves to the branches", () => {
    const card = stockCard(db, "meat", centralPlace, today);
    expect(card.balance).toBeCloseTo(centralMeatStock(db, "meat"));
    expect(card.opening).toBeCloseTo(0);
    expect(card.rows[0]).toMatchObject({ type: stockTypes.smoked, qty: 104 });
    expect(
      card.rows.filter((r) => r.type === stockTypes.out).map((r) => r.qty),
    ).toEqual([-40, -30, -20]);
  });

  it("the centre's meat card ends on centralMeatStock beside a lotless receipt and an old lot", () => {
    const day = "2026-09-09";
    const cooked = "meat-cooked";
    const smoke = (d: Database, kg: string) => {
      d = mutate(d, owner, "purchase", { orderedKg: kg, price: "10" }, "", day);
      const po = d.entries.at(-1)!.lotId;
      d = mutate(
        d,
        owner,
        "smokeOrder",
        { rawKg: kg, outputMeatType: cooked },
        "",
        day,
      );
      const so = d.entries.at(-1)!.lotId;
      d = mutate(
        d,
        owner,
        "dispatch",
        { poLines: JSON.stringify([{ poLotId: po, kg }]), dispatchKg: kg },
        so,
        day,
      );
      const dispatchId = d.entries.at(-1)!.id;
      return {
        d: mutate(d, owner, "smoked", { dispatchId, smokedKg: "60" }, so, day),
        so,
      };
    };
    const branch = { role: "branch" as const, branch: saladaeng };
    const old = smoke(seed, "100");
    const kept = smoke(old.d, "100");
    let d = mutate(kept.d, branch, "receive", { kg: "10" }, kept.so, day);
    // A receipt with no PO รมควัน: the branch's own, never the centre's.
    d = mutate(d, branch, "receive", { meatType: cooked, kg: "5" }, "", day);
    d = mutate(
      d,
      owner,
      "meatStock",
      { meatType: cooked, qty: "8", note: "นับ" },
      "",
      day,
    );
    // The first PO รมควัน carried over from the old workbook: it holds no stock.
    d = {
      ...d,
      lots: d.lots.map((lot) =>
        lot.id === old.so ? { ...lot, old: true as const } : lot,
      ),
    };
    // The shop as a whole: the lotless receipt is the branch's own, so it is listed.
    const all = stockCard(d, cooked, "all", day);
    expect(all.opening).toBe(0);
    expect(all.rows).toContainEqual(
      expect.objectContaining({
        place: saladaeng,
        type: stockTypes.in,
        qty: 5,
      }),
    );
    expect(all.rows.at(-1)!.balance).toBe(all.balance);
    const card = stockCard(d, cooked, centralPlace, day);
    expect(centralMeatStock(d, cooked)).toBe(58);
    expect(card).toMatchObject({ opening: 0, balance: 58 });
    expect(card.rows.map((r) => [r.type, r.qty, r.balance])).toEqual([
      [stockTypes.smoked, 60, 60],
      [stockTypes.out, -10, 50],
      [stockTypes.meatAdjust, 8, 58],
    ]);
  });

  it("every label avoids the bare word วัสดุ", () => {
    for (const label of Object.values(stockTypes))
      expect(label.replace("วัสดุบรรจุภัณฑ์", "")).not.toContain("วัสดุ");
  });
});

describe("usage between counts", () => {
  const db = withRecipe(sampleData(today));

  it("works out the actual use against the recipe between the two latest counts", () => {
    const usage = usageBetween(db, saladaeng, "m2")!;
    // Boxes sold after the first count up to the second, and the 6 given away 3 days ago.
    const theoretical =
      Array.from({ length: 6 }, (_, i) => boxes(i + 1, 0)).reduce(
        (a, b) => a + b,
      ) + 6;
    expect(usage).toMatchObject({
      d1: ago(7),
      d2: ago(1),
      open: 816,
      inQty: 0,
      outQty: 0,
      close: 630,
      actual: 186,
      theoretical,
      waste: 0,
      diff: 186 - theoretical,
    });
    expect(usage.pct).toBeCloseTo(((186 - theoretical) / theoretical) * 100);
    // No purchase of ซองเนื้อ: no cost.
    expect(usage).toMatchObject({ unitCost: null, value: null });
  });

  it("is null at the centre and with fewer than two counts", () => {
    expect(usageBetween(db, centralPlace, "m2")).toBeNull();
    expect(usageBetween(db, saladaeng, "m1")).toBeNull();
  });

  it("sums a branch's items", () => {
    const summary = usageSummary(db, minburi);
    expect(summary.rows.map((r) => r.item.id).sort()).toEqual([
      "ing-chili",
      "m1",
      "m2",
    ]);
    expect(summary).toMatchObject({ from: ago(7), to: ago(1), meatPct: null });
  });
});

describe("unit cost", () => {
  const db = sampleData(today);

  it("is the latest purchase price, the PO รมควัน's cost a kg, or null", () => {
    // 3,200 for 1,000 bags.
    expect(unitCost(db, "demo-vacuum-bag")).toBeCloseTo(3.2);
    expect(unitCost(db, "m4")).toBeCloseTo(3.5);
    expect(unitCost(db, "m20")).toBeNull();
    const cost = shipments(db)
      .map((lot) => lotInfo(db, lot.id).costPerKg)
      .findLast((c) => c !== null);
    expect(unitCost(db, "meat")).toBe(cost);
  });

  it("lists raw meat, cooked meat, ingredients and materials, in that order", () => {
    const cooked = mutate(
      db,
      owner,
      "config",
      addItemInput(db, "cooked", "อกไก่รมควัน", "กก."),
      "",
      today,
    );
    const groups = new Set(inventoryItems(cooked).map((item) => item.group));
    expect([...groups]).toEqual(["meat", "cooked", "ingredient", "material"]);
  });

  it("gives a balance below zero with no minimum or use the status หมด", () => {
    const m20 = inventoryItems(db).find((i) => i.id === "m20")!;
    // Sent out of the central warehouse with nothing there.
    const sent = mutate(
      db,
      owner,
      "transfer",
      { item: m20.name, from: centralPlace, to: saladaeng, qty: "3" },
      "",
      today,
    );
    const p = inventoryOverview(sent, today)
      .find((row) => row.item.id === "m20")!
      .places.find((x) => x.place === centralPlace)!;
    expect(p).toMatchObject({ balance: -3, min: 0, status: "out" });
  });

  it("adds an item from Inventory as the Product page does", () => {
    const add = (group: InventoryGroup, name: string, unit = "ชิ้น") =>
      mutate(
        db,
        owner,
        "config",
        addItemInput(db, group, name, unit),
        "",
        today,
      );
    // A kind of meat shows the unit it was added with.
    const cooked = inventoryItems(add("cooked", "อกไก่รมควัน", "แพ็ก")).find(
      (i) => i.name === "อกไก่รมควัน",
    )!;
    expect(cooked.group).toBe("cooked");
    expect(cooked.unit).toBe("แพ็ก");
    const raw = add("meat", "อกไก่สด", "กก.");
    expect(inventoryItems(raw).find((i) => i.name === "อกไก่สด")).toMatchObject(
      { group: "meat", unit: "กก." },
    );
    expect(
      meatTypes(raw.config).find((t) => t.name === "อกไก่สด")?.code,
    ).toMatch(/^RM-/);
    expect(
      inventoryItems(add("ingredient", "ผงปาปริก้าทดสอบ", "ถุง")).find(
        (i) => i.name === "ผงปาปริก้าทดสอบ",
      ),
    ).toMatchObject({ group: "ingredient", unit: "ถุง", code: /^ING-/ });
    expect(
      inventoryItems(add("material", "ถุงซิปใหม่")).find(
        (i) => i.name === "ถุงซิปใหม่",
      ),
    ).toMatchObject({ group: "material", unit: "ชิ้น", code: /^MAT-/ });
    // A new row of any of the three lists names its unit.
    for (const group of ["meat", "ingredient", "material"] as const)
      expect(() => add(group, "ไม่มีหน่วย", " ")).toThrow(
        "ยังไม่ได้ใส่หน่วยนับ",
      );
    // A row that has a unit cannot have it cleared.
    const ingredient = add("ingredient", "ผงปาปริก้าทดสอบ", "ถุง");
    const cleared = (key: "ingredientList" | "meatTypes", rows: Values[]) =>
      mutate(
        ingredient,
        owner,
        "config",
        { [key]: JSON.stringify(rows.map((row) => ({ ...row, unit: "" }))) },
        "",
        today,
      );
    expect(() =>
      cleared("ingredientList", ingredientList(ingredient.config)),
    ).toThrow("ยังไม่ได้ใส่หน่วยนับ");
    expect(() => cleared("meatTypes", meatTypes(ingredient.config))).toThrow(
      "ยังไม่ได้ใส่หน่วยนับ",
    );
    const taken = inventoryItems(db).find((i) => i.group === "material")!;
    expect(() => add("material", taken.name)).toThrow("มีรายการนี้อยู่แล้ว");
  });
});
