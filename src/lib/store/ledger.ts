/** The Accounting page's purchase ledger (V2-LED-01): every PO เนื้อ and PO รมควัน and every
 *  money-out line of Finance (V2-LED-18) as a row worked out from the log, plus the `expense`
 *  notes jotted by hand and, as money in, the `income` notes (V2-LED-19). Nothing here is
 *  stored. */
import { Money, Quantity, kgUnit } from "../units";
import { importedAccounting } from "./imported-accounting";
import {
  centralPlace,
  codeText,
  finishedType,
  incomeTypes,
  ingredientList,
  ingredientType,
  isFinishedItem,
  lastCode,
  meatTypes,
  payCategories,
  places,
  salesChannels,
  seed,
  shopProject,
  smokerOf,
  type Database,
  type Entry,
  type EntryKind,
  type Values,
} from "./model";
import {
  branchItem,
  byDateAt,
  entries,
  invoiceOf,
  liveEntries,
  orderLines,
  materialList,
  outflows,
  ownerOf,
  poTerms,
  purchaseLots,
  shipments,
  stockMoves,
  byMoveOrder,
  skuUnit,
  perLog,
} from "./derived";

/** The sources a note is jotted with: the `expense` and the `pay` forms offer the same ones. */
export const jotSources = {
  advance: "พนักงานสำรองจ่าย",
  transfer: "เงินโอน",
  credit: "บัตรเครดิต",
} as const;
export const ledgerSources = {
  po: "PO เนื้อ / รมควัน",
  ...jotSources,
} as const;
export type LedgerSource = keyof typeof ledgerSources;
export const ledgerPurposes = {
  company: "บริษัทส่วนกลาง",
  project: "โปรเจกต์",
} as const;
export const ledgerStatuses = {
  pending: "รอจ่าย",
  paid: "จ่ายแล้ว",
  cancelled: "ยกเลิก",
} as const;
export type LedgerStatus = keyof typeof ledgerStatuses;
/** What a sales receipt (`income`) is made of, by the keys of its values, as the accountant
 *  reads it. */
export const salesParts = {
  beforeVat: "ยอดก่อน VAT",
  vat: "ยอด VAT",
  gp: "ค่า GP",
} as const;
/** Whether the paper of money paid out (ใบเสร็จ / ใบกำกับภาษี) is in hand, as the accountant
 *  asks (`docs` of a note). */
export const documentStates = {
  received: "ได้เอกสาร",
  pending: "ยังไม่ได้เอกสาร",
} as const;
export type DocumentState = keyof typeof documentStates;
/** The one picked; a note saved before there was one has its document when it has a file or a
 *  link (a sale's file proves the sale, not its expense). */
export const documentState = (kind: EntryKind, v: Values): DocumentState =>
  v.docs in documentStates
    ? (v.docs as DocumentState)
    : kind !== "sale" && (v.attachment || v.link)
      ? "received"
      : "pending";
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
/** The suggested types: those four, the finished goods, then every other pay category Settings holds now (one
 *  deleted there is left out). */
export const ledgerTypes = (db: Pick<Database, "config">) => [
  ...Object.values(categoryTypes),
  finishedType,
  ...payCategories(db.config)
    .filter((c) => !c.removed && !categoryTypes[c.id])
    .map((c) => c.name),
];
/** `ledgerTypes` of the seed. */
const defaultLedgerTypes = ledgerTypes(seed);
export { shopProject };

export type LedgerRow = {
  /** The PO's lot id, else the id of the entry the row is of (an `expense`, a Finance line). */
  id: string;
  date: string;
  at: string;
  /** Where the row is from: a PO, a money-out line of Finance (view only, V2-LED-18), or an
   *  `expense` or `income` note jotted by hand. */
  origin: "po" | "finance" | "manual";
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
  /** A Finance row of a `pay` note: that note (its attached file; the row stays view only). */
  payNote?: Entry;
  /** A PO row: the `pay` notes whose money it took, oldest first (their receipts). */
  payNotes?: Entry[];
  reference: string;
  itemType: string;
  /** The name a catalogue item goes by now (`skuCatalogue`), else the one typed. */
  item: string;
  sku: string;
  detail: string;
  vendor: string;
  /** Whose money it is (`ownerOf`), whatever an `expense` was jotted for; `project` "" is the
   *  company's. */
  purpose: keyof typeof ledgerPurposes;
  /** An imported blank is distinct from the native project/company calculation scope. */
  purposeLabel?: string;
  project: string;
  qty: Quantity | null;
  unit: string;
  /** What the PO holds the budget for; null on a hand-jotted row. */
  poAmount: Money | null;
  /** `poAmount` in baht before rounding (kg × price): POs are added up from it, so that a
   *  total is rounded once. */
  poExact?: number | null;
  paid: Money | null;
  status: LedgerStatus;
  /** The status as the table names it: `ledgerStatuses` out, `incomeStatuses` in. */
  statusLabel: string;
  /** The money-out notes the row is of, whose document it waits for: none on money in, a
   *  cancelled row or a PO not paid yet. */
  spent: Entry[];
  /** Received once every note of `spent` has its document; null with none. */
  documents: DocumentState | null;
};

const numberOr = (v: Values, key: string) =>
  (v[key] ?? "") === "" ? null : Number(v[key]);
const moneyOr = (v: Values, key: string) => {
  const typed = numberOr(v, key);
  return typed === null ? null : Money.of(typed);
};
const qtyOr = (v: Values, key: string, unit = "") => {
  const typed = numberOr(v, key);
  return typed === null ? null : Quantity.of(typed, unit);
};
/** The typed kg of `key` over a PO's lines, added up; null when no line has one. */
const linesKg = (lines: Values[], key: string) => {
  const typed = lines.flatMap((line) => qtyOr(line, key, kgUnit) ?? []);
  return typed.length ? Quantity.sum(typed) : null;
};
/** An item name as matched: trimmed, case-insensitive. */
const norm = (name = "") => name.trim().toLowerCase();

/** Every item with a code and the name it goes by: the materials (MAT-, named in Settings),
 *  then the ingredients (`ingredient`, under their ING code; named in Settings too). An item
 *  typed on an expense or a transfer that is neither has no code (a code an old note still
 *  carries names nothing here). */
export function skuCatalogue(db: Database) {
  const items = new Map<
    string,
    {
      sku: string;
      name: string;
      material: boolean;
      ingredient?: true;
      /** An `ingredient` that is a finished good (PD-). */
      finished?: true;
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
        ...(isFinishedItem(i.id) && { finished: true }),
        ...(i.removed && { removed: i.removed }),
      });
  return [...items.values()];
}
/** Whether `sku` names an item now: a material's, an ingredient's or a meat's code. A code an
 *  old ledger item still carries names nothing, and is shown nowhere. */
export const isItemCode = (db: Database, sku = "") =>
  !!sku &&
  (skuCatalogue(db).some((item) => item.sku === sku) ||
    meatTypes(db.config).some((type) => type.code === sku));
/** The name `sku` goes by now, else `typed` (a row with no SKU).
 *  ponytail: builds the catalogue per call; pass a Map around if a long ledger gets slow. */
export const skuName = (db: Database, sku: string | undefined, typed = "") =>
  (sku && skuCatalogue(db).find((item) => item.sku === sku)?.name) || typed;
/** Whether what is bought as `itemType` is a row of `ingredientList`. */
export const isListedType = (itemType = "") =>
  itemType === ingredientType || itemType === finishedType;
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
/** The code an `expense` note of item `name` gets: the one it already had (`kept`, an edit that
 *  kept the name of a catalogue item renamed since), else the one of the item in the catalogue
 *  that goes by that name (a material included), else none: a ledger item has no code. One bought as an
 *  ingredient or a finished good (`isListedType`) gets the code of the row of that name, or the
 *  next ING or PD code (`mutate` adds it to the list first). */
export function skuFor(
  db: Database,
  name: string,
  kept: Values = {},
  itemType = "",
) {
  const key = norm(name);
  if (!key) return { sku: "", isNew: false };
  if (isListedType(itemType)) {
    const same = sortLive(ingredientList(db.config)).find(
      (i) => norm(i.name) === key,
    );
    return same
      ? { sku: same.sku, isNew: false }
      : {
          sku: codeText(
            itemType === finishedType ? "PD" : "ING",
            lastCode(
              db,
              "ingredientList",
              itemType === finishedType ? "PD" : "ING",
            ) + 1,
          ),
          isNew: true,
        };
  }
  const all = skuCatalogue(db);
  if (
    kept.sku &&
    norm(kept.item) === key &&
    all.some((item) => item.sku === kept.sku)
  )
    return { sku: kept.sku, isNew: false };
  const same = sortLive(all).find((item) => norm(item.name) === key);
  return { sku: same?.sku ?? "", isNew: false };
}
/** Every value typed under a `kind.key`, once each, worked out once per log (perLog). */
const typedUnder = perLog(() => new Map<string, string[]>());
/** `first`, then every value typed under `key` on a note of `kind`, once each. */
export const ledgerChoices = (
  db: Database,
  key: string,
  first: string[] = [],
  kind: "expense" | "income" = "expense",
) => {
  const memo = typedUnder(db);
  const id = `${kind}.${key}`;
  if (!memo.has(id))
    memo.set(id, [
      ...new Set(
        entries(db, kind)
          .map((e) => e.values[key]?.trim())
          .filter(Boolean),
      ),
    ]);
  return [...new Set([...first, ...memo.get(id)!])];
};

/** A hand-jotted row's status, money out or in: the one picked, else paid once an amount is
 *  typed. */
const expenseStatus = (v: Values): LedgerStatus =>
  v.status in ledgerStatuses
    ? (v.status as LedgerStatus)
    : v.amount
      ? "paid"
      : "pending";

/** Every row of the ledger, newest first. Worked out once per log (perLog): read the rows,
 *  never change them. */
export const ledgerRows = perLog(workLedgerRows);
function workLedgerRows(db: Database): LedgerRow[] {
  const rows: (Omit<LedgerRow, "statusLabel" | "spent" | "documents"> & {
    spent?: Entry[];
  })[] = [];
  const po = (
    lotId: string,
    e: Entry,
    reference: string,
    item: string,
    detail: string,
    vendor: string,
    qty: Quantity | null,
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
    // The meat and the smoking are the company's cost (`ownerOf`).
    purpose: "company",
    project: "",
    qty,
    unit: kgUnit,
    poAmount: amount === null ? null : Money.of(amount),
    poExact: amount,
    paid: Money.zero,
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
    const lines = orderLines(v, "purchase");
    // The meat invoice once it has a net payable (what supplierBalances bills), else
    // Σ line kg × price (the invoice's where typed: poTerms) once every line has both.
    const amount = invoice?.netPayable
      ? Number(invoice.netPayable)
      : terms.priced
        ? terms.meatKg.value * terms.price
        : null;

    const joined = (texts: string[]) =>
      [...new Set(texts.filter(Boolean))].join(", ");
    rows.push(
      po(
        lot.id,
        e,
        lot.poId,
        joined(lines.map((line) => line.productName || "เนื้อ")),
        joined(
          lines.map((line) =>
            [line.packSize, line.productCode].filter(Boolean).join(" · "),
          ),
        ),
        v.supplier,
        linesKg(lines, "orderedKg"),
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
    // The smoking invoice once there is one, else the estimate (kg × rate).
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
        smokerOf(v),
        linesKg(orderLines(v, "smokeOrder"), "rawKg"),
        amount,
        "PO รมควัน",
      ),
    );
  }
  /* A `pay` note names a supplier, not a PO: a supplier's payments, oldest first, fill its
   * POs oldest first, each up to its amount. Only the POs dated up to the payment: money
   * paid before a PO was made is not that PO's. What the POs did not take of a payment, and
   * every other money-out line of Finance (`outflows`), is a row of its own, so the rows'
   * ยอดจ่ายจริง add up to the money out, none of it twice (V2-LED-18). */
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
    if (pay && v.supplier)
      for (const row of pos) {
        if (norm(row.vendor) !== norm(v.supplier) || row.date > e.date)
          continue;
        const paid = row.paid ?? Money.zero;
        const owed = (row.poAmount ?? Money.zero).minus(paid);
        const part = owed.lt(left) ? owed : left;
        if (!part.isPositive()) continue;
        row.paid = paid.plus(part);
        left = left.minus(part);
        (row.payNotes ??= []).push(e);
      }
    if (left.isZero()) continue;
    const category = categories.get(o.category) ?? o.category;
    // A `pay` note with no source (an old one), a sale's expense, a shipping fee: เงินโอน.
    const source =
      pay && v.source in jotSources
        ? (v.source as keyof typeof jotSources)
        : "transfer";
    rows.push({
      id: e.id,
      date: e.date,
      at: e.at,
      origin: "finance",
      direction: "out",
      source,
      sourceLabel: jotSources[source],
      payNote: pay ? e : undefined,
      spent: [e],
      reference: "",
      itemType: categoryTypes[o.category] ?? category,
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
        left.lt(o.amount) &&
          `ส่วนที่ PO ไม่ได้ตัด จากยอดจ่าย ${o.amount.digits()} บาท`,
      ]
        .filter(Boolean)
        .join(" · "),
      vendor: v.supplier ?? "",
      purpose: o.project ? "project" : "company",
      project: o.project,
      qty: pay ? qtyOr(v, "qty") : null,
      unit: "",
      poAmount: null,
      paid: left,
      status: "paid",
    });
  }
  for (const row of pos)
    row.status =
      row.poAmount?.isPositive() && !row.poAmount.gt(row.paid ?? Money.zero)
        ? "paid"
        : "pending";
  const names = new Map(skuCatalogue(db).map((item) => [item.sku, item.name]));
  for (const e of entries(db, "expense")) {
    const v = e.values;
    const project = ownerOf(db, e);
    // One for a project it does not name stays a project's, the name still to be filled in.
    const unnamed = v.purpose === "project" && !(v.project ?? "").trim();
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
      // A code an old ledger item still carries names nothing: the row shows none.
      sku: names.has(v.sku) ? v.sku : "",
      detail: v.detail ?? "",
      vendor: v.vendor ?? "",
      purpose: project || unnamed ? "project" : "company",
      project,
      qty: qtyOr(v, "qty"),
      unit: "",
      poAmount: null,
      paid: moneyOr(v, "amount"),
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
      itemType: sales ? "ค่าขาย (หลังหัก GP)" : incomeTypes.other,
      // A sales receipt with no item goes by its channel.
      item: v.item || (sales && channels.get(v.channel)) || "",
      sku: "",
      detail: v.detail ?? "",
      vendor: v.customer ?? "",
      purpose: v.purpose === "project" ? "project" : "company",
      project: v.purpose === "project" ? (v.project ?? "") : "",
      qty: null,
      unit: "",
      poAmount: null,
      paid: moneyOr(v, "amount"),
      status: expenseStatus(v),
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
      const spent =
        row.direction === "in" || row.status === "cancelled"
          ? []
          : (row.spent ?? row.payNotes ?? (row.entry ? [row.entry] : []));
      return {
        ...row,
        spent,
        documents: !spent.length
          ? null
          : spent.every((e) => documentState(e.kind, e.values) === "received")
            ? "received"
            : "pending",
        ...(row.entry?.values.importedAccounting && {
          item: row.entry.values.item ?? "",
        }),
        ...original,
        // The label of the project it was jotted for, not of the company whose cost it is.
        ...(row.purpose === "company" &&
          row.entry?.values.purpose === "project" && {
            purposeLabel: undefined,
          }),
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
  qty: Quantity | null;
  /** What was paid for it so far. */
  paid: Money;
  times: number;
};

/** Packaging bought (Inventory), all of it or with `project` its own cost only (`ownerOf`, ""
 *  the company's): the hand-jotted rows of the ledger (no PO
 *  row, no Finance row, no money in), a row
 *  per item (its SKU), in a group per ประเภทสินค้า, the suggested types first. A cancelled
 *  row is left out; the PO rows are the meat, which is on the Stock page.
 *  ponytail: what was bought, not what is left: nothing takes an item out again (used up,
 *  sold, broken). Needs a note of its own when the shop wants a balance. */
export function projectAssets(db: Database, project?: string) {
  const groups = new Map<string, Map<string, ProjectAsset>>(
    defaultLedgerTypes.map((type) => [type, new Map()]),
  );
  // Newest first: the first row of an item is its latest purchase.
  for (const row of ledgerRows(db)) {
    if (row.origin !== "manual" || row.direction === "in") continue;
    if (row.status === "cancelled") continue;
    if (project !== undefined && row.project !== project) continue;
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
      paid: Money.zero,
      times: 0,
    };
    items.set(key, asset);
    if (row.qty) asset.qty = asset.qty?.plus(row.qty) ?? row.qty;
    if (row.paid) asset.paid = asset.paid.plus(row.paid);
    asset.times += 1;
  }
  return [...groups]
    .filter(([, items]) => items.size)
    .map(([type, items]) => ({ type, rows: [...items.values()] }));
}

type StockLine = {
  sku: string;
  name: string;
  /** The Settings material's or ingredient's id when the SKU is one, else "". */
  materialId: string;
  /** Balance per place (`places`). */
  at: Record<string, Quantity>;
};
/** The stock of every SKU that an expense or a transfer ever moved, plus
 *  every Settings material and ingredient with a SKU: what came in less what went out, per
 *  place (`stockMoves`); a material's or an ingredient's figure anywhere but คลังกลาง is what its daily
 *  sheet leaves on `today`
 *  (`branchItem`). A balance may be negative. On a branch's copy only its own branch's figure is true:
 *  it holds nothing of the other places. */
export function stockLines(db: Database, today: string): StockLine[] {
  const names = new Map(skuCatalogue(db).map((item) => [item.sku, item.name]));
  const all = places(db.config);
  const lines = new Map<string, StockLine>();
  const line = (sku: string, materialId = "") => {
    const held = lines.get(sku);
    if (held) return held;
    const zero = Quantity.zero(skuUnit(db, sku));
    const made: StockLine = {
      sku,
      name: names.get(sku) ?? "",
      materialId,
      at: Object.fromEntries(all.map((place) => [place, zero])),
    };
    lines.set(sku, made);
    return made;
  };
  for (const m of [...materialList(db), ...ingredientList(db.config)])
    if (m.sku) line(m.sku, m.id);
  // A code an old ledger item still carries names nothing: no line of it.
  const moves = stockMoves(db).filter((move) => isItemCode(db, move.sku));
  // In date order, a day's set balance (`stockAdjust`) after its other moves: it holds.
  for (const move of moves.sort(byMoveOrder)) {
    const { at } = line(move.sku);
    // From a zero of the item's unit, which a move does not know.
    const before = at[move.place] ?? Quantity.zero(skuUnit(db, move.sku));
    at[move.place] = before.plus(move.set ? move.qty.minus(before) : move.qty);
  }
  for (const made of lines.values())
    if (made.materialId)
      for (const place of all)
        if (place !== centralPlace)
          made.at[place] = branchItem(
            db,
            place,
            made.materialId,
            today,
          ).remaining;
  return [...lines.values()];
}

/** The Accounting page's figures, from the rows: how many POs still wait for payment and what
 *  they still hold the budget for. Money in and out per month is `cashBetween`. */
export function ledgerSummary(rows: LedgerRow[]) {
  const waiting = rows.filter(
    (row) => row.origin === "po" && row.status === "pending",
  );
  return {
    // A partly paid PO holds only what is still owed.
    reserved: Money.of(
      waiting.reduce(
        (a, row) => a + Math.max(0, (row.poExact ?? 0) - (row.paid?.baht ?? 0)),
        0,
      ),
    ),
    waiting: waiting.length,
  };
}
