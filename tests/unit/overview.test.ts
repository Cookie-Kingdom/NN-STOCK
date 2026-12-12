import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { pieceCost } from "@/components/organisms/owner/FeasibilityPage";
import {
  OverviewPage,
  menuCost,
} from "@/components/organisms/owner/OverviewPage";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import {
  branches,
  cashBalances,
  cashBetween,
  cashOpening,
  channelSales,
  meatStock,
  mutate,
  poTerms,
  productSales,
  products,
  saleDue,
  salesDue,
  seed,
  stockValue,
  type Actor,
  type Database,
  type Product,
  type Values,
} from "@/lib/store";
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
      { lineMan: "1000", "sales.grab": "500", salesTotal: "1700", boxes: "3" },
      "",
      day,
    ),
  );

  it("channelSales: each channel after its GP, then the old books and what has no channel", () => {
    expect(channelSales(sold, "2026-09", "2026-09~")).toEqual([
      {
        key: "lineMan",
        name: "LINE MAN",
        gp: 10,
        slot: 0,
        sales: 1000,
        gpAmount: 100,
        net: 900,
      },
      {
        key: "sales.grab",
        name: "Grab",
        gp: 30,
        slot: 1,
        sales: 500,
        gpAmount: 150,
        net: 350,
      },
      {
        key: "sales.legacy",
        name: "ยอดเดิม",
        gp: 0,
        slot: null,
        sales: 300,
        gpAmount: 0,
        net: 300,
      },
      // 1,700 typed over 1,500 of channels: 200 on no channel, no GP.
      {
        key: "salesTotal",
        name: "ไม่ระบุช่องทาง",
        gp: 0,
        slot: null,
        sales: 200,
        gpAmount: 0,
        net: 200,
      },
    ]);
    expect(channelSales(sold, "2026-10", "2026-10~")).toEqual([]);
  });

  it("productSales: pieces × price, the span's GP share, and no cost while the meat has none", () => {
    // GP 250 of 2,000 sold: 12.5% of the box's 1,500.
    const of = (db: Database) => (p: Product) => menuCost(db, p);
    expect(productSales(sold, "2026-09", "2026-09~", of(sold))).toEqual([
      {
        id: "box",
        name: "กล่องมาตรฐาน",
        unit: "กล่อง",
        qty: 3,
        price: 500,
        sales: 1500,
        gp: 187.5,
        cost: null,
        profit: 1312.5,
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
    for (const row of made26) expect(row.cost).toBeCloseTo(row.qty * each);
  });

  it("unpricedSales: pieces with no money typed wait; a typed 0 is money (T01)", () => {
    const ten = mutate(
      withChannels,
      saladaeng,
      "sale",
      { boxes: "10" },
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
    for (const values of <Values[]>[
      { boxes: "10", lineMan: "0" },
      { boxes: "10", salesTotal: "0" },
      { lineMan: "100" },
    ])
      expect(
        unpricedSales(
          mutate(withChannels, saladaeng, "sale", values, "", day),
          "2026-09",
          "2026-09~",
        ).notes,
      ).toEqual([]);
  });

  it("unpricedSales: money from the old books is money", () => {
    const old = legacy(withChannels);
    const note = old.entries.at(-1)!;
    note.values = { ...note.values, boxes: "10" };
    expect(unpricedSales(old, "2026-09", "2026-09~").notes).toEqual([]);
  });

  it("salesDue counts the branch-days saleDue flags", () => {
    for (const month of ["2026-08", "2026-09"]) {
      let due = 0;
      for (let d = 1; d <= 31; d++)
        for (const branch of branches)
          if (saleDue(sample, branch, `${month}-${String(d).padStart(2, "0")}`))
            due++;
      expect(salesDue(sample, month, `${month}~`)).toBe(due);
    }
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

  it("the page renders its six figures and sections", () => {
    const html = renderToStaticMarkup(
      createElement(OverviewPage, {
        ws: { db: sold, today: day, todos: [] } as unknown as Workspace,
      }),
    ).replace(/<[^>]*>/g, " ");
    for (const text of [
      "ยอดขาย",
      "กำไรขั้นต้น",
      "กำไรสุทธิ",
      "ค้างรับจากช่องทาง",
      "เงินในบัญชีบริษัท",
      "มูลค่าสต๊อก",
      "เมนูขายดี",
      "ยอดขายตามจุดขาย",
      "รายการที่ต้องตาม",
      "ไม่มีรายการค้าง",
      "รายได้ตามช่องทาง",
    ])
      expect(html).toContain(text);
    // After GP: 900 + 350 + 300 + 200.
    expect(html).toContain("฿1,750");
    expect(html).not.toContain("จากรายได้ถึงกำไร");
  });
});
