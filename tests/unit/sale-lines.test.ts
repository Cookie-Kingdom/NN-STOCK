import { describe, expect, it } from "vitest";
import { plStatement } from "@/components/organisms/owner/AccountingPl";
import { noteLine } from "@/components/organisms/shared/noteText";
import { fields } from "@/lib/forms";
import {
  appPayouts,
  boothCash,
  branchItem,
  channelSales,
  entries,
  ledgerRows,
  shopProject,
  followUps,
  giftBoxes,
  inflows,
  mutate,
  owedAt,
  paragonProject,
  profitWaterfall,
  projectProfitToDate,
  saleDays,
  saleLines,
  saleMoney,
  saleShortage,
  salesByPoint,
  seed,
  type Actor,
  type Database,
  type Values,
} from "@/lib/store";

// 2026-12-13: a sale is pieces per menu and channel of its point, gifts, and each channel's
// report; its money is pieces × the price stamped on the day.
const day = "2026-12-05";
const owner: Actor = { role: "owner" };
const saladaeng: Actor = { role: "branch", branch: "ศาลาแดง" };
// The Owner jots for the Paragon booth (T12).
const booth: Actor = { role: "branch", branch: "pt-1", actor: "owner" };
const last = (d: Database) => d.entries.at(-1)!;

const priced = mutate(
  seed,
  owner,
  "config",
  {
    products: JSON.stringify([
      {
        id: "box",
        name: "กล่องมาตรฐาน",
        items: [
          { id: "meat", qty: "120" },
          { id: "m1", qty: "1" },
        ],
      },
    ]),
    productMoney: JSON.stringify([
      { id: "box", price: "350", cost: "25", prices: { "sales.grab": "400" } },
    ]),
    effectiveFrom: "2026-01-01",
  },
  "",
  "2026-12-01",
);
const sell = (d: Database, by: Actor, values: Values, date = day) =>
  mutate(d, by, "sale", values, "", date);
const sold = sell(priced, saladaeng, {
  "qty.box.lineMan": "2",
  "qty.box.sales.grab": "1",
  "gift.box": "1",
  giftTo: "@foodie",
  lineMan: "700",
});
const sale = last(sold);
const atBooth = sell(sold, booth, {
  "qty.box.sales.cash": "3",
  "qty.box.sales.qr": "2",
  "sales.cash": "1050",
  "sales.qr": "700",
});

describe("sale lines", () => {
  it("offers each menu on each channel of the point, the gifts and each channel's report", () => {
    expect(fields("sale", priced, booth).map((f) => f.key)).toEqual([
      "qty.box.sales.cash",
      "qty.box.sales.qr",
      "gift.box",
      "giftTo",
      "sales.cash",
      "sales.qr",
      "closed",
      "attachment",
      "note",
    ]);
  });

  it("reads pieces × the price stamped, the channel's GP, and the gifts apart", () => {
    expect(sale.values).toMatchObject({
      "price.box.lineMan": "350",
      "price.box.sales.grab": "400",
      // Sold on Grab with no report: listed as missing.
      missing: "sales.grab",
    });
    expect(
      saleLines(sold.config, sale).map((l) => [
        l.channel,
        l.qty,
        l.gross,
        l.gp,
        l.gift,
      ]),
    ).toEqual([
      ["lineMan", 2, 700, 70, false],
      ["sales.grab", 1, 400, 120, false],
      ["", 1, 0, 0, true],
    ]);
    expect(saleMoney(sold.config, sale)).toEqual({ sales: 1100, gp: 190 });
    expect(channelSales(sold, day, day).map((r) => [r.key, r.pieces])).toEqual([
      ["lineMan", 2],
      ["sales.grab", 1],
    ]);
    expect(giftBoxes(sold, "2026-12").boxes).toBe(1);
    expect(noteLine(sold, sale)).toMatch(
      /LINE MAN 2.*Grab 1.*แจก 1 \(@foodie\)/,
    );
  });

  it("refuses what the point does not sell, a part of a piece, and a closed day with pieces", () => {
    const refused: [Values, string][] = [
      [{ "qty.box.lineMan": "-1" }, "ใส่เป็นตัวเลข 0 ขึ้นไป"],
      [{ "qty.box.lineMan": "1.5" }, "จำนวนชิ้นต้องเป็นจำนวนเต็ม"],
      [{ "qty.box.sales.cash": "1" }, "ไม่ได้ขายที่จุดขายนี้"],
      [{ "sales.cash": "100" }, "ช่องทางนี้ไม่ได้ขายที่จุดขายนี้"],
      [
        { closed: "1", "gift.box": "1" },
        "วันที่ไม่มีขายต้องไม่มีจำนวนขายหรือกล่องแจก",
      ],
    ];
    for (const [values, message] of refused)
      expect(() => sell(priced, saladaeng, values)).toThrow(message);
    // A menu not offered on the point's channels.
    const boothOnly = mutate(
      priced,
      owner,
      "config",
      {
        productMoney: JSON.stringify([
          { id: "box", price: "350", channels: ["sales.cash"] },
        ]),
      },
      "",
      day,
    );
    expect(() =>
      sell(boothOnly, saladaeng, { "qty.box.lineMan": "1" }),
    ).toThrow("เมนูนี้ไม่ได้ขายที่จุดขายนี้");
    // A day already sold is not closed, and a closed day takes no sale.
    expect(() => sell(sold, saladaeng, { closed: "1" })).toThrow(
      "วันนี้มียอดขายจดไว้แล้ว",
    );
    const closed = sell(priced, saladaeng, { closed: "1" });
    expect(last(closed).values.closed).toBe("1");
    expect(noteLine(closed, last(closed))).toBe("ปิด / ไม่มีขาย");
    expect(() => sell(closed, saladaeng, { "qty.box.lineMan": "1" })).toThrow(
      "วันนี้บันทึกว่าไม่มีขายไว้แล้ว",
    );
    const off = sell(priced, booth, { closed: "1" });
    expect(noteLine(off, last(off))).toBe("บูธไม่เปิด");
  });

  it("cuts the recipe of the pieces sold and given away, the meat too", () => {
    // 2 + 1 sold and 1 given: 4 × 120 g and 4 boxes.
    expect(branchItem(sold, "ศาลาแดง", "meat", day).sold).toBeCloseTo(0.48, 10);
    expect(branchItem(sold, "ศาลาแดง", "m1", day)).toMatchObject({
      sold: 4,
      remaining: -4,
    });
    // The form's warning: what the draft needs against what the point holds.
    const short = saleShortage(sold, {
      point: "ศาลาแดง",
      date: day,
      values: { "qty.box.lineMan": "2" },
    });
    expect(short.rows.map((r) => [r.id, r.need, r.held, r.short])).toEqual([
      ["meat", 0.24, -0.48, true],
      ["m1", 2, -4, true],
    ]);
    // The note being edited is given back.
    expect(
      saleShortage(sold, {
        point: "ศาลาแดง",
        date: day,
        values: sale.values,
        saved: sale,
      }).rows.map((r) => r.held),
    ).toEqual([0, 0]);
  });

  it("settles each channel its way: app on its payout day, booth cash once handed over, QR at once", () => {
    // LINE MAN and Grab pay the day itself (payDays 0), after GP.
    expect(appPayouts(atBooth, day, day)).toMatchObject({
      total: 630 + 280,
      days: [{ date: day, byChannel: { lineMan: 630, "sales.grab": 280 } }],
    });
    // The QR is in the shop's account on the sale's day, the booth's project's.
    expect(
      inflows(atBooth).filter((i) => i.channel === "sales.qr"),
    ).toMatchObject([
      {
        date: day,
        type: "sales",
        amount: 700,
        received: true,
        point: "pt-1",
        project: paragonProject,
      },
    ]);
    // The cash waits at the booth until the Owner records it handed over.
    expect(boothCash(atBooth).rows).toMatchObject([
      { point: "pt-1", sold: 1050, received: 0, waiting: 1050 },
    ]);
    expect(owedAt(atBooth, day)).toBe(1050);
    const handed = mutate(
      atBooth,
      owner,
      "income",
      {
        incomeType: "sales",
        channel: "sales.cash",
        point: "pt-1",
        purpose: "project",
        project: paragonProject,
        item: "อื่นๆ",
        amount: "1050",
      },
      "",
      day,
    );
    expect(boothCash(handed).waiting).toBe(0);
    expect(owedAt(handed, day)).toBe(0);
    // Handed-over cash must name its point.
    expect(() =>
      mutate(
        atBooth,
        owner,
        "income",
        {
          incomeType: "sales",
          channel: "sales.cash",
          purpose: "project",
          project: paragonProject,
          item: "อื่นๆ",
          amount: "1",
        },
        "",
        day,
      ),
    ).toThrow("เลือกจุดขายที่นำส่งเงินสด");
  });

  it("adds up per point, down to gross profit, and per project to date", () => {
    const rows = salesByPoint(atBooth, day, day);
    const at = (point: string) => rows.find((r) => r.point === point)!;
    expect(at("pt-1")).toMatchObject({ qty: 5, gifts: 0, gross: 1750, gp: 0 });
    expect(at("ศาลาแดง")).toMatchObject({ qty: 3, gifts: 1, gross: 1100 });
    for (const r of rows) expect(r.profit).toBeCloseTo(r.gross - r.gp - r.cost);
    const w = profitWaterfall(atBooth, {}, "2026-12", 500);
    expect(w).toMatchObject({ gross: 2850, gp: 190, opex: 500 });
    expect(w.grossProfit).toBeCloseTo(w.gross - w.gp - w.cogs);
    expect(w.net).toBeCloseTo(w.grossProfit - 500);
    expect(w.steps.map((s) => s.key)).toEqual([
      "gross",
      "gp",
      "cogs",
      "grossProfit",
      "opex",
      "net",
    ]);
    // One point: no expenses, down to gross profit only.
    expect(
      profitWaterfall(atBooth, { point: "pt-1" }, "2026-12").steps,
    ).toHaveLength(4);
    const toDate = projectProfitToDate(atBooth, paragonProject, day);
    expect(toDate).toMatchObject({ first: day, days: 1, gross: 1750 });
    expect(toDate.profit).toBeCloseTo(
      toDate.gross - toDate.gp - toDate.cogs - toDate.fixed,
    );
  });

  it("follows up the open days with no sale, per point and day", () => {
    const next = "2026-12-07";
    // ศาลาแดง sold on the 5th and jotted nothing on the 6th; the booth is open from the 1st.
    const grid = saleDays(atBooth, "2026-12-05", next, next);
    const at = (point: string, date: string) =>
      grid.cells.find((c) => c.point === point && c.date === date)?.status;
    expect(at("ศาลาแดง", day)).toBe("ok");
    expect(at("ศาลาแดง", "2026-12-06")).toBe("missing");
    expect(at("ศาลาแดง", next)).toBe("today");
    // มีนบุรี has no note yet: no day is asked of it.
    expect(at("มีนบุรี", "2026-12-06")).toBe("off");
    expect(at("pt-1", "2026-12-06")).toBe("missing");
    expect(followUps(atBooth, {}, next).unsold).toEqual([
      "สาขาศาลาแดง",
      "บูธ Paragon Food Hall",
    ]);
    expect(
      followUps(atBooth, { project: paragonProject }, next).unsold,
    ).toEqual(["บูธ Paragon Food Hall"]);
  });
});

describe("sale lines: review round 1", () => {
  const editSale = (d: Database, id: string, values: Values) =>
    mutate(
      d,
      saladaeng,
      "entryEdit",
      { targetId: id, values: JSON.stringify(values) },
      "",
      day,
    );
  const empty = {
    "qty.box.lineMan": "",
    "qty.box.sales.grab": "",
    "gift.box": "",
    lineMan: "",
  };

  it("closes a day only while it holds no other sale, the note edited aside", () => {
    // The day's only sale, edited to closed: itself is no other sale.
    const shut = editSale(sold, sale.id, { ...empty, closed: "1" });
    const now = shut.entries.find((e) => e.id === sale.id)!;
    expect(
      saleLines(shut.config, {
        ...now,
        values: { ...sale.values, closed: "1" },
      }),
    ).toEqual([]);
    // A second sale that day: the first can no longer be closed.
    const two = sell(sold, saladaeng, {
      "qty.box.lineMan": "1",
      lineMan: "350",
    });
    expect(() => editSale(two, sale.id, { ...empty, closed: "1" })).toThrow(
      "วันนี้มียอดขายจดไว้แล้ว",
    );
    // A closed day refuses money too, and its money is never revenue.
    expect(() =>
      sell(priced, saladaeng, { closed: "1", lineMan: "100" }),
    ).toThrow("วันที่ไม่มีขายต้องไม่มียอดตามรายงาน");
    const laid: Database = {
      ...sold,
      entries: [
        ...sold.entries.slice(0, -1),
        { ...sale, values: { ...sale.values, closed: "1" } },
      ],
    };
    expect(saleMoney(laid.config, laid.entries.at(-1)!)).toEqual({
      sales: 0,
      gp: 0,
    });
  });

  it("refuses a channel's money with no piece sold on it, and negative pieces", () => {
    expect(() => sell(priced, saladaeng, { lineMan: "100" })).toThrow(
      "ใส่จำนวนที่ขายของ LINE MAN ที่มียอดตามรายงาน",
    );
    expect(() => sell(priced, saladaeng, { "gift.box": "-2" })).toThrow(
      "ใส่เป็นตัวเลข 0 ขึ้นไป",
    );
  });

  it("keeps the price stamped on an edit after the price changed", () => {
    const later = mutate(
      sold,
      owner,
      "config",
      { productMoney: JSON.stringify([{ id: "box", price: "500" }]) },
      "",
      day,
    );
    const edited = editSale(later, sale.id, { "qty.box.lineMan": "4" });
    const now = entries(edited, "sale").find((e) => e.id === sale.id)!;
    expect(now.values).toMatchObject({
      "qty.box.lineMan": "4",
      "price.box.lineMan": "350",
    });
    expect(saleLines(edited.config, now)[0]).toMatchObject({
      qty: 4,
      gross: 1400,
    });
  });

  it("takes each project's own cost of sales, gifts in it as the mockup's ต้นทุนขาย", () => {
    // 25 a piece of other cost: the shop 3 sold + 1 given, the booth 5.
    const shop = plStatement(atBooth, "2026-12", day, shopProject);
    const fair = plStatement(atBooth, "2026-12", day, paragonProject);
    expect(shop.cogs).toBeCloseTo(100);
    expect(fair.cogs).toBeCloseTo(125);
    expect(plStatement(atBooth, "2026-12", day).cogs).toBeCloseTo(225);
    expect(profitWaterfall(atBooth, {}, "2026-12").cogs).toBeCloseTo(225);
  });

  it("takes no income note for a direct channel: the QR is in the book with its sale", () => {
    expect(() =>
      mutate(
        atBooth,
        owner,
        "income",
        {
          incomeType: "sales",
          channel: "sales.qr",
          purpose: "project",
          project: paragonProject,
          item: "อื่นๆ",
          amount: "700",
        },
        "",
        day,
      ),
    ).toThrow();
    expect(
      ledgerRows(atBooth).filter((r) => r.direction === "in"),
    ).toMatchObject([
      { item: "QR เข้าบัญชีร้าน", paid: 700, location: "pt-1", status: "paid" },
    ]);
  });
});

describe("sale lines: review round 2", () => {
  it("takes no money without pieces on a closed note edited open", () => {
    const closed = sell(priced, saladaeng, { closed: "1" });
    expect(() =>
      mutate(
        closed,
        saladaeng,
        "entryEdit",
        {
          targetId: last(closed).id,
          values: JSON.stringify({ closed: "", lineMan: "700" }),
        },
        "",
        day,
      ),
    ).toThrow("ใส่จำนวนที่ขายของ LINE MAN ที่มียอดตามรายงาน");
  });

  it("keeps a channel with sales receipts off direct", () => {
    const rows = JSON.parse(String(seed.config.salesChannels)) as Values[];
    const handed = mutate(
      atBooth,
      owner,
      "income",
      {
        incomeType: "sales",
        channel: "sales.cash",
        point: "pt-1",
        purpose: "project",
        project: paragonProject,
        item: "อื่นๆ",
        amount: "1050",
      },
      "",
      day,
    );
    const direct = (d: Database) =>
      mutate(
        d,
        owner,
        "config",
        {
          salesChannels: JSON.stringify(
            rows.map((r) =>
              r.key === "sales.cash" ? { ...r, settle: "direct" } : r,
            ),
          ),
        },
        "",
        day,
      );
    expect(() => direct(handed)).toThrow(
      "「เงินสดหน้าบูธ」มีรายรับยอดขายจดไว้แล้ว เปลี่ยนเป็นเงินเข้าบัญชีทันทีไม่ได้",
    );
    expect(() => direct(atBooth)).not.toThrow();
  });
});
