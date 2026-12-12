"use client";

import type { ReactNode } from "react";
import { MissingMark } from "@/components/atoms/MissingMark";
import { Caption } from "@/components/atoms/Text";
import { td } from "@/components/organisms/shared/tableCell";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { qty } from "@/lib/format";
import {
  channelSales,
  expenseTypeOf,
  labourType,
  ledgerRows,
  noBranch,
  placeLabel,
  type Database,
  unpricedSales,
} from "@/lib/store";
import { flowBaht } from "./MoneySummary";
import { FigureCard, FigureTable, Num } from "./PlTable";
import { StockNotes } from "./StockNotes";
import { usePeriod } from "./overviewParts";

/** Wages over `key` (`YYYY-MM` or `YYYY`), from the notes alone (there is no staff roster):
 *  the money out of type ค่าแรง as Accounting lists it (`ledgerRows`: a payroll `pay` note,
 *  an `expense` of ค่าแรง), not cancelled, the same lines the P&L counts. `byPlace` splits
 *  them by the note's branch or สถานที่ ("" when it names none). `share` = wages ÷ the
 *  branches' sales after each channel's GP (`channelSales`), null while there are none. */
export function staffWages(db: Database, key: string) {
  const to = `${key}~`;
  const rows = ledgerRows(db).filter(
    (r) =>
      (r.origin === "finance" || r.origin === "manual") &&
      r.direction === "out" &&
      expenseTypeOf(r.itemType) === labourType &&
      r.status !== "cancelled" &&
      r.date >= key &&
      r.date <= to,
  );
  let total = 0;
  const byPlace: Record<string, number> = {};
  for (const r of rows) {
    total += r.paid ?? 0;
    byPlace[r.location] = (byPlace[r.location] ?? 0) + (r.paid ?? 0);
  }
  const sales = channelSales(db, key, to).reduce((a, c) => a + c.net, 0);
  return {
    ids: new Set(rows.map((r) => (r.entry ?? r.payNote)?.id ?? r.id)),
    total,
    byPlace,
    sales,
    /** Pieces sold with no money typed: the sales are short, so no share (handoff T01). */
    unpriced: unpricedSales(db, key, to).pieces,
    share: sales > 0 ? total / sales : null,
  };
}

/** Staff, read-only (Base Requirements §5, โครงสร้างจาก mockup: พนักงานรายวัน/ลงวันทำงาน has no
 *  source in the requirements, so no roster is built): for the month or year picked, the wages paid, by
 *  branch or place, and their share of the sales after GP, beside the notes they come from.
 *  No roster, shifts or pay rates: no note holds them. */
export function StaffPage({ ws }: { ws: Workspace }) {
  const { db, today } = ws;
  const { key, period, control } = usePeriod(db, today);
  const w = staffWages(db, key);
  const places = Object.entries(w.byPlace);
  const wait = <MissingMark>รอยอดเงินขาย</MissingMark>;
  const row = (name: string, value: ReactNode) => (
    <tr key={name}>
      <td className={td}>{name}</td>
      <Num>{value}</Num>
    </tr>
  );
  return (
    <div className="flex flex-col gap-4">
      {control}

      <FigureCard title="ค่าแรง" note={period.range}>
        <FigureTable aria-label="ค่าแรง">
          <tbody>
            {row("ค่าแรงที่จ่าย", flowBaht(w.total, "out"))}
            {row(
              "ยอดขายหลังหัก GP",
              w.unpriced && !w.sales ? (
                wait
              ) : (
                <>
                  {flowBaht(w.sales, "in")}
                  {!!w.unpriced && (
                    <Caption className="block">เฉพาะรายการที่จดแล้ว</Caption>
                  )}
                </>
              ),
            )}
            {row(
              "ค่าแรงต่อยอดขาย",
              w.unpriced
                ? wait
                : w.share === null
                  ? "—"
                  : `${qty(w.share * 100)}%`,
            )}
          </tbody>
        </FigureTable>
        <Caption className="block px-5 py-3">
          ค่าแรง = รายจ่ายประเภท ค่าแรง ของทุกโปรเจกต์ ตามหน้า Accounting
          (ไม่นับที่ยกเลิก) · ยอดขาย = ยอดขายของสาขาร้านหลังหัก GP
          รวมยอดเดิมและที่ไม่ระบุช่องทาง · ค่าแรงต่อยอดขาย = ค่าแรง ÷ ยอดขายนั้น
          · ขึ้น — เมื่อยังไม่มียอดขาย และรอยอดเงินขายเมื่อขายแล้วยังไม่จดเงิน ·
          ยังไม่มีรายชื่อพนักงานและวันทำงานในระบบ
        </Caption>
      </FigureCard>

      {places.length > 0 && (
        <FigureCard title="ค่าแรงตามสาขา" note={period.range}>
          <FigureTable aria-label="ค่าแรงตามสาขา">
            <tbody>
              {places.map(([place, amount]) =>
                row(
                  place ? placeLabel(place) : noBranch,
                  flowBaht(amount, "out"),
                ),
              )}
            </tbody>
          </FigureTable>
          <Caption className="block px-5 py-3">
            ตามสาขาหรือสถานที่ที่จดไว้ในบันทึก
          </Caption>
        </FigureCard>
      )}

      <StockNotes ws={ws} title="บันทึกค่าแรง" pick={(e) => w.ids.has(e.id)} />
    </div>
  );
}
