/** What a note says about itself in a row: its one-line summary, the muted line under it, its
 *  yellow tags and the amount at the right. Pure, per kind. */
import { addressText } from "@/lib/address";
import { fields, type Field } from "@/lib/forms";
import { dateLabel } from "@/lib/format";
import { Money, Quantity, Weight, kgUnit } from "@/lib/units";
import {
  dispatchLines,
  entries,
  entryBy,
  incomeStatuses,
  incomeTypes,
  ingredientList,
  isNoteKind,
  isProductKey,
  isUnlinkedDispatch,
  legacySale,
  logRows,
  saleTotal,
  pieces,
  productKey,
  soldItems,
  materialList,
  lineMeatType,
  lotLines,
  lotMeatType,
  meatTypeName,
  meatTypes,
  missingKeys,
  missingText,
  noBranch,
  orderLines,
  payCategories,
  placeLabel,
  foodivaPlace,
  skuUnit,
  poLines,
  receiptLines,
  receiptTotals,
  saleMoney,
  salesChannels,
  sheetItems,
  sheets,
  isItemCode,
  skuName,
  unpack,
  type Actor,
  type Database,
  type Entry,
  type LogRow,
  type EntryKind,
  type PoLine,
  type Values,
} from "@/lib/store";

/** Typed baht, as money. */
const money = (text = "") => Money.of(Number(text));
const join = (...parts: (string | false | undefined)[]) =>
  parts.filter(Boolean).join(" · ");

/** A lot by the number people call it: `PO-2026-0001`, `SO-2026-0001`. */
export const lotLabel = (db: Database, lotId: string) =>
  db.lots.find((lot) => lot.id === lotId)?.poId ?? lotId;

/** The kind of meat of a PO เนื้อ, a Lot รมควัน or a receipt with no Lot (`meatType`), by
 *  name: "" while 「รายการเนื้อ」 holds one kind, where there is nothing to tell apart. */
const meatLabel = (db: Database, meatType = "") =>
  meatTypes(db.config).length > 1 && meatType
    ? meatTypeName(db.config, meatType)
    : "";
/** An item by the name it goes by now and its code (`typed` alone when it has none). */
const itemText = (db: Database, sku = "", typed = "") =>
  isItemCode(db, sku) ? `${skuName(db, sku, typed)} (${sku})` : typed;
/** The code of a kind of meat. */
const meatCode = (db: Database, id = "") =>
  meatTypes(db.config).find((type) => type.id === id)?.code;
/** Names of kinds of meat (`meatLabel`), each once, joined. */
const meatLabels = (db: Database, ids: string[]) =>
  [...new Set(ids)]
    .map((id) => meatLabel(db, id))
    .filter(Boolean)
    .join(", ");
/** A lot's kinds of meat in stock, by name (`meatLabel`): each line's, joined. */
export const lotMeat = (db: Database, lotId: string) =>
  meatLabels(db, lotLines(db, lotId).map(lineMeatType));
/** The kg of a key over lines, added up, as text. */
const lineSum = (lines: Values[], key: string) =>
  Quantity.sum(lines.map((line) => Weight.of(Number(line[key])))).format();

/** `HH:mm` (Bangkok) of when an entry was jotted. */
export const timeOf = (at: string) =>
  new Date(at).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Bangkok",
  });

/** Day, month and time (Bangkok) of when an entry was jotted. */
export const jottedAt = (at: string) =>
  new Date(at).toLocaleString("th-TH", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Bangkok",
  });

/** Who jotted an entry, a branch with its name: "ผู้ดูแลสาขา ศาลาแดง". A sale from the old
 *  books with no branch says so. */
export const entryWho = (e: Entry) =>
  `${entryBy(e)}${e.role === "branch" ? ` ${e.branch || noBranch}` : ""}`;

/** A dispatch whose meat is not fully linked to live POs เนื้อ: what turns its PO รมควัน
 *  yellow (V2-LOT-03). */
export const isUnlinked = isUnlinkedDispatch;

/** "PO-2026-0001 500 กก., PO-2026-0002 500 กก." of a list of PO เนื้อ lines. */
export const linesText = (db: Database, lines: PoLine[]) =>
  lines
    .map((line) =>
      [lotLabel(db, line.poLotId), line.kg.isZero() ? "" : line.kg.format()]
        .filter(Boolean)
        .join(" "),
    )
    .join(", ");

/** "เนื้อวัวสไลด์ 35 กก. × ฿420.00, ถุงสุญญากาศ 2 แพ็ค" of a ใบรับสินค้า's lines. */
const receiptLinesText = (value: string) =>
  receiptLines(value)
    .map((line) =>
      [
        line.name,
        line.qty && Quantity.of(Number(line.qty), line.unit).format(),
        line.price && `× ${money(line.price).format()}`,
      ]
        .filter(Boolean)
        .join(" "),
    )
    .join(", ");

/** The form fields of an entry's kind, as `by` sees them; none for a retired kind. `kept`: the
 *  entry's values, which keep the field of a stopped product it holds. */
export const fieldsOf = (
  db: Database,
  kind: EntryKind,
  by: Actor,
  kept?: Values,
): Field[] => (isNoteKind(kind) ? fields(kind, db, by, undefined, kept) : []);

/** Values `mutate` adds itself: no form field carries their label. */
const addedLabels: Record<string, string> = {
  orderNumber: "เลขที่ PO รมควัน",
  estimatedCost: "ค่ารมโดยประมาณ (บาท)",
  transferNumber: "เลขที่ใบขนส่ง",
  receiptNumber: "เลขที่เอกสาร",
  quotationNumber: "เลขที่เอกสาร",
  taxInvoiceNumber: "เลขที่เอกสาร",
  subLot: "เลขที่รอบสโมค",
  lineId: "รายการเนื้อใน PO รมควัน",
  postSmokeKg: "น้ำหนักผลิตรวม (กก.)",
  packCount: "จำนวนกล่องรมควัน",
  sku: "SKU",
  // Its field left the forms with 「รายการสินค้า」; the notes saved with it still say it.
  chiliAddons: "น้ำพริกหลอดที่ขายแยก (หลอด)",
  [legacySale.key]: `${legacySale.name} (บาท)`,
};
export const addedKeys = Object.keys(addedLabels);
export const fieldLabel = (list: Field[], key: string) =>
  list.find((f) => f.key === key)?.label ?? addedLabels[key] ?? key;

/** A meat invoice's per-line terms (`lineTerms`), when no form field carries them (a form
 *  read with no lot, as an edit's diff reads it): its lines by number. */
const invoiceTerms: Field = {
  key: "lineTerms",
  label: "น้ำหนักและราคาตาม Invoice",
  type: "lineTerms",
};
/** "1. เนื้อ → เนื้อรมควัน: เนื้อ 10 กก. ราคา / กก. 900.00 บาท" per line of `lineTerms`, by
 *  the field's line labels (`options`) where it has them, else "รายการที่ N". */
function lineTermsText(db: Database, f: Field, value: string) {
  let terms: unknown = {};
  try {
    terms = JSON.parse(value);
  } catch {}
  if (!terms || typeof terms !== "object" || Array.isArray(terms)) return value;
  const columns: [string, string, string][] = [
    ["orderedKg", "เนื้อ", "กก."],
    ["wasteKg", "เนื้อรอรับ", "กก."],
    ["price", "ราคา / กก.", "บาท"],
  ];
  return Object.entries(terms as Record<string, Values>)
    .map(
      ([id, row]) =>
        `${f.options?.find((o) => o.value === id)?.label ?? `รายการที่ ${id.replace(/^L/, "")}`}: ${columns
          .filter(([key]) => row?.[key])
          .map(
            ([key, label, unit]) =>
              `${label} ${unit === "บาท" ? `${money(row[key]).digits()} บาท` : Weight.of(Number(row[key])).format()}`,
          )
          .join(" ")}`,
    )
    .join(", ");
}

/** A stored value as a person reads it: a choice by its name, a number with its unit. */
export function fieldText(
  db: Database,
  f: Field | undefined,
  value: string,
): string {
  if (!f) return value;
  if (f.key === "poLotId") return lotLabel(db, value);
  if (f.type === "poLines") return linesText(db, poLines(value));
  if (f.type === "receiptLines") return receiptLinesText(value);
  // Several files are saved one name a line (attachmentsOf).
  if (f.type === "file") return value.split("\n").filter(Boolean).join(", ");
  // A PO's lines: each line's columns as read, the lines joined.
  if (f.type === "orderLines") {
    let rows: unknown = [];
    try {
      rows = JSON.parse(value);
    } catch {}
    return (Array.isArray(rows) ? rows : [])
      .map((row: Values) =>
        (f.columns ?? [])
          .filter((col) => row[col.key])
          .map((col) => fieldText(db, col, row[col.key]))
          .join(" "),
      )
      .join(", ");
  }
  if (f.type === "lineTerms") return lineTermsText(db, f, value);
  if (f.key === "lineId") return `รายการที่ ${value.replace(/^L/, "")}`;
  if (f.type === "address") return addressText(value);
  // Not from `options`: a form offers only the categories of the account it is for.
  if (f.key === "category")
    return payCategories(db.config).find((c) => c.id === value)?.name ?? value;
  // Two fields of one key may each offer their own places.
  if (["warehouse", "from", "to"].includes(f.key))
    return placeLabel(db.config, value);
  if (f.type === "select")
    return f.options?.find((o) => o.value === value)?.label ?? value;
  if (f.type === "date") return dateLabel(value);
  if (f.type === "number" && Number.isFinite(Number(value)))
    return f.unit === "บาท"
      ? `${money(value).digits()} บาท`
      : Quantity.of(Number(value), f.unit).format({ signed: true });
  return value;
}

/** Before → after of an edit, as `[label, text]`: only the values it changed, and where it
 *  moved the entry (its date, its lot). */
export function editDiff(
  db: Database,
  change: Entry,
  by: Actor,
): [string, string][] {
  const values = change.values;
  const from = unpack("from.", values),
    to = unpack("to.", values);
  // An edit may hold only the keys it changed: a field's `when` can read an unchanged one.
  const list = fieldsOf(db, values.targetKind as EntryKind, by, {
    ...db.entries.find((e) => e.id === values.targetId)?.values,
    ...from,
    ...to,
  });
  // A form read with no lot has no lineTerms field: the invoice's terms still read.
  const fieldOf = (key: string) =>
    list.find((f) => f.key === key) ??
    (key === "lineTerms" ? invoiceTerms : undefined);
  const shown = (key: string, value = "") =>
    value ? fieldText(db, fieldOf(key), value) : "–";
  return [
    ...Object.keys(to)
      // Not the bookkeeping of the entry: its `missing` list, where a file is stored, its bytes.
      .filter(
        (key) =>
          key !== "missing" &&
          !key.endsWith("StorageKey") &&
          key !== "attachmentData" &&
          (from[key] ?? "") !== to[key] &&
          // An old ledger code names nothing: no row when neither side is an item's.
          (key !== "sku" ||
            isItemCode(db, from[key]) ||
            isItemCode(db, to[key])),
      )
      .map((key): [string, string] => [
        fieldOf(key)?.label ?? fieldLabel(list, key),
        `${shown(key, from[key])} → ${shown(key, to[key])}`,
      ]),
    ...(values.toDate
      ? [
          [
            "วันที่",
            `${dateLabel(values.fromDate)} → ${dateLabel(values.toDate)}`,
          ] as [string, string],
        ]
      : []),
    ...(values.toLotId
      ? [
          [
            "PO รมควัน",
            `${values.fromLotId ? lotLabel(db, values.fromLotId) : "–"} → ${lotLabel(db, values.toLotId)}`,
          ] as [string, string],
        ]
      : []),
  ];
}

/** The yellow tags of a row: a dispatch with no PO เนื้อ, and each core field left empty (of a
 *  sale a Manager reads, its products only: the money is not sent to it). */
export function noteTags(db: Database, e: Entry, by: Actor): string[] {
  const list = fieldsOf(db, e.kind, by, e.values);
  return [
    ...(isUnlinked(db, e) ? ["ยังไม่ได้เลือก PO เนื้อ"] : []),
    ...missingKeys(e.values, e.kind)
      .filter(
        (key) =>
          by.role !== "manager" || e.kind !== "sale" || isProductKey(key),
      )
      .map((key) => `${missingText}: ${fieldLabel(list, key)}`),
  ];
}

/** The muted line under a row: its PO or Lot number, and its branch unless a branch reads it
 *  (a branch's note with none: `noBranch`). */
export const noteSub = (db: Database, e: Entry, by: Actor) =>
  join(
    e.lotId && lotLabel(db, e.lotId),
    by.role !== "branch" &&
      (e.branch ? `สาขา${e.branch}` : e.role === "branch" && noBranch),
  );

/** One line of what was jotted, after the title. */
export function noteLine(db: Database, e: Entry): string {
  const v = e.values;
  const has = (key: string) => (v[key] ?? "") !== "";
  /** A quantity as typed, in its unit; signed, as a change may be below zero. */
  const n = (key: string, unit?: string) =>
    Quantity.of(Number(v[key]), unit).format({ signed: true });
  /** A sale's or a gift's count of each product: "12 กล่อง", by name once there are several. */
  const list = soldItems(db.config);
  const sold = list
    .filter((p) => has(productKey(p.id)))
    .map((p) =>
      list.length > 1
        ? `${p.name} ${n(productKey(p.id))}`
        : n(productKey(p.id), "กล่อง"),
    );
  // A round step: its dispatch round, by its transfer number.
  const dispatch = has("dispatchId")
    ? (entries(db, "dispatch").find((d) => d.id === v.dispatchId) ??
      logRows(db, { role: "owner" }).find((row) => row.note.id === v.dispatchId)
        ?.note)
    : undefined;
  const round =
    has("dispatchId") &&
    `รอบ ${dispatch?.values.transferNumber ?? "ที่ลบไปแล้ว"}`;
  switch (e.kind) {
    case "purchase": {
      // Several lines: their kinds joined, their kg added up.
      const lines = orderLines(v, "purchase");
      if (lines.length > 1)
        return join(
          v.supplier,
          meatLabels(
            db,
            lines.map((line) => line.meatType),
          ),
          `${lines.length} รายการ`,
          lineSum(lines, "orderedKg"),
          lines.some((line) => line.slicedKg) &&
            `สไลด์ ${lineSum(lines, "slicedKg")}`,
          lines.some((line) => line.wasteKg) &&
            `เนื้อรอรับ ${lineSum(lines, "wasteKg")}`,
        );
      return join(
        v.supplier,
        meatLabel(db, v.meatType),
        has("orderedKg") &&
          has("price") &&
          `${n("orderedKg", kgUnit)} × ${money(v.price).digits()} บาท`,
        has("slicedKg") && `สไลด์ ${n("slicedKg", kgUnit)}`,
        has("wasteKg") && `เนื้อรอรับ ${n("wasteKg", kgUnit)}`,
        // Saved before the meat invoice was its own note.
        has("invoiceNo") && `Invoice ${v.invoiceNo}`,
      );
    }
    case "meatInvoice":
      return join(
        has("invoiceNumber") && `Invoice ${v.invoiceNumber}`,
        has("orderedKg") && `เนื้อ ${n("orderedKg", kgUnit)}`,
        has("wasteKg") && `เนื้อรอรับ ${n("wasteKg", kgUnit)}`,
        has("price") && `${money(v.price).digits()} บาท / กก.`,
      );
    case "smokeOrder": {
      const lines = orderLines(v, "smokeOrder");
      const outputs = [
        ...new Set(lines.map((line) => line.outputMeatType).filter(Boolean)),
      ];
      return join(
        v.smoker,
        // Saved before lines: its own kind, none when it named none.
        meatLabels(
          db,
          v.items ? lines.map((line) => line.meatType) : [v.meatType ?? ""],
        ),
        outputs.length > 0 &&
          `ได้รับกลับ ${outputs.map((id) => meatTypeName(db.config, id)).join(", ")}`,
        has("serviceRate") && `${money(v.serviceRate).digits()} บาท / กก.`,
        has("estimatedCost") && `ประมาณ ${money(v.estimatedCost).format()}`,
        has("expectedFinishedDate") &&
          `คาดว่าเสร็จ ${dateLabel(v.expectedFinishedDate)}`,
      );
    }
    case "dispatch":
      return join(
        dispatchLines(v).length > 0 &&
          `เนื้อจาก ${linesText(db, dispatchLines(v))}`,
        v.plate,
      );
    case "central":
    case "smoked":
      return join(
        // The kind it put in stock (its round's line).
        dispatch &&
          e.lotId &&
          meatTypeName(
            db.config,
            lotMeatType(db, e.lotId, dispatch.values.lineId),
          ),
        round,
        has("boxes") && n("boxes", "กล่องรมควัน"),
        v.reason,
      );
    case "smokingInvoice":
      return join(has("invoiceNumber") && `Invoice ${v.invoiceNumber}`);
    case "goodsReceipt": {
      const { priced, total } = receiptTotals(receiptLines(v.items), v);
      return join(v.receiptNumber, v.vendor, priced && total.format());
    }
    case "quotation": {
      const { priced, total } = receiptTotals(receiptLines(v.items), v);
      return join(v.quotationNumber, v.customer, priced && total.format());
    }
    case "taxInvoice": {
      const money = receiptTotals(receiptLines(v.items), v);
      return join(
        v.taxInvoiceNumber,
        v.customer,
        money.priced && money.total.format(),
      );
    }
    case "pay": {
      const item = [...materialList(db), ...ingredientList(db.config)].find(
        (m) => m.id === v.item,
      );
      return join(
        payCategories(db.config).find((c) => c.id === v.category)?.name ??
          v.category,
        v.detail,
        v.employee,
        item &&
          `${item.name}${item.sku ? ` (${item.sku})` : ""}${
            has("qty") ? ` ${n("qty", item.unit)} เข้าสาขา${e.branch}` : ""
          }`,
        v.supplier,
        has("payer") && `จ่ายโดย ${v.payer}`,
        has("fullAmount") && `ชำระบางส่วน ${money(v.fullAmount).format()}`,
      );
    }
    case "reimburse":
      return join(has("payer") && `คืนให้ ${v.payer}`);
    case "income":
      return join(
        incomeTypes[v.incomeType === "sales" ? "sales" : "other"],
        salesChannels(db.config).find((c) => c.key === v.channel)?.name,
        v.item,
        has("customer") && `รับจาก ${v.customer}`,
        // รับแล้ว goes without saying: the amount at the right is in hand.
        v.status !== "paid" &&
          incomeStatuses[v.status as keyof typeof incomeStatuses],
      );
    case "expense":
      return join(
        v.itemType,
        // A catalogue item by the name it goes by now and its code; any other as typed.
        v.item && itemText(db, v.sku, v.item),
        v.vendor,
        v.reference,
      );
    case "transfer":
      return join(
        itemText(db, v.sku || meatCode(db, v.meatType), v.itemName),
        // Smoked meat goes by kg; a SKU by its own unit.
        has("qty") &&
          n(
            "qty",
            v.from === foodivaPlace || v.meatType ? kgUnit : skuUnit(db, v.sku),
          ),
        has("from") &&
          has("to") &&
          `${placeLabel(db.config, v.from)} → ${placeLabel(db.config, v.to)}`,
      );
    case "transferReceive": {
      const sent = entries(db, "transfer").find((t) => t.id === v.transferId);
      return join(
        sent &&
          itemText(
            db,
            sent.values.sku || meatCode(db, sent.values.meatType),
            sent.values.itemName,
          ),
        sent?.values.qty &&
          Quantity.of(
            Number(sent.values.qty),
            sent.values.from === foodivaPlace || sent.values.meatType
              ? kgUnit
              : skuUnit(db, sent.values.sku),
          ).format(),
      );
    }
    case "smoke":
      return join(has("wasteKg") && `Waste ${n("wasteKg", kgUnit)}`, v.note);
    case "packingList":
      return join(
        has("invoiceNo") && `Invoice ${v.invoiceNo}`,
        v.product,
        has("boxCount") && n("boxCount", "กล่อง"),
      );
    case "return":
      return join(
        round,
        has("shippingFee") && `ค่าขนส่ง ${money(v.shippingFee).format()}`,
        v.plate,
        v.driverName,
      );
    case "foodivaReturnReceive":
      return join(
        has("receivedBags") && n("receivedBags", "กล่องรมควัน"),
        v.reason,
      );
    case "ownerWasteReceive":
      return join(v.receiver, v.note);
    case "sale":
      return join(
        ...sold,
        has(legacySale.key) &&
          `${legacySale.name} ${money(v[legacySale.key]).format()}`,
        has("chiliAddons") && `น้ำพริก ${n("chiliAddons", "หลอด")}`,
        has("wasteKg") && `เนื้อเสีย ${n("wasteKg", kgUnit)}`,
        has("expense") && `ค่าใช้จ่ายสาขา ${money(v.expense).format()}`,
      );
    case "meatStock":
      return join(
        itemText(
          db,
          meatCode(db, v.meatType),
          meatTypeName(db.config, v.meatType),
        ),
        v.note,
      );
    case "stockAdjust":
      return join(
        itemText(db, v.sku, v.itemName || v.item),
        placeLabel(db.config, v.warehouse || "central"),
        has("qty") && `ตั้งยอด ${n("qty", skuUnit(db, v.sku))}`,
        v.note,
      );
    case "lotEdit":
      return join(v.fromPoId && `${v.fromPoId} → ${v.poId}`, v.reason);
    case "receive":
      return join(
        meatLabel(
          db,
          e.lotId ? lotMeatType(db, e.lotId, v.lineId) : v.meatType,
        ),
        v.reason,
        v.note,
      );
    case "influencerBox":
      return join(
        v.influencer,
        // The box alone is the figure at the right of the row (noteAmount).
        ...(list.length > 1 ? sold : []),
        has("chiliAddons") && `น้ำพริก ${n("chiliAddons", "หลอด")}`,
        has("shippingFee") && `ค่าส่ง ${money(v.shippingFee).format()}`,
      );
    /* A day's sheet: each row with a figure, in its unit. A sheet never named reads as both
     * (an item id is of one sheet only). An `opening` (retired 2026-10-14) is an old note's
     * starting figures. */
    case "daily":
    case "opening": {
      const rows = sheets
        .filter((sheet) => !v.sheet || v.sheet === sheet)
        .flatMap((sheet) => sheetItems(db, sheet))
        .map((item) => {
          const figure = (key: string, label: string) =>
            has(`${key}.${item.id}`) &&
            `${label} ${n(`${key}.${item.id}`, item.unit)}`;
          const reason = v[`reason.${item.id}`];
          const said = [
            figure("qty", "ตั้งต้น"),
            figure("received", "รับเพิ่ม"),
            figure("used", "ใช้ไป"),
            Number(v[`waste.${item.id}`]) > 0 &&
              `${figure("waste", "Waste")}${reason ? ` (${reason})` : ""}`,
          ].filter(Boolean);
          return said.length > 0 && `${item.name} ${said.join(" / ")}`;
        });
      return join(
        v.sheet === "meat" ? "Stock" : v.sheet === "materials" && "Inventory",
        ...rows,
        has("reporter") && `ผู้บันทึก ${v.reporter}`,
        v.note,
      );
    }
    case "stockItem":
      return join(v.name, has("unit") && `หน่วย ${v.unit}`);
    // Retired with the daily sheet (old entries still read).
    case "materials":
      return `${Object.keys(v).filter((key) => key.startsWith("count.") && has(key)).length} รายการ`;
    case "cmReceive":
      return join(round, v.reason, v.note);
    case "prepare":
    case "meatCount":
      return v.note ?? "";
    default:
      return "";
  }
}

/** The weight a kind's row shows at the right, by the value that holds it. */
const kgKey: Partial<Record<EntryKind, string>> = {
  dispatch: "dispatchKg",
  central: "centralKg",
  smoked: "smokedKg",
  cmReceive: "receivedKg",
  prepare: "preSmokeKg",
  smoke: "inputKg",
  packingList: "slicedNetKg",
  return: "returnKg",
  foodivaReturnReceive: "receivedKg",
  ownerWasteReceive: "receivedKg",
  receive: "kg",
  meatStock: "qty",
  meatCount: "kg",
};

/** The figure at the right of a row: a weight, boxes, or baht (`in` green with a plus, `out`
 *  red with a minus). Null when the value that makes it was not jotted. */
export function noteAmount(
  db: Database,
  e: Entry,
): { text: string; tone?: "in" | "out" } | null {
  const v = e.values;
  const has = (key: string) => (v[key] ?? "") !== "";
  // A PO: its lines added up (one line saved before lines: its top-level keys).
  if (e.kind === "purchase") {
    const lines = orderLines(v, "purchase");
    return lines.every((line) => line.orderedKg && line.price)
      ? {
          text: Money.of(
            lines.reduce(
              (a, line) => a + Number(line.orderedKg) * Number(line.price),
              0,
            ),
          ).format(),
        }
      : null;
  }
  if (e.kind === "smokeOrder") {
    const lines = orderLines(v, "smokeOrder");
    return lines.some((line) => line.rawKg)
      ? { text: lineSum(lines, "rawKg") }
      : null;
  }
  if (e.kind === "smokingInvoice" || e.kind === "meatInvoice")
    return has("netPayable") ? { text: money(v.netPayable).format() } : null;
  if (e.kind === "pay" || e.kind === "reimburse" || e.kind === "expense")
    return has("amount")
      ? { text: `−${money(v.amount).format()}`, tone: "out" }
      : null;
  if (e.kind === "income")
    return has("amount")
      ? { text: `+${money(v.amount).format()}`, tone: "in" }
      : null;
  if (e.kind === "sale")
    return has(legacySale.key) ||
      has(saleTotal.key) ||
      salesChannels(db.config).some((channel) => has(channel.key))
      ? { text: `+${saleMoney(db.config, e).sales.format()}`, tone: "in" }
      : null;
  if (e.kind === "influencerBox") {
    const list = soldItems(db.config);
    return list.some((p) => has(productKey(p.id)))
      ? { text: pieces(list, v).format() }
      : null;
  }
  const key = kgKey[e.kind];
  return key && has(key)
    ? // A correction of the central stock (`meatStock`) may be below zero.
      { text: Weight.of(Number(v[key])).format({ signed: true }) }
    : null;
}

/** What a row of the Daily Log or the bell says: an edit's changes, else the note's line. */
export const logDetail = (db: Database, row: LogRow, account: Actor) =>
  row.action === "edit"
    ? editDiff(db, row.entry, account)
        .map(([label, text]) => `${label}: ${text}`)
        .join(" · ")
    : noteLine(db, row.note);
