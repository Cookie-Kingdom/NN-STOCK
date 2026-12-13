/** Figures recomputed from the entry log (stock, cost, yield, money); nothing here is stored.
 *  `today` is always a parameter (`YYYY-MM-DD`, Bangkok), so every function stays pure. */
import {
  canChange,
  capexCategory,
  centralPlace,
  changeKinds,
  foodivaPlace,
  coreLotKinds,
  type CoreLotKind,
  isRoundKind,
  roundKinds,
  type RoundKind,
  isEditOverlay,
  configMaterials,
  boxProduct,
  isGramItem,
  isMeatItem,
  isIngredientItem,
  ingredientList,
  meatItem,
  meatTypeOf,
  meatTypes,
  live,
  pieces,
  productMeatKg,
  productMoney,
  productQty,
  giftQty,
  products,
  projects,
  projectOfPoint,
  points,
  pointOpen,
  placeName,
  pointOf,
  sheets,
  type CountStatus,
  type TransferStatus,
  type Material,
  type Product,
  type Sheet,
  payCategories,
  placeLabel,
  salesChannels,
  legacySale,
  saleTotal,
  type incomeTypes,
  capitalOutType,
  incomeTypeOf,
  shopProject,
  suppliers,
  type Database,
  type Entry,
  type EntryKind,
  type Lot,
  type Values,
  unpack,
} from "./model";
import { cashOpening } from "./cash-opening";
import { shiftDays } from "../pickers";
const num = (v: Values, key: string) => Number(v[key] || 0);
export const n = num;
export const sum = (items: Entry[], key: string) =>
  items.reduce((a, e) => a + num(e.values, key), 0);
/** A typed plain decimal ("12", "12.5", ".5") as a number, else NaN. `Number()` alone
 *  also takes "0x10", "1e3" and "Infinity", which no form means. */
export const decimal = (value = "") =>
  /^\s*(\d+\.?\d*|\.\d+)\s*$/.test(value) ? Number(value) : NaN;
const typed = (v: Values, key: string) => (v[key] ?? "") !== "";
type EntryIndex = {
  length: number;
  voided: Set<string>;
  live: Entry[];
  byKind: Map<EntryKind, Entry[]>;
};
/* The void set, the live entries with their edits laid over and a by-kind list are built
 * once per log and reused by every entries() call on it. The log only grows, so its length
 * tells a stale index apart. */
const entryIndexes = new WeakMap<Entry[], EntryIndex>();
function entryIndex(db: Database): EntryIndex {
  const cached = entryIndexes.get(db.entries);
  if (cached?.length === db.entries.length) return cached;
  /* A delete counts when its author may change the target (canChange), and only while it is
   * not deleted itself: that is the undo. A void of a void always comes later in the log, so
   * walking newest first settles each one before it is read. */
  const byId = new Map(db.entries.map((entry) => [entry.id, entry]));
  const voided = new Set<string>();
  for (let i = db.entries.length - 1; i >= 0; i--) {
    const entry = db.entries[i];
    if (entry.kind !== "void" || voided.has(entry.id)) continue;
    const target = byId.get(entry.values.targetId);
    if (entry.role === "owner" || (target && canChange(entry, target)))
      voided.add(entry.values.targetId);
  }
  // Edits overlay their target in log order (a later edit wins); one may also re-date it or
  // move it to another lot.
  const edits = new Map<string, Pick<Entry, "values" | "date" | "lotId">>();
  for (const e of db.entries) {
    const target = byId.get(e.values.targetId);
    if (!target || voided.has(e.id) || !isEditOverlay(e, target)) continue;
    const now = edits.get(target.id) ?? target;
    edits.set(target.id, {
      values: { ...now.values, ...unpack("to.", e.values) },
      date: e.values.toDate || now.date,
      lotId: e.values.toLotId || now.lotId,
    });
  }
  const live = db.entries
    .filter((e) => !voided.has(e.id) && !changeKinds.includes(e.kind))
    .map((e) => (edits.has(e.id) ? { ...e, ...edits.get(e.id) } : e));
  const byKind = new Map<EntryKind, Entry[]>();
  for (const e of live) {
    const list = byKind.get(e.kind);
    if (list) list.push(e);
    else byKind.set(e.kind, [e]);
  }
  const index = { length: db.entries.length, voided, live, byKind };
  entryIndexes.set(db.entries, index);
  return index;
}
/** Whether a void that counts (see entryIndex) names this entry. */
export const isVoided = (db: Database, id: string) =>
  entryIndex(db).voided.has(id);
/** Live entries of one kind, with edits (values, date, lot) overlaid, in log order.
 *  `lotId === ""` is "no lot"; leave it `undefined` for every lot. */
export function entries(
  db: Database,
  kind: EntryKind,
  lotId?: string,
  branch?: string,
  date?: string,
) {
  return (entryIndex(db).byKind.get(kind) ?? []).filter(
    (e) =>
      (lotId === undefined || e.lotId === lotId) &&
      (!branch || e.branch === branch) &&
      (!date || e.date === date),
  );
}
/** Archived POs (V2-DOC-05): each lot's id → the live `archive` entry that hides it from the
 *  Lots page's lists, the lot pickers and the bell. No figure reads it. */
export const archivedLots = (db: Database) =>
  new Map(entries(db, "archive").map((e) => [e.values.targetLotId, e.id]));
/** Box weights typed one per line or comma-separated. Bad tokens stay NaN so `mutate` can reject them. */
export const packWeights = (packs = "") =>
  packs
    .split(/[\s,]+/)
    .filter(Boolean)
    .map(Number);
/** Every live entry in log order: a deleted one is none, an edited one is where the edit put
 *  it, and an edit or a delete is no entry of its own. */
export const liveEntries = (db: Database) => entryIndex(db).live;
/** Lots still in use. A PO whose `purchase` was deleted, or a Lot with every note deleted,
 *  stays in `lots` (ids and numbers are never reused) with only `deleted` in its cache: the
 *  Owner's save writes it, so a branch, which holds no Owner entries, reads it too. */
export const liveLots = (db: Database) =>
  db.lots.filter((lot) => !lot.values.deleted);
export const purchaseLots = (db: Database) =>
  liveLots(db).filter((lot) => !lot.kind);
/** Every PO รมควัน (a shipment lot). */
export function shipments(db: Database) {
  return liveLots(db).filter((lot) => lot.kind === "shipment");
}
/** Oldest first: by business date, then by when it was typed (then log order: sort is stable). */
export const byDateAt = (
  a: { date: string; at: string },
  b: { date: string; at: string },
) => a.date.localeCompare(b.date) || a.at.localeCompare(b.at);
/** T15: the product list as it stood on `date` (`products(config, date)`), each date's read
 *  once per reader. */
function productsOn(config: Values) {
  const byDate = new Map<string, Product[]>();
  return (date: string) => {
    let list = byDate.get(date);
    if (!list) byDate.set(date, (list = products(config, date)));
    return list;
  };
}
/** One line of a sale (`saleLines`): `qty` pieces of `product` on `channel` at the `price` stamped
 *  at the save (null: the menu had no price then), `gross` = qty × price, `gp` the channel's
 *  share of it at the GP of the sale's day (T15). A gift line (`gift`) has no channel, price or
 *  money. A sale saved before 2026-12-13 has no pieces per channel: each channel's money is a
 *  line of no product (its pieces stay `productQty`'s), money from the old books a `legacySale`
 *  line with no GP, and a typed 「ยอดขายรวม」 beyond the channels a `saleTotal` line. */
export type SaleLine = {
  product: string;
  channel: string;
  qty: number;
  price: number | null;
  gross: number;
  gp: number;
  gift: boolean;
};
/** `salesChannels(config, date)` once per config and day: every reader of the sales walks them. */
const channelsCache = new WeakMap<
  Values,
  Map<string, ReturnType<typeof salesChannels>>
>();
const channelsOn = (config: Values, date: string) => {
  let byDay = channelsCache.get(config);
  if (!byDay) channelsCache.set(config, (byDay = new Map()));
  let list = byDay.get(date);
  if (!list) byDay.set(date, (list = salesChannels(config, date)));
  return list;
};
/** The one reader of a `sale` note's lines (2026-12-13): every figure of a sale (money, pieces,
 *  GP, what it cuts) is worked out from these. A closed day has none. */
export function saleLines(config: Values, sale: Entry): SaleLine[] {
  const v = sale.values;
  // A day jotted as not selling holds no money, whatever else it holds.
  if (v.closed) return [];
  const channels = channelsOn(config, sale.date);
  const lines: SaleLine[] = [];
  const line = (
    product: string,
    channel: string,
    qty: number,
    price: number | null,
    gross: number,
    gp = 0,
  ) => lines.push({ product, channel, qty, price, gross, gp, gift: false });
  for (const key in v) {
    const qty = num(v, key);
    if (!qty) continue;
    if (key.startsWith("gift."))
      lines.push({
        product: key.slice(5),
        channel: "",
        qty,
        price: null,
        gross: 0,
        gp: 0,
        gift: true,
      });
    if (!key.startsWith("qty.")) continue;
    const channel = channels.find((c) => key.endsWith(`.${c.key}`));
    const ch = channel?.key ?? key.slice(key.lastIndexOf(".") + 1);
    const product = key.slice(4, -ch.length - 1);
    const stamped = v[`price.${product}.${ch}`] ?? "";
    const price = stamped === "" ? null : Number(stamped) || 0;
    const gross = qty * (price ?? 0);
    line(product, ch, qty, price, gross, (gross * (channel?.gp ?? 0)) / 100);
  }
  // Saved before the lines (no piece, gift or price key at all): the money as jotted.
  if (lines.length || Object.keys(v).some((k) => /^(qty|gift|price)\./.test(k)))
    return lines;
  let held = 0;
  for (const c of channels)
    if (num(v, c.key)) {
      held += num(v, c.key);
      line("", c.key, 0, null, num(v, c.key), (num(v, c.key) * c.gp) / 100);
    }
  if (num(v, legacySale.key))
    line("", legacySale.key, 0, null, num(v, legacySale.key));
  held += num(v, legacySale.key);
  if (typed(v, saleTotal.key) && num(v, saleTotal.key) !== held)
    line("", saleTotal.key, 0, null, num(v, saleTotal.key) - held);
  return lines;
}
/** V2-CAL-01: a sale's money in over every channel (`saleLines`: pieces × the price stamped),
 *  and the GP the channels take from it (T15: at the GP of the sale's own day). */
export function saleMoney(config: Values, sale: Entry) {
  let sales = 0,
    gp = 0;
  for (const l of saleLines(config, sale)) {
    sales += l.gross;
    gp += l.gp;
  }
  return { sales, gp };
}
/** Which points a reader takes in: one `point`, the points of one `project`, or every sale
 *  (none given). */
export type SaleScope = { project?: string; point?: string };
/** The points of `scope`, or null for every sale (a sale of no point, the old books', too). */
export const scopePoints = (config: Values, scope: SaleScope = {}) =>
  scope.point
    ? [scope.point]
    : scope.project
      ? (projects(config)
          .find((p) => p.id === scope.project)
          ?.points.map((pt) => pt.id) ?? [])
      : null;
/** The live `sale` notes in `scope` dated `from`..`to` (text bounds, as `plBetween`), closed
 *  days included. */
export const salesIn = (
  db: Database,
  from: string,
  to: string,
  scope: SaleScope = {},
) => {
  const ids = scopePoints(db.config, scope);
  return entries(db, "sale").filter(
    (e) => e.date >= from && e.date <= to && (!ids || ids.includes(e.branch)),
  );
};
type Outflow = {
  date: string;
  category: string;
  amount: number;
  branch: string;
  entryId: string;
};
/** V2-PAY-06: every money-out line, each counted once: a payment, a sale's branch expense
 *  (อื่น ๆ) and a gift box's shipping fee (การตลาด). The only reader of money out. */
export function outflows(db: Database): Outflow[] {
  const out: Outflow[] = [];
  const add = (e: Entry, key: string, category: string) => {
    if (typed(e.values, key))
      out.push({
        date: e.date,
        category,
        amount: num(e.values, key),
        branch: e.branch,
        entryId: e.id,
      });
  };
  for (const e of liveEntries(db)) {
    if (e.kind === "pay") add(e, "amount", e.values.category || "other");
    if (e.kind === "sale") add(e, "expense", "other");
    if (e.kind === "influencerBox") add(e, "shippingFee", "marketing");
  }
  return out;
}
type Inflow = {
  date: string;
  type: keyof typeof incomeTypes;
  item: string;
  /** A sales receipt's channel key; "" when it names none, and on any other income. */
  channel: string;
  purpose: "company" | "project";
  project: string;
  amount: number;
  /** In hand (status รับแล้ว); false while it is still awaited (รอรับ). */
  received: boolean;
  /** The point the money is of: booth cash handed over names it (`values.point`), a direct
   *  channel's sale is its own point's; "" otherwise. */
  point: string;
  entryId: string;
};
/** V2-PAY-09: every money-in line of the `income` notes: one with an amount typed that is not
 *  cancelled. The only reader of income, as `outflows` is of money out; a branch's sales are
 *  `saleMoney`. A status never picked is รับแล้ว (an amount is typed), as the ledger reads it. */
export function inflows(db: Database): Inflow[] {
  const direct = new Set(
    salesChannels(db.config)
      .filter((c) => c.settle === "direct")
      .map((c) => c.key),
  );
  const jotted: Inflow[] = entries(db, "income")
    .filter((e) => e.values.status !== "cancelled" && typed(e.values, "amount"))
    .map(({ id, date, values: v }) => ({
      date,
      type: incomeTypeOf(v),
      item: v.item ?? "",
      channel: v.incomeType === "sales" ? (v.channel ?? "") : "",
      purpose: v.purpose === "project" ? "project" : "company",
      project: v.purpose === "project" ? (v.project ?? "") : "",
      amount: num(v, "amount"),
      received: v.status !== "pending",
      point: v.point ?? "",
      entryId: id,
    }));
  // 2026-12-13: a direct channel (QR into the shop's account) is received on the sale's day,
  // nobody jots it: a sales receipt of the point's project per sale and channel.
  const paid: Inflow[] = [];
  if (direct.size)
    for (const sale of entries(db, "sale")) {
      const by = new Map<string, number>();
      for (const l of saleLines(db.config, sale))
        if (direct.has(l.channel))
          by.set(l.channel, (by.get(l.channel) ?? 0) + l.gross - l.gp);
      for (const [channel, amount] of by)
        if (amount)
          paid.push({
            date: sale.date,
            type: "sales",
            item: placeName(db.config, sale.branch),
            channel,
            purpose: "project",
            project: projectOfPoint(db.config, sale.branch)?.id ?? "",
            amount,
            received: true,
            point: sale.branch,
            entryId: sale.id,
          });
    }
  return [...jotted, ...paid];
}
type Pl = {
  /** The sales receipts received (V2-PAY-09 `รับเงินค่าขาย`): what the channels paid, already
   *  after their GP. */
  sales: number;
  /** 0: a receipt is the money after GP. Kept so `income − gp` reads the same everywhere. */
  gp: number;
  /** Other income received (V2-PAY-09), and the same money per `item` ("": none typed). */
  otherIncome: number;
  byIncome: Record<string, number>;
  /** All revenue: `sales + otherIncome`. */
  income: number;
  /** Pieces sold, of every product (boxes while the box is the only one), as the branches
   *  jotted them: no longer money, the revenue is the receipts. */
  boxes: number;
  /** The sales receipts received per the channel they name (`channel`, already after its GP;
   *  one naming none is in no key). They add up to `sales` when every receipt names one. */
  byChannel: Record<string, number>;
  /** A share indicator, not money: the branches' live `sale` notes per branch ("": a sale
   *  with no branch, `noBranch`), before the channels' GP (`saleMoney`). Only of the shop
   *  project (no `project`, or `shopProject`): the branches sell for it alone. */
  byBranch: Record<string, number>;
  byCategory: Record<string, number>;
  opex: number;
  profit: number;
  capex: number;
};
/** An `expense` note's ประเภทสินค้า as a pay category: the four the ledger shares
 *  (`categoryTypes` of ledger.ts), a pay category of that name, else the type itself. */
const expenseTypes: Record<string, string> = {
  วัสดุบรรจุภัณฑ์: "packaging",
  วัตถุดิบ: "ingredient",
  สินทรัพย์: capexCategory,
  อื่นๆ: "other",
  // Its own key whatever Settings names a pay category: `plBetween` leaves it out.
  [capitalOutType]: capitalOutType,
};
/** V2-LED-06 (2026-10-14): the `expense` notes of Accounting with an amount, as money
 *  out: an expense is paid (an old one jotted รอจ่าย too); only an old cancelled one is not. With `project`, only those jotted for it;
 *  without, every one, บริษัทส่วนกลาง too. */
export function expensesPaid(db: Database, project?: string) {
  const names = new Map(payCategories(db.config).map((c) => [c.name, c.id]));
  return entries(db, "expense")
    .filter(
      ({ values: v }) =>
        typed(v, "amount") &&
        v.status !== "cancelled" &&
        (project === undefined ||
          (v.purpose === "project" && v.project === project)),
    )
    .map(({ date, values: v }) => ({
      date,
      category:
        expenseTypes[v.itemType] ??
        names.get(v.itemType) ??
        (v.itemType || "other"),
      amount: num(v, "amount"),
    }));
}
/** V2-CAL-02 over the entries dated `from`..`to`, both ends included:
 *  `profit = sales − gp + otherIncome − opex`. อุปกรณ์/ลงทุน stays out of the profit. The
 *  revenue is the `income` notes received, on their dates (2026-10-14: the sales receipts are
 *  the sales, a branch's `sale` notes are not money here, only `byBranch`); with `project`, only what was
 *  jotted for that project (none of บริษัทส่วนกลาง). The money out is the shop project's
 *  money-out lines (`outflows`) and the paid `expense` notes (`expensesPaid`, of `project`
 *  when given). Capital in (เงินลงทุน) and out (ถอนทุน) is cash, never profit: left out.
 *  The bounds compare as text: a prefix is a `from` (`2026-09`), and a prefix
 *  with `~` behind it a `to` that takes in every date under it. */
export function plBetween(
  db: Database,
  from: string,
  to: string,
  project?: string,
): Pl {
  const within = (date: string) => date >= from && date <= to;
  let boxes = 0;
  const byBranch: Record<string, number> = {};
  const sold = products(db.config);
  const shops = project === undefined || project === shopProject;
  for (const sale of entries(db, "sale"))
    if (within(sale.date)) {
      boxes += pieces(sold, sale.values);
      if (shops)
        byBranch[sale.branch] =
          (byBranch[sale.branch] ?? 0) + saleMoney(db.config, sale).sales;
    }
  // A category deleted in Settings is a line only while money went out under it.
  const byCategory: Record<string, number> = Object.fromEntries(
    live(payCategories(db.config)).map((c) => [c.id, 0]),
  );
  for (const o of [...outflows(db), ...expensesPaid(db, project)])
    if (within(o.date) && o.category !== capitalOutType)
      byCategory[o.category] = (byCategory[o.category] ?? 0) + o.amount;
  const capex = byCategory[capexCategory] ?? 0;
  const opex = Object.values(byCategory).reduce((a, b) => a + b, 0) - capex;
  let sales = 0,
    otherIncome = 0;
  const byIncome: Record<string, number> = {};
  const byChannel: Record<string, number> = {};
  for (const i of inflows(db))
    if (
      i.received &&
      i.type !== "capital" &&
      within(i.date) &&
      (project === undefined ||
        (i.purpose === "project" && i.project === project))
    ) {
      if (i.type === "sales") {
        sales += i.amount;
        if (i.channel)
          byChannel[i.channel] = (byChannel[i.channel] ?? 0) + i.amount;
      } else {
        otherIncome += i.amount;
        byIncome[i.item] = (byIncome[i.item] ?? 0) + i.amount;
      }
    }
  return {
    sales,
    gp: 0,
    otherIncome,
    byIncome,
    income: sales + otherIncome,
    boxes,
    byChannel,
    byBranch,
    byCategory,
    opex,
    profit: sales + otherIncome - opex,
    capex,
  };
}
/** V2-CAL-02: one month (`YYYY-MM`, by entry date); a year (`YYYY`) or a day works the same. */
export const monthPl = (db: Database, month: string, project?: string) =>
  plBetween(db, month, `${month}~`, project);
/** A share indicator, not money: the branches' live `sale` notes after the channels' GP
 *  (`saleMoney`) per branch ("": a sale with no branch), over the entries dated `from`..`to`.
 *  The revenue is the receipts (`plBetween`), which name no branch. */
export function netSalesByBranch(db: Database, from: string, to: string) {
  const net: Record<string, number> = {};
  for (const sale of entries(db, "sale"))
    if (sale.date >= from && sale.date <= to) {
      const money = saleMoney(db.config, sale);
      net[sale.branch] = (net[sale.branch] ?? 0) + money.sales - money.gp;
    }
  return net;
}
type SalesSummaryRow = {
  /** The day (`YYYY-MM-DD`) or the month (`YYYY-MM`); "" on the totals. */
  key: string;
  /** "": a sale with no branch (`noBranch`), and the totals. */
  branch: string;
  /** Pieces sold per product id, of every product (`off` too); a zero is left out. */
  counts: Record<string, number>;
  /** As `byBranch` of `plBetween` reads it: `saleMoney`, before the channels' GP. */
  money: number;
};
/** สรุปยอดขายสาขา: the branches' live `sale` notes dated under `period` (a `YYYY-MM` or a
 *  `YYYY` prefix), one row per day or per month and branch, newest first, then in the order
 *  of the points (`points`, a sale with no point last); only a day or month with a sale. `total` adds
 *  them up, so its money is the period's `byBranch` summed. */
export function branchSalesSummary(
  db: Database,
  period: string,
  by: "day" | "month",
) {
  const list = products(db.config);
  const rows = new Map<string, SalesSummaryRow>();
  const total: SalesSummaryRow = { key: "", branch: "", counts: {}, money: 0 };
  const add = (row: SalesSummaryRow, sale: Entry) => {
    for (const product of list) {
      const qty = productQty(product, sale.values);
      if (qty) row.counts[product.id] = (row.counts[product.id] ?? 0) + qty;
    }
    row.money += saleMoney(db.config, sale).sales;
  };
  for (const sale of entries(db, "sale"))
    if (sale.date.startsWith(period)) {
      const key = sale.date.slice(0, by === "day" ? 10 : 7);
      const id = `${key} ${sale.branch}`;
      if (!rows.has(id))
        rows.set(id, { key, branch: sale.branch, counts: {}, money: 0 });
      add(rows.get(id)!, sale);
      add(total, sale);
    }
  const ids = points(db.config).map((pt) => pt.id);
  const order = (branch: string) => {
    const at = ids.indexOf(branch);
    return at < 0 ? ids.length : at;
  };
  return {
    rows: [...rows.values()].sort(
      (a, b) => b.key.localeCompare(a.key) || order(a.branch) - order(b.branch),
    ),
    total,
  };
}
/** One PO เนื้อ a dispatch draws meat from (`poLines`). */
export type PoLine = { poLotId: string; kg: number };
/** Lines stored as JSON `[{ poLotId, kg }]`; `kg` "" reads as 0. Anything unreadable is no line. */
export function poLines(json = ""): PoLine[] {
  let rows: unknown = [];
  try {
    rows = JSON.parse(json || "[]");
  } catch {}
  return Array.isArray(rows)
    ? rows
        .filter((row) => row && typeof row.poLotId === "string")
        .map((row) => ({ poLotId: row.poLotId, kg: Number(row.kg) || 0 }))
    : [];
}
/** The POs เนื้อ a dispatch drew from. A dispatch saved before several POs (one `poLotId`)
 *  reads as one line of its whole `dispatchKg`. */
export const dispatchLines = (v: Values): PoLine[] =>
  v.poLines
    ? poLines(v.poLines)
    : v.poLotId
      ? [{ poLotId: v.poLotId, kg: num(v, "dispatchKg") }]
      : [];
/** One line of a ใบรับสินค้า (`goodsReceipt`) or a ใบเสนอราคา (`quotation`), as typed: `qty` and
 *  `price` a number or "". `detail`: a quotation line's second, smaller line under its name. */
export type ReceiptLine = {
  name: string;
  detail?: string;
  unit: string;
  qty: string;
  price: string;
};
/** A ใบรับสินค้า's `items` as saved: JSON `[{ name, unit, qty, price }]`, like `poLines`.
 *  Anything unreadable is no line. */
export function receiptLines(json = ""): ReceiptLine[] {
  let rows: unknown = [];
  try {
    rows = JSON.parse(json || "[]");
  } catch {}
  const text = (value: unknown) => (value == null ? "" : String(value));
  return Array.isArray(rows)
    ? rows
        .filter((row) => row && typeof row === "object")
        .map((row) => ({
          name: text(row.name),
          // Only a line that has one: a receipt's lines keep their shape.
          ...(row.detail ? { detail: text(row.detail) } : {}),
          unit: text(row.unit),
          qty: text(row.qty),
          price: text(row.price),
        }))
    : [];
}
/** A ใบรับสินค้า's money: each line's จำนวน × ราคาต่อหน่วย rounded to the satang (null when
 *  either is not typed), their `sum`, VAT at `rate`% of it rounded to the satang, and the
 *  `total`. `rate` is the typed `vatRate`; a receipt saved before it (2026-12-10) has `vat`
 *  "1" for 7% or none for 0. `priced`: some line has an amount. A document only: no other
 *  figure reads these. */
export function receiptTotals(
  items: ReceiptLine[],
  v: { vatRate?: string; vat?: string },
) {
  const figure = (text: string) => (text.trim() ? Number(text) : NaN);
  const amounts = items.map((item) => {
    const amount =
      Math.round(figure(item.qty) * figure(item.price) * 100) / 100;
    return Number.isFinite(amount) ? amount : null;
  });
  const priced = amounts.some((amount) => amount !== null);
  const sum = amounts.reduce<number>(
    (total, amount) => total + (amount ?? 0),
    0,
  );
  const typed = Number(v.vatRate?.trim() || (v.vat === "1" ? 7 : 0));
  const rate = Number.isFinite(typed) && typed > 0 ? typed : 0;
  const tax = Math.round(sum * rate) / 100;
  return { amounts, priced, sum, rate, vat: tax, total: sum + tax };
}
/** One line of a supply PO (`supplyOrder.lines`, Inventory 2026-12-13): an ingredient or a
 *  material by its id, with the code (`sku`), name and unit `mutate` stamped on it, and its
 *  qty and price a unit. A receipt's line (`supplyReceive.lines`) names the item, the qty
 *  received and its `expiry` ("" for none). */
export type SupplyLine = {
  item: string;
  sku: string;
  name: string;
  unit: string;
  qty: number;
  price: number;
  expiry: string;
};
/** Lines stored as JSON, like `poLines`; anything unreadable is no line. */
export function supplyLines(json = ""): SupplyLine[] {
  let rows: unknown = [];
  try {
    rows = JSON.parse(json || "[]");
  } catch {}
  const text = (value: unknown) => (value == null ? "" : String(value));
  return Array.isArray(rows)
    ? rows
        .filter((row) => row && typeof row.item === "string")
        .map((row) => ({
          item: row.item,
          sku: text(row.sku),
          name: text(row.name),
          unit: text(row.unit),
          qty: Number(row.qty) || 0,
          price: Number(row.price) || 0,
          expiry: text(row.expiry),
        }))
    : [];
}
/** A supply PO's state (`supplyOrders`), as the Inventory page badges it. */
export const supplyStatuses = {
  ordered: "รอรับของ",
  received: "รับครบ",
  partial: "รับไม่ครบ",
  cancelled: "ยกเลิก",
} as const;
export type SupplyStatus = keyof typeof supplyStatuses;
/** The live receipt of the supply PO `orderId` (one at most: `mutate` refuses a second). */
export const supplyReceiptOf = (db: Database, orderId: string) =>
  entries(db, "supplyReceive").find((e) => e.values.orderId === orderId);
/** The day `days` after `date` (`YYYY-MM-DD`). */
const plusDays = (date: string, days: number) =>
  new Date(Date.parse(date) + days * 86400000).toISOString().slice(0, 10);
/** Every live supply PO (Inventory 「สั่งซื้อและรับของ」), newest first: its lines with what
 *  arrived (`received`, null before the receipt) and the expiry typed, what it is worth as
 *  ordered (`value`, Σ qty × price) and as received (`receivedValue`); its state: `cancelled`
 *  (an edit set `cancelled`), `ordered` before its receipt, then `received` when every line
 *  came in full, else `partial` (one receipt closes it). `due`: the receipt's day plus the
 *  supplier's credit days (`creditDays` of 「รายชื่อผู้ขาย」, by name; none = the same day),
 *  null before the receipt. */
export function supplyOrders(db: Database) {
  const credit = new Map(
    suppliers(db.config).map((s) => [s.name, s.creditDays ?? 0]),
  );
  return entries(db, "supplyOrder")
    .map((entry) => {
      const v = entry.values;
      const receipt = supplyReceiptOf(db, entry.id);
      const got = supplyLines(receipt?.values.lines);
      const lines = supplyLines(v.lines).map((line) => {
        const r = got.find((g) => g.item === line.item);
        return {
          ...line,
          received: receipt ? (r?.qty ?? 0) : null,
          expiry: r?.expiry ?? "",
        };
      });
      const status: SupplyStatus =
        v.cancelled === "1"
          ? "cancelled"
          : !receipt
            ? "ordered"
            : lines.every((l) => (l.received ?? 0) >= l.qty)
              ? "received"
              : "partial";
      return {
        entry,
        number: v.orderNumber ?? "",
        supplier: v.supplier ?? "",
        to: v.to ?? "",
        lines,
        value: lines.reduce((a, l) => a + l.qty * l.price, 0),
        receivedValue: lines.reduce(
          (a, l) => a + (l.received ?? 0) * l.price,
          0,
        ),
        status,
        receipt,
        due: receipt
          ? plusDays(receipt.date, credit.get(v.supplier ?? "") ?? 0)
          : null,
      };
    })
    .sort((a, b) => byDateAt(b.entry, a.entry));
}
export type SupplyOrder = ReturnType<typeof supplyOrders>[number];
/** The live `purchase` entry of a PO lot. */
const purchaseOf = (db: Database, poLotId: string) =>
  entries(db, "purchase", poLotId).at(-1);
/** The live invoice of a PO เนื้อ (`meatInvoice`) or a PO รมควัน (`smokingInvoice`): one per
 *  PO, `mutate` refuses a second. */
export const invoiceOf = (db: Database, lotId: string) =>
  entries(db, "meatInvoice", lotId).at(-1) ??
  entries(db, "smokingInvoice", lotId).at(-1);
/** A PO เนื้อ's terms: the invoice's meat kg, waste kg and price where it gives them (the real
 *  goods may differ from the PO), else the PO's. */
export function poTerms(db: Database, poLotId: string) {
  const po = purchaseOf(db, poLotId)?.values ?? {};
  const invoice = entries(db, "meatInvoice", poLotId).at(-1)?.values ?? {};
  const pick = (key: string) => num(typed(invoice, key) ? invoice : po, key);
  return {
    meatKg: pick("orderedKg"),
    wasteKg: pick("wasteKg"),
    price: pick("price"),
    /** Null while not typed: then all but the waiting meat is there to smoke, none lost. */
    slicedKg: typed(po, "slicedKg") ? num(po, "slicedKg") : null,
  };
}
/** Whether a dispatch's lines name live POs เนื้อ only and add up to its dispatchKg. `mutate`
 *  refuses a new one that does not; one saved before that rule (or whose PO was deleted since)
 *  can still be off. */
function isLinked(pos: Set<string>, e: Entry) {
  const lines = dispatchLines(e.values);
  if (!lines.length || lines.some((line) => !pos.has(line.poLotId)))
    return false;
  const total = lines.reduce((a, line) => a + line.kg, 0);
  return (
    !typed(e.values, "dispatchKg") ||
    Math.abs(total - num(e.values, "dispatchKg")) < 0.005
  );
}
/** Whether a dispatch is not fully linked to live POs เนื้อ (V2-LOT-03). */
export const isUnlinkedDispatch = (db: Database, e: Entry) =>
  e.kind === "dispatch" &&
  !isLinked(new Set(purchaseLots(db).map((lot) => lot.id)), e);
/** One dispatch round of a PO รมควัน and its steps (entries naming it in `dispatchId`). */
export type Round = {
  dispatch: Entry;
  /** TR-YYYY-NNNN */
  number: string;
  sentKg: number;
  /** Σ cmReceive.receivedKg, and whether one with a weight is jotted. */
  receivedKg: number;
  received: boolean;
  /** receivedKg − sentKg once received (0 = "ตรงกับตอนส่ง"), else null. */
  receiveDiffKg: number | null;
  /** Σ smoked.smokedKg, Σ smoked.boxes. */
  smokedKg: number;
  boxes: number;
  /** The waste base: receivedKg when received, else sentKg. */
  wasteBaseKg: number;
  /** wasteBaseKg − smokedKg once a smoked weight is jotted, else null; and as % of the base. */
  wasteKg: number | null;
  wastePct: number | null;
  /** Σ return.returnKg, Σ return.shippingFee (a round trip, both legs). */
  returnKg: number;
  shippingFee: number;
  /** The round's steps with no live entry. */
  missing: RoundKind[];
};
const roundLabel = (e: Entry) => e.values.transferNumber || e.date;
/** The dispatch rounds of a PO รมควัน, oldest first. A step whose `dispatchId` names no live
 *  dispatch of this lot belongs to no round and counts nowhere. */
export function roundsOf(db: Database, lotId: string): Round[] {
  return entries(db, "dispatch", lotId).map((dispatch) => {
    const of = (kind: RoundKind) =>
      entries(db, kind, lotId).filter(
        (e) => e.values.dispatchId === dispatch.id,
      );
    const sentKg = num(dispatch.values, "dispatchKg");
    const receives = of("cmReceive");
    const received = receives.some((e) => typed(e.values, "receivedKg"));
    const receivedKg = sum(receives, "receivedKg");
    const smoked = of("smoked");
    const smokedKg = sum(smoked, "smokedKg");
    const wasteBaseKg = received ? receivedKg : sentKg;
    const weighed = smoked.some((e) => typed(e.values, "smokedKg"));
    const wasteKg = weighed ? wasteBaseKg - smokedKg : null;
    const returns = of("return");
    return {
      dispatch,
      number: roundLabel(dispatch),
      sentKg,
      receivedKg,
      received,
      receiveDiffKg: received ? receivedKg - sentKg : null,
      smokedKg,
      boxes: sum(smoked, "boxes"),
      wasteBaseKg,
      wasteKg,
      wastePct:
        wasteKg !== null && wasteBaseKg > 0
          ? (wasteKg / wasteBaseKg) * 100
          : null,
      returnKg: sum(returns, "returnKg"),
      shippingFee: sum(returns, "shippingFee"),
      missing: roundKinds.filter((kind) => !of(kind).length),
    };
  });
}
/** The round a new `kind` note on `lotId` starts on: the newest one still missing that step,
 *  else the newest one. Undefined with no dispatch. */
export function defaultRound(db: Database, lotId: string, kind: RoundKind) {
  const rounds = roundsOf(db, lotId);
  return (
    rounds.findLast((round) => round.missing.includes(kind)) ?? rounds.at(-1)
  )?.dispatch;
}
type LotInfo = {
  lot: Lot;
  /** Σ smokeOrder.rawKg: the smoking bought (normally the one PO รมควัน note). */
  capacityKg: number;
  /** Σ dispatchKg over the rounds, and capacityKg − that (below 0 when sent past it). */
  sentKg: number;
  remainingKg: number;
  rounds: Round[];
  /** Totals over the rounds. backKg = Σ smokedKg: what yield, cost and the central stock use. */
  receivedKg: number;
  backKg: number;
  wasteKg: number;
  boxes: number;
  shippingFee: number;
  /** The PO รมควัน's one Chef House invoice: its netPayable. */
  fee: number;
  /** Σ over the dispatches' lines of kg × that PO เนื้อ's price (poTerms; live POs only). */
  meatCost: number;
  /** The steps not done (V2-LOT-01): `dispatch` with no round; a round kind when there is
   *  no round or a round lacks it; `smokingInvoice` with no invoice. */
  missing: CoreLotKind[];
  /** The first dispatch not fully linked (V2-LOT-03): only data saved before the rule, or
   *  whose PO เนื้อ was deleted since. */
  unlinked: Entry | undefined;
  linked: boolean;
  /** Missing steps, each round's missing steps beyond the first, and an unlinked dispatch. */
  yellow: number;
  complete: boolean;
  yield: number | null;
  centralKg: number;
  costPerKg: number | null;
  meatPerBox: number | null;
  costPerBox: number | null;
};
/** V2-CAL-03..06, 08, 16, 17 and the PO รมควัน's status (V2-LOT-01..03). */
export function lotInfo(db: Database, lotId: string): LotInfo {
  const pos = new Set(purchaseLots(db).map((lot) => lot.id));
  const dispatches = entries(db, "dispatch", lotId);
  const rounds = roundsOf(db, lotId);
  const total = (key: "receivedKg" | "smokedKg" | "boxes" | "shippingFee") =>
    rounds.reduce((a, round) => a + round[key], 0);
  const capacityKg = sum(entries(db, "smokeOrder", lotId), "rawKg");
  const sentKg = sum(dispatches, "dispatchKg");
  const backKg = total("smokedKg");
  const shippingFee = total("shippingFee");
  const fee = num(invoiceOf(db, lotId)?.values ?? {}, "netPayable");
  const unlinked = dispatches.find((e) => !isLinked(pos, e));
  const linked = dispatches.length > 0 && !unlinked;
  let meatCost = 0;
  for (const e of dispatches)
    for (const line of dispatchLines(e.values))
      if (pos.has(line.poLotId))
        meatCost += line.kg * poTerms(db, line.poLotId).price;
  const missing = coreLotKinds.filter((kind) =>
    kind === "dispatch"
      ? !rounds.length
      : kind === "smokingInvoice"
        ? !entries(db, kind, lotId).length
        : !rounds.length ||
          rounds.some((round) => round.missing.includes(kind)),
  );
  const roundGaps = rounds.reduce((a, round) => a + round.missing.length, 0);
  const yellow =
    missing.length +
    Math.max(0, roundGaps - missing.filter(isRoundKind).length) +
    (dispatches.length && !linked ? 1 : 0);
  // V2-CAL-05: (meat + the Chef House invoice + shipping) ÷ the weight after smoking.
  const costPerKg =
    linked && backKg > 0 && fee > 0
      ? (meatCost + fee + shippingFee) / backKg
      : null;
  const lot = db.lots.find((lot) => lot.id === lotId)!;
  const box = products(db.config).find((p) => p.id === boxProduct);
  // No meat of this lot's output in the box (0 kg): no cost from it, so boxCost looks on.
  const boxKg = box ? productMeatKg(db.config, box, meatTypeOf(lot)) : 0;
  const meatPerBox = costPerKg === null || !boxKg ? null : costPerKg * boxKg;
  return {
    lot,
    capacityKg,
    sentKg,
    remainingKg: capacityKg - sentKg,
    rounds,
    receivedKg: total("receivedKg"),
    backKg,
    wasteKg: rounds.reduce((a, round) => a + (round.wasteKg ?? 0), 0),
    boxes: total("boxes"),
    shippingFee,
    fee,
    meatCost,
    missing,
    unlinked,
    linked,
    yellow,
    complete: yellow === 0,
    yield: sentKg && backKg ? backKg / sentKg : null,
    // A transfer leaves on its date, received by the branch or not; a draft does not.
    centralKg:
      backKg -
      sum(entries(db, "receive", lotId), "kg") -
      sum(transfers(db, lotId), "qty"),
    costPerKg,
    meatPerBox,
    costPerBox:
      meatPerBox === null
        ? null
        : meatPerBox + (productMoney(db.config, boxProduct).cost ?? 0),
  };
}
/** What a PO รมควัน has left to send, without the dispatch `exceptId` (the one being edited):
 *  what a dispatch form prefills. Below 0 when sent past it. */
export function remainingKg(db: Database, lotId: string, exceptId?: string) {
  return (
    sum(entries(db, "smokeOrder", lotId), "rawKg") -
    sum(
      entries(db, "dispatch", lotId).filter((e) => e.id !== exceptId),
      "dispatchKg",
    )
  );
}
/** The warning a dispatch form shows (never a refusal): "" while `kg` fits what the PO
 *  รมควัน has left, else how far past it. */
export function capacityWarning(
  db: Database,
  lotId: string,
  kg: number,
  exceptId?: string,
) {
  const left = remainingKg(db, lotId, exceptId);
  return kg > left + 0.005
    ? `เกินน้ำหนักของ PO รมควัน ${fmtKg(kg - left)} กก. (เหลือ ${fmtKg(Math.max(0, left))} กก.) แต่ยังบันทึกได้`
    : "";
}
const fmtKg = (x: number) =>
  x.toLocaleString("th-TH", { maximumFractionDigits: 2 });
/** The cost of one standard box sold, from the newest PO รมควัน that has one (V2-CAL-06). */
export function boxCost(db: Database) {
  const info = shipments(db)
    .map((lot) => lotInfo(db, lot.id))
    .findLast((lot) => lot.meatPerBox !== null);
  return info?.meatPerBox == null
    ? null
    : {
        lotId: info.lot.id,
        meat: info.meatPerBox,
        pack: productMoney(db.config, boxProduct).cost ?? 0,
        total: info.costPerBox!,
      };
}
/** V2-CAL-06 per product of 「รายการสินค้า」: its price, and the cost of one piece: its meat
 *  (`productMeatKg`), each kind at the cost per kg of the newest PO รมควัน of that kind that
 *  has one (`lotId`: the first kind's), and its own other cost (0 while none is set). `meat`
 *  and `total` are null while a kind of meat it holds has no such PO to cost it from. */
export function productCosts(db: Database) {
  const infos = shipments(db).map((lot) => lotInfo(db, lot.id));
  const newest = (type: string) =>
    infos.findLast(
      (info) => info.costPerKg !== null && meatTypeOf(info.lot) === type,
    );
  return products(db.config).map((product) => {
    const { price, cost } = productMoney(db.config, product.id);
    let meat: number | null = 0;
    let lotId: string | null = null;
    for (const type of meatTypes(db.config)) {
      const kg = productMeatKg(db.config, product, type.id);
      if (!kg) continue;
      const lot = newest(type.id);
      lotId ??= lot?.lot.id ?? null;
      meat = lot && meat !== null ? meat + lot.costPerKg! * kg : null;
    }
    const other = cost ?? 0;
    return {
      id: product.id,
      name: product.name,
      price,
      meat,
      other,
      total: meat === null ? null : meat + other,
      lotId,
    };
  });
}
/** V2-CAL-07: what a PO เนื้อ holds (its meat kg, the invoice's when it gives one), what went to
 *  the smoker from it (its lines on every dispatch, without `exceptId`: the one being edited),
 *  and what the seller still holds. The meat waiting for the Owner (`wasteKg`) is part of the
 *  meat kg (bought and priced with it) but never sent: 1000 kg with 100 waiting leaves 900 to
 *  send. Once the sliced weight is typed, that is what there is to send, and what slicing lost
 *  is `lossKg` (Waste): 1100 bought, 900 sliced, 100 waiting → 100 lost. `wastePending`: meat
 *  waiting and no `ownerWasteReceive` jotted yet. */
export function poInfo(db: Database, poLotId: string, exceptId?: string) {
  const terms = poTerms(db, poLotId);
  let sentKg = 0;
  const lotIds = new Set<string>();
  for (const e of entries(db, "dispatch")) {
    if (e.id === exceptId) continue;
    for (const line of dispatchLines(e.values))
      if (line.poLotId === poLotId) {
        sentKg += line.kg;
        lotIds.add(e.lotId);
      }
  }
  const received = entries(db, "ownerWasteReceive", poLotId);
  return {
    orderedKg: terms.meatKg,
    price: terms.price,
    sentKg,
    heldKg: (terms.slicedKg ?? terms.meatKg - terms.wasteKg) - sentKg,
    slicedKg: terms.slicedKg,
    lossKg:
      terms.slicedKg === null
        ? null
        : terms.meatKg - terms.slicedKg - terms.wasteKg,
    lotIds: [...lotIds],
    wasteKg: terms.wasteKg,
    wasteReceivedKg: sum(received, "receivedKg"),
    wastePending: terms.wasteKg > 0 && !received.length,
    invoice: entries(db, "meatInvoice", poLotId).at(-1),
  };
}
/** The meat lines of the Stock page before the branches: what each PO เนื้อ still holds at
 *  the seller (V2-CAL-07), what each PO รมควัน holds in the central warehouse (V2-CAL-08),
 *  only those with some, and each round sent to smoke with no after-smoking weight jotted
 *  (`waiting`): its meat counts nowhere until that note is jotted. A lot carried over from the old workbook (`old`) holds no stock:
 *  backdated stock is never the true one, so stock starts from what is jotted from now on.
 *  Cost and money still read `poInfo` / `lotInfo`. */
export function meatStock(db: Database) {
  return {
    held: purchaseLots(db)
      .filter((lot) => !lot.old)
      .map((lot) => ({ lot, kg: poInfo(db, lot.id).heldKg }))
      .filter((po) => po.kg > 0),
    central: shipments(db)
      .filter((lot) => !lot.old)
      .map((lot) => lotInfo(db, lot.id))
      .filter((info) => info.backKg > 0),
    waiting: shipments(db)
      .filter((lot) => !lot.old)
      .flatMap((lot) =>
        roundsOf(db, lot.id)
          .filter((round) => round.wasteKg === null)
          .map((round) => ({ lot, round })),
      ),
  };
}
/** Where a meat transfer with no PO (`values.meatType`) leaves from: its `from`, but the
 *  central warehouse for one saved before 2026-12-09 (from Foodiva, or none): those took the
 *  meat from the central pool. */
export const meatSource = (e: Entry) =>
  e.values.from && e.values.from !== foodivaPlace
    ? e.values.from
    : centralPlace;
/** The confirmed `transfer` notes (A1, T09): a draft (`values.draft` "1") moves nothing until
 *  it is confirmed. Every reader of stock reads transfers through this. */
export const transfers = (db: Database, lotId?: string) =>
  entries(db, "transfer", lotId).filter((e) => e.values.draft !== "1");
/** The live receipt (`transferReceive`) of a transfer: the destination branch's own. */
export const receiptOf = (db: Database, transfer: Entry) =>
  entries(db, "transferReceive", undefined, transfer.values.to).find(
    (e) => e.values.transferId === transfer.id,
  );
export type Arrival = {
  /** What arrived at `to`: the sent qty, or the receipt's `receivedQty`; 0 while none. */
  qty: number;
  /** The day it arrived; null while in transit. */
  date: string | null;
  /** The entry it arrived by (the transfer, or its receipt); undefined while in transit. */
  on?: Entry;
  /** The live receipt, for a transfer sent with `receipt`. */
  receipt?: Entry;
  /** ระหว่างส่ง: the sent qty while no live receipt exists. */
  inTransit: number;
  /** ค้างตรวจ: sent − received until the Owner fills the receipt's `checkNote`. */
  toCheck: number;
};
/** A2 (T10): how a confirmed `transfer` reaches its `to`. The source drops the whole `qty` on
 *  the send date. One sent with `receipt` (to a branch, since 2026-12-12) arrives as its live
 *  receipt says: `receivedQty` on the receipt's date, and nothing before. What fell short is
 *  ค้างตรวจ until the receipt's `checkNote` is filled; no place holds those units. Any other
 *  transfer (an old one, or one into the central warehouse) arrives whole on its own date. */
export function arrival(db: Database, transfer: Entry): Arrival {
  const sent = num(transfer.values, "qty");
  if (transfer.values.receipt !== "1")
    return {
      qty: sent,
      date: transfer.date,
      on: transfer,
      inTransit: 0,
      toCheck: 0,
    };
  const receipt = receiptOf(db, transfer);
  if (!receipt) return { qty: 0, date: null, inTransit: sent, toCheck: 0 };
  const qty = num(receipt.values, "receivedQty");
  return {
    qty,
    date: receipt.date,
    on: receipt,
    receipt,
    inTransit: 0,
    toCheck: (receipt.values.checkNote ?? "").trim()
      ? 0
      : Math.max(0, sent - qty),
  };
}
/** 2026-12-13: a confirmed move's state at its `to`: `wait` while its receipt is not in
 *  (ระหว่างทาง), `bad` when the receipt fell short of what was sent (รับไม่ครบ, its `note`
 *  saying why), else `ok`: received whole, or one that needs no receipt (into the central
 *  warehouse, or saved before T10). `received` is null while waiting. */
export function transferStatus(
  db: Database,
  transfer: Entry,
): {
  status: TransferStatus;
  sent: number;
  received: number | null;
  reason: string;
  receipt?: Entry;
} {
  const got = arrival(db, transfer);
  const sent = num(transfer.values, "qty");
  if (got.date === null)
    return { status: "wait", sent, received: null, reason: "" };
  return {
    status: got.qty < sent ? "bad" : "ok",
    sent,
    received: got.qty,
    reason: got.receipt?.values.note ?? "",
    receipt: got.receipt,
  };
}
/** The live `stockAdjust` notes that confirm a count (`countId`, 2026-12-13): each adds the
 *  count's difference (`delta`) at its place. */
export const countAdjusts = (db: Database) =>
  entries(db, "stockAdjust").filter((e) => !!e.values.countId);
/** A count's state (2026-12-13): `confirmed` once a live adjustment names it; `matched` with
 *  no difference and nothing damaged; `superseded` once a later live count of the same item
 *  at the same place is in; `recount` when the Owner sent it back (`recountNote`); else
 *  `pending`, waiting for the Owner. */
export function countStatus(db: Database, count: Entry): CountStatus {
  if (countAdjusts(db).some((e) => e.values.countId === count.id))
    return "confirmed";
  const v = count.values;
  if (num(v, "qty") === num(v, "before") && !(num(v, "damaged") > 0))
    return "matched";
  // Of two saved in the same instant, the later in the log.
  const seq = (e: Entry) => db.entries.findIndex((x) => x.id === e.id);
  if (
    entries(db, "stockCount").some(
      (e) =>
        e.id !== count.id &&
        e.values.place === v.place &&
        e.values.item === v.item &&
        (byDateAt(e, count) || seq(e) - seq(count)) > 0,
    )
  )
    return "superseded";
  return (v.recountNote ?? "").trim() ? "recount" : "pending";
}
/** The confirmed transfers to `branch` still waiting for its receipt (ระหว่างส่ง), oldest
 *  first. */
export const pendingTransfers = (db: Database, branch: string) =>
  transfers(db)
    .filter(
      (e) =>
        e.values.to === branch && e.values.receipt === "1" && !receiptOf(db, e),
    )
    .sort(byDateAt);
/** ค้างตรวจ: the received transfers that fell short of what was sent and whose receipt has no
 *  `checkNote` yet, oldest first, each with its `arrival`. */
export const uncheckedTransfers = (db: Database) =>
  transfers(db)
    .map((transfer) => ({ transfer, ...arrival(db, transfer) }))
    .filter((t) => t.toCheck > 0)
    .sort((a, b) => byDateAt(a.transfer, b.transfer));
/** Manual central stock, kept apart from PO quantities and costs: the meat added or set
 *  directly, less the meat moved out of the central warehouse with no PO, plus the meat moved
 *  back into it, each on its date. */
export function directMeatStock(
  db: Database,
  meatType: string,
  date = "9999-12-31",
) {
  const moved = transfers(db).filter(
    (e) => !e.lotId && e.values.meatType === meatType && e.date <= date,
  );
  return (
    sum(
      entries(db, "meatStock").filter(
        (e) => e.values.meatType === meatType && e.date <= date,
      ),
      "qty",
    ) +
    sum(
      countAdjusts(db).filter(
        (e) =>
          e.values.item === meatType &&
          e.values.warehouse === centralPlace &&
          e.date <= date,
      ),
      "qty",
    ) -
    sum(
      moved.filter((e) => meatSource(e) === centralPlace),
      "qty",
    ) +
    sum(
      moved.filter((e) => e.values.to === centralPlace),
      "qty",
    )
  );
}
/** All meat ready to allocate in the central warehouse, from POs and direct notes. */
export function centralMeatStock(db: Database, meatType: string) {
  return (
    directMeatStock(db, meatType) +
    meatStock(db)
      .central.filter((info) => meatTypeOf(info.lot) === meatType)
      .reduce((total, info) => total + info.centralKg, 0)
  );
}
/** The kg a dispatch form prefills for a PO เนื้อ just added to its lines: what that PO still
 *  holds (without the dispatch being edited, `exceptId`), capped by what the other lines still
 *  leave of `targetKg` (the typed dispatchKg). With no target: all it holds. Never below 0.
 *  Target 1000, PO-001 holds 500, PO-002 holds 600: PO-001 → 500, then PO-002 → 500. */
export function prefillLineKg(
  db: Database,
  poLotId: string,
  lines: { poLotId: string; kg: number | string }[],
  targetKg?: number | null,
  exceptId?: string,
): number {
  const held = poInfo(db, poLotId, exceptId).heldKg;
  if (!targetKg || !(targetKg > 0)) return Math.max(0, held);
  const others = lines
    .filter((line) => line.poLotId !== poLotId)
    .reduce((a, line) => a + (Number(line.kg) || 0), 0);
  return Math.max(0, Math.min(held, targetKg - others));
}
/** The smoke service rate per kg for `kg` (Settings tiers): from 1,500 kg, from 1,000, below. */
export function smokeServiceRate(config: Values, kg: number) {
  if (kg >= 1500) return num(config, "smokeRate1500");
  if (kg >= 1000) return num(config, "smokeRate1000");
  return num(config, "smokeRate");
}
/** The number the next document of `kind` gets, as `mutate` issues it on `date`: PO เนื้อ
 *  `PO-YYYY-NNNN`, PO รมควัน `SO-YYYY-NNNN` (the lot's number and the entry's orderNumber),
 *  dispatch `TR-YYYY-NNNN`, return `TR-YYYY-RNNNN`, ใบรับสินค้า `GR-YYYY-NNNN`, ใบเสนอราคา
 *  `QT-YYYY-NNNN`, a transfer `MV-YYYY-NNNN`, a supply PO `PS-YYYY-NNNN`. Deleted ones count: a number is never given
 *  twice. Null for a kind with no number. A draft shows it; the saved one may differ when
 *  another device saved first. */
export function nextNumberPreview(
  db: Database,
  kind: EntryKind,
  date: string,
): string | null {
  const year = date.slice(0, 4);
  const pad = (count: number) => String(count).padStart(4, "0");
  const of = (k: EntryKind) =>
    pad(db.entries.filter((e) => e.kind === k).length + 1);
  if (kind === "purchase")
    return `PO-${year}-${pad(db.lots.filter((lot) => !lot.kind).length + 1)}`;
  if (kind === "smokeOrder")
    return `SO-${year}-${pad(db.lots.filter((lot) => lot.kind).length + 1)}`;
  if (kind === "dispatch") return `TR-${year}-${of("dispatch")}`;
  if (kind === "return") return `TR-${year}-R${of("return")}`;
  const papers = {
    goodsReceipt: ["GR", "receiptNumber"],
    quotation: ["QT", "quotationNumber"],
    transfer: ["MV", "transferNumber"],
    supplyOrder: ["PS", "orderNumber"],
  } as const;
  if (
    kind === "goodsReceipt" ||
    kind === "quotation" ||
    kind === "transfer" ||
    kind === "supplyOrder"
  ) {
    // One past the highest of the year, a deleted one's included: a number is never reused.
    const [code, key] = papers[kind];
    const prefix = `${code}-${year}-`;
    const held = db.entries
      .filter((e) => e.kind === kind && e.values[key]?.startsWith(prefix))
      .map((e) => Number(e.values[key].slice(prefix.length)) || 0);
    return prefix + pad(Math.max(0, ...held) + 1);
  }
  return null;
}

/** What a stock card (`stockCard`) calls each kind of move. */
export const stockTypes = {
  buy: "ซื้อเข้า",
  set: "ตั้งยอด/นับ",
  out: "ย้ายออก",
  in: "รับจากการย้าย",
  sale: "ขาย",
  gift: "กล่องแจก",
  received: "รับเพิ่ม",
  used: "ใช้ไป",
  waste: "Waste",
  smoked: "รับจากรมควัน",
  meatAdjust: "ปรับยอด",
  /** A receipt short of what was sent (ค้างตรวจ): the shop as a whole holds it no more. */
  short: "รับขาด",
  /** A count's difference the Owner confirmed, when it adds; one that takes is `waste`. */
  count: "ปรับยอดจากการนับ",
  /** What a supply PO's receipt brought in (`supplyReceive`). */
  po: "รับเข้า (PO)",
} as const;
/** One SKU's quantity into (+) or out of (−) a place: "central" or a branch name. */
export type StockMove = {
  sku: string;
  place: string;
  qty: number;
  date: string;
  at: string;
  /** Its note's place in the log (an edit keeps the note's): orders the moves of one day. */
  seq: number;
  /** A `stockAdjust`: `qty` is the balance the place holds then (a branch's: at the end of
   *  `date`), not a change. Not on a confirmed count's (`delta`): that one is a change. */
  set?: boolean;
  /** The note that moved it: the expense, the stockAdjust or the transfer (both legs). */
  entryId: string;
  /** How a stock card names it (`stockCard`), and what it names beside it. */
  type: string;
  ref: string;
  /** A leg of a transfer between two places: the shop as a whole holds it all the same. */
  internal?: boolean;
};
/** Every move of SKU stock in the log: what an `expense` of the shop project bought goes into
 *  its warehouse (the central one unless it names a branch; a cancelled row buys nothing), and
 *  a confirmed `transfer` (`transfers`) leaves `from` on its date and arrives at `to` as
 *  `arrival` says: on its date, or for one sent with `receipt` the received qty on the
 *  receipt's date and nothing before (an old `transferReceive` moves nothing). The Owner's
 *  `stockAdjust` sets the balance at its `warehouse` to its `qty` (`set`): whoever reads
 *  the moves (`stockLines`, `branchItem`) walks them in date order and counts the difference
 *  from the balance before, so a set balance holds whatever is backdated. At the central
 *  warehouse a move of the set's own day saved after it applies on top (ledger `moveOrder`);
 *  a branch's set balance is still its day's end (`branchDays`). Only a
 *  SKU with a typed quantity moves. Nothing is refused: a balance may go below zero.
 *  ponytail: walks the expenses and transfers per call; cache per log (as entryIndex) if a
 *  long one gets slow. */
export function stockMoves(db: Database) {
  const moves: StockMove[] = [];
  const seq = new Map(db.entries.map((e, i) => [e.id, i]));
  const move = (
    v: Values,
    place: string,
    sign: number,
    on: Entry,
    of: Entry,
    type: string,
    ref: string,
    set?: boolean,
  ) => {
    if (place)
      moves.push({
        sku: v.sku,
        place,
        // + 0: a transfer of 0 is never −0.
        qty: sign * num(v, "qty") + 0,
        date: on.date,
        at: on.at,
        seq: seq.get(of.id) ?? 0,
        set,
        entryId: of.id,
        type,
        ref,
        ...(of.kind === "transfer" && { internal: true }),
      });
  };
  for (const e of entries(db, "expense")) {
    const v = e.values;
    if (
      v.sku &&
      typed(v, "qty") &&
      v.purpose === "project" &&
      (v.project ?? "").trim() === shopProject &&
      v.status !== "cancelled"
    )
      move(
        v,
        v.warehouse || centralPlace,
        1,
        e,
        e,
        stockTypes.buy,
        v.reference || v.vendor || "",
      );
  }
  // The Owner's set balance at one place (adjustStock), or a count's confirmed difference
  // (`delta`, 2026-12-13): added, never written over; one that takes is Waste.
  for (const e of entries(db, "stockAdjust"))
    if (e.values.sku && typed(e.values, "qty")) {
      const delta = e.values.delta === "1";
      move(
        e.values,
        e.values.warehouse || centralPlace,
        1,
        e,
        e,
        !delta
          ? stockTypes.set
          : num(e.values, "qty") < 0
            ? stockTypes.waste
            : stockTypes.count,
        e.values.note ?? "",
        !delta || undefined,
      );
    }
  // A supply PO's receipt brings each line's qty received into the PO's `to`, on its day; a
  // cancelled PO's brings nothing (mutate refuses one anyway).
  for (const o of supplyOrders(db))
    if (o.receipt && o.status !== "cancelled")
      for (const line of o.lines)
        if (line.sku && line.received)
          move(
            { sku: line.sku, qty: String(line.received) },
            o.to,
            1,
            o.receipt,
            o.receipt,
            stockTypes.po,
            [o.number, o.supplier].filter(Boolean).join(" "),
          );
  for (const e of transfers(db)) {
    const v = e.values;
    if (!v.sku || !typed(v, "qty")) continue;
    move(v, v.from, -1, e, e, stockTypes.out, placeLabel(v.to ?? ""));
    const got = arrival(db, e);
    if (got.on)
      move(
        { ...v, qty: String(got.qty) },
        v.to,
        1,
        got.on,
        e,
        stockTypes.in,
        placeLabel(v.from),
      );
  }
  return { moves };
}
/** The material list in use: the one Settings last saved (`configMaterials`) with the
 *  branches' live `stockItem` notes since then laid over it in log order. One naming an id of
 *  the list renames that row or changes its unit; any other adds a row. A Settings save holds
 *  the list as it stood then (`materialListAfter` names the last note in it), so only later
 *  notes apply. Both branches read one list: each receives every `stockItem` note.
 *  ponytail: walks the log per call; cache per log (as entryIndex) if a long one gets slow. */
export function materialList(db: Database): Material[] {
  const list = configMaterials(db.config);
  const notes = db.entries.filter((e) => e.kind === "stockItem");
  const from = notes.findIndex((e) => e.id === db.config.materialListAfter) + 1;
  for (const { id, values: v } of notes.slice(from)) {
    if (isVoided(db, id)) continue;
    const row = list.find((m) => m.id === v.id);
    if (row) Object.assign(row, { name: v.name, unit: v.unit || row.unit });
    else
      list.push({
        id: v.id,
        code: v.sku ?? "",
        name: v.name,
        unit: v.unit || "ชิ้น",
      });
  }
  return list;
}
/** The ids of the Stock page's sheet (each kind of meat, each ingredient); every other id is
 *  a material's (the Inventory page's). */
export const sheetOf = (itemId: string): Sheet =>
  isMeatItem(itemId) || isIngredientItem(itemId) ? "meat" : "materials";
/** The rows of a daily sheet, each with its unit: each kind of meat (「รายการเนื้อ」) then each
 *  ingredient (「รายการวัตถุดิบ」), or the material list. The rows of 2026-10-14 and before
 *  (raw rice, chili) are gone: nothing brought stock into them. */
export function sheetItems(db: Database, sheet: Sheet): Material[] {
  if (sheet === "materials") return materialList(db);
  const referenced = new Set<string>();
  for (const lot of shipments(db))
    if (!lot.values.outputMeatType) referenced.add(meatTypeOf(lot));
  for (const e of liveEntries(db)) {
    if (e.kind === "config") continue;
    if (
      e.role === "branch" ||
      (e.kind === "stockAdjust" && e.branch) ||
      (e.kind === "transfer" &&
        e.values.draft !== "1" &&
        !!pointOf(db.config, e.values.to ?? ""))
    ) {
      if (e.values.meatType) referenced.add(e.values.meatType);
      if (e.values.item) referenced.add(e.values.item);
      if (e.lotId)
        referenced.add(meatTypeOf(db.lots.find((lot) => lot.id === e.lotId)));
      for (const key of Object.keys(e.values))
        if (/^(received|used|waste|reason)\./.test(key))
          referenced.add(key.slice(key.indexOf(".") + 1));
    }
  }
  return [
    ...meatTypes(db.config)
      .filter((type) => type.stage === "cooked" || referenced.has(type.id))
      .map((type) => ({
        id: type.id,
        code: "",
        name: type.name,
        unit: "กก.",
        removed: type.removed,
      })),
    ...ingredientList(db.config),
  ];
}
/** The live `daily` note of `branch` for `sheet` on `date`: the one a sheet saved again for
 *  that day edits (the latest, should a day hold two). */
export const sheetNote = (
  db: Database,
  kind: "daily",
  branch: string,
  sheet: Sheet,
  date: string,
) =>
  entries(db, kind, undefined, branch, date).findLast(
    (e) => e.values.sheet === sheet,
  );
/** What a branch's `kind` notes of `sheet` say, per date. Two notes of one day read as one,
 *  the later winning for the keys it holds. */
function sheetDays(
  db: Database,
  kind: "daily",
  branch: string,
  sheet: Sheet,
  /** Filled with each day's latest note id (`sheetNote`'s), when given. */
  ids?: Map<string, string>,
) {
  const days = new Map<string, Values>();
  for (const e of entries(db, kind, undefined, branch))
    if (e.values.sheet === sheet) {
      days.set(e.date, { ...days.get(e.date), ...e.values });
      ids?.set(e.date, e.id);
    }
  return days;
}
/** What a `sale` or an `influencerBox` note of these `values` takes of an item by itself
 *  (V2-CAL-10, the recipe cut of 2026-12-13): over every product, its pieces sold and given
 *  away × the product's quantity of the item, the meat too, and for the chili the
 *  `chiliAddons` of a note saved when tubes sold apart had their own field. */
export const noteTakes = (list: Product[], itemId: string, values: Values) =>
  // Divided last: 27 boxes of 120 g are 3.24 kg, not 27 × 0.12.
  list.reduce(
    (a, p) =>
      a +
      (productQty(p, values) + giftQty(p, values)) * (p.items.get(itemId) ?? 0),
    0,
  ) /
    (isGramItem(itemId) ? 1000 : 1) +
  (itemId === "chili" ? Number(values.chiliAddons) || 0 : 0);
/** One item of a branch's stock on `date`, as its daily sheet reads (V2-CAL-10):
 *  `remaining = opening + autoReceived + received − used − sold + adjusted`.
 *  - `opening` ("ยกมา"): the balance at the start of the day, the day before's remaining
 *    carried forward. Every item starts from 0: a branch starts empty, and an `opening` note
 *    (retired 2026-10-14, it counted what had just come in twice) is not read.
 *  - `autoReceived`: what came in by itself that day: the meat a `receive` took in (not from
 *    an old lot, which holds no stock), a payment's `item` + `qty` stamped with the branch, and
 *    for a material or an ingredient what the warehouses moved in or out of it under its SKU
 *    (`stockMoves`), and a transfer of meat as `arrival` says: one waiting for the branch's
 *    receipt is not in yet; the receipt brings what it counted, on its own date.
 *  - `adjusted`: on a day the Owner set the branch's balance (`stockAdjust`, the latest of the
 *    day), the difference that makes the day end on it, worked out from everything before.
 *  - `received`, `used`, `waste`, `reason`: what the day's `daily` note says. Waste is part of
 *    `used`, never taken off again.
 *  - `sold`: what the branch's live `sale` and `influencerBox` notes of the day took by
 *    themselves, beside `used`: over every product (`products`), the note's count of it × the
 *    product's quantity of the item (grams read as kg for `isGramItem`), and for the chili the
 *    `chiliAddons` of a note saved when tubes sold apart had their own field, tube for tube.
 *    A day with such a note and no sheet counts all the same. Never the meat (2026-10-14):
 *    it is weighed and never as exact as the recipe, so the branch types it in `used`.
 *  - `weigh`: the meat, on a day whose sales and gift boxes held some: the sheet asks the
 *    branch to type the weight used.
 *  - `saved`: whether the day has a `daily` note of the item's sheet.
 *  - `set`: whether anything moved the item in or out by `date`. Until then its 0 is
 *    "ยังไม่ตั้งยอด", not "หมด".
 *  Nothing is refused: `remaining` may go below zero.
 *  T15: each note takes by the recipe as it stood on the note's date (`products(config, date)`).
 *  ponytail: walks the branch's notes per call; cache per log (as entryIndex) if a long one
 *  gets slow. */
export function branchItem(
  db: Database,
  branch: string,
  itemId: string,
  date: string,
  moves?: StockMove[],
) {
  const upTo = branchDays(db, branch, itemId, moves).days.filter(
    (day) => day.date <= date,
  );
  const now = upTo.at(-1)?.date === date ? upTo.at(-1) : undefined;
  const opening = now ? now.opening : (upTo.at(-1)?.remaining ?? 0);
  return {
    opening,
    autoReceived: now?.autoReceived ?? 0,
    received: now?.received ?? 0,
    used: now?.used ?? 0,
    sold: now?.sold ?? 0,
    adjusted: now?.adjusted ?? 0,
    waste: now?.waste ?? 0,
    reason: now?.reason ?? "",
    remaining: now?.remaining ?? opening,
    saved: !!now?.saved,
    set: upTo.some((day) => day.set),
    weigh: !!now?.weigh,
  };
}
/** A move a stock card lists (`stockCard`): `qty` in (+) or out (−) of a place. `internal`: a
 *  leg of a move between two places of the shop. */
export type StockEvent = {
  date: string;
  type: string;
  ref: string;
  qty: number;
  entryId: string;
  internal?: boolean;
};
/** Every day of one item of a branch's stock (`branchItem` reads one), oldest first: a day with
 *  anything in, out, typed or set, its figures as `branchItem` gives them and `remaining` the
 *  next day's `opening`. `dailyId`: the day's live `daily` note of the item's sheet; `setId`:
 *  the Owner's `stockAdjust` that sets the day's end. `events`: each note behind `autoReceived`
 *  and `sold`, one by one (the figures typed on a sheet are the day's own). */
export function branchDays(
  db: Database,
  branch: string,
  itemId: string,
  /** `stockMoves(db).moves`, when the caller already has them. */
  moves = stockMoves(db).moves,
) {
  const sheet = sheetOf(itemId);
  const auto = new Map<string, number>();
  const events: StockEvent[] = [];
  const add = (
    day: string,
    qty: number,
    event: Omit<StockEvent, "date" | "qty">,
  ) => {
    auto.set(day, (auto.get(day) ?? 0) + qty);
    events.push({ date: day, qty, ...event });
  };
  /** The Owner's set balance of a day at the branch (`stockAdjust`), the latest saved. */
  const sets = new Map<string, { qty: number; at: string; entryId: string }>();
  const lots = new Map(db.lots.map((lot) => [lot.id, lot]));
  if (isMeatItem(itemId)) {
    const old = (lotId: string) => !!lots.get(lotId)?.old;
    // Each kind of meat apart: a Lot's is its own, a receipt with no Lot says which.
    const ofKind = (e: Entry) =>
      (e.lotId
        ? meatTypeOf(lots.get(e.lotId))
        : e.values.meatType || meatItem) === itemId;
    for (const e of entries(db, "receive", undefined, branch))
      if (!old(e.lotId) && ofKind(e))
        add(e.date, num(e.values, "kg"), {
          type: stockTypes.in,
          ref: lots.get(e.lotId)?.poId ?? "",
          entryId: e.id,
          // From a PO รมควัน the centre's stock: a receipt with none is the branch's alone.
          internal: !!e.lotId,
        });
    // Meat sent to the branch (on a PO รมควัน or none), as it arrived (`arrival`).
    for (const e of transfers(db))
      if (
        (e.lotId || e.values.meatType) &&
        e.values.to === branch &&
        !old(e.lotId) &&
        ofKind(e)
      ) {
        const got = arrival(db, e);
        if (got.on)
          add(got.on.date, got.qty, {
            type: stockTypes.in,
            ref: lots.get(e.lotId)?.poId ?? "",
            entryId: e.id,
            internal: true,
          });
      }
    // Meat the branch sent on (a transfer with no PO from it), on the transfer's date.
    for (const e of transfers(db))
      if (
        !e.lotId &&
        e.values.meatType &&
        e.values.from === branch &&
        ofKind(e)
      )
        add(e.date, -num(e.values, "qty"), {
          type: stockTypes.out,
          ref: placeLabel(e.values.to ?? ""),
          entryId: e.id,
          internal: true,
        });
  }
  for (const e of entries(db, "pay", undefined, branch))
    if (e.values.item === itemId)
      add(e.date, num(e.values, "qty"), {
        type: stockTypes.buy,
        ref: e.values.detail ?? "",
        entryId: e.id,
      });
  const sku = (
    isIngredientItem(itemId)
      ? ingredientList(db.config)
      : sheet === "materials"
        ? materialList(db)
        : meatTypes(db.config)
  ).find((m) => m.id === itemId)?.code;
  if (sku)
    for (const move of moves)
      if (move.sku !== sku || move.place !== branch) continue;
      else if (!move.set)
        add(move.date, move.qty, {
          type: move.type,
          ref: move.ref,
          entryId: move.entryId,
          internal: move.internal,
        });
      else if ((sets.get(move.date)?.at ?? "") <= move.at)
        sets.set(move.date, move);
  // 2026-12-13: the sales and gifts cut every item of their recipe, the meat too; the daily
  // sheet is gone (an old `daily` note still reads in the log, it moves no stock).
  const listOn = productsOn(db.config);
  const taken = new Map<string, number>();
  for (const kind of ["sale", "influencerBox"] as const)
    for (const e of entries(db, kind, undefined, branch)) {
      const qty = noteTakes(listOn(e.date), itemId, e.values);
      if (!qty) continue;
      taken.set(e.date, (taken.get(e.date) ?? 0) + qty);
      events.push({
        date: e.date,
        type: kind === "sale" ? stockTypes.sale : stockTypes.gift,
        ref: e.values.influencer ?? e.values.giftTo ?? "",
        qty: -qty,
        entryId: e.id,
      });
    }
  let opening = 0;
  const days = [...new Set([...auto.keys(), ...taken.keys(), ...sets.keys()])]
    .sort()
    .map((date) => {
      /* A day's own figures after `opening`: in by itself, taken by the sales, and what the
       * Owner's set balance of the day changed (`adjusted`: it is what the day ends with,
       * whatever else the day holds). The sheet's figures are 0. */
      const moved = {
        autoReceived: auto.get(date) ?? 0,
        received: 0,
        used: 0,
        sold: taken.get(date) ?? 0,
      };
      const left = opening + moved.autoReceived - moved.sold;
      const target = sets.get(date);
      const adjusted = target ? target.qty - left : 0;
      const day = {
        date,
        opening,
        ...moved,
        adjusted,
        waste: 0,
        reason: "",
        remaining: left + adjusted,
        saved: false,
        set: !!target || Object.values({ ...moved, adjusted }).some(Boolean),
        weigh: false,
        dailyId: undefined as string | undefined,
        setId: target?.entryId,
      };
      opening = day.remaining;
      return day;
    });
  return { days, events };
}
/** The sale form's preview (V2-BR-13): what a sale of these `values` takes from the branch's
 *  stock and what is left of each item on `date` once it is saved, a line per item of the
 *  branch's sheets that the typed products hold. `saved`: the note being edited, which the
 *  stock already counts when its date is not after `date`. The meat is cut by the recipe too
 *  (2026-12-13): `weigh` is always false. `saleShortage` (ledger.ts) adds the cost. */
export function salePreview(
  db: Database,
  branch: string,
  values: Values,
  date: string,
  saved?: Entry,
) {
  // T15: the recipe of the sale's day; the saved note took by its own day's.
  const list = products(db.config, date);
  const savedList = saved && products(db.config, saved.date);
  return sheets
    .flatMap((sheet) => sheetItems(db, sheet))
    .flatMap((item) => {
      const take = noteTakes(list, item.id, values);
      if (!take) return [];
      const line = { id: item.id, name: item.name, unit: item.unit, take };
      const own =
        saved && savedList && saved.date <= date
          ? noteTakes(savedList, item.id, saved.values)
          : 0;
      const left = branchItem(db, branch, item.id, date).remaining + own - take;
      return [{ ...line, left, weigh: false }];
    });
}
/** For the Owner's Overview: a branch's waste over the 7 days ending on `date`. `saved`: how
 *  many of those days have a saved sheet, per sheet. `items`: every item with some waste, its
 *  total and each day's figure with its reason, newest first. */
export function wasteWeek(db: Database, branch: string, date: string) {
  const saved = { meat: 0, materials: 0 };
  const items: (Material & {
    total: number;
    days: { date: string; waste: number; reason: string }[];
  })[] = [];
  for (const sheet of sheets) {
    const daily = sheetDays(db, "daily", branch, sheet);
    const week = Array.from({ length: 7 }, (_, back) =>
      new Date(Date.parse(date) - back * 86400000).toISOString().slice(0, 10),
    ).filter((day) => daily.has(day));
    saved[sheet] = week.length;
    for (const item of sheetItems(db, sheet)) {
      const days = week
        .map((day) => ({
          date: day,
          waste: num(daily.get(day)!, `waste.${item.id}`),
          reason: daily.get(day)![`reason.${item.id}`] ?? "",
        }))
        .filter((line) => line.waste > 0);
      if (days.length)
        items.push({
          ...item,
          total: days.reduce((a, line) => a + line.waste, 0),
          days,
        });
    }
  }
  return { saved, items };
}
type SupplierBalance = {
  supplier: string;
  billed: number;
  paid: number;
  left: number;
};
/** V2-CAL-13: per supplier, the bills (a PO เนื้อ's Invoice Foodiva, a PO รมควัน's Chef House invoice, a supply PO received, a payment's
 *  "ยอดเต็มจำนวน") less the payments naming it. Only suppliers with a bill are listed. */
export function supplierBalances(
  db: Database,
  /** As of this day: only the bills and payments dated on or before it. */
  on = "9999-12-31",
): SupplierBalance[] {
  const all = new Map<string, { billed: number; paid: number; on: boolean }>();
  const of = (supplier: string) => {
    if (!all.has(supplier))
      all.set(supplier, { billed: 0, paid: 0, on: false });
    return all.get(supplier)!;
  };
  const bill = (supplier: string, amount: number) => {
    of(supplier).billed += amount;
    of(supplier).on = true;
  };
  // A PO เนื้อ's invoice (or, saved before meatInvoice, the PO's own Invoice amount).
  for (const e of entries(db, "purchase")) {
    const invoice = entries(db, "meatInvoice", e.lotId).at(-1);
    if ((invoice ?? e).date > on) continue;
    // An invoice with no net payable yet bills its kg × price (poTerms).
    const terms = poTerms(db, e.lotId);
    const amount = invoice
      ? typed(invoice.values, "netPayable")
        ? num(invoice.values, "netPayable")
        : terms.meatKg * terms.price
      : num(e.values, "invoiceAmount");
    if (e.values.supplier && (invoice || typed(e.values, "invoiceAmount")))
      bill(e.values.supplier, amount);
  }
  for (const e of entries(db, "smokingInvoice"))
    if (e.date <= on)
      bill(
        entries(db, "smokeOrder", e.lotId).at(-1)?.values.smoker ||
          "Chef House",
        num(e.values, "netPayable"),
      );
  // A supply PO, once received: what came in (Inventory 2026-12-13).
  for (const o of supplyOrders(db))
    if (o.receipt && o.status !== "cancelled" && o.receipt.date <= on)
      bill(o.supplier, o.receivedValue);
  for (const e of entries(db, "pay")) {
    if (!e.values.supplier || e.date > on) continue;
    of(e.values.supplier).paid += num(e.values, "amount");
    if (typed(e.values, "fullAmount"))
      bill(e.values.supplier, num(e.values, "fullAmount"));
  }
  return [...all]
    .filter(([, balance]) => balance.on)
    .map(([supplier, { billed, paid }]) => ({
      supplier,
      billed,
      paid,
      left: billed - paid,
    }));
}
/** V2-PAY-08: the money of the entries dated `from`..`to` (text bounds, as `plBetween`).
 *  `paid` is every money-out line, the expense the P&L counts (capex with it): all of it the
 *  shop's money (2026-12-07: nobody advances it; an old reimbursement is no money out, the
 *  expense it paid back already is). Money in is the `income` notes received in the span
 *  (V2-PAY-09), never the sales as jotted: `salesReceived` is what the channels paid,
 *  `otherReceived` the other income (capital put in, เงินลงทุน, too: it is cash), and `received` both. With `project`, only the money in and the `expense` notes jotted for that
 *  project, as `plBetween` reads them; the other money out is the shop project's either way. */
export function cashBetween(
  db: Database,
  from: string,
  to: string,
  project?: string,
) {
  const within = (date: string) => date >= from && date <= to;
  let paid = 0;
  for (const o of [...outflows(db), ...expensesPaid(db, project)])
    if (within(o.date)) paid += o.amount;
  let salesReceived = 0,
    otherReceived = 0;
  for (const i of inflows(db))
    if (
      i.received &&
      within(i.date) &&
      (project === undefined ||
        (i.purpose === "project" && i.project === project))
    ) {
      if (i.type === "sales") salesReceived += i.amount;
      else otherReceived += i.amount;
    }
  return {
    paid,
    salesReceived,
    otherReceived,
    received: salesReceived + otherReceived,
  };
}
/** V2-CAL-25: what the sales channels still owe, and the income still awaited. `channels`: a
 *  row per channel of Settings: `sold` is every sale jotted for it, after the GP of the
 *  sale's day (T15; money from
 *  the old books, `legacySale`, is already after GP and is the last row's `sold`); `received` the sales receipts
 *  in hand that name it; `left` the difference; `jotted` whether any receipt names it, awaited
 *  ones included (a channel nobody jots receipts for owes all it ever sold); `complete` false
 *  while the sales base is short (`unpricedSales` holds a note, or money came in against
 *  nothing sold): `left` is then no รับเกิน nor รับครบ yet; `since` (below) the first date
 *  counted. A receipt naming
 *  no channel, or one no longer in Settings, makes a last row with key "". `pending`: the
 *  `income` notes of either type still รอรับ. */
export function receivables(db: Database) {
  const settings = salesChannels(db.config);
  const keys = new Set(settings.map((c) => c.key));
  const all = inflows(db);
  const sales = entries(db, "sale");
  // T15: each sale after the GP of its own day (saleLines). The last row holds the old
  // books' sales: their receipts name no channel.
  const soldBy = new Map<string, number>();
  for (const e of sales)
    for (const l of saleLines(db.config, e)) {
      const key = keys.has(l.channel)
        ? l.channel
        : l.channel === legacySale.key
          ? ""
          : null;
      if (key !== null && !l.gift)
        soldBy.set(key, (soldBy.get(key) ?? 0) + l.gross - l.gp);
    }
  // A sale with no money names no channel: it leaves every row's base short.
  const unpriced = unpricedSales(db, "", "~").notes.length > 0;
  const row = (key: string, name: string) => {
    const receipts = all.filter(
      (i) =>
        i.type === "sales" && (keys.has(i.channel) ? i.channel : "") === key,
    );
    const sold = soldBy.get(key) ?? 0;
    const received = receipts
      .filter((i) => i.received)
      .reduce((a, i) => a + i.amount, 0);
    return {
      key,
      name,
      sold,
      received,
      // To the satang: a GP share leaves float dust, and the form starts on this figure.
      left: Math.round((sold - received) * 100) / 100,
      jotted: receipts.length > 0,
      // The sales base is whole: no sale without money, and money in is set against some sold.
      complete: !unpriced && !(sold === 0 && received > 0),
    };
  };
  // A channel deleted in Settings is a row only while anything was sold or jotted on it.
  const channels = settings.flatMap((c) => {
    const made = row(c.key, c.name);
    return !c.removed || made.sold || made.jotted ? [made] : [];
  });
  const none = row("", "ไม่ระบุช่องทาง");
  const waiting = all.filter((i) => !i.received);
  return {
    channels: none.jotted || none.sold ? [...channels, none] : channels,
    /** The first day the running totals count from (a sale or a sales receipt), or null. */
    since:
      [...sales, ...all.filter((i) => i.type === "sales")]
        .map((x) => x.date)
        .sort()[0] ?? null,
    pending: {
      count: waiting.length,
      amount: waiting.reduce((a, i) => a + i.amount, 0),
    },
  };
}
/** Finance 2026-12-12: the money the sales channels still owe at the end of `date`, worked
 *  out, never jotted, per how each channel pays (`settle`, 2026-12-13), each sale after its GP
 *  (`saleLines`): an app's sale until its payout day (sale date + `payDays`); a booth's cash
 *  sold by `date` less the cash handed over by then (`boothCash`); a QR (direct) never. Money
 *  from the old books and a typed total beyond the channels pay at once. Apart from
 *  `receivables`, which sets the jotted receipts against the sales. */
export function owedAt(db: Database, date: string) {
  const channels = new Map(salesChannels(db.config).map((c) => [c.key, c]));
  let owed = 0;
  for (const sale of entries(db, "sale"))
    if (sale.date <= date)
      for (const l of saleLines(db.config, sale)) {
        const c = channels.get(l.channel);
        if (
          c &&
          (c.settle === "handover" ||
            (c.settle === "app" && shiftDays(sale.date, c.payDays) > date))
        )
          owed += l.gross - l.gp;
      }
  for (const i of inflows(db))
    if (
      i.received &&
      i.date <= date &&
      i.type === "sales" &&
      channels.get(i.channel)?.settle === "handover"
    )
      owed -= i.amount;
  return owed;
}
/** V2-CAL-14: the month's gift pieces, of every product, and roughly what they cost (each at
 *  its product's cost; null while one given away has none); never part of the P&L. The gifts
 *  of the sales (`gift.<id>`, 2026-12-13) and of the older gift notes (`influencerBox`). */
export function giftBoxes(db: Database, month: string, scope: SaleScope = {}) {
  const ids = scopePoints(db.config, scope);
  const old = entries(db, "influencerBox").filter(
    (e) => e.date.startsWith(month) && (!ids || ids.includes(e.branch)),
  );
  const sales = salesIn(db, month, `${month}~`, scope);
  const list = products(db.config);
  const costs = productCosts(db);
  let boxes = 0;
  let value: number | null = 0;
  for (const [at, product] of list.entries()) {
    const qty =
      old.reduce((a, e) => a + productQty(product, e.values), 0) +
      sales.reduce((a, e) => a + giftQty(product, e.values), 0);
    boxes += qty;
    const cost = costs[at].total;
    // The box's cost is asked for even with none given, as before the list.
    if (cost === null && (qty || product.id === boxProduct)) value = null;
    else if (value !== null) value += qty * (cost ?? 0);
  }
  return { boxes, value };
}
/** V2-PG-01: a day is green once the branch has a sale on it. */
export const hasSale = (db: Database, branch: string, date: string) =>
  entries(db, "sale", undefined, branch, date).length > 0;
/** V2-PG-01: a sale is due for a day the branch was open and jotted none: open is any other
 *  live note of its own on that date. A day with no note of the branch asks for nothing. */
export const saleDue = (db: Database, branch: string, date: string) =>
  !hasSale(db, branch, date) &&
  liveEntries(db).some(
    (e) => e.role === "branch" && e.branch === branch && e.date === date,
  );

/** Overview (005): the `sale` notes in `scope` dated `from`..`to` (text bounds, as `plBetween`)
 *  per sales channel (`saleLines`): `sales` the gross (pieces × price), `gpAmount` the channel's
 *  GP of it (each sale at the GP of its own day, T15; `gp` is the rate now), `net` what is
 *  left, `pieces` sold (gifts apart).
 *  A row per channel of Settings with any sale, in Settings order (`slot`: its place there,
 *  which picks its chart colour); then the old books' money (`legacySale`, already after GP:
 *  no GP) and what a typed 「ยอดขายรวม」 holds beyond the channels (ไม่ระบุช่องทาง, no GP),
 *  each only when there is some; these two have no slot. */
export function channelSales(
  db: Database,
  from: string,
  to: string,
  scope: SaleScope = {},
) {
  const settings = salesChannels(db.config);
  const sums = new Map<string, { sales: number; gp: number; pieces: number }>();
  for (const sale of salesIn(db, from, to, scope))
    for (const l of saleLines(db.config, sale)) {
      // A line with no price waits (`unpricedSales`): never ฿0 of a channel.
      if (l.gift || (l.product && l.price === null)) continue;
      const s = sums.get(l.channel) ?? { sales: 0, gp: 0, pieces: 0 };
      sums.set(l.channel, {
        sales: s.sales + l.gross,
        gp: s.gp + l.gp,
        pieces: s.pieces + l.qty,
      });
    }
  const row = (key: string, name: string, gp: number, slot: number | null) => {
    const s = sums.get(key) ?? { sales: 0, gp: 0, pieces: 0 };
    return {
      key,
      name,
      gp,
      slot,
      sales: s.sales,
      gpAmount: s.gp,
      net: s.sales - s.gp,
      pieces: s.pieces,
    };
  };
  const loose = row(saleTotal.key, "ไม่ระบุช่องทาง", 0, null);
  return [
    ...settings.flatMap((c, slot) =>
      sums.get(c.key)?.sales || sums.get(c.key)?.pieces
        ? [row(c.key, c.name, c.gp, slot)]
        : [],
    ),
    ...(sums.get(legacySale.key)?.sales
      ? [row(legacySale.key, "ยอดเดิม", 0, null)]
      : []),
    ...(loose.sales > 0 ? [loose] : []),
  ];
}
/** Overview (005), all estimates: each product sold in the `sale` notes in `scope` dated
 *  `from`..`to` (`saleLines`), most sales first. `sales` = its pieces × the price stamped on each
 *  line, `gp` the channels' share of it, `cost` = (pieces + gifts) × `costOf` its piece, the gifts
 *  being cost of sales as in `plStatement` (null while that is), `profit` what is left; a menu
 *  only given away has a row with no pieces. `costOf` is
 *  the caller's: Menu & Recipe's cost (`pieceCost`, null while its recipe is `incomplete`,
 *  handoff T04) lives in ledger.ts, which imports this file and reads it at load: importing it
 *  back would break the load. An older sale with pieces and no lines counts its pieces at the
 *  product's price now, and the span's GP share. */
export function productSales(
  db: Database,
  from: string,
  to: string,
  costOf: (product: Product) => number | null,
  scope: SaleScope = {},
) {
  const list = products(db.config);
  const sums = list.map(() => ({ qty: 0, gifts: 0, sales: 0, gp: 0 }));
  const old: Entry[] = [];
  for (const sale of salesIn(db, from, to, scope)) {
    const lines = saleLines(db.config, sale);
    if (!lines.some((l) => l.product)) old.push(sale);
    for (const l of lines) {
      const at = list.findIndex((p) => p.id === l.product);
      if (at < 0) continue;
      if (l.gift) {
        sums[at].gifts += l.qty;
        continue;
      }
      sums[at].qty += l.qty;
      sums[at].sales += l.gross;
      sums[at].gp += l.gp;
    }
  }
  if (old.length) {
    const channels = channelSales(db, from, to, scope);
    const gross = channels.reduce((a, c) => a + c.sales, 0);
    const share = gross
      ? channels.reduce((a, c) => a + c.gpAmount, 0) / gross
      : 0;
    list.forEach((p, i) => {
      const qty = old.reduce((a, e) => a + productQty(p, e.values), 0);
      const sales = qty * (productMoney(db.config, p.id).price ?? 0);
      sums[i].qty += qty;
      sums[i].sales += sales;
      sums[i].gp += sales * share;
    });
  }
  return list
    .flatMap((p, i) => {
      const { qty, gifts, sales, gp } = sums[i];
      if (!qty && !gifts) return [];
      const { price } = productMoney(db.config, p.id);
      const each = costOf(p);
      // The gifts cost as pieces do: the cost of sales (mockup aggCost, plStatement).
      const cost = each === null ? null : (qty + gifts) * each;
      return [
        {
          id: p.id,
          name: p.name,
          unit: p.unit,
          qty,
          price,
          sales,
          gp,
          cost,
          profit: sales - gp - (cost ?? 0),
        },
      ];
    })
    .sort((a, b) => b.sales - a.sales);
}
/** Overview (005): the meat stock's worth: what each PO เนื้อ still holds at the seller × its
 *  price per kg (`poTerms`), and what each PO รมควัน holds in the central warehouse
 *  (`centralKg`) × its cost per kg (`lotInfo`), as `meatStock` lists them. `complete` is false
 *  while one of them has no price or cost yet (counted as nothing). */
export function stockValue(db: Database) {
  const { held, central } = meatStock(db);
  let value = 0,
    complete = true;
  for (const po of held) {
    const { price } = poTerms(db, po.lot.id);
    if (!price) complete = false;
    value += po.kg * price;
  }
  for (const info of central) {
    const kg = Math.max(0, info.centralKg);
    if (!kg) continue;
    if (info.costPerKg === null) complete = false;
    else value += kg * info.costPerKg;
  }
  return { value, complete };
}
/** Overview (005): the company's money at the end of each of `days`, as Accounting's
 *  เงินคงเหลือ reads it (ยอดยกมา + เงินเข้า − เงินออก of `cashBetween`, every project): the
 *  opening balances dated by then (`cashOpening`), plus the income received, less every
 *  money-out line and paid `expense` note. */
export function cashBalances(db: Database, days: string[]) {
  const moves: [string, number][] = [
    ...inflows(db)
      .filter((i) => i.received)
      .map((i): [string, number] => [i.date, i.amount]),
    ...outflows(db).map((o): [string, number] => [o.date, -o.amount]),
    ...expensesPaid(db).map((x): [string, number] => [x.date, -x.amount]),
  ];
  return days.map(
    (day) =>
      cashOpening(db, day) +
      moves.reduce((a, [date, x]) => (date <= day ? a + x : a), 0),
  );
}
/** Missing is not 0 (handoff UX-03, T01): the live `sale` notes dated `from`..`to` (text
 *  bounds, as `channelSales`) whose money is not known: a line sold with no price stamped (the
 *  menu had none on that channel), or, saved before the lines, pieces with no money typed at
 *  all (no channel's of Settings, a removed one too, no 「ยอดขายรวม」 and no 「ยอดเดิม」). A
 *  typed 0 is money (sold for nothing), never missing. `pieces` adds up their pieces;
 *  `branches` and `dates` name where and when, each once, in log order. Apart from `salesDue`
 *  (a day with no sale at all). */
export function unpricedSales(db: Database, from: string, to: string) {
  const channels = salesChannels(db.config);
  const list = products(db.config);
  const notes = entries(db, "sale").filter((e) => {
    if (e.date < from || e.date > to) return false;
    const lines = saleLines(db.config, e);
    return lines.some((l) => l.product)
      ? lines.some((l) => l.product && !l.gift && l.price === null)
      : pieces(list, e.values) > 0 &&
          !typed(e.values, saleTotal.key) &&
          !typed(e.values, legacySale.key) &&
          !channels.some((c) => typed(e.values, c.key));
  });
  return {
    notes,
    pieces: notes.reduce((a, e) => a + pieces(list, e.values), 0),
    branches: [...new Set(notes.map((e) => e.branch))],
    dates: [...new Set(notes.map((e) => e.date))],
  };
}
/** A text bound of a span (`2026-12`, `2026`, `2026-12~`) as its first or last day. */
const boundDay = (bound: string, end: boolean) => {
  const b = bound.replace("~", "");
  if (b.length === 10) return b;
  if (b.length === 4) return `${b}-${end ? "12-31" : "01-01"}`;
  if (!end) return `${b}-01`;
  const [y, m] = b.split("-").map(Number);
  return `${b}-${new Date(Date.UTC(y, m, 0)).getUTCDate()}`;
};
/** How a point's day stands on the sales grid (สถานะการจดยอดรายวัน): `ok` a sale jotted, `closed`
 *  jotted as not selling, `missing` an open day before `today` with neither, `today` today
 *  with neither, `off` a day the point does not sell (a booth outside its dates, a point with
 *  no dates before its first note) or after today. */
export type SaleDayStatus = "ok" | "closed" | "missing" | "today" | "off";
/** Sales (mockup สถานะการจดยอดรายวัน): each point of `scope` (every point when none) × each day
 *  `from`..`to` (days, or text bounds as `plBetween`), its status and gross (`saleMoney`).
 *  `missing`: how many cells are `missing`. */
export function saleDays(
  db: Database,
  from: string,
  to: string,
  today: string,
  scope: SaleScope = {},
) {
  const first = boundDay(from, false),
    last = boundDay(to, true);
  const days: string[] = [];
  for (let d = first; d <= last; d = shiftDays(d, 1)) days.push(d);
  const ids = scopePoints(db.config, scope);
  const list = points(db.config).filter((pt) => !ids || ids.includes(pt.id));
  const byDay = new Map<string, Entry[]>();
  for (const e of salesIn(db, first, last, scope)) {
    const key = `${e.branch} ${e.date}`;
    byDay.set(key, [...(byDay.get(key) ?? []), e]);
  }
  // A point with no dates (a branch) sells from its first note on.
  const since = new Map<string, string>();
  for (const e of liveEntries(db))
    if (e.branch && (!since.has(e.branch) || e.date < since.get(e.branch)!))
      since.set(e.branch, e.date);
  const cells = list.flatMap((pt) =>
    days.map((date) => {
      const notes = byDay.get(`${pt.id} ${date}`) ?? [];
      const sold = notes.filter((e) => !e.values.closed);
      const status: SaleDayStatus = sold.length
        ? "ok"
        : notes.length
          ? "closed"
          : !pointOpen(pt, date) ||
              date > today ||
              (!pt.from && !(since.get(pt.id)! <= date))
            ? "off"
            : date < today
              ? "missing"
              : "today";
      return {
        point: pt.id,
        date,
        status,
        gross: sold.reduce((a, e) => a + saleMoney(db.config, e).sales, 0),
      };
    }),
  );
  return {
    days,
    points: list,
    cells,
    missing: cells.filter((c) => c.status === "missing").length,
  };
}
/** Overview (005): how many point-days `from`..`to` (text bounds) are `missing` on the sales
 *  grid (`saleDays`): open, before `today`, with no sale and not closed. */
export const salesDue = (
  db: Database,
  from: string,
  to: string,
  today: string,
  scope: SaleScope = {},
) => saleDays(db, from, to, today, scope).missing;

/** Finance (mockup เงินสดหน้าบูธ): per point of `scope` that sells on a handover channel (booth
 *  cash), the cash it sold after GP (`saleLines`), what the Owner recorded handed over (a sales
 *  `income` of such a channel naming the point) and what it still holds. `waiting` adds up the
 *  points still holding some. */
export function boothCash(db: Database, scope: SaleScope = {}) {
  const cash = new Set(
    salesChannels(db.config)
      .filter((c) => c.settle === "handover")
      .map((c) => c.key),
  );
  const ids = scopePoints(db.config, scope);
  const all = inflows(db);
  const rows = points(db.config)
    .filter(
      (pt) =>
        (!ids || ids.includes(pt.id)) && pt.channels.some((c) => cash.has(c)),
    )
    .map((pt) => {
      const sold = entries(db, "sale", undefined, pt.id).reduce(
        (a, e) =>
          a +
          saleLines(db.config, e)
            .filter((l) => cash.has(l.channel))
            .reduce((b, l) => b + l.gross - l.gp, 0),
        0,
      );
      const received = all
        .filter(
          (i) =>
            i.received &&
            i.type === "sales" &&
            cash.has(i.channel) &&
            i.point === pt.id,
        )
        .reduce((a, i) => a + i.amount, 0);
      return {
        point: pt.id,
        name: pt.name,
        sold,
        received,
        waiting: Math.round((sold - received) * 100) / 100,
      };
    });
  return {
    rows,
    waiting: rows.reduce((a, r) => a + Math.max(0, r.waiting), 0),
  };
}
/** Finance (mockup เงินเข้าจากแอปรายวัน): what each app channel (`settle` app) pays for the sales
 *  of `scope`, after GP, on its payout day (sale date + `payDays`) dated `from`..`to` (text
 *  bounds, as `plBetween`). `days`: oldest first, only a day with a payout; `channels`: each
 *  app channel of Settings with its total. Worked out from the sales, never jotted. */
export function appPayouts(
  db: Database,
  from: string,
  to: string,
  scope: SaleScope = {},
) {
  const apps = salesChannels(db.config).filter((c) => c.settle === "app");
  const byDay = new Map<string, Record<string, number>>();
  for (const sale of salesIn(db, "", "~", scope))
    for (const l of saleLines(db.config, sale)) {
      const c = apps.find((a) => a.key === l.channel);
      if (!c) continue;
      const on = shiftDays(sale.date, c.payDays);
      if (on < from || on > to) continue;
      const day = byDay.get(on) ?? {};
      day[c.key] = (day[c.key] ?? 0) + l.gross - l.gp;
      byDay.set(on, day);
    }
  const days = [...byDay]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, byChannel]) => ({
      date,
      byChannel,
      total: Object.values(byChannel).reduce((a, x) => a + x, 0),
    }));
  const channels = apps.map((c) => ({
    key: c.key,
    name: c.name,
    total: days.reduce((a, d) => a + (d.byChannel[c.key] ?? 0), 0),
  }));
  return {
    days,
    channels: channels.filter(
      (c) => c.total || !apps.find((a) => a.key === c.key)?.removed,
    ),
    total: days.reduce((a, d) => a + d.total, 0),
  };
}
