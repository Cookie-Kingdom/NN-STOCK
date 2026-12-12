import { describe, expect, it } from "vitest";
import { accountById } from "@/lib/accounts";
import { sampleData } from "@/lib/store/demo";
import { inventoryItems, unitCost } from "@/lib/store/ledger";
import {
  channelMargin,
  mutate,
  productChannels,
  productMoney,
  productSales,
  salesChannels,
  recipeCost,
  soldPieces,
} from "@/lib/store";

const db = sampleData("2026-12-07");

describe("Menu & Recipe cost", () => {
  it("costs meat by the gram at its cost per kg and names a row with no cost", () => {
    const meat = unitCost(db, "meat")!;
    expect(meat).toBeGreaterThan(0);
    const m20 = inventoryItems(db).find((i) => i.id === "m20")!;
    expect(unitCost(db, m20.id)).toBeNull();
    const cost = recipeCost(
      db,
      [
        { id: "meat", qty: 150 },
        { id: m20.id, qty: 2 },
      ],
      5,
    );
    expect(cost.rows[0].rowCost).toBeCloseTo(0.15 * meat);
    expect(cost.rows[1].rowCost).toBeNull();
    expect(cost.food).toBeCloseTo(0.15 * meat);
    expect(cost.total).toBeCloseTo(0.15 * meat + 5);
    expect(cost.missing).toEqual([m20.name]);
    expect(cost.incomplete).toBe(true);
    // A row with no quantity yet is not missing.
    expect(recipeCost(db, [{ id: m20.id, qty: 0 }], 0).missing).toEqual([]);
    expect(recipeCost(db, [{ id: "meat", qty: 150 }], 5).incomplete).toBe(
      false,
    );
    // No recipe yet, only the other cost (T03): the cost is not whole.
    expect(recipeCost(db, [], 25)).toMatchObject({
      total: 25,
      missing: [],
      incomplete: true,
    });
  });

  it("leaves a channel's price less its GP, and the profit over the cost", () => {
    expect(channelMargin(100, 30, 40)).toEqual({ gp: 30, net: 70, margin: 30 });
    expect(channelMargin(100, 30, 80).margin).toBe(-10);
  });

  it("counts the pieces sold of each product in every sale", () => {
    const sold = soldPieces(db);
    const sales = productSales(db, "0000-01-01", "9999-12-31", () => null);
    expect(sales.length).toBeGreaterThan(0);
    for (const p of sales) expect(sold.get(p.id)).toBe(p.qty);
  });

  it("works a product out on the sales channels it chose, every one while it never chose", () => {
    const owner = accountById("owner")!;
    const list = salesChannels(db.config);
    expect(productMoney(db.config, "box").channels).toBeNull();
    expect(productChannels(list, null)).toEqual(list);
    const save = (channels: unknown) =>
      mutate(
        db,
        owner,
        "config",
        {
          productMoney: JSON.stringify([{ id: "box", price: "350", channels }]),
        },
        "",
        "2026-12-07",
      );
    const next = save([list[0].key]);
    const chosen = productMoney(next.config, "box").channels;
    expect(chosen).toEqual([list[0].key]);
    expect(productChannels(list, chosen)).toEqual([list[0]]);
    expect(productChannels(list, [])).toEqual([]);
    // A channel not in Settings, or one twice, is refused.
    expect(() => save(["sales.nope"])).toThrow(/ช่องทางขาย/);
    expect(() => save([list[0].key, list[0].key])).toThrow(/ช่องทางขาย/);
    expect(() => save("lineMan")).toThrow(/ช่องทางขาย/);
  });
});
