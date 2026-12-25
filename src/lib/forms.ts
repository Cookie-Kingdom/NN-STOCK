/** The fields of every note form. `mutate` validates a save with one pass over the same list,
 *  so this file imports the store's parts, never `./store` itself. */
import {
  branchCategories,
  branches,
  centralPlace,
  incomeTypes,
  ingredientList,
  ingredientType,
  finishedType,
  live,
  meatItem,
  meatTypeName,
  rawMeatTypes,
  cookedMeatTypes,
  meatTypes,
  payCategories,
  payrollCategory,
  placeLabel,
  places,
  productKey,
  soldItems,
  projects,
  salesChannels,
  saleTotal,
  sheets,
  seed,
  shopProject,
  stockCategories,
  type Actor,
  type Database,
  type NoteKind,
  type Product,
  type Remembered,
  type Sheet,
  type Values,
} from "./store/model";
import { addressText } from "./address";
import { dateLabel } from "./format";
import { Money, Quantity, Weight } from "./units";
import {
  advances,
  defaultVendor,
  entries,
  lotLines,
  materialList,
  oldCentral,
  orderLines,
  poInfo,
  purchaseLots,
  sheetItems,
  type OrderKind,
  type OrderLine,
  perLog,
  rememberedNames,
  rememberedParts,
} from "./store/derived";
import {
  ledgerTypes,
  ledgerChoices,
  skuCatalogue,
  skuName,
  ledgerPurposes,
  jotSources,
  ledgerStatuses,
  incomeStatuses,
} from "./store/ledger";
export type Field = {
  key: string;
  label: string;
  unit?: string;
  hint?: string;
  type?:
    | "number"
    | "text"
    | "tel"
    | "date"
    | "time"
    | "textarea"
    | "select"
    | "file"
    /* PO เนื้อ lines: a JSON list `[{ poLotId, kg }]` (`poLines()` reads it), the POs to pick
     * from in `options`. A PO is picked once; its kg is a number or "" (not typed yet). */
    | "poLines"
    /* A ใบรับสินค้า's item lines: a JSON list `[{ name, unit, qty, price }]` (`receiptLines()`
     * reads it); qty and price a number or "". Its dialog (GoodsReceiptDialog) edits it. */
    | "receiptLines"
    /* A PO's lines (`items`): a JSON list `[{ id, ...orderLineKeys }]` (`orderLines()` reads it),
     * one row per line, each of `columns`. A new row has no id: mutate gives it one. */
    | "orderLines"
    /* A meat invoice's own kg and price per line of its PO (`lineTerms`): JSON `{ [lineId]:
     * { ...columns } }`, one row per `options` line (value its id); blank keeps the PO's. */
    | "lineTerms"
    /* A Thai address typed in one box (AddressFields), newlines kept; one saved in parts
     * (JSON `{ house, moo, … }`, 2026-12-11 to 12-16) is read by `lib/address.ts`. */
    | "address";
  /** A select's choices (a `poLines` field's POs: one per PO line, `line` its id; a
   *  `lineTerms` field's lines); on a text field, suggestions (a `<datalist>`). */
  options?: {
    value: string;
    label: string;
    line?: string;
    groups?: string[];
  }[];
  /** The key of the field whose value narrows `options` to those whose `groups` hold it
   *  (`fieldOptions`); empty, all of them. */
  filterBy?: string;
  /** The fields of each row of an `orderLines` / `lineTerms` field. */
  columns?: Field[];
  /** A text field that takes only one of its `options` (searched, not added to). */
  strict?: boolean;
  /** A text field whose `options` are the names remembered of this group (`rememberedNames`):
   *  found only by typing, each one the user may take out of the list. */
  history?: Remembered;
  /** A select over a list that grows: searched by typing. */
  search?: boolean;
  /** Left empty it is saved, listed in `values.missing` and shown yellow. */
  core?: boolean;
  /** Rendered in the form's last section, always open. */
  more?: boolean;
  /** The titled form section it sits in, in the order the fields name them; set on a form
   *  laid out as its paper (PO เนื้อ / PO รมควัน). Unset: the usual sections. */
  section?: string;
  integer?: boolean;
  signed?: boolean;
  accept?: string;
  /** Never shown, but saved: the web fills it in. */
  hidden?: boolean;
  /** Hidden, and not saved, when false. */
  when?: (values: Values) => boolean;
};
const text = (key: string, label: string, extra?: Partial<Field>): Field => ({
  key,
  label,
  ...extra,
});
const number = (
  key: string,
  label: string,
  unit?: string,
  extra?: Partial<Field>,
): Field => ({ key, label, unit, type: "number", ...extra });
const count = (
  key: string,
  label: string,
  unit?: string,
  extra?: Partial<Field>,
): Field => number(key, label, unit, { integer: true, ...extra });
const time = (key: string, label: string): Field => ({
  key,
  label,
  type: "time",
});
const date = (key: string, label: string): Field => ({
  key,
  label,
  type: "date",
});
const file = (label: string): Field => ({
  key: "attachment",
  label,
  type: "file",
  accept: ".pdf,.png,.jpg,.jpeg,.webp,.heic,.heif",
});
const core = (field: Field): Field => ({ ...field, core: true });
const more = (...fields: Field[]): Field[] =>
  fields.map((field) => ({ ...field, more: true }));
/** Fields under one titled section of a form laid out as its paper (`Field.section`). */
const inSection = (section: string, ...fields: (Field | Field[])[]): Field[] =>
  fields.flat().map((field) => ({ ...field, section }));
/** One count field per product or finished good (`soldItems`) still on sale, in list order; only the first
 *  is core. A stopped product (หยุดขาย) or one deleted in Settings has one only on a note that
 *  holds a count of it (`kept`). The sale form lays them out as rows, a product picked per row (the composer), and
 *  a sale lacks its products only when none has a count (`mutate`). */
const productFields = (db: Database, kept: Values): Field[] => {
  const list = soldItems(db.config);
  const offered = (product: Product) => !product.off && !product.removed;
  const first = list.find(offered);
  return list
    .filter((product) => offered(product) || kept[productKey(product.id)])
    .map((product) =>
      count(productKey(product.id), product.name, product.unit, {
        core: product === first,
      }),
    );
};
const packagingType = "วัสดุบรรจุภัณฑ์";
/** The catalogue's items as the choices of an `item` field: one deleted in Settings only on a
 *  note of it. */
const skuOptions = (db: Database, kept: Values) =>
  skuCatalogue(db)
    .filter((item) => !item.removed || item.sku === kept.sku)
    .map((item) => ({
      value: item.name,
      label: item.sku,
      // The ประเภทสินค้า its list is bought as (AddItemDialog's lists).
      groups: [
        item.finished
          ? finishedType
          : item.ingredient
            ? ingredientType
            : packagingType,
      ],
    }));
/** The cooked kinds of meat a `transfer` may move, picked in its รายการ beside the goods: `label`
 *  is the name it is picked by, with its code when a good goes by the same name. */
const meatChoices = (db: Database, kept: Values = {}) => {
  const goods = new Set(
    skuCatalogue(db).map((item) => item.name.trim().toLowerCase()),
  );
  return meatTypes(db.config)
    .filter(
      (type) =>
        type.id === kept.meatType || (type.stage === "cooked" && !type.removed),
    )
    .map(({ id, code, name }) => ({
      value: id,
      label: goods.has(name.trim().toLowerCase()) ? `${name} (${code})` : name,
      code,
    }));
};
/** The รายการ a saved expense or transfer opens under: the name it goes by now. */
export const openedItem = (db: Database, v: Values) =>
  (v.meatType &&
    meatChoices(db, v).find((type) => type.value === v.meatType)?.label) ||
  skuName(db, v.sku, v.item);
/** Each item name typed on an expense with the ประเภทสินค้า it was saved with, once per log. */
const expenseItemTypes = perLog((db: Database) => {
  const typesOf = new Map<string, string[]>();
  for (const e of entries(db, "expense")) {
    const name = e.values.item?.trim();
    const type = e.values.itemType?.trim();
    if (name && type) typesOf.set(name, [...(typesOf.get(name) ?? []), type]);
  }
  return typesOf;
});
/** An expense's `item` choices: the catalogue's (`skuOptions`), every kind of meat of
 *  「รายการเนื้อ」 (raw RM- and cooked CM-, under the meat pay category's type; one deleted only
 *  on a note of it; no code is stamped, so it stays money out only), then every name typed on
 *  an expense before that none of them goes by, with no code (a ledger item has none), each in
 *  the ประเภทสินค้า it was saved with. */
const itemOptions = (db: Database, kept: Values) => {
  const meatType =
    payCategories(db.config).find((c) => c.id === "meat")?.name ?? "เนื้อ";
  const coded = [
    ...skuOptions(db, kept),
    ...meatTypes(db.config)
      .filter((m) => !m.removed || m.name === kept.item)
      .map((m) => ({ value: m.name, label: m.code, groups: [meatType] })),
  ];
  const named = new Set(coded.map((o) => o.value.trim().toLowerCase()));
  const typesOf = expenseItemTypes(db);
  return [
    ...coded,
    ...choices(
      ledgerChoices(db, "item").filter(
        (name) => !named.has(name.toLowerCase()),
      ),
    ).map((o) => ({ ...o, groups: typesOf.get(o.value) ?? [] })),
  ];
};
/** A field's `options`, narrowed by its `filterBy` field's value (trimmed, any case). */
export const fieldOptions = (f: Field, values: Values) => {
  const by = f.filterBy && values[f.filterBy]?.trim().toLowerCase();
  return (f.options ?? []).filter(
    (o) => !by || o.groups?.some((g) => g.trim().toLowerCase() === by),
  );
};
/** `values` once its `key` has changed: each field of `list` narrowed by it (`filterBy`) is
 *  emptied when it holds one of its options that the new value no longer offers. A typed
 *  name none of its options goes by stays. `was`: what `key` held before. */
export const dropFiltered = (
  list: Field[],
  values: Values,
  key: string,
  was = "",
) => {
  const next = { ...values };
  for (const f of list) {
    const has = (o: { value: string }) => o.value === next[f.key];
    if (
      f.filterBy === key &&
      f.options?.some(has) &&
      !fieldOptions(f, next).some(has)
    )
      next[f.key] = "";
  }
  // A transfer's รายการ is a kind of meat or a good: the kind it names, else none.
  const meat = list.find((f) => f.key === "meatType" && f.hidden);
  if (meat && (key === "item" || key === "itemType"))
    next.meatType =
      meat.options?.find((o) => o.label === next.item)?.value ?? "";
  // A transfer's two places are never the same: picking the other one swaps them.
  const other = { from: "to", to: "from" }[key];
  if (
    other &&
    next[key] &&
    next[key] === next[other] &&
    list.some((f) => f.key === other)
  )
    next[other] = was;
  // Another purpose or project keeps its goods elsewhere: the one place it has, else one to pick.
  const place =
    (key === "purpose" || key === "project") &&
    list.find((f) => f.key === "warehouse" && f.when?.(next));
  if (place && !place.options?.some((o) => o.value === next.warehouse))
    next.warehouse = place.options?.length === 1 ? place.options[0].value : "";
  return next;
};
/** The units a 「หน่วยนับ」 field suggests (a material's, a product's): the usual ones, then
 *  every material's and ingredient's own. A typed one stands too. */
export const unitOptions = (db: Database) =>
  [
    ...new Set([
      ...["ชิ้น", "กก.", "กรัม", "ถุง", "กล่อง", "แพ็ก", "หลอด", "ใบ", "ลิตร"],
      ...[...materialList(db), ...ingredientList(db.config)].map((m) => m.unit),
    ]),
  ].map((value) => ({ value }));
const note: Field = { key: "note", label: "หมายเหตุ", type: "textarea" };
/** The buyer block of a PO เนื้อ / PO รมควัน paper: left empty, it prints Settings' (V2-PO-03). */
const buyer = inSection(
  "ผู้ซื้อ",
  more(
    text("customerName", "ชื่อบริษัท / ลูกค้า"),
    {
      key: "customerAddress",
      label: "ที่อยู่บริษัท / ที่อยู่ออก PO",
      type: "address",
    },
    text("attention", "ชื่อผู้ติดต่อ (Attention)"),
    { key: "phone", label: "เบอร์ติดต่อ", type: "tel" },
    text("taxId", "เลขประจำตัวผู้เสียภาษี"),
  ),
);
const weightReason = text("reason", "สาเหตุที่น้ำหนักไม่ตรง");
/** How a note jotted by hand was paid: the same field on the `expense` and the `pay` forms. */
const sourceField: Field = {
  key: "source",
  label: "ที่มา / ประเภทบิล",
  type: "select",
  options: Object.entries(jotSources).map(([value, label]) => ({
    value,
    label,
  })),
};
/** A select over a table of labels, and a text field's suggestions: the ledger's two forms. */
const select = (
  key: string,
  label: string,
  labels: Record<string, string>,
  extra?: Partial<Field>,
): Field => ({
  key,
  label,
  type: "select",
  options: Object.entries(labels).map(([value, label]) => ({ value, label })),
  ...extra,
});
/** How a document counts VAT (2026-12-16), as its toolbar names each way. */
export const vatModes = {
  exclude: "+ บวก VAT เพิ่ม",
  include: "รวม VAT แล้ว (Inc.)",
  none: "ไม่คิด VAT",
};
/** The titles a ใบกำกับภาษี / ใบเสร็จ may print under; the last is a new one's. */
export const taxInvoiceTitles = [
  "ใบกำกับภาษี (TAX INVOICE)",
  "ใบเสร็จรับเงิน (RECEIPT)",
  "ใบกำกับภาษี / ใบเสร็จรับเงิน (TAX INVOICE / RECEIPT)",
];
/** The fields every document edited on its paper in Lots adds (2026-12-16): its VAT mode, and the
 *  เงื่อนไข, การโอนเงิน and signature toggle of a ใบเสนอราคา / ใบกำกับภาษี. */
const vatModeField = select("vatMode", "รูปแบบ VAT", vatModes);
const paperExtras: Field[] = [
  { key: "terms", label: "เงื่อนไข", type: "textarea" },
  { key: "bank", label: "รายละเอียดการโอนเงิน", type: "textarea" },
  select("showSignature", "แสดงลายเซ็น", { "1": "แสดง", "0": "ไม่แสดง" }),
];
/** The projects a ledger note picks from (`config.projects` not deleted, by slug), and the one an
 *  edited note holds when it is not one of them (deleted, or a name saved before the slugs). */
const projectChoices = (db: Database, kept = "") => ({
  ...Object.fromEntries(live(projects(db.config)).map((p) => [p.slug, p.name])),
  ...(kept && !live(projects(db.config)).some((p) => p.slug === kept)
    ? { [kept]: projects(db.config).find((p) => p.slug === kept)?.name ?? kept }
    : {}),
});
const choices = (list: string[]) =>
  list.map((value) => ({ value, label: value }));
const linkField = text("link", "ลิงก์เอกสาร", {
  hint: "ลิงก์ที่ขึ้นต้นด้วย https://",
});
/** The items an `income` note suggests before any was typed. */
const incomeItems = [
  "ค่าสปอนเซอร์",
  "ขายเศษเนื้อ / ของเหลือ",
  "เงินคืนจากผู้ขาย",
  "ดอกเบี้ยรับ",
  "อื่นๆ",
];
const once = "นับเป็นรายการจ่ายเงินแล้ว ไม่ต้องจดจ่ายเงินซ้ำ";
/** The names remembered of `group`, each over what a pick fills in with it. */
export const rememberedOptions = (db: Database, group: Remembered) =>
  rememberedNames(db, group).map((name) => ({
    value: name,
    label: name,
    detail: Object.values(rememberedParts(db, group, name))
      .map(addressText)
      .join(" · "),
  }));
/** A name the web remembers from the notes, the same on every form: typed, and found as in a
 *  browser's own form history. */
const nameField = (
  db: Database,
  group: Remembered,
  key: string,
  label: string,
  extra?: Partial<Field>,
) =>
  text(key, label, {
    options: rememberedOptions(db, group),
    history: group,
    ...extra,
  });
/** The truck and its driver, on both legs. */
const truck = (db: Database): Field[] => [
  text("vehicleType", "ประเภทรถ"),
  text("plate", "ทะเบียนรถ"),
  nameField(db, "person", "driverName", "ชื่อคนขับ"),
  { key: "driverPhone", label: "เบอร์คนขับ", type: "tel" },
];

const vendorLabel = "ผู้ขาย / ผู้ให้บริการ";
const vendorField = (db: Database, key: "supplier" | "smoker" | "vendor") =>
  nameField(db, "vendor", key, vendorLabel);
/** A PO's vendor's contact and address, remembered with it (`rememberedKeys`). */
const vendorParts = (key: "supplier" | "smoker") => [
  text(`${key}Contact`, "ผู้รับออเดอร์"),
  {
    key: `${key}Address`,
    label: `ที่อยู่${vendorLabel}`,
    type: "address" as const,
  },
];
const isStock = (values: Values) => stockCategories.includes(values.category);
/** A place to keep stock in (`places`), and the one `kept` names, its project deleted since. */
const placeField = (
  config: Values,
  key: string,
  label: string,
  kept: Values,
  extra?: Partial<Field>,
): Field => ({
  key,
  label,
  type: "select",
  options: [
    ...new Set([
      ...places(config),
      ...(projects(config).some((p) => p.slug === kept[key])
        ? [kept[key]]
        : []),
    ]),
  ].map((value) => ({ value, label: placeLabel(config, value) })),
  ...extra,
});
/** How a transfer to a branch arrives. What goes anywhere else is there at once. */
const receiveField: Field = {
  key: "receive",
  label: "การรับของ",
  type: "select",
  when: (values) => branches.includes(values.to),
  options: [
    { value: "now", label: "เข้าสต๊อกสาขาทันที" },
    { value: "confirm", label: "รอสาขายืนยันรับ" },
  ],
};
/** Which sheet a `daily` note is of: the Stock page's or the Inventory page's. */
const sheetField: Field = {
  key: "sheet",
  label: "ใบสต๊อก",
  type: "select",
  options: [
    { value: "meat", label: "Stock" },
    { value: "materials", label: "Inventory" },
  ],
};
/** One field per `figures` entry (`<figure>.<item id>`) for every row of both sheets, each
 *  saved only on its own sheet. */
const sheetFields = (
  db: Database,
  figures: [figure: string, label: string, type?: "text"][],
): Field[] =>
  sheets.flatMap((sheet) =>
    sheetItems(db, sheet).flatMap((item) =>
      figures.map(([figure, label, type]): Field => {
        const field = { when: (values: Values) => values.sheet === sheet };
        const name = `${item.name} · ${label}`;
        return type
          ? text(`${figure}.${item.id}`, name, field)
          : number(`${figure}.${item.id}`, name, item.unit, field);
      }),
    ),
  );
/** A `poLines` field: the live POs เนื้อ to pick from, each with the kg its seller still holds. */
/** A saved choice stays available even if it predates the raw/cooked split. */
const meatTypeField = (
  db: Database,
  kept: Values,
  always = false,
  stage: "raw" | "cooked" = "raw",
  key = "meatType",
  label = "ชนิดเนื้อ",
): Field[] => {
  // One deleted in Settings only on a note of it.
  const offered =
    stage === "raw" ? rawMeatTypes(db.config) : cookedMeatTypes(db.config);
  const legacyOutput =
    key === "outputMeatType" &&
    Object.keys(kept).length > 0 &&
    !kept.outputMeatType;
  const selected = kept[key] || (legacyOutput ? kept.meatType || meatItem : "");
  const types = meatTypes(db.config).filter(
    (type) =>
      type.id === selected ||
      (!type.removed && offered.some((row) => row.id === type.id)),
  );
  const implicit =
    types.length === 1 && types[0].id === meatItem && !kept.meatType;
  return implicit && !always
    ? []
    : [
        select(
          key,
          label,
          Object.fromEntries(
            types.map((type) => [type.id, `${type.code} · ${type.name}`]),
          ),
          {
            search: always,
            core: !implicit && !legacyOutput && types.length > 0,
          },
        ),
      ];
};
/** A dispatch's PO เนื้อ lines: one choice per PO เนื้อ line (`line`); on a Lot รมควัน, only the
 *  lines of the raw kind its line sends (the dispatch's own line on an edit, else any of the
 *  Lot's lines: the form narrows them to the line picked). */
const poLinesField = (
  db: Database,
  key: string,
  label: string,
  extra?: Partial<Field>,
  lotId?: string,
  kept: Values = {},
): Field => {
  const sent = lotId ? lotLines(db, lotId) : [];
  const own = sent.filter((line) => line.id === kept.lineId);
  const raw = new Set((own.length ? own : sent).map((line) => line.meatType));
  return {
    key,
    label,
    type: "poLines",
    unit: "กก.",
    options: purchaseLots(db).flatMap((lot) => {
      const info = poInfo(db, lot.id);
      const supplier =
        entries(db, "purchase", lot.id).at(-1)?.values.supplier ?? "";
      return info.lines
        .filter((line) => !lotId || raw.has(line.meatType))
        .map((line) => ({
          value: lot.id,
          line: line.id,
          label: [
            lot.poId,
            ...(info.lines.length > 1
              ? [meatTypeName(db.config, line.meatType)]
              : []),
            supplier,
            line.heldKg.format(),
          ].join(" · "),
        }));
    }),
    ...extra,
  };
};
/** A line as a choice: its number, then its kinds of meat (a PO รมควัน line: raw → cooked). */
const lineLabel = (db: Database, line: OrderLine, at: number) =>
  `${at + 1}. ${[line.meatType, line.outputMeatType]
    .filter(Boolean)
    .map((id) => meatTypeName(db.config, id))
    .join(" → ")}`;
/** Which line of PO รมควัน `lotId` a dispatch, a receipt or a transfer takes from; none while
 *  the PO has one line (mutate picks it). */
const lineField = (db: Database, lotId?: string): Field[] => {
  const lines = lotId ? lotLines(db, lotId) : [];
  return lines.length > 1
    ? [
        core(
          select(
            "lineId",
            "รายการเนื้อใน PO รมควัน",
            Object.fromEntries(
              lines.map((line, at) => [line.id, lineLabel(db, line, at)]),
            ),
          ),
        ),
      ]
    : [];
};
/** A kind-of-meat column of a PO's lines: the kinds offered, and every kind a line of the saved
 *  PO (`kept`) has, a removed one too. A legacy PO รมควัน line with no output offers its raw kind
 *  there, as it still reads (PoDocumentDialog shows it until another is picked). */
const lineMeatColumn = (
  db: Database,
  kind: OrderKind,
  kept: Values,
  stage: "raw" | "cooked",
  key: "meatType" | "outputMeatType",
  label: string,
): Field => {
  const had = Object.keys(kept).length ? orderLines(kept, kind) : [];
  const legacy = key === "outputMeatType" && had.some((line) => !line[key]);
  const keptIds = new Set(had.map((line) => line[key] || line.meatType));
  const offered =
    stage === "raw" ? rawMeatTypes(db.config) : cookedMeatTypes(db.config);
  const types = meatTypes(db.config).filter(
    (type) =>
      keptIds.has(type.id) ||
      (!type.removed && offered.some((row) => row.id === type.id)),
  );
  return select(
    key,
    label,
    Object.fromEntries(
      types.map((type) => [type.id, `${type.code} · ${type.name}`]),
    ),
    {
      search: true,
      core: !legacy && types.length > 0,
    },
  );
};
/** The single-line fields of a PO, as saved before lines: read and saved only while it has no
 *  `items` (an old PO; a note jotted with its line's keys top-level); with them, mutate fills
 *  them in from line 1. */
const withoutLines = (...list: (Field | Field[])[]): Field[] =>
  list.flat().map((field) => ({ ...field, when: (v: Values) => !v.items }));
/** A PO's lines (`items`), one row of `columns` each. */
const orderLinesField = (label: string, columns: Field[]): Field => ({
  key: "items",
  label,
  type: "orderLines",
  columns,
});
/** A round step's `dispatchId`: the dispatch rounds of `lotId` (every live one when no lot is
 *  given, as a row reading a saved value needs), newest first. */
const roundField = (db: Database, lotId?: string): Field => ({
  key: "dispatchId",
  label: "รอบส่งไปรมควัน",
  type: "select",
  search: true,
  options: [...entries(db, "dispatch", lotId)].reverse().map((e) => ({
    value: e.id,
    label: [
      e.values.transferNumber,
      e.values.dispatchKg && Weight.of(Number(e.values.dispatchKg)).format(),
      dateLabel(e.date),
    ]
      .filter(Boolean)
      .join(" · "),
  })),
});
/** The fields of `kind`'s form, in order, for the account `by`. The entry date is not among
 *  them: every form has it (always set, today at most). `lotId`: the PO รมควัน a round step
 *  is jotted on, which narrows its rounds. `kept`: the values of the note the form is of (an
 *  edit, a saved note read), which keep its stopped products' fields. `sheet`: the page a
 *  `transfer` is jotted on, Inventory (`materials`) or Stock (`meat`), whose goods alone it
 *  offers; none: all. */
export function fields(
  kind: NoteKind,
  db: Database,
  by: Actor,
  lotId?: string,
  kept: Values = {},
  sheet?: Sheet,
): Field[] {
  switch (kind) {
    case "meatStock":
      return [
        ...meatTypeField(db, kept, true, "cooked"),
        core(
          number("qty", "น้ำหนักที่เปลี่ยนแปลง", "กก.", {
            signed: true,
            hint: "เพิ่มใช้ค่าบวก ลดใช้ค่าลบ",
          }),
        ),
        core(text("note", "เหตุผล", { type: "textarea" })),
      ];
    /* The Owner sets an item's balance at one place (Inventory): saved as the balance at the
     * end of the day; stockMoves works out the change from the balance before. */
    case "stockAdjust":
      return [
        core(
          text("item", "รายการ", {
            strict: true,
            options: [
              ...skuOptions(db, kept),
              ...meatTypes(db.config)
                .filter(
                  (item) =>
                    item.code === kept.sku ||
                    // The Owner alone sets meat.
                    (by.role !== "manager" &&
                      !item.removed &&
                      item.stage === "cooked"),
                )
                .map((item) => ({ value: item.id, label: item.code })),
            ],
          }),
        ),
        core(placeField(db.config, "warehouse", "คลัง", kept)),
        core(number("qty", "ยอดคงเหลือ", undefined, { signed: true })),
        core(text("note", "เหตุผล", { type: "textarea" })),
      ];
    case "purchase": {
      const line = [
        ...more(
          text("productName", "รายการสินค้า"),
          text("productCode", "รหัสสินค้า"),
          text("packSize", "ขนาดบรรจุ"),
        ),
        core(number("orderedKg", "น้ำหนักเนื้อ", "กก.")),
        // What is left to smoke once the seller has sliced it: the saw takes some (Waste).
        number("slicedKg", "น้ำหนักเนื้อสไลด์", "กก."),
        number("wasteKg", "น้ำหนักเนื้อรอรับ", "กก."),
        core(number("price", "ราคา / กก.", "บาท")),
      ];
      // No hints under the PO forms' inputs (2026-12-11).
      // In the PO paper's order (2026-12-11): the buyer, the seller, the item line, หมายเหตุ.
      return [
        ...buyer,
        ...inSection(
          vendorLabel,
          core(vendorField(db, "supplier")),
          more(
            ...vendorParts("supplier"),
            text("reference", `เลขอ้างอิง${vendorLabel}`),
          ),
        ),
        ...inSection(
          "รายการสินค้า",
          // One row per line (2026-12-13), its columns in orderLineKeys' order.
          orderLinesField("รายการสินค้า", [
            lineMeatColumn(
              db,
              "purchase",
              kept,
              "raw",
              "meatType",
              "ชนิดเนื้อ",
            ),
            ...line,
          ]),
          withoutLines(meatTypeField(db, kept, true), line),
        ),
        ...inSection("หมายเหตุ", more(note)),
      ];
    }
    case "meatInvoice": {
      // The real goods may differ from the PO: what is typed here wins (poTerms).
      const lines = lotId ? lotLines(db, lotId) : [];
      return [
        core(text("invoiceNumber", "เลข Invoice")),
        core(number("netPayable", "ยอด Invoice", "บาท")),
        // A PO of several lines: per line (2026-12-13); poTerms reads no top-level key of it.
        ...(lines.length > 1
          ? [
              {
                key: "lineTerms",
                label: "น้ำหนักและราคาตาม Invoice",
                type: "lineTerms" as const,
                options: lines.map((line, at) => ({
                  value: line.id,
                  label: lineLabel(db, line, at),
                })),
                columns: [
                  number("orderedKg", "น้ำหนักเนื้อ", "กก."),
                  number("wasteKg", "น้ำหนักเนื้อรอรับ", "กก."),
                  number("price", "ราคา / กก.", "บาท"),
                ],
              },
            ]
          : [
              number("orderedKg", "น้ำหนักเนื้อตาม Invoice", "กก."),
              number("wasteKg", "น้ำหนักเนื้อรอรับตาม Invoice", "กก."),
              number("price", "ราคา / กก. ตาม Invoice", "บาท"),
            ]),
        ...more(
          date("invoiceDate", "วันที่ Invoice"),
          file("ไฟล์แนบ Invoice"),
          note,
        ),
      ];
    }
    case "ownerWasteReceive":
      return [
        core(number("receivedKg", "น้ำหนักเนื้อรอรับที่รับ", "กก.")),
        text("receiver", "ผู้รับ"),
        note,
      ];
    case "smokeOrder": {
      // In the PO รมควัน paper's order (2026-12-11): the buyer, the smoker and its dates, the
      // item line, the note; every line of the paper has its input (left empty, the paper's own).
      return [
        ...buyer,
        ...inSection(
          vendorLabel,
          more(
            vendorField(db, "smoker"),
            ...vendorParts("smoker"),
            date("requestedSmokeDate", "วันที่ขอรม"),
            date("expectedFinishedDate", "วันที่คาดว่าเสร็จ"),
          ),
        ),
        ...inSection(
          "รายการ",
          more(text("productName", "รายการสินค้า")),
          // One row per line (2026-12-13); the rate is the whole PO's (its total kg's tier).
          orderLinesField("รายการเนื้อ", [
            lineMeatColumn(
              db,
              "smokeOrder",
              kept,
              "raw",
              "meatType",
              "เนื้อที่ส่งไปรมควัน",
            ),
            lineMeatColumn(
              db,
              "smokeOrder",
              kept,
              "cooked",
              "outputMeatType",
              "เนื้อที่จะได้รับกลับ",
            ),
            core(number("rawKg", "น้ำหนักที่สั่งรมควัน", "กก.")),
          ]),
          withoutLines(
            meatTypeField(
              db,
              kept,
              true,
              "raw",
              "meatType",
              "เนื้อที่ส่งไปรมควัน",
            ),
            meatTypeField(
              db,
              kept,
              true,
              "cooked",
              "outputMeatType",
              "เนื้อที่จะได้รับกลับ",
            ),
            core(number("rawKg", "น้ำหนักที่สั่งรมควัน", "กก.")),
          ),
          more(text("packSize", "ขนาดบรรจุ")),
          more(number("serviceRate", "ราคาค่ารม / กก.", "บาท")),
        ),
        ...inSection(
          "หมายเหตุ",
          more({ key: "instruction", label: "คำสั่งพิเศษ", type: "textarea" }),
        ),
      ];
    }
    case "dispatch":
      return [
        ...lineField(db, lotId),
        core(number("dispatchKg", "น้ำหนักที่ส่ง", "กก.")),
        // Required: mutate refuses lines that do not add up to dispatchKg (V2-LOT-03).
        poLinesField(db, "poLines", "PO เนื้อที่ใช้", {}, lotId, kept),
        ...more(
          text("origin", "ต้นทาง"),
          text("destination", "ปลายทาง"),
          time("pickupTime", "เวลารถรับ"),
          ...truck(db),
          note,
        ),
      ];
    case "cmReceive":
      return [
        roundField(db, lotId),
        core(number("receivedKg", "น้ำหนักรับจริง", "กก.")),
        time("arrival", "เวลาที่รถมาถึง"),
        weightReason,
        note,
      ];
    case "smoked":
      return [
        roundField(db, lotId),
        core(number("smokedKg", "น้ำหนักหลังรมควัน", "กก.")),
        count("boxes", "จำนวนกล่องรมควัน", "กล่อง"),
        note,
      ];
    case "return":
      return [
        roundField(db, lotId),
        core(number("returnKg", "น้ำหนักส่งกลับ", "กก.")),
        number("shippingFee", "ค่าขนส่งไป-กลับ", "บาท"),
        time("returnTime", "เวลารถรับ"),
        ...more(
          text("origin", "ต้นทาง"),
          text("destination", "ปลายทาง"),
          ...truck(db),
          note,
        ),
      ];
    case "smokingInvoice":
      return [
        core(number("netPayable", "ยอดค่ารม", "บาท")),
        core(text("invoiceNumber", "เลข Invoice")),
        ...more(
          file("ไฟล์แนบ Invoice"),
          date("invoiceDate", "วันที่ Invoice"),
          { key: "invoiceDetail", label: "รายละเอียด", type: "textarea" },
        ),
      ];
    case "goodsReceipt":
      // A document only (2026-12-10): no figure reads it. All optional; mutate adds the
      // receipt's number (`receiptNumber`, GR-YYYY-NNNN) and never changes it.
      return [
        // The seller is the shop itself, prefilled from Settings: no supplier list (2026-12-10).
        text("vendor", `ชื่อ${vendorLabel}`),
        {
          key: "vendorAddress",
          label: `ที่อยู่${vendorLabel}`,
          type: "address",
        },
        { key: "vendorPhone", label: `โทร${vendorLabel}`, type: "tel" },
        text("poNumber", "เลขที่ใบสั่งซื้อ"),
        text("orderNumber", "เลขที่ใบสั่งของ"),
        { key: "phone", label: "โทร / Tel.", type: "tel" },
        { key: "items", label: "รายการสินค้า", type: "receiptLines" },
        // A rate in % (2026-12-10), 7 for a new receipt; 0 is no VAT. An older receipt's `vat`
        // ("1" = 7%) is read by receiptTotals.
        number("vatRate", "ภาษีมูลค่าเพิ่ม", "%"),
        vatModeField,
        { key: "remark", label: "หมายเหตุ", type: "textarea" },
      ];
    case "quotation":
      // A document only (2026-12-10), like a ใบรับสินค้า: all optional; mutate adds its number
      // (`quotationNumber`, QT-YYYY-NNNN) and never changes it. The company (the seller) is
      // prefilled from Settings by QuotationDialog; a saved quotation keeps its own.
      return [
        text("company", "ชื่อบริษัท"),
        { key: "companyAddress", label: "ที่อยู่บริษัท", type: "address" },
        text("companyContact", "โทร / อีเมล"),
        text("companyTaxId", "เลขผู้เสียภาษีบริษัท"),
        nameField(db, "customer", "customer", "ลูกค้า"),
        { key: "customerAddress", label: "ที่อยู่ลูกค้า", type: "address" },
        text("customerTaxId", "เลขผู้เสียภาษีลูกค้า"),
        { key: "items", label: "รายการสินค้า", type: "receiptLines" },
        number("vatRate", "ภาษีมูลค่าเพิ่ม", "%"),
        vatModeField,
        { key: "remark", label: "หมายเหตุ", type: "textarea" },
        ...paperExtras,
        nameField(db, "person", "signer", "ชื่อผู้เสนอราคา"),
        text("signerPosition", "ตำแหน่ง"),
      ];
    case "taxInvoice":
      // A document only (2026-12-16), like a ใบเสนอราคา: all optional; mutate adds its number
      // (`taxInvoiceNumber`, INV-YYYY-NNNN) and never changes it. The company is prefilled
      // from Settings on its paper in Lots; a saved one keeps its own.
      return [
        select(
          "title",
          "หัวเอกสาร",
          Object.fromEntries(taxInvoiceTitles.map((t) => [t, t])),
        ),
        text("ref", "เลขอ้างอิง"),
        text("company", "ชื่อบริษัท"),
        { key: "companyAddress", label: "ที่อยู่บริษัท", type: "address" },
        text("companyContact", "โทร / อีเมล"),
        text("companyTaxId", "เลขผู้เสียภาษีบริษัท"),
        nameField(db, "customer", "customer", "ลูกค้า"),
        { key: "customerAddress", label: "ที่อยู่ลูกค้า", type: "address" },
        text("customerTaxId", "เลขผู้เสียภาษีลูกค้า"),
        { key: "items", label: "รายการสินค้า", type: "receiptLines" },
        number("vatRate", "ภาษีมูลค่าเพิ่ม", "%"),
        vatModeField,
        { key: "remark", label: "หมายเหตุ", type: "textarea" },
        ...paperExtras,
        nameField(db, "person", "signer", "ชื่อผู้ลงนาม"),
        text("signerPosition", "ตำแหน่ง"),
      ];
    case "pay": {
      // Owner: every category. Branch: its four (V2-ACC).
      const categories = payCategories(db.config).filter(
        (c) =>
          (by.role !== "branch" || branchCategories.includes(c.id)) &&
          (!c.removed || c.id === kept.category),
      );
      return [
        core({
          key: "category",
          label: "หมวด",
          type: "select",
          search: true,
          options: categories.map((c) => ({ value: c.id, label: c.name })),
        }),
        core(number("amount", "ยอดค้างชำระ", "บาท")),
        text("detail", "รายละเอียด"),
        text("employee", "ชื่อพนักงาน", {
          when: (values) => values.category === payrollCategory,
        }),
        {
          key: "item",
          label: "รายการที่ซื้อ",
          type: "select",
          search: true,
          when: isStock,
          options: [
            { value: "", label: "ไม่ระบุ" },
            ...[...materialList(db), ...ingredientList(db.config)]
              .filter((m) => !m.removed || m.id === kept.item)
              .map((m) => ({
                value: m.id,
                // The code beside the name, so the name alone, typed, still finds it.
                label: m.name,
                hint: m.sku,
              })),
          ],
        },
        number("qty", "จำนวน", undefined, {
          when: isStock,
        }),
        {
          // A branch account pays into its own stock.
          key: "branch",
          label: "สาขา",
          type: "select",
          when: (values) => isStock(values) && by.role !== "branch",
          options: branches.map((value) => ({ value, label: value })),
        },
        vendorField(db, "supplier"),
        nameField(db, "person", "payer", "ผู้จ่าย / ผู้สำรองจ่าย"),
        sourceField,
        ...more(
          number("fullAmount", "ชำระบางส่วน", "บาท"),
          file("ใบเสร็จ"),
          note,
        ),
      ];
    }
    case "reimburse":
      return [
        core({
          key: "payer",
          label: "ผู้รับเงินคืน",
          type: "select",
          search: true,
          // Whoever paid out of pocket, with what is still owed to each.
          options: advances(db).map((x) => ({
            value: x.payer,
            label: `${x.payer} · ค้างคืน ${x.left.digits()} บาท`,
          })),
        }),
        core(number("amount", "ยอดที่คืน", "บาท")),
        ...more(file("หลักฐานการโอน"), note),
      ];
    case "sale":
      return [
        ...productFields(db, kept),
        number(saleTotal.key, saleTotal.name, "บาท"),
        // One money field per sales channel in Settings, a breakdown of the total.
        ...salesChannels(db.config)
          .filter((channel) => !channel.removed || kept[channel.key])
          .map((channel) =>
            number(channel.key, `ยอดขาย ${channel.name}`, "บาท"),
          ),
        number("expense", "ค่าใช้จ่ายสาขา", "บาท", { hint: once }),
        nameField(db, "person", "payer", "ผู้จ่าย / ผู้สำรองจ่าย"),
        ...more(file("หลักฐานยอดขาย"), note),
      ];
    case "receive":
      return [
        // On a Lot รมควัน the meat is the kind of the line it takes from.
        ...(lotId
          ? lineField(db, lotId)
          : meatTypeField(db, kept, true, "cooked")),
        core(number("kg", "น้ำหนักรับเข้าสาขา", "กก.")),
        weightReason,
        note,
      ];
    case "influencerBox":
      return [
        core(text("influencer", "ชื่ออินฟลูเอนเซอร์ / ช่อง")),
        ...productFields(db, kept),
        number("shippingFee", "ค่าส่ง", "บาท", { hint: once }),
        note,
      ];
    /* A day's sheet (V2-CAL-10): per row what the branch took in by hand, what it used and,
     * of that, what was waste, with the reason (`mutate` lists a waste with none as missing). */
    case "daily":
      return [
        sheetField,
        ...sheetFields(db, [
          ["received", "รับเข้า"],
          ["used", "ใช้ไป"],
          ["waste", "Waste"],
          ["reason", "สาเหตุ Waste", "text"],
        ]),
        nameField(db, "person", "reporter", "ผู้บันทึก"),
        note,
      ];
    // One row of the material list: `id` empty adds it, an id of the list changes that row.
    case "stockItem":
      return [
        text("id", "รหัสรายการ"),
        text("name", "ชื่อรายการ"),
        text("unit", "หน่วย"),
      ];
    case "expense":
      return [
        // A PO row is worked out from the log: a hand-jotted row is one of the others.
        sourceField,
        nameField(db, "person", "payer", "ผู้สำรองจ่าย", {
          when: (values) => values.source === "advance",
        }),
        text("reference", "เลขที่อ้างอิง (PO / ใบเสร็จ)"),
        // Typed: a new category is simply a new name (ledgerChoices lists it next time).
        core(
          text("itemType", "ประเภทสินค้า", {
            options: choices(ledgerChoices(db, "itemType", ledgerTypes(db))),
          }),
        ),
        text("item", "รายการ", {
          // Every item with a code (picking one links it), then the names typed before;
          // a ประเภทสินค้า picked shows only its own.
          options: itemOptions(db, kept),
          filterBy: "itemType",
        }),
        text("detail", "รายละเอียด / สเปก"),
        vendorField(db, "vendor"),
        number("qty", "จำนวนซื้อ"),
        select("purpose", "ค่าใช้จ่ายของ", ledgerPurposes),
        // บริษัทส่วนกลาง has no project: the field is not shown, and not saved.
        select("project", "Project", projectChoices(db, kept.project), {
          search: true,
          when: (values) => values.purpose === "project",
        }),
        // Where what was bought is kept (`expensePlace`): the company buys into คลังกลาง, the
        // shop into a branch (an old note of it into คลังกลาง), any other project into its own.
        select(
          "warehouse",
          "คลัง",
          { [centralPlace]: placeLabel(db.config, centralPlace) },
          { when: (values) => values.purpose !== "project" },
        ),
        select(
          "warehouse",
          "คลัง",
          Object.fromEntries(
            [...(oldCentral(kept) ? [centralPlace] : []), ...branches].map(
              (place) => [place, placeLabel(db.config, place)],
            ),
          ),
          {
            when: (values) =>
              values.purpose === "project" && values.project === shopProject,
          },
        ),
        number("amount", "ยอดจ่ายจริง", "บาท"),
        select("status", "สถานะ", ledgerStatuses),
        file("เอกสารแนบ"),
        ...more(linkField, note),
      ];
    /* Money in (V2-PAY-09). รับเงินค่าขาย is the cash a channel paid for sales the branches
     * already jotted: it names the channel, and is never revenue again. */
    case "income":
      return [
        select("incomeType", "ประเภทรายรับ", incomeTypes),
        select(
          "channel",
          "ช่องทางขาย",
          Object.fromEntries(
            salesChannels(db.config)
              .filter((c) => !c.removed || c.key === kept.channel)
              .map((c) => [c.key, c.name]),
          ),
          { when: (values) => values.incomeType === "sales" },
        ),
        // Core, but a sales receipt naming its channel may leave it empty (`mutate`).
        core(
          text("item", "รายการ", {
            options: choices(ledgerChoices(db, "item", incomeItems, "income")),
          }),
        ),
        text("detail", "รายละเอียด"),
        nameField(db, "customer", "customer", "รับจาก"),
        text("reference", "เลขที่อ้างอิง"),
        select("purpose", "รายรับของ", ledgerPurposes),
        select("project", "Project", projectChoices(db, kept.project), {
          search: true,
          when: (values) => values.purpose === "project",
        }),
        core(number("amount", "ยอดรับจริง", "บาท")),
        select("status", "สถานะ", incomeStatuses),
        file("เอกสารแนบ"),
        ...more(linkField, note),
      ];
    case "transfer": {
      // Smoked meat (jotted on its PO รมควัน): from where it is kept at the seller to a branch or a
      // project.
      if (lotId)
        return [
          ...lineField(db, lotId),
          core(
            select(
              "to",
              "ปลายทาง",
              Object.fromEntries(
                [...places(db.config), kept.to]
                  .filter((place) => place && place !== centralPlace)
                  .map((place) => [place, placeLabel(db.config, place)]),
              ),
            ),
          ),
          core(number("qty", "น้ำหนัก", "กก.")),
          receiveField,
          note,
        ];
      // As the Stock page's tables run, then Inventory's materials.
      const order = ["เนื้อ", finishedType, ingredientType];
      const rank = ({ groups: [type] }: { groups: string[] }) =>
        order.includes(type) ? order.indexOf(type) : order.length;
      // The Owner alone moves meat.
      const items = [
        ...(by.role === "manager"
          ? []
          : meatChoices(db, kept).map(({ label, code }) => ({
              value: label,
              label: code,
              groups: ["เนื้อ"],
            }))),
        ...skuOptions(db, kept),
      ]
        .filter(
          ({ value, groups: [type] }) =>
            !sheet ||
            (type === packagingType) === (sheet === "materials") ||
            // An edit keeps the item its note names.
            value === kept.item,
        )
        .sort((a, b) => rank(a) - rank(b));
      const types = [...new Set(items.flatMap((item) => item.groups))];
      return [
        // One รายการ for the meat and the goods: `dropFiltered` keeps the kind it names here.
        {
          key: "meatType",
          label: "ชนิดเนื้อ",
          type: "select",
          hidden: true,
          options: meatChoices(db, kept),
        },
        // Only narrows the รายการ: `mutate` does not save it.
        {
          key: "itemType",
          label: "ประเภท",
          type: "select",
          // One type leaves nothing to narrow.
          hidden: types.length < 2,
          options: [{ value: "", label: "ทั้งหมด" }, ...choices(types)],
        },
        core(
          text("item", "รายการ", {
            // Searched by name or code; only an item of the lists stands (`mutate` checks).
            strict: true,
            filterBy: "itemType",
            options: items,
          }),
        ),
        core(placeField(db.config, "from", "ต้นทาง", kept)),
        core(placeField(db.config, "to", "ปลายทาง", kept)),
        core(
          number("qty", "จำนวน", undefined, {
            when: (values) => !values.meatType,
          }),
        ),
        // After the goods' own, so a label read without `when` (`fieldLabel`) stays theirs.
        core(
          number("qty", "น้ำหนัก", "กก.", {
            when: (values) => !!values.meatType,
          }),
        ),
        receiveField,
        note,
      ];
    }
    case "transferReceive":
      return [
        {
          key: "transferId",
          label: "รายการจัดสรร",
          type: "select",
          search: true,
          // Every transfer sent to the branch (to any, for another reader), so a saved
          // receipt still reads; `mutate` takes only one still waiting.
          options: entries(db, "transfer")
            .filter((e) => by.role !== "branch" || e.values.to === by.branch)
            .map((e) => ({
              value: e.id,
              label: [
                e.values.itemName,
                e.values.qty && Quantity.of(Number(e.values.qty)).format(),
                dateLabel(e.date),
              ]
                .filter(Boolean)
                .join(" · "),
            })),
        },
        note,
      ];
  }
}
/** The storage folder a file of a `kind` note goes to (attachment-store.ts): the kind, but a
 *  payroll receipt goes to `payroll` (Owner only), a meat invoice to `foodivaConfirm`, a
 *  ledger expense's or income's document to `purchase` and a sale's or reimbursement's proof
 *  to `pay`, the one folder a branch may write to (folders the storage policies already take,
 *  so no SQL change: a folder they do not list is refused with a 400). */
export const attachmentFolder = (kind: NoteKind, values: Values) =>
  kind === "pay" && values.category === payrollCategory
    ? "payroll"
    : kind === "meatInvoice"
      ? "foodivaConfirm"
      : kind === "expense" || kind === "income"
        ? "purchase"
        : kind === "sale" || kind === "reimburse"
          ? "pay"
          : kind;
/** What a new form of `kind` starts with; every other field starts empty. With `db`, a
 *  PO starts at the vendor used last (`defaultVendor`) and a return's shippingFee at the
 *  Settings round trip (mutate fills it in when left empty). */
export function defaults(kind: NoteKind, db?: Database): Values {
  const config = db?.config;
  // A new PO or receipt starts at the first kind of meat, once there is a choice.
  const kinds = config ? live(rawMeatTypes(config)) : [];
  const meatType = kinds.length > 1 ? kinds[0].id : "";
  // A PO's buyer as Settings has it, there to change for this PO.
  const buyer = Object.fromEntries(
    Object.entries({
      customerName: config?.companyName,
      customerAddress: config?.companyAddress,
      attention: config?.attention,
      phone: config?.companyPhone,
      taxId: config?.taxId,
    }).filter(([, value]) => value),
  ) as Values;
  const vendor = (
    key: "supplier" | "smoker",
    of: "purchase" | "smokeOrder",
  ) => {
    const name = defaultVendor(db ?? seed, of);
    const { contact, address } = rememberedParts(db ?? seed, "vendor", name);
    return {
      [key]: name,
      ...(contact && { [`${key}Contact`]: contact }),
      ...(address && { [`${key}Address`]: address }),
    };
  };
  if (kind === "purchase")
    return {
      ...vendor("supplier", kind),
      ...(meatType ? { meatType } : {}),
      ...buyer,
    };
  if (kind === "smokeOrder")
    return {
      ...buyer,
      ...vendor("smoker", kind),
      ...(kinds[0] ? { meatType: kinds[0].id } : {}),
      ...(config && live(cookedMeatTypes(config))[0]
        ? { outputMeatType: live(cookedMeatTypes(config))[0].id }
        : {}),
    };
  if (kind === "receive" && config) {
    const cooked = live(cookedMeatTypes(config))[0];
    return cooked ? { meatType: cooked.id } : {};
  }
  if (kind === "pay") return { source: "transfer" };
  if (kind === "expense")
    return { source: "transfer", purpose: "company", warehouse: "central" };
  if (kind === "income") return { incomeType: "other", purpose: "company" };
  if (kind === "transfer") return { from: "central", receive: "now" };
  if (kind === "dispatch")
    return { origin: "กรุงเทพฯ", destination: "เชียงใหม่" };
  if (kind === "return")
    return {
      origin: "เชียงใหม่",
      destination: "กรุงเทพฯ",
      // To the satang: an older setting may be finer than the field takes.
      ...(config?.shippingFee
        ? { shippingFee: String(Money.of(Number(config.shippingFee)).baht) }
        : {}),
    };
  return {};
}
