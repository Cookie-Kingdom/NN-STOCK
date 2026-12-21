/** The rows of the four printable documents (V2-DOC-01), as label and value pairs for
 *  `DocumentPrintButton`. The buyer block comes from Settings; a PO เนื้อ or PO รมควัน may
 *  override each line of it (V2-PO-03). */
import { addressText } from "@/lib/address";
import { attachmentsOf } from "@/lib/attachment-name";
import { dateLabel } from "@/lib/format";
import {
  dispatchLines,
  entries,
  meatTypes,
  meatItem,
  orderLines,
  type Database,
  type Entry,
  type Lot,
  suppliers,
  type Values,
} from "@/lib/store";
import { Money, Quantity, Weight } from "@/lib/units";
import { linesText } from "./noteText";

type DocumentRows = [string, string][];
/** What a document is built from: a saved entry, or a draft's date and values. */
type Note = Pick<Entry, "date" | "values">;

const kg = (value: string | Quantity = "") =>
  value
    ? (typeof value === "string" ? Weight.of(Number(value)) : value).format({
        fixed: true,
      })
    : "—";
const money = (value = "") => (value ? Money.of(Number(value)).format() : "—");

/** One row of a PO paper's table, its cells as shown: the item, its details (a grey label over
 *  each value) over its pack size, the kg, the price per kg and the amount. */
export type PaperLine = {
  name: string;
  details: [string, string][];
  pack: string;
  qty: string;
  price: string;
  amount: string;
};
/** The row of a PO's rows that carries its table: JSON `PaperLine[]` (`poPaperHtml` reads it). */
export const paperLinesKey = "รายการสินค้า";
/** The kg of a key over lines, added up; none when no line has it. */
const total = (lines: Values[], key: string) =>
  lines.some((line) => line[key])
    ? Quantity.sum(lines.map((line) => Weight.of(Number(line[key]))))
    : undefined;
const meatName = (db: Database, id: string) => {
  const row = meatTypes(db.config).find((type) => type.id === id);
  return row ? `${row.code} · ${row.name}` : id || "—";
};

/** The company block and logo: the head of every document. `own`: a PO's values, whose
 *  customerName, customerAddress, attention, phone and taxId win over Settings when typed. The
 *  ที่อยู่ is the address as stored (parts as JSON, or one line): the papers print it with
 *  `addressHtml`. */
export const company = (db: Database, own: Values = {}): DocumentRows => [
  ["ลูกค้า", own.customerName || db.config.companyName || "—"],
  [
    "ที่อยู่",
    // A blank address (or an old one of blank parts) prints Settings'.
    (addressText(own.customerAddress).trim() && own.customerAddress) ||
      db.config.companyAddress ||
      "—",
  ],
  ["Attention", own.attention || db.config.attention || "—"],
  ["โทร.", own.phone || db.config.companyPhone || "—"],
  ["Tax ID", own.taxId || db.config.taxId || "—"],
  // A storage key (`branding/…`), or a data URL saved before the move; the print button loads it.
  ["โลโก้", db.config.logoStorageKey || db.config.logoData || ""],
];

/** The seller block: `known` is the seller's contact and address as Settings holds them, if
 *  it holds that seller. */
const seller = (
  name: string,
  known?: { contact: string; address: string },
): DocumentRows => [
  ["Supplier", name || "—"],
  ["ผู้รับออเดอร์", known?.contact || "—"],
  ["ที่อยู่ผู้ให้บริการ", known?.address || "—"],
];
/** A name as matched: trimmed, case-insensitive. */
const norm = (name: string) => name.trim().toLowerCase();

/** PO ซื้อเนื้อ, from the PO's `purchase` note (saved, or a draft's values). */
export function purchaseOrderRows(db: Database, purchase: Note): DocumentRows {
  const v = purchase.values;
  const lines = orderLines(v, "purchase");
  // Saved before lines: printed as it always was.
  const legacy = !v.items;
  const priced = lines.every((line) => line.orderedKg && line.price);
  const amount = lines.reduce(
    (a, line) => a + Number(line.orderedKg) * Number(line.price),
    0,
  );
  const paper: PaperLine[] = lines.map((line) => ({
    name: [
      line.productName || (legacy ? "เนื้อวัว" : meatName(db, line.meatType)),
      line.productCode,
    ]
      .filter(Boolean)
      .join(" · "),
    details:
      !legacy && line.productName
        ? [["ชนิดเนื้อ", meatName(db, line.meatType)]]
        : [],
    pack: line.packSize || "—",
    qty: kg(line.orderedKg),
    price: money(line.price),
    amount:
      line.orderedKg && line.price
        ? Money.of(Number(line.orderedKg) * Number(line.price)).format()
        : "—",
  }));
  return [
    ...company(db, v),
    // Any seller of 「รายชื่อผู้ขาย」, a removed one too: an old PO still prints its own.
    ...seller(
      v.supplier ?? "",
      suppliers(db.config).find(
        (row) => norm(row.name) === norm(v.supplier ?? ""),
      ),
    ),
    ["วันที่ PO", purchase.date],
    // Line 1's, as before lines; the paper's table is `paperLinesKey`.
    ["สินค้า", paper[0].name],
    ["ขนาดบรรจุ", paper[0].pack],
    [paperLinesKey, JSON.stringify(paper)],
    // The whole PO: kg and amount added up; one price only while there is one line.
    ["จำนวน", kg(total(lines, "orderedKg"))],
    ["ราคา / กก.", lines.length === 1 ? paper[0].price : "—"],
    ["ยอดรวมก่อน VAT", priced ? Money.of(amount).format() : "—"],
    ["อ้างอิงผู้ขาย", v.reference || "—"],
    ["หมายเหตุ", v.note || "—"],
  ];
}

/** "N กล่องรับเข้า · X กก." of a Packing List, either part left out when it was not jotted. */
const packingSummary = (list: Entry | undefined) =>
  [
    list?.values.boxCount && `${list.values.boxCount} กล่องรับเข้า`,
    list?.values.slicedNetKg && kg(list.values.slicedNetKg),
  ]
    .filter(Boolean)
    .join(" · ");

/** The Smoking Service PO (PO รมควัน), from its `smokeOrder` note: the kg of smoking bought,
 *  the service rate and its estimate. The buyer, the smoker's contact and address, the item
 *  name and pack size are the note's when typed. `lot`: the PO รมควัน it opened (none for a
 *  draft). */
export function smokeOrderPrintRows(
  db: Database,
  lot: Lot | undefined,
  order: Note,
): DocumentRows {
  const v = order.values;
  const list = lot && entries(db, "packingList", lot.id).at(-1);
  const meat = (id: string) => meatName(db, id);
  const lines = orderLines(v, "smokeOrder");
  const pack =
    v.packSize ||
    (list?.values.boxCount ? `${list.values.boxCount} กล่องรับเข้า` : "—");
  const paper: PaperLine[] = lines.map((line, at) => ({
    name: v.productName || "บริการรมควันเนื้อ",
    details: [
      ["เนื้อที่ส่งไปรมควัน", meat(line.meatType || meatItem)],
      [
        "เนื้อที่จะได้รับกลับ",
        meat(line.outputMeatType || line.meatType || meatItem),
      ],
    ],
    // The PO's pack size, on its first line.
    pack: at ? "" : pack,
    qty: kg(line.rawKg),
    price: money(v.serviceRate),
    amount:
      lines.length === 1
        ? money(v.estimatedCost)
        : line.rawKg && v.serviceRate
          ? money(String(Number(line.rawKg) * Number(v.serviceRate)))
          : "—",
  }));
  return [
    ...company(db, v),
    // A blank address (or an old one of blank parts) prints "—".
    ...seller(v.smoker || "Chef House", {
      contact: v.smokerContact ?? "",
      address: addressText(v.smokerAddress).trim()
        ? (v.smokerAddress ?? "")
        : "",
    }),
    ["วันที่ PO", v.requestedSmokeDate || order.date],
    ["กำหนดเสร็จ", v.expectedFinishedDate || "—"],
    // The print's smoke layout reads this label for the PO รมควัน number.
    ["เลขที่การส่ง", lot?.poId || v.orderNumber || "—"],
    ["Packing List", packingSummary(list) || "—"],
    ["สินค้า", paper[0].name],
    // Line 1's kinds, as before lines; the paper's table is `paperLinesKey`.
    ["เนื้อที่ส่งไปรมควัน", paper[0].details[0][1]],
    ["เนื้อที่จะได้รับกลับ", paper[0].details[1][1]],
    ["ขนาดบรรจุ", pack],
    [paperLinesKey, JSON.stringify(paper)],
    ["จำนวน", kg(total(lines, "rawKg"))],
    ["ราคา / กก.", money(v.serviceRate)],
    ["ยอดรวมก่อน VAT", money(v.estimatedCost)],
    ["หมายเหตุ", v.instruction || "—"],
  ];
}

/** Packing List of a Lot, from one `packingList` note. */
export function packingListRows(
  db: Database,
  lot: Lot,
  list: Entry,
): DocumentRows {
  const v = list.values;
  return [
    ...company(db),
    ["วันที่", dateLabel(list.date)],
    ["PO รมควัน", lot.poId],
    ["เลข Invoice", v.invoiceNo || "—"],
    ["สินค้า", v.product || "—"],
    ["รหัสสินค้า", v.code || "—"],
    ["กล่องรับเข้า", v.boxCount ? `${v.boxCount} กล่อง` : "—"],
    ["น้ำหนักส่งรวม", kg(v.slicedNetKg)],
    ["Inv. Weight", kg(v.invWeightKg)],
    [
      "ไฟล์ Packing List",
      attachmentsOf(v)
        .map((file) => file.name)
        .join(", ") || "—",
    ],
    ["หมายเหตุ", v.note || "—"],
  ];
}

export const transportDocumentTitle = {
  dispatch: "ใบขนส่งเนื้อขาไป",
  return: "ใบขนส่งเนื้อขากลับ",
};

/** ใบขนส่ง of one truck: a `dispatch` (to the smoker, with every PO เนื้อ its meat is from
 *  and the kg of each) or a `return` note. */
export function transportDocumentRows(
  db: Database,
  lot: Lot,
  trip: Entry,
): DocumentRows {
  const v = trip.values;
  const out = trip.kind === "dispatch";
  const po: DocumentRows = out
    ? [["PO เนื้อ", linesText(db, dispatchLines(v)) || "—"]]
    : [];
  return [
    ...company(db),
    [
      "วันที่รถรับ",
      [dateLabel(trip.date), out ? v.pickupTime : v.returnTime]
        .filter(Boolean)
        .join(" · "),
    ],
    ["PO รมควัน", lot.poId],
    ...po,
    ["ต้นทาง", v.origin || "—"],
    ["ปลายทาง", v.destination || "—"],
    ["น้ำหนักส่ง", kg(out ? v.dispatchKg : v.returnKg)],
    ["ประเภทรถ", v.vehicleType || "—"],
    ["ทะเบียนรถ", v.plate || "—"],
    ["คนขับ", v.driverName || "—"],
    ["เบอร์ติดต่อ", v.driverPhone || "—"],
    ["หมายเหตุ", v.note || "—"],
  ];
}
