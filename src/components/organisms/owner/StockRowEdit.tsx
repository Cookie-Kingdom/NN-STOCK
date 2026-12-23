"use client";

import { EditCell } from "@/components/molecules/EditCell";
import { RowEditActions } from "@/components/molecules/RowEditActions";
import { Cell } from "@/components/organisms/branch/BranchStock";
import type { RowEdit } from "@/components/organisms/shared/useRowEdit";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { latestDatabase } from "@/lib/persistence";
import {
  adjustStock,
  centralPlace,
  editMeatStock,
  meatTypes,
  placeLabel,
  places,
  stockLines,
  type Database,
  type Values,
} from "@/lib/store";

/** The places whose typed balance changed. */
const changedPlaces = (db: Database, draft: Values) =>
  places(db.config).filter(
    (place) =>
      place in draft &&
      Number(draft[place]) !== Number(draft[`previous.${place}`]),
  );

export function setMeatBalances(ws: Workspace, id: string, draft: Values) {
  let db = latestDatabase();
  const changed = changedPlaces(db, draft).filter((p) => p !== centralPlace);
  if (
    draft.name !== draft.previousName ||
    Number(draft.kg) !== Number(draft.previousKg) ||
    !changed.length
  )
    db = editMeatStock(
      db,
      ws.account,
      id,
      {
        name: draft.name,
        kg: draft.kg,
        note: draft.note.trim(),
        previousName: draft.previousName,
        previousKg: draft.previousKg,
        scope: "central",
      },
      draft.date,
    );
  const sku = meatTypes(db.config).find((type) => type.id === id)!.code;
  for (const place of changed)
    db = adjustStock(
      db,
      ws.account,
      { sku, place, qty: draft[place], note: draft.note.trim() },
      draft.date,
    );
  return db;
}

/** The rows of the Owner's Inventory and Stock edited in place (`useRowEdit`): an item's
 *  balances, one field per place, set as of today. */

/** What a row's balance fields start from: its SKU's balance today at every place, to
 *  the 2 decimals the field takes. */
export const balancesOf = (ws: Workspace, sku: string): Values => {
  const at = stockLines(ws.db, ws.today).find((l) => l.sku === sku)?.at ?? {};
  return Object.fromEntries(
    places(ws.db.config).flatMap((p) => {
      const balance = String(at[p]?.rounded().value ?? 0);
      return [
        [p, balance],
        [`previous.${p}`, balance],
      ];
    }),
  );
};

/** The save of a row of balances: a `stockAdjust` (`adjustStock`) on `draft.date` for each
 *  place whose typed balance changed, preserving receipts at untouched places meanwhile. */
export function setBalances(ws: Workspace, sku: string, draft: Values) {
  let db = latestDatabase();
  const changed = changedPlaces(db, draft);
  if (!changed.length) throw new Error("ไม่มีข้อมูลเปลี่ยนแปลง");
  for (const place of changed)
    db = adjustStock(
      db,
      ws.account,
      { sku, place, qty: draft[place], note: draft.note.trim() },
      draft.date,
    );
  return db;
}

/** A place's balance of the open row, as a field in its own cell. */
export function BalanceInput({
  db,
  edit,
  place,
  name,
}: {
  db: Database;
  edit: RowEdit;
  place: string;
  name: string;
}) {
  return (
    <Cell right>
      <EditCell
        editing
        type="number"
        label={`ยอดคงเหลือ${placeLabel(db.config, place)} ${name}`}
        value={edit.draft[place] ?? ""}
        onChange={(value) => edit.set(place, value)}
      />
    </Cell>
  );
}

/** The end of an edited stock row: 「แก้ไข」, or 「✓ บันทึก」/「✕ ยกเลิก」.
 *  The adjustment uses today; the entry log records when it was saved. */
export function StockRowActions({
  ws,
  edit,
  id,
  name,
  start,
  disabled,
}: {
  ws: Workspace;
  edit: RowEdit;
  id: string;
  name: string;
  start: () => Values;
  disabled?: boolean;
}) {
  const open = edit.editing(id);
  return (
    <div className="flex flex-col items-end gap-1.5">
      <RowEditActions
        name={name}
        editing={open}
        saving={edit.saving}
        error={edit.error}
        disabled={disabled || edit.saving || (edit.id !== null && !open)}
        onEdit={() =>
          edit.start(id, {
            ...start(),
            date: ws.today,
            note: "ปรับยอดจากตาราง",
          })
        }
        onSave={edit.save}
        onCancel={edit.cancel}
      />
    </div>
  );
}
