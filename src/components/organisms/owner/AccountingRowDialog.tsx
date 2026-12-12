"use client";

import { Eye } from "lucide-react";
import { IconButton } from "@/components/atoms/IconButton";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import type { LedgerRow } from "@/lib/store";
import { entryOf, type Ledger } from "./accountingParts";

/** A row's action: 「รายละเอียด」 opens the composer on the note the row is of, locked
 *  (「แก้ไข」 and 「ลบ」 are in it, where the account may), but a payment (`pay`), a sale's
 *  ค่าใช้จ่ายสาขา and a gift box's ค่าส่งกล่องแจก open as a read-only expense form; a
 *  payment's has 「ลบ」 (`deleteId`, UX-12), the others neither. A PO row opens its PO
 *  document, locked for good, with 「เปิด PO」. No row has a 「ลบ」 of its own. */
export function RowActions({
  row,
  ws,
  ledger,
}: {
  ws: Workspace;
  row: LedgerRow;
  ledger: Ledger;
}) {
  const own = entryOf(row, ledger.live);
  const e =
    own ??
    (row.lotId
      ? [...ledger.live.values()].findLast(
          (x) =>
            x.lotId === row.lotId &&
            (x.kind === "purchase" || x.kind === "smokeOrder"),
        )
      : undefined);
  // A payment, a sale's ค่าใช้จ่ายสาขา and a gift box's ค่าส่งกล่องแจก show as the expense form,
  // filled from the row and read only: Accounting offers no pay form, and a branch's note is
  // changed on the branch side only. Nothing is saved.
  const details = () =>
    own?.kind === "pay" || own?.kind === "sale" || own?.kind === "influencerBox"
      ? ws.jot({
          kind: "expense",
          date: row.date,
          locked: true,
          // A payment's 「ลบ」 is in its read-only form (UX-12).
          ...(own.kind === "pay" && { deleteId: own.id }),
          values: {
            source: row.source,
            reference: row.reference,
            itemType: row.itemType,
            item: row.item,
            amount: String(row.paid ?? ""),
            purpose: row.purpose,
            project: row.project,
            // A payment's branch; a sale or a gift box has no location, its branch is the place.
            warehouse: row.location || own.branch || "",
            detail: row.detail,
            // shortcut: the payment's document shows by name only, 「เปิดเอกสาร」 needs a target note.
            attachment: own.kind === "pay" ? (own.values.attachment ?? "") : "",
          },
        })
      : e && ws.view(e.id);
  return (
    <IconButton label="รายละเอียด" icon={<Eye size={16} />} onClick={details} />
  );
}
