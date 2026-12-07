"use client";

import { Eye, Trash2 } from "lucide-react";
import { IconButton } from "@/components/atoms/IconButton";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { voidBlock, type LedgerRow } from "@/lib/store";
import { entryOf, type Ledger } from "./accountingParts";

/** A row's actions: 「รายละเอียด」 opens the composer on the note the row is of, locked
 *  (「แก้ไข」 and 「ลบ」 are in it, where the account may), but a payment (`pay`), a sale's
 *  ค่าใช้จ่ายสาขา and a gift box's ค่าส่งกล่องแจก open as a read-only expense form, with
 *  neither; a PO row opens its PO document, locked for good, with 「เปิด PO」. 「ลบ」 asks first
 *  (the composer's confirm, with 「เลิกทำ」 after), only on a row of an expense, an income or a
 *  payment. */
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
  // Only a note that is the row itself: a branch's sale or a gift box behind a row is more
  // than its money, and a PO is deleted on Lots.
  const removable =
    own &&
    (own.kind === "expense" || own.kind === "income" || own.kind === "pay") &&
    !voidBlock(ws.db, own, ws.account);
  // A payment, a sale's ค่าใช้จ่ายสาขา and a gift box's ค่าส่งกล่องแจก show as the expense form,
  // filled from the row and read only: Accounting offers no pay form, and a branch's note is
  // changed on the branch side only. Nothing is saved.
  const details = () =>
    own?.kind === "pay" || own?.kind === "sale" || own?.kind === "influencerBox"
      ? ws.jot({
          kind: "expense",
          date: row.date,
          locked: true,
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
    <span className="inline-flex">
      <IconButton
        label="รายละเอียด"
        icon={<Eye size={16} />}
        onClick={details}
      />
      {removable && (
        <IconButton
          label="ลบ"
          tone="danger"
          icon={<Trash2 size={16} />}
          onClick={() => ws.setDeleting(own)}
        />
      )}
    </span>
  );
}
