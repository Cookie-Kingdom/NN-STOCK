"use client";

import { Eye, Trash2 } from "lucide-react";
import { IconButton } from "@/components/atoms/IconButton";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { voidBlock, type LedgerRow } from "@/lib/store";
import { entryOf, type Ledger } from "./accountingParts";

/** A row's actions: 「รายละเอียด」 opens the composer on the note the row is of, locked
 *  (「แก้ไข」 and 「ลบ」 are in it, where the account may); a PO row opens its PO document,
 *  locked for good, with 「เปิด PO」. 「ลบ」 asks first (the composer's confirm, with
 *  「เลิกทำ」 after), only on a row of an expense, an income or a payment. */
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
  return (
    <span className="inline-flex">
      <IconButton
        label="รายละเอียด"
        icon={<Eye size={16} />}
        onClick={() => e && ws.view(e.id)}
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
