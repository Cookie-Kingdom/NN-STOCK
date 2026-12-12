"use client";

import { EditCell } from "@/components/molecules/EditCell";
import {
  needsReason,
  reasonKey,
} from "@/components/organisms/shared/useEntryActions";
import type { RowEdit } from "@/components/organisms/shared/useRowEdit";
import { today } from "@/lib/format";
import { fields, type Field } from "@/lib/forms";
import {
  isNoteKind,
  skuName,
  type Actor,
  type Database,
  type Entry,
  type NoteKind,
  type Values,
} from "@/lib/store";

/** The day of a note edited in place: `toDate` of its `entryEdit`. */
const dateField: Field = { key: "toDate", label: "วันที่", type: "date" };

/** Kinds whose edit stays on the composer's form: a PO เนื้อ / PO รมควัน is its document
 *  (`PoDocumentDialog`), so is a ใบรับสินค้า (`GoodsReceiptDialog`) and a ใบเสนอราคา
 *  (`QuotationDialog`), a day's stock sheet is rows of items. */
const formKinds = [
  "purchase",
  "smokeOrder",
  "goodsReceipt",
  "quotation",
  "daily",
];

/** The fields of `e` edited in place (its form's, as `mutate` checks the edit: by the
 *  account that recorded it), its day first; null when its edit stays on the form (a kind
 *  above, or one with PO เนื้อ lines). An attachment and the lot stay on the form
 *  (「แก้ในฟอร์ม」). Of a branch's receipt only its day, its note and the Owner's check
 *  (`checkNote`, which closes ค้างตรวจ). A past day's note of `needsReason` ends with
 *  「เหตุผลที่แก้」 (`reasonKey`, not a value of the note). */
export function inlineFields(db: Database, e: Entry): Field[] | null {
  // A retired kind or a change (lotEdit, …) has no form fields.
  if (!isNoteKind(e.kind) || formKinds.includes(e.kind)) return null;
  const by: Actor =
    e.role === "branch"
      ? { role: "branch", branch: e.branch }
      : { role: "owner" };
  const list = fields(e.kind as NoteKind, db, by, e.lotId, e.values) ?? [];
  if (!list.length || list.some((f) => f.type === "poLines")) return null;
  return [
    dateField,
    ...list.filter(
      (f) =>
        f.type !== "file" &&
        !f.hidden &&
        (e.kind !== "transferReceive" ||
          f.key === "note" ||
          f.key === "checkNote"),
    ),
    ...(needsReason(e) ? [reasonField] : []),
  ];
}

/** Why a past day's note is changed (T11): saved on the edit, never on the note. */
const reasonField: Field = { key: reasonKey, label: "เหตุผลที่แก้" };

/** What `useRowEdit.start` takes for `e`: its day and every field's value as saved (a ledger
 *  item under the name its SKU goes by now, as the form opens it). */
export const noteDraft = (db: Database, e: Entry, list: Field[]): Values =>
  Object.fromEntries(
    list.map((f) => [
      f.key,
      f.key === "toDate"
        ? e.date
        : f.key === "item" && (e.kind === "expense" || e.kind === "transfer")
          ? skuName(db, e.values.sku, e.values.item)
          : (e.values[f.key] ?? ""),
    ]),
  );

/** The fields shown for the draft typed: a field whose `when` is false is not saved. */
export const shownFields = (list: Field[], draft: Values) =>
  list.filter((f) => !f.when || f.when(draft));

/** One field of a note being edited in place, as its form's control would be. */
export function NoteEditCell({
  field: f,
  edit,
  autoFocus,
}: {
  field: Field;
  edit: RowEdit;
  autoFocus?: boolean;
}) {
  const value = edit.draft[f.key] ?? "";
  const options = f.options ?? [];
  return (
    <EditCell
      editing
      label={f.label}
      autoFocus={autoFocus}
      value={value}
      onChange={(next) => edit.set(f.key, next)}
      max={f.key === "toDate" ? today() : undefined}
      clearable={f.type === "date" && f.key !== "toDate"}
      placeholder={
        f.type === "time"
          ? "HH:MM"
          : f.type === "select"
            ? f.core
              ? `เลือก${f.label}`
              : "เลือก"
            : undefined
      }
      type={
        f.type === "number"
          ? "number"
          : f.type === "date"
            ? "date"
            : f.type === "textarea"
              ? "lines"
              : f.type === "select"
                ? "select"
                : f.options
                  ? "combo"
                  : "text"
      }
      options={
        f.type === "select"
          ? [
              // A choice the note already has stands, even when it is no longer offered.
              ...(value && !options.some((o) => o.value === value)
                ? [{ value }]
                : []),
              ...options,
            ]
          : options
      }
    />
  );
}

/** A note's fields being edited in place, each under its label, laid out as `NoteValues`. */
export function NoteEditGrid({
  fields: list,
  edit,
}: {
  fields: Field[];
  edit: RowEdit;
}) {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-x-5 gap-y-3">
      {list.map((f, index) => (
        <div key={f.key} className="flex min-w-0 flex-col gap-1">
          <span className="text-caption text-text-secondary">
            {f.label}
            {f.unit && ` (${f.unit})`}
          </span>
          <NoteEditCell field={f} edit={edit} autoFocus={index === 0} />
        </div>
      ))}
    </div>
  );
}
