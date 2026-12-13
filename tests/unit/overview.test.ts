import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { plStatement } from "@/components/organisms/owner/AccountingPl";
import { pieceCost } from "@/components/organisms/owner/FeasibilityPage";
import {
  OverviewPage,
  menuCost,
} from "@/components/organisms/owner/OverviewPage";
import { ProfitWaterfall } from "@/components/organisms/owner/ProfitWaterfall";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import {
  cashBalances,
  cashBetween,
  cashOpening,
  channelSales,
  meatStock,
  mutate,
  poTerms,
  productSales,
  products,
  profitWaterfall,
  saleDays,
  salesDue,
  seed,
  stockValue,
  type Actor,
  type Database,
  type Product,
  type Values,
  entries,
  giftQty,
} from "@/lib/store";
import { baht } from "@/lib/format";
import { sampleData } from "@/lib/store/demo";
import { unpricedSales } from "@/lib/store/derived";

// The shop's Overview (decision 005): the figures its dashboard reads.
const day = "2026-09-09";
const owner: Actor = { role: "owner" };
const saladaeng: Actor = { role: "branch", branch: "ศาลาแดง" };
const sample = sampleData(day);

const withChannels = mutate(
  seed,
  owner,
  "config",
  {
    salesChannels: JSON.stringify([
      { key: "lineMan", name: "LINE MAN", gp: "10" },
      { key: "sales.grab", name: "Grab", gp: "30" },
    ]),
    productMoney: JSON.stringify([{ id: "box", price: "500", cost: "" }]),
  },
  "",
  "2026-08-01",
);
// An imported sale from the old books: already after GP, on no channel.
const legacy = (db: Database): Database => ({
  ...db,
  entries: [
    ...db.entries,
    {
      id: "legacy-sale",
      kind: "sale",
      role: "branch",
      branch: "ศาลาแดง",
      lotId: "",
      date: day,
      at: `${day}T00:00:00Z`,
      values: { "sales.legacy": "300" },
    },
  ],
});

describe("Overview (005)", () => {
  const sold = legacy(
    mutate(
      withChannels,
      saladaeng,
      "sale",
      {
        "qty.box.lineMan": "2",
        "qty.box.sales.grab": "1",
        lineMan: "1000",
        "sales.grab": "500",
      },
      "",
      day,
    ),
  );

  it("channelSales: each channel after its GP, then the old books", () => {
    expect(channelSales(sold, "2026-09", "2026-09~")).toEqual([
      {
        key: "lineMan",
        name: "LINE MAN",
        gp: 10,
        slot: 0,
        sales: 1000,
        gpAmount: 100,
        net: 900,
        pieces: 2,
      },
      {
        key: "sales.grab",
        name: "Grab",
        gp: 30,
        slot: 1,
        sales: 500,
        gpAmount: 150,
        net: 350,
        pieces: 1,
      },
      {
        key: "sales.legacy",
        name: "ยอดเดิม",
        gp: 0,
        slot: null,
        sales: 300,
        gpAmount: 0,
        net: 300,
        pieces: 0,
      },
    ]);
    expect(channelSales(sold, "2026-10", "2026-10~")).toEqual([]);
  });

  it("productSales: pieces × price, the span's GP share, and no cost while the meat has none", () => {
    // 2026-12-13: each line's own GP: 100 on LINE MAN, 150 on Grab.
    const of = (db: Database) => (p: Product) => menuCost(db, p);
    expect(productSales(sold, "2026-09", "2026-09~", of(sold))).toEqual([
      {
        id: "box",
        name: "กล่องมาตรฐาน",
        unit: "กล่อง",
        qty: 3,
        price: 500,
        sales: 1500,
        gp: 250,
        cost: null,
        profit: 1250,
      },
    ]);
    // T04: the cost of Menu & Recipe and Cost Breakdown (`pieceCost`); none while the recipe
    // is incomplete (the sample's box has none), a figure once it is whole.
    const box = products(sample.config)[0];
    expect(box.items.size).toBe(0);
    expect(menuCost(sample, box)).toBeNull();
    const rows: object[] = JSON.parse(sample.config.products || "[]");
    const recipe = [{ id: "meat", qty: 150 }];
    const whole: Database = {
      ...sample,
      config: {
        ...sample.config,
        boxRecipe: JSON.stringify(recipe),
        ...(rows.length && {
          products: JSON.stringify(rows.map((r) => ({ ...r, items: recipe }))),
        }),
      },
    };
    const [made] = products(whole.config);
    const each = pieceCost(whole, made).total;
    expect(menuCost(whole, made)).toBe(each);
    const made26 = productSales(whole, "2026", "2026~", of(whole));
    expect(made26.length).toBeGreaterThan(0);
    // The gifts cost as the pieces sold do (plStatement).
    const sales26 = entries(whole, "sale").filter((e) =>
      e.date.startsWith("2026"),
    );
    for (const row of made26) {
      const product = products(whole.config).find((p) => p.id === row.id)!;
      const given = sales26.reduce((a, e) => a + giftQty(product, e.values), 0);
      expect(row.cost).toBeCloseTo((row.qty + given) * each);
    }
  });

  it("unpricedSales: pieces with no price wait; a price of 0 is money (T01)", () => {
    const free = (price: string) =>
      mutate(
        withChannels,
        owner,
        "config",
        { productMoney: JSON.stringify([{ id: "box", price, cost: "" }]) },
        "",
        "2026-08-01",
      );
    const ten = mutate(
      free(""),
      saladaeng,
      "sale",
      { "qty.box.lineMan": "10" },
      "",
      day,
    );
    expect(unpricedSales(ten, "2026-09", "2026-09~")).toMatchObject({
      pieces: 10,
      branches: ["ศาลาแดง"],
      dates: [day],
    });
    expect(unpricedSales(ten, "2026-10", "2026-10~").notes).toEqual([]);
    // No money yet: the chart and the table say so, never ฿0 nor "no sales".
    expect(channelSales(ten, "2026-09", "2026-09~")).toEqual([]);
    for (const [db, values] of <[Database, Values][]>[
      [free("0"), { "qty.box.lineMan": "10" }],
      [withChannels, { "qty.box.lineMan": "10" }],
    ])
      expect(
        unpricedSales(
          mutate(db, saladaeng, "sale", values, "", day),
          "2026-09",
          "2026-09~",
        ).notes,
      ).toEqual([]);
    // Saved before the lines: boxes with no money typed wait too.
    const old = legacy(withChannels);
    old.entries.at(-1)!.values = { boxes: "10" };
    expect(unpricedSales(old, "2026-09", "2026-09~").pieces).toBe(10);
  });

  it("unpricedSales: money from the old books is money", () => {
    const old = legacy(withChannels);
    const note = old.entries.at(-1)!;
    note.values = { ...note.values, boxes: "10" };
    expect(unpricedSales(old, "2026-09", "2026-09~").notes).toEqual([]);
  });

  it("salesDue counts the open point-days before today with no sale and not closed", () => {
    // The sample jots every day of each point, a closed day too: nothing is missing.
    expect(salesDue(sample, "2026-08", "2026-08~", day)).toBe(0);
    const grid = saleDays(sample, "2026-09-07", "2026-09-09", day);
    const at = (point: string, date: string) =>
      grid.cells.find((c) => c.point === point && c.date === date)?.status;
    expect(at("มีนบุรี", "2026-09-07")).toBe("closed");
    expect(at("ศาลาแดง", "2026-09-08")).toBe("ok");
    expect(at("ศาลาแดง", day)).toBe("today");
    // A booth outside its dates sells nothing; a point with no dates from its first note.
    expect(at("pt-1", day)).toBe("off");
    expect(saleDays(sample, "2026-07-01", "2026-07-01", day).missing).toBe(0);
    // A sale deleted makes its day missing.
    const sale = sample.entries.find(
      (e) =>
        e.kind === "sale" && e.branch === "ศาลาแดง" && e.date === "2026-09-08",
    )!;
    const gone = mutate(
      sample,
      owner,
      "void",
      { targetId: sale.id, reason: "ลบ" },
      "",
      day,
    );
    expect(salesDue(gone, "2026-09", "2026-09~", day)).toBe(1);
    expect(
      salesDue(gone, "2026-09", "2026-09~", day, { point: "มีนบุรี" }),
    ).toBe(0);
  });

  it("cashBalances: Accounting's เงินคงเหลือ at the end of each day", () => {
    const days = ["2026-08-15", "2026-08-31", day];
    expect(cashBalances(sample, days)).toEqual(
      days.map((d) => {
        const cash = cashBetween(sample, "", d);
        return cashOpening(sample, d) + cash.received - cash.paid;
      }),
    );
  });

  it("stockValue: held meat at its PO price and central meat at its cost per kg", () => {
    const { held, central } = meatStock(sample);
    const value =
      held.reduce((a, po) => a + po.kg * poTerms(sample, po.lot.id).price, 0) +
      central.reduce(
        (a, info) => a + Math.max(0, info.centralKg) * (info.costPerKg ?? 0),
        0,
      );
    expect(stockValue(sample).value).toBeCloseTo(value);
    expect(stockValue(seed)).toEqual({ value: 0, complete: true });
  });

  it("the page renders its six figures and sections (mockup 2026-12-13)", () => {
    const html = renderToStaticMarkup(
      createElement(OverviewPage, {
        ws: { db: sold, today: day } as unknown as Workspace,
      }),
    ).replace(/<[^>]*>/g, " ");
    for (const text of [
      "ยอดขาย",
      "กำไรขั้นต้น",
      "กำไรสุทธิเดือนนี้",
      "เงินเข้าจาก LINE MAN / Grab",
      "เงินในบัญชีบริษัท",
      "มูลค่าสต๊อก",
      "ยอดขายรายวัน",
      "ยอดขายเหลือเป็นกำไรเท่าไร",
      "เมนูขายดี",
      "ยอดขายตามจุดขาย",
      "รายการที่ต้องตาม",
      "จุดขายที่ยังไม่จดยอดขายเมื่อวาน",
      "รายได้ตามช่องทาง",
      "วิธีที่เงินเข้า",
      "เงินเข้าร้าน",
    ])
      expect(html).toContain(text);
    // Before GP: 1,000 + 500 + 300; the apps pay in after GP: 900 + 350.
    expect(html).toContain("฿1,800");
    expect(html).toContain("฿1,250");
    expect(html).not.toContain("ค้างรับจากช่องทาง");
    expect(html).not.toContain("รายได้อื่นแยกรายการ");
  });

  it("the waterfall ends on the statement net when the month has other income", () => {
    const month = day.slice(0, 7);
    // Without the old books' sale: plStatement counts only the channels of Settings.
    const db = mutate(
      mutate(
        withChannels,
        saladaeng,
        "sale",
        { "qty.box.lineMan": "2", lineMan: "1000" },
        "",
        day,
      ),
      owner,
      "income",
      {
        incomeType: "other",
        item: "อื่นๆ",
        amount: "400",
        purpose: "company",
      },
      "",
      day,
    );
    const pl = plStatement(db, month, day);
    expect(pl.otherIncome).toBe(400);
    const flow = profitWaterfall(db, {}, month, pl.expenses);
    expect(flow.net! + pl.otherIncome).toBeCloseTo(pl.net);
    const html = renderToStaticMarkup(
      createElement(ProfitWaterfall, {
        data: flow,
        otherIncome: pl.otherIncome,
      }),
    ).replace(/<[^>]*>/g, " ");
    expect(html).toContain("รายได้อื่น");
    expect(html).toContain(baht(pl.net));
  });
});
