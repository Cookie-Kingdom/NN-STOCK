import { describe, expect, it, vi } from "vitest";
import { addItemInput } from "@/components/organisms/owner/AddItemDialog";
import { sampleData } from "@/lib/store/demo";
import { firstMaterial, receivedPo, withSeller } from "../fixtures/supply";
import { stockTypes } from "@/lib/store/derived";
import { inventoryItems, itemBalances, unitCost } from "@/lib/store/ledger";
import {
  branchItem,
  branches,
  centralMeatStock,
  centralPlace,
  entries,
  inventoryOverview,
  lotInfo,
  mutate,
  shipments,
  stockCard,
  stockSummary,
  adjustStock,
  confirmCount,
  meatTypes,
  meatTypeOf,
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
/** T10: every move still waiting for a branch's receipt, received whole on its own date (the
 *  Owner for the branch). */
const receiveAll = (db: Database): Database =>
  entries(db, "transfer")
    .filter(
      (e) =>
        e.values.receipt === "1" &&
        !entries(db, "transferReceive").some(
          (r) => r.values.transferId === e.id,
        ),
    )
    .reduce(
      (d, e) =>
        mutate(
          d,
          { role: "branch", branch: e.values.to, actor: "owner" },
          "transferReceive",
          { transferId: e.id, receiver: "ผู้รับ" },
          "",
          e.date,
        ),
      db,
    );
/** The sample with what it sent to the branches received. */
const sample = () => receiveAll(sampleData(today));
const ago = (days: number) =>
  new Date(Date.parse(today) - days * 86400000).toISOString().slice(0, 10);
describe("balances", () => {
  const db = sample();

  it("counts what was sent to a branch at the branch at once", () => {
    // 300 ถุงสูญญากาศ sent to ศาลาแดง yesterday.
    const bag = itemBalances(db, "demo-vacuum-bag", today);
    expect(bag.at[centralPlace]).toBe(700);
    expect(bag.at[saladaeng]).toBe(300);
  });
});

describe("stock card", () => {
  const db = sample();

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

  it("a confirmed count at the centre adds its difference on its day, a set balance after it holds (2026-12-13)", () => {
    let d = mutate(
      db,
      owner,
      "stockCount",
      {
        place: centralPlace,
        item: "m4",
        qty: "1400",
        reason: "อื่น ๆ",
        note: "ตก",
      },
      "",
      ago(10),
    );
    expect(d.entries.at(-1)!.values.before).toBe("2000");
    d = confirmCount(d, owner, d.entries.at(-1)!.id);
    const card = stockCard(d, "m4", centralPlace, today);
    expect(card.rows.map((r) => [r.type, r.qty, r.balance])).toEqual([
      [stockTypes.buy, 2000, 2000],
      [stockTypes.waste, -600, 1400],
      [stockTypes.out, -500, 900],
    ]);
    expect(
      inventoryOverview(d, today).find((r) => r.item.id === "m4")!.places[0]
        .balance,
    ).toBe(900);
  });

  it("walks a branch's moves to its balance today; a daily sheet adds no line (2026-12-13)", () => {
    const card = stockCard(db, "m4", saladaeng, today);
    expect(card.opening).toBe(0);
    expect(card.balance).toBe(branchItem(db, saladaeng, "m4", today).remaining);
    expect(card.rows.at(-1)!.balance).toBe(card.balance);
    expect(
      card.rows.some(
        (r) => r.type === stockTypes.waste || r.type === stockTypes.used,
      ),
    ).toBe(false);
  });

  it("the shop as a whole leaves out the moves between its places", () => {
    const all = stockCard(db, "demo-vacuum-bag", "all", today);
    expect(all.rows.some((r) => r.internal)).toBe(false);
    expect(all.rows.map((r) => [r.type, r.qty])).toEqual([
      [stockTypes.buy, 1000],
    ]);
    // 700 at the centre and 300 at ศาลาแดง.
    expect(all).toMatchObject({ opening: 0, balance: 1000 });
    const central = stockCard(db, "demo-vacuum-bag", centralPlace, today);
    expect(central.rows.at(-1)).toMatchObject({
      type: stockTypes.out,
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

describe("monthly summary", () => {
  const db = sample();
  const sum = (s: ReturnType<typeof stockSummary>) =>
    Object.values(s.buckets).reduce((a, b) => a + b.qty, s.opening);

  it("brings the month before forward and adds every bucket up to the close", () => {
    const nov = stockSummary(db, "m4", centralPlace, "2026-11", today);
    expect(nov).toMatchObject({ opening: 0, closing: 1500 });
    expect(nov.buckets.in.qty).toBe(2000);
    expect(nov.buckets.out.qty).toBe(-500);
    const dec = stockSummary(db, "m4", centralPlace, "2026-12", today);
    expect(dec).toMatchObject({ opening: 1500, closing: 1500 });
    for (const item of inventoryItems(db))
      for (const place of [...branches, centralPlace, "all"])
        for (const month of ["2026-11", "2026-12"]) {
          const s = stockSummary(db, item.id, place, month, today);
          expect(sum(s)).toBeCloseTo(s.closing);
        }
    // This month's close is the balance now.
    expect(stockSummary(db, "m4", saladaeng, "2026-12", today).closing).toBe(
      stockCard(db, "m4", saladaeng, today).balance,
    );
  });

  it("the shop as a whole leaves out the moves between its places", () => {
    // 300 sent from the centre to ศาลาแดง yesterday.
    const month = ago(1).slice(0, 7);
    const central = stockSummary(
      db,
      "demo-vacuum-bag",
      centralPlace,
      month,
      today,
    );
    expect(central.buckets.out.qty).toBe(-300);
    const all = stockSummary(db, "demo-vacuum-bag", "all", month, today);
    expect(all.buckets.out.lines).toEqual([]);
    expect(all.buckets.in.lines.some((l) => l.internal)).toBe(false);
    expect(all.closing).toBe(1000);
  });

  it("counts an adjustment in or out by its sign: out at the centre, used at a branch", () => {
    const month = today.slice(0, 7);
    const setTo = (place: string, n: number) =>
      stockSummary(
        adjustStock(
          db,
          owner,
          { sku: "MAT-0004", place, qty: String(n), note: "นับ" },
          today,
        ),
        "m4",
        place,
        month,
        today,
      );
    const set = (s: ReturnType<typeof stockSummary>) =>
      Object.entries(s.buckets).flatMap(([b, { lines }]) =>
        lines.filter((l) => l.type === stockTypes.set).map((l) => [b, l.qty]),
      );
    // The centre holds 1,500.
    expect(set(setTo(centralPlace, 1600))).toEqual([["in", 100]]);
    expect(set(setTo(centralPlace, 1400))).toEqual([["out", -100]]);
    const held = stockCard(db, "m4", saladaeng, today).balance;
    expect(held).toBeGreaterThan(0);
    expect(set(setTo(saladaeng, held + 5))).toEqual([["in", 5]]);
    const down = setTo(saladaeng, 0);
    expect(set(down)).toEqual([["used", -held]]);
    expect(sum(down)).toBeCloseTo(down.closing);
    expect(down.closing).toBe(0);
  });
});

describe("unit cost", () => {
  const db = sample();

  it("is a moving average over the purchases; one after the stock ran out restarts it", () => {
    const m20 = inventoryItems(db).find((i) => i.id === "m20")!;
    expect(unitCost(db, "m20")).toBeNull();
    const buy = (d: Database, qty: number, amount: number, date: string) =>
      mutate(
        d,
        owner,
        "expense",
        {
          source: "transfer",
          itemType: "วัสดุบรรจุภัณฑ์",
          item: m20.name,
          purpose: "project",
          project: "Nerdnuea x LINE MAN",
          qty: String(qty),
          amount: String(amount),
          warehouse: centralPlace,
        },
        "",
        date,
      );
    // 100 at 10, then 100 at 20 with the first 100 still held: (1,000 + 2,000) ÷ 200.
    let d = buy(db, 100, 1000, ago(10));
    expect(unitCost(d, "m20")).toBeCloseTo(10);
    d = buy(d, 100, 2000, ago(8));
    expect(unitCost(d, "m20")).toBeCloseTo(15);
    // Two the same day: the second lays over the first.
    expect(
      unitCost(buy(buy(db, 100, 1000, ago(10)), 100, 2000, ago(10)), "m20"),
    ).toBeCloseTo(15);
    // A transfer out of the centre leaves it.
    d = receiveAll(
      mutate(
        d,
        owner,
        "transfer",
        { item: m20.name, from: centralPlace, to: saladaeng, qty: "50" },
        "",
        ago(7),
      ),
    );
    expect(unitCost(d, "m20")).toBeCloseTo(15);
    // Counted down to none everywhere, then 10 at 30: it restarts at 30.
    d = adjustStock(
      d,
      owner,
      { sku: m20.code, place: centralPlace, qty: "0", note: "นับ" },
      ago(6),
    );
    d = adjustStock(
      d,
      owner,
      { sku: m20.code, place: saladaeng, qty: "0", note: "นับ" },
      ago(6),
    );
    d = buy(d, 10, 300, ago(4));
    expect(unitCost(d, "m20")).toBeCloseTo(30);
    // The sample's meat: one PO รมควัน with a cost, laid over no PO เนื้อ.
    const costs = shipments(db)
      .map((lot) => lotInfo(db, lot.id).costPerKg)
      .filter((c) => c !== null);
    expect(costs).toHaveLength(1);
    expect(unitCost(db, "meat")).toBe(costs[0]);
  });

  it("lays a PO เนื้อ over the raw meat the seller still holds of the earlier ones", () => {
    const po = (d: Database, kg: number, price: number, date: string) =>
      mutate(
        d,
        owner,
        "purchase",
        { supplier: "Foodiva", orderedKg: String(kg), price: String(price) },
        "",
        date,
      );
    let d = po(seed, 100, 100, ago(10));
    const raw = meatTypeOf(d.lots[0]);
    expect(unitCost(d, raw)).toBeCloseTo(100);
    // The first 100 kg still at the seller: (10,000 + 20,000) ÷ 200.
    d = po(d, 100, 200, ago(5));
    expect(unitCost(d, raw)).toBeCloseTo(150);
    // 40 kg of the first sent to smoke: after the second buy it was still held then.
    const first = d.lots[0].id;
    const send = (date: string) => {
      let x = mutate(
        d,
        owner,
        "smokeOrder",
        { rawKg: "40", outputMeatType: "meat-cooked" },
        "",
        date,
      );
      const so = x.entries.at(-1)!.lotId;
      x = mutate(
        x,
        owner,
        "dispatch",
        {
          poLines: JSON.stringify([{ poLotId: first, kg: "40" }]),
          dispatchKg: "40",
        },
        so,
        date,
      );
      return unitCost(x, raw);
    };
    expect(send(ago(3))).toBeCloseTo(150);
    // Before it: 60 kg held, (6,000 + 20,000) ÷ 160.
    expect(send(ago(7))).toBeCloseTo(162.5);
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

  it("gives a place at zero or below the status หมด, above zero มีของ", () => {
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
    expect(p).toEqual({ place: centralPlace, balance: -3, status: "out" });
    const bag = inventoryOverview(db, today).find(
      (row) => row.item.id === "demo-vacuum-bag",
    )!;
    expect(bag.places.map((x) => [x.place, x.balance, x.status])).toEqual([
      [centralPlace, 700, "ok"],
      [saladaeng, 300, "ok"],
      [minburi, 0, "out"],
      // The seed's Paragon booth and the sample's Central World booth.
      ["pt-1", 0, "out"],
      ["pt-2", 0, "out"],
    ]);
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

describe("supply PO receipt (2026-12-13)", () => {
  it("brings the stock in at the PO's price and moves the average cost; voiding the receipt takes both back", () => {
    const base = withSeller(sampleData(today), "ร้านทดสอบ");
    const item = firstMaterial(base).id;
    const held = itemBalances(base, item, today).at[centralPlace];
    const cost = unitCost(base, item);
    const { db } = receivedPo(
      base,
      "ร้านทดสอบ",
      [{ item, qty: "1000", price: "99" }],
      "2026-12-01",
      "2026-12-02",
    );
    expect(itemBalances(db, item, today).at[centralPlace]).toBe(held + 1000);
    expect(unitCost(db, item)).not.toBe(cost);
    expect(unitCost(db, item)!).toBeGreaterThan(cost ?? 0);
    const undone = mutate(
      db,
      owner,
      "void",
      { targetId: db.entries.at(-1)!.id },
      "",
      today,
    );
    expect(itemBalances(undone, item, today).at[centralPlace]).toBe(held);
    expect(unitCost(undone, item)).toBe(cost);
  });
});
