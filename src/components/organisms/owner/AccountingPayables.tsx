"use client";

import { useMemo } from "react";
import { Badge } from "@/components/atoms/Badge";
import { Button } from "@/components/atoms/Button";
import { MissingMark } from "@/components/atoms/MissingMark";
import { Panel } from "@/components/atoms/Panel";
import { Stat } from "@/components/atoms/Stat";
import { EmptyState } from "@/components/molecules/EmptyState";
import { td, th } from "@/components/organisms/shared/tableCell";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { baht, dateLabel } from "@/lib/format";
import {
  archivedLots,
  editBlock,
  ledgerPayables,
  type Payable,
} from "@/lib/store";
import { cn } from "@/lib/utils";
import { FigureCard, FigureTable, Num, figureGrid } from "./PlTable";
import { none, type Ledger } from "./accountingParts";

const kindNames: Record<Payable["kind"], string> = {
  po: "PO",
  expense: "ค่าใช้จ่าย",
};

/** 「ค้างชำระ」: the money still to pay (`ledgerPayables`): the POs' remainder and the expenses
 *  jotted รอจ่าย, each with the button that pays it (a PO: a payment to its supplier; an
 *  expense: its form, to pick จ่ายแล้ว). */
export function AccountingPayables({
  ws,
  ledger,
}: {
  ws: Workspace;
  ledger: Ledger;
}) {
  const { db, account } = ws;
  const items = useMemo(() => ledgerPayables(ledger.all), [ledger]);
  const archived = archivedLots(db);
  const total = (kind?: Payable["kind"]) => {
    const of = items.filter((x) => !kind || x.kind === kind);
    return {
      amount: of.reduce((a, x) => a + (x.amount ?? 0), 0),
      count: of.length,
    };
  };
  const all = total();
  const pay = (x: Payable) => {
    if (x.kind === "po") {
      // An archived PO is jotted on no more.
      if (!x.lotId || archived.has(x.lotId)) return null;
      const lot = db.lots.find((l) => l.id === x.lotId);
      return (
        <Button
          size="sm"
          onClick={() =>
            ws.jot({
              kind: "pay",
              values: {
                category: lot?.kind === "shipment" ? "smoke" : "meat",
                supplier: x.to,
                amount: String(+(x.amount ?? 0).toFixed(2)),
              },
            })
          }
        >
          จ่ายเงิน
        </Button>
      );
    }
    return x.entry && !editBlock(db, x.entry, account) ? (
      // The form's สถานะ: the Owner picks จ่ายแล้ว and types what was paid.
      <Button size="sm" onClick={() => ws.edit(x.entry!.id)}>
        จ่ายเงิน
      </Button>
    ) : null;
  };
  const card = (
    label: string,
    { amount, count }: { amount: number; count: number },
  ) => (
    <Stat
      label={label}
      value={
        <span className={amount >= 0.005 ? "text-warning" : undefined}>
          {baht(amount)}
        </span>
      }
      note={`${count} รายการ`}
    />
  );
  return (
    <>
      <Panel className={figureGrid} aria-label="สรุปค้างจ่าย">
        {card("ค้างจ่ายรวม", all)}
        {card("PO รอจ่าย", total("po"))}
        {card("ค่าใช้จ่ายรอจ่าย", total("expense"))}
      </Panel>
      {items.length ? (
        <FigureCard
          title="รายการค้างจ่าย"
        >
          <FigureTable aria-label="รายการค้างจ่าย">
            <thead>
              <tr>
                <th className={th}>จ่ายให้</th>
                <th className={th}>รายการ / เอกสาร</th>
                <th className={th}>ประเภท</th>
                <th className={th}>วันที่</th>
                <th className={cn(th, "text-right")}>จำนวนคงค้าง</th>
                <th className={th}>
                  <span className="sr-only">จ่ายเงิน</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((x) => (
                <tr key={x.id} data-kind={x.kind}>
                  <td className={td}>{x.to || <MissingMark />}</td>
                  <td className={cn(td, "min-w-40")}>
                    {x.lotId ? (
                      <Button
                        variant="link"
                        onClick={() => ws.showLot(x.lotId!)}
                      >
                        {x.label}
                      </Button>
                    ) : (
                      x.label || none
                    )}
                  </td>
                  <td className={td}>
                    <Badge tone="warning">{kindNames[x.kind]}</Badge>
                  </td>
                  <td className={cn(td, "whitespace-nowrap")}>
                    {x.date ? dateLabel(x.date) : none}
                  </td>
                  <Num tone="warning">
                    {x.amount === null ? <MissingMark /> : baht(x.amount)}
                  </Num>
                  <td className={cn(td, "text-right whitespace-nowrap")}>
                    {pay(x)}
                  </td>
                </tr>
              ))}
            </tbody>
          </FigureTable>
        </FigureCard>
      ) : (
        <EmptyState text="ไม่มีรายการค้างจ่าย" />
      )}
    </>
  );
}
