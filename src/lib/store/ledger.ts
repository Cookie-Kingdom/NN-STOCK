/** The Accounting page's purchase ledger (V2-LED-01): every PO เนื้อ and PO รมควัน and every
 *  money-out line of Finance (V2-LED-18) as a row worked out from the log, plus the `expense`
 *  notes jotted by hand and, as money in, the `income` notes (V2-LED-19). Nothing here is
 *  stored. */
import { importedAccounting } from "./imported-accounting";
import {
  branches,
  codeText,
  incomeTypes,
  ingredientList,
  lastCode,
  listNameError,
  payCategories,
  places,
  salesChannels,
  seed,
  shopProject,
  stampedCodes,
  type Database,
  type Entry,
  type Values,
} from "./model";
import {
  branchItem,
  byDateAt,
  entries,
  invoiceOf,
  liveEntries,
  materialList,
  outflows,
  poTerms,
  purchaseLots,
  shipments,
  stockMoves,
} from "./derived";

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
 *  bought (`expenseBought`): what was bought, how many, from whom. */
export const expenseTypes = [
  categoryTypes.packaging,
  categoryTypes.ingredient,
  categoryTypes.capex,
  labourType,
  "ค่าใช้จ่ายรายเดือน",
  categoryTypes.other,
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
/** An `expense` of a thing bought; ค่าแรง, ค่าใช้จ่ายรายเดือน and อื่นๆ are not. A type of an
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
export { shopProject };
export const paragonProject = "Nerdnuea x Paragon";
/** The projects money is jotted for: the two of the sidebar, then any an older note names. */
export const projectChoices = (db: Database) => [
  ...new Set([
    ...ledgerChoices(db, "project", [shopProject, paragonProject]),
    ...ledgerChoices(db, "project", [], "income"),
  ]),
];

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
};

const numberOr = (v: Values, key: string) =>
  (v[key] ?? "") === "" ? null : Number(v[key]);
/** An item name as matched: trimmed, case-insensitive. */
const norm = (name = "") => name.trim().toLowerCase();

/* SKU (V2-LED-03): one sequence, `SKU-0001` up, for the materials of Settings and the items of
 * hand-jotted ledger rows. Nothing else has one (no meat or PO row); an ingredient goes by its
 * `ING-` code instead, a sequence of its own (`lastCode`). */
const skuNumber = (sku = "") => Number(/^SKU-(\d+)$/.exec(sku)?.[1] ?? 0);
const skuText = (n: number) => `SKU-${String(n).padStart(4, "0")}`;
/** The Owner's renames of ledger items (Settings 「รายการสินค้า (SKU)」): `[{ sku, name,
 *  removed? }]`. `removed`: deleted there, still named, offered nowhere new. */
export function skuNames(
  config: Values,
): Map<string, { name: string; removed?: string }> {
  try {
    const parsed: unknown = JSON.parse(config.skuNames || "[]");
    if (Array.isArray(parsed))
      return new Map(
        parsed.map((row) => [
          String(row?.sku),
          {
            name: String(row?.name ?? "").trim(),
            ...(row?.removed && { removed: "1" }),
          },
        ]),
      );
  } catch {}
  return new Map();
}
/** Every item with a SKU and the name it goes by: the materials (named in Settings), the
 *  ingredients (`ingredient`, under their ING code; named in Settings too), then the items of the live `expense` notes, oldest first, each under the Owner's rename if it has
 *  one, else the name first typed. A rename shows on every row of the SKU, old ones included.
 *  Last, a SKU only a `transfer` names, under the name stamped on it (`itemName`): a branch's
 *  copy holds no expense of the item sent to it. */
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
    if (m.sku)
      items.set(m.sku, {
        sku: m.sku,
        name: m.name,
        material: true,
        ...(m.removed && { removed: m.removed }),
      });
  for (const i of ingredientList(db.config))
    if (i.sku && !items.has(i.sku))
      items.set(i.sku, {
        sku: i.sku,
        name: i.name,
        material: false,
        ingredient: true,
        ...(i.removed && { removed: i.removed }),
      });
  const renamed = skuNames(db.config);
  const ledgerItem = (sku: string, typed: string) => {
    const row = renamed.get(sku);
    items.set(sku, {
      sku,
      name: row?.name ?? typed,
      material: false,
      ...(row?.removed && { removed: row.removed }),
    });
  };
  for (const [sku, row] of renamed)
    if (!items.has(sku)) ledgerItem(sku, row.name);
  for (const { values: v } of entries(db, "expense"))
    if (v.sku && !items.has(v.sku)) ledgerItem(v.sku, (v.item ?? "").trim());
  for (const { values: v } of entries(db, "transfer"))
    if (v.sku && !items.has(v.sku)) ledgerItem(v.sku, v.itemName ?? "");
  return [...items.values()];
}
/** The name `sku` goes by now, else `typed` (a row with no SKU).
 *  ponytail: builds the catalogue per call; pass a Map around if a long ledger gets slow. */
export const skuName = (db: Database, sku: string | undefined, typed = "") =>
  (sku && skuCatalogue(db).find((item) => item.sku === sku)?.name) || typed;
/** The highest SKU of the catalogue as it stands: of the materials (a deleted one still holds
 *  its SKU; one deleted for good gave it back) and of the notes that name one
 *  (`stampedCodes`: a ledger item's, deleted notes too). With `saved`, also the one the
 *  Owner's last save knew of (`config.skuHigh`: a branch's copy holds no ledger item that
 *  never reached it); the Owner's save writes it without, so it falls when a code is freed. */
export function skuHigh(db: Database, saved = true) {
  const issued = [
    saved ? db.config.skuHigh : "",
    ...materialList(db).map((m) => m.sku),
    ...skuNames(db.config).keys(),
    ...stampedCodes(db),
  ];
  return skuText(Math.max(0, ...issued.map(skuNumber)));
}
/** The next SKU: one past the highest held now. The ones after it:
 *  `skuAfter`. */
export const nextSku = (db: Database) => skuAfter(skuHigh(db));
export const skuAfter = (sku: string) => skuText(skuNumber(sku) + 1);
/** The catalogue item a `transfer` of `name` moves: the one it already had (`kept`, an edit
 *  that kept the name, renamed since or not), else the one that goes by that name. */
export function skuItem(db: Database, name: string, kept: Values = {}) {
  const key = norm(name);
  const all = skuCatalogue(db);
  if (kept.sku && norm(kept.item) === key)
    return all.find((item) => item.sku === kept.sku);
  // A row deleted in Settings gave up its name: one named so since is that name's.
  return sortLive(all).find((item) => norm(item.name) === key);
}
/** `rows` with the ones deleted in Settings last. */
const sortLive = <T extends { removed?: string }>(rows: T[]) =>
  rows.toSorted((a, b) => Number(!!a.removed) - Number(!!b.removed));
/** The SKU an `expense` note of item `name` gets: the one it already had (`kept`, an edit that
 *  kept the name), the one of the item in the catalogue that goes by that name (a material
 *  included), or the next one (`isNew`). An `ingredient` (ประเภท วัตถุดิบ) gets the ING code
 *  of the ingredient of that name, or the next ING code (`mutate` adds it to the list first). */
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
      ? { sku: same.sku, isNew: false }
      : {
          sku: codeText("ING", lastCode(db, "ingredientList", "ING") + 1),
          isNew: true,
        };
  }
  if (kept.sku && norm(kept.item) === key)
    return { sku: kept.sku, isNew: false };
  const same = sortLive(skuCatalogue(db)).find(
    (item) => norm(item.name) === key,
  );
  return same
    ? { sku: same.sku, isNew: false }
    : { sku: nextSku(db), isNew: true };
}
/** Why the catalogue of `db` cannot stand, or "": every item has a name, and one added,
 *  renamed or restored since `before` does not take a name another item holds
 *  (`listNameError`). An ingredient is left out: 「รายการวัตถุดิบ」 checks its own names, and one
 *  retyped from an old expense shares its name with that expense's SKU. */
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
    return "รายการสินค้า (SKU): มีแถวที่ยังไม่ได้ใส่ชื่อ";
  const taken = listNameError(items, rows(before));
  return taken && `รายการสินค้า (SKU): ${taken}`;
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
      sku: v.sku ?? "",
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
    const sales = v.incomeType === "sales";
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
      itemType: incomeTypes[sales ? "sales" : "other"],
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
  /** Balance per place: "central" and every branch name. */
  at: Record<string, number>;
  /** Sent with "confirm" and not yet received. */
  inTransit: number;
};
/** The stock of every SKU that an expense of the shop project or a transfer ever moved, plus
 *  every Settings material and ingredient with a SKU: what came in less what went out, per
 *  place (`stockMoves`); a material's or an ingredient's figure at a branch is what its daily
 *  sheet leaves on `today`
 *  (`branchItem`). A balance may be negative. On a branch's copy only its own branch's figure is true:
 *  it holds nothing of the other places. */
export function stockLines(db: Database, today: string): StockLine[] {
  const names = new Map(skuCatalogue(db).map((item) => [item.sku, item.name]));
  const lines = new Map<string, StockLine>();
  const line = (sku: string, materialId = "") => {
    const made = lines.get(sku) ?? {
      sku,
      name: names.get(sku) ?? "",
      materialId,
      at: Object.fromEntries(places.map((place) => [place, 0])),
      inTransit: 0,
    };
    lines.set(sku, made);
    return made;
  };
  for (const m of [...materialList(db), ...ingredientList(db.config)])
    if (m.sku) line(m.sku, m.id);
  const { moves, transit } = stockMoves(db);
  // In date order, a day's set balance (`stockAdjust`) after its other moves: it holds.
  const order = (m: (typeof moves)[number]) =>
    `${m.date}${m.set ? 1 : 0}${m.at}`;
  for (const move of moves.sort((a, b) => order(a).localeCompare(order(b)))) {
    const at = line(move.sku).at;
    at[move.place] = move.set ? move.qty : (at[move.place] ?? 0) + move.qty;
  }
  for (const e of transit) line(e.values.sku).inTransit += Number(e.values.qty);
  for (const made of lines.values())
    if (made.materialId)
      for (const branch of branches)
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
