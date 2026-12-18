/** Figures recomputed from the entry log (stock, cost, yield, money); nothing here is stored.
 *  `today` is always a parameter (`YYYY-MM-DD`, Bangkok), so every function stays pure. */
import {
  branches,
  canChange,
  capexCategory,
  centralPlace,
  foodivaPlace,
  changeKinds,
  companyPayer,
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
  meatTypes,
  live,
  pieces,
  productMeatKg,
  productMoney,
  productQty,
  products,
  sheets,
  type Material,
  type Product,
  type Sheet,
  payCategories,
  salesChannels,
  legacySale,
  saleTotal,
  type incomeTypes,
  shopProject,
  type Database,
  type Entry,
  type EntryKind,
  type Lot,
  type Values,
  unpack,
} from "./model";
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
/** V2-CAL-01: a sale's money in over every channel, and the GP the channels take from it.
 *  Money from the old books (`legacySale`) is already after GP: counted whole, GP 0. The
 *  day's total (`saleTotal`), typed, is the money instead of the channels it breaks down. */
export function saleMoney(config: Values, sale: Entry) {
  let sales = num(sale.values, legacySale.key),
    gp = 0;
  for (const channel of salesChannels(config)) {
    sales += num(sale.values, channel.key);
    gp += (num(sale.values, channel.key) * channel.gp) / 100;
  }
  if (typed(sale.values, saleTotal.key))
    sales = num(sale.values, saleTotal.key);
  return { sales, gp };
}
type Outflow = {
  date: string;
  category: string;
  amount: number;
  payer: string;
  branch: string;
  entryId: string;
};
/** V2-PAY-06: every money-out line, each counted once: a payment, a sale's branch expense
 *  (อื่น ๆ) and a gift box's shipping fee (การตลาด). The only reader of money out. */
export function outflows(db: Database): Outflow[] {
  const out: Outflow[] = [];
  const add = (e: Entry, key: string, category: string, payer = "") => {
    if (typed(e.values, key))
      out.push({
        date: e.date,
        category,
        amount: num(e.values, key),
        payer,
        branch: e.branch,
        entryId: e.id,
      });
  };
  for (const e of liveEntries(db)) {
    if (e.kind === "pay")
      add(e, "amount", e.values.category || "other", e.values.payer);
    if (e.kind === "sale") add(e, "expense", "other", e.values.payer);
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
  entryId: string;
};
/** V2-PAY-09: every money-in line of the `income` notes: one with an amount typed that is not
 *  cancelled. The only reader of income, as `outflows` is of money out; a branch's sales are
 *  `saleMoney`. A status never picked is รับแล้ว (an amount is typed), as the ledger reads it. */
export function inflows(db: Database): Inflow[] {
  return entries(db, "income")
    .filter((e) => e.values.status !== "cancelled" && typed(e.values, "amount"))
    .map(({ id, date, values: v }) => ({
      date,
      type: v.incomeType === "sales" ? "sales" : "other",
      item: v.item ?? "",
      channel: v.incomeType === "sales" ? (v.channel ?? "") : "",
      purpose: v.purpose === "project" ? "project" : "company",
      project: v.purpose === "project" ? (v.project ?? "") : "",
      amount: num(v, "amount"),
      received: v.status !== "pending",
      entryId: id,
    }));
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
};
/** V2-LED-06 (2026-10-14): the `expense` notes of Accounting that are paid (จ่ายแล้ว, or an
 *  amount typed with no status), as money out. With `project`, only those jotted for it;
 *  without, every one, บริษัทส่วนกลาง too. */
export function expensesPaid(db: Database, project?: string) {
  const names = new Map(payCategories(db.config).map((c) => [c.name, c.id]));
  return entries(db, "expense")
    .filter(
      ({ values: v }) =>
        typed(v, "amount") &&
        (v.status === "paid" || !v.status) &&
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
      advanced: v.source === "advance",
    }));
}
/** V2-CAL-02 over the entries dated `from`..`to`, both ends included:
 *  `profit = sales − gp + otherIncome − opex`. อุปกรณ์/ลงทุน stays out of the profit. The
 *  revenue is the `income` notes received, on their dates (2026-10-14: the sales receipts are
 *  the sales, a branch's `sale` notes are not money here, only `byBranch`); with `project`, only what was
 *  jotted for that project (none of บริษัทส่วนกลาง). The money out is the shop project's
 *  money-out lines (`outflows`) and the paid `expense` notes (`expensesPaid`, of `project`
 *  when given). The bounds compare as text: a prefix is a `from` (`2026-09`), and a prefix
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
    if (within(o.date))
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
 *  of `branches` (a sale with no branch last); only a day or month with a sale. `total` adds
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
  const order = (branch: string) => {
    const at = branches.indexOf(branch);
    return at < 0 ? branches.length : at;
  };
  return {
    rows: [...rows.values()].sort(
      (a, b) => b.key.localeCompare(a.key) || order(a.branch) - order(b.branch),
    ),
    total,
  };
}
/** One PO เนื้อ a dispatch draws meat from (`poLines`). `poLineId`: the line of that PO it draws
 *  (absent: `"L1"`, as every dispatch saved before multi-line POs). */
export type PoLine = { poLotId: string; kg: number; poLineId?: string };
/** Lines stored as JSON `[{ poLotId, kg, poLineId? }]`; `kg` "" reads as 0. Anything unreadable
 *  is no line. */
export function poLines(json = ""): PoLine[] {
  let rows: unknown = [];
  try {
    rows = JSON.parse(json || "[]");
  } catch {}
  return Array.isArray(rows)
    ? rows
        .filter((row) => row && typeof row.poLotId === "string")
        .map((row) => ({
          poLotId: row.poLotId,
          kg: Number(row.kg) || 0,
          ...(typeof row.poLineId === "string" &&
            row.poLineId && { poLineId: row.poLineId }),
        }))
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
/** What one line of a PO holds besides its `id`, per kind: a PO เนื้อ line (`purchase`) and a
 *  PO รมควัน line (`smokeOrder`). The keys are the ones the single-line PO kept top-level. No
 *  price inside a PO รมควัน line: a branch receives its lot's lines (`lotCache`), and only
 *  top-level keys are stripped from what it receives. */
export const orderLineKeys = {
  purchase: [
    "meatType",
    "productName",
    "productCode",
    "packSize",
    "orderedKg",
    "slicedKg",
    "wasteKg",
    "price",
  ],
  smokeOrder: ["meatType", "outputMeatType", "rawKg"],
} as const;
export type OrderKind = keyof typeof orderLineKeys;
/** One line of a PO: its `id` (`L1`, `L2`, …) and every key of `orderLineKeys` of its kind as
 *  typed ("" when not). `meatType` is never empty (a line saved with none is of `meat`). */
export type OrderLine = Values & { id: string; meatType: string };
/** The lines of a PO (`purchase` / `smokeOrder` values, or a lot's cache): the ONLY reader of PO
 *  lines. `values.items` is JSON `[{ id, ...keys }]`; a PO saved before lines (no `items`) is one
 *  line `"L1"` of its top-level keys. A note naming no line (`lineId`, `poLineId`) is of `"L1"`. */
export function orderLines(v: Values = {}, kind: OrderKind): OrderLine[] {
  const line = (row: Record<string, unknown>, id: string) => {
    const out: Values = { id };
    for (const key of orderLineKeys[kind])
      out[key] = row[key] == null ? "" : String(row[key]);
    out.meatType ||= meatItem;
    return out as OrderLine;
  };
  let rows: unknown = null;
  try {
    rows = v.items ? JSON.parse(v.items) : null;
  } catch {}
  const list = Array.isArray(rows)
    ? rows.filter((row) => row && typeof row === "object")
    : [];
  return list.length
    ? list.map((row, at) =>
        line(row, typeof row.id === "string" && row.id ? row.id : `L${at + 1}`),
      )
    : [line(v, "L1")];
}
/** The kind of meat a line puts in stock: a PO รมควัน line's output (one saved before the
 *  raw/cooked split has none: its raw kind), a PO เนื้อ line's kind. */
export const lineMeatType = (line: OrderLine) =>
  line.outputMeatType || line.meatType;
/** The lines of lot `lotId`: its live PO's (`purchase` / `smokeOrder`), else its cache (a
 *  branch holds no PO, only the lot's `items`). */
export function lotLines(db: Database, lotId: string): OrderLine[] {
  const lot = db.lots.find((l) => l.id === lotId);
  const kind: OrderKind = lot?.kind ? "smokeOrder" : "purchase";
  return orderLines(
    entries(db, kind, lotId).at(-1)?.values ?? lot?.values,
    kind,
  );
}
/** Line `lineId` of lot `lotId` (none named: `"L1"`); undefined when the lot has no such line. */
export const orderLine = (db: Database, lotId: string, lineId?: string) =>
  lotLines(db, lotId).find((line) => line.id === (lineId || "L1"));
/** The kind of meat a note on lot `lotId` (of line `lineId`) puts in stock; the lot's first
 *  line's when it names a line the lot does not have. */
export function lotMeatType(db: Database, lotId: string, lineId?: string) {
  const lines = lotLines(db, lotId);
  return lineMeatType(
    lines.find((line) => line.id === (lineId || "L1")) ?? lines[0],
  );
}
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
/** The live `purchase` entry of a PO lot. */
const purchaseOf = (db: Database, poLotId: string) =>
  entries(db, "purchase", poLotId).at(-1);
/** The live invoice of a PO เนื้อ (`meatInvoice`) or a PO รมควัน (`smokingInvoice`): one per
 *  PO, `mutate` refuses a second. */
export const invoiceOf = (db: Database, lotId: string) =>
  entries(db, "meatInvoice", lotId).at(-1) ??
  entries(db, "smokingInvoice", lotId).at(-1);
/** A Foodiva invoice's per-line terms (`values.lineTerms`): JSON `{ [lineId]: { orderedKg?,
 *  wasteKg?, price? } }`. Anything unreadable is none. */
export function invoiceLineTerms(json = ""): Record<string, Values> {
  let terms: unknown = null;
  try {
    terms = JSON.parse(json || "{}");
  } catch {}
  return terms && typeof terms === "object" && !Array.isArray(terms)
    ? (terms as Record<string, Values>)
    : {};
}
/** A PO เนื้อ's terms. Per line (`lineId`): the invoice's meat kg, waste kg and price where it
 *  gives them for that line (`lineTerms`; on a one-line PO also its top-level keys, as before
 *  lines), else the line's. With no `lineId`, the whole PO: kg added up over the lines, `price`
 *  the average (`amount` ÷ `meatKg`), `slicedKg` null unless every line has one. `amount`: Σ
 *  line kg × price. `priced`: every line has both a kg and a price typed. */
export function poTerms(db: Database, poLotId: string, lineId?: string) {
  const po = purchaseOf(db, poLotId)?.values ?? {};
  const invoice = entries(db, "meatInvoice", poLotId).at(-1)?.values ?? {};
  const lines = orderLines(po, "purchase");
  const overrides = invoiceLineTerms(invoice.lineTerms);
  const ofLine = (line: OrderLine) => {
    const own = overrides[line.id] ?? {};
    const from = (key: string) =>
      typed(own, key)
        ? own
        : lines.length === 1 && typed(invoice, key)
          ? invoice
          : line;
    const meatKg = num(from("orderedKg"), "orderedKg");
    const price = num(from("price"), "price");
    return {
      meatKg,
      wasteKg: num(from("wasteKg"), "wasteKg"),
      price,
      /** Null while not typed: then all but the waiting meat is there to smoke, none lost. */
      slicedKg: typed(line, "slicedKg") ? num(line, "slicedKg") : null,
      amount: meatKg * price,
      priced:
        typed(from("orderedKg"), "orderedKg") && typed(from("price"), "price"),
    };
  };
  if (lineId !== undefined) {
    const line = lines.find((l) => l.id === (lineId || "L1"));
    return line
      ? ofLine(line)
      : {
          meatKg: 0,
          wasteKg: 0,
          price: 0,
          slicedKg: null,
          amount: 0,
          priced: false,
        };
  }
  const all = lines.map(ofLine);
  if (all.length === 1) return all[0];
  const total = (key: "meatKg" | "wasteKg" | "amount") =>
    all.reduce((a, line) => a + line[key], 0);
  const meatKg = total("meatKg");
  return {
    meatKg,
    wasteKg: total("wasteKg"),
    price: meatKg ? total("amount") / meatKg : 0,
    slicedKg: all.every((line) => line.slicedKg !== null)
      ? all.reduce((a, line) => a + line.slicedKg!, 0)
      : null,
    amount: total("amount"),
    priced: all.every((line) => line.priced),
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
  /** The PO รมควัน line the round takes from (the dispatch's `lineId`; none named: `"L1"`). */
  lineId: string;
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
      lineId: dispatch.values.lineId || "L1",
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
/** The figures of a set of rounds of one PO รมควัน (the whole PO, or one line of it). */
type RoundFigures = {
  /** Σ smokeOrder rawKg: the smoking bought (of the line, or every line). */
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
  /** Σ over the dispatches' lines of kg × that PO เนื้อ line's price (poTerms; live POs only). */
  meatCost: number;
  /** Every dispatch fully linked (V2-LOT-03), and at least one. */
  linked: boolean;
  yield: number | null;
  /** backKg less what the branches received of it and what the Owner sent them. */
  centralKg: number;
};
/** One line of a PO รมควัน with its own figures (V2-CAL-03..08 per line). */
export type LotLineInfo = RoundFigures & {
  line: OrderLine;
  id: string;
  /** The raw kind sent, and the kind it puts in stock (`lineMeatType`). */
  meatType: string;
  outputMeatType: string;
  /** The line's part of the Chef House invoice: by kg sent to smoke on each line (by rawKg
   *  while nothing is sent), rounded to the satang, the last line taking the remainder, so the
   *  parts add up to `fee` exactly. */
  feeShare: number;
  /** (meatCost + feeShare + shippingFee) ÷ backKg, once linked, back and invoiced. */
  costPerKg: number | null;
  meatPerBox: number | null;
  costPerBox: number | null;
};
type LotInfo = RoundFigures & {
  lot: Lot;
  /** The PO รมควัน's one Chef House invoice: its netPayable. */
  fee: number;
  /** The steps not done (V2-LOT-01): `dispatch` with no round; a round kind when there is
   *  no round or a round lacks it; `smokingInvoice` with no invoice. */
  missing: CoreLotKind[];
  /** The first dispatch not fully linked (V2-LOT-03): only data saved before the rule, or
   *  whose PO เนื้อ was deleted since. */
  unlinked: Entry | undefined;
  /** Missing steps, each round's missing steps beyond the first, and an unlinked dispatch. */
  yellow: number;
  complete: boolean;
  /** Of the whole PO: (meatCost + fee + shipping) ÷ backKg; per box at the first line's kind. */
  costPerKg: number | null;
  meatPerBox: number | null;
  costPerBox: number | null;
  /** Each line of the PO รมควัน, in its order (one, `"L1"`, on a PO saved before lines). */
  lines: LotLineInfo[];
};
/** `total` split over `weights` to the satang, the last part taking the remainder: the parts
 *  add up to `total` (to the satang). No weight at all: even parts. One weight: `total` whole. */
export function spreadFee(total: number, weights: number[]): number[] {
  // One line takes the fee as it is: an old PO costs exactly as before lines.
  if (weights.length === 1) return [total];
  const satang = Math.round(total * 100);
  const all = weights.reduce((a, w) => a + w, 0);
  let given = 0;
  return weights.map((w, at) => {
    const part =
      at === weights.length - 1
        ? satang - given
        : Math.round(
            (satang * (all > 0 ? w : 1)) / (all > 0 ? all : weights.length),
          );
    given += part;
    return part / 100;
  });
}
/** V2-CAL-03..06, 08, 16, 17 and the PO รมควัน's status (V2-LOT-01..03), for the whole PO and
 *  per line (`lines`). */
export function lotInfo(db: Database, lotId: string): LotInfo {
  const pos = new Set(purchaseLots(db).map((lot) => lot.id));
  const dispatches = entries(db, "dispatch", lotId);
  const rounds = roundsOf(db, lotId);
  const lines = lotLines(db, lotId);
  const lineOf = (e: Entry) => e.values.lineId || "L1";
  const receives = entries(db, "receive", lotId);
  const transfers = entries(db, "transfer", lotId);
  const figures = (
    capacityKg: number,
    of: (e: Entry) => boolean,
  ): RoundFigures => {
    const sent = dispatches.filter(of);
    const ofRounds = rounds.filter((round) => of(round.dispatch));
    const total = (key: "receivedKg" | "smokedKg" | "boxes" | "shippingFee") =>
      ofRounds.reduce((a, round) => a + round[key], 0);
    const sentKg = sum(sent, "dispatchKg");
    const backKg = total("smokedKg");
    let meatCost = 0;
    for (const e of sent)
      for (const line of dispatchLines(e.values))
        if (pos.has(line.poLotId))
          meatCost +=
            line.kg * poTerms(db, line.poLotId, line.poLineId ?? "L1").price;
    return {
      capacityKg,
      sentKg,
      remainingKg: capacityKg - sentKg,
      rounds: ofRounds,
      receivedKg: total("receivedKg"),
      backKg,
      wasteKg: ofRounds.reduce((a, round) => a + (round.wasteKg ?? 0), 0),
      boxes: total("boxes"),
      shippingFee: total("shippingFee"),
      meatCost,
      linked: sent.length > 0 && sent.every((e) => isLinked(pos, e)),
      yield: sentKg && backKg ? backKg / sentKg : null,
      // A transfer leaves on its date, confirmed by the branch or not.
      centralKg:
        backKg -
        sum(receives.filter(of), "kg") -
        sum(transfers.filter(of), "qty"),
    };
  };
  const whole = figures(
    lines.reduce((a, line) => a + num(line, "rawKg"), 0),
    () => true,
  );
  const fee = num(invoiceOf(db, lotId)?.values ?? {}, "netPayable");
  const unlinked = dispatches.find((e) => !isLinked(pos, e));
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
    (dispatches.length && !whole.linked ? 1 : 0);
  const box = products(db.config).find((p) => p.id === boxProduct);
  const pack = productMoney(db.config, boxProduct).cost ?? 0;
  /** V2-CAL-05: (meat + the Chef House invoice + shipping) ÷ the weight after smoking, and per
   *  box at `type` (no meat of it in the box, 0 kg: no cost from it, so boxCost looks on). */
  const costs = (f: RoundFigures, share: number, type: string) => {
    const costPerKg =
      f.linked && f.backKg > 0 && fee > 0
        ? (f.meatCost + share + f.shippingFee) / f.backKg
        : null;
    const boxKg = box ? productMeatKg(db.config, box, type) : 0;
    const meatPerBox = costPerKg === null || !boxKg ? null : costPerKg * boxKg;
    return {
      costPerKg,
      meatPerBox,
      costPerBox: meatPerBox === null ? null : meatPerBox + pack,
    };
  };
  const perLine = lines.map((line) => ({
    line,
    f: figures(num(line, "rawKg"), (e) => lineOf(e) === line.id),
  }));
  const anySent = perLine.some(({ f }) => f.sentKg > 0);
  const shares = spreadFee(
    fee,
    perLine.map(({ line, f }) => (anySent ? f.sentKg : num(line, "rawKg"))),
  );
  const lot = db.lots.find((lot) => lot.id === lotId)!;
  return {
    lot,
    ...whole,
    fee,
    missing,
    unlinked,
    yellow,
    complete: yellow === 0,
    ...costs(whole, fee, lineMeatType(lines[0])),
    lines: perLine.map(({ line, f }, at) => ({
      ...f,
      line,
      id: line.id,
      meatType: line.meatType,
      outputMeatType: lineMeatType(line),
      feeShare: shares[at],
      ...costs(f, shares[at], lineMeatType(line)),
    })),
  };
}
/** What a PO รมควัน (its line `lineId`, else every line) has left to send, without the dispatch
 *  `exceptId` (the one being edited): what a dispatch form prefills. Below 0 when sent past it. */
export function remainingKg(
  db: Database,
  lotId: string,
  exceptId?: string,
  lineId?: string,
) {
  const of = (id: string) => lineId === undefined || id === (lineId || "L1");
  return (
    lotLines(db, lotId)
      .filter((line) => of(line.id))
      .reduce((a, line) => a + num(line, "rawKg"), 0) -
    sum(
      entries(db, "dispatch", lotId).filter(
        (e) => e.id !== exceptId && of(e.values.lineId || "L1"),
      ),
      "dispatchKg",
    )
  );
}
/** The warning a dispatch form shows (never a refusal): "" while `kg` fits what the PO
 *  รมควัน (its line `lineId`, else the whole PO) has left, else how far past it. */
export function capacityWarning(
  db: Database,
  lotId: string,
  kg: number,
  exceptId?: string,
  lineId?: string,
) {
  const left = remainingKg(db, lotId, exceptId, lineId);
  return kg > left + 0.005
    ? `เกินน้ำหนักของ PO รมควัน ${fmtKg(kg - left)} กก. (เหลือ ${fmtKg(Math.max(0, left))} กก.) แต่ยังบันทึกได้`
    : "";
}
const fmtKg = (x: number) =>
  x.toLocaleString("th-TH", { maximumFractionDigits: 2 });
/** Every line of every PO รมควัน with its figures, oldest PO first, each PO's lines in order. */
const allLotLines = (db: Database) =>
  shipments(db).flatMap((lot) =>
    lotInfo(db, lot.id).lines.map((line) => ({ lot, line })),
  );
/** The cost of one standard box sold, from the newest PO รมควัน line that has one (V2-CAL-06). */
export function boxCost(db: Database) {
  const found = allLotLines(db).findLast(
    ({ line }) => line.meatPerBox !== null,
  );
  return found
    ? {
        lotId: found.lot.id,
        meat: found.line.meatPerBox!,
        pack: productMoney(db.config, boxProduct).cost ?? 0,
        total: found.line.costPerBox!,
      }
    : null;
}
/** V2-CAL-06 per product of 「รายการสินค้า」: its price, and the cost of one piece: its meat
 *  (`productMeatKg`), each kind at the cost per kg of the newest PO รมควัน line of that kind
 *  that has one (`lotId`: the first kind's lot), and its own other cost (0 while none is set).
 *  `meat` and `total` are null while a kind of meat it holds has no such line to cost it from. */
export function productCosts(db: Database) {
  const lines = allLotLines(db);
  const newest = (type: string) =>
    lines.findLast(
      ({ line }) => line.costPerKg !== null && line.outputMeatType === type,
    );
  return products(db.config).map((product) => {
    const { price, cost } = productMoney(db.config, product.id);
    let meat: number | null = 0;
    let lotId: string | null = null;
    for (const type of meatTypes(db.config)) {
      const kg = productMeatKg(db.config, product, type.id);
      if (!kg) continue;
      const found = newest(type.id);
      lotId ??= found?.lot.id ?? null;
      meat = found && meat !== null ? meat + found.line.costPerKg! * kg : null;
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
 *  waiting and no `ownerWasteReceive` jotted yet. The same per line of the PO (`lines`): a
 *  dispatch's row draws from the line its `poLineId` names (none: `"L1"`; one the PO no longer
 *  has: its first line). The whole PO's figures are the lines' added up. */
export function poInfo(db: Database, poLotId: string, exceptId?: string) {
  const terms = poTerms(db, poLotId);
  const lines = orderLines(purchaseOf(db, poLotId)?.values, "purchase");
  const sent = new Map(lines.map((line) => [line.id, 0]));
  const lotIds = new Set<string>();
  for (const e of entries(db, "dispatch")) {
    if (e.id === exceptId) continue;
    for (const line of dispatchLines(e.values))
      if (line.poLotId === poLotId) {
        const id = sent.has(line.poLineId ?? "L1")
          ? (line.poLineId ?? "L1")
          : lines[0].id;
        sent.set(id, sent.get(id)! + line.kg);
        lotIds.add(e.lotId);
      }
  }
  const perLine = lines.map((line) => {
    const t = poTerms(db, poLotId, line.id);
    const sentKg = sent.get(line.id)!;
    return {
      id: line.id,
      line,
      meatType: line.meatType,
      orderedKg: t.meatKg,
      price: t.price,
      amount: t.amount,
      sentKg,
      heldKg: (t.slicedKg ?? t.meatKg - t.wasteKg) - sentKg,
      slicedKg: t.slicedKg,
      lossKg: t.slicedKg === null ? null : t.meatKg - t.slicedKg - t.wasteKg,
      wasteKg: t.wasteKg,
    };
  });
  const losses = perLine.filter((line) => line.lossKg !== null);
  const received = entries(db, "ownerWasteReceive", poLotId);
  return {
    orderedKg: terms.meatKg,
    price: terms.price,
    sentKg: perLine.reduce((a, line) => a + line.sentKg, 0),
    heldKg: perLine.reduce((a, line) => a + line.heldKg, 0),
    slicedKg: terms.slicedKg,
    lossKg: losses.length
      ? losses.reduce((a, line) => a + line.lossKg!, 0)
      : null,
    lines: perLine,
    lotIds: [...lotIds],
    wasteKg: terms.wasteKg,
    wasteReceivedKg: sum(received, "receivedKg"),
    wastePending: terms.wasteKg > 0 && !received.length,
    invoice: entries(db, "meatInvoice", poLotId).at(-1),
  };
}
/** The meat lines of the Stock page before the branches: what each PO เนื้อ line still holds
 *  at the seller (V2-CAL-07; `lineId` and its `meatType`), what each PO รมควัน holds in the central warehouse (V2-CAL-08),
 *  only those with some, and each round sent to smoke with no after-smoking weight jotted
 *  (`waiting`): its meat counts nowhere until that note is jotted. A lot carried over from the old workbook (`old`) holds no stock:
 *  backdated stock is never the true one, so stock starts from what is jotted from now on.
 *  Cost and money still read `poInfo` / `lotInfo`. */
export function meatStock(db: Database) {
  return {
    held: purchaseLots(db)
      .filter((lot) => !lot.old)
      .flatMap((lot) =>
        poInfo(db, lot.id).lines.map((line) => ({
          lot,
          kg: line.heldKg,
          lineId: line.id,
          meatType: line.meatType,
        })),
      )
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
/** Manual central stock, kept apart from PO quantities and costs; a meat transfer leaves
 *  (from คลังกลาง; an old note's Foodiva or none is it) or arrives (to it) on its date. */
export function directMeatStock(
  db: Database,
  meatType: string,
  date = "9999-12-31",
) {
  const moves = entries(db, "transfer").filter(
    (e) => !e.lotId && e.values.meatType === meatType && e.date <= date,
  );
  return (
    sum(
      entries(db, "meatStock").filter(
        (e) => e.values.meatType === meatType && e.date <= date,
      ),
      "qty",
    ) -
    sum(
      moves.filter((e) =>
        [centralPlace, foodivaPlace, "", undefined].includes(e.values.from),
      ),
      "qty",
    ) +
    sum(
      moves.filter((e) => e.values.to === centralPlace),
      "qty",
    )
  );
}
/** All meat ready to allocate in the central warehouse, from POs (each line of its kind) and
 *  direct notes. */
export function centralMeatStock(db: Database, meatType: string) {
  return (
    directMeatStock(db, meatType) +
    meatStock(db)
      .central.flatMap((info) => info.lines)
      .filter((line) => line.outputMeatType === meatType)
      .reduce((total, line) => total + line.centralKg, 0)
  );
}
/** The kg a dispatch form prefills for a PO เนื้อ (its line `poLineId`, else the whole PO) just
 *  added to its lines: what it still holds (without the dispatch being edited, `exceptId`),
 *  capped by what the other lines still leave of `targetKg` (the typed dispatchKg). With no
 *  target: all it holds. Never below 0.
 *  Target 1000, PO-001 holds 500, PO-002 holds 600: PO-001 → 500, then PO-002 → 500. */
export function prefillLineKg(
  db: Database,
  poLotId: string,
  lines: { poLotId: string; kg: number | string; poLineId?: string }[],
  targetKg?: number | null,
  exceptId?: string,
  poLineId?: string,
): number {
  const info = poInfo(db, poLotId, exceptId);
  const held =
    poLineId === undefined
      ? info.heldKg
      : (info.lines.find((line) => line.id === (poLineId || "L1"))?.heldKg ??
        0);
  if (!targetKg || !(targetKg > 0)) return Math.max(0, held);
  const others = lines
    .filter(
      (line) =>
        line.poLotId !== poLotId ||
        (poLineId !== undefined &&
          (line.poLineId || "L1") !== (poLineId || "L1")),
    )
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
 *  dispatch `TR-YYYY-NNNN`, return `TR-YYYY-RNNNN`, ใบรับสินค้า `GR-YYYY-NNNN`, ใบเสนอราคา `QT-YYYY-NNNN`. Deleted ones count: a number is never given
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
  } as const;
  if (kind === "goodsReceipt" || kind === "quotation") {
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

/** The live receipt of a `transfer` sent with "confirm": the destination branch's own. */
const receiptOf = (db: Database, transfer: Entry) =>
  entries(db, "transferReceive", undefined, transfer.values.to).find(
    (e) => e.values.transferId === transfer.id,
  );
const awaitsReceipt = (e: Entry) =>
  e.values.to !== centralPlace && e.values.receive === "confirm";
/** The `transfer` entries still waiting for `branch` to confirm, oldest first. */
export const pendingTransfers = (db: Database, branch: string) =>
  entries(db, "transfer")
    .filter(
      (e) => e.values.to === branch && awaitsReceipt(e) && !receiptOf(db, e),
    )
    .sort(byDateAt);
/** One SKU's quantity into (+) or out of (−) a place: "central" or a branch name. */
type StockMove = {
  sku: string;
  place: string;
  qty: number;
  date: string;
  at: string;
  /** A `stockAdjust`: `qty` is the balance the place holds at the end of `date`, not a change. */
  set?: boolean;
};
/** Every move of SKU stock in the log: what an `expense` of the shop project bought goes into
 *  its warehouse (the central one unless it names a branch; a cancelled row buys nothing), and
 *  a `transfer` leaves `from` on its date and arrives at `to`, at once or, sent with "confirm",
 *  when the branch's receipt says so. Until then it is in `transit`, in neither place. The
 *  Owner's `stockAdjust` sets the balance at its `warehouse` to its `qty` (`set`): whoever
 *  reads the moves (`stockLines`, `branchItem`) walks them in date order and counts the
 *  difference from the balance before, so a set balance holds whatever is backdated. Only a
 *  SKU with a typed quantity moves. `mutate` refuses a write that takes one below zero
 *  (balanceBlock); old data may still hold one. Worked out once per log (as entryIndex): the
 *  log only grows, so its length tells a stale one apart. Read it, never change it. */
const stockMovesOf = new WeakMap<
  Entry[],
  { length: number; walked: ReturnType<typeof walkStockMoves> }
>();
export function stockMoves(db: Database) {
  const cached = stockMovesOf.get(db.entries);
  if (cached?.length === db.entries.length) return cached.walked;
  const walked = walkStockMoves(db);
  stockMovesOf.set(db.entries, { length: db.entries.length, walked });
  return walked;
}
/** In date order, a day's set balance (`stockAdjust`) after its other moves, then as typed:
 *  the order every reader walks the moves in (`stockLines`, `skuBalance`). */
export const byMoveOrder = (a: StockMove, b: StockMove) => {
  const order = (m: StockMove) => `${m.date}${m.set ? 1 : 0}${m.at}`;
  return order(a).localeCompare(order(b));
};
function walkStockMoves(db: Database) {
  const moves: StockMove[] = [];
  const transit: Entry[] = [];
  const move = (
    v: Values,
    place: string,
    sign: number,
    on: Entry,
    set?: boolean,
  ) => {
    if (place)
      moves.push({
        sku: v.sku,
        place,
        qty: sign * num(v, "qty"),
        date: on.date,
        at: on.at,
        set,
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
      move(v, v.warehouse || centralPlace, 1, e);
  }
  // The Owner's set balance at one place (adjustStock).
  for (const e of entries(db, "stockAdjust"))
    if (e.values.sku && typed(e.values, "qty"))
      move(e.values, e.values.warehouse || centralPlace, 1, e, true);
  for (const e of entries(db, "transfer")) {
    const v = e.values;
    if (!v.sku || !typed(v, "qty")) continue;
    move(v, v.from, -1, e);
    const arrived = awaitsReceipt(e) ? receiptOf(db, e) : e;
    if (arrived) move(v, v.to, 1, arrived);
    else transit.push(e);
  }
  return { moves, transit };
}
/** The balance of SKU `sku` at `place` at the end of `date`, as `stockLines` walks it
 *  (`byMoveOrder`). A branch's material reads its daily sheet (`branchItem`) instead. */
export function skuBalance(
  db: Database,
  sku: string,
  place: string,
  date = "9999-12-31",
) {
  return skuDays(db, sku, place)
    .filter((d) => d.date <= date)
    .reduce((_, d) => d.qty, 0);
}
/** A balance by day: the one each day it moves ends on (oldest first), and `base` before the
 *  first. */
export type DayEnds = { base: number; ends: { date: string; qty: number }[] };
/** SKU `sku` at `place` by day (`skuBalance`). */
export const skuEnds = (db: Database, sku: string, place: string): DayEnds => ({
  base: 0,
  ends: skuDays(db, sku, place),
});
/** Each day SKU `sku` moves at `place`, with the balance it ends on. */
function skuDays(db: Database, sku: string, place: string) {
  const days: { date: string; qty: number }[] = [];
  let at = 0;
  for (const m of stockMoves(db)
    .moves.filter((m) => m.sku === sku && m.place === place)
    .sort(byMoveOrder)) {
    at = m.set ? m.qty : at + m.qty;
    if (days.at(-1)?.date === m.date) days.at(-1)!.qty = at;
    else days.push({ date: m.date, qty: at });
  }
  return days;
}
/** One branch item by day (`branchItem`'s `remaining` on every day it moves). */
export const branchEnds = (
  db: Database,
  branch: string,
  itemId: string,
): DayEnds => ({ base: 0, ends: branchWalk(db, branch, itemId).ends });
/** A cooked kind at คลังกลาง by day: its direct notes on every day they move
 *  (`directMeatStock`) beside what the POs hold now (theirs carry no day). */
export function centralMeatEnds(db: Database, meatType: string): DayEnds {
  const lots = centralMeatStock(db, meatType) - directMeatStock(db, meatType);
  return {
    base: lots,
    ends: directMeatDates(db, meatType).map((date) => ({
      date,
      qty: lots + directMeatStock(db, meatType, date),
    })),
  };
}
/** The days a cooked kind's direct notes at คลังกลาง move it (meat added or allocated on no PO). */
export const directMeatDates = (db: Database, meatType: string) =>
  [
    ...new Set(
      [...entries(db, "meatStock"), ...entries(db, "transfer")]
        .filter((e) => !e.lotId && e.values.meatType === meatType)
        .map((e) => e.date),
    ),
  ].sort();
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
        sku: v.sku ?? "",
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
 *  ingredient (「รายชื่อวัตถุดิบ」), or the material list. The rows of 2026-10-14 and before
 *  (raw rice, chili) are gone: nothing brought stock into them. */
export function sheetItems(db: Database, sheet: Sheet): Material[] {
  if (sheet === "materials") return materialList(db);
  const referenced = new Set<string>();
  for (const lot of shipments(db))
    for (const line of orderLines(lot.values, "smokeOrder"))
      if (!line.outputMeatType) referenced.add(line.meatType);
  for (const e of liveEntries(db)) {
    if (e.kind === "config") continue;
    if (
      e.role === "branch" ||
      (e.kind === "stockAdjust" && e.branch) ||
      (e.kind === "transfer" && branches.includes(e.values.to))
    ) {
      if (e.values.meatType) referenced.add(e.values.meatType);
      if (e.values.item) referenced.add(e.values.item);
      if (e.lotId) referenced.add(lotMeatType(db, e.lotId, e.values.lineId));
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
        sku: "",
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
function sheetDays(db: Database, kind: "daily", branch: string, sheet: Sheet) {
  const days = new Map<string, Values>();
  for (const e of entries(db, kind, undefined, branch))
    if (e.values.sheet === sheet)
      days.set(e.date, { ...days.get(e.date), ...e.values });
  return days;
}
/** What a `sale` or an `influencerBox` note of these `values` takes of an item by itself
 *  (V2-CAL-10): over every product, its count × the product's quantity of the item, and for
 *  the chili the `chiliAddons` of a note saved when tubes sold apart had their own field. */
export const noteTakes = (list: Product[], itemId: string, values: Values) =>
  // Divided last: 27 boxes of 120 g are 3.24 kg, not 27 × 0.12.
  list.reduce(
    (a, p) => a + productQty(p, values) * (p.items.get(itemId) ?? 0),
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
 *    (`stockMoves`: a transfer waiting for the branch counts on the day it confirmed).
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
 *  shortcut: the products are read as they stand now, so a change of one works every past day
 *  out again; date the list (a list of `from` dates) when a past day's stock must stand.
 *  ponytail: walks the branch's notes per call; cache per log (as entryIndex) if a long one
 *  gets slow. */
export function branchItem(
  db: Database,
  branch: string,
  itemId: string,
  date: string,
) {
  const { key, daily, taken, weighed, sets, figures, days } = branchWalk(
    db,
    branch,
    itemId,
  );
  let opening = 0;
  let set = false;
  for (const day of days) {
    if (day > date) break;
    const { left, ...moved } = figures(day, opening);
    set ||= sets.has(day) || Object.values(moved).some(Boolean);
    if (day === date) break;
    opening = left + moved.adjusted;
  }
  const now = daily.get(date);
  const { left, ...today } = figures(date, opening);
  return {
    opening,
    ...today,
    waste: num(now ?? {}, key("waste")),
    reason: now?.[key("reason")] ?? "",
    remaining: left + today.adjusted,
    saved: !!now,
    set,
    weigh: weighed && taken.has(date),
  };
}
/** What `branchItem` reads of one item at a branch: each day it moves (`days`, oldest first),
 *  that day's `figures` after an opening, and the balance each such day ends on (`ends`). */
function branchWalk(db: Database, branch: string, itemId: string) {
  const sheet = sheetOf(itemId);
  const key = (figure: string) => `${figure}.${itemId}`;
  const auto = new Map<string, number>();
  const add = (day: string, qty: number) =>
    auto.set(day, (auto.get(day) ?? 0) + qty);
  /** The Owner's set balance of a day at the branch (`stockAdjust`), the latest saved. */
  const sets = new Map<string, { qty: number; at: string }>();
  if (isMeatItem(itemId)) {
    const lots = new Map(db.lots.map((lot) => [lot.id, lot]));
    const old = (lotId: string) => !!lots.get(lotId)?.old;
    // Each kind of meat apart: a Lot line's is its own (the note's `lineId`, none: "L1"), a
    // receipt with no Lot says which.
    const ofKind = (e: Entry) =>
      (e.lotId
        ? lotMeatType(db, e.lotId, e.values.lineId)
        : e.values.meatType || meatItem) === itemId;
    for (const e of entries(db, "receive", undefined, branch))
      if (!old(e.lotId) && ofKind(e)) add(e.date, num(e.values, "kg"));
    // Smoked meat the Owner sent (a transfer on a PO รมควัน), on the day it arrived.
    for (const e of entries(db, "transfer"))
      if (
        (e.lotId || e.values.meatType) &&
        e.values.to === branch &&
        !old(e.lotId) &&
        ofKind(e)
      ) {
        const arrived = awaitsReceipt(e) ? receiptOf(db, e) : e;
        if (arrived) add(arrived.date, num(e.values, "qty"));
      }
    // Meat the Owner sent from the branch elsewhere leaves on the day it was sent.
    for (const e of entries(db, "transfer"))
      if (
        !e.lotId &&
        e.values.meatType &&
        e.values.from === branch &&
        ofKind(e)
      )
        add(e.date, -num(e.values, "qty"));
  }
  for (const e of entries(db, "pay", undefined, branch))
    if (e.values.item === itemId) add(e.date, num(e.values, "qty"));
  const sku = (
    isIngredientItem(itemId)
      ? ingredientList(db.config)
      : sheet === "materials"
        ? materialList(db)
        : meatTypes(db.config).map((type) => ({ id: type.id, sku: type.code }))
  ).find((m) => m.id === itemId)?.sku;
  if (sku)
    for (const move of stockMoves(db).moves)
      if (move.sku !== sku || move.place !== branch) continue;
      else if (!move.set) add(move.date, move.qty);
      else if ((sets.get(move.date)?.at ?? "") <= move.at)
        sets.set(move.date, move);
  // Meat (every kind) is weighed and never comes out as the recipe says: the branch types what it used.
  const weighed = isMeatItem(itemId);
  const list = products(db.config);
  const taken = new Map<string, number>();
  for (const kind of ["sale", "influencerBox"] as const)
    for (const e of entries(db, kind, undefined, branch)) {
      const qty = noteTakes(list, itemId, e.values);
      if (qty) taken.set(e.date, (taken.get(e.date) ?? 0) + qty);
    }
  const daily = sheetDays(db, "daily", branch, sheet);
  const days = new Set([
    ...auto.keys(),
    ...taken.keys(),
    ...daily.keys(),
    ...sets.keys(),
  ]);
  /** A day's own figures after `opening`: in by itself, typed in, typed out, taken by the
   *  boxes, and what the Owner's set balance of the day changed (`adjusted`: it is what the
   *  day ends with, whatever else the day holds). */
  const figures = (day: string, opening: number) => {
    const noted = daily.get(day) ?? {};
    const moved = {
      autoReceived: auto.get(day) ?? 0,
      received: num(noted, key("received")),
      used: num(noted, key("used")),
      sold: weighed ? 0 : (taken.get(day) ?? 0),
    };
    const left =
      opening + moved.autoReceived + moved.received - moved.used - moved.sold;
    const target = sets.get(day);
    return { ...moved, adjusted: target ? target.qty - left : 0, left };
  };
  const sorted = [...days].sort();
  const ends: { date: string; qty: number }[] = [];
  let opening = 0;
  for (const day of sorted) {
    const { left, adjusted } = figures(day, opening);
    opening = left + adjusted;
    ends.push({ date: day, qty: opening });
  }
  return { key, daily, taken, weighed, sets, figures, days: sorted, ends };
}
/** The sale form's preview (V2-BR-13): what a sale of these `values` takes from the branch's
 *  stock and what is left of each item on `date` once it is saved, a line per item of the
 *  branch's sheets that the typed products hold. `saved`: the note being edited, which the
 *  stock already counts when its date is not after `date`. `weigh`: the meat, which the sale
 *  does not take: the form asks for the weight on the sheet instead of a figure. */
export function salePreview(
  db: Database,
  branch: string,
  values: Values,
  date: string,
  saved?: Entry,
) {
  const list = products(db.config);
  return sheets
    .flatMap((sheet) => sheetItems(db, sheet))
    .flatMap((item) => {
      const take = noteTakes(list, item.id, values);
      if (!take) return [];
      const line = { id: item.id, name: item.name, unit: item.unit, take };
      // The meat is not taken (branchItem): the branch weighs what it used.
      if (isMeatItem(item.id)) return [{ ...line, left: 0, weigh: true }];
      const own =
        saved && saved.date <= date
          ? noteTakes(list, item.id, saved.values)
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
/** V2-CAL-13: per supplier, the bills (a PO เนื้อ's Invoice Foodiva, a PO รมควัน's Chef House invoice, a payment's
 *  "ยอดเต็มจำนวน") less the payments naming it. Only suppliers with a bill are listed. */
export function supplierBalances(db: Database): SupplierBalance[] {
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
    // An invoice with no net payable yet bills its kg × price (poTerms).
    const terms = poTerms(db, e.lotId);
    const amount = invoice
      ? typed(invoice.values, "netPayable")
        ? num(invoice.values, "netPayable")
        : terms.amount
      : num(e.values, "invoiceAmount");
    if (e.values.supplier && (invoice || typed(e.values, "invoiceAmount")))
      bill(e.values.supplier, amount);
  }
  for (const e of entries(db, "smokingInvoice"))
    bill(
      entries(db, "smokeOrder", e.lotId).at(-1)?.values.smoker || "Chef House",
      num(e.values, "netPayable"),
    );
  for (const e of entries(db, "pay")) {
    if (!e.values.supplier) continue;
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
/** A money-out line a person paid out of pocket, not the company (V2-PAY-07). */
const isAdvance = (o: Outflow) => !!o.payer && o.payer !== companyPayer;
/** V2-PAY-07: per person, what they paid out of pocket over every money-out line, what the
 *  shop paid back (`reimburse`) and what it still owes them. */
export function advances(db: Database, project?: string) {
  const by = new Map<string, { advanced: number; repaid: number }>();
  const of = (payer: string) => {
    if (!by.has(payer)) by.set(payer, { advanced: 0, repaid: 0 });
    return by.get(payer)!;
  };
  for (const o of project === undefined || project === shopProject
    ? outflows(db)
    : [])
    if (isAdvance(o)) of(o.payer).advanced += o.amount;
  for (const e of entries(db, "expense")) {
    const v = e.values;
    if (
      v.source === "advance" &&
      typed(v, "amount") &&
      (v.status === "paid" || !v.status) &&
      (project === undefined ||
        (v.purpose === "project" && v.project === project))
    )
      of(v.payer || "").advanced += num(v, "amount");
  }
  for (const e of project === undefined || project === shopProject
    ? entries(db, "reimburse")
    : [])
    if (e.values.payer) of(e.values.payer).repaid += num(e.values, "amount");
  return [...by].map(([payer, x]) => ({
    payer,
    ...x,
    left: x.advanced - x.repaid,
  }));
}
/** V2-PAY-08: the money of the entries dated `from`..`to` (text bounds, as `plBetween`), by
 *  whose pocket it left. `paid` is every money-out line, the expense the P&L counts (capex
 *  with it): `company` of it left the shop then, `advanced` left a person's pocket. `repaid`
 *  is what the shop paid people back in the span: no expense, it was one when they paid.
 *  `out` is what really left the shop: `company` + `repaid`. Money in is the `income` notes
 *  received in the span (V2-PAY-09), never the sales as jotted: `salesReceived` is what the
 *  channels paid, `otherReceived` the other income, `received` both, and `net` is
 *  `received − out`. With `project`, only the money in and the `expense` notes jotted for that
 *  project, as `plBetween` reads them; the other money out is the shop project's either way. */
export function cashBetween(
  db: Database,
  from: string,
  to: string,
  project?: string,
) {
  const within = (date: string) => date >= from && date <= to;
  let company = 0,
    advanced = 0;
  for (const o of outflows(db))
    if (within(o.date)) {
      if (isAdvance(o)) advanced += o.amount;
      else company += o.amount;
    }
  // An expense a staff member advanced (พนักงานสำรองจ่าย) left their pocket, not the shop's.
  for (const x of expensesPaid(db, project))
    if (within(x.date)) {
      if (x.advanced) advanced += x.amount;
      else company += x.amount;
    }
  const repaid = sum(
    entries(db, "reimburse").filter((e) => within(e.date)),
    "amount",
  );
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
  const received = salesReceived + otherReceived;
  const out = company + repaid;
  return {
    paid: company + advanced,
    company,
    advanced,
    repaid,
    out,
    salesReceived,
    otherReceived,
    received,
    net: received - out,
  };
}
/** V2-CAL-25: what the sales channels still owe, and the income still awaited. `channels`: a
 *  row per channel of Settings: `sold` is every sale jotted for it, after its GP (money from
 *  the old books, `legacySale`, is already after GP and is the last row's `sold`); `received` the sales receipts
 *  in hand that name it; `left` the difference; `jotted` whether any receipt names it, awaited
 *  ones included (a channel nobody jots receipts for owes all it ever sold). A receipt naming
 *  no channel, or one no longer in Settings, makes a last row with key "". `pending`: the
 *  `income` notes of either type still รอรับ. */
export function receivables(db: Database) {
  const settings = salesChannels(db.config);
  const keys = new Set(settings.map((c) => c.key));
  const all = inflows(db);
  const sales = entries(db, "sale");
  const row = (key: string, name: string, gp: number) => {
    const receipts = all.filter(
      (i) =>
        i.type === "sales" && (keys.has(i.channel) ? i.channel : "") === key,
    );
    // The last row holds the old books' sales: their receipts name no channel.
    const sold = sales.reduce(
      (a, e) =>
        a +
        (key
          ? num(e.values, key) * (1 - gp / 100)
          : num(e.values, legacySale.key)),
      0,
    );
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
    };
  };
  // A channel deleted in Settings is a row only while anything was sold or jotted on it.
  const channels = settings.flatMap((c) => {
    const made = row(c.key, c.name, c.gp);
    return !c.removed || made.sold || made.jotted ? [made] : [];
  });
  const none = row("", "ไม่ระบุช่องทาง", 0);
  const waiting = all.filter((i) => !i.received);
  return {
    channels: none.jotted || none.sold ? [...channels, none] : channels,
    pending: {
      count: waiting.length,
      amount: waiting.reduce((a, i) => a + i.amount, 0),
    },
  };
}
/** V2-CAL-14: the month's gift pieces, of every product, and roughly what they cost (each at
 *  its product's cost; null while one given away has none); never part of the P&L. */
export function giftBoxes(db: Database, month: string) {
  const gifts = entries(db, "influencerBox").filter((e) =>
    e.date.startsWith(month),
  );
  const list = products(db.config);
  const costs = productCosts(db);
  let boxes = 0;
  let value: number | null = 0;
  for (const [at, product] of list.entries()) {
    const qty = gifts.reduce((a, e) => a + productQty(product, e.values), 0);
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
