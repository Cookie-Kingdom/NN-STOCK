"use client";

import { Pencil, RotateCcw } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/atoms/Button";
import { IconButton } from "@/components/atoms/IconButton";
import { MissingMark } from "@/components/atoms/MissingMark";
import { Caption } from "@/components/atoms/Text";
import { ConfirmDialog } from "@/components/molecules/ConfirmDialog";
import { EmptyState } from "@/components/molecules/EmptyState";
import { td, tf, th } from "@/components/organisms/shared/tableCell";
import { useSaveMutation } from "@/components/organisms/shared/useSaveMutation";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { baht, dateLabel, today } from "@/lib/format";
import { newId } from "@/lib/id";
import {
  latestDatabase,
  saveDatabase,
  saveDatabaseOrConflict,
} from "@/lib/persistence";
import {
  archivedLots,
  ledgerPayables,
  mutate,
  undoGroup,
  type Entry,
  type LedgerRow,
} from "@/lib/store";
import { cn } from "@/lib/utils";
import { FigureCard, FigureTable, Num } from "./PlTable";
import { none, type Ledger } from "./accountingParts";

/** The payments whose money went to the PO `lotId`, newest first (`ledgerRows` puts a row per
 *  PO a payment fills, `<pay id>:<lot id>`), and the other POs each also filled. */
function paymentsOf(rows: LedgerRow[], lotId: string) {
  const parts = rows.filter(
    (r) => r.payNote && r.id === `${r.payNote.id}:${lotId}`,
  );
  const notes: Entry[] = parts.map((r) => r.payNote!);
  const others = rows.filter(
    (r) =>
      r.payNote &&
      notes.includes(r.payNote) &&
      r.id.startsWith(`${r.payNote.id}:`) &&
      r.id !== `${r.payNote.id}:${lotId}`,
  );
  return {
    notes,
    others: [...new Set(others.map((r) => r.reference))].filter(Boolean),
  };
}

/** 「ค้างชำระ」: the POs still to pay (`ledgerPayables`), each with the button that pays that
 *  PO alone (a `pay` naming it in `poLotId`), and the POs paid in full (「รายการปิดยอด」), each
 *  with the edit of its latest payment and 「กู้คืน」, which deletes every payment toward it.
 *  Each payment is a row of the book. Nothing is owed but the POs. */
export function AccountingPayables({
  ws,
  ledger,
}: {
  ws: Workspace;
  ledger: Ledger;
}) {
  const { db } = ws;
  const items = useMemo(() => ledgerPayables(ledger.all), [ledger]);
  const closed = useMemo(
    () =>
      ledger.all.filter((row) => row.origin === "po" && row.status === "paid"),
    [ledger],
  );
  const [restoring, setRestoring] = useState<LedgerRow | null>(null);
  const archived = archivedLots(db);
  const total = items.reduce((a, x) => a + x.amount, 0);
  const full = items.reduce((a, x) => a + (x.row.poAmount ?? 0), 0);
  const paidTotal = closed.reduce((a, row) => a + (row.paid ?? 0), 0);
  const lotCell = (lotId: string | undefined, label: string) =>
    lotId ? (
      <Button variant="link" onClick={() => ws.showLot(lotId)}>
        {label}
      </Button>
    ) : (
      label || none
    );
  const head = (amounts: string[], actions: string, due = false) => (
    <thead>
      <tr>
        <th className={th}>จ่ายให้</th>
        <th className={th}>รายการ / เอกสาร</th>
        <th className={th}>ประเภท</th>
        <th className={th}>วันที่</th>
        {due && <th className={th}>ครบกำหนด</th>}
        {amounts.map((amount) => (
          <th key={amount} className={cn(th, "text-right")}>
            {amount}
          </th>
        ))}
        <th className={th}>
          <span className="sr-only">{actions}</span>
        </th>
      </tr>
    </thead>
  );
  return (
    <>
      {items.length ? (
        <FigureCard title="รายการค้างชำระ">
          <FigureTable aria-label="รายการค้างชำระ">
            {head(["ยอดค้าง", "คงเหลือ"], "ชำระยอดค้าง", true)}
            <tbody>
              {items.map((x) => (
                <tr key={x.id}>
                  <td className={td}>{x.to || <MissingMark />}</td>
                  <td className={cn(td, "min-w-40")}>
                    {lotCell(x.lotId, x.label)}
                  </td>
                  <td className={cn(td, "whitespace-nowrap")}>ใบสั่งซื้อ</td>
                  <td className={cn(td, "whitespace-nowrap")}>
                    {x.date ? dateLabel(x.date) : none}
                  </td>
                  {/* A supply PO's: its receipt + the seller's credit days (Inventory 2026-12-13). */}
                  <td
                    className={cn(
                      td,
                      "whitespace-nowrap",
                      x.due && x.due < ws.today && "text-danger",
                    )}
                  >
                    {x.due ? dateLabel(x.due) : none}
                  </td>
                  <Num tone="net">{baht(x.row.poAmount ?? 0)}</Num>
                  <Num tone="warning">{baht(x.amount)}</Num>
                  <td className={cn(td, "text-right whitespace-nowrap")}>
                    {/* An archived PO is jotted on no more. */}
                    {x.lotId && !archived.has(x.lotId) && (
                      <Button
                        size="sm"
                        onClick={() => {
                          const lot = db.lots.find((l) => l.id === x.lotId);
                          ws.jot({
                            kind: "pay",
                            values: {
                              category:
                                lot?.kind === "shipment" ? "smoke" : "meat",
                              supplier: x.to,
                              poLotId: x.lotId!,
                              amount: String(+x.amount.toFixed(2)),
                            },
                          });
                        }}
                      >
                        ชำระยอดค้าง
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="[&>td]:align-top">
                <td colSpan={5} className={cn(td, tf)}>
                  รวม {items.length} รายการ
                </td>
                <Num tone="net" className={tf}>
                  <Caption as="span" className="block">
                    รวม
                  </Caption>
                  {baht(full)}
                </Num>
                <Num className={tf}>
                  <Caption as="span" className="block">
                    รวม
                  </Caption>
                  <span
                    className={total >= 0.005 ? "text-warning" : "text-accent"}
                  >
                    {baht(total)}
                  </span>
                </Num>
                <td className={cn(td, tf)} />
              </tr>
            </tfoot>
          </FigureTable>
        </FigureCard>
      ) : (
        <EmptyState
          text={
            <span className="flex flex-col items-center gap-3">
              ไม่มีบิลที่ร้านค้างจ่าย
              <Button variant="text" onClick={() => ws.setTab("finance")}>
                ดูเงินที่ร้านยังไม่ได้รับ
              </Button>
            </span>
          }
        />
      )}
      {closed.length > 0 && (
        <FigureCard title="รายการปิดยอด">
          <FigureTable aria-label="รายการปิดยอด">
            {head(["ยอดชำระ"], "จัดการ")}
            <tbody>
              {closed.map((row) => {
                const latest = paymentsOf(ledger.all, row.id).notes[0];
                return (
                  <tr key={row.id}>
                    <td className={td}>{row.vendor || <MissingMark />}</td>
                    <td className={cn(td, "min-w-40")}>
                      {lotCell(row.lotId, row.reference || row.item)}
                    </td>
                    <td className={cn(td, "whitespace-nowrap")}>ใบสั่งซื้อ</td>
                    <td className={cn(td, "whitespace-nowrap")}>
                      {dateLabel(row.date)}
                    </td>
                    <Num tone="ok">{baht(row.paid ?? 0)}</Num>
                    <td className={cn(td, "text-right whitespace-nowrap")}>
                      {/* An archived PO is changed no more. */}
                      {latest && !archived.has(row.id) && (
                        <span className="inline-flex">
                          <IconButton
                            label="แก้ไข"
                            icon={<Pencil size={16} />}
                            onClick={() => ws.edit(latest.id)}
                          />
                          <IconButton
                            label="กู้คืน"
                            tone="accent"
                            icon={<RotateCcw size={16} />}
                            onClick={() => setRestoring(row)}
                          />
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="[&>td]:align-top">
                <td colSpan={4} className={cn(td, tf)}>
                  รวม {closed.length} รายการ
                </td>
                {/* A total not below zero: the house blue. */}
                <Num tone="net" className={tf}>
                  <Caption as="span" className="block">
                    รวม
                  </Caption>
                  {baht(paidTotal)}
                </Num>
                <td className={cn(td, tf)} />
              </tr>
            </tfoot>
          </FigureTable>
        </FigureCard>
      )}
      {restoring && (
        <RestorePo
          ws={ws}
          row={restoring}
          ledger={ledger}
          onClose={() => setRestoring(null)}
        />
      )}
    </>
  );
}

/** 「กู้คืน」 of a closed PO: asked first, then every payment whose money went to it deleted in
 *  one save (one `values.group`), so it is owed in full again; 「เลิกทำ」 on the toast puts the
 *  payments back (`undoGroup`), as a deleted PO's are. */
function RestorePo({
  ws,
  row,
  ledger,
  onClose,
}: {
  ws: Workspace;
  row: LedgerRow;
  ledger: Ledger;
  onClose: () => void;
}) {
  const remove = useSaveMutation("กู้คืนไม่สำเร็จ");
  const { notes, others } = paymentsOf(ledger.all, row.id);
  const po = row.reference || row.item;
  const amount = notes.reduce((a, e) => a + (Number(e.values.amount) || 0), 0);
  const close = () => {
    remove.setError("");
    onClose();
  };
  const save = async () => {
    const group = newId();
    const next = await remove.run(() =>
      notes.reduce(
        (d, e) =>
          mutate(d, ws.account, "void", { targetId: e.id, group }, "", today()),
        latestDatabase(),
      ),
    );
    if (!next) return;
    close();
    ws.setToast(`กู้คืนแล้ว: ${po}`, async () => {
      try {
        const change = () =>
          undoGroup(latestDatabase(), ws.account, group, today());
        let result = await saveDatabaseOrConflict(change());
        if (result === "conflict")
          result = (await saveDatabase(change())) ? "saved" : "failed";
        if (result === "saved") ws.setToast(`เลิกทำแล้ว: ${po}`);
      } catch (error) {
        ws.fail(error instanceof Error ? error.message : "บันทึกไม่สำเร็จ");
      }
    });
  };
  return (
    <ConfirmDialog
      title={`กู้คืน ${po}`}
      saving={remove.saving}
      error={remove.error}
      onConfirm={save}
      onClose={close}
    >
      {`ลบการจ่ายเงิน ${notes.length} รายการ รวม ${baht(amount)} ที่ชำระ ${po} แล้ว ${po} จะกลับไปค้างชำระเต็มยอด ${baht(row.poAmount ?? 0)}`}
      {others.length > 0 &&
        ` การจ่ายนี้ตัดยอด ${others.join(", ")} ด้วย PO นั้นจะกลับไปค้างชำระตามยอดที่ลบด้วย`}
      {" กด「เลิกทำ」บนข้อความหลังลบเพื่อนำการจ่ายกลับมา"}
    </ConfirmDialog>
  );
}
