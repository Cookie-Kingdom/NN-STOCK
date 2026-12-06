"use client";

import { useState, type ReactNode } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { Badge } from "@/components/atoms/Badge";
import { Button } from "@/components/atoms/Button";
import { IconButton } from "@/components/atoms/IconButton";
import { MissingMark } from "@/components/atoms/MissingMark";
import { ReadRow } from "@/components/atoms/ReadRow";
import { Caption } from "@/components/atoms/Text";
import { AttachmentButton } from "@/components/molecules/AttachmentButton";
import { Dialog } from "@/components/molecules/Dialog";
import { useEntryActions } from "@/components/organisms/shared/useEntryActions";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { baht, dateLabel, qty } from "@/lib/format";
import {
  editBlock,
  ledgerPurposes,
  placeLabel,
  voidBlock,
  type Entry,
  type LedgerRow,
} from "@/lib/store";
import {
  central,
  directions,
  entryOf,
  isWebLink,
  none,
  statusTone,
  type BookLine,
  type Ledger,
} from "./accountingParts";

const money = (x: number | null) => (x === null ? none : baht(Math.abs(x)));

/** A ledger row in full, the fields the book's table leaves out, by what the row is: a PO (its
 *  budget and what was paid, 「เปิด PO」), an expense or an income jotted by hand (its file or
 *  link), or a Finance line (its payment's file, or 「แนบเอกสาร」 on that payment's form). Then
 *  「แก้ไข」 and 「ลบ」 of the note it is of, where the account may. */
export function AccountingRowDialog({
  ws,
  row,
  line,
  entry: e,
  onClose,
}: {
  ws: Workspace;
  row: LedgerRow;
  line?: BookLine;
  entry?: Entry;
  onClose: () => void;
}) {
  const { db, account } = ws;
  const { remove } = useEntryActions(ws);
  const pay = row.payNote;
  const item = row.item ? (
    <>
      {row.item}
      {row.sku && (
        <Caption as="span" className="block">
          {row.sku}
        </Caption>
      )}
    </>
  ) : (
    <MissingMark />
  );
  const project =
    row.purpose === "project" ? row.project || <MissingMark /> : central;
  const purpose = (row.purposeLabel ?? ledgerPurposes[row.purpose]) || none;
  const count =
    row.qty === null ? none : `${qty(row.qty)}${row.unit && ` ${row.unit}`}`;
  const status = <Badge tone={statusTone[row.status]}>{row.statusLabel}</Badge>;
  const place = row.location ? placeLabel(row.location) : none;
  // Close first: the composer opens over the page, not over this dialog.
  const open = (id: string) => {
    onClose();
    ws.edit(id);
  };
  const files = pay?.values.attachment ? (
    <AttachmentButton
      action="view"
      label="เปิดเอกสาร"
      name={pay.values.attachment}
      data={pay.values.attachmentData}
      storageKey={pay.values.attachmentStorageKey}
    />
  ) : pay && !editBlock(db, pay, account) ? (
    // The file field is on the note's own form.
    <Button variant="table" onClick={() => open(pay.id)}>
      แนบเอกสาร
    </Button>
  ) : row.entry?.values.attachment || isWebLink(row.entry?.values.link) ? (
    <span className="inline-flex flex-col items-end gap-1">
      {row.entry?.values.attachment && (
        <AttachmentButton
          action="view"
          name={row.entry.values.attachment}
          data={row.entry.values.attachmentData}
          storageKey={row.entry.values.attachmentStorageKey}
        />
      )}
      {isWebLink(row.entry?.values.link) && (
        <a
          href={row.entry!.values.link}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center text-body-sm text-accent underline-offset-4 hover:underline pointer-coarse:min-h-11"
        >
          เปิดลิงก์
        </a>
      )}
    </span>
  ) : (
    none
  );
  const lines: [string, ReactNode][] =
    row.origin === "po"
      ? [
          ["ที่มา", row.sourceLabel || none],
          ["เลขที่อ้างอิง", row.reference || none],
          ["ประเภทสินค้า", row.itemType || <MissingMark />],
          ["รายการ", item],
          ["ผู้ขาย", row.vendor || none],
          ["Project", project],
          ["จำนวน", count],
          ["ยอดตาม PO", money(row.poAmount)],
          ["จ่ายแล้ว", money(row.paid)],
          ["สถานะ", status],
        ]
      : row.origin === "finance"
        ? [
            ["ที่มา", row.sourceLabel || none],
            ["ประเภทสินค้า", row.itemType || <MissingMark />],
            ["รายการ", item],
            ["ผู้ขาย", row.vendor || none],
            ["Project", project],
            ["สถานที่", place],
            ["จำนวน", count],
            ["ยอดจ่าย", money(row.paid)],
            ["สถานะ", status],
            ["เอกสารแนบ", files],
          ]
        : row.direction === "in"
          ? [
              ["ประเภท", row.itemType || <MissingMark />],
              ["รายการ", item],
              ["รับจาก", row.vendor || none],
              ["รายการของ", purpose],
              ["Project", project],
              ["ยอด", money(row.paid)],
              ["สถานะ", status],
              ["เอกสารแนบ", files],
            ]
          : [
              ["ที่มา / วิธีจ่าย", row.sourceLabel || none],
              ["เลขที่อ้างอิง", row.reference || none],
              ["ประเภทสินค้า", row.itemType || <MissingMark />],
              ["รายการ", item],
              ["รายละเอียด / สเปก", row.detail || none],
              ["ผู้ขาย", row.vendor || none],
              ["รายการของ", purpose],
              ["Project", project],
              ...(row.location
                ? [["สถานที่", place] as [string, ReactNode]]
                : []),
              ["จำนวน", count],
              ["ยอดจ่าย", money(row.paid)],
              ["สถานะ", status],
              ["เอกสารแนบ", files],
            ];
  const edit = e && !editBlock(db, e, account);
  const del = e && !voidBlock(db, e, account);
  return (
    <Dialog
      title={row.item || row.reference || directions[row.direction]}
      subtitle={`${directions[row.direction]} · ${dateLabel(row.date)}`}
      onClose={onClose}
    >
      <div className="min-h-0 overflow-y-auto px-6.5 py-3 max-md:px-4">
        {lines.map(([label, value]) => (
          <ReadRow key={label} label={label} value={value} />
        ))}
        {line && (
          <ReadRow label="คงเหลือหลังรายการนี้" value={baht(line.balance)} />
        )}
      </div>
      {(row.lotId || edit || del) && (
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-3 border-t border-border px-6.5 py-3 max-md:px-4">
          {row.lotId && (
            <Button
              variant="secondary"
              onClick={() => {
                onClose();
                ws.showLot(row.lotId!);
              }}
            >
              เปิด PO
            </Button>
          )}
          {del && (
            <Button
              variant="danger"
              icon={<Trash2 size={16} />}
              onClick={() => {
                onClose();
                remove(e);
              }}
            >
              ลบ
            </Button>
          )}
          {edit && (
            <Button
              variant="primary"
              icon={<Pencil size={16} />}
              onClick={() => open(e.id)}
            >
              แก้ไข
            </Button>
          )}
        </div>
      )}
    </Dialog>
  );
}

/** A row's actions: 「รายละเอียด」 (`AccountingRowDialog`), then 「แก้ไข」 and 「ลบ」 of the note it
 *  is of, where the account may. */
export function RowActions({
  ws,
  row,
  ledger,
}: {
  ws: Workspace;
  row: LedgerRow;
  ledger: Ledger;
}) {
  const { db, account } = ws;
  const { remove } = useEntryActions(ws);
  const [open, setOpen] = useState(false);
  const e = entryOf(row, ledger.live);
  return (
    <span className="flex items-center gap-1">
      <Button variant="table" onClick={() => setOpen(true)}>
        รายละเอียด
      </Button>
      {e && !editBlock(db, e, account) && (
        <IconButton
          label="แก้ไข"
          icon={<Pencil size={16} />}
          onClick={() => ws.edit(e.id)}
        />
      )}
      {e && !voidBlock(db, e, account) && (
        <IconButton
          tone="danger"
          label="ลบ"
          icon={<Trash2 size={16} />}
          className="text-danger"
          onClick={() => remove(e)}
        />
      )}
      {open && (
        <AccountingRowDialog
          ws={ws}
          row={row}
          line={ledger.book.get(row)}
          entry={e}
          onClose={() => setOpen(false)}
        />
      )}
    </span>
  );
}
