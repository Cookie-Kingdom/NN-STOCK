"use client";

import { EditCell } from "@/components/molecules/EditCell";
import type { RowEdit } from "@/components/organisms/shared/useRowEdit";
import { today } from "@/lib/format";
import {
  dropFiltered,
  fieldOptions,
  fields,
  openedItem,
  type Field,
} from "@/lib/forms";
import {
  fillRemembered,
  isNoteKind,
  type Actor,
  type Database,
  type Entry,
  type NoteKind,
  type Remembered,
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
 *  above, or one with PO เนื้อ lines or an invoice's per-line terms). An attachment and the lot stay on the form
 *  (「แก้ในฟอร์ม」). The Owner changes only the day and the note of a branch's receipt. */
export function inlineFields(
  db: Database,
  e: Entry,
  account: Actor,
): Field[] | null {
  // A retired kind or a change (lotEdit, …) has no form fields.
  if (!isNoteKind(e.kind) || formKinds.includes(e.kind)) return null;
  const by: Actor =
    e.role === "branch" && !e.actor
      ? { role: "branch", branch: e.branch }
      : account.role === "manager"
        ? account
        : { role: "owner" };
  const list = fields(e.kind as NoteKind, db, by, e.lotId, e.values) ?? [];
  if (
    !list.length ||
    list.some((f) => f.type === "poLines" || f.type === "lineTerms")
  )
    return null;
  return [
    dateField,
    ...list.filter(
      (f) =>
        f.type !== "file" && (e.kind !== "transferReceive" || f.key === "note"),
    ),
  ];
}

/** What `useRowEdit.start` takes for `e`: its day and every field's value as saved (a ledger
 *  item under the name its SKU goes by now, as the form opens it). */
export const noteDraft = (db: Database, e: Entry, list: Field[]): Values =>
  Object.fromEntries(
    list.map((f) => [
      f.key,
      f.key === "toDate"
        ? e.date
        : f.key === "item" && (e.kind === "expense" || e.kind === "transfer")
          ? openedItem(db, e.values)
          : (e.values[f.key] ?? ""),
    ]),
  );

/** The fields shown for the draft typed: a field whose `when` is false is not saved, a `hidden`
 *  one is. */
const shownFields = (list: Field[], draft: Values) =>
  list.filter((f) => !f.hidden && (!f.when || f.when(draft)));

/** One field of a note being edited in place, as its form's control would be. */
function NoteEditCell({
  field: f,
  edit,
  autoFocus,
  onForget,
}: {
  field: Field;
  edit: RowEdit;
  onForget?: (group: Remembered, name: string) => void;
  autoFocus?: boolean;
}) {
  const value = edit.draft[f.key] ?? "";
  const options = fieldOptions(f, edit.draft);
  return (
    <EditCell
      editing
      label={f.label}
      autoFocus={autoFocus}
      value={value}
      onChange={(next) => edit.set(f.key, next)}
      max={f.key === "toDate" ? today() : undefined}
      history={!!f.history}
      onForget={f.history && onForget && ((name) => onForget(f.history!, name))}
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

/** A note's fields being edited in place (`inlineFields`; those the draft shows), each under its
 *  label, laid out as `NoteValues`. */
export function NoteEditGrid({
  db,
  kind,
  fields: list,
  edit,
  onForget,
}: {
  db: Database;
  kind: Entry["kind"];
  fields: Field[];
  edit: RowEdit;
  /** Takes a name out of the names suggested (`useEntryActions`' `forget`). */
  onForget?: (group: Remembered, name: string) => void;
}) {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-x-5 gap-y-3">
      {shownFields(list, edit.draft).map((f, index) => (
        <div key={f.key} className="flex min-w-0 flex-col gap-1">
          <span className="text-caption text-text-secondary">
            {f.label}
            {f.unit && ` (${f.unit})`}
          </span>
          <NoteEditCell
            field={f}
            edit={{
              ...edit,
              // Another ประเภทสินค้า drops a รายการ picked of the old one; a name brings its details.
              set: (key, value) => {
                const next = dropFiltered(
                  list,
                  fillRemembered(db, kind, edit.draft, key, value, true),
                  key,
                  edit.draft[key],
                );
                for (const [k, v] of Object.entries(next))
                  if (k === key || v !== edit.draft[k]) edit.set(k, v);
              },
            }}
            autoFocus={index === 0}
            onForget={onForget}
          />
        </div>
      ))}
    </div>
  );
}
