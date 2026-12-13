/** The Accounting page's purchase ledger (V2-LED-01): every PO เนื้อ and PO รมควัน and every
 *  money-out line of Finance (V2-LED-18) as a row worked out from the log, plus the `expense`
 *  notes jotted by hand and, as money in, the `income` notes (V2-LED-19). Nothing here is
 *  stored. */
import { importedAccounting } from "./imported-accounting";
import {
  centralPlace,
  codeNumber,
  codeText,
  capitalOutType,
  incomeTypeOf,
  incomeTypes,
  ingredientList,
  ingredientType,
  isIngredientItem,
  isGramItem,
  isMeatItem,
  lastCode,
  listNameError,
  meatTypeOf,
  meatTypes,
  payCategories,
  placeLabel,
  placesOf,
  points,
  projects,
  live,
  investBudgets,
  investCategories,
  companyBudget,
  type InvestCategory,
  staffList,
  type StaffMember,
  productQty,
  giftQty,
  productMoney,
  productChannels,
  channelPrice,
  fixedCosts,
  placeName,
  projectOfPoint,
  type CountStatus,
  type Product,
  products,
  salesChannels,
  seed,
  shopProject,
  paragonProject,
  stampedCodes,
  type Database,
  type Entry,
  type Material,
  type MeatType,
  type Values,
} from "./model";
import {
  branchDays,
  branchItem,
  byDateAt,
  arrival,
  centralMeatStock,
  countAdjusts,
  countStatus,
  dispatchLines,
  entries,
  invoiceOf,
  inflows,
  liveEntries,
  lotInfo,
  materialList,
  meatSource,
  outflows,
  poInfo,
  poTerms,
  purchaseLots,
  sheetItems,
  shipments,
  stockMoves,
  stockTypes,
  transfers,
  type StockEvent,
  type StockMove,
  noteTakes,
  saleDays,
  saleLines,
  saleMoney,
  salesIn,
  scopePoints,
  supplyOrders,
  type SaleScope,
} from "./derived";
import { shiftDays } from "../pickers";

/** The sources a note is jotted with: the `expense` and the `pay` forms offer the same ones
 *  (สำรองจ่าย only to an older note that holds it: the shop pays every bill). */
export const jotSources = {
  transfer: "เงินโอน",
  credit: "บัตรเครดิต",
  advance: "สำรองจ่าย",
} as const;
export const ledgerSources = {
  po: "PO เนื้อ / รมควัน",
  ...jotSources,
} as const;
export type LedgerSource = keyof typeof ledgerSources;
export const ledgerPurposes = {
  company: "บริษัท",
  project: "โปรเจกต์",
} as const;
export const ledgerStatuses = {
  pending: "รอจ่าย",
  paid: "จ่ายแล้ว",
  cancelled: "ยกเลิก",
} as const;
export type LedgerStatus = keyof typeof ledgerStatuses;
/** The same three statuses as an `income` note names them. */
export const incomeStatuses: Record<LedgerStatus, string> = {
  pending: "รอรับ",
  paid: "รับแล้ว",
  cancelled: "ยกเลิก",
};
/** The ประเภทสินค้า of a Finance row whose pay category the ledger already has a type for;
 *  any other category goes by its own name (V2-LED-18). */
const categoryTypes: Record<string, string> = {
  packaging: "วัสดุบรรจุภัณฑ์",
  ingredient: "วัตถุดิบ",
  capex: "สินทรัพย์",
  other: "อื่นๆ",
};
/** The ประเภท of an asset (capex). Where it stands is the note's สถานที่ (`warehouse`; `location` on older notes). */
export const assetType = categoryTypes.capex;
/** The pay category whose type is `itemType` (the pay form opened on a payable picks it), else "". */
export const payCategoryOf = (itemType = "") =>
  Object.keys(categoryTypes).find((id) => categoryTypes[id] === itemType) ?? "";
/** The ประเภท payroll is jotted under, on the expense form (the employee typed as its item). */
export const labourType = "ค่าแรง";
/** 「ประเภท」 of the `expense` form, the only ones it offers. The first three are things
 *  bought (`expenseBought`): what was bought, how many, from whom. The last, ถอนทุน, is
 *  capital taken out: money out of the book, never a P&L line (`plBetween`). */
export const expenseTypes = [
  categoryTypes.packaging,
  categoryTypes.ingredient,
  categoryTypes.capex,
  labourType,
  "ค่าใช้จ่ายรายเดือน",
  categoryTypes.other,
  capitalOutType,
] as const;
export type ExpenseType = (typeof expenseTypes)[number];
const oldCategoryTypes: Record<string, ExpenseType> = {
  meat: "วัตถุดิบ",
  smoke: "วัตถุดิบ",
  ingredient: "วัตถุดิบ",
  packaging: "วัสดุบรรจุภัณฑ์",
  payroll: "ค่าแรง",
  rent: "ค่าใช้จ่ายรายเดือน",
  capex: "สินทรัพย์",
};
/** The expense-form ประเภท a P&L line of `byCategory` falls under: a key that is a type's own
 *  name is that type; an old pay category goes to the nearest one; any other (a custom one of
 *  Settings, transport, marketing) is อื่นๆ. */
export const expenseTypeOf = (categoryId: string): ExpenseType =>
  (expenseTypes as readonly string[]).includes(categoryId)
    ? (categoryId as ExpenseType)
    : (oldCategoryTypes[categoryId] ?? "อื่นๆ");
export const packagingType = categoryTypes.packaging;
/** An `expense` of a thing bought; ค่าแรง, ค่าใช้จ่ายรายเดือน, อื่นๆ and ถอนทุน are not. A type of an
 *  older note that the form no longer offers is taken as bought (every field shown). */
export const expenseBought = (itemType = "") =>
  !expenseTypes.slice(3).includes(itemType as (typeof expenseTypes)[number]);
/** The suggested types: those four, then the other pay categories of the seed. */
export const defaultLedgerTypes = [
  ...Object.values(categoryTypes),
  ...payCategories(seed.config)
    .filter((c) => !categoryTypes[c.id])
    .map((c) => c.name),
];
export { shopProject, paragonProject };
/** The projects money is jotted for, by id: the live ones of the sidebar (`config.projects`),
 *  then any other an older note names; a removed project is not offered. `projectName` names
 *  one. */
export const projectChoices = (db: Database) => {
  const all = projects(db.config);
  const removed = new Set(all.filter((p) => p.removed).map((p) => p.id));
  return [
    ...new Set([
      ...ledgerChoices(
        db,
        "project",
        live(all).map((p) => p.id),
      ),
      ...ledgerChoices(db, "project", [], "income"),
    ]),
  ].filter((id) => !removed.has(id));
};

export type LedgerRow = {
  /** The PO's lot id, else the id of the entry the row is of (an `expense`, a Finance line). */
  id: string;
  date: string;
  at: string;
  /** Where the row is from: a PO, a money-out line of Finance (view only, V2-LED-18), an
   *  `expense` or `income` note jotted by hand, or a `payable` note (an outstanding bill: its
   *  full amount in `poAmount`, the `pay` notes naming it in `paid`, as a PO's). A PO's and a
   *  payable's row is what is owed (「ค้างชำระ」), never in the book (`inBook`): each payment
   *  toward it is a Finance row of its own, on the payment's date. */
  origin: "po" | "finance" | "manual" | "payable";
  /** Money in (an `income` note: `paid` is what was received, `vendor` who paid it) or out
   *  (every other row). */
  direction: "in" | "out";
  /** "" on a hand-jotted row with no source, or one no longer offered (the retired `petty`).
   *  A Finance row: the `pay` note's source, เงินโอน when it has none. */
  source: LedgerSource | "";
  /** The source as the table names it: a PO row by its kind (PO เนื้อ, PO รมควัน). */
  sourceLabel: string;
  /** A PO row: its lot (the link to the Lots page). */
  lotId?: string;
  /** A hand-jotted row: its entry (edit, delete, attachment). A Finance row has none. */
  entry?: Entry;
  /** A Finance row of a `pay` note: that note (its attached file, view, edit, delete). */
  payNote?: Entry;
  reference: string;
  itemType: string;
  /** The name the item goes by now (`skuCatalogue`), not always the one typed. */
  item: string;
  sku: string;
  detail: string;
  vendor: string;
  purpose: keyof typeof ledgerPurposes;
  /** An imported blank is distinct from the native project/company calculation scope. */
  purposeLabel?: string;
  project: string;
  /** Where it is (a place id, `placeLabel` names it): a hand-jotted expense's สถานที่, else
   *  the คลัง a project's one was bought into; a Finance `pay` note's branch; else "". */
  location: string;
  qty: number | null;
  unit: string;
  /** What the PO holds the budget for, a payable's full amount; null on a hand-jotted row. */
  poAmount: number | null;
  paid: number | null;
  status: LedgerStatus;
  /** The status as the table names it: `ledgerStatuses` out, `incomeStatuses` in. */
  statusLabel: string;
  /** A supply PO's row: when its bill falls due (`supplyOrders`: received + credit days). */
  due?: string;
};

const numberOr = (v: Values, key: string) =>
  (v[key] ?? "") === "" ? null : Number(v[key]);
/** An item name as matched: trimmed, case-insensitive. */
const norm = (name = "") => name.trim().toLowerCase();

/** An item's code (field `sku`), each its own sequence: a material of Settings `MAT-0001`
 *  up, an asset `AST-0001` up (2026-12-12; one issued before as `ITM-` keeps its code). An
 *  ingredient goes by its `ING-` code (`lastCode`); `SKU-` is a product's
 *  (`productCodeText`). Any other item typed on a note has no code (2026-12-08).
 *  The assets (「รายการสินทรัพย์」): `[{ sku, name, removed?, life? }]`. `removed`: deleted
 *  there, still named, offered nowhere new. `life`: its useful life in years (Accounting
 *  「สินทรัพย์」); "" or absent is not depreciated. */
export function skuNames(
  config: Values,
): Map<string, { name: string; removed?: string; life?: string }> {
  try {
    const parsed: unknown = JSON.parse(config.skuNames || "[]");
    if (Array.isArray(parsed))
      return new Map(
        parsed.map((row) => [
          String(row?.sku),
          {
            name: String(row?.name ?? "").trim(),
            ...(row?.removed && { removed: "1" }),
            ...(row?.life && { life: String(row.life) }),
          },
        ]),
      );
  } catch {}
  return new Map();
}
/** Every item with a code and the name it goes by: the materials (named in Settings), the
 *  ingredients (`ingredient`, under their ING code; named in Settings too), then the assets
 *  (`skuNames`). A rename shows on every row of the code, old ones included. A code an older
 *  note holds of none of these (a typed item's SKU-/ITM-) is no item: the note goes by the
 *  name typed. */
export function skuCatalogue(db: Database) {
  const items = new Map<
    string,
    {
      sku: string;
      name: string;
      material: boolean;
      ingredient?: true;
      /** A material or an ingredient deleted in Settings: still named, offered nowhere new. */
      removed?: string;
    }
  >();
  for (const m of materialList(db))
    if (m.code)
      items.set(m.code, {
        sku: m.code,
        name: m.name,
        material: true,
        ...(m.removed && { removed: m.removed }),
      });
  for (const i of ingredientList(db.config))
    if (i.code && !items.has(i.code))
      items.set(i.code, {
        sku: i.code,
        name: i.name,
        material: false,
        ingredient: true,
        ...(i.removed && { removed: i.removed }),
      });
  for (const [sku, row] of skuNames(db.config))
    if (!items.has(sku))
      items.set(sku, {
        sku,
        name: row.name,
        material: false,
        ...(row.removed && { removed: row.removed }),
      });
  return [...items.values()];
}
/** The code of a note as shown: `sku` when it is an item's of the catalogue, else "" (a
 *  typed item's old SKU-/ITM-). */
export const knownSku = (db: Database, sku: string | undefined) =>
  (sku && skuCatalogue(db).some((item) => item.sku === sku) && sku) || "";
/** The name `sku` goes by now, else `typed` (a row with no SKU).
 *  ponytail: builds the catalogue per call; pass a Map around if a long ledger gets slow. */
export const skuName = (db: Database, sku: string | undefined, typed = "") =>
  (sku && skuCatalogue(db).find((item) => item.sku === sku)?.name) || typed;
/** The highest asset code (`AST-`, or `prefix`) of the catalogue as it stands: of
 *  the materials (a deleted one still holds its code; one deleted for good gave it back) and of the notes that name one
 *  (`stampedCodes`: a ledger item's, deleted notes too). With `saved`, also the one the
 *  Owner's last save knew of (`config.skuHigh`: a branch's copy holds no ledger item that
 *  never reached it); the Owner's save writes it without, so it falls when a code is freed. */
export function skuHigh(db: Database, saved = true, prefix = "AST") {
  const issued = [
    saved ? db.config.skuHigh : "",
    ...materialList(db).map((m) => m.code),
    ...skuNames(db.config).keys(),
    ...stampedCodes(db),
  ];
  return codeText(
    prefix,
    Math.max(0, ...issued.map((code) => codeNumber(prefix, code))),
  );
}
/** The next asset's code (`AST-`), or with `prefix` "MAT" a material's: one past the
 *  highest held now. The ones after it: `skuAfter`. */
export const nextSku = (db: Database, prefix = "AST") =>
  skuAfter(skuHigh(db, true, prefix));
export const skuAfter = (sku: string) => {
  const [prefix, n] = sku.split("-");
  return codeText(prefix, Number(n) + 1);
};
/** The catalogue item a `transfer` of `name` moves: the one it already had (`kept`, an edit
 *  that kept the name, renamed since or not), else the one that goes by that name. */
export function skuItem(db: Database, name: string, kept: Values = {}) {
  const key = norm(name);
  const all = skuCatalogue(db);
  const had = all.find((item) => item.sku === kept.sku);
  if (had && norm(kept.item) === key) return had;
  // A row deleted in Settings gave up its name: one named so since is that name's.
  return sortLive(all).find((item) => norm(item.name) === key);
}
/** What a `transfer` with no PO moves: a kind of meat (one pooled stock per kind, costed by
 *  its moving average, so no PO is picked) or an item of the catalogue (`skuItem`). The meat
 *  `meatType` names (a caller's, or the edited note's) while `name` is empty, its name, or
 *  the name the edited note kept; else the catalogue item of that name; else the live kind
 *  of meat of that name.
 *  shortcut: an item named as a kind of meat is taken for the item; tell them apart by code
 *  if the lists ever share a name. */
export function transferItem(
  db: Database,
  name: string,
  kept: Values = {},
  meatType = kept.meatType,
): { meat?: MeatType; item?: ReturnType<typeof skuItem> } {
  const types = meatTypes(db.config);
  const key = norm(name);
  const named = types.find((type) => type.id === meatType);
  if (
    named &&
    (!key ||
      key === norm(named.name) ||
      (meatType === kept.meatType && key === norm(kept.item)))
  )
    return { meat: named };
  if (!key) return {};
  const item = skuItem(db, name, kept);
  if (item) return { item };
  const meat = types.find((type) => !type.removed && norm(type.name) === key);
  return meat ? { meat } : {};
}
/** `rows` with the ones deleted in Settings last. */
const sortLive = <T extends { removed?: string }>(rows: T[]) =>
  rows.toSorted((a, b) => Number(!!a.removed) - Number(!!b.removed));
/** The code an `expense` note of item `name` gets: the one it already had (`kept`, an edit
 *  that kept the name, while the catalogue holds it), the one of the item in the catalogue
 *  that goes by that name (a material, an asset), else none. An `ingredient` (ประเภท
 *  วัตถุดิบ) gets the ING code of the ingredient of that name, or the next ING code (`isNew`). */
export function skuFor(
  db: Database,
  name: string,
  kept: Values = {},
  ingredient = false,
) {
  const key = norm(name);
  if (!key) return { sku: "", isNew: false };
  if (ingredient) {
    const same = sortLive(ingredientList(db.config)).find(
      (i) => norm(i.name) === key,
    );
    return same
      ? { sku: same.code, isNew: false }
      : {
          sku: codeText("ING", lastCode(db, "ingredientList", "ING") + 1),
          isNew: true,
        };
  }
  const all = skuCatalogue(db);
  if (
    kept.sku &&
    norm(kept.item) === key &&
    all.some((i) => i.sku === kept.sku)
  )
    return { sku: kept.sku, isNew: false };
  const same = sortLive(all).find((item) => norm(item.name) === key);
  return { sku: same?.sku ?? "", isNew: false };
}
/** Why the catalogue of `db` cannot stand, or "": every material and asset has a name, and
 *  one added, renamed or restored since `before` does not take a name another holds
 *  (`listNameError`). An ingredient is left out: 「รายการวัตถุดิบ」 checks its own names. */
export function skuNameError(db: Database, before: Database) {
  const rows = (d: Database) =>
    skuCatalogue(d)
      .filter((item) => !item.ingredient)
      .map((item) => ({
        id: item.sku,
        name: item.name,
        removed: item.removed,
      }));
  const items = rows(db);
  if (items.some((item) => !norm(item.name)))
    return "รายการสินทรัพย์: มีแถวที่ยังไม่ได้ใส่ชื่อ";
  const taken = listNameError(items, rows(before));
  return taken && `รายการสินทรัพย์: ${taken}`;
}
/** `first`, then every value typed under `key` on a note of `kind`, once each. */
export const ledgerChoices = (
  db: Database,
  key: string,
  first: string[] = [],
  kind: "expense" | "income" = "expense",
) => [
  ...new Set([
    ...first,
    ...entries(db, kind)
      .map((e) => e.values[key]?.trim())
      .filter(Boolean),
  ]),
];

/** An `income` note's status: the one an old note picked, else received once an amount is
 *  typed. */
const incomeStatus = (v: Values): LedgerStatus =>
  v.status in ledgerStatuses
    ? (v.status as LedgerStatus)
    : v.amount
      ? "paid"
      : "pending";
/** An `expense` is always paid (money owed comes from the POs): an old one jotted รอจ่าย counts as
 *  paid, an old cancelled one stays cancelled (shown nowhere). */
const expenseStatus = (v: Values): LedgerStatus =>
  v.status === "cancelled" ? "cancelled" : "paid";

/** Every row of the ledger, newest first. */
export function ledgerRows(db: Database): LedgerRow[] {
  const rows: Omit<LedgerRow, "statusLabel">[] = [];
  const po = (
    lotId: string,
    e: Entry,
    reference: string,
    item: string,
    detail: string,
    vendor: string,
    qty: number | null,
    amount: number | null,
    sourceLabel: string,
  ): (typeof rows)[number] => ({
    id: lotId,
    date: e.date,
    at: e.at,
    origin: "po",
    direction: "out",
    source: "po",
    sourceLabel,
    lotId,
    reference,
    itemType: "วัตถุดิบ",
    item,
    sku: "",
    detail,
    vendor,
    purpose: "project",
    project: shopProject,
    location: "",
    qty,
    unit: "กก.",
    poAmount: amount,
    paid: 0,
    status: "pending",
  });
  // A deleted PO is gone from the ledger with it (liveLots).
  // A lot from the old workbook (`old`) is on no page.
  for (const lot of purchaseLots(db).filter((lot) => !lot.old)) {
    const e = entries(db, "purchase", lot.id).at(-1);
    if (!e) continue;
    const v = e.values;
    const invoice = invoiceOf(db, lot.id)?.values;
    const terms = poTerms(db, lot.id);
    const kg = numberOr(invoice ?? {}, "orderedKg") ?? numberOr(v, "orderedKg");
    const price = numberOr(invoice ?? {}, "price") ?? numberOr(v, "price");
    // The Foodiva invoice once it has a net payable (what supplierBalances bills), else
    // kg × price (the invoice's where typed: poTerms).
    const amount = invoice?.netPayable
      ? Number(invoice.netPayable)
      : kg !== null && price !== null
        ? terms.meatKg * terms.price
        : null;
    rows.push(
      po(
        lot.id,
        e,
        lot.poId,
        v.productName || "เนื้อ",
        [v.packSize, v.productCode].filter(Boolean).join(" · "),
        v.supplier,
        numberOr(v, "orderedKg"),
        amount,
        "PO เนื้อ",
      ),
    );
  }
  for (const lot of shipments(db).filter((lot) => !lot.old)) {
    const e = entries(db, "smokeOrder", lot.id).at(-1);
    if (!e) continue;
    const v = e.values;
    const invoice = invoiceOf(db, lot.id)?.values;
    // The Chef House invoice once there is one, else the estimate (kg × rate).
    const amount = invoice?.netPayable
      ? Number(invoice.netPayable)
      : v.estimatedCost
        ? Number(v.estimatedCost)
        : null;
    rows.push(
      po(
        lot.id,
        e,
        lot.poId,
        "ค่ารมควัน",
        invoice?.invoiceNumber ? `Invoice ${invoice.invoiceNumber}` : "",
        v.smoker || "Chef House",
        numberOr(v, "rawKg"),
        amount,
        "PO รมควัน",
      ),
    );
  }
  /* A supply PO (Inventory 2026-12-13) is owed once received, on its receipt's day: what came
   * in at the PO's prices, to its seller, due after the seller's credit days. Paid as a PO is
   * (by seller, oldest first, or by naming it in `poLotId`); its goods' cost is the receipt's
   * (`buysOf`), so the row holds no SKU or qty. */
  for (const o of supplyOrders(db)) {
    if (!o.receipt || o.status === "cancelled" || !(o.receivedValue > 0))
      continue;
    const got = o.lines.filter((l) => l.received);
    rows.push({
      ...po(
        o.entry.id,
        o.receipt,
        o.number,
        got.map((l) => l.name).join(", "),
        o.receipt.values.invoiceNumber
          ? `Invoice ${o.receipt.values.invoiceNumber}`
          : "",
        o.supplier,
        null,
        o.receivedValue,
        "ใบสั่งซื้อ",
      ),
      lotId: undefined,
      itemType: isIngredientItem(got[0]?.item ?? "")
        ? ingredientType
        : packagingType,
      location: o.to,
      unit: "",
      due: o.due ?? undefined,
    });
  }
  // A `payable` is filled as a PO is, by the `pay` notes naming it (`payableId`).
  for (const e of entries(db, "payable"))
    rows.push({
      id: e.id,
      date: e.date,
      at: e.at,
      origin: "payable",
      direction: "out",
      source: "",
      sourceLabel: "ค้างชำระ",
      entry: e,
      reference: "",
      itemType: e.values.itemType ?? "",
      item: e.values.item ?? "",
      sku: "",
      detail: "",
      vendor: e.values.vendor ?? "",
      purpose: "company",
      project: "",
      location: "",
      qty: null,
      unit: "",
      poAmount: numberOr(e.values, "amount"),
      paid: 0,
      status: "pending",
    });
  /* A `pay` note names a supplier, not a PO: a supplier's payments, oldest first, fill its
   * POs oldest first, each up to its amount. Only the POs dated up to the payment: money
   * paid before a PO was made is not that PO's. Each part a payment puts on a PO or a payable
   * is a Finance row of its own, on the payment's date, named as what it paid (its type, item,
   * seller, project). What the POs did not take of a payment, and every other money-out line
   * of Finance (`outflows`), is a row too, so the Finance rows add up to the money out, none
   * of it twice (V2-LED-18). */
  const pos = rows.toSorted(byDateAt);
  const byId = new Map(liveEntries(db).map((e) => [e.id, e]));
  const categories = new Map(
    payCategories(db.config).map((c) => [c.id, c.name]),
  );
  const bought = [...materialList(db), ...ingredientList(db.config)];
  const lines = outflows(db)
    .map((o) => ({ o, e: byId.get(o.entryId)! }))
    .sort((a, b) => byDateAt(a.e, b.e));
  for (const { o, e } of lines) {
    const v = e.values;
    const pay = e.kind === "pay";
    let left = o.amount;
    // A `pay` note with no source (an old one), a sale's expense, a shipping fee: เงินโอน.
    const source =
      pay && v.source in jotSources
        ? (v.source as keyof typeof jotSources)
        : "transfer";
    const fill = (row: (typeof rows)[number]) => {
      const paid = row.paid ?? 0;
      const part = Math.max(0, Math.min(left, (row.poAmount ?? 0) - paid));
      row.paid = paid + part;
      left -= part;
      if (part >= 0.005)
        rows.push({
          ...row,
          // One payment may fill two POs: a row each.
          id: `${e.id}:${row.id}`,
          date: e.date,
          at: e.at,
          origin: "finance",
          source,
          sourceLabel: jotSources[source],
          lotId: undefined,
          entry: undefined,
          payNote: e,
          detail: [v.detail, row.detail].filter(Boolean).join(" · "),
          location: v.branch || e.branch || "",
          qty: null,
          poAmount: null,
          due: undefined,
          paid: part,
          status: "paid",
        });
    };
    // A payment from a PO's row (`poLotId`) goes to that PO alone, whatever its date; one of an
    // old payable to it alone too. What it did not take is a row. A PO deleted since: by supplier.
    const target =
      pay && (v.payableId || v.poLotId)
        ? pos.find((r) =>
            v.payableId
              ? r.origin === "payable" && r.id === v.payableId
              : r.origin === "po" && r.id === v.poLotId,
          )
        : undefined;
    if (target) fill(target);
    else if (pay && v.supplier && !v.payableId)
      for (const row of pos) {
        // A payable is paid by naming it, never by its seller.
        if (
          row.origin !== "po" ||
          row.vendor !== v.supplier ||
          row.date > e.date
        )
          continue;
        fill(row);
      }
    // Under half a satang: nothing is left (float dust of the subtraction).
    if (Math.abs(left) < 0.005) continue;
    const category = categories.get(o.category) ?? o.category;
    rows.push({
      id: e.id,
      date: e.date,
      at: e.at,
      origin: "finance",
      direction: "out",
      source,
      sourceLabel: jotSources[source],
      payNote: pay ? e : undefined,
      reference: "",
      // As P&L lines: an old pay category is shown as its nearest expense-form ประเภท.
      itemType: expenseTypeOf(o.category),
      // Payroll: the employee. A stock payment: what was bought. Else the category.
      item: pay
        ? v.employee || bought.find((m) => m.id === v.item)?.name || category
        : e.kind === "sale"
          ? "ค่าใช้จ่ายสาขา"
          : "ค่าส่งกล่องแจก",
      sku: "",
      detail: [
        pay ? v.detail : v.influencer,
        o.branch,
        left !== o.amount &&
          `ส่วนที่ PO ไม่ได้ตัด จากยอดจ่าย ${o.amount.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} บาท`,
      ]
        .filter(Boolean)
        .join(" · "),
      vendor: v.supplier ?? "",
      // Finance is the shop project's book: every line of it is the project's.
      purpose: "project",
      project: shopProject,
      location: pay ? v.branch || e.branch || "" : "",
      qty: pay ? numberOr(v, "qty") : null,
      unit: "",
      poAmount: null,
      paid: left,
      status: "paid",
    });
  }
  for (const row of pos)
    row.status =
      row.poAmount && (row.paid ?? 0) >= row.poAmount ? "paid" : "pending";
  const names = new Map(skuCatalogue(db).map((item) => [item.sku, item.name]));
  for (const e of entries(db, "expense")) {
    const v = e.values;
    rows.push({
      id: e.id,
      date: e.date,
      at: e.at,
      origin: "manual",
      direction: "out",
      source: v.source in ledgerSources ? (v.source as LedgerSource) : "",
      sourceLabel:
        v.source in ledgerSources
          ? ledgerSources[v.source as LedgerSource]
          : "",
      entry: e,
      reference: v.reference ?? "",
      itemType: v.itemType ?? "",
      item: names.get(v.sku) ?? v.item ?? "",
      sku: names.has(v.sku) ? v.sku : "",
      detail: v.detail ?? "",
      vendor: v.vendor ?? "",
      purpose: v.purpose === "project" ? "project" : "company",
      project: v.purpose === "project" ? (v.project ?? "") : "",
      location: v.location || v.warehouse || "",
      qty: numberOr(v, "qty"),
      unit: "",
      poAmount: null,
      paid: numberOr(v, "amount"),
      status: expenseStatus(v),
    });
  }
  // V2-LED-19: money in. A cancelled one is listed, like a cancelled expense.
  const channels = new Map(
    salesChannels(db.config).map((c) => [c.key, c.name]),
  );
  for (const e of entries(db, "income")) {
    const v = e.values;
    const type = incomeTypeOf(v);
    const sales = type === "sales";
    rows.push({
      id: e.id,
      date: e.date,
      at: e.at,
      origin: "manual",
      direction: "in",
      source: "",
      sourceLabel: "",
      entry: e,
      reference: v.reference ?? "",
      // Accounting says what the money is: a channel pays the sale less its GP.
      itemType: incomeTypes[type],
      // A sales receipt with no item goes by its channel.
      item: v.item || (sales && channels.get(v.channel)) || "",
      sku: "",
      detail: v.detail ?? "",
      vendor: v.customer ?? "",
      purpose: v.purpose === "project" ? "project" : "company",
      project: v.purpose === "project" ? (v.project ?? "") : "",
      location: "",
      qty: null,
      unit: "",
      poAmount: null,
      paid: numberOr(v, "amount"),
      status: incomeStatus(v),
    });
  }
  // A direct channel (QR) is received with its sale (`inflows`): a row per sale and channel.
  const sales = new Map(entries(db, "sale").map((e) => [e.id, e]));
  for (const i of inflows(db)) {
    const sale = sales.get(i.entryId);
    if (!sale) continue;
    rows.push({
      id: `${sale.id}.${i.channel}`,
      date: i.date,
      at: sale.at,
      origin: "manual",
      direction: "in",
      source: "",
      sourceLabel: "",
      entry: sale,
      reference: "",
      itemType: incomeTypes.sales,
      item: channels.get(i.channel) ?? i.channel,
      sku: "",
      detail: i.item,
      vendor: "",
      purpose: "project",
      project: i.project,
      location: i.point,
      qty: null,
      unit: "",
      poAmount: null,
      paid: i.amount,
      status: "paid",
    });
  }
  return rows
    .sort(byDateAt)
    .reverse()
    .map((row) => {
      let original = {};
      try {
        original = importedAccounting(
          row.entry?.values.importedAccounting || "{}",
        );
      } catch {}
      return {
        ...row,
        ...(row.entry?.values.importedAccounting && {
          item: row.entry.values.item ?? "",
        }),
        ...original,
        statusLabel: (row.direction === "in" ? incomeStatuses : ledgerStatuses)[
          row.status
        ],
      };
    });
}

export type ProjectAsset = {
  /** The SKU, else the name as matched. */
  key: string;
  sku: string;
  item: string;
  /** Of the latest purchase. */
  detail: string;
  vendor: string;
  lastDate: string;
  /** Every purchase's quantity; null when none has one. */
  qty: number | null;
  /** What was paid for it so far. */
  paid: number;
  times: number;
};

/** Packaging bought for `project` (Inventory): the hand-jotted rows of the ledger (no PO
 *  row, no Finance row, no money in), a row
 *  per item (its SKU), in a group per ประเภทสินค้า, the suggested types first. A cancelled
 *  row is left out; the PO rows are the meat, which is on the Stock page.
 *  ponytail: what was bought, not what is left: nothing takes an item out again (used up,
 *  sold, broken). Needs a note of its own when the shop wants a balance. */
export function projectAssets(db: Database, project = shopProject) {
  const groups = new Map<string, Map<string, ProjectAsset>>(
    defaultLedgerTypes.map((type) => [type, new Map()]),
  );
  // Newest first: the first row of an item is its latest purchase.
  for (const row of ledgerRows(db)) {
    if (row.origin !== "manual" || row.direction === "in") continue;
    if (row.status === "cancelled") continue;
    if (row.purpose !== "project" || row.project.trim() !== project) continue;
    const type = row.itemType.trim();
    if (type !== categoryTypes.packaging) continue;
    const items = groups.get(type) ?? new Map<string, ProjectAsset>();
    groups.set(type, items);
    const key = row.sku || norm(row.item);
    const asset = items.get(key) ?? {
      key,
      sku: row.sku,
      item: row.item,
      detail: row.detail,
      vendor: row.vendor,
      lastDate: row.date,
      qty: null,
      paid: 0,
      times: 0,
    };
    items.set(key, asset);
    if (row.qty !== null) asset.qty = (asset.qty ?? 0) + row.qty;
    asset.paid += row.paid ?? 0;
    asset.times += 1;
  }
  return [...groups]
    .filter(([, items]) => items.size)
    .map(([type, items]) => ({ type, rows: [...items.values()] }));
}

export type StockLine = {
  sku: string;
  name: string;
  /** The Settings material's or ingredient's id when the SKU is one, else "". */
  materialId: string;
  /** Balance per place: "central" and every point of sale (`placesOf`). */
  at: Record<string, number>;
};
/** The ids of every point of sale: the places beside the central warehouse. */
const pointIds = (db: Database) => points(db.config).map((pt) => pt.id);
/** The stock of every SKU that an expense of the shop project or a transfer ever moved, plus
 *  every Settings material and ingredient with a SKU: what came in less what went out, per
 *  place (`stockMoves`); a material's or an ingredient's figure at a branch is what its daily
 *  sheet leaves on `today`
 *  (`branchItem`). A balance may be negative. On a branch's copy only its own branch's figure is true:
 *  it holds nothing of the other places. */
export function stockLines(db: Database, today: string): StockLine[] {
  // A code the catalogue does not hold (an asset sent to a branch, whose copy has no asset
  // list) goes by the name stamped on its notes.
  const names = new Map([
    ...[...entries(db, "expense"), ...transfers(db)].map(
      ({ values: v }): [string, string] => [v.sku, v.itemName || v.item || ""],
    ),
    ...skuCatalogue(db).map((item): [string, string] => [item.sku, item.name]),
  ]);
  const places = placesOf(db.config);
  const pointList = pointIds(db);
  const lines = new Map<string, StockLine>();
  const line = (sku: string, materialId = "") => {
    const made = lines.get(sku) ?? {
      sku,
      name: names.get(sku) ?? "",
      materialId,
      at: Object.fromEntries(places.map((place) => [place, 0])),
    };
    lines.set(sku, made);
    return made;
  };
  for (const m of [...materialList(db), ...ingredientList(db.config)])
    if (m.code) line(m.code, m.id);
  const { moves } = stockMoves(db);
  for (const move of moves.sort((a, b) =>
    moveOrder(a).localeCompare(moveOrder(b)),
  )) {
    const at = line(move.sku).at;
    at[move.place] = move.set ? move.qty : (at[move.place] ?? 0) + move.qty;
  }
  for (const made of lines.values())
    if (made.materialId)
      for (const branch of pointList)
        made.at[branch] = branchItem(
          db,
          branch,
          made.materialId,
          today,
        ).remaining;
  return [...lines.values()];
}

/** The Accounting page's figures, from the rows: what the POs still waiting for payment hold
 *  the budget for, what was paid in `month` (`YYYY-MM`) and in the month before it (money out
 *  only), what was received in the two (money in with status รับแล้ว) and the money in still
 *  awaited (`pendingIn`, of any month). A cancelled row holds no money. */
export function ledgerSummary(rows: LedgerRow[], month: string) {
  const waiting = rows.filter(
    (row) => row.origin === "po" && row.status === "pending",
  );
  const before = new Date(Date.UTC(+month.slice(0, 4), +month.slice(5) - 2, 1))
    .toISOString()
    .slice(0, 7);
  // What was paid toward a PO or a payable counts on its payments' rows, in their months.
  const money = (list: LedgerRow[]) =>
    list.reduce((a, row) => a + (row.paid ?? 0), 0);
  const paidIn = (m: string) =>
    money(
      rows.filter(
        (row) =>
          row.direction === "out" &&
          !owed(row) &&
          row.status !== "cancelled" &&
          row.date.startsWith(m),
      ),
    );
  const receivedIn = (m: string) =>
    money(
      rows.filter(
        (row) =>
          row.direction === "in" &&
          row.status === "paid" &&
          row.date.startsWith(m),
      ),
    );
  const pendingIn = rows.filter(
    (row) => row.direction === "in" && row.status === "pending",
  );
  return {
    // A partly paid PO holds only what is still owed.
    reserved: waiting.reduce(
      (a, row) => a + Math.max(0, (row.poAmount ?? 0) - (row.paid ?? 0)),
      0,
    ),
    waiting: waiting.length,
    paid: paidIn(month),
    paidBefore: paidIn(before),
    received: receivedIn(month),
    receivedBefore: receivedIn(before),
    pendingIn: { count: pendingIn.length, amount: money(pendingIn) },
  };
}

/** ยอดยกมา of `month` ("2026-11"): the net (received − paid, as ledgerSummary counts them) of
 *  every row dated before its first day, the close of the month before carried forward. */
export function broughtForward(rows: LedgerRow[], month: string) {
  const { received, paid } = ledgerSummary(
    rows.filter((row) => row.date < `${month}-01`),
    "",
  );
  return received - paid;
}

/** A PO's or a payable's row: what is owed (「ค้างชำระ」); its payments are rows of their own. */
const owed = (row: LedgerRow) =>
  row.origin === "po" || row.origin === "payable";
/** Whether a row is in the book: money that really moved. Not an owed row, not money in still
 *  awaited (an old income รอรับ), not a cancelled row. */
export const inBook = (row: LedgerRow) => !owed(row) && row.status === "paid";
/** The book: each of `rows` (newest first, as `ledgerRows` gives them) that is in it
 *  (`inBook`), with its money in or out and the running balance after it, counted oldest
 *  first from `opening`. `opening` is Settings' ยอดเงินยกมา: `cashOpening(db, `${today}~`)`
 *  (every opening dated up to today, all scopes). */
export function ledgerBook(rows: LedgerRow[], opening: number) {
  let balance = opening;
  return rows
    .filter(inBook)
    .toReversed()
    .map((row) => {
      const amount = row.paid;
      balance += (row.direction === "in" ? 1 : -1) * (amount ?? 0);
      const value = amount === null ? null : Math.abs(amount);
      return {
        row,
        amountIn: row.direction === "in" ? value : null,
        amountOut: row.direction === "out" ? value : null,
        balance,
      };
    })
    .reverse();
}

export type Payable = {
  /** The PO's lot. */
  id: string;
  date: string;
  /** Who is paid: the vendor. */
  to: string;
  label: string;
  /** What is still to pay. */
  amount: number;
  row: LedgerRow;
  lotId?: string;
  /** A supply PO's: the day its bill falls due (`LedgerRow.due`). */
  due?: string;
};
/** The money still to pay (Accounting 「ค้างชำระ」): the pending POs' remainder. An old
 *  `payable` note (retired 2026-12-07: what is owed comes from the POs only) is listed no more. */
export function ledgerPayables(rows: LedgerRow[]): Payable[] {
  const items: Payable[] = [];
  for (const row of rows) {
    if (row.origin !== "po" || row.status !== "pending") continue;
    const left = Math.max((row.poAmount ?? 0) - (row.paid ?? 0), 0);
    if (left >= 0.005)
      items.push({
        id: row.id,
        date: row.date,
        to: row.vendor,
        label: row.reference || row.item,
        row,
        amount: left,
        lotId: row.lotId,
        ...(row.due && { due: row.due }),
      });
  }
  return items;
}

/** Each live `payable` note and what is still owed on it: its full amount less the `pay` notes
 *  naming it (`payableId`), but `except` (a payment being edited). What the pay form offers and
 *  works out; `ledgerRows` fills the same way. */
export function payableBalances(db: Database, except?: string) {
  const paid = new Map<string, number>();
  for (const e of entries(db, "pay"))
    if (e.values.payableId && e.id !== except)
      paid.set(
        e.values.payableId,
        (paid.get(e.values.payableId) ?? 0) + (Number(e.values.amount) || 0),
      );
  return entries(db, "payable").map((entry) => {
    const full = Number(entry.values.amount) || 0;
    return { entry, left: Math.max(0, full - (paid.get(entry.id) ?? 0)) };
  });
}

/** The assets bought (Accounting 「สินทรัพย์」): the book's rows of `assetType`, newest first (a
 *  payable's asset by each payment toward it, never the bill). */
export const ledgerAssets = (rows: LedgerRow[]) =>
  rows.filter(
    (row) =>
      row.direction === "out" &&
      inBook(row) &&
      row.itemType.trim() === assetType,
  );

/** `YYYY-MM` as a count of months. */
const monthNo = (ym: string) => +ym.slice(0, 4) * 12 + +ym.slice(5, 7) - 1;

/** The last month of `key` (`YYYY-MM` or `YYYY`). */
const lastMonth = (key: string) => (key.length === 7 ? key : `${key}-12`);
/** Whether `row` was bought by the end of `key`: one bought later was not held then. */
export const boughtBy = (row: LedgerRow, key: string) =>
  row.date.slice(0, 7) <= lastMonth(key);
/** The kind of an asset, on its expense note (`assetKind`, Accounting 2026-12-12, as the
 *  mockup): its label and the shortest life it takes in months (tax: at most 20% a year). */
export const assetKinds: Record<string, { label: string; minLife?: number }> = {
  equip: { label: "อุปกรณ์และเครื่องครัว", minLife: 60 },
  vehicle: { label: "ยานพาหนะ", minLife: 60 },
  fitout: { label: "ปรับปรุงครัว / ร้านในที่เช่า" },
};
/** What an asset's expense note may hold beside its cost (Accounting 2026-12-12): its kind
 *  (`assetKinds`), `months` its own useful life (else its code's), `inUse` the day it went into
 *  use (else the purchase), `salvage` the value left at the end of its life, and its sale or
 *  write-off: `disposedOn` and what it brought (`disposedFor`, 0 when thrown away). */
export type AssetTerms = {
  kind?: string;
  months?: number;
  inUse?: string;
  salvage?: number;
  disposedOn?: string;
  disposedFor?: number;
};
/** The `AssetTerms` of an asset row, from the note it is of (a payment's row has none). */
export function assetTerms(row: LedgerRow): AssetTerms {
  const v = row.entry?.values ?? {};
  return {
    kind: v.assetKind || undefined,
    months: Number(v.assetLife) || undefined,
    inUse: v.inUse || undefined,
    salvage: Number(v.salvage) || undefined,
    disposedOn: v.disposedOn || undefined,
    disposedFor: v.disposedOn ? Number(v.disposedFor) || 0 : undefined,
  };
}
/** Straight-line depreciation of one asset purchase (`ledgerAssets`) over `terms.months`, else
 *  its code's useful `life` in years ("" or absent: none): (cost − salvage) ÷ months a month
 *  (`monthly`), whole months from the month it went into use (`terms.inUse`, else the
 *  purchase), while within life, up to today's month and the month it was sold or written off.
 *  `period`: over `key` (`YYYY-MM` or `YYYY`); `accumulated`: to the end of `key`. `book` =
 *  cost − accumulated, 0 once disposed by the end of `key`; `disposal`: the gain (+) or loss
 *  (−) of a disposal dated in `key`, what it brought − its book value then. The cost is what
 *  was paid, or the amount jotted on one still to pay (`paid`). One bought after `key`
 *  (`boughtBy`) is all 0: not held then. */
export function depreciation(
  row: LedgerRow,
  life: string | undefined,
  key: string,
  today: string,
  terms: AssetTerms = {},
) {
  if (!boughtBy(row, key))
    return {
      cost: 0,
      period: 0,
      accumulated: 0,
      book: 0,
      monthly: 0,
      disposal: 0,
    };
  const cost = row.paid ?? 0;
  // Whole months: `mutate` refuses a life under 1 month.
  const months = terms.months ?? Math.round(Number(life || 0) * 12);
  const base = cost - Math.min(Math.max(terms.salvage ?? 0, 0), cost);
  const start = monthNo(terms.inUse ?? row.date);
  const first = monthNo(key.length === 7 ? key : `${key}-01`);
  const end = monthNo(lastMonth(key));
  const gone = terms.disposedOn ? monthNo(terms.disposedOn) : Infinity;
  const last = Math.min(end, monthNo(today), gone);
  // The months of its life from the month it went into use through month `to`.
  const run = (to: number) =>
    Math.max(0, Math.min(to + 1, start + months) - start);
  const monthly = months > 0 ? base / months : 0;
  const accumulated = monthly * run(last);
  return {
    cost,
    period: monthly * Math.max(0, run(last) - run(first - 1)),
    accumulated,
    book: gone <= end ? 0 : cost - accumulated,
    monthly,
    disposal:
      gone >= first && gone <= end
        ? (terms.disposedFor ?? 0) - (cost - accumulated)
        : 0,
  };
}

/** Every asset purchase of `db` depreciated over `key` (`depreciation`), by its note's terms
 *  (`assetTerms`) and the life its code holds in 「รายการสินทรัพย์」: the P&L's 「ค่าเสื่อมราคา」
 *  is the sum of `period`, its gain or loss on disposal the sum of `disposal`. */
export const assetDepreciation = (
  db: Database,
  key: string,
  today: string,
  rows = ledgerAssets(ledgerRows(db)),
) => {
  const lives = skuNames(db.config);
  return rows.map((row) => {
    const terms = assetTerms(row);
    const life = lives.get(row.sku)?.life ?? "";
    return { row, life, terms, ...depreciation(row, life, key, today, terms) };
  });
};

/* Inventory (`/owner/inventory`): the materials, the ingredients and the meat, at every place:
 * what is there and each item's moves. All read from the log as the pages above. */

export type InventoryGroup = "meat" | "cooked" | "ingredient" | "material";
export type InventoryItem = Material & { group: InventoryGroup };
const groupOrder: InventoryGroup[] = [
  "meat",
  "cooked",
  "ingredient",
  "material",
];
/** Every item the page lists, raw meat, cooked meat, ingredients then materials: each kind of
 *  meat as the branch's sheet lists them and every live raw one besides (added on Inventory,
 *  not yet on a note), each ingredient, each material. A deleted one stays in (`removed`): its
 *  figures still count. */
export function inventoryItems(db: Database): InventoryItem[] {
  const types = meatTypes(db.config);
  const sheet = sheetItems(db, "meat");
  const listed = new Set(sheet.map((item) => item.id));
  const cooked = new Set(
    types.filter((t) => t.stage === "cooked").map((t) => t.id),
  );
  const items: InventoryItem[] = [
    ...sheet,
    ...types
      .filter((t) => !t.removed && !listed.has(t.id))
      .map((t) => ({ id: t.id, code: "", name: t.name, unit: t.unit })),
  ].map((item) => ({
    ...item,
    // A kind of meat shows its own unit (the sheet counts it in kg).
    ...(isMeatItem(item.id) && {
      unit: types.find((t) => t.id === item.id)?.unit ?? item.unit,
    }),
    group: !isMeatItem(item.id)
      ? "ingredient"
      : cooked.has(item.id)
        ? "cooked"
        : "meat",
  }));
  items.push(
    ...materialList(db).map((item) => ({
      ...item,
      group: "material" as const,
    })),
  );
  // A stable sort: each group keeps its saved order.
  return items.sort(
    (a, b) => groupOrder.indexOf(a.group) - groupOrder.indexOf(b.group),
  );
}
/** What `inventoryOverview` works out once for every item and place: the SKU moves
 *  (`stockMoves`), the ledger rows (`ledgerRows`) and the items (`inventoryItems`). A single
 *  call leaves it out and each function reads what it needs itself. */
export type InventoryLog = {
  moves?: StockMove[];
  ledger?: LedgerRow[];
  items?: InventoryItem[];
};
const itemOf = (db: Database, itemId: string, pre: InventoryLog = {}) =>
  (pre.items ?? inventoryItems(db)).find((item) => item.id === itemId);
export const stockStatuses = {
  out: "หมด",
  ok: "มีของ",
} as const;
export type StockStatus = keyof typeof stockStatuses;
/** The confirmed transfers (`transfers`) that move an item: a meat's with no SKU, of its kind
 *  (a PO รมควัน's or the note's `meatType`); any other's under its SKU. */
function itemTransfers(db: Database, itemId: string, pre: InventoryLog = {}) {
  if (!isMeatItem(itemId)) {
    const sku = itemOf(db, itemId, pre)?.code;
    return sku ? transfers(db).filter((e) => e.values.sku === sku) : [];
  }
  const lots = new Map(db.lots.map((lot) => [lot.id, lot]));
  return transfers(db).filter(
    (e) =>
      !e.values.sku &&
      (e.lotId ? meatTypeOf(lots.get(e.lotId)) : e.values.meatType) === itemId,
  );
}
/** An item's balance at each place on `today`, as the Stock and Inventory pages read it: a
 *  branch's is its daily sheet's (`branchItem`); the central warehouse's is the SKU's moves
 *  there (`stockMoves`), or for meat the smoked and direct meat there (`centralMeatStock`).
 *  Per place, of the confirmed transfers of the item sent by `today` (`arrival`, T10):
 *  `incoming` what is on its way to it (ระหว่างส่ง) and `toCheck` what its receipts came up
 *  short (ค้างตรวจ); `at` holds neither. */
export function itemBalances(
  db: Database,
  itemId: string,
  today: string,
  pre: InventoryLog = {},
) {
  const item = itemOf(db, itemId, pre);
  const moves = pre.moves ?? stockMoves(db).moves;
  const at: Record<string, number> = {};
  const incoming: Record<string, number> = {};
  const toCheck: Record<string, number> = {};
  at[centralPlace] = isMeatItem(itemId)
    ? centralMeatStock(db, itemId)
    : centralBalance(moves, item?.code, today);
  for (const branch of pointIds(db))
    at[branch] = branchItem(db, branch, itemId, today, moves).remaining;
  for (const place of placesOf(db.config)) incoming[place] = toCheck[place] = 0;
  for (const e of itemTransfers(db, itemId, pre)) {
    if (e.date > today || !(e.values.to in incoming)) continue;
    const got = arrival(db, e);
    // Not received by `today`: still on its way then.
    const late = got.date !== null && got.date > today;
    incoming[e.values.to] += late ? Number(e.values.qty) || 0 : got.inTransit;
    if (!late) toCheck[e.values.to] += got.toCheck;
  }
  return { at, incoming, toCheck };
}
/** A purchase with a cost. `stocked`: it enters the stock card (a row the card never holds,
 *  as a company-scope purchase, is not counted as held). `poLotId`: a PO เนื้อ, whose meat the
 *  seller holds. */
type Buy = {
  date: string;
  at: string;
  qty: number;
  money: number;
  stocked: boolean;
  poLotId?: string;
};
/** An item's purchases with a cost, oldest first: a material's or an ingredient's purchase
 *  rows with its SKU, a quantity and money; a meat's PO รมควัน rounds (each round's smoked kg,
 *  the ones the stock card counts, at its PO's cost a kg, on the round's day), else its POs
 *  เนื้อ (kg × price). */
function buysOf(db: Database, itemId: string, pre: InventoryLog): Buy[] {
  const buys: Buy[] = [];
  if (isMeatItem(itemId)) {
    for (const lot of shipments(db)) {
      if (lot.old || meatTypeOf(lot) !== itemId) continue;
      const { costPerKg, backKg } = lotInfo(db, lot.id);
      if (costPerKg === null || !(backKg > 0)) continue;
      const rounds = new Set(entries(db, "dispatch", lot.id).map((e) => e.id));
      for (const e of entries(db, "smoked", lot.id)) {
        const kg = Number(e.values.smokedKg) || 0;
        if (rounds.has(e.values.dispatchId) && kg > 0)
          buys.push({
            date: e.date,
            at: e.at,
            qty: kg,
            money: kg * costPerKg,
            stocked: true,
          });
      }
    }
    // A kind of meat a PO รมควัน made (one saved before the raw/cooked split names its raw kind)
    // is costed by its POs รมควัน, whose cost holds the meat; the POs เนื้อ only with none.
    for (const lot of buys.length ? [] : purchaseLots(db)) {
      if (lot.old || meatTypeOf(lot) !== itemId) continue;
      const { meatKg, price } = poTerms(db, lot.id);
      const po = entries(db, "purchase", lot.id).at(-1);
      if (po && meatKg > 0 && price > 0)
        buys.push({
          date: po.date,
          at: po.at,
          qty: meatKg,
          money: meatKg * price,
          stocked: true,
          poLotId: lot.id,
        });
    }
  } else {
    const sku = itemOf(db, itemId, pre)?.code;
    for (const row of sku ? (pre.ledger ?? ledgerRows(db)) : [])
      if (
        row.sku === sku &&
        row.direction === "out" &&
        row.status !== "cancelled" &&
        (row.qty ?? 0) > 0 &&
        (row.paid ?? 0) > 0
      )
        buys.push({
          date: row.date,
          at: row.at,
          qty: row.qty!,
          money: row.paid!,
          // As `stockMoves` reads a purchase into the stock.
          stocked:
            row.entry?.kind === "expense" &&
            row.purpose === "project" &&
            row.project.trim() === shopProject,
        });
    // A supply PO's receipt: what came in at the PO's price, owed or paid (Inventory 2026-12-13).
    if (sku)
      for (const o of supplyOrders(db))
        if (o.receipt && o.status !== "cancelled")
          for (const line of o.lines)
            if (line.sku === sku && line.received)
              buys.push({
                date: o.receipt.date,
                at: o.receipt.at,
                qty: line.received,
                money: line.received * line.price,
                stocked: true,
              });
  }
  return buys.sort(byDateAt);
}
/** What the seller still held of a PO เนื้อ at the end of the day before `date`: what it holds
 *  now (`poInfo`) and what was sent to smoke from it on `date` or after. */
// shortcut: the past held is heldKg now plus later dispatches; the waiting and sliced weights have no date and count as always there. Upgrade when those notes get a date.
function sellerHeld(db: Database, poLotId: string, date: string) {
  let kg = poInfo(db, poLotId).heldKg;
  for (const e of entries(db, "dispatch"))
    if (e.date >= date)
      for (const line of dispatchLines(e.values))
        if (line.poLotId === poLotId) kg += line.kg;
  // An over-sent PO holds none; it must not take from the other stock.
  return Math.max(0, kg);
}
/** The moving average cost a unit of an item (`buysOf`): each purchase lays its money over what
 *  the shop held just before it: (held × average + money) ÷ (held + qty). Held is every place
 *  and on its way at the end of the day before (`stockCard` "all"), the raw meat the seller
 *  still held then of the earlier POs เนื้อ (`sellerHeld`), and the same day's earlier
 *  purchases that enter the stock. The first purchase, or one when nothing was held, starts it
 *  at its own price. A sale, a use or a transfer leaves it as is. Null with no purchase: the
 *  page shows "ยังไม่มีต้นทุน".
 *
 *  A branch's copy holds no central purchase price, so there the Owner's figure comes first:
 *  `config.unitCosts`, which the Owner's save stamps (`unitCosts`, persistence.ts) and the
 *  scope passes on (2026-12-13). Only a branch's cache holds that key, so the Owner's pages
 *  always work the cost out. */
export function unitCost(
  db: Database,
  itemId: string,
  pre: InventoryLog = {},
): number | null {
  return (
    sharedCost(db.config.unitCosts, itemId) ?? averageCost(db, itemId, pre)
  );
}
function sharedCost(stamped: string | undefined, itemId: string) {
  try {
    const cost: unknown = JSON.parse(stamped ?? "{}")[itemId];
    return typeof cost === "number" && Number.isFinite(cost) ? cost : null;
  } catch {
    return null;
  }
}
/** `config.unitCosts`: each item's (`inventoryItems`) moving average cost worked out from the
 *  whole log, the snapshot the Owner's save stamps for the branches. Items with none are left out. */
export function unitCosts(db: Database): Record<string, number> {
  const items = inventoryItems(db);
  const pre = { moves: stockMoves(db).moves, ledger: ledgerRows(db), items };
  return Object.fromEntries(
    items.flatMap((item) => {
      const cost = averageCost(db, item.id, pre);
      return cost === null ? [] : [[item.id, cost]];
    }),
  );
}
function averageCost(
  db: Database,
  itemId: string,
  pre: InventoryLog,
): number | null {
  const buys = buysOf(db, itemId, pre);
  // One purchase is its own price: the card is read only for two or more.
  const card =
    buys.length > 1 ? stockCard(db, itemId, "all", "9999-12-31", pre) : null;
  let avg: number | null = null;
  buys.forEach((buy, i) => {
    let held = 0;
    if (card) {
      held =
        card.rows.findLast((r) => r.date < buy.date)?.balance ?? card.opening;
      for (const b of buys.slice(0, i))
        if (b.date === buy.date) held += b.stocked ? b.qty : 0;
        else if (b.poLotId) held += sellerHeld(db, b.poLotId, buy.date);
    }
    avg =
      avg === null || held <= 0
        ? buy.money / buy.qty
        : (held * avg + buy.money) / (held + buy.qty);
  });
  return avg;
}
export type PlaceStock = {
  place: string;
  balance: number;
  /** หมด at zero or below. */
  status: StockStatus;
  /** ระหว่างส่ง and ค้างตรวจ to this place (`itemBalances`), set only when not 0. */
  incoming?: number;
  toCheck?: number;
};
export type InventoryRow = {
  item: InventoryItem;
  /** One per place, in `places` order. */
  places: PlaceStock[];
  /** Every place, and what is on its way to one (`incoming`). */
  total: number;
  unitCost: number | null;
  /** total × unitCost; null with no cost. */
  value: number | null;
};
/** The Inventory page's rows: every item (`inventoryItems`) at every place on `today`. The
 *  SKU moves, the ledger rows and the items are worked out once (`InventoryLog`). */
export function inventoryOverview(db: Database, today: string): InventoryRow[] {
  const items = inventoryItems(db);
  const places = placesOf(db.config);
  const pre = {
    moves: stockMoves(db).moves,
    ledger: ledgerRows(db),
    items,
  };
  return items.map((item) => {
    const { at, incoming, toCheck } = itemBalances(db, item.id, today, pre);
    // The shop's: every place and what is on its way between them (as `stockCard` "all").
    const total = places.reduce((a, p) => a + at[p] + incoming[p], 0);
    const cost = unitCost(db, item.id, pre);
    return {
      item,
      places: places.map((place): PlaceStock => ({
        place,
        balance: at[place],
        status: at[place] <= 0 ? "out" : "ok",
        ...(incoming[place] && { incoming: incoming[place] }),
        ...(toCheck[place] && { toCheck: toCheck[place] }),
      })),
      total,
      unitCost: cost,
      value: cost === null ? null : total * cost,
    };
  });
}
export type StockCardRow = StockEvent & { place: string; balance: number };
/** In date order, then in log order (`seq`, which an edit keeps): a set balance
 *  (`stockAdjust`) is the balance when it was saved, so a move of its day saved before it is
 *  inside it and one saved after it applies on top (2026-12-09). */
const moveOrder = (m: { date: string; seq: number }) =>
  `${m.date}${String(m.seq).padStart(12, "0")}`;
/** A SKU's balance at the central warehouse on `today`, as its card ends: the latest set
 *  balance (`stockAdjust`) and every other move after it, with no sort. */
function centralBalance(moves: StockMove[], sku = "", today: string) {
  if (!sku) return 0;
  const here = moves.filter(
    (m) => m.sku === sku && m.place === centralPlace && m.date <= today,
  );
  let last: StockMove | undefined;
  for (const m of here)
    if (m.set && (!last || moveOrder(m) > moveOrder(last))) last = m;
  const from = last ? moveOrder(last) : "";
  return here.reduce(
    (a, m) => (!m.set && moveOrder(m) > from ? a + m.qty : a),
    last?.qty ?? 0,
  );
}
/** One place's moves of an item up to `today` (internal legs included), in date order, each
 *  with its signed `qty`, and the balance they end on. */
function placeCard(
  db: Database,
  itemId: string,
  place: string,
  today: string,
  pre: InventoryLog = {},
): { rows: StockEvent[]; balance: number } {
  if (place !== centralPlace) {
    const { days, events } = branchDays(db, place, itemId, pre.moves);
    const byDay = new Map<string, StockEvent[]>();
    for (const e of events)
      byDay.set(e.date, [...(byDay.get(e.date) ?? []), e]);
    const rows: StockEvent[] = [];
    let balance = 0;
    for (const day of days) {
      if (day.date > today) break;
      const own = (type: string, qty: number, entryId: string, ref = "") =>
        rows.push({ date: day.date, type, ref, qty, entryId });
      rows.push(...(byDay.get(day.date) ?? []));
      // A figure typed on the sheet: the day's sheet holds it.
      const sheet = day.dailyId ?? "";
      if (day.received) own(stockTypes.received, day.received, sheet);
      // Waste is part of `used`: a line of its own, taken off once.
      if (day.used - day.waste)
        own(stockTypes.used, -(day.used - day.waste), sheet);
      if (day.waste) own(stockTypes.waste, -day.waste, sheet, day.reason);
      if (day.setId) own(stockTypes.set, day.adjusted, day.setId);
      balance = day.remaining;
    }
    return { rows, balance };
  }
  if (!isMeatItem(itemId)) {
    const sku = itemOf(db, itemId, pre)?.code;
    const rows: StockEvent[] = [];
    let balance = 0;
    const moves = sku
      ? (pre.moves ?? stockMoves(db).moves)
          .filter((m) => m.sku === sku && m.place === place && m.date <= today)
          .sort((a, b) => moveOrder(a).localeCompare(moveOrder(b)))
      : [];
    for (const m of moves) {
      const qty = m.set ? m.qty - balance : m.qty;
      balance += qty;
      rows.push({
        date: m.date,
        type: m.type,
        ref: m.ref,
        qty,
        entryId: m.entryId,
        ...(m.internal && { internal: true }),
      });
    }
    return { rows, balance };
  }
  // The meat at the central warehouse (`centralMeatStock`): what came back smoked less what
  // went out, per PO รมควัน, and the meat added or sent directly.
  const rows: StockEvent[] = [];
  const at = new Map<StockEvent, string>();
  const row = (e: Entry, type: string, qty: number, ref = "", out = false) => {
    const made: StockEvent = {
      date: e.date,
      type,
      ref,
      qty,
      entryId: e.id,
      ...(out && { internal: true }),
    };
    at.set(made, `${e.date}${e.at}`);
    rows.push(made);
  };
  const kg = (e: Entry, key: string) => Number(e.values[key]) || 0;
  for (const lot of shipments(db)) {
    if (lot.old || meatTypeOf(lot) !== itemId) continue;
    if (!(lotInfo(db, lot.id).backKg > 0)) continue;
    const rounds = new Set(entries(db, "dispatch", lot.id).map((e) => e.id));
    for (const e of entries(db, "smoked", lot.id))
      if (rounds.has(e.values.dispatchId))
        row(e, stockTypes.smoked, kg(e, "smokedKg"), lot.poId);
    for (const e of entries(db, "receive", lot.id))
      row(e, stockTypes.out, 0 - kg(e, "kg"), placeLabel(e.branch), true);
    for (const e of transfers(db, lot.id))
      row(
        e,
        stockTypes.out,
        0 - kg(e, "qty"),
        placeLabel(e.values.to ?? ""),
        true,
      );
  }
  for (const e of entries(db, "meatStock"))
    if (e.values.meatType === itemId)
      row(e, stockTypes.meatAdjust, kg(e, "qty"), e.values.note ?? "");
  // A count's confirmed difference here (2026-12-13), as `stockMoves` types it.
  for (const e of countAdjusts(db))
    if (e.values.item === itemId && e.values.warehouse === centralPlace)
      row(
        e,
        kg(e, "qty") < 0 ? stockTypes.waste : stockTypes.count,
        kg(e, "qty"),
        e.values.note ?? "",
      );
  // A meat moved with no PO: out when it left the central warehouse, in when it came back.
  for (const e of transfers(db))
    if (!e.lotId && e.values.meatType === itemId) {
      if (meatSource(e) === centralPlace)
        row(
          e,
          stockTypes.out,
          0 - kg(e, "qty"),
          placeLabel(e.values.to ?? ""),
          true,
        );
      if (e.values.to === centralPlace)
        row(e, stockTypes.in, kg(e, "qty"), placeLabel(meatSource(e)), true);
    }
  rows.sort((a, b) => at.get(a)!.localeCompare(at.get(b)!));
  return {
    rows: rows.filter((r) => r.date <= today),
    balance: centralMeatStock(db, itemId),
  };
}
/** 「ประวัติรายการ」: an item's moves at `place` (or the shop as a whole: `"all"`) up to `today`,
 *  oldest first, each with the balance after it (`rows`), from the balance before the first
 *  (`opening`, ยกมา) to the one now (`balance`). The shop as a whole leaves out the moves
 *  between its places (a transfer, a branch's receipt of meat). */
export function stockCard(
  db: Database,
  itemId: string,
  place: string,
  today: string,
  pre: InventoryLog = {},
): { opening: number; rows: StockCardRow[]; balance: number } {
  const shared = { ...pre, moves: pre.moves ?? stockMoves(db).moves };
  const cards = (place === "all" ? placesOf(db.config) : [place]).map((p) => ({
    place: p,
    ...placeCard(db, itemId, p, today, shared),
  }));
  const rows = cards.flatMap((card) =>
    card.rows
      .filter((r) => place !== "all" || !r.internal)
      .map((r) => ({ ...r, place: card.place })),
  );
  let balance = cards.reduce((a, card) => a + card.balance, 0);
  /* The shop as a whole still holds what is on its way (T10): no place does, so it is added
   * to the balance (else the opening, worked back from it, would drop by it). What a receipt
   * came up short leaves the shop on the receipt's date (`short`, at the branch). */
  if (place === "all")
    for (const e of itemTransfers(db, itemId, pre)) {
      if (e.date > today) continue;
      const got = arrival(db, e);
      const sent = Number(e.values.qty) || 0;
      if (got.date === null || got.date > today) balance += sent;
      else if (got.receipt && got.qty < sent)
        rows.push({
          date: got.date,
          type: stockTypes.short,
          ref: e.values.transferNumber ?? "",
          qty: got.qty - sent,
          entryId: got.receipt.id,
          place: e.values.to,
        });
    }
  const moves = rows.sort((a, b) => a.date.localeCompare(b.date));
  // Snapped: decimal kg must not show as 1e-16 or −0.
  const opening =
    Math.round((balance - moves.reduce((a, r) => a + r.qty, 0)) * 1e9) / 1e9 +
    0;
  let running = opening;
  return {
    opening,
    rows: moves.map((r) => ({ ...r, balance: (running += r.qty) })),
    balance,
  };
}

/** The columns of 「ประวัติรายการ」's monthly summary, each the `stockTypes` it sums. */
const stockBuckets = {
  in: [stockTypes.buy, stockTypes.in, stockTypes.received, stockTypes.smoked],
  used: [stockTypes.sale, stockTypes.gift, stockTypes.used],
  out: [stockTypes.out],
  waste: [stockTypes.waste],
} as const;
export type StockBucket = keyof typeof stockBuckets;
/** A line's bucket. An adjustment (a set balance, a meat adjustment, or a type no bucket names
 *  yet: never dropped) goes in when it adds and out when it takes: `out` at the central
 *  warehouse, `used` at a branch or at `"all"` (whose columns are a branch's). */
const bucketOf = (type: string, qty: number, place: string): StockBucket =>
  (Object.keys(stockBuckets) as StockBucket[]).find((b) =>
    (stockBuckets[b] as readonly string[]).includes(type),
  ) ?? (qty > 0 ? "in" : place === centralPlace ? "out" : "used");
/** 「ประวัติรายการ」: an item's moves at `place` (or `"all"`, as `stockCard`) in `month`
 *  (`YYYY-MM`), up to `today`: the balance at the end of the month before (`opening`, ยกมา),
 *  each bucket's signed total and lines, and the balance at the month's end, or now
 *  (`closing`) = opening + every bucket. */
export function stockSummary(
  db: Database,
  itemId: string,
  place: string,
  month: string,
  today: string,
  pre: InventoryLog = {},
) {
  const card = stockCard(db, itemId, place, today, pre);
  const snap = (n: number) => Math.round(n * 1e9) / 1e9 + 0;
  const opening = snap(
    card.rows.findLast((r) => r.date < `${month}-01`)?.balance ?? card.opening,
  );
  const buckets = Object.fromEntries(
    Object.keys(stockBuckets).map((b) => [
      b,
      { qty: 0, lines: [] as StockCardRow[] },
    ]),
  ) as Record<StockBucket, { qty: number; lines: StockCardRow[] }>;
  for (const r of card.rows)
    if (r.date.startsWith(month)) {
      const bucket = buckets[bucketOf(r.type, r.qty, place)];
      bucket.qty = snap(bucket.qty + r.qty);
      bucket.lines.push(r);
    }
  const closing = snap(
    Object.values(buckets).reduce((a, b) => a + b.qty, opening),
  );
  return { opening, buckets, closing };
}
/** Finance 2026-12-12: the stock's worth at the end of `date`, as the Inventory page values it
 *  (every item at every place × its moving average cost, `unitCost`): each item's balance for
 *  the shop as a whole (`stockCard` "all") after its last move dated by `date`. The cost is
 *  the one now, as Inventory and the P&L by branch use it. Missing is not 0 (handoff T07): an
 *  item held with no cost adds nothing to `value` and is named in `missing`; `complete`
 *  while none is, else `value` covers the costed items only (「เฉพาะรายการที่มีต้นทุน」). */
export function stockValueAt(db: Database, date: string) {
  const items = inventoryItems(db);
  const pre = { moves: stockMoves(db).moves, ledger: ledgerRows(db), items };
  let value = 0;
  const missing: string[] = [];
  for (const item of items) {
    const card = stockCard(db, item.id, "all", "9999-12-31", pre);
    const qty =
      card.rows.findLast((r) => r.date <= date)?.balance ?? card.opening;
    const cost = cachedCost(db, item.id);
    if (cost !== null) value += qty * cost;
    else if (qty) missing.push(item.name);
  }
  return { value, complete: !missing.length, missing };
}

/** Accounting 2026-12-12 (the P&L statement): the stock written off as Waste in `key`
 *  (`YYYY-MM` or `YYYY`): every item's Waste lines (`stockCard` "all") dated in it, at the
 *  item's cost now (`unitCost`), as Inventory values them. An item wasted with no cost adds
 *  nothing and is named in `missing`. */
export function wasteValue(db: Database, key: string) {
  const items = inventoryItems(db);
  const pre = { moves: stockMoves(db).moves, ledger: ledgerRows(db), items };
  let value = 0;
  const missing: string[] = [];
  for (const item of items) {
    const qty = -stockCard(db, item.id, "all", "9999-12-31", pre)
      .rows.filter((r) => r.type === stockTypes.waste && r.date.startsWith(key))
      .reduce((a, r) => a + r.qty, 0);
    if (!qty) continue;
    const cost = cachedCost(db, item.id);
    if (cost !== null) value += qty * cost;
    else missing.push(item.name);
  }
  return { value, missing };
}

/** A row of the owner's capital: an `income` of type เงินลงทุน or an `expense` of ถอนทุน. */
const isCapital = (r: LedgerRow) =>
  r.origin === "manual" &&
  (r.direction === "in"
    ? incomeTypeOf(r.entry?.values ?? {}) === "capital"
    : r.entry?.values.itemType === capitalOutType);

/** The owner's capital over `key` (`YYYY-MM` or `YYYY`), from the Accounting rows that are in
 *  the book (`inBook`: not cancelled, not awaited): `invested` the เงินลงทุน received in the
 *  period, `withdrawn` the ถอนทุน paid, `net` = invested − withdrawn; `investedAll`,
 *  `withdrawnAll` and `balance` the same over every row dated up to the period's end.
 *  `rows`: the period's rows, newest first. Neither is in the P&L (`plBetween`). */
export function capitalSummary(db: Database, key: string) {
  const to = `${key}~`;
  const all = ledgerRows(db).filter((r) => isCapital(r) && inBook(r));
  const sum = (rows: LedgerRow[], way: LedgerRow["direction"]) =>
    rows
      .filter((r) => r.direction === way)
      .reduce((a, r) => a + (r.paid ?? 0), 0);
  const upTo = all.filter((r) => r.date <= to);
  const rows = upTo.filter((r) => r.date >= key);
  const invested = sum(rows, "in");
  const withdrawn = sum(rows, "out");
  const investedAll = sum(upTo, "in");
  const withdrawnAll = sum(upTo, "out");
  return {
    rows,
    invested,
    withdrawn,
    net: invested - withdrawn,
    investedAll,
    withdrawnAll,
    balance: investedAll - withdrawnAll,
  };
}

/** Investment (2026-12-13): the capital up to the end of `key` (`YYYY-MM`, `YYYY`; "" = all
 *  of it) and what of it was spent, from the `expense` rows in the book tagged with an
 *  `investCategory`. `capitalIn` / `withdrawn` / `capital` are `capitalSummary`'s
 *  `investedAll` / `withdrawnAll` / `balance`; `allocated` adds `investBudgets`, `unallocated`
 *  and `left` are `capital` less it and less `spent`. `byProject`: the company, then every
 *  live project, then any other a budget or a spend names; `over` when spent passes a budget set
 *  (a warning only), `unbudgeted` when spent with none set, `topCats` its two biggest categories. `byCategory`: the six in order.
 *  `rows`: the spends, newest first. The P&L is the same with or without the tag. */
export function investmentSummary(db: Database, key: string) {
  const to = `${key}~`;
  const capital = capitalSummary(db, key);
  const budgets = investBudgets(db.config);
  const rows = ledgerRows(db).filter(
    (r) =>
      r.origin === "manual" &&
      r.direction === "out" &&
      inBook(r) &&
      r.date <= to &&
      Object.hasOwn(investCategories, r.entry?.values.investCategory ?? ""),
  );
  const keyOf = (r: LedgerRow) =>
    r.purpose === "project" && r.project ? r.project : companyBudget;
  const categoryOf = (r: LedgerRow) =>
    r.entry!.values.investCategory as InvestCategory;
  const spentBy = (match: (r: LedgerRow) => boolean) =>
    rows.filter(match).reduce((a, r) => a + (r.paid ?? 0), 0);
  const spent = spentBy(() => true);
  const allocated = Object.values(budgets).reduce((a, n) => a + n, 0);
  const all = projects(db.config);
  const keys = [
    ...new Set([
      companyBudget,
      ...live(all).map((p) => p.id),
      ...Object.keys(budgets),
      ...rows.map(keyOf),
    ]),
  ];
  const cats = Object.keys(investCategories) as InvestCategory[];
  return {
    capitalIn: capital.investedAll,
    withdrawn: capital.withdrawnAll,
    capital: capital.balance,
    allocated,
    unallocated: capital.balance - allocated,
    spent,
    left: capital.balance - spent,
    byProject: keys.map((k) => {
      const budget = budgets[k] ?? 0;
      const used = spentBy((r) => keyOf(r) === k);
      return {
        key: k,
        name:
          k === companyBudget
            ? ledgerPurposes.company
            : (all.find((p) => p.id === k)?.name ?? k),
        budget,
        spent: used,
        left: budget - used,
        // No budget set is not over it: the page says so (ยังไม่ตั้งงบ).
        over: budget > 0 && used > budget,
        unbudgeted: budget <= 0 && used > 0,
        topCats: cats
          .map((category) => ({
            category,
            label: investCategories[category],
            amount: spentBy(
              (r) => keyOf(r) === k && categoryOf(r) === category,
            ),
          }))
          .filter((c) => c.amount)
          .sort((a, b) => b.amount - a.amount)
          .slice(0, 2),
      };
    }),
    byCategory: cats.map((category) => {
      const amount = spentBy((r) => categoryOf(r) === category);
      return {
        category,
        label: investCategories[category],
        amount,
        share: spent ? amount / spent : 0,
      };
    }),
    rows,
  };
}

/** Staff (2026-12-13, the mockup's wages) over `key` (`YYYY-MM` or `YYYY`) up to `today`. Each
 *  staff member of 「รายชื่อพนักงาน」 (a deleted one only with a figure): `days` and `otHours` of
 *  their `workDay` notes (a monthly one: the days its salary accrued); `accrued` = a daily member's days × rate + OT hours × OT rate, a
 *  monthly one's rate ÷ the month's days for each day passed between `since` and `removedOn`,
 *  each at the rate in force that day; `paid` the wage expenses naming them (the lines the P&L
 *  and `staffWages` count: not cancelled); `owed` = accrued − paid (below 0: paid ahead, no
 *  advance is kept). `unassigned`: wages naming nobody of the list (`unassignedStaff`).
 *  Totals: `paid` every wage line, `owed` only what is still owed. `shifts`: the work days,
 *  newest first, each with its pay. */
export function staffLedger(db: Database, key: string, today: string) {
  const days: string[] = [];
  for (
    const d = new Date(`${key.length === 4 ? `${key}-01` : key}-01T00:00:00Z`);
    ;
    d.setUTCDate(d.getUTCDate() + 1)
  ) {
    const day = d.toISOString().slice(0, 10);
    if (!day.startsWith(key) || day > today) break;
    days.push(day);
  }
  const rosters = new Map<string, Map<string, StaffMember>>();
  const memberOn = (id: string, day: string) => {
    if (!rosters.has(day))
      rosters.set(
        day,
        new Map(staffList(db.config, day).map((s) => [s.id, s])),
      );
    return rosters.get(day)!.get(id);
  };
  const monthDays = (day: string) =>
    new Date(Date.UTC(+day.slice(0, 4), +day.slice(5, 7), 0)).getUTCDate();
  const shifts = entries(db, "workDay")
    .filter((e) => e.date.startsWith(key) && e.date <= today)
    .sort((a, b) => byDateAt(b, a))
    .map((entry) => {
      const m = memberOn(entry.values.staff, entry.date);
      const v = entry.values;
      return {
        entry,
        pay: m ? Number(v.days) * m.rate + (Number(v.ot) || 0) * m.ot : 0,
      };
    });
  const wages = ledgerRows(db).filter(
    (r) =>
      (r.origin === "finance" || r.origin === "manual") &&
      r.direction === "out" &&
      expenseTypeOf(r.itemType) === labourType &&
      r.status !== "cancelled" &&
      r.date.startsWith(key),
  );
  const roster = staffList(db.config);
  const paidTo = (id: string) =>
    wages
      .filter((r) => (r.entry?.values.staff ?? "") === id)
      .reduce((a, r) => a + (r.paid ?? 0), 0);
  const rows = roster
    .map((member) => {
      const own = shifts.filter((s) => s.entry.values.staff === member.id);
      const monthly = member.type === "monthly";
      const counted = days.filter(
        (day) =>
          monthly &&
          (!member.since || member.since <= day) &&
          (!member.removedOn || day < member.removedOn),
      );
      const accrued = monthly
        ? counted.reduce(
            (a, day) =>
              a + (memberOn(member.id, day)?.rate ?? 0) / monthDays(day),
            0,
          )
        : own.reduce((a, s) => a + s.pay, 0);
      const paid = paidTo(member.id);
      return {
        member,
        days: monthly
          ? counted.length
          : own.reduce((a, s) => a + Number(s.entry.values.days), 0),
        otHours: own.reduce((a, s) => a + (Number(s.entry.values.ot) || 0), 0),
        accrued,
        paid,
        owed: accrued - paid,
      };
    })
    .filter((r) => !r.member.removed || r.accrued || r.paid);
  const paid = wages.reduce((a, r) => a + (r.paid ?? 0), 0);
  return {
    rows,
    unassigned: paid - rows.reduce((a, r) => a + r.paid, 0),
    accrued: rows.reduce((a, r) => a + r.accrued, 0),
    paid,
    owed: rows.reduce((a, r) => a + Math.max(0, r.owed), 0),
    shifts,
  };
}

/** `unitCost` of each item, once per database (a save makes a new one). */
const costCache = new WeakMap<Database, Map<string, number | null>>();
const cachedCost = (db: Database, id: string) => {
  let known = costCache.get(db);
  if (!known) costCache.set(db, (known = new Map()));
  if (!known.has(id)) known.set(id, unitCost(db, id));
  return known.get(id)!;
};
/** Menu & Recipe: the cost of one piece built from `items` (`qty` as typed: grams of meat, else
 *  the item's own unit) at each item's moving average cost now (`unitCost`, meat per kg), plus
 *  `other` baht, or `other` % of the food cost when `otherMode` is "pct" (mockup ฿ / %): the
 *  `other` returned is always baht. `food` adds the rows with a cost (each row's `group`: meat,
 *  ingredient or material); `missing` names those with a quantity and none, so `total` is
 *  short of the real cost while it has any. `incomplete`: no items at all or some `missing`
 *  (handoff UX-09, T03). */
export function recipeCost(
  db: Database,
  items: { id: string; qty: number }[],
  other: number,
  otherMode: "baht" | "pct" = "baht",
) {
  const named = [
    ...meatTypes(db.config),
    ...ingredientList(db.config),
    ...materialList(db),
  ];
  const rows = items.map(({ id, qty }) => {
    const cost = cachedCost(db, id);
    return {
      id,
      name: named.find((item) => item.id === id)?.name ?? id,
      group: isMeatItem(id)
        ? ("meat" as const)
        : isIngredientItem(id)
          ? ("ingredient" as const)
          : ("material" as const),
      unitCost: cost,
      rowCost:
        cost === null ? null : (isGramItem(id) ? qty / 1000 : qty) * cost,
    };
  });
  const food = rows.reduce((a, row) => a + (row.rowCost ?? 0), 0);
  const missing = rows
    .filter((row, i) => items[i].qty > 0 && row.unitCost === null)
    .map((row) => row.name);
  const otherBaht = otherMode === "pct" ? (food * other) / 100 : other;
  return {
    rows,
    food,
    other: otherBaht,
    total: food + otherBaht,
    missing,
    // No recipe yet, or an item with no cost: `total` is short, so no profit or food cost % from it.
    incomplete: !items.length || missing.length > 0,
  };
}
/** What a sales channel leaves of `price` after its GP (`gp` %), and the profit over `cost`. */
export const channelMargin = (price: number, gp: number, cost: number) => {
  const gpAmount = (price * gp) / 100;
  return {
    gp: gpAmount,
    net: price - gpAmount,
    margin: price - gpAmount - cost,
  };
};
/** The pieces of each product (by id) in every live `sale` note. */
export function soldPieces(db: Database) {
  const sold = new Map<string, number>();
  const list = products(db.config);
  for (const sale of entries(db, "sale"))
    for (const product of list)
      sold.set(
        product.id,
        (sold.get(product.id) ?? 0) + productQty(product, sale.values),
      );
  return sold;
}

/** One piece of `product` as Menu & Recipe costs it: its recipe at each item's moving average
 *  cost now plus its other cost (`recipeCost`); `incomplete` while a cost is missing. */
export const recipePieceCost = (db: Database, product: Product) => {
  const { cost, otherMode } = productMoney(db.config, product.id);
  return recipeCost(
    db,
    [...product.items].map(([id, qty]) => ({ id, qty })),
    cost ?? 0,
    otherMode,
  );
};

/** The four groups of the menu matrix (mockup เมทริกซ์เมนู): sold more or fewer pieces than
 *  the average menu sold, × a profit a piece above or below the average. */
export const menuQuadrants = {
  star: {
    name: "ดาวเด่น",
    advice: "ขายดีและกำไรดี · รักษาไว้ ให้เป็นเมนูหลัก",
    tone: "success",
  },
  horse: {
    name: "ขายดีแต่กำไรบาง",
    advice: "ลองขึ้นราคาเล็กน้อย หรือลดต้นทุน/ปริมาณ",
    tone: "warning",
  },
  puzzle: {
    name: "กำไรดีแต่ขายน้อย",
    advice: "โปรโมทเพิ่ม ขึ้นรูปสวย หรือทำเป็นชุดคู่เมนูขายดี",
    tone: "warning",
  },
  dog: {
    name: "ควรทบทวน",
    advice: "ขายน้อยและกำไรน้อย · ปรับสูตร/ราคา หรือพักเมนู",
    tone: "danger",
  },
} as const;
export type MenuQuadrant = keyof typeof menuQuadrants;
/** Menu & Recipe 「เปรียบเทียบเมนู」 over the live `sale` notes dated `from`..`to` (`saleLines`,
 *  gifts left out): each menu not deleted with its pieces sold, a day's average (`days` the
 *  span's days), the gross, the channels' GP, its pieces per channel, the profit (each line's
 *  gross − GP − pieces × the piece's cost now, `recipePieceCost`), the profit a piece and the
 *  average price (with no sales: its first channel's price now and the margin there), its food
 *  cost % and its `quadrant` (null with no sales). `avgQty` / `avgProfit` are the averages over
 *  the menus sold, the matrix's dashed lines. A sale saved before the lines names no menu, so
 *  it is not in here. */
export function menuStats(db: Database, from: string, to: string) {
  const days = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;
  const list = products(db.config).filter((p) => !p.removed);
  const channels = salesChannels(db.config);
  const sums = new Map(
    list.map((p) => [
      p.id,
      { qty: 0, gross: 0, gp: 0, byChannel: {} as Record<string, number> },
    ]),
  );
  for (const sale of salesIn(db, from, to))
    for (const l of saleLines(db.config, sale)) {
      const sum = sums.get(l.product);
      if (!sum || l.gift) continue;
      sum.qty += l.qty;
      sum.gross += l.gross;
      sum.gp += l.gp;
      sum.byChannel[l.channel] = (sum.byChannel[l.channel] ?? 0) + l.qty;
    }
  const rows = list.map((product) => {
    const sum = sums.get(product.id)!;
    const cost = recipePieceCost(db, product);
    const profit = sum.gross - sum.gp - sum.qty * cost.total;
    const money = productMoney(db.config, product.id);
    const first = productChannels(live(channels), money.channels)[0];
    const price = first ? channelPrice(db.config, product.id, first.key) : null;
    const margin =
      price === null ? null : channelMargin(price, first!.gp, cost.total);
    const avgPrice = sum.qty ? sum.gross / sum.qty : price;
    return {
      product,
      cost,
      ...sum,
      profit,
      perDay: days > 0 ? sum.qty / days : 0,
      perUnit: sum.qty ? profit / sum.qty : (margin?.margin ?? 0),
      gpPerUnit: sum.qty ? sum.gp / sum.qty : (margin?.gp ?? 0),
      avgPrice,
      foodCost: avgPrice ? (cost.total / avgPrice) * 100 : null,
      quadrant: null as MenuQuadrant | null,
    };
  });
  const sold = rows.filter((r) => r.qty > 0);
  const avgQty = sold.length
    ? sold.reduce((a, r) => a + r.qty, 0) / sold.length
    : 0;
  const avgProfit = sold.length
    ? sold.reduce((a, r) => a + r.profit, 0) /
      sold.reduce((a, r) => a + r.qty, 0)
    : 0;
  for (const r of sold)
    r.quadrant =
      r.qty >= avgQty
        ? r.perUnit >= avgProfit
          ? "star"
          : "horse"
        : r.perUnit >= avgProfit
          ? "puzzle"
          : "dog";
  return { rows, days, avgQty, avgProfit };
}
/** What a sale's pieces sold and given away cost at their recipes now (`recipePieceCost`, the
 *  mockup's ต้นทุนขายตามสูตร); `complete` false while a product's recipe is incomplete. */
export function saleCost(db: Database, sale: Entry) {
  let cost = 0,
    complete = true;
  for (const product of products(db.config)) {
    const qty =
      productQty(product, sale.values) + giftQty(product, sale.values);
    if (!qty) continue;
    const piece = recipePieceCost(db, product);
    if (piece.incomplete) complete = false;
    cost += qty * piece.total;
  }
  return { cost, complete };
}
/** The sale form's stock table (mockup ของที่จะตัดจากสต๊อกตามสูตร): each item the typed pieces
 *  and gifts of `values` cut by their recipes on `date` at `point` (`noteTakes`, meat in kg),
 *  `held` what the point holds that day before this sale (`branchItem`; `saved`, the note
 *  being edited, is given back when the stock already counts it), `cost` roughly what is cut
 *  (`unitCost` now; null with no cost) and `short` when it needs more than is held. A warning,
 *  never refused: `mutate` saves a sale that runs the stock below zero. */
export function saleShortage(
  db: Database,
  draft: { point: string; date: string; values: Values; saved?: Entry },
) {
  const { point, date, values, saved } = draft;
  const list = products(db.config, date);
  const savedList = saved && products(db.config, saved.date);
  const ids = new Set<string>();
  for (const p of list)
    if (productQty(p, values) + giftQty(p, values))
      for (const id of p.items.keys()) ids.add(id);
  const named = [
    ...meatTypes(db.config).map((t) => ({ ...t, unit: "กก." })),
    ...ingredientList(db.config),
    ...materialList(db),
  ];
  const rows = [...ids].flatMap((id) => {
    const need = noteTakes(list, id, values);
    if (!need) return [];
    const own =
      saved && savedList && saved.date <= date
        ? noteTakes(savedList, id, saved.values)
        : 0;
    const held = branchItem(db, point, id, date).remaining + own;
    const unit = cachedCost(db, id);
    const item = named.find((m) => m.id === id);
    return [
      {
        id,
        name: item?.name ?? id,
        unit: item?.unit ?? "",
        need,
        held,
        cost: unit === null ? null : need * unit,
        short: need > held + 1e-9,
      },
    ];
  });
  return {
    rows,
    short: rows.some((r) => r.short),
    cost: rows.reduce((a, r) => a + (r.cost ?? 0), 0),
    complete: rows.every((r) => r.cost !== null),
  };
}
/** Overview (mockup ยอดขายตามจุดขาย): each point of `scope` with its sales dated `from`..`to`
 *  (text bounds): pieces sold and given, gross, the channels' GP, the recipe cost of what left
 *  (`saleCost`) and the gross profit after both; most sales first. */
export function salesByPoint(
  db: Database,
  from: string,
  to: string,
  scope: SaleScope = {},
) {
  const ids = scopePoints(db.config, scope);
  return points(db.config)
    .filter((pt) => !ids || ids.includes(pt.id))
    .map((pt) => {
      const row = {
        point: pt.id,
        name: pt.name,
        qty: 0,
        gifts: 0,
        gross: 0,
        gp: 0,
        cost: 0,
        complete: true,
        profit: 0,
      };
      for (const sale of salesIn(db, from, to, { point: pt.id })) {
        for (const l of saleLines(db.config, sale)) {
          if (l.gift) row.gifts += l.qty;
          else row.qty += l.qty;
          row.gross += l.gross;
          row.gp += l.gp;
        }
        const { cost, complete } = saleCost(db, sale);
        row.cost += cost;
        row.complete &&= complete;
      }
      row.profit = row.gross - row.gp - row.cost;
      return row;
    })
    .sort((a, b) => b.gross - a.gross);
}
/** Overview (mockup ยอดขายเหลือเป็นกำไรเท่าไร) over `month` (`YYYY-MM`, or any text bound as
 *  `plBetween`) for `scope`: the gross, less the channels' GP and the recipe cost of what was
 *  sold and given (`saleCost`) = `grossProfit`. `opex`: the period's expenses as Accounting
 *  counts them (`plStatement(...).expenses`, given by the caller for a whole project or the
 *  company; leave it out for one point): then `net` = grossProfit − opex. */
export function profitWaterfall(
  db: Database,
  scope: SaleScope,
  month: string,
  opex?: number,
) {
  let gross = 0,
    gp = 0,
    cogs = 0,
    complete = true;
  for (const sale of salesIn(db, month, `${month}~`, scope)) {
    const money = saleMoney(db.config, sale);
    gross += money.sales;
    gp += money.gp;
    const cost = saleCost(db, sale);
    cogs += cost.cost;
    complete &&= cost.complete;
  }
  const grossProfit = gross - gp - cogs;
  const steps: {
    key: "gross" | "gp" | "cogs" | "grossProfit" | "opex" | "net";
    label: string;
    value: number;
    type: "total" | "neg";
  }[] = [
    { key: "gross", label: "ยอดขาย", value: gross, type: "total" },
    { key: "gp", label: "GP", value: gp, type: "neg" },
    { key: "cogs", label: "ต้นทุนขาย", value: cogs, type: "neg" },
    {
      key: "grossProfit",
      label: "กำไรขั้นต้น",
      value: grossProfit,
      type: "total",
    },
    ...(opex === undefined
      ? []
      : [
          {
            key: "opex" as const,
            label: "ค่าใช้จ่าย",
            value: opex,
            type: "neg" as const,
          },
          {
            key: "net" as const,
            label: "กำไรสุทธิ",
            value: grossProfit - opex,
            type: "total" as const,
          },
        ]),
  ];
  return {
    gross,
    gp,
    cogs,
    cogsComplete: complete,
    grossProfit,
    opex: opex ?? null,
    net: opex === undefined ? null : grossProfit - opex,
    steps,
  };
}
/** Overview (mockup คืนทุนโปรเจกต์นี้): a project's profit from its first sale to `today`: gross
 *  less GP and the recipe cost (`saleCost`), less its fixed costs: each monthly one of its
 *  points (`fixedCosts`) for the days since the first sale (÷ 30) and each booth's whole rent
 *  once it opened. Against the investment spent on it (`investmentSummary`): `paidBack` (%),
 *  `left` to earn back, `perDay` and `etaDays` at that pace (null when it makes no profit or
 *  is paid back). All estimates. */
export function projectProfitToDate(
  db: Database,
  project: string,
  today: string,
) {
  const scope = { project };
  const sales = salesIn(db, "", today, scope).filter((e) => !e.values.closed);
  const first = sales.map((e) => e.date).sort()[0] ?? null;
  const days = first
    ? Math.round((Date.parse(today) - Date.parse(first)) / 86400000) + 1
    : 0;
  let gross = 0,
    gp = 0,
    cogs = 0,
    complete = true;
  for (const sale of sales) {
    const money = saleMoney(db.config, sale);
    gross += money.sales;
    gp += money.gp;
    const cost = saleCost(db, sale);
    cogs += cost.cost;
    complete &&= cost.complete;
  }
  const own = projects(db.config).find((p) => p.id === project)?.points ?? [];
  const ids = own.map((pt) => pt.id);
  const fixed =
    (live(fixedCosts(db.config))
      .filter((c) => ids.includes(c.branch))
      .reduce((a, c) => a + c.amount, 0) *
      days) /
      30 +
    own
      .filter((pt) => pt.rent !== null && (!pt.from || pt.from <= today))
      .reduce((a, pt) => a + (pt.rent ?? 0), 0);
  const profit = gross - gp - cogs - fixed;
  const spent =
    investmentSummary(db, today).byProject.find((r) => r.key === project)
      ?.spent ?? 0;
  const perDay = days ? profit / days : 0;
  const left = Math.max(0, spent - profit);
  return {
    first,
    days,
    gross,
    gp,
    cogs,
    cogsComplete: complete,
    fixed,
    profit,
    spent,
    paidBack: spent ? Math.max(0, (profit / spent) * 100) : 0,
    left,
    perDay,
    etaDays: spent && perDay > 0 && left > 0 ? Math.ceil(left / perDay) : null,
  };
}
/** Overview (mockup รายการที่ต้องตาม) for `scope` on `today`: the points open yesterday with no
 *  sale and not closed (`unsold`, by name); transfers to its points still waiting for their
 *  receipt (`unreceived`) and those received short (`shortReceived`); sales this month whose
 *  recipe cut ran a point's stock below zero (`shortSales`); booths that ended with stock left
 *  (`leftovers`, by name); company-wide only (no scope), the POs รมควัน with no Chef House
 *  invoice (`noInvoice`, by number). Stock counts waiting for the Owner come with chunk 4. */
export function followUps(db: Database, scope: SaleScope, today: string) {
  const ids = scopePoints(db.config, scope);
  const list = points(db.config).filter((pt) => !ids || ids.includes(pt.id));
  const yesterday = shiftDays(today, -1);
  const unsold = saleDays(db, yesterday, yesterday, today, scope)
    .cells.filter((c) => c.status === "missing")
    .map((c) => placeName(db.config, c.point));
  const sent = transfers(db).filter((e) =>
    list.some((pt) => pt.id === e.values.to),
  );
  const got = sent.map((e) => ({ e, a: arrival(db, e) }));
  const month = today.slice(0, 7);
  const items = inventoryItems(db);
  const moves = stockMoves(db).moves;
  let shortSales = 0;
  for (const pt of list) {
    const below = new Set<string>();
    for (const item of items)
      for (const day of branchDays(db, pt.id, item.id, moves).days)
        if (day.date.startsWith(month) && day.remaining < -1e-9)
          below.add(`${item.id} ${day.date}`);
    if (!below.size) continue;
    for (const sale of salesIn(db, month, `${month}~`, { point: pt.id })) {
      const listOn = products(db.config, sale.date);
      if (
        items.some(
          (item) =>
            below.has(`${item.id} ${sale.date}`) &&
            noteTakes(listOn, item.id, sale.values) > 0,
        )
      )
        shortSales++;
    }
  }
  const leftovers = endedLeftovers(db, today, scope, { moves, items }).map(
    (left) => left.point.name,
  );
  const places = countPlaces(db.config, scope);
  const noInvoice = ids
    ? []
    : shipments(db)
        .filter((lot) => !lot.old && !invoiceOf(db, lot.id))
        .map((lot) => lot.poId);
  return {
    unsold,
    unreceived: got.filter(({ a }) => a.date === null).length,
    shortReceived: got.filter(
      ({ e, a }) => a.receipt && a.qty < (Number(e.values.qty) || 0),
    ).length,
    shortSales,
    leftovers,
    noInvoice,
    /** Counts with a difference waiting for the Owner (2026-12-13). */
    pendingCounts: entries(db, "stockCount").filter(
      (e) =>
        (!places || places.includes(e.values.place)) &&
        countStatus(db, e) === "pending",
    ).length,
  };
}
/** 2026-12-13: the booths of `scope` whose last day is before `today` and that still hold
 *  stock (บูธจบแล้ว), each with the items it holds (`branchItem` > 0). Derived, never stored. */
export function endedLeftovers(
  db: Database,
  today: string,
  scope: SaleScope = {},
  pre: InventoryLog = {},
) {
  const ids = scopePoints(db.config, scope);
  const moves = pre.moves ?? stockMoves(db).moves;
  const items = pre.items ?? inventoryItems(db);
  return points(db.config)
    .filter(
      (pt) =>
        (!ids || ids.includes(pt.id)) &&
        projectOfPoint(db.config, pt.id)?.type === "booth" &&
        !!pt.to &&
        pt.to < today,
    )
    .map((point) => ({
      point,
      items: items
        .map((item) => ({
          item,
          qty: branchItem(db, point.id, item.id, today, moves).remaining,
        }))
        .filter((line) => line.qty > 1e-9),
    }))
    .filter((left) => left.items.length > 0);
}
/** Where the counts of `scope` are taken (2026-12-13, the mockup's): one point; a project's
 *  points and the central warehouse; or everywhere (null). */
const countPlaces = (config: Values, scope: SaleScope = {}) =>
  scope.point
    ? [scope.point]
    : scope.project
      ? [centralPlace, ...(scopePoints(config, scope) ?? [])]
      : null;
/** A count of the Stock page's (2026-12-13), as its tables read it. `diff` = counted −
 *  the system's figure when it was saved (`before`); `unitCost` the item's moving average
 *  cost now (branches see cost too), `value` = diff × it (null with no cost). `adjust`: the
 *  Owner's confirmation, once in. `who`: "Owner · แทน <point>" for the Owner's count of a
 *  point. */
export type CountLine = {
  entry: Entry;
  place: string;
  item: string;
  itemName: string;
  before: number;
  qty: number;
  damaged: number;
  diff: number;
  reason: string;
  note: string;
  recountNote: string;
  status: CountStatus;
  who: string;
  unitCost: number | null;
  value: number | null;
  adjust?: Entry;
};
const countWho = (config: Values, e: Entry) =>
  e.role !== "branch"
    ? "Owner"
    : e.actor === "owner"
      ? `Owner · แทน ${placeName(config, e.branch)}`
      : `ผู้ดูแล${placeName(config, e.branch)}`;
/** Every live count of `scope` (`countPlaces`), newest first. ส่วนต่างที่รอตรวจ is the
 *  `pending` and `recount` ones. */
export function countLines(db: Database, scope: SaleScope = {}): CountLine[] {
  const places = countPlaces(db.config, scope);
  const adjusts = countAdjusts(db);
  return entries(db, "stockCount")
    .filter((e) => !places || places.includes(e.values.place))
    .sort(byDateAt)
    .reverse()
    .map((e) => {
      const v = e.values;
      const num = (key: string) => Number(v[key]) || 0;
      const diff = Math.round((num("qty") - num("before")) * 1e9) / 1e9 + 0;
      const cost = cachedCost(db, v.item);
      return {
        entry: e,
        place: v.place,
        item: v.item,
        itemName: v.itemName ?? "",
        before: num("before"),
        qty: num("qty"),
        damaged: num("damaged"),
        diff,
        reason: v.reason ?? "",
        note: v.note ?? "",
        recountNote: v.recountNote ?? "",
        status: countStatus(db, e),
        who: countWho(db.config, e),
        unitCost: cost,
        value: cost === null ? null : diff * cost,
        adjust: adjusts.find((a) => a.values.countId === e.id),
      };
    });
}
/** รายการปรับยอดที่ยืนยันแล้ว (2026-12-13): each live confirmation of a count of `scope`,
 *  newest first: the change (`qty`), its value at the item's cost now, the count's reason and
 *  who counted, and the Owner's confirmation (`entry.at`, confirmedAt). */
export function confirmedAdjusts(db: Database, scope: SaleScope = {}) {
  const places = countPlaces(db.config, scope);
  const counts = new Map(entries(db, "stockCount").map((e) => [e.id, e]));
  return countAdjusts(db)
    .filter((e) => !places || places.includes(e.values.warehouse))
    .sort(byDateAt)
    .reverse()
    .map((e) => {
      const count = counts.get(e.values.countId);
      const item = count?.values.item ?? e.values.item;
      const qty = Number(e.values.qty) || 0;
      const cost = cachedCost(db, item);
      return {
        entry: e,
        count,
        place: e.values.warehouse,
        item,
        itemName: e.values.itemName ?? "",
        qty,
        unitCost: cost,
        value: cost === null ? null : qty * cost,
        reason: e.values.note ?? "",
        countedBy: count ? countWho(db.config, count) : "",
        confirmedAt: e.at,
      };
    });
}
