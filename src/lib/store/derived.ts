/** Figures recomputed from the entry log (stock, cost, yield, money); nothing here is stored.
 *  `today` is always a parameter (`YYYY-MM-DD`, Bangkok), so every function stays pure. */
import { addressText } from "../address";
import { Money, Quantity, Weight, kgUnit } from "../units";
import {
  branches,
  canChange,
  capexCategory,
  centralPlace,
  firstVendors,
  foodivaPlace,
  isFinishedItem,
  finishedType,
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
  productUnit,
  pieceUnit,
  productMoney,
  productQty,
  soldItems,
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
  smokerOf,
  suppliers,
  type Database,
  type Entry,
  type EntryKind,
  type Lot,
  type Values,
  unpack,
  normName,
  forgottenNames,
  rememberedKeys,
  rememberedOf,
  type Remembered,
} from "./model";
const num = (v: Values, key: string) => Number(v[key] || 0);
export const n = num;
export const sum = (items: Entry[], key: string) =>
  items.reduce((a, e) => a + num(e.values, key), 0);
/** The weight `key` of a note holds; 0 while it is not typed. */
const kgOf = (v: Values, key: string) => Weight.of(num(v, key));
const sumKg = (items: Entry[], key: string) =>
  totalKg(items.map((e) => kgOf(e.values, key)));
const totalKg = (list: Quantity[]) => Quantity.sum(list, kgUnit);
/** The money `key` of a note holds; 0 while it is not typed. */
const moneyOf = (v: Values, key: string) => Money.of(num(v, key));
const sumMoney = (items: Entry[], key: string) =>
  Money.sum(items.map((e) => moneyOf(e.values, key)));
/** `by[key]` with `amount` added to it. */
const addTo = (by: Record<string, Money>, key: string, amount: Money) => {
  by[key] = by[key]?.plus(amount) ?? amount;
};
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
/** `make(db)` worked out once per log and reused, as entryIndex: keyed on the log, stale once
 *  it grows, the lots or the config are replaced or a lot is added (mutate pushes a new PO's
 *  lot in place). Read what it returns, never change it. */
export function perLog<T>(make: (db: Database) => T) {
  type Kept = {
    length: number;
    lots: Database["lots"];
    lotCount: number;
    config: Database["config"];
    value: T;
  };
  const kept = new WeakMap<Entry[], Kept>();
  return (db: Database): T => {
    const cached = kept.get(db.entries);
    if (
      cached?.length === db.entries.length &&
      cached.lots === db.lots &&
      cached.lotCount === db.lots.length &&
      cached.config === db.config
    )
      return cached.value;
    const value = make(db);
    kept.set(db.entries, {
      length: db.entries.length,
      lots: db.lots,
      lotCount: db.lots.length,
      config: db.config,
      value,
    });
    return value;
  };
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
/** V2-CAL-01: a sale's money in over every channel.
 *  Money from the old books (`legacySale`) is already after GP: counted whole, GP 0. The
 *  day's total (`saleTotal`), typed, is the money instead of the channels it breaks down. */
const salesOf = (config: Values, sale: Entry) =>
  typed(sale.values, saleTotal.key)
    ? moneyOf(sale.values, saleTotal.key)
    : Money.sum(
        [legacySale, ...salesChannels(config)].map((channel) =>
          moneyOf(sale.values, channel.key),
        ),
      );
/** The GP the channels take from a sale, in baht before rounding: a sum of many is rounded
 *  once, at its end. */
const gpOf = (config: Values, sale: Entry) =>
  salesChannels(config).reduce(
    (a, channel) => a + (num(sale.values, channel.key) * channel.gp) / 100,
    0,
  );
/** A sale's money in (`salesOf`) and the GP the channels take from it (`gpOf`). */
export const saleMoney = (config: Values, sale: Entry) => ({
  sales: salesOf(config, sale),
  gp: Money.of(gpOf(config, sale)),
});
type Outflow = {
  date: string;
  category: string;
  amount: Money;
  payer: string;
  branch: string;
  /** Whose cost it is (`ownerOf`). */
  project: string;
  entryId: string;
};
/** Whether an `expense` buys stock: an item with a code and a typed quantity. */
export const buysStock = (v: Values) => !!v.sku && typed(v, "qty");
/** The place an `expense` buys into, "" for none: the company's its warehouse (an old one saved
 *  none, and stays out of stock), the shop project's its branch (an old one คลังกลาง), any other
 *  project's its own place. */
export const expensePlace = (v: Values) => {
  if (v.purpose !== "project") return v.warehouse || "";
  const project = (v.project ?? "").trim();
  return project === shopProject ? v.warehouse || centralPlace : project;
};
/** An old `expense` of the shop project bought into คลังกลาง: a new one is the company's. */
export const oldCentral = (v: Values) =>
  v.purpose === "project" &&
  expensePlace(v) === centralPlace &&
  (!!v.warehouse || buysStock(v));
/** Who a live PO เนื้อ buys from and a live PO รมควัน is smoked by, by `normName`. */
const poSuppliers = perLog(
  (db) =>
    new Set(
      [
        ...entries(db, "purchase").map((e) => e.values.supplier),
        ...entries(db, "smokeOrder").map((e) => smokerOf(e.values)),
      ]
        .map(normName)
        .filter(Boolean),
    ),
);
/** Per group, every name on a live note (`names`, the last used first; of the vendors then the ones
 *  `config` keeps) and the last of each part jotted with it (`parts`, by `normName`). A name
 *  forgotten (`forgetName`) is back once a later note names it. */
const memory = perLog((db) => {
  const notes = liveEntries(db);
  const read = (group: Remembered) => {
    const rows = group === "vendor" ? suppliers(db.config) : [];
    const forgotten = forgottenNames(db.config, group);
    const parts = new Map<string, Values>();
    const keep = (id: string, values: Values) =>
      parts.set(id, {
        ...parts.get(id),
        // An old address of blank parts is none.
        ...Object.fromEntries(
          Object.entries(values).filter(([, value]) =>
            addressText(value).trim(),
          ),
        ),
      });
    for (const { name, contact, address } of rows)
      keep(normName(name), { contact, address });
    const used: string[] = [];
    for (const e of notes) {
      const keys = rememberedOf(group, e.kind);
      if (!keys) continue;
      const { name: key, ...rest } = keys;
      const typed = e.values[key]?.trim();
      const name = typed || (e.kind === "smokeOrder" ? smokerOf(e.values) : "");
      if (!name) continue;
      const id = normName(name);
      keep(
        id,
        Object.fromEntries(
          Object.entries(rest).map(([part, k]) => [part, e.values[k] ?? ""]),
        ),
      );
      if (typed && e.at > (forgotten[id] ?? "")) used.push(typed);
    }
    const names = new Map<string, string>();
    for (const name of [
      ...used.reverse(),
      ...live(rows).map((row) => row.name),
      // Who pays when nobody advances the money: known before any note says so.
      ...(group === "person" && !forgotten[normName(companyPayer)]
        ? [companyPayer]
        : []),
    ])
      if (!names.has(normName(name))) names.set(normName(name), name);
    return { names: [...names.values()], parts };
  };
  return {
    vendor: read("vendor"),
    customer: read("customer"),
    person: read("person"),
  };
});
/** The names of `group` to suggest on any form, the last used first. */
export const rememberedNames = (db: Database, group: Remembered) =>
  memory(db)[group].names;
/** What was last jotted with `name` (a vendor's `contact`, a customer's `taxId`, …), by part. */
export const rememberedParts = (
  db: Database,
  group: Remembered,
  name = "",
): Values => memory(db)[group].parts.get(normName(name)) ?? {};
/** `last` with `key` typed: a name remembered brings what goes with it on a note of `kind`, unless
 *  something else was typed there. Another name empties what the last one brought, but not on a
 *  `saved` note, where the name may only be spelled right. */
export function fillRemembered(
  db: Database,
  kind: EntryKind,
  last: Values,
  key: string,
  value: string,
  saved = false,
): Values {
  const next = { ...last, [key]: value };
  for (const group of Object.keys(rememberedKeys) as Remembered[]) {
    const keys = rememberedOf(group, kind);
    if (keys?.name !== key) continue;
    const was = rememberedParts(db, group, last[key]);
    const now = rememberedParts(db, group, value);
    for (const [part, k] of Object.entries(keys))
      if (
        part !== "name" &&
        (!last[k] || last[k] === was[part]) &&
        (now[part] || !saved)
      )
        next[k] = now[part] ?? "";
  }
  return next;
}
/** The vendor a new PO of `kind` starts with: the one the PO of its kind jotted last names,
 *  passing over any forgotten; else the kind's first vendor ("" once forgotten). */
export function defaultVendor(
  db: Database,
  kind: keyof typeof firstVendors,
): string {
  const names = rememberedNames(db, "vendor");
  const known = (name = "") =>
    names.find((one) => normName(one) === normName(name));
  return (
    entries(db, kind)
      .map((e) =>
        kind === "purchase" ? e.values.supplier : smokerOf(e.values),
      )
      .findLast(known) ??
    known(firstVendors[kind].name) ??
    ""
  );
}
/** Whose money a note is: a project's slug, "" the company's (บริษัทส่วนกลาง). What goes into
 *  คลังกลาง is the company's cost, whichever project a note was jotted for: goods bought into
 *  it, and a payment (of no branch) for meat or smoking. Any other payment, a branch's note and
 *  a `reimburse` are the shop project's. Worked out on read, so it holds for old notes too. */
export function ownerOf(db: Database, e: Entry): string {
  const v = e.values;
  if (e.kind === "expense" || e.kind === "income") {
    const project = v.purpose === "project" ? (v.project ?? "").trim() : "";
    return e.kind === "expense" &&
      project === shopProject &&
      buysStock(v) &&
      expensePlace(v) === centralPlace
      ? ""
      : project;
  }
  return e.kind === "pay" &&
    !e.branch &&
    (["meat", "smoke"].includes(v.category) ||
      poSuppliers(db).has(normName(v.supplier)))
    ? ""
    : shopProject;
}
/** The project a place belongs to (the reverse of `placesOf`), "" the company. */
const placeProject = (place = "") =>
  ["", centralPlace, foodivaPlace].includes(place)
    ? ""
    : branches.includes(place)
      ? shopProject
      : place;
/** Whose notes a note is among: slugs, "" the company. Money goes by `ownerOf`, a move of stock
 *  by its places (a `transfer` by both ends), any other is the shop project's when a branch's. */
export function projectsOf(db: Database, e: Entry): string[] {
  const v = e.values;
  switch (e.kind) {
    case "expense":
    case "income":
    case "pay":
    case "reimburse":
      return [ownerOf(db, e)];
    case "transfer":
      return [placeProject(v.from), placeProject(v.to)];
    case "stockAdjust":
      return [placeProject(v.warehouse)];
    default:
      return [e.role === "branch" || e.branch ? shopProject : ""];
  }
}
/** V2-PAY-06: every money-out line, each counted once: a payment, a sale's branch expense
 *  (อื่น ๆ) and a gift box's shipping fee (การตลาด). The only reader of money out. */
export function outflows(db: Database): Outflow[] {
  const out: Outflow[] = [];
  const add = (e: Entry, key: string, category: string, payer = "") => {
    if (typed(e.values, key))
      out.push({
        date: e.date,
        category,
        amount: moneyOf(e.values, key),
        payer,
        branch: e.branch,
        project: ownerOf(db, e),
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
  /** Whose money it is (`ownerOf`). */
  project: string;
  amount: Money;
  /** In hand (status รับแล้ว); false while it is still awaited (รอรับ). */
  received: boolean;
  entryId: string;
};
/** V2-PAY-09: every money-in line of the `income` notes: one with an amount typed that is not
 *  cancelled. The only reader of income, as `outflows` is of money out; a branch's sales are
 *  `saleMoney`. A status never picked is รับแล้ว (an amount is typed), as the ledger reads it. */
function inflows(db: Database): Inflow[] {
  return entries(db, "income")
    .filter((e) => e.values.status !== "cancelled" && typed(e.values, "amount"))
    .map((e) => ({
      date: e.date,
      type: e.values.incomeType === "sales" ? "sales" : "other",
      item: e.values.item ?? "",
      channel: e.values.incomeType === "sales" ? (e.values.channel ?? "") : "",
      project: ownerOf(db, e),
      amount: moneyOf(e.values, "amount"),
      received: e.values.status !== "pending",
      entryId: e.id,
    }));
}
type Pl = {
  /** The sales receipts received (V2-PAY-09 `รับเงินค่าขาย`): what the channels paid, already
   *  after their GP. */
  sales: Money;
  /** 0: a receipt is the money after GP. Kept so `income − gp` reads the same everywhere. */
  gp: Money;
  /** Other income received (V2-PAY-09), and the same money per `item` ("": none typed). */
  otherIncome: Money;
  byIncome: Record<string, Money>;
  /** All revenue: `sales + otherIncome`. */
  income: Money;
  /** Pieces sold, of every product (boxes while the box is the only one), as the branches
   *  jotted them: no longer money, the revenue is the receipts. */
  boxes: Quantity;
  /** The sales receipts received per the channel they name (`channel`, already after its GP;
   *  one naming none is in no key). They add up to `sales` when every receipt names one. */
  byChannel: Record<string, Money>;
  /** A share indicator, not money: the branches' live `sale` notes per branch ("": a sale
   *  with no branch, `noBranch`), before the channels' GP (`saleMoney`). Only of the shop
   *  project (no `project`, or `shopProject`): the branches sell for it alone. */
  byBranch: Record<string, Money>;
  byCategory: Record<string, Money>;
  opex: Money;
  profit: Money;
  capex: Money;
};
/** An `expense` note's ประเภทสินค้า as a pay category: the four the ledger shares
 *  (`categoryTypes` of ledger.ts), a pay category of that name, else the type itself. */
const expenseTypes: Record<string, string> = {
  วัสดุบรรจุภัณฑ์: "packaging",
  วัตถุดิบ: "ingredient",
  // Goods bought ready to sell: a cost of goods, as an ingredient is.
  [finishedType]: "ingredient",
  สินทรัพย์: capexCategory,
  อื่นๆ: "other",
};
/** V2-LED-06 (2026-10-14): the `expense` notes of Accounting that are paid (จ่ายแล้ว, or an
 *  amount typed with no status), as money out. With `project`, only its own (`ownerOf`; "" the
 *  company's); without, every one. */
function expensesPaid(db: Database, project?: string) {
  const names = new Map(payCategories(db.config).map((c) => [c.name, c.id]));
  return entries(db, "expense")
    .filter(
      (e) =>
        typed(e.values, "amount") &&
        (e.values.status === "paid" || !e.values.status) &&
        (project === undefined || ownerOf(db, e) === project),
    )
    .map(({ date, values: v }) => ({
      date,
      category:
        expenseTypes[v.itemType] ??
        names.get(v.itemType) ??
        (v.itemType || "other"),
      amount: moneyOf(v, "amount"),
      advanced: v.source === "advance",
      payer: v.payer || "",
    }));
}
/** The money-out lines of `project` (`ownerOf`; "" the company's), of all without one. */
const outflowsOf = (db: Database, project?: string) =>
  outflows(db).filter((o) => project === undefined || o.project === project);
/** V2-CAL-02 over the entries dated `from`..`to`, both ends included:
 *  `profit = sales − gp + otherIncome − opex`. อุปกรณ์/ลงทุน stays out of the profit. The
 *  revenue is the `income` notes received, on their dates (2026-10-14: the sales receipts are
 *  the sales, a branch's `sale` notes are not money here, only `byBranch`). The money out is the
 *  money-out lines (`outflows`) and the paid `expense` notes (`expensesPaid`). With `project`,
 *  only what is its own (`ownerOf`), "" being the company: every project and the company add up
 *  to the figures without one. The bounds compare as text: a prefix is a `from` (`2026-09`), and a prefix
 *  with `~` behind it a `to` that takes in every date under it. */
export function plBetween(
  db: Database,
  from: string,
  to: string,
  project?: string,
): Pl {
  const within = (date: string) => date >= from && date <= to;
  const byBranch: Record<string, Money> = {};
  const sold = soldItems(db.config);
  let boxes = Quantity.zero(pieceUnit(sold));
  const shops = project === undefined || project === shopProject;
  for (const sale of shops ? entries(db, "sale") : [])
    if (within(sale.date)) {
      boxes = boxes.plus(pieces(sold, sale.values));
      addTo(byBranch, sale.branch, salesOf(db.config, sale));
    }
  // A category deleted in Settings is a line only while money went out under it.
  const byCategory: Record<string, Money> = Object.fromEntries(
    live(payCategories(db.config)).map((c) => [c.id, Money.zero]),
  );
  for (const o of [...outflowsOf(db, project), ...expensesPaid(db, project)])
    if (within(o.date)) addTo(byCategory, o.category, o.amount);
  const capex = byCategory[capexCategory] ?? Money.zero;
  const opex = Money.sum(Object.values(byCategory)).minus(capex);
  let sales = Money.zero,
    otherIncome = Money.zero;
  const byIncome: Record<string, Money> = {};
  const byChannel: Record<string, Money> = {};
  for (const i of inflows(db))
    if (
      i.received &&
      within(i.date) &&
      (project === undefined || i.project === project)
    ) {
      if (i.type === "sales") {
        sales = sales.plus(i.amount);
        if (i.channel) addTo(byChannel, i.channel, i.amount);
      } else {
        otherIncome = otherIncome.plus(i.amount);
        addTo(byIncome, i.item, i.amount);
      }
    }
  const income = sales.plus(otherIncome);
  return {
    sales,
    gp: Money.zero,
    otherIncome,
    byIncome,
    income,
    boxes,
    byChannel,
    byBranch,
    byCategory,
    opex,
    profit: income.minus(opex),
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
  // Unrounded until the end: a GP share of each sale is not whole satang.
  const net: Record<string, number> = {};
  for (const sale of entries(db, "sale"))
    if (sale.date >= from && sale.date <= to)
      net[sale.branch] =
        (net[sale.branch] ?? 0) +
        salesOf(db.config, sale).baht -
        gpOf(db.config, sale);
  return Object.fromEntries(
    Object.entries(net).map(([branch, baht]) => [branch, Money.of(baht)]),
  );
}
type SalesSummaryRow = {
  /** The day (`YYYY-MM-DD`) or the month (`YYYY-MM`); "" on the totals. */
  key: string;
  /** "": a sale with no branch (`noBranch`), and the totals. */
  branch: string;
  /** Pieces sold per product id, of every product (`off` too); a zero is left out. */
  counts: Record<string, Quantity>;
  /** As `byBranch` of `plBetween` reads it: `saleMoney`, before the channels' GP. */
  money: Money;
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
  const list = soldItems(db.config);
  const rows = new Map<string, SalesSummaryRow>();
  const total: SalesSummaryRow = {
    key: "",
    branch: "",
    counts: {},
    money: Money.zero,
  };
  const add = (row: SalesSummaryRow, sale: Entry) => {
    for (const product of list) {
      const qty = Quantity.of(productQty(product, sale.values), product.unit);
      if (!qty.isZero())
        row.counts[product.id] = row.counts[product.id]?.plus(qty) ?? qty;
    }
    row.money = row.money.plus(salesOf(db.config, sale));
  };
  for (const sale of entries(db, "sale"))
    if (sale.date.startsWith(period)) {
      const key = sale.date.slice(0, by === "day" ? 10 : 7);
      const id = `${key} ${sale.branch}`;
      if (!rows.has(id))
        rows.set(id, {
          key,
          branch: sale.branch,
          counts: {},
          money: Money.zero,
        });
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
export type PoLine = { poLotId: string; kg: Quantity; poLineId?: string };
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
          kg: kgOf(row, "kg"),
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
      ? [{ poLotId: v.poLotId, kg: kgOf(v, "dispatchKg") }]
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
  v: { vatRate?: string; vat?: string; vatMode?: string },
) {
  const figure = (text: string) => (text.trim() ? Number(text) : NaN);
  const amounts = items.map((item) => {
    const amount = figure(item.qty) * figure(item.price);
    return Number.isFinite(amount) ? Money.of(amount) : null;
  });
  const priced = amounts.some((amount) => amount !== null);
  const typed = Number(v.vatRate?.trim() || (v.vat === "1" ? 7 : 0));
  const rate = Number.isFinite(typed) && typed > 0 ? typed : 0;
  // The figures of the document's paper, by its VAT mode (2026-12-16; none saved: on top).
  const t = documentTotals(items, v.vatMode, rate);
  return { amounts, priced, sum: t.subtotal, rate, vat: t.vat, total: t.grand };
}
/** How a document counts VAT (2026-12-16): "exclude" adds `vatRate`% on top (also a document
 *  saved before the choice), "include" takes it out of prices that hold it, "none" has none. */
export type VatMode = "exclude" | "include" | "none";
/** A line's จำนวน × ราคาต่อหน่วย as `mutate` reads them (`Number`), rounded to the satang so the
 *  sum equals the printed lines: 0 while either is empty or not a number. */
export const lineAmount = (item: Pick<ReceiptLine, "qty" | "price">) => {
  const figure = (text = "") => (text.trim() ? Number(text) : NaN);
  return Money.of(figure(item.qty) * figure(item.price));
};
/** A ใบเสนอราคา / ใบกำกับภาษี / ใบรับสินค้า's totals as its paper, History and print show them:
 *  the sum of the lines (`lineAmount`), then by `vatMode` the subtotal before VAT, the VAT
 *  (rounded to the satang) and the grand total. */
export function documentTotals(
  items: Pick<ReceiptLine, "qty" | "price">[],
  vatMode: string | undefined,
  vatRate: number | string,
) {
  const sum = Money.sum(items.map(lineAmount));
  const typed = Number(vatRate);
  const rate = Number.isFinite(typed) && typed > 0 ? typed : 0;
  if (vatMode === "include") {
    const vat = Money.of(sum.baht - sum.baht / (1 + rate / 100));
    return { subtotal: sum.minus(vat), vat, grand: sum };
  }
  if (vatMode === "none") return { subtotal: sum, vat: Money.zero, grand: sum };
  // As receiptTotals always did: rate% of the sum, to the satang.
  const vat = sum.times(rate / 100);
  return { subtotal: sum, vat, grand: sum.plus(vat) };
}
/** The live `purchase` entry of a PO lot. */
const purchaseOf = (db: Database, poLotId: string) =>
  entries(db, "purchase", poLotId).at(-1);
/** The live invoice of a PO เนื้อ (`meatInvoice`) or a PO รมควัน (`smokingInvoice`): one per
 *  PO, `mutate` refuses a second. */
export const invoiceOf = (db: Database, lotId: string) =>
  entries(db, "meatInvoice", lotId).at(-1) ??
  entries(db, "smokingInvoice", lotId).at(-1);
/** A meat invoice's per-line terms (`values.lineTerms`): JSON `{ [lineId]: { orderedKg?,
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
    const meatKg = kgOf(from("orderedKg"), "orderedKg");
    const price = num(from("price"), "price");
    return {
      meatKg,
      wasteKg: kgOf(from("wasteKg"), "wasteKg"),
      price,
      /** Null while not typed: then all but the waiting meat is there to smoke, none lost. */
      slicedKg: typed(line, "slicedKg") ? kgOf(line, "slicedKg") : null,
      amount: Money.of(meatKg.value * price),
      priced:
        typed(from("orderedKg"), "orderedKg") && typed(from("price"), "price"),
    };
  };
  if (lineId !== undefined) {
    const line = lines.find((l) => l.id === (lineId || "L1"));
    return line
      ? ofLine(line)
      : {
          meatKg: Weight.zero,
          wasteKg: Weight.zero,
          price: 0,
          slicedKg: null,
          amount: Money.zero,
          priced: false,
        };
  }
  const all = lines.map(ofLine);
  if (all.length === 1) return all[0];
  const meatKg = totalKg(all.map((line) => line.meatKg));
  const sliced = all.flatMap((line) => line.slicedKg ?? []);
  // Rounded once, over the lines.
  const baht = all.reduce((a, line) => a + line.meatKg.value * line.price, 0);
  return {
    meatKg,
    wasteKg: totalKg(all.map((line) => line.wasteKg)),
    price: meatKg.isZero() ? 0 : baht / meatKg.value,
    slicedKg: sliced.length === all.length ? totalKg(sliced) : null,
    amount: Money.of(baht),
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
  return (
    !typed(e.values, "dispatchKg") ||
    sameKg(totalKg(lines.map((line) => line.kg)), kgOf(e.values, "dispatchKg"))
  );
}
/** Two weights are the same when what is between them prints as 0, either way round: an old
 *  dispatch split over PO lines lost a few grams (3 × 33.333 against 100). */
export const sameKg = (a: Quantity, b: Quantity) =>
  a.minus(b).isZero() || b.minus(a).isZero();
/** Whether a dispatch is not fully linked to live POs เนื้อ (V2-LOT-03). */
export const isUnlinkedDispatch = (db: Database, e: Entry) =>
  e.kind === "dispatch" &&
  !isLinked(new Set(purchaseLots(db).map((lot) => lot.id)), e);
/** One dispatch round of a PO รมควัน and its steps (entries naming it in `dispatchId`). */
export type Round = {
  dispatch: Entry;
  /** TR-YYYY-NNNN */
  number: string;
  sentKg: Quantity;
  /** Σ cmReceive.receivedKg, and whether one with a weight is jotted. */
  receivedKg: Quantity;
  received: boolean;
  /** receivedKg − sentKg once received (0 = "ตรงกับตอนส่ง"), else null. */
  receiveDiffKg: Quantity | null;
  /** Σ smoked.smokedKg, Σ smoked.boxes. */
  smokedKg: Quantity;
  boxes: Quantity;
  /** The waste base: receivedKg when received, else sentKg. */
  wasteBaseKg: Quantity;
  /** wasteBaseKg − smokedKg once a smoked weight is jotted, else null; and as % of the base. */
  wasteKg: Quantity | null;
  wastePct: number | null;
  /** Σ return.returnKg, Σ return.shippingFee (a round trip, both legs). */
  returnKg: Quantity;
  shippingFee: Money;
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
    const sentKg = kgOf(dispatch.values, "dispatchKg");
    const receives = of("cmReceive");
    const received = receives.some((e) => typed(e.values, "receivedKg"));
    const receivedKg = sumKg(receives, "receivedKg");
    const smoked = of("smoked");
    const smokedKg = sumKg(smoked, "smokedKg");
    const wasteBaseKg = received ? receivedKg : sentKg;
    const weighed = smoked.some((e) => typed(e.values, "smokedKg"));
    const wasteKg = weighed ? wasteBaseKg.minus(smokedKg) : null;
    const returns = of("return");
    return {
      dispatch,
      number: roundLabel(dispatch),
      sentKg,
      receivedKg,
      received,
      receiveDiffKg: received ? receivedKg.minus(sentKg) : null,
      smokedKg,
      boxes: Quantity.of(sum(smoked, "boxes"), productUnit(boxProduct)),
      wasteBaseKg,
      wasteKg,
      wastePct:
        wasteKg !== null && wasteBaseKg.isPositive()
          ? (wasteKg.value / wasteBaseKg.value) * 100
          : null,
      returnKg: sumKg(returns, "returnKg"),
      shippingFee: sumMoney(returns, "shippingFee"),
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
  capacityKg: Quantity;
  /** Σ dispatchKg over the rounds, and capacityKg − that (below 0 when sent past it). */
  sentKg: Quantity;
  remainingKg: Quantity;
  rounds: Round[];
  /** Totals over the rounds. backKg = Σ smokedKg: what yield, cost and the central stock use. */
  receivedKg: Quantity;
  backKg: Quantity;
  wasteKg: Quantity;
  boxes: Quantity;
  shippingFee: Money;
  /** Σ over the dispatches' lines of kg × that PO เนื้อ line's price (poTerms; live POs only). */
  meatCost: Money;
  /** Every dispatch fully linked (V2-LOT-03), and at least one. */
  linked: boolean;
  yield: number | null;
  /** backKg less what the branches received of it and what the Owner sent them. */
  centralKg: Quantity;
};
/** One line of a PO รมควัน with its own figures (V2-CAL-03..08 per line). */
type LotLineInfo = RoundFigures & {
  line: OrderLine;
  id: string;
  /** The raw kind sent, and the kind it puts in stock (`lineMeatType`). */
  meatType: string;
  outputMeatType: string;
  /** The line's part of the smoking invoice: by kg sent to smoke on each line (by rawKg
   *  while nothing is sent), rounded to the satang, the last line taking the remainder, so the
   *  parts add up to `fee` exactly. */
  feeShare: Money;
  /** (meatCost + feeShare + shippingFee) ÷ backKg, once linked, back and invoiced: a rate,
   *  so a number until it is printed, like the two per box. */
  costPerKg: number | null;
  meatPerBox: number | null;
  costPerBox: number | null;
};
type LotInfo = RoundFigures & {
  lot: Lot;
  /** The PO รมควัน's one smoking invoice: its netPayable. */
  fee: Money;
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
/** `total` split over `weights`, the last part taking the remainder: the parts add up to
 *  `total` exactly. No weight at all: even parts. */
export function spreadFee(total: Money, weights: number[]): Money[] {
  const all = weights.reduce((a, w) => a + w, 0);
  let left = total;
  return weights.map((w, at) => {
    const part =
      at === weights.length - 1
        ? left
        : total.times(all > 0 ? w / all : 1 / weights.length);
    left = left.minus(part);
    return part;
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
  const figures = (capacityKg: Quantity, of: (e: Entry) => boolean) => {
    const sent = dispatches.filter(of);
    const ofRounds = rounds.filter((round) => of(round.dispatch));
    const sentKg = sumKg(sent, "dispatchKg");
    const backKg = totalKg(ofRounds.map((round) => round.smokedKg));
    // In baht, unrounded: the cost per kg divides it.
    let meat = 0;
    for (const e of sent)
      for (const line of dispatchLines(e.values))
        if (pos.has(line.poLotId))
          meat +=
            line.kg.value *
            poTerms(db, line.poLotId, line.poLineId ?? "L1").price;
    const f: RoundFigures = {
      capacityKg,
      sentKg,
      remainingKg: capacityKg.minus(sentKg),
      rounds: ofRounds,
      receivedKg: totalKg(ofRounds.map((round) => round.receivedKg)),
      backKg,
      wasteKg: totalKg(ofRounds.flatMap((round) => round.wasteKg ?? [])),
      boxes: Quantity.sum(
        ofRounds.map((round) => round.boxes),
        productUnit(boxProduct),
      ),
      shippingFee: Money.sum(ofRounds.map((round) => round.shippingFee)),
      meatCost: Money.of(meat),
      linked: sent.length > 0 && sent.every((e) => isLinked(pos, e)),
      yield:
        sentKg.isZero() || backKg.isZero() ? null : backKg.value / sentKg.value,
      // A transfer leaves on its date, confirmed by the branch or not.
      centralKg: backKg
        .minus(sumKg(receives.filter(of), "kg"))
        .minus(sumKg(transfers.filter(of), "qty")),
    };
    return { f, meat };
  };
  const whole = figures(
    totalKg(lines.map((line) => kgOf(line, "rawKg"))),
    () => true,
  );
  const fee = moneyOf(invoiceOf(db, lotId)?.values ?? {}, "netPayable");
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
    (dispatches.length && !whole.f.linked ? 1 : 0);
  const box = products(db.config).find((p) => p.id === boxProduct);
  const pack = productMoney(db.config, boxProduct).cost ?? 0;
  /** V2-CAL-05: (meat + the smoking invoice + shipping) ÷ the weight after smoking, and per
   *  box at `type` (no meat of it in the box, 0 kg: no cost from it, so boxCost looks on). */
  const costs = (
    { f, meat }: ReturnType<typeof figures>,
    share: Money,
    type: string,
  ) => {
    const costPerKg =
      f.linked && f.backKg.isPositive() && fee.isPositive()
        ? (meat + share.plus(f.shippingFee).baht) / f.backKg.value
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
    of: figures(kgOf(line, "rawKg"), (e) => lineOf(e) === line.id),
  }));
  const anySent = perLine.some(({ of }) => of.f.sentKg.isPositive());
  const shares = spreadFee(
    fee,
    perLine.map(({ of: { f } }) => (anySent ? f.sentKg : f.capacityKg).value),
  );
  const lot = db.lots.find((lot) => lot.id === lotId)!;
  return {
    lot,
    ...whole.f,
    fee,
    missing,
    unlinked,
    yellow,
    complete: yellow === 0,
    ...costs(whole, fee, lineMeatType(lines[0])),
    lines: perLine.map(({ line, of }, at) => ({
      ...of.f,
      line,
      id: line.id,
      meatType: line.meatType,
      outputMeatType: lineMeatType(line),
      feeShare: shares[at],
      ...costs(of, shares[at], lineMeatType(line)),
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
  return totalKg(
    lotLines(db, lotId)
      .filter((line) => of(line.id))
      .map((line) => kgOf(line, "rawKg")),
  ).minus(
    sumKg(
      entries(db, "dispatch", lotId).filter(
        (e) => e.id !== exceptId && of(e.values.lineId || "L1"),
      ),
      "dispatchKg",
    ),
  );
}
/** The warning a dispatch form shows (never a refusal): "" while `kg` fits what the PO
 *  รมควัน (its line `lineId`, else the whole PO) has left, else how far past it. */
export function capacityWarning(
  db: Database,
  lotId: string,
  kg: Quantity,
  exceptId?: string,
  lineId?: string,
) {
  const left = remainingKg(db, lotId, exceptId, lineId);
  const after = left.minus(kg);
  return after.isNegative()
    ? `เกินน้ำหนักของ PO รมควัน ${after.abs().format()} (เหลือ ${left.format()}) แต่ยังบันทึกได้`
    : "";
}
/** Every line of every PO รมควัน with its figures, oldest PO first, each PO's lines in order. */
const allLotLines = (db: Database) =>
  shipments(db).flatMap((lot) =>
    lotInfo(db, lot.id).lines.map((line) => ({ lot, line })),
  );
/** The cost of one standard box sold, from the newest PO รมควัน line that has one (V2-CAL-06).
 *  `meat` and `pack` are rates (unrounded), `total` the two as money. */
export function boxCost(db: Database) {
  const found = allLotLines(db).findLast(
    ({ line }) => line.meatPerBox !== null,
  );
  return found
    ? {
        lotId: found.lot.id,
        meat: found.line.meatPerBox!,
        pack: productMoney(db.config, boxProduct).cost ?? 0,
        total: Money.of(found.line.costPerBox!),
      }
    : null;
}
/** V2-CAL-06 per product and finished good (`soldItems`): its price, and the cost of one piece: its meat
 *  (`productMeatKg`), each kind at the cost per kg of the newest PO รมควัน line of that kind
 *  that has one (`lotId`: the first kind's lot), and its own other cost (0 while none is set).
 *  `meat` and `other` are rates (unrounded: a count multiplies them), `total` the two as money.
 *  `meat` and `total` are null while a kind of meat it holds has no such line to cost it from. */
export function productCosts(db: Database) {
  const lines = allLotLines(db);
  const newest = (type: string) =>
    lines.findLast(
      ({ line }) => line.costPerKg !== null && line.outputMeatType === type,
    );
  return soldItems(db.config).map((product) => {
    const { price, cost } = productMoney(db.config, product.id);
    // What a finished good cost is not known: never a cost of 0.
    let meat: number | null = isFinishedItem(product.id) ? null : 0;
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
      total: meat === null ? null : Money.of(meat + other),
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
  const sent = new Map(lines.map((line) => [line.id, Weight.zero]));
  const lotIds = new Set<string>();
  for (const e of entries(db, "dispatch")) {
    if (e.id === exceptId) continue;
    for (const line of dispatchLines(e.values))
      if (line.poLotId === poLotId) {
        const id = sent.has(line.poLineId ?? "L1")
          ? (line.poLineId ?? "L1")
          : lines[0].id;
        sent.set(id, sent.get(id)!.plus(line.kg));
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
      heldKg: (t.slicedKg ?? t.meatKg.minus(t.wasteKg)).minus(sentKg),
      slicedKg: t.slicedKg,
      lossKg:
        t.slicedKg === null
          ? null
          : t.meatKg.minus(t.slicedKg).minus(t.wasteKg),
      wasteKg: t.wasteKg,
    };
  });
  const losses = perLine.flatMap((line) => line.lossKg ?? []);
  const received = entries(db, "ownerWasteReceive", poLotId);
  return {
    orderedKg: terms.meatKg,
    price: terms.price,
    sentKg: totalKg(perLine.map((line) => line.sentKg)),
    heldKg: totalKg(perLine.map((line) => line.heldKg)),
    slicedKg: terms.slicedKg,
    lossKg: losses.length ? totalKg(losses) : null,
    lines: perLine,
    lotIds: [...lotIds],
    wasteKg: terms.wasteKg,
    wasteReceivedKg: sumKg(received, "receivedKg"),
    wastePending: terms.wasteKg.isPositive() && !received.length,
    invoice: entries(db, "meatInvoice", poLotId).at(-1),
  };
}
/** The meat lines of the Stock page before the branches: what each PO เนื้อ line still holds
 *  at the seller (V2-CAL-07; `lineId` and its `meatType`), what each PO รมควัน holds in the central warehouse (V2-CAL-08),
 *  only those with some, and each round sent to smoke with no after-smoking weight jotted
 *  (`waiting`): its meat counts nowhere until that note is jotted. A lot carried over from the old workbook (`old`) holds no stock:
 *  backdated stock is never the true one, so stock starts from what is jotted from now on.
 *  Cost and money still read `poInfo` / `lotInfo`. Worked out once per log (perLog). */
export const meatStock = perLog((db: Database) => ({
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
    .filter((po) => po.kg.isPositive()),
  central: shipments(db)
    .filter((lot) => !lot.old)
    .map((lot) => lotInfo(db, lot.id))
    // To the gram, as `carryOvers` reads it.
    .filter((info) => info.backKg.milli > 0),
  waiting: shipments(db)
    .filter((lot) => !lot.old)
    .flatMap((lot) =>
      roundsOf(db, lot.id)
        .filter((round) => round.wasteKg === null)
        .map((round) => ({ lot, round })),
    ),
}));
/** Manual central stock, kept apart from PO quantities and costs; a meat transfer leaves
 *  (from คลังกลาง; an old note's `foodivaPlace` or none is it) or arrives (to it) on its date. */
export function directMeatStock(
  db: Database,
  meatType: string,
  date = "9999-12-31",
) {
  const moves = entries(db, "transfer").filter(
    (e) => !e.lotId && e.values.meatType === meatType && e.date <= date,
  );
  return sumKg(
    entries(db, "meatStock").filter(
      (e) => e.values.meatType === meatType && e.date <= date,
    ),
    "qty",
  )
    .minus(
      sumKg(
        moves.filter((e) =>
          [centralPlace, foodivaPlace, "", undefined].includes(e.values.from),
        ),
        "qty",
      ),
    )
    .plus(
      sumKg(
        moves.filter((e) => e.values.to === centralPlace),
        "qty",
      ),
    );
}
/** All meat ready to allocate in the central warehouse, from POs (each line of its kind) and
 *  direct notes. */
export function centralMeatStock(db: Database, meatType: string) {
  return totalKg([
    directMeatStock(db, meatType),
    ...meatStock(db)
      .central.flatMap((info) => info.lines)
      .filter((line) => line.outputMeatType === meatType)
      .map((line) => line.centralKg),
  ]);
}
/** The kg a dispatch form prefills for a PO เนื้อ (its line `poLineId`, else the whole PO) just
 *  added to its lines: what it still holds (without the dispatch being edited, `exceptId`),
 *  capped by what the other lines still leave of `targetKg` (the typed dispatchKg). With no
 *  target: all it holds. Never below 0, and to the 2 decimals a form takes.
 *  Target 1000, PO-001 holds 500, PO-002 holds 600: PO-001 → 500, then PO-002 → 500. */
export function prefillLineKg(
  db: Database,
  poLotId: string,
  lines: { poLotId: string; kg: string; poLineId?: string }[],
  targetKg?: Quantity,
  exceptId?: string,
  poLineId?: string,
): Quantity {
  const info = poInfo(db, poLotId, exceptId);
  const held =
    poLineId === undefined
      ? info.heldKg
      : (info.lines.find((line) => line.id === (poLineId || "L1"))?.heldKg ??
        Weight.zero);
  let free = held;
  if (targetKg?.isPositive()) {
    const others = lines.filter(
      (line) =>
        line.poLotId !== poLotId ||
        (poLineId !== undefined &&
          (line.poLineId || "L1") !== (poLineId || "L1")),
    );
    const lacking = targetKg.minus(
      totalKg(others.map((line) => kgOf(line, "kg"))),
    );
    if (lacking.lt(held)) free = lacking;
  }
  return free.isNegative() ? Weight.zero : free.rounded();
}
/** The smoke service rate per kg for `kg` (Settings tiers): from 1,500 kg, from 1,000, below. */
export function smokeServiceRate(config: Values, kg: Quantity) {
  if (kg.value >= 1500) return num(config, "smokeRate1500");
  if (kg.value >= 1000) return num(config, "smokeRate1000");
  return num(config, "smokeRate");
}
/** The number the next document of `kind` gets, as `mutate` issues it on `date`: PO เนื้อ
 *  `PO-YYYY-NNNN`, PO รมควัน `SO-YYYY-NNNN` (the lot's number and the entry's orderNumber),
 *  dispatch `TR-YYYY-NNNN`, return `TR-YYYY-RNNNN`, ใบรับสินค้า `GR-YYYY-NNNN`, ใบเสนอราคา `QT-YYYY-NNNN`,
 *  ใบกำกับภาษี / ใบเสร็จ `INV-YYYY-NNNN`. Deleted ones count: a number is never given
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
    taxInvoice: ["INV", "taxInvoiceNumber"],
  } as const;
  if (
    kind === "goodsReceipt" ||
    kind === "quotation" ||
    kind === "taxInvoice"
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

/** The live receipt of a `transfer` sent with "confirm": the destination branch's own. */
const receiptOf = (db: Database, transfer: Entry) =>
  entries(db, "transferReceive", undefined, transfer.values.to).find(
    (e) => e.values.transferId === transfer.id,
  );
// Only a branch has an account to confirm with: what goes anywhere else is there at once.
const awaitsReceipt = (e: Entry) =>
  branches.includes(e.values.to) && e.values.receive === "confirm";
/** The `transfer` entries still waiting for `branch` to confirm, oldest first. */
export const pendingTransfers = (db: Database, branch: string) =>
  entries(db, "transfer")
    .filter(
      (e) => e.values.to === branch && awaitsReceipt(e) && !receiptOf(db, e),
    )
    .sort(byDateAt);
/** One SKU's quantity into (+) or out of (−) a place (`places`). */
type StockMove = {
  sku: string;
  place: string;
  qty: Quantity;
  date: string;
  at: string;
  /** A `stockAdjust`: `qty` is the balance the place holds on `date` once it is typed, not a change. */
  set?: boolean;
};
/** Every move of SKU stock in the log: what an `expense` bought goes into its place
 *  (`expensePlace`; a cancelled row buys nothing), and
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
/** In date order, then as typed: a set balance (`stockAdjust`) holds over what was typed before
 *  it, and a move typed after it the same day counts on top. The order every reader walks the
 *  moves in (`stockLines`, `skuBalance`). */
export const byMoveOrder = (a: StockMove, b: StockMove) => {
  const order = (m: StockMove) => `${m.date}${m.at}${m.set ? 1 : 0}`;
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
        qty: Quantity.of(sign * num(v, "qty")),
        date: on.date,
        at: on.at,
        set,
      });
  };
  for (const e of entries(db, "expense")) {
    const v = e.values;
    if (buysStock(v) && v.status !== "cancelled")
      move(v, expensePlace(v), 1, e);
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
    .reduce((_, d) => d.qty, Quantity.zero(skuUnit(db, sku)));
}
/** The unit SKU `sku` is counted in: a kind of meat's, a material's or an ingredient's; ""
 *  for a code that names nothing. */
export const skuUnit = (db: Database, sku: string) =>
  meatTypes(db.config).some((type) => type.code === sku)
    ? kgUnit
    : ([...materialList(db), ...ingredientList(db.config)].find(
        (m) => m.sku === sku,
      )?.unit ?? "");
/** A balance on the days it moves, oldest first: what each ends on. */
type DayEnd = { date: string; qty: Quantity };
/** A balance by day: the one each day it moves ends on (oldest first), and `base` before the
 *  first. */
export type DayEnds = { base: Quantity; ends: DayEnd[] };
/** SKU `sku` at `place` by day (`skuBalance`). */
export const skuEnds = (db: Database, sku: string, place: string): DayEnds => ({
  base: Quantity.zero(skuUnit(db, sku)),
  ends: skuDays(db, sku, place),
});
/** Each day SKU `sku` moves at `place`, with the balance it ends on. */
function skuDays(db: Database, sku: string, place: string) {
  const days: DayEnd[] = [];
  let at = Quantity.zero(skuUnit(db, sku));
  for (const m of stockMoves(db)
    .moves.filter((m) => m.sku === sku && m.place === place)
    .sort(byMoveOrder)) {
    // A set balance is the difference that ends on it.
    at = at.plus(m.set ? m.qty.minus(at) : m.qty);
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
): DayEnds => {
  const { unit, ends } = branchWalk(db, branch, itemId);
  return { base: Quantity.zero(unit), ends };
};
/** A cooked kind at คลังกลาง by day: its direct notes on every day they move
 *  (`directMeatStock`) beside what the POs hold now (theirs carry no day). */
export function centralMeatEnds(db: Database, meatType: string): DayEnds {
  const lots = centralMeatStock(db, meatType).minus(
    directMeatStock(db, meatType),
  );
  return {
    base: lots,
    ends: directMeatDates(db, meatType).map((date) => ({
      date,
      qty: lots.plus(directMeatStock(db, meatType, date)),
    })),
  };
}
/** The days a cooked kind's direct notes at คลังกลาง move it (meat added or allocated on no PO). */
const directMeatDates = (db: Database, meatType: string) =>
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
        sku: type.code,
        name: type.name,
        unit: kgUnit,
        removed: type.removed,
      })),
    // The finished goods (PD-) after the ingredients, each in their list's order.
    ...ingredientList(db.config).toSorted(
      (a, b) => Number(isFinishedItem(a.id)) - Number(isFinishedItem(b.id)),
    ),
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
 *  the chili the `chiliAddons` of a note saved when tubes sold apart had their own field. In
 *  the item's `unit`, rounded once, over the whole note. */
export const noteTakes = (
  list: Product[],
  itemId: string,
  values: Values,
  unit = "",
) =>
  Quantity.of(
    // Divided last: 27 boxes of 120 g are 3.24 kg, not 27 × 0.12.
    list.reduce(
      (a, p) => a + productQty(p, values) * (p.items.get(itemId) ?? 0),
      0,
    ) /
      (isGramItem(itemId) ? 1000 : 1) +
      (itemId === "chili" ? Number(values.chiliAddons) || 0 : 0),
    unit,
  );
/** One item of a branch's stock on `date`, as its daily sheet reads (V2-CAL-10), or of a
 *  project's place, which has no sheet, sale or receipt: only what was moved, bought and set.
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
  const { unit, key, daily, taken, weighed, sets, figures, days } = branchWalk(
    db,
    branch,
    itemId,
  );
  let opening = Quantity.zero(unit);
  let set = false;
  for (const day of days) {
    if (day > date) break;
    const { left, ...moved } = figures(day, opening);
    set ||=
      sets.has(day) ||
      Object.values(moved).some((figure) => figure.milli !== 0);
    if (day === date) break;
    opening = left.plus(moved.adjusted);
  }
  const now = daily.get(date);
  const { left, ...today } = figures(date, opening);
  return {
    opening,
    ...today,
    waste: Quantity.of(num(now ?? {}, key("waste")), unit),
    reason: now?.[key("reason")] ?? "",
    remaining: left.plus(today.adjusted),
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
  const item = (
    isIngredientItem(itemId)
      ? ingredientList(db.config)
      : sheet === "materials"
        ? materialList(db)
        : meatTypes(db.config).map((type) => ({
            id: type.id,
            sku: type.code,
            unit: kgUnit,
          }))
  ).find((m) => m.id === itemId);
  const unit = item?.unit ?? "";
  const zero = Quantity.zero(unit);
  const auto = new Map<string, Quantity>();
  const moves: { day: string; qty: Quantity; at: string }[] = [];
  const add = (day: string, qty: Quantity, at: string) => {
    auto.set(day, (auto.get(day) ?? zero).plus(qty));
    moves.push({ day, qty, at });
  };
  /** The Owner's set balance of a day at the branch (`stockAdjust`), the latest saved. */
  const sets = new Map<string, { qty: Quantity; at: string }>();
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
      if (!old(e.lotId) && ofKind(e)) add(e.date, kgOf(e.values, "kg"), e.at);
    // Smoked meat the Owner sent (a transfer on a PO รมควัน), on the day it arrived.
    for (const e of entries(db, "transfer"))
      if (
        (e.lotId || e.values.meatType) &&
        e.values.to === branch &&
        !old(e.lotId) &&
        ofKind(e)
      ) {
        const arrived = awaitsReceipt(e) ? receiptOf(db, e) : e;
        if (arrived) add(arrived.date, kgOf(e.values, "qty"), arrived.at);
      }
    // Meat the Owner sent from the branch elsewhere leaves on the day it was sent.
    for (const e of entries(db, "transfer"))
      if (
        !e.lotId &&
        e.values.meatType &&
        e.values.from === branch &&
        ofKind(e)
      )
        add(e.date, Weight.of(-num(e.values, "qty")), e.at);
  }
  for (const e of entries(db, "pay", undefined, branch))
    if (e.values.item === itemId)
      add(e.date, Quantity.of(num(e.values, "qty")), e.at);
  if (item?.sku)
    for (const move of stockMoves(db).moves)
      if (move.sku !== item.sku || move.place !== branch) continue;
      else if (!move.set) add(move.date, move.qty, move.at);
      else if ((sets.get(move.date)?.at ?? "") <= move.at)
        sets.set(move.date, move);
  // Meat (every kind) is weighed and never comes out as the recipe says: the branch types what it used.
  const weighed = isMeatItem(itemId);
  const list = products(db.config);
  const taken = new Map<string, Quantity>();
  for (const kind of ["sale", "influencerBox"] as const)
    for (const e of entries(db, kind, undefined, branch)) {
      const qty = noteTakes(list, itemId, e.values, unit);
      // A few grams count too: they add up over the days.
      if (qty.milli) taken.set(e.date, taken.get(e.date)?.plus(qty) ?? qty);
    }
  const daily = sheetDays(db, "daily", branch, sheet);
  const days = new Set([
    ...auto.keys(),
    ...taken.keys(),
    ...daily.keys(),
    ...sets.keys(),
  ]);
  /** A day's own figures after `opening`: in by itself, typed in, typed out, taken by the
   *  boxes, and what the Owner's set balance of the day changed (`adjusted`: the day
   *  ends on it, and on what came in or went out by itself after it was set). */
  const figures = (day: string, opening: Quantity) => {
    const noted = daily.get(day) ?? {};
    const moved = {
      autoReceived: auto.get(day) ?? zero,
      received: Quantity.of(num(noted, key("received")), unit),
      used: Quantity.of(num(noted, key("used")), unit),
      sold: weighed ? zero : (taken.get(day) ?? zero),
    };
    const left = opening
      .plus(moved.autoReceived)
      .plus(moved.received)
      .minus(moved.used)
      .minus(moved.sold);
    const target = sets.get(day);
    const later = target
      ? moves.filter((m) => m.day === day && m.at > target.at)
      : [];
    return {
      ...moved,
      adjusted: target
        ? later
            .reduce((sum, m) => sum.plus(m.qty), zero.plus(target.qty))
            .minus(left)
        : zero,
      left,
    };
  };
  const sorted = [...days].sort();
  const ends: DayEnd[] = [];
  let opening = zero;
  for (const day of sorted) {
    const { left, adjusted } = figures(day, opening);
    opening = left.plus(adjusted);
    ends.push({ date: day, qty: opening });
  }
  return {
    unit,
    key,
    daily,
    taken,
    weighed,
    sets,
    figures,
    days: sorted,
    ends,
  };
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
      const take = noteTakes(list, item.id, values, item.unit);
      // To the gram, as the save counts it.
      if (!take.milli) return [];
      const line = { id: item.id, name: item.name, take };
      // The meat is not taken (branchItem): the branch weighs what it used.
      if (isMeatItem(item.id))
        return [{ ...line, left: Weight.zero, weigh: true }];
      const now = branchItem(db, branch, item.id, date).remaining;
      const before =
        saved && saved.date <= date
          ? now.plus(noteTakes(list, item.id, saved.values))
          : now;
      return [{ ...line, left: before.minus(take), weigh: false }];
    });
}
/** For the Owner's Overview: a branch's waste over the 7 days ending on `date`. `saved`: how
 *  many of those days have a saved sheet, per sheet. `items`: every item with some waste, its
 *  total and each day's figure with its reason, newest first. */
export function wasteWeek(db: Database, branch: string, date: string) {
  const saved = { meat: 0, materials: 0 };
  const items: (Material & {
    total: Quantity;
    days: { date: string; waste: Quantity; reason: string }[];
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
          waste: Quantity.of(
            num(daily.get(day)!, `waste.${item.id}`),
            item.unit,
          ),
          reason: daily.get(day)![`reason.${item.id}`] ?? "",
        }))
        .filter((line) => line.waste.isPositive());
      if (days.length)
        items.push({
          ...item,
          total: Quantity.sum(days.map((line) => line.waste)),
          days,
        });
    }
  }
  return { saved, items };
}
type SupplierBalance = {
  supplier: string;
  billed: Money;
  paid: Money;
  left: Money;
};
/** V2-CAL-13: per supplier, the bills (a PO เนื้อ's and a PO รมควัน's invoice, a payment's
 *  "ยอดเต็มจำนวน") less the payments naming it. Only suppliers with a bill are listed. With
 *  `project`, only its own (`ownerOf`), "" being the company, which owes the POs' bills: any
 *  payment to their supplier comes off them, a branch's too. */
export function supplierBalances(
  db: Database,
  project?: string,
): SupplierBalance[] {
  const pos = project === undefined || project === "";
  // `billed` in baht, unrounded: kg × price of several POs is rounded once, at the end.
  // Keyed by the name trimmed and in any case (normName); the first spelling seen is shown.
  const all = new Map<
    string,
    { supplier: string; billed: number; paid: Money; on: boolean }
  >();
  const of = (supplier: string) => {
    const key = normName(supplier);
    if (!all.has(key))
      all.set(key, { supplier, billed: 0, paid: Money.zero, on: false });
    return all.get(key)!;
  };
  const bill = (supplier: string, amount: number) => {
    of(supplier).billed += amount;
    of(supplier).on = true;
  };
  // A PO เนื้อ's invoice (or, saved before meatInvoice, the PO's own Invoice amount).
  for (const e of pos ? entries(db, "purchase") : []) {
    const invoice = entries(db, "meatInvoice", e.lotId).at(-1);
    // An invoice with no net payable yet bills its kg × price (poTerms).
    const terms = poTerms(db, e.lotId);
    const amount = invoice
      ? typed(invoice.values, "netPayable")
        ? num(invoice.values, "netPayable")
        : terms.meatKg.value * terms.price
      : num(e.values, "invoiceAmount");
    if (e.values.supplier && (invoice || typed(e.values, "invoiceAmount")))
      bill(e.values.supplier, amount);
  }
  for (const e of pos ? entries(db, "smokingInvoice") : [])
    bill(
      smokerOf(entries(db, "smokeOrder", e.lotId).at(-1)?.values),
      num(e.values, "netPayable"),
    );
  for (const e of entries(db, "pay")) {
    if (!e.values.supplier) continue;
    const owner = poSuppliers(db).has(normName(e.values.supplier))
      ? ""
      : ownerOf(db, e);
    if (project !== undefined && owner !== project) continue;
    const balance = of(e.values.supplier);
    balance.paid = balance.paid.plus(moneyOf(e.values, "amount"));
    if (typed(e.values, "fullAmount"))
      bill(e.values.supplier, num(e.values, "fullAmount"));
  }
  return [...all.values()]
    .filter((balance) => balance.on)
    .map(({ supplier, billed, paid }) => ({
      supplier,
      billed: Money.of(billed),
      paid,
      left: Money.of(billed).minus(paid),
    }));
}
/** A money-out line a person paid out of pocket, not the company (V2-PAY-07). */
const isAdvance = (o: Outflow) => !!o.payer && o.payer !== companyPayer;
/** V2-PAY-07: per person, what they paid out of pocket over every money-out line, what the
 *  shop paid back (`reimburse`) and what it still owes them. With `project`, its own `expense`
 *  notes (`ownerOf`).
 *  shortcut: a payment a person advanced stays the shop project's, one for the company's meat
 *  too, as a `reimburse` names no project; give it one when the company pays people back. */
export function advances(db: Database, project?: string) {
  const by = new Map<string, { advanced: Money; repaid: Money }>();
  const of = (payer: string) => {
    if (!by.has(payer))
      by.set(payer, { advanced: Money.zero, repaid: Money.zero });
    return by.get(payer)!;
  };
  const add = (payer: string, key: "advanced" | "repaid", amount: Money) =>
    addTo(of(payer), key, amount);
  for (const o of project === undefined || project === shopProject
    ? outflows(db)
    : [])
    if (isAdvance(o)) add(o.payer, "advanced", o.amount);
  for (const x of expensesPaid(db, project))
    if (x.advanced) add(x.payer, "advanced", x.amount);
  for (const e of project === undefined || project === shopProject
    ? entries(db, "reimburse")
    : [])
    if (e.values.payer)
      add(e.values.payer, "repaid", moneyOf(e.values, "amount"));
  return [...by].map(([payer, x]) => ({
    payer,
    ...x,
    left: x.advanced.minus(x.repaid),
  }));
}
/** V2-PAY-08: the money of the entries dated `from`..`to` (text bounds, as `plBetween`), by
 *  whose pocket it left. `paid` is every money-out line, the expense the P&L counts (capex
 *  with it): `company` of it left the shop then, `advanced` left a person's pocket. `repaid`
 *  is what the shop paid people back in the span: no expense, it was one when they paid.
 *  `out` is what really left the shop: `company` + `repaid`. Money in is the `income` notes
 *  received in the span (V2-PAY-09), never the sales as jotted: `salesReceived` is what the
 *  channels paid, `otherReceived` the other income, `received` both, and `net` is
 *  `received − out`. With `project`, only its own, as `plBetween` reads it (`repaid`: the shop
 *  project's). */
export function cashBetween(
  db: Database,
  from: string,
  to: string,
  project?: string,
) {
  const within = (date: string) => date >= from && date <= to;
  let company = Money.zero,
    advanced = Money.zero;
  const spend = (amount: Money, byPerson: boolean) => {
    if (byPerson) advanced = advanced.plus(amount);
    else company = company.plus(amount);
  };
  for (const o of outflowsOf(db, project))
    if (within(o.date)) spend(o.amount, isAdvance(o));
  // An expense a staff member advanced (พนักงานสำรองจ่าย) left their pocket, not the shop's.
  for (const x of expensesPaid(db, project))
    if (within(x.date)) spend(x.amount, x.advanced);
  const repaid = sumMoney(
    entries(db, "reimburse").filter(
      (e) =>
        within(e.date) && (project === undefined || ownerOf(db, e) === project),
    ),
    "amount",
  );
  let salesReceived = Money.zero,
    otherReceived = Money.zero;
  for (const i of inflows(db))
    if (
      i.received &&
      within(i.date) &&
      (project === undefined || i.project === project)
    ) {
      if (i.type === "sales") salesReceived = salesReceived.plus(i.amount);
      else otherReceived = otherReceived.plus(i.amount);
    }
  const received = salesReceived.plus(otherReceived);
  const out = company.plus(repaid);
  return {
    paid: company.plus(advanced),
    company,
    advanced,
    repaid,
    out,
    salesReceived,
    otherReceived,
    received,
    net: received.minus(out),
  };
}
/** ยอดยกมา of the period `key`, a month ("2026-11") or a year ("2026"): the money in less the money out
 *  (`cashBetween`) of every date before it; money held before the web is jotted as income of
 *  an earlier month. Not for a day key: cashBetween would count that day too. With `project`,
 *  that project's alone. */
export function cashCarried(db: Database, key: string, project?: string) {
  // "" .. key: every date before the period's first day ("2026-11-01" > "2026-11").
  const before = cashBetween(db, "", key, project);
  return before.received.minus(before.paid);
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
    // Rounded once, over every sale: the GP share of one is not whole satang.
    const sold = Money.of(
      sales.reduce(
        (a, e) =>
          a +
          (key
            ? num(e.values, key) * (1 - gp / 100)
            : num(e.values, legacySale.key)),
        0,
      ),
    );
    const received = Money.sum(
      receipts.filter((i) => i.received).map((i) => i.amount),
    );
    return {
      key,
      name,
      sold,
      received,
      left: sold.minus(received),
      jotted: receipts.length > 0,
    };
  };
  // A channel deleted in Settings is a row only while anything was sold or jotted on it.
  const channels = settings.flatMap((c) => {
    const made = row(c.key, c.name, c.gp);
    return !c.removed || !made.sold.isZero() || made.jotted ? [made] : [];
  });
  const none = row("", "ไม่ระบุช่องทาง", 0);
  const waiting = all.filter((i) => !i.received);
  return {
    channels:
      none.jotted || !none.sold.isZero() ? [...channels, none] : channels,
    pending: {
      count: waiting.length,
      amount: Money.sum(waiting.map((i) => i.amount)),
    },
  };
}
/** V2-CAL-14: the month's gift pieces, of every product, and roughly what they cost (each at
 *  its product's cost; null while one given away has none); never part of the P&L. */
export function giftBoxes(db: Database, month: string) {
  const gifts = entries(db, "influencerBox").filter((e) =>
    e.date.startsWith(month),
  );
  const list = soldItems(db.config);
  const costs = productCosts(db);
  let boxes = Quantity.zero(pieceUnit(list));
  // In baht, unrounded until every product is in.
  let value: number | null = 0;
  for (const [at, product] of list.entries()) {
    const qty = gifts.reduce((a, e) => a + productQty(product, e.values), 0);
    boxes = boxes.plus(Quantity.of(qty));
    const { meat, other } = costs[at];
    // The box's cost is asked for even with none given, as before the list.
    if (meat === null && (qty || product.id === boxProduct)) value = null;
    else if (value !== null) value += meat === null ? 0 : qty * (meat + other);
  }
  return { boxes, value: value === null ? null : Money.of(value) };
}
/** V2-PG-01: a day is green once the branch has a sale on it. */
const hasSale = (db: Database, branch: string, date: string) =>
  entries(db, "sale", undefined, branch, date).length > 0;
/** V2-PG-01: a sale is due for a day the branch was open and jotted none: open is any other
 *  live note of its own on that date. A day with no note of the branch asks for nothing. */
export const saleDue = (db: Database, branch: string, date: string) =>
  !hasSale(db, branch, date) &&
  liveEntries(db).some(
    (e) => e.role === "branch" && e.branch === branch && e.date === date,
  );
