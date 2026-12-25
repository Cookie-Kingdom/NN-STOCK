/** `mutate`: the only way to change the database. A note is checked by one pass over its
 *  form's fields (`fields` in forms.ts). It refuses (a thrown Error with a Thai message) only
 *  what would make the log wrong: a future or bad date, a typed value that is not a number (or
 *  past 2 decimals: `typedFigure`), a note the account may not jot, a lot
 *  or a choice that is not there (V2-RUL-01), a weight or stock balance taken below 0
 *  (`balanceBlock`, 2026-12-18). An empty core field is saved and listed in `missing`
 *  (V2-RUL-02); nothing else is checked or warned. */
import { fields, type Field } from "../forms";
import { retainedAccounting } from "./imported-accounting";
import { dateLabel, today } from "../format";
import { Money, Quantity, Weight, kgUnit } from "../units";
import { newId } from "../id";
import {
  batchKinds,
  boxProduct,
  lastProductCode,
  productCodeText,
  codeNumber,
  codeText,
  lastCode,
  stampedCodes,
  ingredientList,
  placeLabel,
  isIngredientItem,
  products,
  listNameError,
  normName,
  branches,
  changeKinds,
  editLockedKeys,
  firstVendors,
  isNoteKind,
  isProductKey,
  productMoney,
  isFinishedItem,
  salesChannels,
  projects,
  newProjectSlug,
  reservedSlugs,
  isMeatEntry,
  isMeatItem,
  isRoundKind,
  meatItem,
  meatTypes,
  meatStage,
  live,
  kindInfo,
  kindsFor,
  legacySale,
  oncePerLotKinds,
  titles,
  lotMovableKinds,
  pack,
  places,
  payCategories,
  payrollCategory,
  seed,
  shopProject,
  suppliers,
  forgottenNames,
  type Remembered,
  type Actor,
  type Database,
  type Entry,
  type EntryKind,
  type Lot,
  type Material,
  type NoteKind,
  type Values,
  foodivaPlace,
  ingredientCode,
  finishedPrefix,
  finishedType,
  centralPlace,
} from "./model";
import {
  archivedLots,
  invoiceLineTerms,
  branchItem,
  lineMeatType,
  lotInfo,
  lotMeatType,
  noteTakes,
  skuBalance,
  skuEnds,
  branchEnds,
  buysStock,
  centralMeatEnds,
  type DayEnds,
  centralMeatStock,
  directMeatStock,
  decimal,
  defaultRound,
  dispatchLines,
  entries,
  expensePlace,
  isVoided,
  liveEntries,
  liveLots,
  lotLines,
  materialList,
  sheetItems,
  nextNumberPreview,
  oldCentral,
  orderLine,
  orderLineKeys,
  orderLines,
  type OrderKind,
  pendingTransfers,
  poInfo,
  poLines,
  purchaseLots,
  sameKg,
  shipments,
  smokeServiceRate,
} from "./derived";
import {
  isListedType,
  skuCatalogue,
  skuFor,
  skuItem,
  stockLines,
} from "./ledger";
import { editBlock, voidBlock } from "./visibility";
const forbidden = "บัญชีนี้ไม่มีสิทธิ์จดรายการนี้";
function assert(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}
const bahtUnit = "บาท";
/** A typed number as saved, "" for none, by the unit of its field: baht is Money, anything
 *  else a Quantity, 2 decimals at most either way. Below 0 only when `signed` (a change). Past
 *  the rules it is refused, never rounded. `stored`: what an edited note holds; left as it is,
 *  it stays (old data saved before the rules may break them). */
function typedFigure(
  label: string,
  unit: string | undefined,
  raw: string,
  signed = false,
  stored?: string,
): string {
  const value = raw.trim();
  if (!value) return "";
  if (stored !== undefined && value === String(stored).trim()) return value;
  const typed =
    unit === bahtUnit
      ? Money.parse(value, { label, signed })
      : Quantity.parse(value, { label, signed, unit });
  if (typeof typed === "string") throw new Error(typed);
  return String(typed instanceof Money ? typed.baht : typed.value);
}
const without = (values: Values, keys: string[]) =>
  Object.fromEntries(
    Object.entries(values).filter(([key]) => !keys.includes(key)),
  );
/** A real calendar day: 2026-02-31 fails the round trip. */
const isDay = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(value)) &&
  new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
/** The day an entry is filed under: not before the system existed and not in the future
 *  (Bangkok). Every month and stock walk compares these as strings. */
const firstDay = "2020-01-01";
function checkDay(value: string | undefined): asserts value {
  assert(value && isDay(value) && value >= firstDay, "เลือกวันที่");
  assert(value <= today(), "วันที่อยู่ในอนาคต เลือกวันนี้หรือวันก่อนหน้า");
}
/** The rows of a JSON list an edited note saved ([] for none or unreadable). */
const storedRows = (json = ""): Values[] => {
  try {
    const rows = JSON.parse(json);
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
};
/** A `poLines` field as saved: JSON `[{ poLotId, kg, poLineId? }]`, "" for no line. A PO must be
 *  one the field offers (or one the edited entry already had), a `poLineId` a line it has (none:
 *  `"L1"`), and each PO line is picked once; a kg is a number or left "" (not typed yet). */
function linesValue(
  db: Database,
  f: Field,
  raw: string,
  kept: string[],
  stored = "",
): string {
  if (!raw.trim()) return "";
  // The kg each PO line held as the edited note saved it, by PO and line.
  const before = new Map(
    storedRows(stored).map((row) => [
      `${row?.poLotId ?? ""} ${row?.poLineId || "L1"}`,
      String(row?.kg ?? ""),
    ]),
  );
  let rows: unknown;
  try {
    rows = JSON.parse(raw);
  } catch {}
  assert(Array.isArray(rows), `${f.label}: อ่านรายการไม่ได้`);
  const allowed = new Set([
    ...(f.options ?? []).map((option) => option.value),
    ...kept,
  ]);
  const seen = new Set<string>();
  const lines = rows.map((row) => {
    const poLotId = String(row?.poLotId ?? "");
    assert(allowed.has(poLotId), "ไม่พบ PO เนื้อที่เลือก");
    const poLineId = String(row?.poLineId ?? "").trim();
    assert(
      orderLine(db, poLotId, poLineId),
      "ไม่พบรายการเนื้อนี้ใน PO เนื้อที่เลือก",
    );
    const picked = `${poLotId} ${poLineId || "L1"}`;
    assert(!seen.has(picked), "เลือก PO เนื้อซ้ำในรายการเดียวกัน");
    seen.add(picked);
    return {
      poLotId,
      kg: typedFigure(
        f.label,
        kgUnit,
        String(row?.kg ?? ""),
        false,
        before.get(picked),
      ),
      ...(poLineId && { poLineId }),
    };
  });
  return lines.length ? JSON.stringify(lines) : "";
}
/** A `receiptLines` field as saved: JSON `[{ name, unit, qty, price }]`, "" for no line. A
 *  line left wholly empty is dropped; a qty or a price is a number or left "". A quotation's
 *  line keeps its `detail` when typed. */
function receiptLinesValue(f: Field, raw: string, stored = ""): string {
  if (!raw.trim()) return "";
  // Lines carry no id: the edited note's line at the same place.
  const before = storedRows(stored);
  let rows: unknown;
  try {
    rows = JSON.parse(raw);
  } catch {}
  assert(Array.isArray(rows), `${f.label}: อ่านรายการไม่ได้`);
  const lines = rows
    .map((row, at) => {
      const text = (key: string) => String(row?.[key] ?? "").trim();
      const was = (key: string) =>
        before[at]?.[key] === undefined ? undefined : String(before[at][key]);
      return {
        name: text("name"),
        ...(text("detail") && { detail: text("detail") }),
        unit: text("unit"),
        // A count whatever its unit is called (even "บาท"): never read as money.
        qty: typedFigure("จำนวน", "", text("qty"), false, was("qty")),
        price: typedFigure(
          "ราคาต่อหน่วย",
          bahtUnit,
          text("price"),
          false,
          was("price"),
        ),
      };
    })
    .filter((line) => Object.values(line).some(Boolean));
  return lines.length ? JSON.stringify(lines) : "";
}
/** What a number of a PO line or a meat invoice line is called in a refusal. */
const lineNumbers: Values = {
  orderedKg: "น้ำหนักเนื้อ",
  slicedKg: "น้ำหนักเนื้อสไลด์",
  wasteKg: "น้ำหนักเนื้อรอรับ",
  price: "ราคา / กก.",
  rawKg: "น้ำหนักที่สั่งรมควัน",
};
/** A typed number of a line: trimmed, a number or "" (`typedFigure`; the price is baht). */
const lineNumber = (key: string, raw: unknown, stored?: string) =>
  typedFigure(
    lineNumbers[key] ?? key,
    key === "price" ? bahtUnit : kgUnit,
    String(raw ?? ""),
    false,
    stored,
  );
/** A PO's lines as saved (`items`): JSON `[{ id, ...orderLineKeys }]` (keys left empty dropped),
 *  "" for none. A line left wholly empty is dropped; a kg or a price is a number or ""; every
 *  line has a raw kind of meat, a PO รมควัน line's output is cooked (a kind the edited PO's same
 *  line already had stands, even one Settings removed since). A line keeps its id; a new one gets
 *  `L<highest + 1>`, past every id the PO had, so a removed line's id is never reused. */
function orderLinesValue(
  db: Database,
  kind: OrderKind,
  raw: string,
  kept: Values,
): string {
  if (!raw.trim()) return "";
  let rows: unknown;
  try {
    rows = JSON.parse(raw);
  } catch {}
  assert(Array.isArray(rows), "รายการสินค้า: อ่านรายการไม่ได้");
  const had = Object.keys(kept).length ? orderLines(kept, kind) : [];
  const idNumber = (id: unknown) =>
    Number(/^L(\d+)$/.exec(String(id ?? ""))?.[1] ?? 0);
  let high = Math.max(
    0,
    ...had.map((line) => idNumber(line.id)),
    ...rows.map((row) => idNumber(row?.id)),
  );
  const types = meatTypes(db.config);
  const stageOk = (id = "", stage: "raw" | "cooked", previous?: string) =>
    !id ||
    id === previous ||
    types.some((t) => t.id === id && t.stage === stage && !t.removed);
  const seen = new Set<string>();
  const lines = rows
    .map((row) => {
      const line: Values = {};
      for (const key of orderLineKeys[kind])
        line[key] =
          key in lineNumbers
            ? lineNumber(
                key,
                row?.[key],
                had.find((l) => l.id === String(row?.id ?? ""))?.[key],
              )
            : String(row?.[key] ?? "").trim();
      return { row, line };
    })
    .filter(({ line }) => Object.values(line).some(Boolean))
    .map(({ row, line }) => {
      let id = String(row?.id ?? "");
      if (!/^L\d+$/.test(id) || seen.has(id)) id = `L${++high}`;
      seen.add(id);
      const before = had.find((l) => l.id === id);
      assert(line.meatType, "เลือกเนื้อดิบให้ครบทุกรายการ");
      assert(stageOk(line.meatType, "raw", before?.meatType), "เลือกเนื้อดิบ");
      assert(
        stageOk(line.outputMeatType, "cooked", before?.outputMeatType),
        "เลือกเนื้อปรุงสุก",
      );
      return {
        id,
        ...Object.fromEntries(Object.entries(line).filter(([, v]) => v)),
      };
    });
  return lines.length ? JSON.stringify(lines) : "";
}
/** A meat invoice's per-line terms as saved (`lineTerms`): JSON `{ [lineId]: { orderedKg?,
 *  wasteKg?, price? } }` over lines the PO has, numbers only, empty ones dropped; "" for none. */
function lineTermsValue(
  db: Database,
  lotId: string,
  raw: string,
  kept = "",
): string {
  const before = invoiceLineTerms(kept);
  if (!raw.trim()) return "";
  let terms: unknown;
  try {
    terms = JSON.parse(raw);
  } catch {}
  assert(
    terms && typeof terms === "object" && !Array.isArray(terms),
    "รายการตาม Invoice: อ่านรายการไม่ได้",
  );
  const ids = new Set(lotLines(db, lotId).map((line) => line.id));
  const out: Record<string, Values> = {};
  for (const [id, row] of Object.entries(terms as Record<string, Values>)) {
    assert(ids.has(id), "ไม่พบรายการเนื้อนี้ใน PO เนื้อ");
    const line: Values = {};
    for (const key of ["orderedKg", "wasteKg", "price"]) {
      const value = lineNumber(key, row?.[key], before[id]?.[key]);
      if (value) line[key] = value;
    }
    if (Object.keys(line).length) out[id] = line;
  }
  return Object.keys(out).length ? JSON.stringify(out) : "";
}
/** Whether a live note takes from line `lineId` of PO `lotId`: a dispatch's `poLines` row (a PO
 *  เนื้อ line), a dispatch, a branch's receipt or an Owner's transfer (a PO รมควัน line; a round
 *  step goes by its dispatch). A note naming no line is of `"L1"`. */
function lineUsed(
  db: Database,
  kind: OrderKind,
  lotId: string,
  lineId: string,
) {
  const of = (id?: string) => (id || "L1") === lineId;
  if (kind === "purchase")
    return entries(db, "dispatch").some((e) =>
      dispatchLines(e.values).some(
        (row) => row.poLotId === lotId && of(row.poLineId),
      ),
    );
  return (["dispatch", "receive", "transfer"] as const).some((k) =>
    entries(db, k, lotId).some((e) => of(e.values.lineId)),
  );
}
/** The kg of a saved `poLines` value, added up. */
const linesKg = (value = "") =>
  Quantity.sum(
    poLines(value).map((line) => line.kg),
    kgUnit,
  );
const centralGoods =
  "ของเข้าคลังกลางให้จดเป็นค่าใช้จ่ายของบริษัทส่วนกลาง ถ้าซื้อให้ร้านให้เลือกคลังสาขา";
/** What a refused choice is called, per select. */
const selectError: Record<string, string> = {
  poLotId: "ไม่พบ PO เนื้อที่เลือก",
  dispatchId: "ไม่พบรอบส่งไปรมควันนี้ใน PO รมควันที่เลือก",
  category: "เลือกหมวด",
  item: "เลือกรายการ",
  branch: "เลือกสาขา",
  from: "ไม่พบคลังต้นทางที่เลือก",
  to: "ไม่พบคลังปลายทางที่เลือก",
  transferId: "ไม่พบรายการจัดสรรที่รอสาขานี้ยืนยันรับ",
};
/** A note's values as saved: one pass over the kind's fields for `by` (on `lotId`). A field
 *  whose `when` is false is dropped; a typed number, date, time or choice must be one; an
 *  empty core field is listed in `missing`. Then the numbers the web issues itself, kept when
 *  `input` already has one (an edit). `kept`: the values an edit started from, whose choices
 *  still stand even if Settings or the POs no longer offer them. */
function noteValues(
  db: Database,
  by: Actor,
  kind: NoteKind,
  input: Values,
  date: string,
  lotId: string,
  kept: Values = {},
): Values {
  const v: Values = {};
  const missing: string[] = [];
  if (kind === "daily") {
    const allowed = new Set(sheetItems(db, "meat").map((row) => row.id));
    for (const [key, value] of Object.entries(input)) {
      const id = /^(received|used|waste|reason)\.(.+)$/.exec(key)?.[2];
      if (id && isMeatItem(id) && value && value !== kept[key])
        assert(allowed.has(id), "เลือกเนื้อปรุงสุก");
    }
  }
  // A round step left with no round goes on the newest one still missing it (defaultRound).
  if (isRoundKind(kind) && !input.dispatchId && lotId)
    input = { ...input, dispatchId: defaultRound(db, lotId, kind)?.id ?? "" };
  // The waste received starts at what the PO เนื้อ (or its invoice) says.
  if (kind === "ownerWasteReceive" && !input.receivedKg?.trim() && lotId) {
    const waste = poInfo(db, lotId).wasteKg;
    if (!waste.isZero())
      input = { ...input, receivedKg: String(waste.rounded().value) };
  }
  // A dispatch saved with one `poLotId` (before several POs) is edited as one line.
  if (kind === "dispatch" && input.poLines === undefined && input.poLotId)
    input = {
      ...input,
      poLines: JSON.stringify([
        { poLotId: input.poLotId, kg: input.dispatchKg ?? "" },
      ]),
    };
  for (const f of fields(kind, db, by, lotId, kept)) {
    if (f.when && !f.when(input)) continue;
    let value = (input[f.key] ?? "").trim();
    if (value && f.type === "number")
      value = typedFigure(f.label, f.unit, value, f.signed, kept[f.key]);
    // An old note's fraction stays as saved when its edit leaves it unchanged.
    if (value && f.integer && value !== kept[f.key]?.trim())
      assert(Number.isInteger(Number(value)), `${f.label}: ใส่จำนวนเต็ม`);
    if (value && f.type === "date") assert(isDay(value), `เลือก${f.label}`);
    if (value && f.type === "time")
      assert(
        /^([01]\d|2[0-3]):[0-5]\d$/.test(value),
        "กรอกเวลาเป็น HH:mm เช่น 08:00",
      );
    if (value && f.type === "select" && value !== kept[f.key])
      assert(
        f.options?.some((option) => option.value === value),
        // A category in Settings that this account's form does not offer (V2-ACC-02, 07).
        f.key === "category" &&
          payCategories(db.config).some((c) => c.id === value)
          ? forbidden
          : kind === "expense" && value === centralPlace
            ? centralGoods
            : (selectError[f.key] ?? `เลือก${f.label}`),
      );
    // The bytes (until persistence moves them to storage) and where they went.
    if (f.type === "file")
      for (const suffix of ["Data", "StorageKey"])
        if (input[f.key + suffix]) v[f.key + suffix] = input[f.key + suffix];
    if (f.type === "poLines")
      value = linesValue(
        db,
        f,
        value,
        [
          ...poLines(kept[f.key]).map((line) => line.poLotId),
          ...(kept.poLotId ? [kept.poLotId] : []),
        ],
        // One saved with a `poLotId` of its own: its whole weight is that PO's line.
        kept[f.key] ||
          JSON.stringify([{ poLotId: kept.poLotId, kg: kept.dispatchKg }]),
      );
    if (f.type === "receiptLines")
      value = receiptLinesValue(f, value, kept[f.key]);
    if (f.core && !value) missing.push(f.key);
    v[f.key] = value;
  }
  const edit = Object.keys(kept).length > 0;
  /* A PO's lines (`items`): line 1 is mirrored into the top-level keys the single-line PO kept,
   * so a reader of those (a label, an old page) reads line 1; `missing` lists a key any line
   * lacks. A PO with no `items` is one line of those keys, as before. */
  if (
    (kind === "purchase" || kind === "smokeOrder") &&
    input.items !== undefined
  ) {
    v.items = orderLinesValue(db, kind, input.items, kept);
    if (v.items) {
      const lines = orderLines(v, kind);
      for (const key of orderLineKeys[kind]) {
        v[key] = lines[0][key];
        if (missing.includes(key)) missing.splice(missing.indexOf(key), 1);
      }
      const cooked = meatTypes(db.config).some(
        (t) => t.stage === "cooked" && !t.removed,
      );
      const core =
        kind === "purchase"
          ? ["orderedKg", "price"]
          : ["rawKg", ...(cooked ? ["outputMeatType"] : [])];
      for (const key of core)
        if (lines.some((line) => !line[key])) missing.push(key);
    }
  }
  // A meat invoice's own kg and price per line of its PO (blank: the PO line's).
  if (kind === "meatInvoice" && input.lineTerms !== undefined)
    v.lineTerms = lineTermsValue(db, lotId, input.lineTerms, kept.lineTerms);
  /* The PO รมควัน line a dispatch, a branch's receipt or a transfer of smoked meat takes from:
   * the one picked, else the one an edit had, else the lot's only line. A note saved before
   * lines names none: it is of "L1". */
  if (
    lotId &&
    (kind === "dispatch" || kind === "receive" || kind === "transfer")
  ) {
    const lines = lotLines(db, lotId);
    const lineId =
      input.lineId?.trim() ||
      kept.lineId ||
      (edit ? "L1" : lines.length === 1 ? lines[0].id : "");
    assert(lineId, "เลือกรายการเนื้อใน PO รมควัน");
    assert(
      lines.some((line) => line.id === lineId),
      "ไม่พบรายการเนื้อนี้ใน PO รมควัน",
    );
    if (lines.length > 1 || lineId !== "L1" || kept.lineId) v.lineId = lineId;
    // Resolved here, so a line field the form left empty is not "ยังไม่ได้จด".
    if (missing.includes("lineId"))
      missing.splice(missing.indexOf("lineId"), 1);
  }
  // V2-CAL-01: money from the old books is no form field, so nobody jots it; an edit keeps
  // it, and it stands for the channel money the form asks for.
  // Tubes sold apart had a field of their own once: an edit keeps what such a note took.
  if ((kind === "sale" || kind === "influencerBox") && kept.chiliAddons)
    v.chiliAddons = kept.chiliAddons;
  if (kind === "sale" && kept[legacySale.key])
    v[legacySale.key] = kept[legacySale.key];
  // The products of a sale or a gift are one list: none is not jotted while any has a count.
  if (
    (kind === "sale" || kind === "influencerBox") &&
    Object.keys(v).some((key) => isProductKey(key) && v[key])
  ) {
    const at = missing.findIndex(isProductKey);
    if (at >= 0) missing.splice(at, 1);
  }
  if (isRoundKind(kind))
    assert(
      v.dispatchId,
      'PO รมควันนี้ยังไม่มีรอบส่งไปรมควัน ให้จด "ส่งไปรมควัน" ก่อน',
    );
  if (kind === "dispatch") {
    // A dispatchKg left empty is the lines' kg added up.
    const total = linesKg(v.poLines);
    if (!v.dispatchKg && !total.isZero()) {
      v.dispatchKg = String(total.value);
      missing.splice(missing.indexOf("dispatchKg"), 1);
    }
    // V2-LOT-03: the meat is from POs เนื้อ that add up to the weight sent, every kg typed.
    // Each PO เนื้อ line of the raw kind the PO รมควัน line sends.
    const rows: Values[] = v.poLines ? JSON.parse(v.poLines) : [];
    const inputType = orderLine(db, lotId, v.lineId)?.meatType;
    assert(
      rows.every(
        (row) =>
          orderLine(db, row.poLotId, row.poLineId)?.meatType === inputType,
      ),
      "เลือก PO เนื้อชนิดเดียวกับเนื้อดิบใน PO รมควัน",
    );
    assert(rows.length, "เลือก PO เนื้อที่ส่งไปรม");
    assert(
      rows.every((row) => row.kg !== ""),
      "ใส่น้ำหนัก (กก.) ของ PO เนื้อให้ครบทุกบรรทัด",
    );
    const sent = Weight.of(Number(v.dispatchKg) || 0);
    assert(
      sameKg(total, sent),
      `น้ำหนักจาก PO เนื้อรวม ${total.format()} ไม่เท่าน้ำหนักที่ส่ง ${sent.format()}`,
    );
  }
  if (kind === "daily") assert(v.sheet, "เลือกใบสต๊อก");
  const types = meatTypes(db.config);
  const checkStage = (
    id: string,
    stage: "raw" | "cooked",
    previous?: string,
  ) => {
    if (!id || id === previous) return;
    assert(
      types.some(
        (type) => type.id === id && type.stage === stage && !type.removed,
      ),
      stage === "raw" ? "เลือกเนื้อดิบ" : "เลือกเนื้อปรุงสุก",
    );
  };
  // A PO with lines checked them line by line (orderLinesValue).
  if ((kind === "purchase" || kind === "smokeOrder") && !v.items)
    checkStage(
      v.meatType || meatItem,
      "raw",
      kept.meatType || (Object.keys(kept).length ? meatItem : ""),
    );
  if (kind === "smokeOrder" && !v.items)
    checkStage(v.outputMeatType ?? "", "cooked", kept.outputMeatType);
  if (
    kind === "meatStock" ||
    (kind === "transfer" && !lotId) ||
    (kind === "receive" && !lotId)
  )
    checkStage(v.meatType ?? "", "cooked", kept.meatType);
  if (kind === "receive" && lotId) {
    // A legacy SO line without an output remains receivable under its historical kind.
    const output = orderLine(db, lotId, v.lineId)?.outputMeatType;
    if (output) checkStage(output, "cooked", edit ? output : "");
  }
  // A sales receipt goes by its channel (ledgerRows): its item may stay empty.
  if (kind === "income" && v.channel && missing.includes("item"))
    missing.splice(missing.indexOf("item"), 1);
  // Only what its form narrows the รายการ by.
  if (kind === "transfer") delete v.itemType;
  // Meat moved is named by its kind (below).
  if (kind === "transfer" && v.meatType && missing.includes("item"))
    missing.splice(missing.indexOf("item"), 1);
  if (missing.length) v.missing = missing.join(",");
  // The numbers the web issues itself; an edit keeps the one it has.
  if (kind === "smokeOrder")
    v.orderNumber =
      input.orderNumber || nextNumberPreview(db, "smokeOrder", date)!;
  // Rendered as a link: nothing but a web address (no `javascript:`).
  if (kind === "expense" || kind === "income")
    assert(
      !v.link || /^https?:\/\/\S+$/i.test(v.link),
      "ลิงก์เอกสารต้องขึ้นต้นด้วย http:// หรือ https://",
    );
  // V2-LED-03: an item of the catalogue (a material) has its code, any other item typed none;
  // an ingredient (วัตถุดิบ, added to its list by `mutate` first) its code.
  if (kind === "expense") {
    v.sku = skuFor(db, v.item, kept, v.itemType).sku;
    // The shop's goods go into a branch; what goes into คลังกลาง is the company's (`ownerOf`).
    if (
      v.purpose === "project" &&
      v.project === shopProject &&
      buysStock(v) &&
      !oldCentral(kept)
    )
      assert(branches.includes(v.warehouse), centralGoods);
  }
  if (kind === "meatStock") {
    assert(v.meatType, "เลือกชนิดเนื้อ");
    assert(
      v.qty && Number(v.qty) !== 0,
      "ใส่น้ำหนักที่เปลี่ยนแปลงมากกว่าหรือน้อยกว่า 0",
    );
    assert(v.note, "ใส่เหตุผลการเพิ่มหรือปรับยอดเนื้อ");
  }
  /** A place there is, or the one the note had, its project deleted since. */
  const isPlace = (key: string) =>
    places(db.config).includes(v[key]) ||
    (v[key] === kept[key] &&
      projects(db.config).some((p) => p.slug === v[key]));
  if (kind === "transfer" && !lotId && v.meatType) {
    // An old note's `foodivaPlace` (or none) is คลังกลาง, so an edit of it still saves.
    if (!v.from || v.from === foodivaPlace) v.from = centralPlace;
    assert(isPlace("from"), "เลือกต้นทาง");
    assert(isPlace("to"), "เลือกปลายทาง");
    assert(v.from !== v.to, "คลังต้นทางและปลายทางเป็นที่เดียวกันไม่ได้");
    assert(v.qty && Number(v.qty) > 0, "ใส่น้ำหนักมากกว่า 0");
    v.item = v.itemName = meatTypes(db.config).find(
      (type) => type.id === v.meatType,
    )!.name;
    v.sku = "";
  } else if (kind === "transfer" && lotId) {
    // Smoked meat, kg of its PO รมควัน, from its seller: no SKU, so no warehouse moves it.
    v.from = foodivaPlace;
    v.item =
      v.itemName = `เนื้อรมควัน ${db.lots.find((lot) => lot.id === lotId)?.poId ?? ""}`;
    v.sku = "";
  } else if (kind === "transfer") {
    assert(
      !v.from || v.from !== v.to,
      "คลังต้นทางและปลายทางเป็นที่เดียวกันไม่ได้",
    );
    // An item of the catalogue goes under the name it goes by now, with its code; any other
    // (a ledger item) as typed, with none, so no warehouse moves it. `itemName`: a branch's
    // copy has no catalogue to look an item up in.
    const item = skuItem(db, v.item, kept);
    v.item = v.itemName = item?.name ?? (v.item ?? "").trim();
    v.sku = item?.sku ?? "";
  }
  if (kind === "stockAdjust") {
    // One item of the catalogue, at one place, set to a balance, with a reason.
    assert(isPlace("warehouse"), "เลือกคลัง");
    // The item picked now; the kept code only when the item did not change (a renamed meat).
    const meat =
      types.find((type) => type.id === v.item) ??
      (norm(v.item) === norm(kept.item)
        ? types.find((type) => type.code === kept.sku)
        : undefined);
    if (meat)
      checkStage(meat.id, "cooked", kept.sku === meat.code ? meat.id : "");
    // `input.sku` (adjustStock) tells apart items of one name in different lists.
    const item = meat
      ? { name: meat.name, sku: meat.code }
      : (skuCatalogue(db).find(
          (i) => i.sku === input.sku && norm(i.name) === norm(v.item),
        ) ?? skuItem(db, v.item, kept));
    assert(item, "ไม่พบรายการนี้ ให้เลือกจากรายการที่มีอยู่");
    assert(v.qty?.trim(), "ใส่ยอดคงเหลือ");
    assert(v.note, "ใส่เหตุผลการปรับยอด");
    v.item = meat?.id ?? item.name;
    v.itemName = item.name;
    v.sku = item.sku;
  }
  // Issued by the web on the first save, never changed by an edit (it keeps the one it has).
  if (kind === "goodsReceipt")
    v.receiptNumber = kept.receiptNumber || nextNumberPreview(db, kind, date)!;
  if (kind === "quotation")
    v.quotationNumber =
      kept.quotationNumber || nextNumberPreview(db, kind, date)!;
  if (kind === "taxInvoice")
    v.taxInvoiceNumber =
      kept.taxInvoiceNumber || nextNumberPreview(db, kind, date)!;
  if (kind === "dispatch" || kind === "return")
    v.transferNumber =
      input.transferNumber || nextNumberPreview(db, kind, date)!;
  if (kind === "smokeOrder") {
    // The rate by the Settings tiers (of the whole PO's kg) unless one is typed; the estimate
    // is kg × rate.
    const kg = Quantity.sum(
      orderLines(v, "smokeOrder").map((line) =>
        Weight.of(Number(line.rawKg || 0)),
      ),
    );
    if (!v.serviceRate && !kg.isZero())
      v.serviceRate = String(smokeServiceRate(db.config, kg));
    v.estimatedCost =
      !kg.isZero() && v.serviceRate
        ? String(Money.of(kg.value * Number(v.serviceRate)).baht)
        : "";
  }
  // A round trip's shipping, both legs: the Settings default unless one is typed (0 is typed).
  if (kind === "return" && !v.shippingFee && db.config.shippingFee)
    v.shippingFee = db.config.shippingFee;
  if (kind === "expense" || kind === "income") {
    const original = retainedAccounting(input, kept, v);
    if (original) v.importedAccounting = original;
  }
  return v;
}
/** The lot a note of `kind` goes on: a live PO รมควัน for its kinds (or none, for a
 *  `receive`), a live PO เนื้อ for a PO เนื้อ's kinds. */
function lotOf(db: Database, kind: NoteKind, lotId: string) {
  // A transfer on a PO รมควัน moves its smoked meat; with none, a SKU.
  const on = kind === "transfer" ? "optional" : kindInfo[kind].lot;
  if (!on || (on === "optional" && !lotId)) return "";
  assert(
    (on === "po" ? purchaseLots(db) : shipments(db)).some(
      (lot) => lot.id === lotId,
    ),
    on === "po" ? "เลือก PO เนื้อ" : "เลือก PO รมควัน",
  );
  return lotId;
}
/** A PO's invoice is one (V2-LOT-09): a second live one on the lot is refused. */
function onceOnLot(db: Database, kind: EntryKind, lotId: string) {
  if (oncePerLotKinds.includes(kind))
    assert(
      !entries(db, kind, lotId).length,
      `PO นี้มี ${titles[kind].replace("บันทึก ", "")} แล้ว ให้แก้ไขรายการเดิมแทน`,
    );
}
/** Lot values never cached on a PO: bulky, or the entry's own bookkeeping. */
const uncached = ["attachmentData", "missing"];
/** Kinds a lot's cache is rebuilt for: a Lot's notes and the PO itself. No branch kind is
 *  among them, so a branch (which holds no Owner entries) never writes a lot. */
const lotKinds: EntryKind[] = [
  ...batchKinds,
  "smokeOrder",
  "purchase",
  "lotEdit",
];
/* A PO เนื้อ's own kinds never change its cache: it is the `purchase` entry's values. */
/** The lots whose cache a change to `entry` (as stored) reaches: the one it was recorded on,
 *  every lot an edit moved it from or to, and `more`. */
function cachedOn(db: Database, entry: Entry, ...more: (string | undefined)[]) {
  if (!lotKinds.includes(entry.kind)) return [];
  return [
    entry.lotId,
    ...db.entries
      .filter((e) => e.kind === "entryEdit" && e.values.targetId === entry.id)
      .flatMap((e) => [e.values.fromLotId, e.values.toLotId]),
    ...more,
  ].filter((id): id is string => !!id);
}
/** What a Lot รมควัน caches of its PO รมควัน: the kind of meat, for a branch, and with lines
 *  each line's kinds (`items`, no kg nor price: a branch picks the line it receives from). */
const lotCache = (v: Values): Values => ({
  ...(v.meatType && { meatType: v.meatType }),
  ...(v.outputMeatType && { outputMeatType: v.outputMeatType }),
  ...(v.items && {
    items: JSON.stringify(
      orderLines(v, "smokeOrder").map(({ id, meatType, outputMeatType }) => ({
        id,
        meatType,
        ...(outputMeatType && { outputMeatType }),
      })),
    ),
  }),
});
/** `lot` with its cache rebuilt from the live entries of `db`, the log after an edit, a
 *  delete or an undo. A PO: its live `purchase` entry's values. A Lot: its live `smokeOrder`'s
 *  `lotCache`. With no live entry left on it either is `deleted` (liveLots). */
function recached(db: Database, lot: Lot): Lot {
  // Its number: the latest live renumbering's (`lotEdit`), else the one it opened with.
  const renames = db.entries.filter(
    (e) => e.kind === "lotEdit" && e.values.targetLotId === lot.id,
  );
  const poId =
    renames.findLast((e) => !isVoided(db, e.id))?.values.poId ??
    renames[0]?.values.fromPoId ??
    lot.poId;
  const po = lot.kind ? undefined : entries(db, "purchase", lot.id).at(-1);
  const live = lot.kind
    ? [...batchKinds, "smokeOrder" as const].some(
        (kind) => entries(db, kind, lot.id).length,
      )
    : po;
  return {
    ...lot,
    poId,
    values: !live
      ? { deleted: "1" }
      : po
        ? without(po.values, uncached)
        : lotCache(entries(db, "smokeOrder", lot.id).at(-1)?.values ?? {}),
  };
}
/** A number setting: typed, and not below zero. */
const settingNumbers: Values = {
  boxPrice: "ราคากล่อง",
  packKg: "น้ำหนักเนื้อต่อกล่อง",
  packCost: "ต้นทุนแพ็กเกจต่อกล่อง",
  shippingFee: "ค่าขนส่งไป-กลับต่อรอบ",
  smokeRate: "ค่ารมต่อกก. ต่ำกว่า 1,000 กก.",
  smokeRate1000: "ค่ารมต่อกก. ตั้งแต่ 1,000 กก.",
  smokeRate1500: "ค่ารมต่อกก. ตั้งแต่ 1,500 กก.",
};
/** The settings that are an amount of baht: 2 decimals at most. The others are a weight of a
 *  recipe or a rate (a cost per box, the smoking per kg), which may be finer. */
const settingMoney = ["boxPrice", "shippingFee"];
/** A list setting, with the value that names each row. */
const settingLists: Record<string, { label: string; id: string }> = {
  salesChannels: { label: "ช่องทางขาย", id: "key" },
  materialList: { label: "รายชื่อวัสดุ", id: "id" },
  payCategories: { label: "หมวดจ่ายเงิน", id: "id" },
  meatTypes: { label: "รายการเนื้อ", id: "id" },
  ingredientList: { label: "รายชื่อวัตถุดิบ", id: "id" },
  suppliers: { label: "ผู้ขาย / ผู้ให้บริการ", id: "id" },
  projects: { label: "โปรเจกต์", id: "slug" },
};
/** The rows of list `key` of `config`, as stored (the seed's when none is). */
function storedList(config: Values, key: string): Values[] {
  try {
    const rows: unknown = JSON.parse(config[key] ?? seed.config[key] ?? "[]");
    if (Array.isArray(rows)) return rows;
  } catch {}
  return [];
}
/** A new project (a row of `projects` with no slug) gets one from its name (`newProjectSlug`);
 *  a list that does not read is left for `checkConfig` to refuse. */
function withSlugs(db: Database, value: string) {
  let rows: unknown;
  try {
    rows = JSON.parse(value);
  } catch {}
  if (!Array.isArray(rows)) return value;
  const taken = [...projects(db.config), ...rows.filter((row) => row?.slug)];
  return JSON.stringify(
    rows.map((row) => {
      if (!row || row.slug) return row;
      const slug = newProjectSlug(
        { projects: JSON.stringify(taken) },
        String(row.name ?? ""),
      );
      taken.push({ slug, name: "" });
      return { ...row, slug };
    }),
  );
}
/** The settings of a `config` entry, checked: whatever a figure or a form reads must be
 *  readable. `before` is the settings it is saved over (the material list as it stands): a row
 *  added or renamed must not take a name its list holds (`listNameError`). */
function checkConfig(v: Values, before: Values) {
  const amount = (value: unknown) =>
    Number.isFinite(decimal(String(value ?? "")));
  const figure = "ใส่เป็นตัวเลข 0 ขึ้นไป";
  /** An amount of baht: refused past 2 decimals, unless it is the one it is saved over (old
   *  data must not block another setting). Empty: not set. */
  const baht = (label: string, value: unknown, was: unknown) => {
    const text = String(value ?? "");
    if (!text || Number(text) === Number(was ?? NaN)) return;
    const typed = Money.parse(text, { label });
    assert(typeof typed !== "string", String(typed));
  };
  for (const [key, label] of Object.entries(settingNumbers))
    if (v[key] !== undefined) {
      assert(amount(v[key]), `${label}: ${figure}`);
      if (settingMoney.includes(key)) baht(label, v[key], before[key]);
    }
  if (v.rawRiceBranches !== undefined) {
    let list: unknown;
    try {
      list = JSON.parse(v.rawRiceBranches);
    } catch {}
    assert(
      Array.isArray(list) &&
        list.every((branch) => branches.includes(branch)) &&
        new Set(list).size === list.length,
      "สาขาที่ใช้ข้าวเหนียวดิบ: อ่านรายการไม่ได้",
    );
  }
  const label = "รายการสินค้า";
  const rowsOf = (value: string): Values[] | null => {
    let rows: unknown;
    try {
      rows = JSON.parse(value);
    } catch {}
    return Array.isArray(rows) && rows.every((row) => row?.id) ? rows : null;
  };
  const once = (ids: unknown[]) => new Set(ids).size === ids.length;
  // A figure left empty is not set (products, productMoney).
  const figures = (values: unknown[]) =>
    values.every((value) => (value ?? "") === "" || amount(value));
  if (v.products !== undefined) {
    const rows = rowsOf(v.products);
    const items = rows?.map((row) => rowsOf(JSON.stringify(row.items ?? [])));
    assert(
      rows &&
        once(rows.map((row) => row.id)) &&
        rows.some((row) => row.id === boxProduct) &&
        items!.every((list) => list && once(list.map((item) => item.id))),
      `${label}: อ่านรายการไม่ได้`,
    );
    const names = rows.map((row) => String(row.name ?? "").trim());
    assert(names.every(Boolean), `${label}: มีสินค้าที่ยังไม่ได้ใส่ชื่อ`);
    // The box stays in the list (every note's `boxes`), deleted or not.
    const taken = listNameError(
      rows.map((row, at) => ({
        id: row.id,
        name: names[at],
        removed: row.removed,
      })),
      products(before).map(({ id, name, removed }) => ({ id, name, removed })),
    );
    assert(!taken, `${label}: ${taken}`);
    const bad = rows.find(
      (_, at) => !figures(items![at]!.map((item) => item.qty)),
    );
    assert(!bad, `${label}: จำนวนส่วนประกอบของ「${bad?.name}」${figure}`);
  }
  if (v.productMoney !== undefined) {
    const rows = rowsOf(v.productMoney);
    assert(
      rows && once(rows.map((row) => row.id)),
      `${label}: อ่านรายการไม่ได้`,
    );
    for (const row of rows)
      assert(
        figures([
          row.price,
          row.cost,
          // A price per sales channel, by the channel's key.
          ...Object.values(row.prices ?? {}),
        ]),
        isFinishedItem(row.id)
          ? `ราคาขาย${figure}`
          : `${label}: ราคาและต้นทุน${figure}`,
      );
    // The prices only: `cost` is a cost per piece, which may be finer.
    for (const row of rows) {
      const was = productMoney(before, row.id);
      baht("ราคาขาย", row.price, was.price);
      for (const [key, price] of Object.entries(row.prices ?? {}))
        baht(
          `ราคาขาย ${salesChannels(before).find((c) => c.key === key)?.name ?? key}`,
          price,
          was.prices[key],
        );
    }
  }
  for (const [key, { label, id }] of Object.entries(settingLists)) {
    if (v[key] === undefined) continue;
    let rows: Values[] = [];
    try {
      rows = JSON.parse(v[key]);
    } catch {}
    // What only a hand-made save can get wrong: no rows, a row with no id, an id used twice.
    const broken = `${label}: อ่านรายการไม่ได้`;
    assert(Array.isArray(rows), broken);
    const ids = rows.map((row) => row?.[id]);
    assert(ids.every(Boolean) && new Set(ids).size === ids.length, broken);
    const names = rows.map((row) => String(row.name ?? "").trim());
    assert(names.every(Boolean), `${label}: มีแถวที่ยังไม่ได้ใส่ชื่อ`);
    const named = (list: Values[]) =>
      list.map((row) => ({
        id: String(row?.[id]),
        name: String(row?.name ?? ""),
        removed: row?.removed,
        ...(key === "meatTypes" && { group: meatStage(row ?? {}) }),
      }));
    const taken = listNameError(named(rows), named(storedList(before, key)));
    assert(!taken, `${label}: ${taken}`);
    const empty = (row: Values, value: string) => (row[value] ?? "") === "";
    const numbers = (value: string, what: string) => {
      const row = rows.find((row) => !empty(row, value) && !amount(row[value]));
      assert(!row, `${label}: ${what}ของ「${row?.name}」${figure}`);
    };
    /* Rows old notes name by id stay in their list, deleted (`removed`) or not, in any order:
     * `meat` (every note saved before the list), `foodiva`, `lineMan` (a sale's money key) and
     * the seed's ten categories (the rules hang on their ids). */
    if (key === "meatTypes") {
      assert(ids.includes(meatItem) && ids.every(isMeatItem), broken);
      const old = new Map(meatTypes(before).map((row) => [row.id, row]));
      const codes = rows.map((row) => row.code).filter(Boolean);
      assert(new Set(codes).size === codes.length, "รหัสเนื้อซ้ำกัน");
      for (const row of rows) {
        assert(
          !row.stage || row.stage === "raw" || row.stage === "cooked",
          "เลือกประเภทเนื้อดิบหรือเนื้อปรุงสุก",
        );
        const was = old.get(row.id);
        const stage =
          row.stage ||
          was?.stage ||
          (row.code?.startsWith("CM-") ? "cooked" : "raw");
        assert(
          !was || stage === was.stage,
          "เปลี่ยนประเภทเนื้อที่บันทึกแล้วไม่ได้ ให้ใช้การย้ายข้อมูล",
        );
        assert(
          !row.code || /^((RM)|(CM))-\d{4,}$/.test(row.code),
          "รหัสเนื้อไม่ถูกต้อง",
        );
        assert(
          !row.code || row.code.startsWith(stage === "cooked" ? "CM-" : "RM-"),
          "รหัสเนื้อไม่ตรงกับประเภทเนื้อ",
        );
        assert(
          !was?.code || !row.code || row.code === was.code,
          "เปลี่ยนรหัสเนื้อที่บันทึกแล้วไม่ได้",
        );
      }
    }
    if (key === "ingredientList") assert(ids.every(isIngredientItem), broken);
    if (key === "suppliers")
      assert(ids.includes(firstVendors.purchase.id), broken);
    if (key === "salesChannels") {
      // A channel added in Settings keeps its money under a `sales.` key.
      assert(
        ids.includes("lineMan") &&
          ids.every((k) => k === "lineMan" || String(k).startsWith("sales.")) &&
          // Not a channel: its money would be counted twice (saleMoney).
          !ids.includes(legacySale.key),
        broken,
      );
      const none = rows.find((row) => empty(row, "gp"));
      assert(!none, `${label}: ยังไม่ได้ใส่ GP % ของ「${none?.name}」`);
      numbers("gp", "GP % ");
    }
    if (key === "payCategories") {
      const seeded = payCategories(seed.config).map((c) => c.id);
      assert(
        seeded.every((id) => ids.includes(id)),
        `${label}: หมวดตั้งต้นต้องอยู่ในรายการ (ลบได้ด้วยการซ่อน)`,
      );
    }
    if (key === "projects") {
      /* A live project stays (its notes and its address name it): it is deleted as `removed`
       * first, and only then dropped (`purgeConfigRow`). A new slug is an address. The shop's
       * project is never deleted. */
      assert(
        !rows.find((row) => row.slug === shopProject)?.removed,
        "ลบโปรเจกต์ของร้านไม่ได้",
      );
      const had = projects(before);
      assert(
        had.every((p) => p.removed || ids.includes(p.slug)) &&
          ids.every(
            (slug) =>
              had.some((p) => p.slug === slug) ||
              (/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) &&
                !reservedSlugs.includes(slug)),
          ),
        broken,
      );
    }
  }
}
/** The first document number from `count` up that no lot goes by (`prefix` + 4 digits): a PO
 *  renumbered by hand (`lotEdit`) may hold the one the count gives. With `idPrefix`, the lot id
 *  `idPrefix` + 3 digits must be free too. */
function freeCount(
  db: Database,
  prefix: string,
  count: number,
  idPrefix?: string,
) {
  const taken = new Set(db.lots.map((lot) => norm(lot.poId)));
  const ids = new Set(db.lots.map((lot) => lot.id));
  while (
    taken.has(norm(`${prefix}${String(count).padStart(4, "0")}`)) ||
    (idPrefix !== undefined &&
      ids.has(`${idPrefix}${String(count).padStart(3, "0")}`))
  )
    count++;
  return count;
}
/** The settings a `config` note is saved over: the material list as it stands (the branches'
 *  rows laid over it). */
const settingsNow = (db: Database): Values => ({
  ...db.config,
  materialList: JSON.stringify(materialList(db)),
});
/** The Settings lists a Manager may add rows to, as they stand: what the shop buys. */
const managerLists = {
  materialList,
  ingredientList: (db: Database) => ingredientList(db.config),
};
/** The rows `rows` adds to the list `had`, wherever they were put in it. Refused when a row it
 *  already had is changed, moved or left out, or when none is added. */
function addedRows(had: Material[], rows: Values[]): Values[] {
  const ids = new Set(had.map((row) => row.id));
  const read = (row: Values | Material) =>
    JSON.stringify([row.id, row.name, row.unit || "ชิ้น", !!row.removed]);
  const kept = rows.filter((row) => ids.has(row.id));
  assert(
    kept.length === had.length &&
      kept.every((row, at) => read(row) === read(had[at])),
    "บัญชีนี้เพิ่มรายการใหม่ได้อย่างเดียว แก้ไขหรือลบรายการเดิมไม่ได้",
  );
  const added = rows.filter((row) => !ids.has(row.id));
  assert(added.length, "ไม่มีรายการใหม่ให้เพิ่ม");
  return added.map(({ id, code, name, unit }) => ({
    id,
    code,
    name: name.trim(),
    unit: unit?.trim() || "ชิ้น",
  }));
}
/** The highest MAT- code of the materials (a deleted one still holds its code) and of the
 *  notes that name one (`stampedCodes`), and of `sent`. A new material gets the next. */
const lastMaterialCode = (db: Database, sent: string[] = []) =>
  Math.max(
    0,
    ...[
      ...materialList(db).map((m) => m.sku),
      ...stampedCodes(db),
      ...sent,
    ].map((code) => codeNumber("MAT", code)),
  );
/** An item name as matched: trimmed, case-insensitive (as `skuFor` matches it). */
const norm = (name = "") => name.trim().toLowerCase();
/** The rows of a `key` list being saved, each with its code: the one its id has now (whatever
 *  is sent), else the next of its prefix, one past the highest held now (`lastCode`). */
function withCodes(
  db: Database,
  key: "meatTypes" | "ingredientList",
  json: string,
  had: { id: string; code: string }[],
): Values[] {
  const codes = new Map(had.map((row) => [row.id, row.code]));
  const rows = JSON.parse(json) as Values[];
  const highs = new Map(
    (key === "meatTypes" ? ["RM", "CM"] : ["ING", "PD"]).map((p) => [
      p,
      Math.max(
        lastCode(db, key, p),
        ...rows.map((row) => codeNumber(p, row.code)),
      ),
    ]),
  );
  return rows.map((row) => {
    const stage =
      row.stage ||
      (key === "meatTypes"
        ? meatTypes(db.config).find((type) => type.id === row.id)?.stage
        : "") ||
      (row.code?.startsWith("CM-") ? "cooked" : "raw");
    const p =
      key === "meatTypes"
        ? stage === "cooked"
          ? "CM"
          : "RM"
        : ingredientCode(row.id);
    const high = (highs.get(p) ?? 0) + 1;
    const code = codes.get(row.id) || codeText(p, high);
    if (!codes.get(row.id)) highs.set(p, high);
    return { ...row, ...(key === "meatTypes" && { stage }), code };
  });
}
/** A stock balance a write may move, named for a refusal: `read` as it stands, and for one
 *  that moves by day (คลังกลาง, a branch's sheet, a project's place, a SKU) `byDay`, its balance on each day. */
type Balance = {
  place: string;
  item: string;
  read: (db: Database, date: string) => Quantity;
  byDay?: (db: Database) => DayEnds;
  /** Moved through a PO's meat, which counts on every day: checked from the first day. */
  fromStart?: boolean;
  /** The place is a deleted project's: no table shows it, so nothing may be left there. */
  removed?: boolean;
};
/** A balance by day on `date`: what the last day it moved by then ended on. */
const onDay = (series: DayEnds, date: string) =>
  series.ends.findLast((d) => d.date <= date)?.qty ?? series.base;
/** The balances entry `e` (as the log `db` holds it) moves, by key: the meat of คลังกลาง per
 *  cooked kind, a PO รมควัน line's meat at คลังกลาง, a PO เนื้อ line's meat held at the seller, a
 *  branch's or a project's item, a SKU at คลังกลาง. `own`: a branch's save, on its scoped copy
 *  (role-scope), which holds only its own branch whole: only that branch's items are read; the
 *  Owner's saves guard the rest. */
function balancesOf(
  db: Database,
  e: Entry,
  out: Map<string, Balance>,
  own?: string,
) {
  const v = e.values;
  const types = meatTypes(db.config);
  const stock = [
    ...types.map((t) => ({
      id: t.id,
      sku: t.code,
      name: t.name,
      unit: kgUnit,
    })),
    ...materialList(db),
    ...ingredientList(db.config),
  ];
  const central = (type: string, fromStart = false) => {
    if (type && !own)
      out.set(`central ${type}`, {
        fromStart: fromStart || out.get(`central ${type}`)?.fromStart,
        place: placeLabel(db.config, centralPlace),
        item: types.find((t) => t.id === type)?.name ?? type,
        read: (db, date) =>
          centralMeatStock(db, type)
            .minus(directMeatStock(db, type))
            .plus(directMeatStock(db, type, date)),
        byDay: (db) => centralMeatEnds(db, type),
      });
  };
  const atBranch = (branch: string, id = "") => {
    const item = stock.find((i) => i.id === id);
    if (branch && item && (!own || branch === own))
      out.set(`branch ${branch} ${id}`, {
        place: placeLabel(db.config, branch),
        removed: projects(db.config).some(
          (p) => p.slug === branch && !!p.removed,
        ),
        item: item.name,
        read: (db, date) => branchItem(db, branch, id, date).remaining,
        byDay: (db) => branchEnds(db, branch, id),
      });
  };
  /** An item moved by its SKU (or a meat by its id) at a place (`places`). */
  const at = (place: string, sku: string, id = "") => {
    if (place === centralPlace && sku) {
      if (own) return;
      const item = stock.find((i) => i.sku === sku);
      out.set(`sku ${sku}`, {
        place: placeLabel(db.config, centralPlace),
        item: item?.name ?? sku,
        read: (db, date) => skuBalance(db, sku, centralPlace, date),
        byDay: (db) => skuEnds(db, sku, centralPlace),
      });
    } else if (place && place !== foodivaPlace)
      atBranch(place, id || stock.find((i) => i.sku === sku)?.id);
  };
  // Every line of the PO the entry is on: a PO เนื้อ's meat at the seller, a PO รมควัน's at คลังกลาง.
  const lot =
    e.lotId && !own ? db.lots.find((l) => l.id === e.lotId) : undefined;
  if (lot && !lot.old && !lot.kind)
    for (const line of lotLines(db, lot.id)) held(db, lot.id, line.id, out);
  if (lot && !lot.old && lot.kind)
    for (const line of lotLines(db, lot.id)) {
      out.set(`lot ${lot.id} ${line.id}`, {
        place: `PO รมควัน ${lot.poId}`,
        item: types.find((t) => t.id === lineMeatType(line))?.name ?? "",
        // A deleted PO holds nothing anywhere (its figures leave every page).
        read: (db) =>
          (shipments(db).some((l) => l.id === lot.id)
            ? lotInfo(db, lot.id).lines.find((l) => l.id === line.id)?.centralKg
            : undefined) ?? Weight.zero,
      });
      central(lineMeatType(line), true);
    }
  if (e.kind === "dispatch" && !own)
    for (const row of dispatchLines(v))
      held(db, row.poLotId, row.poLineId || "L1", out);
  if (e.kind === "meatStock") central(v.meatType);
  if (e.kind === "transfer" && !e.lotId && v.meatType) {
    for (const place of [v.from || centralPlace, v.to])
      if (place === centralPlace || place === foodivaPlace) central(v.meatType);
      else atBranch(place, v.meatType);
  } else if (e.kind === "transfer" && e.lotId)
    atBranch(v.to, lotMeatType(db, e.lotId, v.lineId));
  else if (e.kind === "transfer")
    for (const place of [v.from, v.to]) at(place, v.sku);
  if (e.kind === "transferReceive") {
    const sent = liveEntries(db).find((t) => t.id === v.transferId);
    if (sent) balancesOf(db, sent, out, own);
  }
  if (e.kind === "receive")
    atBranch(
      e.branch,
      e.lotId ? lotMeatType(db, e.lotId, v.lineId) : v.meatType || meatItem,
    );
  if (e.kind === "pay") atBranch(e.branch, v.item);
  if (e.kind === "stockAdjust")
    at(v.warehouse || centralPlace, v.sku, isMeatItem(v.item) ? v.item : "");
  if (e.kind === "expense") at(expensePlace(v), v.sku);
  if (e.kind === "daily")
    for (const key of Object.keys(v)) {
      const id = /^(received|used)\.(.+)$/.exec(key)?.[2];
      if (id && v[key]) atBranch(e.branch, id);
    }
  if (e.kind === "sale" || e.kind === "influencerBox") {
    const list = products(db.config);
    const ids = new Set(list.flatMap((p) => [...p.items.keys()]));
    if (v.chiliAddons) ids.add("chili");
    for (const id of ids)
      if (noteTakes(list, id, v).milli) atBranch(e.branch, id);
  }
}
/** A PO เนื้อ line's meat held at the seller (`poInfo`; a line it no longer has is its first). */
function held(
  db: Database,
  poLotId: string,
  lineId: string,
  out: Map<string, Balance>,
) {
  const lot = db.lots.find((l) => l.id === poLotId);
  if (!lot || lot.old || lot.kind) return;
  const line = orderLine(db, poLotId, lineId) ?? lotLines(db, poLotId)[0];
  if (!line) return;
  out.set(`held ${poLotId} ${line.id}`, {
    place: `PO เนื้อ ${lot.poId}`,
    item: meatTypes(db.config).find((t) => t.id === line.meatType)?.name ?? "",
    // A deleted PO holds nothing: its dispatches are left unlinked.
    read: (db) =>
      (purchaseLots(db).some((l) => l.id === poLotId)
        ? poInfo(db, poLotId).lines.find((l) => l.id === line.id)?.heldKg
        : undefined) ?? Weight.zero,
  });
}
/** Whether anything is left at the live place `place` today: an item by its SKU or a kind of
 *  meat. */
const holdsStock = (db: Database, place: string) =>
  stockLines(db, today()).some((line) => !line.at[place].isZero()) ||
  meatTypes(db.config).some(
    (type) => !branchItem(db, place, type.id, today()).remaining.isZero(),
  );
/** Why a write is refused, or "": no weight or stock balance it moves may go below 0, nor one
 *  already below 0 (old data) further down. `ids`: the entries it adds, edits or deletes, read
 *  as each log holds them. A balance that moves by day is read at its lowest from the earliest
 *  day they touch on, so a dip between two days counts too. Nor may one at a deleted project's
 *  place change and leave anything there. */
function balanceBlock(
  before: Database,
  after: Database,
  ids: string[],
  own?: string,
) {
  const balances = new Map<string, Balance>();
  let from = today();
  const touch = (date: string) => {
    if (date < from) from = date;
  };
  for (const db of [before, after])
    for (const e of liveEntries(db).filter((e) => ids.includes(e.id))) {
      touch(e.date);
      balancesOf(db, e, balances, own);
      if (e.kind === "transfer") {
        // A confirmed transfer arrives on its receipt's day.
        const receipt = entries(db, "transferReceive").find(
          (r) => r.values.transferId === e.id,
        );
        if (receipt) touch(receipt.date);
      }
    }

  for (const balance of balances.values()) {
    if (!balance.byDay) {
      const was = balance.read(before, today());
      const now = balance.read(after, today());
      if (now.isNegative() && now.lt(was))
        return `${balance.place}มี ${balance.item} ไม่พอ (มี ${was.format()})`;
      continue;
    }
    // Day by day from the earliest day touched: refused on the first that goes below 0 and
    // lower than that same day was (old data's own dip elsewhere does not hide it).
    const [was, now] = [before, after].map((db) => balance.byDay!(db));
    const [had, left] = [was, now].map((series) => onDay(series, today()));
    if (balance.removed && !left.isZero() && left.compare(had) !== 0)
      return `โปรเจกต์「${balance.place}」ถูกลบแล้ว ให้กู้คืนโปรเจกต์ก่อน จึงแก้รายการที่ทำให้มี ${balance.item} ค้างอยู่ได้`;
    const start = balance.fromStart ? firstDay : from;
    const days = [
      ...new Set([start, ...[...was.ends, ...now.ends].map((d) => d.date)]),
    ]
      .filter((date) => date >= start)
      .sort();
    for (const day of days) {
      const held = onDay(was, day);
      const left = onDay(now, day);
      if (left.isNegative() && left.lt(held))
        return `${balance.place}มี ${balance.item} ไม่พอ (มี ${held.format()}${
          day !== today() ? ` ณ ${dateLabel(day)}` : ""
        })`;
    }
  }
  return "";
}
/** `mutate`'s internal options, for this file only (no form sends them).
 *  `kept`: values the web worked out itself, which stand as an edit's unchanged ones do (a
 *  figure to the gram, a legacy raw kind of meat). `group`: a note carried over from a deleted
 *  PO, saved in that group. `checked: false`: the caller runs
 *  `balanceBlock` once over the whole set. */
type Internal = { kept?: Values; group?: string; checked?: boolean };
export function mutate(
  db: Database,
  by: Actor,
  kind: EntryKind,
  input: Values,
  lotId: string,
  date: string,
  internal: Internal = {},
): Database {
  checkDay(date);
  /* A packaging bought on Accounting is a material from then on (2026-10-14): the list of
   * Settings gets it first, under the SKU its name already has, so the branches' sheets list
   * it too (their copy holds no expense of the central warehouse).
   * shortcut: a new note only; an edit that makes one packaging adds nothing, upgrade if asked. */
  const bought = input.item?.trim();
  if (
    kind === "expense" &&
    by.role !== "branch" &&
    input.itemType === "วัสดุบรรจุภัณฑ์" &&
    bought &&
    // One deleted in Settings does not count: the packaging is a new row.
    !live(materialList(db)).some((m) => norm(m.name) === norm(bought))
  )
    db = mutate(
      db,
      by,
      "config",
      {
        materialList: JSON.stringify([
          ...materialList(db),
          { id: newId(), name: bought, unit: "ชิ้น" },
        ]),
      },
      "",
      date,
    );
  /* An ingredient or a finished good bought on Accounting (2026-10-14): its list gets it first,
   * under the next ING or PD code, so the expense takes that code as its SKU (noteValues) and the branches'
   * Stock sheets list it. An edit counts too: the Owner retypes old notes into วัตถุดิบ.
   * shortcut: deleting the expense leaves the ingredient in the list; remove it in Settings. */
  const edited =
    kind === "entryEdit"
      ? db.entries.find((e) => e.id === input.targetId)
      : undefined;
  let typed: Values | undefined = kind === "expense" ? input : undefined;
  if (edited?.kind === "expense")
    try {
      typed = { ...edited.values, ...JSON.parse(input.values || "{}") };
    } catch {}
  const ingredient = typed?.item?.trim();
  if (
    by.role !== "branch" &&
    isListedType(typed?.itemType) &&
    ingredient &&
    !live(ingredientList(db.config)).some(
      (i) => norm(i.name) === norm(ingredient),
    )
  )
    db = mutate(
      db,
      by,
      "config",
      {
        ingredientList: JSON.stringify([
          ...ingredientList(db.config),
          {
            id:
              (typed?.itemType === finishedType ? finishedPrefix : "ing-") +
              newId(),
            name: ingredient,
            unit: "ชิ้น",
          },
        ]),
      },
      "",
      date,
    );
  const next: Database = structuredClone(db);
  // A branch account's branch is its own, never taken from the input (V2-ACC-08).
  const own = by.role === "branch" ? (by.branch ?? "") : "";
  // What a Manager saves is the shop's, so every figure reads it as the Owner's (`actor`).
  const role = by.role === "branch" ? "branch" : "owner";
  if (by.role === "branch")
    assert(
      branches.includes(own),
      "บัญชีนี้ยังไม่ได้ผูกกับสาขา กรุณาติดต่อ Owner",
    );
  const reason: Values = input.reason?.trim()
    ? { reason: input.reason.trim() }
    : {};
  // Lots whose cache is rebuilt once the entry is in (an edit, a delete, an undo).
  const touched = new Set<string>();
  let entry: Omit<Entry, "id" | "at">;
  if (kind === "void") {
    // A delete. Of an edit it undoes that; of a delete it puts the entry back.
    const target = db.entries.find((e) => e.id === input.targetId);
    assert(target, "ไม่พบรายการที่จะลบหรือย้อนกลับ");
    const block = voidBlock(db, target, by);
    assert(!block, block);
    // The entry this is about: the target itself, or the one its edit or delete names.
    const about = changeKinds.includes(target.kind)
      ? db.entries.find((e) => e.id === target.values.targetId)
      : undefined;
    for (const id of cachedOn(db, about ?? target)) touched.add(id);
    entry = {
      kind,
      role,
      lotId: target.lotId,
      branch: own,
      date,
      values: {
        targetId: target.id,
        ...reason,
        // The deletes of one action (deleteLot), undone as one (undoGroup).
        ...(input.group && { group: input.group }),
        targetKind: target.kind,
        // The day it is filed under now, an edit's move included.
        targetDate: (
          entries(db, target.kind).find((e) => e.id === target.id) ?? target
        ).date,
        targetRole: target.role,
        targetBranch: target.branch,
      },
    };
  } else if (kind === "entryEdit") {
    // Recorded, not applied: entries() lays the `to.` values over the target.
    const stored = db.entries.find((e) => e.id === input.targetId);
    assert(stored, "ไม่พบรายการที่จะแก้ไข");
    const block = editBlock(db, stored, by);
    assert(!block, block);
    const target = entries(db, stored.kind).find((e) => e.id === stored.id)!;
    const note = target.kind as NoteKind;
    let proposed: Values = {};
    try {
      proposed = JSON.parse(input.values || "{}");
    } catch {}
    // `toDate` re-dates the entry, `toLotId` moves it to another lot.
    const toDate = input.toDate || target.date;
    checkDay(toDate);
    const toLotId = input.toLotId || target.lotId;
    if (toLotId !== target.lotId) {
      assert(
        lotMovableKinds.includes(target.kind),
        "รายการนี้ย้ายไป PO อื่นไม่ได้",
      );
      lotOf(db, note, toLotId);
      onceOnLot(db, note, toLotId);
    }
    /* Checked like a new entry of the same kind by the account that recorded it: the form
     * that account had (its categories, its branch) is the one the entry stays within. */
    const recorder: Actor =
      target.role === "branch" && !target.actor
        ? { role: "branch", branch: target.branch }
        : { role: "owner" };
    const values = noteValues(
      db,
      recorder,
      note,
      { ...target.values, ...proposed },
      target.date,
      toLotId,
      target.values,
    );
    // An entry's branch is fixed when it is saved: stock a payment sends elsewhere is a new entry.
    for (const key of editLockedKeys)
      assert(
        !values[key] || values[key] === target.branch,
        "แก้สาขาไม่ได้ ให้ลบแล้วจดใหม่",
      );
    // A receipt stays the receipt of its transfer: another one is a delete and a new receipt.
    assert(
      note !== "transferReceive" ||
        values.transferId === target.values.transferId,
      "แก้รายการจัดสรรที่รับไม่ได้ ให้ลบแล้วยืนยันรับใหม่",
    );
    // So is the branch an expense (or an adjustment) is of: from there it moves by a `transfer`.
    assert(
      (note !== "expense" && note !== "stockAdjust") ||
        !branches.includes(values.warehouse) ||
        values.warehouse === target.branch,
      'แก้เป็นคลังของสาขาอื่นไม่ได้ ให้ใช้ "จัดสรร" หรือลบแล้วจดใหม่',
    );
    // A payroll payment keeps its receipt in its own folder (Composer): it stays one.
    assert(
      (values.category === payrollCategory) ===
        (target.values.category === payrollCategory),
      "แก้หมวดค่าแรงไม่ได้ ให้ลบแล้วจดใหม่",
    );
    /* A PO line that a note takes from keeps its kinds of meat: removed or retyped, the stock
     * and cost it carried would move. A line may be added any time. A PO saved before lines (no
     * `items` before or after) is edited as before, and a line with no output yet (saved before
     * the raw/cooked split) may still be mapped to one. */
    if (
      (note === "purchase" || note === "smokeOrder") &&
      (target.values.items || values.items)
    ) {
      const after = orderLines(values, note);
      for (const line of orderLines(target.values, note)) {
        const now = after.find((l) => l.id === line.id);
        const same =
          now?.meatType === line.meatType &&
          (!line.outputMeatType ||
            (now.outputMeatType ?? "") === line.outputMeatType);
        assert(
          same || !lineUsed(db, note, target.lotId, line.id),
          "รายการนี้ถูกใช้แล้ว ลบหรือเปลี่ยนชนิดเนื้อไม่ได้",
        );
      }
    }
    // The overlay merges, so a value no longer saved (a field its `when` now hides, a
    // `missing` list that was filled) is cleared, not left as it was.
    for (const key of Object.keys(target.values))
      if (values[key] === undefined && key !== "attachmentData")
        values[key] = "";
    const changed = Object.fromEntries(
      Object.entries(values).filter(
        ([key, value]) => value !== (target.values[key] ?? ""),
      ),
    );
    const moved: Values = {
      ...(toDate !== target.date && { fromDate: target.date, toDate }),
      ...(toLotId !== target.lotId && { fromLotId: target.lotId, toLotId }),
    };
    for (const id of cachedOn(db, stored, target.lotId, toLotId))
      touched.add(id);
    entry = {
      kind,
      role,
      lotId: toLotId,
      branch: own,
      date,
      values: {
        targetId: target.id,
        ...reason,
        targetKind: target.kind,
        targetDate: target.date,
        targetRole: target.role,
        targetBranch: target.branch,
        // Only what it changed: a daily sheet's full snapshot made each edit ~8 KB.
        ...pack(
          "from.",
          Object.fromEntries(
            Object.keys(changed).map((key) => [key, target.values[key] ?? ""]),
          ),
        ),
        ...pack("to.", changed),
        ...moved,
      },
    };
  } else if (kind === "archive") {
    // V2-DOC-05: hides a whole PO from the Lots page's lists; its `void` is the Unarchive.
    assert(by.role === "owner", forbidden);
    const lot = liveLots(db).find((l) => l.id === input.targetLotId);
    assert(lot && !lot.old, "ไม่พบ PO ที่จะ Archive");
    assert(!archivedLots(db).has(lot.id), "PO นี้ Archive แล้ว");
    entry = {
      kind,
      role: "owner",
      lotId: lot.id,
      branch: "",
      date,
      values: { targetLotId: lot.id },
    };
  } else if (kind === "lotEdit") {
    // A PO's number (its `poId`, what its card and documents show): one no other lot has. Its
    // `void` puts the number before it back (recached).
    assert(by.role === "owner", forbidden);
    const lot = liveLots(db).find((l) => l.id === input.targetLotId);
    assert(lot && !lot.old, "ไม่พบ PO ที่จะแก้ไข");
    const poId = input.poId?.trim() ?? "";
    assert(poId, "ใส่เลข PO");
    assert(poId !== lot.poId, "ไม่มีข้อมูลเปลี่ยนแปลง");
    assert(
      !db.lots.some((l) => l.id !== lot.id && norm(l.poId) === norm(poId)),
      `เลข PO「${poId}」ซ้ำกับ PO อื่น`,
    );
    touched.add(lot.id);
    entry = {
      kind,
      role: "owner",
      lotId: lot.id,
      branch: "",
      date,
      values: { targetLotId: lot.id, fromPoId: lot.poId, poId, ...reason },
    };
  } else if (kind === "config") {
    assert(
      by.role === "owner" ||
        (by.role === "manager" &&
          Object.keys(input).every((key) => key in managerLists)),
      forbidden,
    );
    const v = { ...input };
    // An unchanged legacy logo (a data URL, up to ~1.4 MB) would be copied into every
    // config entry of the append-only log. Left out, the merge below keeps it.
    if (v.logoData === db.config.logoData) delete v.logoData;
    if (v.projects !== undefined) v.projects = withSlugs(db, v.projects);
    checkConfig(v, settingsNow(db));
    if (v.projects !== undefined) {
      // A deleted project is no place any more: what it holds goes back first.
      const kept = live(projects(db.config)).find(
        ({ slug }) =>
          projects(v).some((p) => p.slug === slug && p.removed) &&
          holdsStock(db, slug),
      );
      assert(
        !kept,
        `โปรเจกต์「${kept?.name}」ยังมีของคงเหลือ ให้จัดสรรกลับคลังกลางก่อน`,
      );
    }
    if (v.materialList !== undefined) {
      // V2-LED-03: a material keeps its code (whatever is sent), a new one gets the next
      // MAT- code. The row stores it under `code`.
      const had = new Map(materialList(db).map((m) => [m.id, m.sku]));
      const rows: Values[] = JSON.parse(v.materialList);
      let high = lastMaterialCode(
        db,
        rows.map((row) => row.code ?? row.sku),
      );
      v.materialList = JSON.stringify(
        rows.map((row) => ({
          ...row,
          sku: undefined, // dropped by JSON.stringify: the code is kept under `code`
          code: had.get(row.id) || codeText("MAT", ++high),
        })),
      );
      // The list saved is the list from now on: the branches' `stockItem` notes so far are
      // in it (or were taken out of it), so only later ones are laid over it.
      v.materialListAfter =
        db.entries.findLast((e) => e.kind === "stockItem")?.id ?? "";
    }
    // A kind of meat and an ingredient keep their code; a row with none gets the next.
    if (v.meatTypes !== undefined)
      v.meatTypes = JSON.stringify(
        withCodes(db, "meatTypes", v.meatTypes, meatTypes(db.config)),
      );
    if (v.ingredientList !== undefined)
      v.ingredientList = JSON.stringify(
        withCodes(
          db,
          "ingredientList",
          v.ingredientList,
          ingredientList(db.config).map((i) => ({ ...i, code: i.sku })),
        ).map(({ id, code, name, unit, removed }) => ({
          id,
          code,
          name,
          unit,
          ...(removed && { removed }),
        })),
      );
    if (v.products !== undefined) {
      // A product keeps its code (whatever is sent); one with none gets the next, past the
      // highest the list holds now (`lastProductCode`).
      const had = new Map(products(db.config).map((p) => [p.id, p.code]));
      let high = lastProductCode(db);
      const rows: Values[] = JSON.parse(v.products);
      v.products = JSON.stringify(
        rows.map((row) => ({
          ...row,
          code: had.get(row.id) || productCodeText(++high),
        })),
      );
    }
    if (by.role === "manager") {
      // Added after the list as stored, as append_manager_entries does, so the rows a branch's
      // notes lay over it (`materialListAfter`) stay as they are.
      delete v.materialListAfter;
      for (const key of Object.keys(v) as (keyof typeof managerLists)[]) {
        const rows = addedRows(managerLists[key](db), JSON.parse(v[key]));
        next.config[key] = JSON.stringify([
          ...storedList(db.config, key),
          ...rows,
        ]);
        v[key] = JSON.stringify(rows);
      }
    } else next.config = { ...db.config, ...v };
    entry = { kind, role: "owner", lotId: "", branch: "", date, values: v };
  } else {
    assert(isNoteKind(kind), "รายการชนิดนี้เลิกใช้แล้ว");
    // V2-ACC: a branch jots branch kinds and its payments; nobody else jots a branch kind.
    assert(kindsFor(by).includes(kind), forbidden);
    // The lot first: a step of a PO รมควัน has none to go on without one.
    if (kind !== "purchase" && kind !== "smokeOrder")
      lotId = lotOf(db, kind, lotId);
    const v = noteValues(db, by, kind, input, date, lotId, internal.kept);
    if (internal.group) v.group = internal.group;
    if (kind === "stockItem") {
      // One row of the material list, checked as a Settings save of the whole list is: an
      // id of the list, a name, no name twice. A new row gets an id and the next SKU.
      const list = materialList(db);
      const had = list.find((m) => m.id === v.id);
      assert(!v.id || had, "ไม่พบรายการนี้ในรายชื่อวัสดุ");
      v.id ||= newId();
      v.sku = had?.sku || codeText("MAT", lastMaterialCode(db) + 1);
      checkConfig(
        {
          materialList: JSON.stringify(
            had
              ? list.map((m) => (m.id === v.id ? { ...m, name: v.name } : m))
              : [...list, { id: v.id, name: v.name }],
          ),
        },
        settingsNow(db),
      );
    }
    let branch = own;
    if (by.role !== "branch" && kind === "pay") {
      // V2-PAY-05: a payment that buys stock is stamped with the branch the stock goes to.
      assert(v.branch || !v.qty, "เลือกสาขา");
      branch = v.branch ?? "";
    }
    // What is bought straight into a branch is stamped with it: its stock line reaches it.
    if (
      (kind === "expense" || kind === "stockAdjust") &&
      branches.includes(v.warehouse)
    )
      branch = v.warehouse;
    // A receipt is all of one transfer still waiting for this branch, once.
    if (kind === "transferReceive")
      assert(
        pendingTransfers(db, own).some((e) => e.id === v.transferId),
        entries(db, "transferReceive", undefined, own).some(
          (e) => e.values.transferId === v.transferId,
        )
          ? "รายการนี้ยืนยันรับแล้ว"
          : selectError.transferId,
      );
    const day = date.slice(2).replaceAll("-", "");
    if (kind === "purchase") {
      // V2-PO-01: a PO opens its own lot, `F<yymmdd>-NNN` with the next `PO-YYYY-NNNN`.
      const count = freeCount(
        next,
        `PO-${date.slice(0, 4)}-`,
        next.lots.filter((lot) => !lot.kind).length + 1,
        `F${day}-`,
      );
      lotId = `F${day}-${String(count).padStart(3, "0")}`;
      next.lots.push({
        id: lotId,
        poId: `PO-${date.slice(0, 4)}-${String(count).padStart(4, "0")}`,
        values: without(v, uncached),
        config: {},
      });
    } else if (kind === "smokeOrder") {
      /* V2-LOT-07: a PO รมควัน opens its own lot, `S<yymmdd>-NNN-xxxx`, numbered with its
       * `SO-YYYY-NNNN` (its orderNumber too). NNN and the SO number count the ones this client
       * has; two devices saving at once may repeat a number, so 4 random hex chars keep the id
       * itself unique. Nothing else opens one. */
      const count = next.lots.filter((lot) => lot.kind).length + 1;
      if (!input.orderNumber) {
        const prefix = `SO-${date.slice(0, 4)}-`;
        v.orderNumber = `${prefix}${String(freeCount(next, prefix, count)).padStart(4, "0")}`;
      }
      lotId = `S${day}-${String(count).padStart(3, "0")}-${newId().slice(0, 4)}`;
      next.lots.push({
        id: lotId,
        poId: v.orderNumber,
        kind: "shipment",
        values: lotCache(v),
        config: {},
      });
    } else {
      onceOnLot(db, kind, lotId);
    }
    entry = { kind, role, lotId, branch, date, values: v };
  }
  if (by.role === "manager") {
    assert(
      !isMeatEntry(entry),
      "สต๊อกเนื้อให้ Owner จัดสรร บัญชีนี้ดูได้อย่างเดียว",
    );
    entry.actor = "manager";
  }
  const id = newId();
  next.entries.push({ id, at: new Date().toISOString(), ...entry });
  if (touched.size)
    next.lots = next.lots.map((lot) =>
      touched.has(lot.id) ? recached(next, lot) : lot,
    );
  // The entries whose stock this write moves: a new note itself, an edit's or a delete's target.
  // Of an edit or a delete, the entry it is about too (undone or put back).
  const target = db.entries.find((e) => e.id === entry.values.targetId);
  const moved =
    kind === "void" || kind === "entryEdit"
      ? [entry.values.targetId, target?.values.targetId ?? ""]
      : isNoteKind(kind)
        ? [id]
        : [];
  const block =
    moved.length && internal.checked !== false
      ? balanceBlock(db, next, moved, by.role === "branch" ? own : undefined)
      : "";
  assert(!block, block);
  return next;
}

/** One save from a Stock row: keep unchanged quantities and unrelated settings on retries. */
export function editMeatStock(
  db: Database,
  by: Actor,
  meatType: string,
  input: {
    name: string;
    kg: string;
    note: string;
    previousName: string;
    previousKg: string;
    scope?: "direct" | "central";
  },
  date: string,
): Database {
  assert(by.role === "owner", forbidden);
  const types = meatTypes(db.config);
  const selected = types.find((type) => type.id === meatType && !type.removed);
  assert(selected, "ไม่พบชนิดเนื้อนี้ กรุณาเปิดรายการใหม่");
  assert(
    selected.name === input.previousName,
    "ชื่อเนื้อถูกแก้ไขแล้ว กรุณาปิดแล้วเปิดรายการใหม่",
  );
  const name = input.name.trim();
  assert(name, "ใส่ชื่อเนื้อ");
  const target = Number(input.kg);
  assert(
    input.kg.trim() &&
      Number.isFinite(target) &&
      Number.isFinite(decimal(input.kg.trim().replace(/^-/, ""))),
    "ใส่ยอดคงเหลือเป็นตัวเลข 0 ขึ้นไป",
  );
  const quantityChanged = target !== Number(input.previousKg);
  const renamed = name !== selected.name;
  // Exact to the gram: 10.1 over 0.2 is 9.9, never 9.899999999999999.
  let delta = Weight.zero;
  if (quantityChanged) {
    assert(target >= 0, "ใส่ยอดคงเหลือเป็นตัวเลข 0 ขึ้นไป");
    assert(input.note.trim(), "ใส่เหตุผลการปรับยอดเนื้อ");
    // What is typed is held to the rule (2 decimals), refused past it, never rounded.
    const typed = Weight.parse(input.kg, { label: "ยอดคงเหลือ" });
    if (typeof typed === "string") throw new Error(typed);
    delta = typed.minus(
      input.scope === "direct"
        ? directMeatStock(db, meatType)
        : centralMeatStock(db, meatType),
    );
  }
  assert(renamed || delta.milli, "ไม่มีข้อมูลเปลี่ยนแปลง");
  let next = db;
  if (renamed)
    next = mutate(
      next,
      by,
      "config",
      {
        meatTypes: JSON.stringify(
          types.map((type) =>
            type.id === meatType ? { ...type, name } : type,
          ),
        ),
      },
      "",
      date,
    );
  if (delta.milli) {
    const qty = String(delta.value);
    next = mutate(
      next,
      by,
      "meatStock",
      { meatType, qty, note: input.note.trim() },
      "",
      date,
      { kept: { qty } },
    );
  }
  return next;
}

/** One save from an Inventory row: sets the balance of the item of `sku` at `place` (the
 *  central warehouse, a branch or a project's) to `qty` at the end of `date`, as a `stockAdjust` of that
 *  balance. The difference is worked out when read (`stockMoves`), from the balance before
 *  in date order, so the set balance holds when an earlier day is set or moved later. */
export function adjustStock(
  db: Database,
  by: Actor,
  input: { sku: string; place: string; qty: string; note: string },
  date: string,
): Database {
  assert(by.role !== "branch", forbidden);
  const meat = meatTypes(db.config).find(
    (type) => type.code === input.sku && !type.removed,
  );
  const item = meat
    ? { name: meat.id }
    : skuCatalogue(db).find((i) => i.sku === input.sku);
  assert(item, "ไม่พบรายการนี้ กรุณาเปิดรายการใหม่");
  // Central meat is the meat stock page's (centralMeatStock), which reads no stockAdjust.
  assert(!(meat && input.place === centralPlace), forbidden);
  const target = Number(input.qty);
  assert(
    input.qty.trim() &&
      Number.isFinite(target) &&
      Number.isFinite(decimal(input.qty.trim().replace(/^-/, ""))),
    "ใส่ยอดคงเหลือเป็นตัวเลข",
  );
  return mutate(
    db,
    by,
    "stockAdjust",
    {
      item: item.name,
      sku: input.sku,
      warehouse: input.place,
      qty: input.qty.trim(),
      note: input.note,
    },
    "",
    date,
  );
}

/** A PO's number (`lot.poId`, what its card shows) changed to `poId`: a `lotEdit` the Daily
 *  Log lists; its `void` (from the log) puts the old number back. */
export const renameLot = (
  db: Database,
  by: Actor,
  lotId: string,
  poId: string,
  date: string,
  reason = "",
) => mutate(db, by, "lotEdit", { targetLotId: lotId, poId, reason }, "", date);

/** What a PO รมควัน put in stock, as notes on no PO that `deleteLot` saves before deleting it
 *  (2026-12-18: a PO is only a document; the meat that came is ours either way): each cooked
 *  kind still at คลังกลาง, and each arrival at a branch or a project (or a transfer still waiting for it) as
 *  meat added to คลังกลาง and sent on the same day, so every balance reads as before. */
function carryOvers(db: Database, lot: Lot) {
  const note = `ยกยอดจาก PO ${lot.poId} ที่ถูกลบ`;
  const notes: { kind: NoteKind; input: Values; date: string }[] = [];
  // As `centralMeatStock` counts a PO: only one that got some back.
  const info = lotInfo(db, lot.id);
  const central = new Map<string, Quantity>();
  if (info.backKg.milli > 0)
    for (const line of info.lines) {
      // The key `centralMeatStock` counts it under (a legacy line: its raw kind).
      const type = line.outputMeatType;
      central.set(
        type,
        (central.get(type) ?? Weight.zero).plus(line.centralKg),
      );
    }
  for (const [meatType, qty] of central)
    if (qty.milli)
      notes.push({
        kind: "meatStock",
        input: { meatType, qty: String(qty.value), note },
        // PO meat counted on every day: so does this, from the first day there is.
        date: firstDay,
      });
  const arrive = (
    meatType: string,
    kg: Quantity,
    to: string,
    date: string,
    receive = "now",
  ) => {
    if (kg.milli <= 0) return;
    const qty = String(kg.value);
    notes.push(
      { kind: "meatStock", input: { meatType, qty, note }, date },
      {
        kind: "transfer",
        input: {
          meatType,
          qty,
          from: centralPlace,
          to,
          receive,
          note,
        },
        date,
      },
    );
  };
  for (const e of entries(db, "receive", lot.id))
    arrive(
      lotMeatType(db, lot.id, e.values.lineId),
      Weight.of(Number(e.values.kg)),
      e.branch,
      e.date,
    );
  for (const e of entries(db, "transfer", lot.id)) {
    const confirm = e.values.receive === "confirm";
    const receipt = entries(db, "transferReceive", undefined, e.values.to).find(
      (r) => r.values.transferId === e.id,
    );
    arrive(
      lotMeatType(db, lot.id, e.values.lineId),
      Weight.of(Number(e.values.qty)),
      e.values.to,
      receipt?.date ?? e.date,
      confirm && !receipt ? "confirm" : "now",
    );
  }
  return notes;
}

/** A whole PO deleted in one save: a `void` of every live entry on it (its notes and the PO
 *  itself, a branch's receipt of it included), all with one `group`. Its renumberings and its
 *  archive stay. A PO รมควัน's meat stays where it is (`carryOvers`, in the same group): every
 *  stock balance reads as before, which `balanceBlock` checks once over the set.
 *  shortcut: a PO เนื้อ's raw meat still held at the seller leaves with it; no place holds raw
 *  meat without a PO yet. `undoGroup` with the returned group puts all of it back. */
export function deleteLot(
  db: Database,
  by: Actor,
  lotId: string,
  date: string,
  reason = "",
): { db: Database; group: string } {
  assert(by.role === "owner", forbidden);
  const lot = liveLots(db).find((l) => l.id === lotId);
  assert(lot && !lot.old, "ไม่พบ PO ที่จะลบ");
  const notes = liveEntries(db).filter(
    (e) =>
      e.lotId === lotId && !["archive", "lotEdit", "config"].includes(e.kind),
  );
  assert(notes.length, "PO นี้ไม่มีรายการให้ลบ");
  const group = newId();
  // What it put in stock first, so no balance dips on the way.
  let next = db;
  for (const carry of lot.kind ? carryOvers(db, lot) : [])
    next = mutate(next, by, carry.kind, carry.input, "", carry.date, {
      kept: {
        meatType: carry.input.meatType,
        qty: carry.input.qty,
        // A project deleted since it got the meat.
        ...(carry.input.to && { to: carry.input.to }),
      },
      group,
      checked: false,
    });
  const carried = next.entries.slice(db.entries.length).map((e) => e.id);
  // The steps first, the PO itself (its `purchase` or `smokeOrder`, first in the log) last.
  for (const e of notes.reverse())
    next = mutate(
      next,
      by,
      "void",
      { targetId: e.id, reason, group },
      "",
      date,
      { checked: false },
    );
  const block = balanceBlock(db, next, [...carried, ...notes.map((e) => e.id)]);
  assert(!block, block);
  return { db: next, group };
}

/** Undoes every delete of one action (`values.group` of its `void` rows, e.g. deleteLot's) still
 *  in force, in one save: the last deleted first back. */
export function undoGroup(
  db: Database,
  by: Actor,
  group: string,
  date: string,
): Database {
  const voids = db.entries.filter(
    (e) => e.kind === "void" && e.values.group === group && !isVoided(db, e.id),
  );
  assert(group && voids.length, "ไม่พบรายการที่จะย้อนกลับ");
  // The deleted back first, then the notes that carried their stock over (deleteLot) go.
  let next = db;
  for (const e of voids.reverse())
    next = mutate(next, by, "void", { targetId: e.id }, "", date, {
      checked: false,
    });
  const carried = liveEntries(next).filter(
    (e) => e.kind !== "void" && e.values.group === group,
  );
  for (const e of carried)
    next = mutate(next, by, "void", { targetId: e.id }, "", date, {
      checked: false,
    });
  const block = balanceBlock(db, next, [
    ...voids.map((e) => e.values.targetId),
    ...carried.map((e) => e.id),
  ]);
  assert(!block, block);
  return next;
}

/** The Settings lists `moveConfigRow` / `restoreConfigRow` change, by `config` key. */
export type ConfigList =
  Exclude<keyof typeof settingLists, "suppliers"> | "products";
/** A list as it stands now, as saved: the material list with the branches' rows laid over. */
function listRows(db: Database, key: ConfigList): Values[] {
  if (key === "materialList")
    return materialList(db).map((m) => ({ ...m }) as unknown as Values);
  if (key === "products" && !db.config.products)
    return products(db.config).map(
      (p) =>
        ({
          id: p.id,
          code: p.code,
          name: p.name,
          unit: p.unit,
          items: [...p.items].map(([id, qty]) => ({ id, qty: String(qty) })),
        }) as unknown as Values,
    );
  try {
    const rows: unknown = JSON.parse(db.config[key] ?? seed.config[key]);
    if (Array.isArray(rows)) return rows;
  } catch {}
  return [];
}
const rowKey = (key: ConfigList) =>
  key === "salesChannels" ? "key" : key === "projects" ? "slug" : "id";
function saveList(
  db: Database,
  by: Actor,
  key: ConfigList,
  id: string,
  change: (rows: Values[], at: number) => Values[],
  date: string,
) {
  const rows = listRows(db, key);
  const at = rows.findIndex((row) => row[rowKey(key)] === id);
  assert(at >= 0, "ไม่พบแถวนี้ในรายการ");
  return mutate(
    db,
    by,
    "config",
    { [key]: JSON.stringify(change(rows, at)) },
    "",
    date,
  );
}
/** A Settings list with the row `id` moved to position `to` (0 first). */
export const moveConfigRow = (
  db: Database,
  by: Actor,
  key: ConfigList,
  id: string,
  to: number,
  date: string,
) =>
  saveList(
    db,
    by,
    key,
    id,
    (rows, at) => {
      const [row] = rows.splice(at, 1);
      rows.splice(Math.max(0, Math.min(to, rows.length)), 0, row);
      return rows;
    },
    date,
  );
/** A row deleted in Settings back in its list (`removed` cleared). A name a live row holds
 *  is refused (checkConfig). */
export const restoreConfigRow = (
  db: Database,
  by: Actor,
  key: ConfigList,
  id: string,
  date: string,
) =>
  saveList(
    db,
    by,
    key,
    id,
    (rows, at) => {
      assert(rows[at].removed, "แถวนี้ยังไม่ได้ลบ");
      rows[at] = without(rows[at], ["removed"]);
      return rows;
    },
    date,
  );

/** `name` of `group` no longer suggested (`rememberedNames`) until a later note names it; its notes
 *  stand. */
export function forgetName(
  db: Database,
  by: Actor,
  group: Remembered,
  name: string,
  date: string,
): Database {
  const removed = new Date().toISOString();
  const save = (input: Values) => mutate(db, by, "config", input, "", date);
  if (group !== "vendor")
    return save({
      forgotten: JSON.stringify({
        customer: forgottenNames(db.config, "customer"),
        person: forgottenNames(db.config, "person"),
        [group]: {
          ...forgottenNames(db.config, group),
          [normName(name)]: removed,
        },
      }),
    });
  const rows = suppliers(db.config);
  const same = (row: Values) => normName(row.name) === normName(name);
  return save({
    suppliers: JSON.stringify(
      rows.some(same)
        ? rows.map((row) => (same(row) ? { ...row, removed } : row))
        : [...rows, { id: `sup-${Date.now().toString(36)}`, name, removed }],
    ),
  });
}

/** The rows old rules hang on (checkConfig): never deleted for good. */
const fixedRows: Partial<Record<ConfigList, string[]>> = {
  meatTypes: [meatItem],
  salesChannels: ["lineMan"],
  products: [boxProduct],
  payCategories: payCategories(seed.config).map((c) => c.id),
  projects: [shopProject],
};
/** What names project `slug`: a live note's `project` or place (`from`, `to`, `warehouse`), and an
 *  edit's old or new one (`from.project`, `to.project`, …, kept in the history). */
const projectUses = (db: Database, slug: string) => {
  const names = (v: Values, prefix = "") =>
    ["project", "from", "to", "warehouse"].some(
      (key) => v[prefix + key] === slug,
    );
  return (
    liveEntries(db).filter((e) => e.kind !== "config" && names(e.values))
      .length +
    db.entries.filter(
      (e) =>
        e.kind === "entryEdit" &&
        (names(e.values, "from.") || names(e.values, "to.")),
    ).length
  );
};
/** The live notes that name a row by one of `tokens` (its id, its code): as a value
 *  (`meatType`, `category`, `item`, `sku`, `channel`) or as the end of a key (`used.<id>`,
 *  `product.<id>`, a channel's `sales.` key). A Settings save and a branch's sheet row
 *  (`stockItem`) are list edits, not notes of it. */
const notesNaming = (db: Database, tokens: string[]) =>
  liveEntries(db).filter(
    (e) =>
      e.kind !== "config" &&
      e.kind !== "stockItem" &&
      Object.entries(e.values).some(
        ([key, value]) =>
          key !== "missing" &&
          value !== "" &&
          tokens.some((t) => value === t || key === t || key.endsWith(`.${t}`)),
      ),
  ).length;
const inUse = (n: number) =>
  `ลบถาวรไม่ได้: มีบันทึก ${n} รายการที่ใช้รายการนี้อยู่`;
/** Why row `id` of Settings list `key` cannot be deleted for good, or undefined: it must be
 *  deleted (`removed`) first, not a row old rules hang on, named on no live note, and no
 *  product's component. */
export function purgeBlock(
  db: Database,
  key: ConfigList,
  id: string,
): string | undefined {
  const row = listRows(db, key).find((row) => row[rowKey(key)] === id);
  if (!row) return "ไม่พบแถวนี้ในรายการ";
  if (!row.removed) return "ลบรายการนี้ก่อน จึงลบถาวรได้";
  if (fixedRows[key]?.includes(id)) return "รายการตั้งต้น ลบถาวรไม่ได้";
  const used =
    key === "projects"
      ? projectUses(db, id)
      : notesNaming(
          db,
          [id, key === "products" ? "" : row.sku || row.code].filter(Boolean),
        );
  if (used) return inUse(used);
  const product = products(db.config).find((p) => p.items.has(id));
  if (key !== "products" && product)
    return `ลบถาวรไม่ได้: เป็นส่วนประกอบของสินค้า「${product.name}」`;
}
/** Row `id` taken out of Settings list `key` for good, when `purgeBlock` allows it. Its code
 *  is free again: the next row may get it (`lastCode`). */
export function purgeConfigRow(
  db: Database,
  by: Actor,
  key: ConfigList,
  id: string,
  date: string,
): Database {
  const reason = purgeBlock(db, key, id);
  assert(!reason, reason ?? "");
  return saveList(db, by, key, id, (rows, at) => rows.toSpliced(at, 1), date);
}
