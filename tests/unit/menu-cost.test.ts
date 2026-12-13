import { afterEach, describe, expect, it, vi } from "vitest";
import { pieceCost } from "@/components/organisms/owner/FeasibilityPage";
import { accountById } from "@/lib/accounts";
import { sampleData } from "@/lib/store/demo";
import { inventoryItems, unitCost } from "@/lib/store/ledger";
import {
  channelMargin,
  mutate,
  menuStats,
  pointMenus,
  productChannels,
  productMoney,
  products,
  projectChannels,
  recipePieceCost,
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
          // The sample's booth menus keep their prices: only the box's row changes.
          productMoney: JSON.stringify([
            ...JSON.parse(db.config.productMoney),
            { id: "box", price: "350", channels },
          ]),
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

// 2026-12-13 (mockup): a menu has a หมวด and the projects that sell it; its other cost may be a
// % of the food cost; a point offers it only when it names the point's project.
describe("Menu & Recipe per the mockup", () => {
  const owner = accountById("owner")!;
  const on = "2026-12-07";
  const delivery = "Nerdnuea x LINE MAN";
  const paragon = "Nerdnuea x Paragon";
  const box = { id: "box", name: "กล่องมาตรฐาน", items: [] };
  const menu = (extra: Record<string, unknown> = {}) => ({
    id: "p-rib",
    name: "ซี่โครงรมควัน",
    category: "ข้าวกล่อง",
    projects: [delivery],
    items: [{ id: "meat", qty: "150" }],
    ...extra,
  });
  const save = (
    rows: unknown[],
    money: unknown[],
    d = db,
    effectiveFrom?: string,
  ) =>
    mutate(
      d,
      owner,
      "config",
      {
        products: JSON.stringify([box, ...rows]),
        productMoney: JSON.stringify(money),
        ...(effectiveFrom && { effectiveFrom }),
      },
      "",
      on,
    );
  const priced = {
    id: "p-rib",
    cost: "10",
    prices: { lineMan: "200", "sales.grab": "250" },
    channels: ["lineMan", "sales.grab"],
  };

  it("lists the channels a project's points sell on", () => {
    expect(projectChannels(db.config, [delivery])).toEqual([
      "lineMan",
      "sales.grab",
    ]);
    expect(projectChannels(db.config, [paragon])).toEqual([
      "sales.cash",
      "sales.qr",
    ]);
    expect(projectChannels(db.config, [])).toEqual([]);
  });

  it("refuses a menu of projects without a หมวด, a recipe, a project or a price on every channel", () => {
    const next = save([menu()], [priced]);
    const rib = products(next.config).find((p) => p.id === "p-rib")!;
    expect(rib).toMatchObject({ category: "ข้าวกล่อง", projects: [delivery] });
    expect(() => save([menu({ category: " " })], [priced])).toThrow(/ใส่หมวด/);
    expect(() => save([menu({ items: [] })], [priced])).toThrow(
      /วัตถุดิบอย่างน้อย 1/,
    );
    expect(() => save([menu({ projects: [] })], [priced])).toThrow(
      /อย่างน้อย 1 โปรเจกต์/,
    );
    expect(() => save([menu({ projects: ["nope"] })], [priced])).toThrow(
      /ไม่พบโปรเจกต์/,
    );
    expect(() =>
      save([menu()], [{ ...priced, prices: { lineMan: "200" } }]),
    ).toThrow(/ยังไม่ได้ตั้งราคา Grab/);
    // A loss-making price is the page's to ask about: saved.
    expect(() =>
      save(
        [menu()],
        [{ ...priced, prices: { lineMan: "1", "sales.grab": "1" } }],
      ),
    ).not.toThrow();
    // A product of no project (saved before) keeps the old rules; an unchanged menu is not
    // checked again when another row is saved.
    const old = save(
      [menu(), { id: "p-old", name: "ของเก่า", items: [] }],
      [priced],
    );
    expect(products(old.config).find((p) => p.id === "p-old")!.projects).toBe(
      null,
    );
    // หยุดขาย alone is not a change: a menu short of a price (laid in by hand, as an older
    // payload might hold it) is saved off sale.
    const noGrab = [{ ...priced, prices: { lineMan: "200" } }];
    const short = {
      ...next,
      config: { ...next.config, productMoney: JSON.stringify(noGrab) },
    };
    expect(() => save([menu({ off: true })], noGrab, short)).not.toThrow();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("works the other cost out as a % of the food cost, dated as the cost is", () => {
    // Today is fixed: the % holds from the 10th, the readers read today's version.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-12T12:00:00+07:00"));
    const meat = unitCost(db, "meat")!;
    const pct = recipeCost(db, [{ id: "meat", qty: 100 }], 10, "pct");
    expect(pct.other).toBeCloseTo(0.1 * meat * 0.1);
    expect(pct.total).toBeCloseTo(0.1 * meat * 1.1);
    const first = save([menu()], [priced], db, "2026-01-01");
    expect(productMoney(first.config, "p-rib").otherMode).toBe("baht");
    const next = save(
      [menu()],
      [{ ...priced, otherMode: "pct" }],
      first,
      "2026-12-10",
    );
    // From the 10th the 10 is a %; before, still baht.
    expect(productMoney(next.config, "p-rib", "2026-12-09").otherMode).toBe(
      "baht",
    );
    expect(productMoney(next.config, "p-rib", "2026-12-10").otherMode).toBe(
      "pct",
    );
    const rib = products(next.config).find((p) => p.id === "p-rib")!;
    // Today (the 12th) it is 10% of the recipe: 150 g of meat; Overview, Cost Breakdown and
    // Feasibility cost it the same (`pieceCost`).
    expect(recipePieceCost(next, rib).other).toBeCloseTo(0.15 * meat * 0.1);
    expect(pieceCost(next, rib).total).toBeCloseTo(0.15 * meat * 1.1);
    // On the 9th it was still 10 baht.
    vi.setSystemTime(new Date("2026-12-09T12:00:00+07:00"));
    expect(pieceCost(next, rib).other).toBe(10);
    expect(() => save([menu()], [{ ...priced, otherMode: "half" }])).toThrow(
      /อ่านรายการไม่ได้/,
    );
  });

  it("offers a menu only at the points of its projects; one of no project everywhere", () => {
    const next = save(
      [menu(), { id: "p-old", name: "ของเก่า", items: [] }],
      [priced],
    );
    const ids = (point: string) =>
      pointMenus(next.config, point).map((m) => m.product.id);
    expect(ids("ศาลาแดง")).toEqual(["box", "p-rib", "p-old"]);
    expect(ids("pt-1")).toEqual(["box", "p-old"]);
  });

  it("compares menus by what each sold, its profit and its matrix group", () => {
    const next = save(
      [menu(), menu({ id: "p-wing", name: "ปีกไก่", projects: [delivery] })],
      [priced, { ...priced, id: "p-wing", cost: "0" }],
      db,
      "2026-01-01",
    );
    const saladaeng = { role: "branch" as const, branch: "ศาลาแดง" };
    const sold = mutate(
      next,
      saladaeng,
      "sale",
      {
        "qty.p-rib.lineMan": "10",
        "qty.p-rib.sales.grab": "2",
        "qty.p-wing.lineMan": "1",
        "gift.p-rib": "1",
      },
      "",
      on,
    );
    const stats = menuStats(sold, on, on);
    const rib = stats.rows.find((r) => r.product.id === "p-rib")!;
    const wing = stats.rows.find((r) => r.product.id === "p-wing")!;
    expect(rib).toMatchObject({
      qty: 12,
      gross: 2500,
      byChannel: { lineMan: 10, "sales.grab": 2 },
    });
    expect(rib.gp).toBeCloseTo(10 * 200 * 0.1 + 2 * 250 * 0.3);
    expect(rib.profit).toBeCloseTo(2500 - rib.gp - 12 * rib.cost.total);
    expect(rib.perUnit).toBeCloseTo(rib.profit / 12);
    expect(rib.avgPrice).toBeCloseTo(2500 / 12);
    expect(stats.days).toBe(1);
    expect(stats.avgQty).toBe(6.5);
    expect(rib.quadrant).toBe(
      rib.perUnit >= stats.avgProfit ? "star" : "horse",
    );
    expect(wing.quadrant).toBe(
      wing.perUnit >= stats.avgProfit ? "puzzle" : "dog",
    );
    // A menu with no sales has no group; its profit a piece is its first channel's margin.
    const box = stats.rows.find((r) => r.product.id === "box")!;
    expect(box.qty).toBe(0);
    expect(box.quadrant).toBeNull();
  });
});
