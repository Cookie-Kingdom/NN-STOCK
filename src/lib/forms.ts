/** The fields of every note form. `mutate` validates a save with one pass over the same list,
 *  so this file imports the store's parts, never `./store` itself. */
import type { ReactNode } from "react";
import {
  branchCategories,
  capitalOutType,
  companyPayer,
  incomeTypes,
  ingredientList,
  ingredientType,
  live,
  meatItem,
  rawMeatTypeOf,
  rawMeatTypes,
  cookedMeatTypes,
  meatTypes,
  suppliers,
  payCategories,
  payrollCategory,
  centralPlace,
  countReasons,
  projects,
  projectName,
  placeName,
  placesOf,
  investCategories,
  staffList,
  productKey,
  products,
  salesChannels,
  pointMenus,
  pointOf,
  saleQtyKey,
  saleTotal,
  giftKey,
  sheets,
  stockCategories,
  type Actor,
  type Database,
  type NoteKind,
  type Product,
  type Values,
} from "./store/model";
import { dateLabel } from "./format";
import {
  entries,
  liveEntries,
  materialList,
  poInfo,
  purchaseLots,
  sheetItems,
  shipments,
} from "./store/derived";
import {
  assetKinds,
  assetType,
  expenseBought,
  expenseTypes,
  inventoryItems,
  labourType,
  packagingType,
  knownSku,
  skuCatalogue,
  ledgerPurposes,
  jotSources,
  projectChoices,
} from "./store/ledger";
export type Field = {
  key: string;
  label: string;
  unit?: string;
  /** Under the control; a form may pass a node (a warning in its tone). */
  hint?: ReactNode;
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
    /* A supply PO's lines or its receipt's: a JSON list (`supplyLines()` reads it), edited on
     * the Inventory tab 「สั่งซื้อและรับของ」 only. */
    | "supplyLines"
    /* A Thai address in parts: JSON `{ house, moo, … }` (`lib/address.ts`), or the one line of
     * text saved before them. Its dialog edits it (AddressFields). */
    | "address";
  /** A select's choices (a `poLines` field's POs); on a text field, suggestions (a `<datalist>`). */
  options?: { value: string; label: string; hint?: string }[];
  /** A text field that takes only one of its `options` (searched, not added to). */
  strict?: boolean;
  /** A select over a list that grows: searched by typing. */
  search?: boolean;
  /** Left empty it is saved, listed in `values.missing` and shown yellow. */
  core?: boolean;
  /** Rendered in the form's last section, always open. */
  more?: boolean;
  /** The section it sits in, where the rule of the field's own shape puts it elsewhere: an
   *  `expense` has no เงิน section, its money fields are details, and its vendor and detail
   *  go under เพิ่มเติม. */
  group?: "detail" | "extra";
  /** Shown inside the control, on its left: the unit of what is counted (an expense's item). */
  prefix?: string;
  /** The titled form section it sits in, in the order the fields name them; set on a form
   *  laid out as its paper (PO เนื้อ / PO รมควัน). Unset: the usual sections. */
  section?: string;
  integer?: boolean;
  signed?: boolean;
  accept?: string;
  /** Hidden, and not saved, when false. */
  when?: (values: Values) => boolean;
  /** Never shown: saved as the caller sends it (a count's `before`). */
  hidden?: boolean;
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
/** One count field per product of 「รายการสินค้า」 still on sale, in list order; only the first
 *  is core. A stopped product (หยุดขาย) or one deleted in Settings has one only on a note that
 *  holds a count of it (`kept`). The sale form lays them out as rows, a product picked per row (the composer), and
 *  a sale lacks its products only when none has a count (`mutate`). */
const productFields = (db: Database, kept: Values): Field[] => {
  const list = products(db.config);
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
/** The catalogue's items as the choices of an `item` field: one deleted in Settings only on a
 *  note of it. */
const skuOptions = (db: Database, kept: Values, ingredient?: boolean) => {
  const options = skuCatalogue(db)
    .filter(
      (item) => ingredient === undefined || !!item.ingredient === ingredient,
    )
    .filter((item) => !item.removed || item.sku === kept.sku)
    .map((item) => ({ value: item.name, label: item.name, hint: item.sku }));
  if (
    kept.item &&
    (ingredient === undefined ||
      ingredient === (kept.itemType === ingredientType)) &&
    !options.some((option) => option.value === kept.item)
  )
    options.push({
      value: kept.item,
      label: kept.item,
      hint: knownSku(db, kept.sku) || "รายการเดิม",
    });
  return options;
};
/** The items an `expense` of ประเภท `type` picks from: a material of 「รายการวัสดุบรรจุภัณฑ์」
 *  an ingredient of 「รายการวัตถุดิบ」 or an asset of 「รายการสินทรัพย์」, by its SKU. ค่าแรง
 *  and ค่าใช้จ่ายรายเดือน have no list yet, so none (ponytail: until their lists, พนักงาน and
 *  รายการค่าใช้จ่ายรายเดือน, are built). The edited note's own item stands. */
const expenseItems = (db: Database, kept: Values, type: string) => {
  const options = skuCatalogue(db)
    .filter((item) =>
      type === ingredientType
        ? !!item.ingredient
        : type === packagingType
          ? item.material
          : // 「รายการสินทรัพย์」 on Product: the SKUs that are no material.
            type === assetType && !item.material && !item.ingredient,
    )
    .filter((item) => !item.removed || item.sku === kept.sku)
    .map((item) => ({ value: item.name, label: item.name, hint: item.sku }));
  if (
    kept.item &&
    kept.itemType === type &&
    !options.some((option) => option.value === kept.item)
  )
    options.push({
      value: kept.item,
      label: kept.item,
      hint: knownSku(db, kept.sku) || "รายการเดิม",
    });
  return options;
};
/** The units a 「หน่วยนับ」 field suggests (a material's, a product's): the usual ones, then
 *  every material's own. A typed one stands too. */
export const unitOptions = (db: Database) =>
  [
    ...new Set([
      ...["ชิ้น", "กก.", "กรัม", "ถุง", "กล่อง", "แพ็ก", "ใบ", "ลิตร"],
      ...materialList(db).map((m) => m.unit),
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
/** How a note jotted by hand was paid: the same field on the `expense` and the `pay` forms.
 *  สำรองจ่าย is offered no more (the shop pays every bill); an older note's stands. */
const sourceField = (kept: Values): Field => ({
  key: "source",
  label: "ประเภทบิล",
  type: "select",
  options: Object.entries(jotSources)
    .filter(([value]) => value !== "advance" || kept.source === value)
    .map(([value, label]) => ({ value, label })),
});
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
const choices = (list: string[]) =>
  list.map((value) => ({ value, label: value }));
const linkField = text("link", "ลิงก์เอกสาร", {
  hint: "ลิงก์ที่ขึ้นต้นด้วย https://",
});
const once = "นับเป็นรายการจ่ายเงินแล้ว ไม่ต้องจดจ่ายเงินซ้ำ";
/** The truck and its driver, on both legs. */
const truck: Field[] = [
  text("vehicleType", "ประเภทรถ"),
  text("plate", "ทะเบียนรถ"),
  text("driverName", "ชื่อคนขับ"),
  { key: "driverPhone", label: "เบอร์คนขับ", type: "tel" },
];
const kg = (x: number) =>
  x.toLocaleString("th-TH", { maximumFractionDigits: 2 });
/** The names of the sellers 「รายชื่อผู้ขาย」 still offers. */
const liveSuppliers = (config: Values) =>
  live(suppliers(config)).map((row) => row.name);
/** What was typed before under `key` of `kind`, as suggestions after the `first` ones. */
const known = (db: Database, first: string[], ...keys: [NoteKind, string][]) =>
  [
    ...new Set([
      ...first,
      ...liveEntries(db).flatMap((e) =>
        keys
          .filter(([kind, key]) => e.kind === kind && e.values[key])
          .map(([, key]) => e.values[key]),
      ),
    ]),
  ].map((value) => ({ value, label: value }));
const isStock = (values: Values) => stockCategories.includes(values.category);
/** A place to keep stock in: the central warehouse or a point of sale of a live project. */
const placeField = (
  db: Database,
  key: string,
  label: string,
  extra?: Partial<Field>,
): Field => ({
  key,
  label,
  type: "select",
  options: [
    centralPlace,
    ...live(projects(db.config)).flatMap((p) => p.points.map((pt) => pt.id)),
  ].map((value) => ({ value, label: placeName(db.config, value) })),
  ...extra,
});
/** The staff members of 「รายชื่อพนักงาน」 `pick` keeps, live or the one the note names. */
const staffOptions = (
  db: Database,
  kept: Values,
  pick: (s: ReturnType<typeof staffList>[number]) => boolean,
) =>
  staffList(db.config)
    .filter((s) => pick(s) && (!s.removed || s.id === kept.staff))
    .map((s) => ({
      value: s.id,
      label: s.role ? `${s.name} · ${s.role}` : s.name,
    }));
/** Whose money a ledger row is: บริษัท or a project by its name, in one pick (`mutate` splits it
 *  into purpose and project). The note being edited keeps its project, a removed one too. */
const purposeField = (db: Database, label: string, kept: Values): Field =>
  text("purpose", label, {
    type: "select",
    options: [
      { value: "company", label: ledgerPurposes.company },
      ...[
        ...new Set([
          ...projectChoices(db),
          ...(kept.purpose === "project" && kept.project ? [kept.project] : []),
        ]),
      ].map((value) => ({
        value,
        label: projectName(db.config, value),
      })),
    ],
  });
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
            ...(legacyOutput
              ? {
                  hint: "รายการเดิมยังใช้ชนิดเนื้อเดิม จนกว่าจะเลือกเนื้อที่จะได้รับกลับ",
                }
              : {}),
          },
        ),
      ];
};
/** A dispatch's PO เนื้อ lines: on a Lot รมควัน, only the PO เนื้อ of its kind of meat. */
const poLinesField = (
  db: Database,
  key: string,
  label: string,
  extra?: Partial<Field>,
  lotId?: string,
): Field => ({
  key,
  label,
  type: "poLines",
  unit: "กก.",
  options: purchaseLots(db)
    .filter(
      (lot) =>
        !lotId ||
        rawMeatTypeOf(lot) ===
          rawMeatTypeOf(db.lots.find((shipment) => shipment.id === lotId)),
    )
    .map((lot) => ({
      value: lot.id,
      label: `${lot.poId} · ${entries(db, "purchase", lot.id).at(-1)?.values.supplier ?? ""} · ${kg(poInfo(db, lot.id).heldKg)} กก.`,
    })),
  ...extra,
});
/** A payment from a PO's row on Accounting 「ค้างชำระ」 (`poLotId`): it pays that PO alone
 *  (`ledgerRows`). Set by that button only, never picked: no field without it. */
const poLotField = (db: Database): Field => ({
  key: "poLotId",
  label: "PO",
  type: "select",
  when: (values) => !!values.poLotId,
  options: [
    ...[...purchaseLots(db), ...shipments(db)].map((lot) => ({
      value: lot.id,
      label: lot.poId,
    })),
    // A supply PO's row is the PO's own (`ledgerRows`).
    ...entries(db, "supplyOrder").map((e) => ({
      value: e.id,
      label: e.values.orderNumber ?? "",
    })),
  ],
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
      e.values.dispatchKg && `${kg(Number(e.values.dispatchKg))} กก.`,
      dateLabel(e.date),
    ]
      .filter(Boolean)
      .join(" · "),
  })),
});
/** The income and expense forms: every field shown outside 「เพิ่มเติม」 must be
 *  filled before a save (create or edit); `mutate` refuses, the Composer keeps 「บันทึก」 off.
 *  A move (`transfer`, UX-07 2026-12-12): its item, places and quantity, unless `values`
 *  is a draft (`draft: "1"`, T09), which saves with any of them left empty. */
export const mustFill = (kind: string, f: Field, values?: Values) =>
  kind === "transfer"
    ? values?.draft !== "1" && ["item", "from", "to", "qty"].includes(f.key)
    : (kind === "income" || kind === "expense") &&
      !f.more &&
      f.group !== "extra" &&
      f.type !== "file" &&
      f.type !== "textarea" &&
      // A pick with nothing to pick (a type with no list yet) cannot be filled.
      !(f.type === "select" && f.options?.length === 0);

/** The fields of `kind`'s form, in order, for the account `by`. The entry date is not among
 *  them: every form has it (always set, today at most). `lotId`: the PO รมควัน a round step
 *  is jotted on, which narrows its rounds. `kept`: the values of the note the form is of (an
 *  edit, a saved note read), which keep its stopped products' fields. */
export function fields(
  kind: NoteKind,
  db: Database,
  by: Actor,
  lotId?: string,
  kept: Values = {},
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
    /* The Owner sets an item's balance at one place (Inventory): saved as the balance when saved
     * (at a branch: the day's end); stockMoves works out the change from the balance before. */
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
                    (!item.removed && item.stage === "cooked"),
                )
                .map((item) => ({ value: item.id, label: item.code })),
            ],
          }),
        ),
        core(placeField(db, "warehouse", "คลัง")),
        core(number("qty", "ยอดคงเหลือ", undefined, { signed: true })),
        core(text("note", "เหตุผล", { type: "textarea" })),
        // The balance when the count was saved (T11): shown beside the count, never typed.
        number("before", "ยอดก่อนนับ", undefined, {
          signed: true,
          hidden: true,
        }),
        text("countedBy", "ผู้นับ"),
        file("หลักฐานการนับ"),
      ];
    case "purchase": {
      // No hints under the PO forms' inputs (2026-12-11).
      // In the PO paper's order (2026-12-11): the buyer, the seller, the item line, หมายเหตุ.
      return [
        ...buyer,
        ...inSection(
          "ผู้ขาย",
          core(
            // A removed or renamed seller only on a note that names it.
            select(
              "supplier",
              "ผู้ขาย",
              Object.fromEntries(
                [...liveSuppliers(db.config), ...[kept.supplier ?? ""]]
                  .filter(Boolean)
                  .map((name) => [name, name]),
              ),
              { search: true },
            ),
          ),
          more(text("reference", "เลขอ้างอิงผู้ขาย")),
        ),
        ...inSection(
          "รายการสินค้า",
          meatTypeField(db, kept, true),
          more(
            text("productName", "รายการสินค้า"),
            text("productCode", "รหัสสินค้า"),
            text("packSize", "ขนาดบรรจุ"),
          ),
          core(number("orderedKg", "น้ำหนักเนื้อ", "กก.")),
          // What is left to smoke once Foodiva has sliced it: the saw takes some (Waste).
          number("slicedKg", "น้ำหนักเนื้อสไลด์", "กก."),
          number("wasteKg", "น้ำหนักเนื้อรอรับ", "กก."),
          core(number("price", "ราคา / กก.", "บาท")),
        ),
        ...inSection("หมายเหตุ", more(note)),
      ];
    }
    case "meatInvoice": {
      // The real goods may differ from the PO: what is typed here wins (poTerms).
      const fromPo = { hint: "ถ้าเว้นว่าง จะใช้ค่าตาม PO" };
      return [
        core(text("invoiceNumber", "เลข Invoice")),
        core(number("netPayable", "ยอด Invoice", "บาท")),
        number("orderedKg", "น้ำหนักเนื้อตาม Invoice", "กก.", fromPo),
        number("wasteKg", "น้ำหนักเนื้อรอรับตาม Invoice", "กก.", fromPo),
        number("price", "ราคา / กก. ตาม Invoice", "บาท", fromPo),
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
          "ผู้ให้บริการ",
          more(
            text("smoker", "โรงรม"),
            text("smokerContact", "ผู้รับออเดอร์"),
            {
              key: "smokerAddress",
              label: "ที่อยู่ผู้ให้บริการ",
              type: "address",
            },
            date("requestedSmokeDate", "วันที่ขอรม"),
            date("expectedFinishedDate", "วันที่คาดว่าเสร็จ"),
          ),
        ),
        ...inSection(
          "รายการ",
          more(text("productName", "รายการสินค้า")),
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
          more(text("packSize", "ขนาดบรรจุ")),
          core(number("rawKg", "น้ำหนักที่สั่งรมควัน", "กก.")),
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
        core(number("dispatchKg", "น้ำหนักที่ส่ง", "กก.")),
        // Required: mutate refuses lines that do not add up to dispatchKg (V2-LOT-03).
        poLinesField(
          db,
          "poLines",
          "PO เนื้อที่ใช้",
          { hint: "เลือกได้หลาย PO น้ำหนักรวมต้องเท่ากับน้ำหนักที่ส่ง" },
          lotId,
        ),
        ...more(
          text("origin", "ต้นทาง"),
          text("destination", "ปลายทาง"),
          time("pickupTime", "เวลารถรับ"),
          ...truck,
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
        number("shippingFee", "ค่าขนส่งไป-กลับ", "บาท", {
          hint: "ต่อรอบ รวมขาไปและขากลับ ค่าเริ่มต้นมาจาก Settings",
        }),
        time("returnTime", "เวลารถรับ"),
        ...more(
          text("origin", "ต้นทาง"),
          text("destination", "ปลายทาง"),
          ...truck,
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
        text("vendor", "ชื่อผู้ขาย"),
        { key: "vendorAddress", label: "ที่อยู่ผู้ขาย", type: "address" },
        { key: "vendorPhone", label: "โทรผู้ขาย", type: "tel" },
        text("poNumber", "เลขที่ใบสั่งซื้อ"),
        text("orderNumber", "เลขที่ใบสั่งของ"),
        { key: "phone", label: "โทร / Tel.", type: "tel" },
        { key: "items", label: "รายการสินค้า", type: "receiptLines" },
        // A rate in % (2026-12-10), 7 for a new receipt; 0 is no VAT. An older receipt's `vat`
        // ("1" = 7%) is read by receiptTotals.
        number("vatRate", "ภาษีมูลค่าเพิ่ม", "%"),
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
        text("customer", "ลูกค้า"),
        { key: "customerAddress", label: "ที่อยู่ลูกค้า", type: "address" },
        text("customerTaxId", "เลขผู้เสียภาษีลูกค้า"),
        { key: "items", label: "รายการสินค้า", type: "receiptLines" },
        number("vatRate", "ภาษีมูลค่าเพิ่ม", "%"),
        { key: "remark", label: "หมายเหตุ", type: "textarea" },
        text("signer", "ชื่อผู้เสนอราคา"),
        text("signerPosition", "ตำแหน่ง"),
      ];
    case "pay": {
      // Owner: every category. Branch: its four (V2-ACC).
      const categories = payCategories(db.config).filter(
        (c) =>
          (by.role !== "branch" || branchCategories.includes(c.id)) &&
          // ค่าแรง is jotted on the expense form; an older payroll payment keeps its category.
          ((!c.removed && c.id !== payrollCategory) || c.id === kept.category),
      );
      // Laid out as the expense form: the bill type first, the amount among the details.
      return [
        sourceField(kept),
        // The Owner's payment of one PO; a branch's copy holds none.
        ...(by.role === "branch" ? [] : [poLotField(db)]),
        core({
          key: "category",
          label: "ประเภท",
          type: "select",
          search: true,
          options: categories.map((c) => ({ value: c.id, label: c.name })),
        }),
        core(number("amount", "ยอดจ่าย", "บาท", { group: "detail" })),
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
              .map((m) => ({ value: m.id, label: m.name })),
          ],
        },
        number("qty", "จำนวน", undefined, {
          when: isStock,
          hint: "จำนวนที่ใส่จะเข้าสต๊อกของสาขาทันที",
        }),
        {
          // A branch account pays into its own stock.
          key: "branch",
          label: "สาขา",
          type: "select",
          when: (values) => isStock(values) && by.role !== "branch",
          // Any point of a live project: its stock is where the payment's quantity goes.
          options: live(projects(db.config))
            .flatMap((p) => p.points)
            .map((pt) => ({ value: pt.id, label: pt.name })),
        },
        text("supplier", "ผู้ขาย / ร้านค้า", {
          type: "select",
          search: true,
          options: choices(
            [
              ...new Set([...liveSuppliers(db.config), kept.supplier || ""]),
            ].filter(Boolean),
          ),
        }),
        text("payer", "ผู้จ่าย / ผู้สำรองจ่าย", {
          group: "detail",
          // The shop pays every bill: asked no more; an older note's payer stands.
          when: (values) => !!(values.payer || kept.payer),
          options: known(
            db,
            [companyPayer],
            ["pay", "payer"],
            ["sale", "payer"],
          ),
        }),
        file("เอกสารแนบ"),
        ...more(
          number("fullAmount", "ยอดบิลเต็ม (จ่ายบางส่วน)", "บาท", {
            group: "extra",
            hint: "สำหรับการจ่ายบางส่วนหรือมัดจำ",
          }),
          note,
        ),
      ];
    }
    /* A point's sale of a day (2026-12-13, the mockup's table): pieces per menu × channel of the
     * point (`pointMenus`), gift pieces per menu, who got them, the money each channel of the
     * point reported, a proof. A day it did not sell is the same note with `closed` (`mutate`
     * checks the day). A field the point no longer offers stands on a note that holds it. */
    case "sale": {
      const channels = salesChannels(db.config);
      const name = (key: string) =>
        channels.find((c) => c.key === key)?.name ?? key;
      const list = products(db.config);
      const menus = pointMenus(db.config, by.branch ?? "");
      const grid = menus.flatMap(({ product, channels: sold }) => [
        ...sold.map((key) =>
          count(
            saleQtyKey(product.id, key),
            `${product.name} · ${name(key)}`,
            product.unit,
          ),
        ),
        count(giftKey(product.id), `กล่องแจก ${product.name}`, product.unit),
      ]);
      const extra = Object.keys(kept)
        .filter(
          (key) =>
            /^(qty|gift)\./.test(key) &&
            kept[key] &&
            !grid.some((f) => f.key === key),
        )
        .map((key) =>
          count(key, list.find((p) => key.split(".")[1] === p.id)?.name ?? key),
        );
      const reported = [
        ...(pointOf(db.config, by.branch ?? "")?.channels ?? []).filter((key) =>
          channels.some((c) => c.key === key && !c.removed),
        ),
        ...channels.map((c) => c.key).filter((key) => kept[key]),
      ];
      // A note saved before the lines (2026-12-13) keeps its own fields, read and edited.
      const old = [
        ...productFields(db, kept),
        number(saleTotal.key, saleTotal.name, "บาท"),
        number("expense", "ค่าใช้จ่ายสาขา", "บาท"),
      ]
        .filter((f) => kept[f.key])
        .map((f) => ({ ...f, core: false }));
      return [
        ...grid,
        ...extra,
        ...old,
        text("giftTo", "กล่องแจกให้ใคร"),
        ...[...new Set(reported)].map((key) =>
          number(key, `ยอดตามรายงาน ${name(key)}`, "บาท"),
        ),
        { key: "closed", label: "ไม่มีขาย", hidden: true },
        ...more(file("หลักฐานยอดขาย"), note),
      ];
    }
    case "receive":
      return [
        // On a Lot รมควัน the meat is the Lot's kind.
        ...(lotId ? [] : meatTypeField(db, kept, true, "cooked")),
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
        text("reporter", "ผู้บันทึก"),
        note,
      ];
    // One row of the material list: `id` empty adds it, an id of the list changes that row.
    case "stockItem":
      return [
        text("id", "รหัสรายการ"),
        text("name", "ชื่อรายการ"),
        text("unit", "หน่วย"),
      ];
    case "expense": {
      // A type of an older note that the form no longer offers stands, its item typed.
      const types: string[] = [...expenseTypes];
      if (kept.itemType && !types.includes(kept.itemType))
        types.push(kept.itemType);
      // ค่าแรง: the employee's name is typed (there is no employee list yet), as อื่นๆ is.
      const listed = types.slice(0, 5).filter((type) => type !== labourType);
      const bought = (values: Values) => expenseBought(values.itemType);
      // ถอนทุน: the owner's money out, of no item, project or place; who goes in รายละเอียด.
      const capital = (values: Values) => values.itemType === capitalOutType;
      const asset = (values: Values) => values.itemType === assetType;
      return [
        // A PO row is worked out from the log: a hand-jotted row is one of the others.
        sourceField(kept),
        text("payer", "ผู้สำรองจ่าย", {
          group: "detail",
          // Only an older สำรองจ่าย note that names its payer: nobody advances the shop's money.
          when: (values) =>
            values.source === "advance" && !!(values.payer || kept.payer),
        }),
        text("reference", "เลขที่อ้างอิง (PO / ใบเสร็จ)", { group: "extra" }),
        core({
          ...select(
            "itemType",
            "ประเภท",
            Object.fromEntries(types.map((type) => [type, type])),
          ),
        }),
        // The item comes from the type's list; อื่นๆ is typed. A new type empties it (Composer).
        ...listed.map((type) =>
          text("item", "รายการ", {
            type: "select",
            options: expenseItems(db, kept, type),
            when: (values) => values.itemType === type,
            hint:
              type === packagingType ||
              type === ingredientType ||
              type === assetType
                ? "เพิ่มรายการใหม่ที่หน้าตั้งค่า"
                : "ยังไม่มีรายการให้เลือก",
          }),
        ),
        // Typed: อื่นๆ, ค่าแรง (the employee) and a type no longer offered.
        text("item", "รายการ", {
          when: (values) =>
            !!values.itemType &&
            !listed.includes(values.itemType) &&
            !capital(values),
        }),
        // ค่าแรง (Staff 2026-12-13): who of 「รายชื่อพนักงาน」 was paid; their name fills รายการ.
        text("staff", "พนักงาน", {
          type: "select",
          group: "extra",
          options: staffOptions(db, kept, () => true),
          when: (v) => v.itemType === labourType,
        }),
        number("amount", "ยอดจ่าย", "บาท", { group: "detail" }),
        number("qty", "จำนวน/น้ำหนัก", undefined, { when: bought }),
        // No สถานะ: an expense is paid; money owed comes from the POs.
        // บริษัท or a project by its name, in one pick: `mutate` saves it as purpose and project.
        { ...purposeField(db, "รายจ่ายของ", kept), when: (v) => !capital(v) },
        // Investment (2026-12-13): spent from the capital, by category; ถอนทุน never is.
        select("investCategory", "ใช้เงินลงทุน (หมวด)", investCategories, {
          when: (v) => !capital(v),
          group: "extra",
        }),
        // Where what was bought is kept or stands; none typed (an old row) is the central warehouse.
        placeField(db, "warehouse", "สถานที่", { when: (v) => !capital(v) }),
        // An asset (Accounting 2026-12-12, the mockup's register): its kind, when it went into
        // use, its own life and salvage value, and its sale or write-off (`assetTerms`).
        select(
          "assetKind",
          "ประเภทสินทรัพย์",
          Object.fromEntries(
            Object.entries(assetKinds).map(([id, k]) => [id, k.label]),
          ),
          { when: asset, group: "extra" },
        ),
        { ...date("inUse", "วันที่เริ่มใช้งาน"), when: asset, group: "extra" },
        number("assetLife", "อายุการใช้งาน", "เดือน", {
          when: asset,
          group: "extra",
          integer: true,
        }),
        number("salvage", "มูลค่าซาก", "บาท", { when: asset, group: "extra" }),
        {
          ...date("disposedOn", "วันที่ขาย / ตัดจำหน่าย"),
          when: asset,
          group: "extra",
        },
        number("disposedFor", "ขายได้ (ทิ้งหรือเสียหายใส่ 0)", "บาท", {
          when: (v) => asset(v) && !!v.disposedOn,
          group: "extra",
        }),
        text("vendor", "ผู้ขาย / ร้านค้า", {
          group: "extra",
          when: bought,
          type: "select",
          options: choices(
            [
              ...new Set([...liveSuppliers(db.config), kept.vendor || ""]),
            ].filter(Boolean),
          ),
        }),
        text("detail", "รายละเอียด / สเปก", {
          group: "extra",
          when: (v) => bought(v) || capital(v),
        }),
        file("เอกสารแนบ"),
        ...more(linkField, note),
      ];
    }
    /* Money in (V2-PAY-09). รับเงินค่าขาย is the cash a channel paid for sales the branches
     * already jotted: it names the channel, and is never revenue again. */
    case "income": {
      // เงินลงทุน: the owner's capital in, of no branch, project or channel; who goes in รายละเอียด.
      const trade = (values: Values) => values.incomeType !== "capital";
      return [
        select("incomeType", "ประเภท", incomeTypes),
        select(
          "channel",
          "ช่องทางขาย",
          Object.fromEntries(
            salesChannels(db.config)
              // A direct channel (QR) is received with its sale: no income note for it.
              .filter(
                (c) =>
                  (!c.removed && c.settle !== "direct") ||
                  c.key === kept.channel,
              )
              .map((c) => [c.key, c.name]),
          ),
          { when: (values) => values.incomeType === "sales" },
        ),
        // Booth cash handed over (a `handover` channel): the point that held it (`boothCash`).
        text("point", "จุดขายที่นำส่ง", {
          type: "select",
          group: "extra",
          when: (values) => values.incomeType === "sales",
          options: [
            ...new Set([
              ...live(projects(db.config)).flatMap((p) =>
                p.points.map((pt) => pt.id),
              ),
              ...(kept.point ? [kept.point] : []),
            ]),
          ].map((value) => ({ value, label: placeName(db.config, value) })),
        }),
        text("reference", "เลขที่อ้างอิง", { group: "extra" }),
        // Core and must-fill on every income (Accounting 2026-12-07); `mutate` still lets an
        // older sales receipt naming its channel keep it empty.
        core(
          text("item", "รายการ", {
            type: "select",
            // The branch the money is of, or อื่นๆ; an older note keeps its own.
            options: choices(
              [
                ...new Set([
                  ...live(projects(db.config)).flatMap((p) =>
                    p.points.map((pt) => pt.name),
                  ),
                  "อื่นๆ",
                  kept.item || "",
                ]),
              ].filter(Boolean),
            ),
            when: trade,
          }),
        ),
        // No สถานะ: money in is jotted once it is in hand (nothing is awaited, nothing cancelled).
        core(number("amount", "ยอดรับ", "บาท", { group: "detail" })),
        // As the expense form's รายจ่ายของ: บริษัท or a project by its name, split by `mutate`.
        { ...purposeField(db, "รายรับของ", kept), when: trade },
        // Saved as the channel's name, as the ledger reads it (an older typed one stands).
        text("customer", "รับจาก", {
          group: "extra",
          when: trade,
          type: "select",
          options: choices(
            salesChannels(db.config)
              .filter((c) => !c.removed || c.name === kept.customer)
              .map((c) => c.name),
          ),
        }),
        text("detail", "รายละเอียด", { group: "extra" }),
        file("เอกสารแนบ"),
        ...more(linkField, note),
      ];
    }
    case "transfer":
      // Smoked meat (jotted on its PO รมควัน): from where it is kept at Foodiva to a point.
      if (lotId)
        return [
          core(
            select(
              "to",
              "สาขาปลายทาง",
              Object.fromEntries(
                live(projects(db.config)).flatMap((p) =>
                  p.points.map((pt) => [pt.id, pt.name]),
                ),
              ),
            ),
          ),
          core(number("qty", "น้ำหนัก", "กก.")),
          note,
        ];
      return [
        core(
          text("item", "รายการ", {
            // Searched by name or code: every item of Inventory's Stock and Inventory tables,
            // each kind of meat (no PO: one pooled stock, `transferItem`) then the catalogue.
            // Only one of them stands (`mutate` checks).
            strict: true,
            options: [
              ...meatTypes(db.config)
                .filter((t) => !t.removed || t.id === kept.meatType)
                .map((t) => ({ value: t.name, label: t.name, hint: t.code })),
              // An edited meat's name is among the meats, not 「รายการเดิม」.
              ...skuOptions(db, kept.meatType ? { ...kept, item: "" } : kept),
            ],
          }),
        ),
        core(placeField(db, "from", "ต้นทาง")),
        core(placeField(db, "to", "ปลายทาง")),
        core(number("qty", "จำนวน")),
        note,
      ];
    case "transferReceive":
      return [
        {
          key: "transferId",
          label: "รายการที่ย้าย",
          type: "select",
          search: true,
          // Every transfer sent to the branch (to any, for another reader), so a saved
          // receipt still reads; `mutate` takes only one still waiting.
          options: entries(db, "transfer")
            .filter((e) => by.role !== "branch" || e.values.to === by.branch)
            .map((e) => ({
              value: e.id,
              label: [e.values.itemName, e.values.qty, dateLabel(e.date)]
                .filter(Boolean)
                .join(" · "),
            })),
        },
        // T10: what arrived (0 up to the quantity sent; empty is all of it) and who took it.
        core(number("receivedQty", "จำนวนที่รับ")),
        core(text("receiver", "ผู้รับ")),
        // 2026-12-13: a receipt short of what was sent says why here (mutate).
        { ...note, label: "หมายเหตุ / เหตุผลถ้ารับไม่ครบ" },
        file("หลักฐานการรับ"),
        // Filled only by the Owner, by editing the receipt: it closes ค้างตรวจ (mutate).
        text("checkNote", "ผลตรวจส่วนต่าง", { type: "textarea", more: true }),
      ];
    /* 2026-12-13: what one item counted at one place. A point counts its own (its account,
     * or the Owner for it); the Owner the central warehouse too. `mutate` stamps the system's
     * figure then (`before`), the code and the name; a difference or a damaged unit needs a
     * reason, 「อื่น ๆ」 a note. The Owner sends it back by editing in `recountNote`. */
    case "stockCount":
      return [
        {
          key: "place",
          label: "จุดเก็บที่นับ",
          type: "select",
          options: (by.role === "branch"
            ? [by.branch ?? ""]
            : placesOf(db.config)
          ).map((value) => ({ value, label: placeName(db.config, value) })),
        },
        {
          key: "item",
          label: "รายการ",
          type: "select",
          search: true,
          options: inventoryItems(db)
            .filter((item) => !item.removed || item.id === kept.item)
            .map((item) => ({ value: item.id, label: item.name })),
        },
        number("qty", "นับได้ (ของดี)"),
        number("damaged", "เสียหาย"),
        select(
          "reason",
          "เหตุผล",
          Object.fromEntries(countReasons.map((r) => [r, r])),
        ),
        text("note", "รายละเอียด / หลักฐาน"),
        file("หลักฐานการนับ"),
        number("before", "ยอดตามระบบ", undefined, {
          signed: true,
          hidden: true,
        }),
        // Filled only by the Owner, by editing the count: it asks for a recount (mutate).
        text("recountNote", "เหตุผลให้นับใหม่", {
          type: "textarea",
          more: true,
        }),
      ];
    /* Staff 2026-12-13: a daily staff member's day at one place (a point its own; the Owner
     * any), full or half, and OT hours. `mutate` refuses a monthly or deleted member and a
     * second day of one member on one date. */
    case "workDay":
      return [
        // Not core: none may be left for later (mutate refuses an empty one).
        {
          key: "staff",
          label: "พนักงาน",
          type: "select",
          options: staffOptions(db, kept, (s) => s.type === "daily"),
        },
        {
          key: "place",
          label: "ทำงานที่",
          type: "select",
          options: (by.role === "branch"
            ? [by.branch ?? ""]
            : placesOf(db.config)
          ).map((value) => ({ value, label: placeName(db.config, value) })),
        },
        select("days", "วัน", { "1": "เต็มวัน", "0.5": "ครึ่งวัน" }),
        number("ot", "OT", "ชม."),
        note,
      ];
    /* A supply PO (Inventory 2026-12-13): the seller, where it is delivered (the central
     * warehouse or a point that has not ended) and its lines, edited on the Inventory tab
     * 「สั่งซื้อและรับของ」 only (`hidden` here). `cancelled` "1" is its 「ยกเลิก」. mutate checks
     * the lines and issues `orderNumber` (PS-YYYY-NNNN). */
    case "supplyOrder":
      return [
        text("supplier", "ผู้ขาย", {
          type: "select",
          search: true,
          options: choices(
            [
              ...new Set([...liveSuppliers(db.config), kept.supplier ?? ""]),
            ].filter(Boolean),
          ),
        }),
        {
          key: "to",
          label: "ส่งของที่",
          type: "select",
          // A point that ended is refused by mutate, on the PO's date.
          options: [
            ...new Set([...placesOf(db.config), ...(kept.to ? [kept.to] : [])]),
          ].map((value) => ({ value, label: placeName(db.config, value) })),
        },
        { key: "lines", label: "รายการ", type: "supplyLines", hidden: true },
        note,
        { key: "cancelled", label: "ยกเลิก", hidden: true },
      ];
    /* Its one receipt: the PO, the qty of each line that came in and its expiry (the dialog
     * of the Inventory tab, `hidden` here), the seller's invoice number. */
    case "supplyReceive":
      return [
        {
          key: "orderId",
          label: "ใบสั่งซื้อ",
          type: "select",
          hidden: true,
          options: entries(db, "supplyOrder").map((e) => ({
            value: e.id,
            label: e.values.orderNumber ?? "",
          })),
        },
        {
          key: "lines",
          label: "รายการที่รับ",
          type: "supplyLines",
          hidden: true,
        },
        text("invoiceNumber", "เลขที่ Invoice ผู้ขาย"),
        note,
      ];
  }
}
/** The storage folder a file of a `kind` note goes to (attachment-store.ts): the kind, but a
 *  payroll receipt goes to `payroll` (Owner only), a Foodiva invoice to `foodivaConfirm`, a
 *  ledger expense's or income's document to `purchase` and a sale's proof to `pay`. The storage
 *  policies list the folders each role may write (a folder they do not list is refused with a
 *  400): a branch `pay` and `transferReceive`, the Owner also `stockAdjust` and
 *  `transferReceive` (20261212000001_attachments_count_receipt.sql). */
export const attachmentFolder = (kind: NoteKind, values: Values) =>
  kind === "pay" && values.category === payrollCategory
    ? "payroll"
    : kind === "meatInvoice"
      ? "foodivaConfirm"
      : kind === "expense" || kind === "income"
        ? "purchase"
        : kind === "sale"
          ? "pay"
          : kind;
/** What a new form of `kind` starts with; every other field starts empty. With `config`, a
 *  return's shippingFee starts at the Settings round trip (mutate fills it in when left empty). */
export function defaults(kind: NoteKind, config?: Values): Values {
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
  if (kind === "purchase")
    return {
      supplier: config ? liveSuppliers(config)[0] : "Foodiva",
      ...(meatType ? { meatType } : {}),
      ...buyer,
    };
  if (kind === "smokeOrder")
    return {
      ...buyer,
      smoker: "Chef House",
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
  if (kind === "transfer") return { from: "central" };
  if (kind === "dispatch")
    return { origin: "กรุงเทพฯ", destination: "เชียงใหม่" };
  if (kind === "return")
    return {
      origin: "เชียงใหม่",
      destination: "กรุงเทพฯ",
      ...(config?.shippingFee ? { shippingFee: config.shippingFee } : {}),
    };
  return {};
}
