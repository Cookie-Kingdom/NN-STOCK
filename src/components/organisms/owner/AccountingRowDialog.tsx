"use client";

import { Eye } from "lucide-react";
import { IconButton } from "@/components/atoms/IconButton";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import type { LedgerRow } from "@/lib/store";
import { entryOf, type Ledger } from "./accountingParts";

/** A row's one action, 「รายละเอียด」: the composer opens on the note the row is of, locked
 *  (「แก้ไข」 and 「ลบ」 are in it, where the account may); a PO row opens its PO document,
 *  locked for good, with 「เปิด PO」. */
export function RowActions({
  row,
  ws,
  ledger,
}: {
  ws: Workspace;
  row: LedgerRow;
  ledger: Ledger;
}) {
  const open = () => {
    const e =
      entryOf(row, ledger.live) ??
      (row.lotId
        ? [...ledger.live.values()].findLast(
            (x) =>
              x.lotId === row.lotId &&
              (x.kind === "purchase" || x.kind === "smokeOrder"),
          )
        : undefined);
    if (e) ws.view(e.id);
  };
  return (
    <IconButton label="รายละเอียด" icon={<Eye size={16} />} onClick={open} />
  );
}
