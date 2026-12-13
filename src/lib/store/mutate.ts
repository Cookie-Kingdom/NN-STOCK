/** `mutate`: the only way to change the database. A note is checked by one pass over its
 *  form's fields (`fields` in forms.ts). It refuses (a thrown Error with a Thai message) only
 *  what would make the log wrong: a future or bad date, a typed value that is not a number, a
 *  note the account may not jot, a lot or a choice that is not there (V2-RUL-01). An empty core
 *  field is saved and listed in `missing` (V2-RUL-02); nothing else is checked or warned. */
import { addressParts, addressValue } from "../address";
import { fields, mustFill, type Field } from "../forms";
import { retainedAccounting } from "./imported-accounting";
import { cashOpeningBalances } from "./cash-opening";
import { dateLabel, today } from "../format";
import { newId } from "../id";
import {
  batchKinds,
  boxProduct,
  lastProductCode,
  productCodeText,
  codeNumber,
  codeText,
  lastCode,
  ingredientList,
  ingredientType,
  isIngredientItem,
  products,
  productMoney,
  projectChannels,
  salesChannels,
  channelPrice,
  pointOf,
  salePriceKey,
  listNameError,
  branches,
  centralPlace,
  changeKinds,
  countReasons,
  otherCountReason,
  editLockedKeys,
  isNoteKind,
  isProductKey,
  isMeatItem,
  isRoundKind,
  meatItem,
  meatTypes,
  meatStage,
  rawMeatTypeOf,
  meatTypeOf,
  kindInfo,
  kindsFor,
  legacySale,
  oncePerLotKinds,
  titles,
  lotMovableKinds,
  pack,
  placesOf,
  projects,
  reservedSlugs,
  companyBudget,
  investBudgets,
  staffList,
  staffTypes,
  channelSettles,
  shopProject,
  payCategories,
  payrollCategory,
  seed,
  type Actor,
  type Database,
  type Entry,
  type EntryKind,
  type Lot,
  type NoteKind,
  type Product,
  type Values,
  foodivaPlace,
} from "./model";
import {
  archivedLots,
  centralMeatStock,
  countStatus,
  directMeatStock,
  decimal,
  defaultRound,
  entries,
  isVoided,
  liveEntries,
  liveLots,
  materialList,
  sheetItems,
  nextNumberPreview,
  poInfo,
  poLines,
  purchaseLots,
  receiptOf,
  shipments,
  smokeServiceRate,
  supplyLines,
  supplyOrders,
} from "./derived";
import {
  assetKinds,
  assetType,
  inventoryItems,
  itemBalances,
  stockCard,
  nextSku,
  packagingType,
  skuAfter,
  skuCatalogue,
  skuHigh,
  skuItem,
  transferItem,
  skuNameError,
} from "./ledger";
import { editBlock, voidBlock } from "./visibility";
const forbidden = "บัญชีนี้ไม่มีสิทธิ์จดรายการนี้";
const badNumber = "ใส่เป็นตัวเลข 0 ขึ้นไป";
function assert(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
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
function checkDay(value: string | undefined): asserts value {
  assert(value && isDay(value) && value >= "2020-01-01", "เลือกวันที่");
  assert(value <= today(), "วันที่อยู่ในอนาคต เลือกวันนี้หรือวันก่อนหน้า");
}
/** A `poLines` field as saved: JSON `[{ poLotId, kg }]`, "" for no line. A PO must be one the
 *  field offers (or one the edited entry already had) and is picked once; a kg is a number or
 *  left "" (not typed yet). */
function linesValue(f: Field, raw: string, kept: string[]): string {
  if (!raw.trim()) return "";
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
    assert(!seen.has(poLotId), "เลือก PO เนื้อซ้ำในรายการเดียวกัน");
    seen.add(poLotId);
    const kg = String(row?.kg ?? "").trim();
    assert(!kg || Number.isFinite(decimal(kg)), `${f.label}: ${badNumber}`);
    return { poLotId, kg: kg ? String(Number(kg)) : "" };
  });
  return lines.length ? JSON.stringify(lines) : "";
}
/** What `place` held of `itemId` at the end of `date`: the central meat as its card reads on
 *  that day (`centralMeatStock` is undated), anything else as `itemBalances` gives it. */
function heldOn(db: Database, itemId: string, place: string, date: string) {
  if (place !== centralPlace || !isMeatItem(itemId))
    return itemBalances(db, itemId, date).at[place] ?? 0;
  const card = stockCard(db, itemId, centralPlace, "9999-12-31");
  return card.rows.findLast((r) => r.date <= date)?.balance ?? card.opening;
}
/** A `receiptLines` field as saved: JSON `[{ name, unit, qty, price }]`, "" for no line. A
 *  line left wholly empty is dropped; a qty or a price is a number or left "". A quotation's
 *  line keeps its `detail` when typed. */
function receiptLinesValue(f: Field, raw: string): string {
  if (!raw.trim()) return "";
  let rows: unknown;
  try {
    rows = JSON.parse(raw);
  } catch {}
  assert(Array.isArray(rows), `${f.label}: อ่านรายการไม่ได้`);
  const lines = rows
    .map((row) => {
      const text = (key: string) => String(row?.[key] ?? "").trim();
      const figure = (key: string, label: string) => {
        const value = text(key);
        assert(
          !value ||
            (Number.isFinite(decimal(value)) && Number.isFinite(Number(value))),
          `${label}: ${badNumber}`,
        );
        return value ? String(Number(value)) : "";
      };
      return {
        name: text("name"),
        ...(text("detail") && { detail: text("detail") }),
        unit: text("unit"),
        qty: figure("qty", "จำนวน"),
        price: figure("price", "ราคาต่อหน่วย"),
      };
    })
    .filter((line) => Object.values(line).some(Boolean));
  return lines.length ? JSON.stringify(lines) : "";
}
/** The kg of a saved `poLines` value, added up. */
const linesKg = (value = "") =>
  poLines(value).reduce((total, line) => total + line.kg, 0);
const kgText = (x: number) =>
  x.toLocaleString("th-TH", { maximumFractionDigits: 2 });
/** What a refused choice is called, per select. */
const selectError: Record<string, string> = {
  poLotId: "ไม่พบ PO เนื้อที่เลือก",
  dispatchId: "ไม่พบรอบส่งไปรมควันนี้ใน PO รมควันที่เลือก",
  category: "เลือกหมวด",
  item: "เลือกรายการ",
  branch: "เลือกสาขา",
  from: "ไม่พบต้นทางที่เลือก",
  to: "ไม่พบปลายทางที่เลือก",
  transferId: "ไม่พบรายการย้ายที่รอสาขานี้ยืนยันรับ",
};
/** T10: the number of a move to a branch, `MV-YYYY-NNNN`: `nextNumberPreview`'s once it has a
 *  "transfer" case, else one past the highest of the year, a deleted move's included (as its
 *  papers are numbered): a number is never reused. */
function nextTransferNumber(db: Database, date: string) {
  const prefix = `MV-${date.slice(0, 4)}-`;
  const held = db.entries
    .filter(
      (e) =>
        e.kind === "transfer" && e.values.transferNumber?.startsWith(prefix),
    )
    .map((e) => Number(e.values.transferNumber.slice(prefix.length)) || 0);
  return (
    nextNumberPreview(db, "transfer", date) ??
    prefix + String(Math.max(0, ...held) + 1).padStart(4, "0")
  );
}
/** T11: a change (edit or delete) of a note of these kinds dated before today names its reason. */
export const reasonKinds: EntryKind[] = [
  "daily",
  "stockAdjust",
  "transfer",
  "transferReceive",
  "meatStock",
];
/** The checks and stamps of a sale's values `v` (2026-12-13), after the pass over its fields
 *  (whole pieces, nothing negative): a count typed for a menu or a channel the point does not
 *  offer is refused, not dropped; a closed day holds no piece; each line sold is stamped with
 *  its channel price now (an edit keeps the one it had: history does not move); a channel
 *  that sold with no reported money is listed in `missing` (ยังไม่ได้จด). */
function saleValues(
  db: Database,
  by: Actor,
  input: Values,
  v: Values,
  kept: Values,
  missing: string[],
) {
  const point = pointOf(db.config, by.branch ?? "");
  assert(point, "ไม่พบจุดขายของบัญชีนี้");
  const channels = salesChannels(db.config);
  const channelOf = (key: string) =>
    channels.find((c) => key.endsWith(`.${c.key}`));
  const counts = Object.keys(v).filter((key) => /^(qty|gift)\./.test(key));
  for (const [key, value] of Object.entries(input))
    if (
      (/^(qty|gift)\./.test(key) || channels.some((c) => c.key === key)) &&
      Number(value) &&
      v[key] === undefined
    )
      assert(
        false,
        key.startsWith("gift.") ||
          (key.startsWith("qty.") &&
            point.channels.includes(channelOf(key)?.key ?? ""))
          ? "เมนูนี้ไม่ได้ขายที่จุดขายนี้"
          : "ช่องทางนี้ไม่ได้ขายที่จุดขายนี้",
      );
  for (const key of counts)
    assert(
      !v[key] || Number.isInteger(Number(v[key])),
      "จำนวนชิ้นต้องเป็นจำนวนเต็ม",
    );
  if (v.closed) {
    v.closed = "1";
    assert(
      counts.every((key) => !Number(v[key])),
      "วันที่ไม่มีขายต้องไม่มีจำนวนขายหรือกล่องแจก",
    );
    assert(
      channels.every((c) => !Number(v[c.key])),
      "วันที่ไม่มีขายต้องไม่มียอดตามรายงาน",
    );
  }
  const sold = new Set<string>();
  for (const key of counts) {
    const channel = channelOf(key);
    if (!key.startsWith("qty.") || !channel || !Number(v[key])) continue;
    sold.add(channel.key);
    const product = key.slice(4, -channel.key.length - 1);
    const price = salePriceKey(product, channel.key);
    v[price] =
      kept[price] ??
      String(channelPrice(db.config, product, channel.key) ?? "");
  }
  for (const key of sold)
    if (!v[key] && !missing.includes(key)) missing.push(key);
  // Money with no piece is revenue of nothing: refused, but on a note saved before the lines
  // (its kept values hold no piece, gift or price key), whose money is as jotted.
  const old =
    Object.keys(kept).length > 0 &&
    !kept.closed &&
    !Object.keys(kept).some((k) => /^(qty|gift|price)\./.test(k));
  if (!old)
    for (const c of channels)
      assert(
        !Number(v[c.key]) || sold.has(c.key),
        `ใส่จำนวนที่ขายของ ${c.name} ที่มียอดตามรายงาน`,
      );
}
/** Why a point's sale of `date` cannot be saved ("" when it can): a day is closed (`closed`)
 *  only while it holds no sale of the point, and holds none while closed. `exceptId`: the sale
 *  being edited. */
function saleDayBlock(
  db: Database,
  point: string,
  date: string,
  closed: boolean,
  exceptId?: string,
) {
  const day = entries(db, "sale", undefined, point, date).filter(
    (e) => e.id !== exceptId,
  );
  if (closed && day.length) return "วันนี้มียอดขายจดไว้แล้ว";
  if (!closed && day.some((e) => e.values.closed))
    return "วันนี้บันทึกว่าไม่มีขายไว้แล้ว ให้ลบรายการนั้นก่อน";
  return "";
}
/** Why a work day of staff member `staff` on `date` cannot be saved ("" when it can): one is
 *  jotted for that day already. `exceptId`: the work day being edited. */
function workDayBlock(
  db: Database,
  staff: string,
  date: string,
  exceptId?: string,
) {
  const twice = entries(db, "workDay", undefined, undefined, date).some(
    (e) => e.id !== exceptId && e.values.staff === staff,
  );
  const name = staffList(db.config).find((s) => s.id === staff)?.name;
  return twice ? `${name} ลงวันที่ ${dateLabel(date)} ไว้แล้ว` : "";
}
/** 「รายชื่อพนักงาน」 being saved: a row the list does not hold gets the next `ST-NNNN` (one past
 *  the highest held), `since` the day; a row deleted gets `removedOn`, kept while deleted. */
function withStaffIds(db: Database, json: string, date: string) {
  let rows: unknown;
  try {
    rows = JSON.parse(json);
  } catch {}
  if (!Array.isArray(rows)) return json;
  const was = new Map(listRows(db, "staffList").map((row) => [row.id, row]));
  let high = Math.max(0, ...[...was.keys()].map((id) => codeNumber("ST", id)));
  return JSON.stringify(
    (rows as Values[]).map((row) => {
      const old = was.get(row?.id);
      const out: Values = {
        ...row,
        id: old ? row.id : codeText("ST", ++high),
        since: old ? (old.since ?? "") : date,
      };
      delete out.removedOn;
      if (row.removed) out.removedOn = (old?.removed && old.removedOn) || date;
      return out;
    }),
  );
}
/** The rows of a JSON list typed by a form ("" is none). */
function jsonRows(raw = "", label: string): Values[] {
  let rows: unknown = [];
  try {
    rows = JSON.parse(raw.trim() || "[]");
  } catch {
    rows = null;
  }
  assert(Array.isArray(rows), `${label}: อ่านรายการไม่ได้`);
  return rows;
}
/** A typed figure: "" when empty, else a number not below zero (refused otherwise). */
function figureOf(value: unknown, label: string) {
  const text = String(value ?? "").trim();
  assert(
    !text || (Number.isFinite(decimal(text)) && Number.isFinite(Number(text))),
    `${label}: ${badNumber}`,
  );
  return text;
}
/** A supply PO's values (Inventory 2026-12-13, the mockup's `savePO`), after the pass over its
 *  fields: a seller and a place to deliver to (the central warehouse or a point that has not
 *  ended; fixed once saved, the entry is stamped with it); its `lines` an ingredient or a
 *  material of the catalogue each, once, with a qty and a price a unit not below zero, a line
 *  of qty 0 dropped and one at least left; each stamped with its code, name and unit (an
 *  edit keeps a line's item no longer in the catalogue). Numbered `PS-YYYY-NNNN` on the first
 *  save; `cancelled` "1" (an edit) is 「ยกเลิก」. */
function supplyOrderValues(
  db: Database,
  v: Values,
  kept: Values,
  date: string,
) {
  assert(v.supplier, "เลือกผู้ขาย");
  assert(v.to, "เลือกที่ส่งของ");
  assert(
    !kept.to || v.to === kept.to,
    "แก้ที่ส่งของไม่ได้ ให้ยกเลิกแล้วสร้างใบใหม่",
  );
  const point = pointOf(db.config, v.to);
  assert(
    !point?.to || point.to >= date || v.to === kept.to,
    `${point?.name}: จุดขายนี้จบแล้ว ส่งของไปไม่ได้`,
  );
  const items = inventoryItems(db).filter(
    (i) => i.group === "ingredient" || i.group === "material",
  );
  const was = supplyLines(kept.lines);
  const lines = jsonRows(v.lines, "รายการ")
    .map((row) => ({
      item: String(row?.item ?? ""),
      qty: figureOf(row?.qty, "จำนวน"),
      price: figureOf(row?.price, "ราคาต่อหน่วย"),
    }))
    .filter((line) => line.item || line.qty || line.price)
    .map((line) => {
      assert(line.item, "เลือกรายการ");
      const item = items.find((i) => i.id === line.item && !i.removed);
      const old = was.find((l) => l.item === line.item);
      assert(item || old, "ไม่พบรายการนี้ ให้เลือกจากรายการที่มีอยู่");
      assert(line.price || !Number(line.qty), "ใส่ราคาต่อหน่วย");
      return {
        item: line.item,
        sku: item?.code ?? old!.sku,
        name: item?.name ?? old!.name,
        unit: item?.unit ?? old!.unit,
        qty: Number(line.qty || 0),
        price: Number(line.price || 0),
      };
    })
    .filter((line) => line.qty > 0);
  assert(lines.length, "ใส่จำนวนอย่างน้อย 1 รายการ");
  assert(
    new Set(lines.map((l) => l.item)).size === lines.length,
    "มีรายการซ้ำกัน",
  );
  v.lines = JSON.stringify(lines);
  if (v.cancelled) v.cancelled = "1";
  v.orderNumber =
    kept.orderNumber || nextNumberPreview(db, "supplyOrder", date)!;
}
/** The one receipt of a supply PO (the mockup's `receivePO`): of a PO not cancelled and not
 *  received yet, on its day or after; a qty for every line it ordered, none below zero or
 *  above what was ordered, not all zero (cancel the PO instead); an expiry, when typed for a
 *  line that came in, a day after the receipt's. Its `lines` are saved in the PO's order. */
function supplyReceiveValues(
  db: Database,
  v: Values,
  kept: Values,
  date: string,
) {
  const order = supplyOrders(db).find((o) => o.entry.id === v.orderId);
  assert(order, "ไม่พบใบสั่งซื้อนี้");
  assert(
    !kept.orderId || kept.orderId === v.orderId,
    "แก้ใบสั่งซื้อที่รับไม่ได้ ให้ลบแล้วรับใหม่",
  );
  assert(order.status !== "cancelled", "ใบสั่งซื้อนี้ยกเลิกแล้ว");
  assert(!order.receipt || kept.orderId, "ใบสั่งซื้อนี้รับของแล้ว");
  assert(date >= order.entry.date, "วันที่รับต้องไม่ก่อนวันที่สั่ง");
  const point = pointOf(db.config, order.to);
  assert(
    !point?.to || point.to >= date,
    `${point?.name}: จุดขายนี้จบแล้ว รับของไม่ได้`,
  );
  const typed = jsonRows(v.lines, "รายการ");
  assert(
    typed.every((row) => order.lines.some((l) => l.item === row?.item)),
    "รายการนี้ไม่อยู่ในใบสั่งซื้อ",
  );
  const lines = order.lines.map((line) => {
    const row = typed.find((r) => r?.item === line.item);
    const qty = figureOf(row?.qty, "จำนวนที่รับ");
    assert(qty, "ใส่จำนวนที่รับจริงทุกรายการ");
    assert(Number(qty) <= line.qty, "จำนวนรับต้องไม่เกินที่สั่ง");
    const expiry = String(row?.expiry ?? "").trim();
    assert(
      !expiry || !Number(qty) || (isDay(expiry) && expiry > date),
      "ใส่วันหมดอายุที่ยังไม่ถึง",
    );
    // Named as the PO names it: a branch's copy and the log read it with no catalogue.
    return {
      item: line.item,
      sku: line.sku,
      name: line.name,
      unit: line.unit,
      qty: Number(qty),
      ...(expiry && Number(qty) ? { expiry } : {}),
    };
  });
  assert(
    lines.some((l) => l.qty > 0),
    "ยังไม่ได้รับของเลย ใช้ปุ่มยกเลิกแทน",
  );
  v.lines = JSON.stringify(lines);
}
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
  // A ledger row's รายจ่ายของ / รายรับของ is one pick, บริษัท or a project's name: the saved
  // shape (purpose "project" and its project) given by a caller is read as that name.
  if ((kind === "expense" || kind === "income") && input.purpose === "project")
    input = { ...input, purpose: input.project ?? "" };
  // A wage paid to a staff member of the list goes by their name when none is typed.
  if (kind === "expense" && input.staff && !input.item?.trim())
    input = {
      ...input,
      item: staffList(db.config).find((s) => s.id === input.staff)?.name ?? "",
    };
  // A round step left with no round goes on the newest one still missing it (defaultRound).
  if (isRoundKind(kind) && !input.dispatchId && lotId)
    input = { ...input, dispatchId: defaultRound(db, lotId, kind)?.id ?? "" };
  // The waste received starts at what the PO เนื้อ (or its invoice) says.
  if (kind === "ownerWasteReceive" && !input.receivedKg?.trim() && lotId) {
    const waste = poInfo(db, lotId).wasteKg;
    if (waste) input = { ...input, receivedKg: String(waste) };
  }
  // A dispatch saved with one `poLotId` (before several POs) is edited as one line.
  if (kind === "dispatch" && input.poLines === undefined && input.poLotId)
    input = {
      ...input,
      poLines: JSON.stringify([
        { poLotId: input.poLotId, kg: input.dispatchKg ?? "" },
      ]),
    };
  const fillMessage = (f: Field) =>
    `${f.type === "select" ? "เลือก" : "กรอก"}${f.label}`;
  const unfilled: Field[] = [];
  // T09: a move kept as a draft saves with anything left empty; it moves nothing until confirmed.
  const draft = kind === "transfer" && input.draft === "1";
  for (const f of fields(kind, db, by, lotId, kept)) {
    if (f.when && !f.when(input)) continue;
    let value = (input[f.key] ?? "").trim();
    if (value && f.type === "number") {
      assert(
        Number.isFinite(decimal(f.signed ? value.replace(/^-/, "") : value)) &&
          Number.isFinite(Number(value)),
        `${f.label}: ${f.signed ? "ใส่เป็นตัวเลข" : badNumber}`,
      );
      value = String(Number(value));
    }
    if (value && f.type === "date") assert(isDay(value), `เลือก${f.label}`);
    if (value && f.type === "time")
      assert(
        /^([01]\d|2[0-3]):[0-5]\d$/.test(value),
        "กรอกเวลาเป็น HH:mm เช่น 08:00",
      );
    if (value && f.type === "select" && value !== kept[f.key])
      assert(
        f.options?.some((option) =>
          kind === "expense" && f.key === "item"
            ? norm(option.value) === norm(value)
            : option.value === value,
        ),
        // A category in Settings that this account's form does not offer (V2-ACC-02, 07).
        f.key === "category" &&
          payCategories(db.config).some((c) => c.id === value)
          ? forbidden
          : (selectError[f.key] ?? `เลือก${f.label}`),
      );
    // The bytes (until persistence moves them to storage) and where they went.
    if (f.type === "file")
      for (const suffix of ["Data", "StorageKey"])
        if (input[f.key + suffix]) v[f.key + suffix] = input[f.key + suffix];
    if (f.type === "poLines")
      value = linesValue(f, value, [
        ...poLines(kept[f.key]).map((line) => line.poLotId),
        ...(kept.poLotId ? [kept.poLotId] : []),
      ]);
    if (f.type === "receiptLines") value = receiptLinesValue(f, value);
    // Parts trimmed, empty ones dropped; an address of one line (saved before) as it is.
    const parts = f.type === "address" && addressParts(value);
    if (parts) value = addressValue(parts);
    if (!value && mustFill(kind, f, input))
      // A move's meat fills its item and source below, so it is checked there.
      if (kind === "transfer") unfilled.push(f);
      else assert(false, fillMessage(f));
    if (f.core && !value) missing.push(f.key);
    v[f.key] = value;
  }
  // V2-CAL-01: money from the old books is no form field, so nobody jots it; an edit keeps
  // it, and it stands for the channel money the form asks for.
  // Tubes sold apart had a field of their own once: an edit keeps what such a note took.
  if ((kind === "sale" || kind === "influencerBox") && kept.chiliAddons)
    v.chiliAddons = kept.chiliAddons;
  if (kind === "sale" && kept[legacySale.key])
    v[legacySale.key] = kept[legacySale.key];
  // The pay form no longer names a payable (retired 2026-12-07): an edit keeps the one it paid.
  if (kind === "pay" && kept.payableId) v.payableId = kept.payableId;
  // A transfer with no PO may move a kind of meat (2026-12-09), picked in 「รายการ」 or named
  // by `meatType` (the Stock page's direct meat, an old note): it goes by the meat's name and,
  // with no source, leaves the central warehouse, so neither is left unjotted.
  const meat =
    kind === "transfer" && !lotId
      ? transferItem(db, v.item ?? "", kept, input.meatType ?? kept.meatType)
          .meat
      : undefined;
  if (meat) {
    v.meatType = meat.id;
    v.item = v.itemName = meat.name;
    v.from ||= centralPlace;
    for (const key of ["item", "from"])
      if (missing.includes(key)) missing.splice(missing.indexOf(key), 1);
  }
  // UX-07 (2026-12-12): a move is saved only whole (item, places, quantity).
  const gap = unfilled.find((f) => !v[f.key]);
  if (gap) assert(false, fillMessage(gap));
  // A sale's products are rows of one list: none is not jotted while any has a count.
  if (
    kind === "sale" &&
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
    if (!v.dispatchKg && linesKg(v.poLines)) {
      v.dispatchKg = String(linesKg(v.poLines));
      missing.splice(missing.indexOf("dispatchKg"), 1);
    }
    // V2-LOT-03: the meat is from POs เนื้อ that add up to the weight sent, every kg typed.
    const rows: Values[] = v.poLines ? JSON.parse(v.poLines) : [];
    const inputType = rawMeatTypeOf(db.lots.find((lot) => lot.id === lotId));
    assert(
      rows.every(
        (row) =>
          rawMeatTypeOf(db.lots.find((lot) => lot.id === row.poLotId)) ===
          inputType,
      ),
      "เลือก PO เนื้อชนิดเดียวกับเนื้อดิบใน PO รมควัน",
    );
    assert(rows.length, "เลือก PO เนื้อที่ส่งไปรม");
    assert(
      rows.every((row) => row.kg !== ""),
      "ใส่น้ำหนัก (กก.) ของ PO เนื้อให้ครบทุกบรรทัด",
    );
    const total = linesKg(v.poLines);
    assert(
      Math.abs(total - Number(v.dispatchKg)) < 0.005,
      `น้ำหนักจาก PO เนื้อรวม ${kgText(total)} กก. ไม่เท่าน้ำหนักที่ส่ง ${kgText(Number(v.dispatchKg))} กก.`,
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
  if (kind === "purchase" || kind === "smokeOrder")
    checkStage(
      v.meatType || meatItem,
      "raw",
      kept.meatType || (Object.keys(kept).length ? meatItem : ""),
    );
  if (kind === "smokeOrder")
    checkStage(v.outputMeatType ?? "", "cooked", kept.outputMeatType);
  // A transfer moves any kind of meat a place holds, raw or cooked (2026-12-09).
  if (kind === "meatStock" || (kind === "receive" && !lotId))
    checkStage(v.meatType ?? "", "cooked", kept.meatType);
  if (kind === "receive" && lotId) {
    const lot = db.lots.find((lot) => lot.id === lotId);
    // A legacy SO without an output remains receivable under its historical kind.
    if (lot?.values.outputMeatType)
      checkStage(
        meatTypeOf(lot),
        "cooked",
        Object.keys(kept).length ? meatTypeOf(lot) : "",
      );
  }
  if (kind === "sale") saleValues(db, by, input, v, kept, missing);
  // Booth cash handed over names the point that held it (boothCash).
  if (
    kind === "income" &&
    v.incomeType === "sales" &&
    salesChannels(db.config).find((c) => c.key === v.channel)?.settle ===
      "handover"
  )
    assert(v.point, "เลือกจุดขายที่นำส่งเงินสด");
  // A sales receipt goes by its channel (ledgerRows): its item may stay empty.
  if (kind === "income" && v.channel && missing.includes("item"))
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
  if (
    (kind === "expense" || kind === "income") &&
    v.purpose &&
    v.purpose !== "company"
  ) {
    v.project = v.purpose;
    v.purpose = "project";
  }
  /* An expense's item: a material, an ingredient or an asset of its list on Product, by its
   * SKU (ประเภท วัสดุบรรจุภัณฑ์ / วัตถุดิบ / สินทรัพย์); the other types have no list yet, or
   * type it (อื่นๆ), so no SKU. An edit that keeps its item (or the name it goes by now) keeps its SKU. */
  if (kind === "expense") {
    const list =
      v.itemType === ingredientType
        ? "ingredient"
        : v.itemType === packagingType
          ? "material"
          : v.itemType === assetType
            ? "asset"
            : "";
    const catalogue = skuCatalogue(db);
    const previous = catalogue.find((item) => item.sku === kept.sku);
    const unchanged =
      kept.item &&
      kept.itemType === v.itemType &&
      (norm(v.item) === norm(kept.item) ||
        (previous && norm(v.item) === norm(previous.name)));
    const selected =
      list &&
      catalogue.find(
        (item) =>
          !item.removed &&
          norm(item.name) === norm(v.item) &&
          (list === "ingredient"
            ? !!item.ingredient
            : list === "material"
              ? item.material
              : !item.material && !item.ingredient),
      );
    assert(
      !v.item || !list || unchanged || selected,
      "เลือกรายการที่มีอยู่ หรือเพิ่มรายการใหม่ที่หน้าตั้งค่า",
    );
    // A typed item's old code (none of the catalogue's) is not kept.
    v.sku = unchanged
      ? (previous && kept.sku) || (selected && selected.sku) || ""
      : (selected && selected.sku) || "";
    // An asset's terms (Accounting 2026-12-12, `assetTerms`): a life of whole months, at least
    // its kind's; a salvage under its cost; in use and disposed of within purchase..today.
    if (v.itemType === assetType) {
      const kind = assetKinds[v.assetKind ?? ""];
      if (v.assetLife) {
        assert(
          Number.isInteger(Number(v.assetLife)) && Number(v.assetLife) >= 1,
          "อายุการใช้งาน: ใส่จำนวนเดือนเป็นจำนวนเต็มตั้งแต่ 1",
        );
        assert(
          !kind?.minLife || Number(v.assetLife) >= kind.minLife,
          `${kind?.label}: อายุการใช้งานต้องไม่ต่ำกว่า ${kind?.minLife} เดือน (ภาษีหักค่าเสื่อมได้ไม่เกิน 20% ต่อปี)`,
        );
      }
      assert(
        !v.salvage || !v.amount || Number(v.salvage) < Number(v.amount),
        "มูลค่าซากต้องน้อยกว่ายอดจ่าย",
      );
      assert(
        !v.inUse || v.inUse >= date,
        "วันที่เริ่มใช้งานต้องไม่ก่อนวันที่ซื้อ",
      );
      if (v.disposedOn) {
        assert(
          v.disposedOn >= (v.inUse || date) && v.disposedOn <= today(),
          "วันที่ขาย / ตัดจำหน่ายต้องอยู่ระหว่างวันเริ่มใช้งานกับวันนี้",
        );
        assert(
          v.disposedFor !== undefined && v.disposedFor !== "",
          "กรอกขายได้ (ทิ้งหรือเสียหายใส่ 0)",
        );
      }
    }
  }
  if (kind === "meatStock") {
    assert(v.meatType, "เลือกชนิดเนื้อ");
    assert(
      v.qty && Number(v.qty) !== 0,
      "ใส่น้ำหนักที่เปลี่ยนแปลงมากกว่าหรือน้อยกว่า 0",
    );
    assert(v.note, "ใส่เหตุผลการเพิ่มหรือปรับยอดเนื้อ");
  }
  if (kind === "transfer" && !lotId && v.meatType) {
    // A kind of meat, kg from one place to another (an old note's Foodiva is the central one).
    assert(draft || v.to, "เลือกปลายทาง");
    assert(
      (v.from === foodivaPlace ? centralPlace : v.from) !== v.to,
      "ต้นทางและปลายทางเป็นที่เดียวกันไม่ได้",
    );
    assert(
      (draft && !v.qty) || (v.qty && Number(v.qty) > 0),
      "ใส่น้ำหนักมากกว่า 0",
    );
    v.sku = "";
  } else if (kind === "transfer" && lotId) {
    // Smoked meat, kg of its PO รมควัน, from Foodiva: no SKU, so no warehouse moves it.
    v.from = foodivaPlace;
    v.item =
      v.itemName = `เนื้อรมควัน ${db.lots.find((lot) => lot.id === lotId)?.poId ?? ""}`;
    v.sku = "";
  } else if (kind === "transfer") {
    assert(!v.from || v.from !== v.to, "ต้นทางและปลายทางเป็นที่เดียวกันไม่ได้");
    // Only an item of the catalogue moves, under the name it goes by now. `itemName`: a
    // branch's copy has no catalogue to look an item up in.
    const item = skuItem(db, v.item, kept);
    assert(!v.item || item, "ไม่พบรายการนี้ ให้เลือกจากรายการที่มีอยู่");
    v.item = v.itemName = item?.name ?? "";
    v.sku = item?.sku ?? "";
  }
  if (kind === "transfer") {
    if (draft) v.draft = "1";
    /* T10: a confirmed move (saved whole, or a draft confirmed) is numbered MV-YYYY-NNNN, kept
     * by every edit after; the number marks it as saved since T10. Such a move to a branch
     * waits for the branch's receipt (`receipt`), into the central warehouse it arrives at
     * once, and an edit to another place follows that (mutate refuses the move once a receipt
     * is in). A move saved before has no number: it arrives on its date, edited or not. */
    const confirming = !draft && (!Object.keys(kept).length || !!kept.draft);
    if (!draft && (confirming || kept.transferNumber)) {
      v.transferNumber = kept.transferNumber || nextTransferNumber(db, date);
      // 2026-12-13: any point of sale receives, a booth's too.
      if (pointOf(db.config, v.to ?? "")) v.receipt = "1";
    }
    // A point that ended before the move takes nothing new (an open or a future one does).
    const to = pointOf(db.config, v.to ?? "");
    assert(
      !to?.to || to.to >= date || v.to === kept.to,
      `${to?.name}: จุดขายนี้จบแล้ว ส่งของไปไม่ได้`,
    );
  }
  if (kind === "transferReceive" && !Object.keys(kept).length) {
    // T10: one receipt of a confirmed move sent to this branch with a receipt, not yet received.
    const sent = entries(db, "transfer").find((e) => e.id === v.transferId);
    assert(
      sent &&
        sent.values.receipt &&
        !sent.values.draft &&
        sent.values.to === by.branch,
      selectError.transferId,
    );
    assert(
      !entries(db, "transferReceive").some(
        (e) => e.values.transferId === sent.id,
      ),
      "รายการนี้ยืนยันรับแล้ว",
    );
    assert(date >= sent.date, "วันที่รับต้องไม่ก่อนวันที่ส่ง");
    // Left empty, all of it arrived.
    if (!v.receivedQty) {
      v.receivedQty = String(Number(sent.values.qty) || 0);
      missing.splice(missing.indexOf("receivedQty"), 1);
    }
    assert(
      Number(v.receivedQty) <= (Number(sent.values.qty) || 0),
      "จำนวนที่รับมากกว่าจำนวนที่ส่งไม่ได้",
    );
    assert(!v.checkNote, "ผลตรวจส่วนต่างให้ Owner ใส่โดยแก้ไขรายการรับ");
  }
  if (kind === "transferReceive") {
    // 2026-12-13: a receipt short of what was sent says why (its note).
    const sent = entries(db, "transfer").find((e) => e.id === v.transferId);
    // An edit is checked only when it changes what was received or the reason.
    const touched =
      !Object.keys(kept).length ||
      v.receivedQty !== kept.receivedQty ||
      (v.note ?? "") !== (kept.note ?? "");
    assert(
      !touched ||
        !sent ||
        !v.receivedQty ||
        Number(v.receivedQty) >= (Number(sent.values.qty) || 0) ||
        v.note,
      "รับไม่ครบ ต้องใส่เหตุผลในหมายเหตุ",
    );
  }
  if (kind === "stockCount") {
    // One item at one place: a point its own (by.branch), the Owner the central warehouse
    // (mutate makes the Owner's count of a point that point's note).
    if (by.role === "branch") v.place ||= by.branch ?? "";
    assert(placesOf(db.config).includes(v.place), "เลือกจุดเก็บที่นับ");
    assert(
      by.role === "branch"
        ? v.place === by.branch
        : !pointOf(db.config, v.place),
      forbidden,
    );
    const item = inventoryItems(db).find((i) => i.id === v.item);
    assert(item, "เลือกรายการ");
    assert(
      !Object.keys(kept).length ||
        (v.place === kept.place && v.item === kept.item),
      "แก้จุดเก็บหรือรายการไม่ได้ ให้ลบแล้วนับใหม่",
    );
    assert(v.qty, "ใส่จำนวนที่นับได้");
    v.sku = item.code || types.find((type) => type.id === item.id)?.code || "";
    v.itemName = item.name;
    // The system's figure when first saved; an edit keeps it (the difference is against it).
    v.before =
      kept.before ??
      String(Math.round(heldOn(db, item.id, v.place, date) * 1e9) / 1e9 + 0);
    const differs = Number(v.qty) !== Number(v.before) || Number(v.damaged) > 0;
    assert(!differs || v.reason, "ใส่เหตุผลของส่วนต่าง");
    assert(
      v.reason !== otherCountReason || v.note,
      `เหตุผล "${otherCountReason}" ต้องใส่รายละเอียด`,
    );
    assert(
      !v.reason || (countReasons as readonly string[]).includes(v.reason),
      "เลือกเหตุผล",
    );
    // Only the Owner sends a count back, by editing it (mutate's edit path checks who).
    assert(
      !v.recountNote || Object.keys(kept).length,
      "ให้นับใหม่ได้เฉพาะ Owner โดยแก้ไขผลนับ",
    );
  }
  if (kind === "stockAdjust" && input.countId) {
    /* 2026-12-13: the Owner confirms a count: its difference (counted − the system's figure
     * when it was saved) is added at its place on its date (`delta`), never written over.
     * Every value comes from the count. */
    const count = entries(db, "stockCount").find((e) => e.id === input.countId);
    assert(count, "ไม่พบผลนับนี้");
    assert(
      kept.countId === count.id || countStatus(db, count) === "pending",
      "ผลนับนี้ไม่ได้รอยืนยันแล้ว",
    );
    const c = count.values;
    const meat = types.find((type) => type.id === c.item);
    Object.assign(v, {
      countId: count.id,
      delta: "1",
      warehouse: c.place,
      item: meat ? meat.id : c.itemName,
      itemName: c.itemName,
      sku: c.sku,
      qty: String(
        Math.round((Number(c.qty) - Number(c.before)) * 1e9) / 1e9 + 0,
      ),
      note: c.reason || c.note || "",
    });
    delete v.missing;
  } else if (kind === "stockAdjust") {
    // One item of the catalogue, at one place, set to a balance, with a reason.
    assert(placesOf(db.config).includes(v.warehouse), "เลือกคลัง");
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
  if (kind === "workDay") {
    // A daily staff member of the list, at one place (a point its own), a full or half day.
    if (by.role === "branch") v.place ||= by.branch ?? "";
    assert(
      !kept.place || v.place === kept.place,
      "แก้ที่ทำงานไม่ได้ ให้ลบแล้วจดใหม่",
    );
    assert(placesOf(db.config).includes(v.place), "เลือกที่ทำงาน");
    assert(
      by.role === "branch"
        ? v.place === by.branch
        : !pointOf(db.config, v.place),
      forbidden,
    );
    const member = staffList(db.config).find((s) => s.id === v.staff);
    assert(member, "เลือกพนักงาน");
    assert(!member.removed || v.staff === kept.staff, "พนักงานคนนี้ถูกลบแล้ว");
    assert(member.type === "daily", "ลงวันทำงานได้เฉพาะพนักงานรายวัน");
    assert(v.days === "1" || v.days === "0.5", "เลือกเต็มวันหรือครึ่งวัน");
    delete v.missing;
  }
  if (kind === "expense" && v.staff) {
    const member = staffList(db.config).find((s) => s.id === v.staff);
    assert(
      member && (!member.removed || v.staff === kept.staff),
      "เลือกพนักงาน",
    );
  }
  if (kind === "supplyOrder") supplyOrderValues(db, v, kept, date);
  if (kind === "supplyReceive") supplyReceiveValues(db, v, kept, date);
  // Issued by the web on the first save, never changed by an edit (it keeps the one it has).
  if (kind === "goodsReceipt")
    v.receiptNumber = kept.receiptNumber || nextNumberPreview(db, kind, date)!;
  if (kind === "quotation")
    v.quotationNumber =
      kept.quotationNumber || nextNumberPreview(db, kind, date)!;
  if (kind === "dispatch" || kind === "return")
    v.transferNumber =
      input.transferNumber || nextNumberPreview(db, kind, date)!;
  if (kind === "smokeOrder") {
    // The rate by the Settings tiers unless one is typed; the estimate is kg × rate.
    const kg = Number(v.rawKg || 0);
    if (!v.serviceRate && kg)
      v.serviceRate = String(smokeServiceRate(db.config, kg));
    v.estimatedCost =
      kg && v.serviceRate ? String(kg * Number(v.serviceRate)) : "";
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
/** What a Lot รมควัน caches of its PO รมควัน: the kind of meat, for a branch. */
const lotCache = (v: Values): Values => ({
  ...(v.meatType && { meatType: v.meatType }),
  ...(v.outputMeatType && { outputMeatType: v.outputMeatType }),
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
/** A list setting, with the value that names each row. */
const settingLists: Record<string, { label: string; id: string }> = {
  salesChannels: { label: "ช่องทางขาย", id: "key" },
  materialList: { label: "รายการวัสดุบรรจุภัณฑ์", id: "id" },
  payCategories: { label: "หมวดจ่ายเงิน", id: "id" },
  meatTypes: { label: "รายการเนื้อ", id: "id" },
  ingredientList: { label: "รายการวัตถุดิบ", id: "id" },
  suppliers: { label: "รายชื่อผู้ขาย", id: "id" },
  fixedCosts: { label: "ค่าใช้จ่ายคงที่ต่อเดือน", id: "id" },
  projects: { label: "โปรเจกต์", id: "id" },
  staffList: { label: "รายชื่อพนักงาน", id: "id" },
};
/** The rows of list `key` of `config`, as stored (the seed's when none is). */
function storedList(config: Values, key: string): Values[] {
  try {
    const rows: unknown = JSON.parse(config[key] ?? seed.config[key] ?? "[]");
    if (Array.isArray(rows)) return rows;
  } catch {}
  return [];
}
/** The settings of a `config` entry, checked: whatever a figure or a form reads must be
 *  readable. `before` is the settings it is saved over (the material list as it stands): a row
 *  added or renamed must not take a name its list holds (`listNameError`). `stored` is the
 *  settings as saved, whose rows show which had a unit. */
function checkConfig(v: Values, before: Values, stored: Values = before) {
  if (v.cashOpeningBalances !== undefined)
    for (const opening of cashOpeningBalances(v.cashOpeningBalances))
      checkDay(opening.date);
  const amount = (value: unknown) =>
    Number.isFinite(decimal(String(value ?? "")));
  const figure = "ใส่เป็นตัวเลข 0 ขึ้นไป";
  for (const [key, label] of Object.entries(settingNumbers))
    if (v[key] !== undefined) assert(amount(v[key]), `${label}: ${figure}`);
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
    assert(
      figures(
        rows.flatMap((row) => [
          row.price,
          row.cost,
          // A price per sales channel, by the channel's key.
          ...Object.values(row.prices ?? {}),
        ]),
      ),
      `${label}: ราคาและต้นทุน${figure}`,
    );
    // The sales channels a product is sold on: absent is every channel.
    const keys = salesChannels({ ...before, ...v }).map((c) => c.key);
    assert(
      rows.every(({ channels }: { channels?: unknown }) =>
        channels === undefined
          ? true
          : Array.isArray(channels) &&
            once(channels) &&
            channels.every((key) => keys.includes(key)),
      ),
      `${label}: ช่องทางขายของสินค้าไม่มีในหน้าตั้งค่า`,
    );
    assert(
      rows.every((row) =>
        [undefined, "", "baht", "pct"].includes(row.otherMode),
      ),
      `${label}: อ่านรายการไม่ได้`,
    );
  }
  if (v.products !== undefined || v.productMoney !== undefined) {
    const after = { ...before, ...v };
    const known = projects(after).map((p) => p.id);
    for (const row of rowsOf(v.products ?? "[]") ?? []) {
      const chosen: unknown = (row as { projects?: unknown }).projects;
      assert(
        chosen === undefined || (Array.isArray(chosen) && once(chosen)),
        `${label}: อ่านรายการไม่ได้`,
      );
      assert(
        row.category === undefined || typeof row.category === "string",
        `${label}: อ่านรายการไม่ได้`,
      );
    }
    // Menu & Recipe (2026-12-13, mockup): a menu that names its projects, added or changed by
    // this save, has a หมวด, a recipe and a price on every channel it is sold on there. A
    // loss-making price is the page's to ask about, never refused.
    const sig = (config: Values, p: Product) => {
      const { price, cost, otherMode, prices, channels } = productMoney(
        config,
        p.id,
      );
      return JSON.stringify([
        p.name,
        p.unit,
        p.category,
        p.projects,
        [...p.items].sort(),
        [price, cost, otherMode, prices, channels],
      ]);
    };
    const was = new Map(products(before).map((p) => [p.id, p]));
    for (const p of products(after)) {
      const old = was.get(p.id);
      // Only the projects a save adds or changes must exist: an untouched menu never blocks
      // another's save.
      assert(
        !p.projects ||
          JSON.stringify(p.projects) === JSON.stringify(old?.projects) ||
          p.projects.every((id) => known.includes(id)),
        `${label}: ไม่พบโปรเจกต์ที่เลือกในหน้าตั้งค่า`,
      );
      // หยุดขาย or deleted alone is not a change of the menu (`sig` leaves them out).
      if (!p.projects || p.removed) continue;
      if (old && sig(before, old) === sig(after, p)) continue;
      const menu = `เมนู「${p.name}」`;
      assert(p.category, `${menu}: ใส่หมวด`);
      assert(p.items.size, `${menu}: ใส่ปริมาณวัตถุดิบอย่างน้อย 1 รายการ`);
      assert(
        p.projects.length,
        `${menu}: เลือกโปรเจกต์ที่ขายเมนูนี้อย่างน้อย 1 โปรเจกต์`,
      );
      const { channels } = productMoney(after, p.id);
      const names = salesChannels(after);
      const noPrice = projectChannels(after, p.projects).filter(
        (key) =>
          (!channels || channels.includes(key)) &&
          !((channelPrice(after, p.id, key) ?? 0) > 0),
      );
      assert(
        !noPrice.length,
        `${menu}: ยังไม่ได้ตั้งราคา ${noPrice
          .map((key) => names.find((c) => c.key === key)?.name ?? key)
          .join(", ")}`,
      );
    }
  }
  if (v.skuNames !== undefined) {
    let rows: unknown;
    try {
      rows = JSON.parse(v.skuNames);
    } catch {}
    // The names themselves are checked over the whole catalogue (skuNameError).
    assert(Array.isArray(rows), "รายการสินทรัพย์: อ่านรายการไม่ได้");
    // A useful life in years: empty (not depreciated) or at least 1 month (depreciation
    // counts whole months).
    const bad = (rows as Values[]).find(
      (row) =>
        (row?.life ?? "") !== "" &&
        !(Math.round(decimal(String(row.life)) * 12) >= 1),
    );
    assert(
      !bad,
      `รายการสินทรัพย์: อายุการใช้งานของ「${bad?.name}」ใส่เป็นตัวเลขอย่างน้อย 1 เดือน (0.05 ปี)`,
    );
  }
  if (v.investBudgets !== undefined) {
    let budgets: unknown;
    try {
      budgets = JSON.parse(v.investBudgets);
    } catch {}
    assert(
      budgets && typeof budgets === "object" && !Array.isArray(budgets),
      "งบเงินลงทุน: อ่านรายการไม่ได้",
    );
    // The company, a project, or a key already saved (a project deleted for good since).
    const known = new Set([
      companyBudget,
      ...projects({ ...before, ...v }).map((p) => p.id),
      ...Object.keys(investBudgets(before)),
    ]);
    for (const [key, n] of Object.entries(budgets)) {
      assert(known.has(key), `งบเงินลงทุน: ไม่พบโปรเจกต์「${key}」`);
      assert(amount(n), `งบเงินลงทุน: ${figure}`);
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
    if (key === "suppliers") {
      assert(ids.includes("foodiva"), broken);
      // เครดิต (Inventory 2026-12-13): whole days, empty = due on the receipt's day.
      const days = rows.find(
        (row) =>
          !empty(row, "creditDays") &&
          !(
            /^\d+$/.test(String(row.creditDays)) &&
            Number(row.creditDays) <= 365
          ),
      );
      assert(
        !days,
        `${label}: เครดิตของ「${days?.name}」ต้องเป็นจำนวนวันเต็ม 0–365`,
      );
    }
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
      const days = rows.find(
        (row) =>
          !empty(row, "payDays") &&
          !(/^\d+$/.test(String(row.payDays)) && Number(row.payDays) <= 365),
      );
      assert(
        !days,
        `${label}: เงินเข้ากี่วันของ「${days?.name}」ต้องเป็นจำนวนวันเต็ม 0–365`,
      );
      // How its money comes in; a row saved before has none (an app).
      const settle = rows.find(
        (row) =>
          !empty(row, "settle") && !Object.hasOwn(channelSettles, row.settle),
      );
      assert(!settle, `${label}: เลือกวิธีที่เงินเข้าของ「${settle?.name}」`);
    }
    if (key === "staffList") {
      const type = rows.find(
        (row) => !Object.hasOwn(staffTypes, row.type ?? ""),
      );
      assert(!type, `${label}: เลือกประเภทของ「${type?.name}」`);
      const rate = rows.find(
        (row) => !(amount(row.rate) && Number(row.rate) > 0),
      );
      assert(
        !rate,
        `${label}: ค่าแรงของ「${rate?.name}」ใส่เป็นตัวเลขมากกว่า 0`,
      );
      numbers("ot", "ค่า OT ");
      // Where they work: the central warehouse or a point (one deleted since stays on its row).
      const at = placesOf({ ...before, ...v });
      const stored = storedList(before, key);
      const was = new Map(stored.map((row) => [row?.id, row?.place]));
      // A day or a month is how past wages were worked out: fixed once saved.
      const retyped = rows.find((row) =>
        stored.some((old) => old?.id === row.id && old.type !== row.type),
      );
      assert(
        !retyped,
        `${label}: เปลี่ยนประเภทของ「${retyped?.name}」ไม่ได้ ให้เพิ่มเป็นพนักงานใหม่`,
      );
      const place = rows.find(
        (row) => !at.includes(row.place) && was.get(row.id) !== row.place,
      );
      assert(!place, `${label}: เลือกที่ประจำของ「${place?.name}」`);
    }
    if (key === "projects") {
      type Row = Record<string, unknown>;
      const slugs = rows.map((row) => String(row.slug ?? ""));
      const bad = rows.find(
        (_, at) => !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slugs[at]),
      );
      assert(
        !bad,
        `${label}: ชื่อในลิงก์ของ「${bad?.name}」ใช้ a-z 0-9 และ - เท่านั้น`,
      );
      const reserved = slugs.find((slug) => reservedSlugs.includes(slug));
      assert(!reserved, `${label}: ชื่อในลิงก์「${reserved}」เป็นของหน้าอื่น`);
      assert(once(slugs), `${label}: ชื่อในลิงก์ซ้ำกัน`);
      const type = rows.find(
        (row) => row.type !== "delivery" && row.type !== "booth",
      );
      assert(!type, `${label}: เลือกประเภทของ「${type?.name}」`);
      const channels = salesChannels({ ...before, ...v }).map((c) => c.key);
      const pointRows = rows.map((row) =>
        (row as Row).points === undefined ? [] : (row as Row).points,
      );
      assert(pointRows.every(Array.isArray), broken);
      const all = (pointRows as Row[][]).flat();
      const pointIds = all.map((pt) => String(pt?.id ?? ""));
      assert(
        pointIds.every(Boolean) && once(pointIds),
        `${label}: จุดขายอ่านรายการไม่ได้`,
      );
      assert(
        !pointIds.includes(centralPlace) && !pointIds.includes(foodivaPlace),
        `${label}: จุดขายอ่านรายการไม่ได้`,
      );
      // The branches' accounts and the SQL map to these two.
      assert(
        branches.every((id) => pointIds.includes(id)),
        `${label}: สาขา${branches.join(" และ ")}ต้องอยู่ในรายการ`,
      );
      const shop = rows.find((row) => row.id === shopProject);
      assert(
        shop && !shop.removed,
        `${label}: โปรเจกต์ของสาขาต้องอยู่ในรายการ (ซ่อนไม่ได้)`,
      );
      // An id is fixed once saved: a new project goes by its slug, a new point by `pt-<n>`
      // (mutate issues both), so no id can take a word another key uses ("company", "all").
      const held = projects(before);
      const newProject = rows.find(
        (row) =>
          !held.some((p) => p.id === row.id) &&
          (row.id !== row.slug || row.id === companyBudget),
      );
      assert(!newProject, `${label}: รหัสของ「${newProject?.name}」ไม่ถูกต้อง`);
      const heldPoints = held.flatMap((p) => p.points);
      const newPoint = all.find(
        (pt) =>
          !heldPoints.some((h) => h.id === pt.id) &&
          !branches.includes(String(pt.id)) &&
          !/^pt-\d+$/.test(String(pt.id)),
      );
      assert(!newPoint, `${label}: รหัสจุดขาย「${newPoint?.name}」ไม่ถูกต้อง`);
      // A point's name is one of a kind over every project.
      const pointName = listNameError(
        all.map((pt) => ({ id: String(pt.id), name: String(pt.name ?? "") })),
        heldPoints.map((pt) => ({ id: pt.id, name: pt.name })),
      );
      assert(!pointName, `จุดขาย: ${pointName}`);
      rows.forEach((row, at) => {
        for (const pt of pointRows[at] as Row[]) {
          const name = String(pt.name ?? "").trim();
          assert(
            name,
            `${label}: มีจุดขายของ「${row.name}」ที่ยังไม่ได้ใส่ชื่อ`,
          );
          const keys = pt.channels;
          assert(
            Array.isArray(keys) &&
              keys.length > 0 &&
              once(keys) &&
              keys.every((k) => channels.includes(k)),
            `${label}: เลือกช่องทางขายของ「${name}」อย่างน้อย 1 ช่องทาง`,
          );
          const day = (value: unknown) =>
            typeof value === "string" && isDay(value);
          const typed = (value: unknown) => (value ?? "") !== "";
          if (row.type === "booth")
            assert(
              typed(pt.from) && typed(pt.to),
              `${label}: บูธ「${name}」ต้องมีวันเริ่มและวันจบ (วันจบไม่ก่อนวันเริ่ม)`,
            );
          // Any point's days, when typed: real days, the end not before the start.
          assert(
            (!typed(pt.from) || day(pt.from)) &&
              (!typed(pt.to) || day(pt.to)) &&
              !(
                typed(pt.from) &&
                typed(pt.to) &&
                String(pt.to) < String(pt.from)
              ),
            `${label}: วันเริ่ม–วันจบของ「${name}」ไม่ถูกต้อง (วันจบไม่ก่อนวันเริ่ม)`,
          );
          assert(
            (pt.rent ?? "") === "" || amount(pt.rent),
            `${label}: ค่าเช่าของ「${name}」${figure}`,
          );
        }
      });
    }
    if (key === "fixedCosts") {
      const none = rows.find((row) => empty(row, "amount"));
      assert(!none, `${label}: ยังไม่ได้ใส่ยอดเงินของ「${none?.name}」`);
      numbers("amount", "ยอดเงิน");
      // "" is ส่วนกลาง.
      const stray = rows.find(
        (row) => !empty(row, "branch") && !branches.includes(row.branch),
      );
      assert(!stray, `${label}: เลือกสาขาหรือส่วนกลางของ「${stray?.name}」`);
    }
    if (key === "payCategories") {
      const seeded = payCategories(seed.config).map((c) => c.id);
      assert(
        seeded.every((id) => ids.includes(id)),
        `${label}: หมวดตั้งต้นต้องอยู่ในรายการ (ลบได้ด้วยการซ่อน)`,
      );
    }
    // A row added from now on names its unit; one saved before units reads as its default.
    if (
      key === "meatTypes" ||
      key === "ingredientList" ||
      key === "materialList"
    ) {
      // A new row names its unit, and a row that has one keeps one; an old row saved
      // before units may still go without.
      const units = (config: Values) =>
        storedList(config, key).map((row): [string, string] => [
          row?.[id],
          String(row?.unit ?? "").trim(),
        ]);
      // The material list as it stands reads ชิ้น for a row saved without: ask the saved one.
      const had = new Map([...units(before), ...units(stored)]);
      const none = rows.find(
        (row) => had.get(row[id]) !== "" && !String(row.unit ?? "").trim(),
      );
      assert(!none, `${label}: ยังไม่ได้ใส่หน่วยนับของ「${none?.name}」`);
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
/** `config.projects` being saved (`json`) with its ids: a new project's is its slug, fixed from
 *  then on; a new point's the next `pt-<n>` past every one held now or sent. Anything
 *  unreadable is left for `checkConfig` to refuse. */
function withProjectIds(db: Database, json: string): string {
  type Row = Record<string, unknown>;
  let rows: unknown;
  try {
    rows = JSON.parse(json);
  } catch {}
  if (!Array.isArray(rows)) return json;
  const ptNumber = (id: unknown) =>
    Number(/^pt-(\d+)$/.exec(String(id ?? ""))?.[1] ?? 0);
  const pointsOf = (row: Row) =>
    Array.isArray(row?.points) ? (row.points as Row[]) : [];
  let high = Math.max(
    0,
    ...projects(db.config).flatMap((p) =>
      p.points.map((pt) => ptNumber(pt.id)),
    ),
    ...(rows as Row[]).flatMap((row) =>
      pointsOf(row).map((pt) => ptNumber(pt?.id)),
    ),
  );
  return JSON.stringify(
    (rows as Row[]).map((row) => ({
      ...row,
      id: row?.id || row?.slug || "",
      ...(Array.isArray(row?.points) && {
        points: pointsOf(row).map((pt) => ({
          ...pt,
          id: pt?.id || `pt-${++high}`,
        })),
      }),
    })),
  );
}
/** The live notes that name one of the projects `ids` (a ledger row's `project`) or one of the
 *  points `pointIds` (the branch a note is of, a place it names). */
const projectNotes = (db: Database, ids: string[], pointIds: string[]) =>
  liveEntries(db).filter(
    (e) =>
      e.kind !== "config" &&
      (pointIds.includes(e.branch) ||
        Object.entries(e.values).some(
          ([key, value]) =>
            key !== "missing" &&
            value !== "" &&
            (key === "project" ? ids : pointIds).includes(value),
        )),
  ).length;
/** The settings a `config` note is saved over: the material list as it stands (the branches'
 *  rows laid over it). */
const settingsNow = (db: Database): Values => ({
  ...db.config,
  materialList: JSON.stringify(materialList(db)),
});
/** An item name as matched: trimmed, case-insensitive (as `skuFor` matches it). */
const norm = (name = "") => name.trim().toLowerCase();
/** The rows of a `key` list being saved, each with its code: the one its id has now (whatever
 *  is sent), else the next `prefix` one past the highest held now (`lastCode`). */
function withCodes(
  db: Database,
  key: "meatTypes" | "ingredientList",
  prefix: string,
  json: string,
  had: { id: string; code: string }[],
): Values[] {
  const codes = new Map(had.map((row) => [row.id, row.code]));
  const rows = JSON.parse(json) as Values[];
  const highs = new Map(
    [prefix, ...(key === "meatTypes" ? ["RM", "CM"] : [])].map((p) => [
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
    const p = key === "meatTypes" ? (stage === "cooked" ? "CM" : "RM") : prefix;
    const high = (highs.get(p) ?? 0) + 1;
    const code = codes.get(row.id) || codeText(p, high);
    if (!codes.get(row.id)) highs.set(p, high);
    return { ...row, ...(key === "meatTypes" && { stage }), code };
  });
}
/** T15: the rows of a list being saved (`json`), each keeping the dated versions of `field`
 *  (`history`) it has in `before` (what is sent for them is ignored). A row whose `field`
 *  changed keeps its versions (a row with none: its old value from the
 *  start, "") and gets the new one from `from`. A new row has none: its value holds from the
 *  start. Unchanged is the value in force today (what the readers show, so a list saved back
 *  as read keeps a version dated later) or the newest stored; it keeps the stored value and
 *  versions. A new version goes in date order, replacing only one of the same day; the row's
 *  own value is the last version's.
 *  shortcut: a value set back to today's from a later day reads as unchanged; give that its own
 *  action if the Owner needs it. */
function versioned(
  before: Values[],
  json: string,
  id: string,
  field: string,
  history: string,
  from: string,
  same: (a: unknown, b: unknown) => boolean,
): string {
  type Row = Record<string, unknown>;
  const was = new Map((before as Row[]).map((row) => [row?.[id], row]));
  return JSON.stringify(
    (JSON.parse(json) as Row[]).map((row) => {
      const rest = { ...row };
      delete rest[history];
      const old = was.get(row[id]);
      if (!old) return rest;
      const had = Array.isArray(old[history])
        ? (old[history] as Row[])
        : undefined;
      const on = (day: string) =>
        had
          ? (had.findLast((v) => String(v.from) <= day) ?? had[0])[field]
          : old[field];
      if (same(on(today()), row[field]) || same(old[field], row[field]))
        return had ? { ...rest, [field]: old[field], [history]: had } : rest;
      // In date order; a version of the same day is replaced, the later ones stay.
      const versions = [
        ...(had ?? [{ from: "", [field]: old[field] ?? "" }]).filter(
          (version) => String(version.from) !== from,
        ),
        { from, [field]: row[field] ?? "" },
      ].sort((a, b) => (String(a.from) < String(b.from) ? -1 : 1));
      return { ...rest, [field]: versions.at(-1)![field], [history]: versions };
    }),
  );
}
/** A recipe (`[{ id, qty }]`) as compared: its components above 0, in id order. */
const recipeKey = (items: unknown) =>
  JSON.stringify(
    (Array.isArray(items) ? items : [])
      .map((row) => [String(row?.id ?? ""), Number(row?.qty) || 0])
      .filter(([id, qty]) => id && qty)
      .sort(),
  );
export function mutate(
  db: Database,
  by: Actor,
  kind: EntryKind,
  input: Values,
  lotId: string,
  date: string,
): Database {
  checkDay(date);
  assert(kind !== "stockItem", "เพิ่มหรือแก้ไขรายการที่หน้าตั้งค่า เท่านั้น");
  // The Owner's count of a point is the point's note, jotted for it (T12: Owner · แทน); so is
  // a work day at a point (Staff 2026-12-13), so the point sees it.
  if (
    (kind === "stockCount" || kind === "workDay") &&
    by.role === "owner" &&
    pointOf(db.config, input.place ?? "")
  )
    return mutate(
      db,
      { role: "branch", branch: input.place, actor: "owner" },
      kind,
      input,
      lotId,
      date,
    );
  const next: Database = structuredClone(db);
  // A branch account's branch is its own, never taken from the input (V2-ACC-08).
  const own = by.role === "branch" ? (by.branch ?? "") : "";
  // Any point of sale: a branch's account, or the Owner jotting for a booth (T12).
  if (by.role === "branch")
    assert(
      !!pointOf(db.config, own),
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
    // The day it is filed under now, an edit's move included.
    const targetDate = (
      entries(db, target.kind).find((e) => e.id === target.id) ?? target
    ).date;
    assert(
      reason.reason ||
        !reasonKinds.includes(target.kind) ||
        targetDate >= today(),
      "ใส่เหตุผลที่ลบรายการของวันก่อนหน้า",
    );
    // The entry this is about: the target itself, or the one its edit or delete names.
    const about = changeKinds.includes(target.kind)
      ? db.entries.find((e) => e.id === target.values.targetId)
      : undefined;
    for (const id of cachedOn(db, about ?? target)) touched.add(id);
    entry = {
      kind,
      role: by.role,
      lotId: target.lotId,
      branch: own,
      date,
      values: {
        targetId: target.id,
        ...reason,
        // The deletes of one action (deleteLot), undone as one (undoGroup).
        ...(input.group && { group: input.group }),
        targetKind: target.kind,
        targetDate,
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
    // T11: a note of a past day, or one moved into the past, names its reason.
    assert(
      reason.reason ||
        !reasonKinds.includes(note) ||
        (target.date >= today() && toDate >= today()),
      "ใส่เหตุผลที่แก้รายการของวันก่อนหน้า",
    );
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
      target.role === "branch"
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
      "แก้รายการย้ายที่รับแล้วไม่ได้ ให้ลบแล้วยืนยันรับใหม่",
    );
    // So is the branch an expense (or an adjustment) is of: from there it moves by a `transfer`.
    assert(
      (note !== "expense" && note !== "stockAdjust") ||
        !pointOf(db.config, values.warehouse ?? "") ||
        values.warehouse === target.branch,
      'แก้เป็นคลังของสาขาอื่นไม่ได้ ให้ใช้ "ย้ายของ" หรือลบแล้วจดใหม่',
    );
    if (note === "sale") {
      const block = saleDayBlock(
        db,
        target.branch,
        toDate,
        !!values.closed,
        target.id,
      );
      assert(!block, block);
    }
    if (note === "workDay") {
      const block = workDayBlock(db, values.staff, toDate, target.id);
      assert(!block, block);
    }
    // A payroll payment keeps its receipt in its own folder (Composer): it stays one.
    assert(
      (values.category === payrollCategory) ===
        (target.values.category === payrollCategory),
      "แก้หมวดค่าแรงไม่ได้ ให้ลบแล้วจดใหม่",
    );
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
    // A set balance is not turned into a count's confirmation, nor one into another's.
    assert(
      note !== "stockAdjust" ||
        (values.countId ?? "") === (target.values.countId ?? ""),
      "แก้ผลนับที่การปรับยอดอ้างไม่ได้",
    );
    // 2026-12-13: only the Owner sends a count back for a recount.
    assert(
      note !== "stockCount" ||
        !("recountNote" in changed) ||
        by.role === "owner" ||
        by.actor === "owner",
      "ให้นับใหม่ได้เฉพาะ Owner",
    );
    // T09: a confirmed move is not kept as a draft again.
    assert(
      note !== "transfer" || !values.draft || !!target.values.draft,
      "ย้ายของที่ยืนยันแล้วเก็บเป็นร่างไม่ได้",
    );
    // T10: a move its branch received changes only in what the receipt does not count on.
    const received = note === "transfer" ? receiptOf(db, target) : undefined;
    assert(
      !received ||
        !Object.keys(changed).some((key) =>
          ["qty", "to", "from", "item", "sku", "meatType", "receipt"].includes(
            key,
          ),
        ),
      "ลบการรับก่อนแก้",
    );
    // A receipt is never dated before its move.
    const sentOn =
      note === "transferReceive"
        ? entries(db, "transfer").find((e) => e.id === target.values.transferId)
            ?.date
        : received?.date;
    if (sentOn)
      assert(
        note === "transferReceive" ? toDate >= sentOn : toDate <= sentOn,
        "วันที่รับต้องไม่ก่อนวันที่ส่ง",
      );
    // A supply PO's receipt is never dated before its PO (its expiry checks hold at its day).
    if (note === "supplyReceive")
      supplyReceiveValues(db, { ...values }, target.values, toDate);
    // T10: of a receipt only its note and the Owner's check change (and its date).
    assert(
      note !== "transferReceive" ||
        Object.keys(changed).every((key) =>
          ["note", "checkNote", "missing"].includes(key),
        ),
      "แก้ได้เฉพาะวันที่ หมายเหตุ และผลตรวจส่วนต่างของการรับ",
    );
    const moved: Values = {
      ...(toDate !== target.date && { fromDate: target.date, toDate }),
      ...(toLotId !== target.lotId && { fromLotId: target.lotId, toLotId }),
    };
    for (const id of cachedOn(db, stored, target.lotId, toLotId))
      touched.add(id);
    entry = {
      kind,
      role: by.role,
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
        ...pack("from.", target.values),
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
    assert(by.role === "owner", forbidden);
    const v = { ...input };
    // An unchanged legacy logo (a data URL, up to ~1.4 MB) would be copied into every
    // config entry of the append-only log. Left out, the merge below keeps it.
    if (v.logoData === db.config.logoData) delete v.logoData;
    if (v.projects !== undefined) v.projects = withProjectIds(db, v.projects);
    if (v.staffList !== undefined)
      v.staffList = withStaffIds(db, v.staffList, date);
    checkConfig(v, settingsNow(db), db.config);
    // A direct channel's money is its sales (inflows): a sales receipt on it would count twice.
    if (v.salesChannels !== undefined) {
      const was = salesChannels(db.config);
      const direct = salesChannels({ ...db.config, ...v }).find(
        (c) =>
          c.settle === "direct" &&
          was.find((w) => w.key === c.key)?.settle !== "direct" &&
          entries(db, "income").some(
            (e) =>
              e.values.incomeType === "sales" && e.values.channel === c.key,
          ),
      );
      assert(
        !direct,
        `「${direct?.name}」มีรายรับยอดขายจดไว้แล้ว เปลี่ยนเป็นเงินเข้าบัญชีทันทีไม่ได้`,
      );
    }
    if (v.projects !== undefined) {
      // A project or a point a live note names stays: delete the notes first.
      const kept = projects({ ...db.config, projects: v.projects });
      const gone = projects(db.config).filter(
        (p) => !kept.some((k) => k.id === p.id),
      );
      const keptPoints = new Set(
        kept.flatMap((p) => p.points.map((pt) => pt.id)),
      );
      const dropped = projects(db.config)
        .flatMap((p) => p.points)
        .filter((pt) => !keptPoints.has(pt.id));
      const used = projectNotes(
        db,
        gone.map((p) => p.id),
        dropped.map((pt) => pt.id),
      );
      assert(
        !used,
        `ลบไม่ได้: มีบันทึก ${used} รายการที่ใช้โปรเจกต์หรือจุดขายนี้อยู่`,
      );
      for (const p of gone) {
        const menu = menuOfProject(db, p.id);
        assert(!menu, menuSells(menu));
      }
    }
    if (v.skuNames !== undefined) {
      const existing = new Set(skuCatalogue(db).map((item) => item.sku));
      let sku = nextSku(db);
      const rows: Values[] = JSON.parse(v.skuNames);
      const used = new Set<string>();
      v.skuNames = JSON.stringify(
        rows.map((row) => {
          assert(
            row && typeof row === "object" && typeof row.name === "string",
            "รายการสินทรัพย์: อ่านรายการไม่ได้",
          );
          assert(
            !row.sku || existing.has(row.sku),
            "เพิ่มรายการใหม่โดยให้ระบบออกรหัสที่หน้าตั้งค่า",
          );
          const issued = row.sku || sku;
          if (!row.sku) sku = skuAfter(sku);
          assert(!used.has(issued), "รายการสินทรัพย์: รหัสซ้ำกัน");
          used.add(issued);
          return { ...row, sku: issued, name: row.name.trim() };
        }),
      );
    }
    if (v.materialList !== undefined) {
      // V2-LED-03: a material keeps its code (whatever is sent), a new one gets the next MAT-.
      const had = new Map(materialList(db).map((m) => [m.id, m.code]));
      let sku = nextSku(db, "MAT");
      const rows: Values[] = JSON.parse(v.materialList);
      v.materialList = JSON.stringify(
        rows.map((row) => {
          const kept = had.get(row.id);
          // A row read before the rename may still carry its code as `sku`.
          const rest = { ...row };
          delete rest.sku;
          if (kept) return { ...rest, code: kept };
          const issued = sku;
          sku = skuAfter(sku);
          return { ...rest, code: issued };
        }),
      );
      // The list saved is the list from now on: the branches' `stockItem` notes so far are
      // in it (or were taken out of it), so only later ones are laid over it.
      v.materialListAfter =
        db.entries.findLast((e) => e.kind === "stockItem")?.id ?? "";
    }
    // A kind of meat and an ingredient keep their code; a row with none gets the next.
    if (v.meatTypes !== undefined)
      v.meatTypes = JSON.stringify(
        withCodes(db, "meatTypes", "RM", v.meatTypes, meatTypes(db.config)),
      );
    if (v.ingredientList !== undefined)
      v.ingredientList = JSON.stringify(
        withCodes(
          db,
          "ingredientList",
          "ING",
          v.ingredientList,
          ingredientList(db.config),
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
    // T15: a GP, a recipe or a cost that changed is a new version from `effectiveFrom` (a
    // day, a later one too: "from tomorrow"; empty is today). The day is kept in the log only.
    assert(
      !v.effectiveFrom ||
        (isDay(v.effectiveFrom) && v.effectiveFrom >= "2020-01-01"),
      "เลือกวันที่มีผล",
    );
    const from = v.effectiveFrom || today();
    if (v.salesChannels !== undefined)
      v.salesChannels = versioned(
        listRows(db, "salesChannels"),
        v.salesChannels,
        "key",
        "gp",
        "gpFrom",
        from,
        (a, b) => Number(a) === Number(b),
      );
    // A raise holds from `from`: the wages before it stay at the old rate.
    for (const [field, history] of [
      ["rate", "rateFrom"],
      ["ot", "otFrom"],
    ])
      if (v.staffList !== undefined)
        v.staffList = versioned(
          listRows(db, "staffList"),
          v.staffList,
          "id",
          field,
          history,
          from,
          (a, b) => Number(a ?? 0) === Number(b ?? 0),
        );
    if (v.products !== undefined)
      v.products = versioned(
        listRows(db, "products"),
        v.products,
        "id",
        "items",
        "itemsFrom",
        from,
        (a, b) => recipeKey(a) === recipeKey(b),
      );
    if (v.productMoney !== undefined) {
      const rows = storedList(db.config, "productMoney");
      // The box with no row yet costs the old `packCost` (productMoney).
      if (!rows.some((row) => row?.id === boxProduct))
        rows.push({ id: boxProduct, cost: db.config.packCost ?? "" });
      v.productMoney = versioned(
        rows,
        v.productMoney,
        "id",
        "cost",
        "costFrom",
        from,
        (a, b) =>
          String(a ?? "") === "" || String(b ?? "") === ""
            ? String(a ?? "") === String(b ?? "")
            : Number(a) === Number(b),
      );
      // ฿ or % of the other cost: dated as the cost is, from the same day.
      v.productMoney = versioned(
        rows,
        v.productMoney,
        "id",
        "otherMode",
        "otherModeFrom",
        from,
        (a, b) => (a === "pct") === (b === "pct"),
      );
    }
    next.config = { ...db.config, ...without(v, ["effectiveFrom"]) };
    // One name, one code: over the materials and the assets, renames included.
    if (v.materialList !== undefined || v.skuNames !== undefined) {
      const error = skuNameError(next, db);
      assert(!error, error);
    }
    entry = { kind, role: "owner", lotId: "", branch: "", date, values: v };
  } else {
    assert(isNoteKind(kind), "รายการชนิดนี้เลิกใช้แล้ว");
    // V2-ACC: a branch jots branch kinds and its payments; nobody else jots a branch kind.
    assert(kindsFor(by).includes(kind), forbidden);
    // The lot first: a step of a PO รมควัน has none to go on without one.
    if (kind !== "purchase" && kind !== "smokeOrder")
      lotId = lotOf(db, kind, lotId);
    const v = noteValues(db, by, kind, input, date, lotId);
    if (kind === "sale") {
      const block = saleDayBlock(db, own, date, !!v.closed);
      assert(!block, block);
    }
    if (kind === "workDay") {
      const block = workDayBlock(db, v.staff, date);
      assert(!block, block);
    }
    let branch = own;
    if (by.role === "owner" && kind === "pay") {
      // V2-PAY-05: a payment that buys stock is stamped with the branch the stock goes to.
      assert(v.branch || !v.qty, "เลือกสาขา");
      branch = v.branch ?? "";
    }
    // What is bought straight into a branch is stamped with it: its stock line reaches it.
    if (
      (kind === "expense" || kind === "stockAdjust") &&
      !!pointOf(db.config, v.warehouse ?? "")
    )
      branch = v.warehouse;
    // So is a supply PO delivered to a point, and its receipt (Inventory 2026-12-13).
    const supplyTo =
      kind === "supplyOrder"
        ? v.to
        : kind === "supplyReceive"
          ? entries(db, "supplyOrder").find((e) => e.id === v.orderId)?.values
              .to
          : undefined;
    if (supplyTo && pointOf(db.config, supplyTo)) branch = supplyTo;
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
    entry = { kind, role: by.role, lotId, branch, date, values: v };
  }
  next.entries.push({
    id: newId(),
    at: new Date().toISOString(),
    ...entry,
    // T12: the Owner jotting for a branch: the branch's entry, stamped with who wrote it.
    ...(by.role === "branch" && by.actor === "owner" && { actor: "owner" }),
  });
  /* A branch holds no asset of the Owner's that never reached it, so it cannot tell the
   * highest asset code (`AST-`) from its log alone: the Owner's saves keep it in the
   * settings a branch receives, and `nextSku` reads it. */
  if (by.role === "owner" && skuHigh(next, false) !== next.config.skuHigh)
    next.config.skuHigh = skuHigh(next, false);
  if (touched.size)
    next.lots = next.lots.map((lot) =>
      touched.has(lot.id) ? recached(next, lot) : lot,
    );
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
  let delta = 0;
  if (quantityChanged) {
    assert(target >= 0, "ใส่ยอดคงเหลือเป็นตัวเลข 0 ขึ้นไป");
    assert(input.note.trim(), "ใส่เหตุผลการปรับยอดเนื้อ");
    delta =
      target -
      (input.scope === "direct"
        ? directMeatStock(db, meatType)
        : centralMeatStock(db, meatType));
  }
  assert(renamed || delta !== 0, "ไม่มีข้อมูลเปลี่ยนแปลง");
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
  if (delta !== 0)
    next = mutate(
      next,
      by,
      "meatStock",
      {
        meatType,
        qty: delta.toLocaleString("en-US", {
          useGrouping: false,
          maximumFractionDigits: 20,
        }),
        note: input.note.trim(),
      },
      "",
      date,
    );
  return next;
}

/** 「ยืนยันปรับ」 (2026-12-13): the Owner confirms a pending count, a `stockAdjust` that adds its
 *  difference at its place on the count's day (`countId`, `delta`; every value from the
 *  count). Its `void` puts the count back to pending. 「ให้นับใหม่」 is an edit of the count
 *  that fills `recountNote`. */
export function confirmCount(db: Database, by: Actor, countId: string) {
  const count = entries(db, "stockCount").find((e) => e.id === countId);
  assert(count, "ไม่พบผลนับนี้");
  return mutate(db, by, "stockAdjust", { countId }, "", count.date);
}

/** One save from an Inventory row: sets the balance of the item of `sku` at `place` (the
 *  central warehouse or a branch) to `qty` on `date`, as a `stockAdjust` of that balance: at the central
 *  warehouse the balance when saved (a move of that day saved after it applies on top), at a
 *  branch the day's end. The difference is worked out when read (`stockMoves`), from the balance before
 *  in date order, so the set balance holds when an earlier day is set or moved later. */
export function adjustStock(
  db: Database,
  by: Actor,
  input: { sku: string; place: string; qty: string; note: string } & Values,
  date: string,
): Database {
  assert(by.role === "owner", forbidden);
  const meat = meatTypes(db.config).find(
    (type) => type.code === input.sku && !type.removed,
  );
  const item = meat
    ? { name: meat.id }
    : skuCatalogue(db).find((i) => i.sku === input.sku);
  assert(item, "ไม่พบรายการนี้ กรุณาเปิดรายการใหม่");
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
      // T11: `before`, `countedBy` and the evidence (`attachment…`) as sent.
      ...without(input, ["place"]),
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

/** A whole PO deleted in one save: a `void` of every live entry on it (its notes and the PO
 *  itself, a branch's receipt of it included), all with one `group`. Its renumberings and its
 *  archive stay. `undoGroup` with the returned group puts all of it back. */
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
  // The steps first, the PO itself (its `purchase` or `smokeOrder`, first in the log) last.
  let next = db;
  for (const e of notes.reverse())
    next = mutate(
      next,
      by,
      "void",
      { targetId: e.id, reason, group },
      "",
      date,
    );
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
  let next = db;
  for (const e of voids.reverse())
    next = mutate(next, by, "void", { targetId: e.id }, "", date);
  return next;
}

/** The Settings lists `moveConfigRow` / `restoreConfigRow` change, by `config` key. */
export type ConfigList = keyof typeof settingLists | "products";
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
const rowKey = (key: ConfigList) => (key === "salesChannels" ? "key" : "id");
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

/** The rows old rules hang on (checkConfig): never deleted for good. */
const fixedRows: Partial<Record<ConfigList, string[]>> = {
  meatTypes: [meatItem],
  suppliers: ["foodiva"],
  salesChannels: ["lineMan"],
  projects: [shopProject],
  products: [boxProduct],
  payCategories: payCategories(seed.config).map((c) => c.id),
};
/** The live notes that name a row by one of `tokens` (its id, its code): as a value
 *  (`meatType`, `category`, `item`, `sku`, `channel`) or as the end of a key (`used.<id>`,
 *  `product.<id>`, a channel's `sales.` key). A Settings save and a branch's sheet row
 *  (`stockItem`) are list edits, not notes of it. */
const notesNaming = (db: Database, tokens: string[], all = false) =>
  (all ? db.entries : liveEntries(db)).filter(
    (e) =>
      e.kind !== "config" &&
      e.kind !== "stockItem" &&
      Object.entries(e.values).some(
        ([key, value]) =>
          key !== "missing" &&
          value !== "" &&
          tokens.some(
            (t) =>
              value === t ||
              key === t ||
              key.endsWith(`.${t}`) ||
              // A sale's `qty.<id>.<channel>` and `price.<id>.<channel>`.
              key.split(".").slice(1).includes(t),
          ),
      ),
  ).length;
/** The first menu whose `projects` names project `id` (Menu & Recipe 2026-12-13). */
const menuOfProject = (db: Database, id: string) =>
  products(db.config).find((p) => p.projects?.includes(id))?.name;
const menuSells = (menu?: string) =>
  `ลบถาวรไม่ได้: เมนู「${menu}」ขายที่โปรเจกต์นี้อยู่`;
const inUse = (n: number) =>
  `ลบถาวรไม่ได้: มีบันทึก ${n} รายการที่ใช้รายการนี้อยู่`;
/** Why row `id` of Settings list `key` cannot be deleted for good, or undefined: it must be
 *  deleted (`removed`) first, not a row old rules hang on, named on no live note (a seller by
 *  its name, on a note's `supplier` or an expense's `vendor`), and no product's component. */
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
      ? projectNotes(
          db,
          [id],
          (projects(db.config).find((p) => p.id === id)?.points ?? []).map(
            (pt) => pt.id,
          ),
        )
      : key === "suppliers"
        ? liveEntries(db).filter(
            (e) =>
              e.kind !== "config" &&
              (norm(e.values.supplier) === norm(row.name) ||
                (e.kind === "expense" &&
                  norm(e.values.vendor) === norm(row.name))),
          ).length
        : notesNaming(
            db,
            [id, key === "products" ? "" : row.sku || row.code].filter(Boolean),
          );
  if (used) return inUse(used);
  if (key === "projects") {
    const menu = menuOfProject(db, id);
    if (menu) return menuSells(menu);
  }
  // A channel a point sells on (read from the stored list: the reader drops unknown keys).
  if (key === "salesChannels") {
    const selling = (
      listRows(db, "projects") as unknown as Record<string, unknown>[]
    )
      .flatMap((p) => (Array.isArray(p?.points) ? p.points : []))
      .filter((pt) => Array.isArray(pt?.channels) && pt.channels.includes(id));
    if (selling.length)
      return `ลบถาวรไม่ได้: มีจุดขาย ${selling.length} จุดที่ใช้ช่องทางนี้อยู่`;
  }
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
/** Why menu `id` cannot be deleted from Menu & Recipe, or undefined (2026-12-13, mockup): the
 *  standard box never; a menu any note names (a sale's pieces or gifts, a gift box), a deleted
 *  one too since an undo brings it back, keeps its history; any other is deleted for good (`deleteMenu`), deleted in Settings or not. */
export function menuDeleteBlock(db: Database, id: string): string | undefined {
  const product = products(db.config).find((p) => p.id === id);
  if (!product) return "ไม่พบเมนูนี้ในรายการ";
  if (id === boxProduct) return "เมนูตั้งต้น ลบไม่ได้";
  // Every note, a deleted one too: an undo must never bring back a sale of no menu.
  if (notesNaming(db, [id], true))
    return `${product.name} มียอดขายแล้ว ลบไม่ได้ เพื่อให้ประวัติต้นทุนยังตรวจได้`;
}
/** Menu `id` taken out of `products` and `productMoney` for good in one Settings save, when
 *  `menuDeleteBlock` allows it. Its code is free again (`lastProductCode`). */
export function deleteMenu(
  db: Database,
  by: Actor,
  id: string,
  date: string,
): Database {
  const reason = menuDeleteBlock(db, id);
  assert(!reason, reason ?? "");
  return mutate(
    db,
    by,
    "config",
    {
      products: JSON.stringify(
        listRows(db, "products").filter((row) => row.id !== id),
      ),
      productMoney: JSON.stringify(
        storedList(db.config, "productMoney").filter((row) => row?.id !== id),
      ),
    },
    "",
    date,
  );
}
/** A code of the catalogue, where it is kept: a material's or an ingredient's row of its own
 *  list (`id`), or an asset's row of `skuNames` (no `key`). */
function skuRow(db: Database, sku: string) {
  const item = skuCatalogue(db).find((i) => i.sku === sku);
  assert(item, "ไม่พบรายการนี้ กรุณาเปิดรายการใหม่");
  const key: ConfigList | undefined = item.material
    ? "materialList"
    : item.ingredient
      ? "ingredientList"
      : undefined;
  const id = key
    ? (key === "materialList"
        ? materialList(db)
        : ingredientList(db.config)
      ).find((m) => m.code === sku)!.id
    : "";
  return { item, key, id };
}
/** `purgeBlock` of a code of the catalogue, an unused asset's included. */
export function skuPurgeBlock(db: Database, sku: string): string | undefined {
  try {
    const { item, key, id } = skuRow(db, sku);
    if (key) return purgeBlock(db, key, id);
    if (!item.removed) return "ลบรายการนี้ก่อน จึงลบถาวรได้";
    const used = notesNaming(db, [sku]);
    if (used) return inUse(used);
  } catch (caught) {
    return (caught as Error).message;
  }
}
/** A material's, an ingredient's or an asset's code taken out of its list for good. */
export function purgeSku(
  db: Database,
  by: Actor,
  sku: string,
  date: string,
): Database {
  const reason = skuPurgeBlock(db, sku);
  assert(!reason, reason ?? "");
  const { key, id } = skuRow(db, sku);
  if (!key) {
    const rows: Values[] = JSON.parse(db.config.skuNames || "[]");
    return mutate(
      db,
      by,
      "config",
      { skuNames: JSON.stringify(rows.filter((row) => row.sku !== sku)) },
      "",
      date,
    );
  }
  return purgeConfigRow(db, by, key!, id, date);
}

/** Deletes (`removed` true) or restores a code of the catalogue: a material's or an
 *  ingredient's row of its own list, an asset's row of `skuNames`. Still named on what was
 *  jotted of it; offered nowhere new. */
export function removeSku(
  db: Database,
  by: Actor,
  sku: string,
  removed: boolean,
  date: string,
): Database {
  const { item, key, id } = skuRow(db, sku);
  assert(!!item.removed !== removed, "ไม่มีข้อมูลเปลี่ยนแปลง");
  const flag = (row: Values): Values => ({
    ...without(row, ["removed"]),
    ...(removed && { removed: "1" }),
  });
  if (key)
    return saveList(
      db,
      by,
      key,
      id,
      (rows, at) => {
        rows[at] = flag(rows[at]);
        return rows;
      },
      date,
    );
  let rows: Values[] = [];
  try {
    rows = JSON.parse(db.config.skuNames || "[]");
  } catch {}
  const at = rows.findIndex((row) => row?.sku === sku);
  const row = flag(at >= 0 ? rows[at] : { sku, name: item.name });
  if (at >= 0) rows[at] = row;
  else rows.push(row);
  return mutate(db, by, "config", { skuNames: JSON.stringify(rows) }, "", date);
}
