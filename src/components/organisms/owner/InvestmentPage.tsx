"use client";

import { Panel } from "@/components/atoms/Panel";
import { Stat } from "@/components/atoms/Stat";
import { EmptyState } from "@/components/molecules/EmptyState";
import { td, th } from "@/components/organisms/shared/tableCell";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { dateLabel } from "@/lib/format";
import { capitalSummary } from "@/lib/store";
import { balanceBaht, flowBaht } from "./MoneySummary";
import { FigureCard, FigureTable, Num } from "./PlTable";
import { cn } from "@/lib/utils";
import { usePeriod } from "./overviewParts";

/** Investment (Owner): the capital put in (รายรับ เงินลงทุน) and taken out (รายจ่าย ถอนทุน)
 *  over the month or year picked, what is left, and the rows they come from. */
export function InvestmentPage({ ws }: { ws: Workspace }) {
  const { db, today } = ws;
  const { key, period, control } = usePeriod(db, today);
  const c = capitalSummary(db, key);
  return (
    <div className="flex flex-col gap-4">
      {control}

      <Panel aria-label="สรุปเงินลงทุน">
        <div className="grid auto-rows-fr grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
          <Stat label="เงินลงทุนรวม" value={flowBaht(c.invested, "in")} />
          <Stat label="ถอนทุนรวม" value={flowBaht(c.withdrawn, "out")} />
          <Stat
            label="คงเหลือ"
            value={balanceBaht(c.net)}
            note="เงินลงทุน − ถอนทุน ของช่วงนี้"
          />
          <Stat
            label="คงเหลือสะสม"
            value={balanceBaht(c.balance)}
            note="ตั้งแต่เริ่มจนถึงสิ้นช่วงนี้"
          />
        </div>
      </Panel>

      <FigureCard title="รายการเงินลงทุน" note={period.range}>
        {c.rows.length ? (
          <FigureTable aria-label="รายการเงินลงทุน">
            <thead>
              <tr>
                <th className={th}>วันที่</th>
                <th className={th}>ประเภท</th>
                <th className={th}>รายละเอียด</th>
                <th className={cn(th, "text-right")}>จำนวนเงิน</th>
              </tr>
            </thead>
            <tbody>
              {c.rows.map((r) => (
                <tr key={r.id} data-entry={r.id}>
                  <td className={cn(td, "whitespace-nowrap")}>
                    {dateLabel(r.date)}
                  </td>
                  <td className={cn(td, "whitespace-nowrap")}>{r.itemType}</td>
                  <td className={td}>
                    {[r.item, r.detail, r.entry?.values.note]
                      .filter(Boolean)
                      .join(" · ") || "—"}
                  </td>
                  <Num>{flowBaht(r.paid ?? 0, r.direction)}</Num>
                </tr>
              ))}
            </tbody>
          </FigureTable>
        ) : (
          <EmptyState
            compact
            text="ยังไม่มีเงินลงทุนหรือถอนทุนในช่วงนี้ จดได้ที่หน้า Accounting: รายรับประเภท เงินลงทุน หรือรายจ่ายประเภท ถอนทุน"
          />
        )}
      </FigureCard>
    </div>
  );
}
