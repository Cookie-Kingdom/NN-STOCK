/** P1-B and T15 reads: draft transfers (T09), sent vs received (T10), counts with sales (T11)
 *  and the recipe and GP by date (T15). Entries are built by hand: the readers alone. */
import { describe, expect, it } from "vitest";
import { unitCost } from "@/lib/store/ledger";
import {
  arrival,
  branchItem,
  branches,
  centralPlace,
  channelSales,
  itemBalances,
  mutate,
  nextNumberPreview,
  owedAt,
  pendingTransfers,
  receivables,
  saleMoney,
  salePreview,
  seed,
  shopProject,
  stockCard,
  todos,
  uncheckedTransfers,
  voidBlock,
  type Database,
  type Entry,
  type Values,
} from "@/lib/store";

const [saladaeng] = branches;
const owner = { role: "owner" as const };
const branch = { role: "branch" as const, branch: saladaeng };
const sku = "MAT-0001";
const item = "bag";
let next = 0;
const entry = (
  kind: Entry["kind"],
  date: string,
  values: Values,
  more: Partial<Entry> = {},
): Entry => ({
  id: `e${++next}`,
  kind,
  role: "owner",
  lotId: "",
  branch: "",
  date,
  at: `${date}T0${next % 10}:00:00.000Z`,
  values,
  ...more,
});
const config: Values = {
  ...seed.config,
  materialList: JSON.stringify([
    { id: item, code: sku, name: "ถุง", unit: "ถุง" },
  ]),
  // One bag a box until 2026-12-10, two from then.
  products: JSON.stringify([
    {
      id: "box",
      code: "SKU-0001",
      name: "กล่อง",
      items: [{ id: item, qty: 2 }],
      itemsFrom: [
        { from: "", items: [{ id: item, qty: 1 }] },
        { from: "2026-12-10", items: [{ id: item, qty: 2 }] },
      ],
    },
  ]),
  // GP 10% until 2026-12-10, 30% from then.
  salesChannels: JSON.stringify([
    {
      key: "lineMan",
      name: "LINE MAN",
      gp: "30",
      payDays: "7",
      gpFrom: [
        { from: "", gp: 10 },
        { from: "2026-12-10", gp: 30 },
      ],
    },
  ]),
};
const bought = () =>
  entry("expense", "2026-12-01", {
    sku,
    qty: "100",
    purpose: "project",
    project: shopProject,
    warehouse: centralPlace,
  });
const db = (...rest: Entry[]): Database => ({
  ...seed,
  config,
  entries: [bought(), ...rest],
});
const send = (date: string, values: Values = {}) =>
  entry("transfer", date, {
    sku,
    item: "ถุง",
    from: centralPlace,
    to: saladaeng,
    qty: "10",
    ...values,
  });
const receive = (transfer: Entry, date: string, values: Values = {}) =>
  entry(
    "transferReceive",
    date,
    {
      transferId: transfer.id,
      receivedQty: "9",
      receiver: "ก้อย",
      note: "ขาด 1",
      ...values,
    },
    { role: "branch", branch: saladaeng },
  );
const at = (d: Database, date: string) => itemBalances(d, item, date);

describe("T09: a draft transfer", () => {
  it("moves nothing until confirmed; a confirmed one does", () => {
    const draft = db(send("2026-12-02", { draft: "1" }));
    expect(at(draft, "2026-12-05").at).toMatchObject({
      [centralPlace]: 100,
      [saladaeng]: 0,
    });
    expect(todos(draft, owner, "2026-12-05").map((t) => t.text)).toContainEqual(
      expect.stringContaining("ร่างย้ายของรอยืนยัน"),
    );
    const confirmed = db(send("2026-12-02", { draft: "" }));
    expect(at(confirmed, "2026-12-05").at).toMatchObject({
      [centralPlace]: 90,
      [saladaeng]: 10,
    });
    expect(
      todos(confirmed, owner, "2026-12-05").some((t) =>
        t.text.includes("ร่างย้ายของ"),
      ),
    ).toBe(false);
  });
});

describe("T10: sent vs received", () => {
  const sent = send("2026-12-02", { receipt: "1" });
  const got = receive(sent, "2026-12-04");

  it("leaves the source on the send date and is in transit until received", () => {
    const d = db(sent);
    expect(at(d, "2026-12-03")).toMatchObject({
      at: { [centralPlace]: 90, [saladaeng]: 0 },
      incoming: { [saladaeng]: 10 },
    });
    expect(pendingTransfers(d, saladaeng).map((e) => e.id)).toEqual([sent.id]);
    const line = todos(d, branch, "2026-12-03").find(
      (t) => t.transferId === sent.id,
    );
    expect(line).toMatchObject({ kind: "transferReceive" });
    expect(arrival(d, sent)).toMatchObject({
      qty: 0,
      date: null,
      inTransit: 10,
    });
  });

  it("send 10, receive 9: −10, +9 on the receipt's date, ค้างตรวจ 1, nothing twice", () => {
    const d = db(sent, got);
    // Before the receipt's date it is still on its way.
    expect(at(d, "2026-12-03")).toMatchObject({
      at: { [saladaeng]: 0 },
      incoming: { [saladaeng]: 10 },
    });
    expect(at(d, "2026-12-04")).toMatchObject({
      at: { [centralPlace]: 90, [saladaeng]: 9 },
      incoming: { [saladaeng]: 0 },
      toCheck: { [saladaeng]: 1 },
    });
    // The shop as a whole: 100 bought, 1 held nowhere.
    expect(stockCard(d, item, "all", "2026-12-05").balance).toBe(99);
    expect(pendingTransfers(d, saladaeng)).toEqual([]);
    expect(uncheckedTransfers(d).map((t) => t.toCheck)).toEqual([1]);
    expect(
      todos(d, owner, "2026-12-05").find((t) => t.text.startsWith("ค้างตรวจ")),
    ).toMatchObject({ editId: got.id });
    expect(voidBlock(d, sent, owner)).toBe("ลบการรับก่อน");
  });

  it("a checkNote closes ค้างตรวจ", () => {
    const d = db(sent, receive(sent, "2026-12-04", { checkNote: "ตกหล่น" }));
    expect(at(d, "2026-12-05").toCheck[saladaeng]).toBe(0);
    expect(uncheckedTransfers(d)).toEqual([]);
  });

  it("an old transfer without receipt arrives on its send date; an old receipt moves nothing", () => {
    const old = send("2026-12-02");
    const d = db(old, receive(old, "2026-12-04", { receivedQty: "3" }));
    expect(at(d, "2026-12-02").at).toMatchObject({
      [centralPlace]: 90,
      [saladaeng]: 10,
    });
    expect(at(d, "2026-12-05").toCheck[saladaeng]).toBe(0);
  });

  it("numbers a transfer MV-YYYY-NNNN", () => {
    expect(nextNumberPreview(db(), "transfer", "2026-12-02")).toBe(
      "MV-2026-0001",
    );
    expect(
      nextNumberPreview(
        db(send("2026-12-02", { transferNumber: "MV-2026-0003" })),
        "transfer",
        "2026-12-05",
      ),
    ).toBe("MV-2026-0004");
  });
});

describe("T10: in transit and the moving average cost", () => {
  const buy = (d: Database, qty: number, amount: number, date: string) =>
    mutate(
      d,
      owner,
      "expense",
      {
        source: "transfer",
        itemType: "วัสดุบรรจุภัณฑ์",
        item: "ถุง",
        purpose: "project",
        project: shopProject,
        qty: String(qty),
        amount: String(amount),
        warehouse: centralPlace,
      },
      "",
      date,
    );
  const empty: Database = { ...seed, config, entries: [] };
  // 100 at 10, 100 at 20: 15. Then 50 sent, not yet received.
  const two = buy(buy(empty, 100, 1000, "2026-12-01"), 100, 2000, "2026-12-03");
  const sent = mutate(
    two,
    owner,
    "transfer",
    { item: "ถุง", from: centralPlace, to: saladaeng, qty: "50" },
    "",
    "2026-12-04",
  );

  it("units on their way are still the shop's: the cost does not move", () => {
    expect(pendingTransfers(sent, saladaeng)).toHaveLength(1);
    expect(unitCost(two, item)).toBeCloseTo(15);
    expect(unitCost(sent, item)).toBeCloseTo(15);
    expect(stockCard(sent, item, "all", "2026-12-05")).toMatchObject({
      opening: 0,
      balance: 200,
    });
    // A buy after: 200 held (50 of them on their way) at 15, and 100 at 30.
    expect(unitCost(buy(sent, 100, 3000, "2026-12-06"), item)).toBeCloseTo(20);
  });

  it("a short receipt leaves the shop on its date", () => {
    const [transfer] = pendingTransfers(sent, saladaeng);
    const short = mutate(
      sent,
      { role: "branch", branch: saladaeng, actor: "owner" },
      "transferReceive",
      {
        transferId: transfer.id,
        receivedQty: "45",
        receiver: "ก้อย",
        note: "ถุงขาด",
      },
      "",
      "2026-12-05",
    );
    const card = stockCard(short, item, "all", "2026-12-06");
    expect(card).toMatchObject({ opening: 0, balance: 195 });
    expect(card.rows.at(-1)).toMatchObject({ date: "2026-12-05", qty: -5 });
    expect(unitCost(short, item)).toBeCloseTo(15);
  });
});

describe("T11: a count and the recipe", () => {
  const sale = (date: string, boxes: string) =>
    entry("sale", date, { boxes }, { role: "branch", branch: saladaeng });
  const count = (date: string, qty: string) =>
    entry("stockAdjust", date, {
      sku,
      qty,
      warehouse: saladaeng,
      note: "นับ",
    });
  const sent = send("2026-12-02");

  it("a count then a sale on the same day: the day ends on the count", () => {
    const d = db(sent, count("2026-12-11", "5"), sale("2026-12-11", "2"));
    expect(branchItem(d, saladaeng, item, "2026-12-11").remaining).toBe(5);
    // The next day's sale takes from the count once.
    const later = db(
      sent,
      count("2026-12-11", "5"),
      sale("2026-12-11", "2"),
      sale("2026-12-12", "1"),
    );
    expect(branchItem(later, saladaeng, item, "2026-12-12").remaining).toBe(3);
  });

  it("a sale backdated before a count is not taken off again", () => {
    const d = db(sent, count("2026-12-11", "5"), sale("2026-12-09", "3"));
    expect(branchItem(d, saladaeng, item, "2026-12-09").remaining).toBe(7);
    expect(branchItem(d, saladaeng, item, "2026-12-11").remaining).toBe(5);
  });
});

describe("T15: the recipe and GP by date", () => {
  const sale = (date: string, values: Values) =>
    entry("sale", date, values, { role: "branch", branch: saladaeng });
  const before = sale("2026-12-09", { boxes: "2", lineMan: "1000" });
  const after = sale("2026-12-11", { boxes: "2", lineMan: "1000" });
  const d = db(send("2026-12-02"), before, after);

  it("takes by the recipe of the sale's day", () => {
    expect(branchItem(d, saladaeng, item, "2026-12-09").sold).toBe(2);
    expect(branchItem(d, saladaeng, item, "2026-12-11").sold).toBe(4);
    expect(
      salePreview(d, saladaeng, { boxes: "1" }, "2026-12-09").find(
        (l) => l.id === item,
      )?.take,
    ).toBe(1);
  });

  it("takes the GP of the sale's day", () => {
    expect(saleMoney(config, before).gp).toBe(100);
    expect(saleMoney(config, after).gp).toBe(300);
    const [line] = channelSales(d, "2026-12-01", "2026-12-31");
    expect(line).toMatchObject({ sales: 2000, gpAmount: 400, net: 1600 });
    expect(receivables(d).channels[0].sold).toBe(1600);
    expect(owedAt(d, "2026-12-11")).toBe(1600);
  });
});
