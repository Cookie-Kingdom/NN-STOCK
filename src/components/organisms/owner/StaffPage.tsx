"use client";

import { useState, type ReactNode } from "react";
import { Badge } from "@/components/atoms/Badge";
import { Button } from "@/components/atoms/Button";
import { MissingMark } from "@/components/atoms/MissingMark";
import { Panel } from "@/components/atoms/Panel";
import { Stat } from "@/components/atoms/Stat";
import { Caption } from "@/components/atoms/Text";
import { DayCard } from "@/components/molecules/DayCard";
import { EmptyState } from "@/components/molecules/EmptyState";
import { td, th } from "@/components/organisms/shared/tableCell";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { baht, dateLabel, qty } from "@/lib/format";
import {
  channelSales,
  entryBy,
  expenseTypeOf,
  labourType,
  ledgerRows,
  live,
  noBranch,
  placeLabel,
  placeName,
  projectOfPoint,
  staffLedger,
  staffList,
  staffTypes,
  type Database,
  type StaffMember,
  unassignedStaff,
  unpricedSales,
} from "@/lib/store";
import { cn } from "@/lib/utils";
import { balanceBaht, flowBaht } from "./MoneySummary";
import { FigureCard, FigureTable, Num } from "./PlTable";
import { StaffDialog } from "./StaffDialog";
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

/** What is still owed (red), nothing (blue), or paid past the wage worked (no advance is kept). */
const owedBaht = (x: number) =>
  x > 0.005 ? (
    flowBaht(x, "out")
  ) : x < -0.005 ? (
    <span className="text-warning">จ่ายเกิน {baht(-x)}</span>
  ) : (
    balanceBaht(0)
  );

/** Staff (2026-12-13: the mockup's roster and wages on top of what the page showed): for the
 *  month or year picked, up to today, the staff list with each one's rate, days worked, wages
 *  accrued, paid and still owed (`staffLedger`), 「จ่ายค่าแรง」 (a ค่าแรง expense naming them,
 *  the owed amount filled in), the work days of the daily staff (`workDay` notes), then the
 *  wages paid by branch or place and their share of the sales after GP, beside their notes.
 *  No staff advances: paying more shows as 「จ่ายเกิน」. */
export function StaffPage({ ws }: { ws: Workspace }) {
  const { db, today } = ws;
  const { key, period, control } = usePeriod(db, today);
  const w = staffWages(db, key);
  const l = staffLedger(db, key, today);
  const roster = live(staffList(db.config));
  const daily = roster.filter((s) => s.type === "daily");
  const [editing, setEditing] = useState<StaffMember | "new" | null>(null);
  const nameOf = (id: string) =>
    staffList(db.config).find((s) => s.id === id)?.name ?? unassignedStaff;
  // A past period is paid on its last day, so the payment clears that period.
  const payDay = period.end < today ? period.end : today;
  const pay = (m: StaffMember, owed: number) => {
    const project = projectOfPoint(db.config, m.place);
    ws.jot({
      kind: "expense",
      date: payDay,
      values: {
        itemType: labourType,
        staff: m.id,
        item: m.name,
        amount: String(Math.max(0, Math.round(owed * 100) / 100)),
        purpose: project && !project.removed ? project.id : "company",
        warehouse: m.place,
      },
    });
  };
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

      <Panel aria-label="สรุปพนักงานและค่าแรง">
        <div className="grid auto-rows-fr grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
          <Stat
            label="พนักงาน"
            value={`${roster.length} คน`}
            note={`รายวัน ${daily.length} · รายเดือน ${roster.length - daily.length}`}
          />
          <Stat
            label="ค่าแรงสะสม"
            value={flowBaht(l.accrued, "out")}
            note="รายวันจากวันทำงาน · รายเดือนตามวันที่ผ่านไป"
          />
          <Stat
            label="จ่ายแล้ว"
            value={flowBaht(l.paid, "out")}
            note="รายจ่ายประเภท ค่าแรง"
          />
          <Stat
            label="ต้องจ่ายอีก"
            value={owedBaht(l.owed)}
            note={`ถึง ${dateLabel(today < period.end ? today : period.end)}`}
          />
        </div>
      </Panel>

      <DayCard
        aria-label="ต้องจ่ายใครเท่าไหร่"
        title="ต้องจ่ายใครเท่าไหร่"
        aside={
          <Button size="sm" onClick={() => setEditing("new")}>
            + เพิ่มพนักงาน
          </Button>
        }
      >
        {l.rows.length || l.unassigned ? (
          <FigureTable aria-label="ต้องจ่ายใครเท่าไหร่">
            <thead>
              <tr>
                <th className={th}>พนักงาน</th>
                <th className={th}>ประเภท</th>
                <th className={cn(th, "text-right")}>อัตรา</th>
                <th className={cn(th, "text-right")}>ทำงาน</th>
                <th className={cn(th, "text-right")}>ค่าแรงสะสม</th>
                <th className={cn(th, "text-right")}>จ่ายแล้ว</th>
                <th className={cn(th, "text-right")}>ต้องจ่าย</th>
                <th className={th} />
              </tr>
            </thead>
            <tbody>
              {l.rows.map((r) => {
                const m = r.member;
                return (
                  <tr key={m.id}>
                    <td className={td}>
                      {m.name}
                      {m.removed && <Badge className="ml-2">ลบแล้ว</Badge>}
                      <Caption className="block">
                        {[m.id, m.role, placeName(db.config, m.place)]
                          .filter(Boolean)
                          .join(" · ")}
                      </Caption>
                    </td>
                    <td className={td}>
                      <Badge>{staffTypes[m.type]}</Badge>
                    </td>
                    <td className={cn(td, "text-right whitespace-nowrap")}>
                      {m.type === "daily" ? (
                        <>
                          {baht(m.rate)}/วัน
                          <Caption className="block">
                            OT {baht(m.ot)}/ชม.
                          </Caption>
                        </>
                      ) : (
                        `${baht(m.rate)}/เดือน`
                      )}
                    </td>
                    <td className={cn(td, "text-right whitespace-nowrap")}>
                      {qty(r.days)} วัน
                      {r.otHours > 0 && (
                        <Caption className="block">
                          OT {qty(r.otHours)} ชม.
                        </Caption>
                      )}
                    </td>
                    <Num>{flowBaht(r.accrued, "out")}</Num>
                    <Num>{flowBaht(r.paid, "out")}</Num>
                    <Num>{owedBaht(r.owed)}</Num>
                    <td className={cn(td, "text-right whitespace-nowrap")}>
                      {!m.removed && (
                        <>
                          {r.owed > 0.005 && (
                            <Button
                              size="sm"
                              tone="success"
                              onClick={() => pay(m, r.owed)}
                            >
                              จ่ายค่าแรง
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="text"
                            className="ml-2"
                            onClick={() => setEditing(m)}
                          >
                            แก้ไข
                          </Button>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
              {l.unassigned > 0 && (
                <tr>
                  <td className={td}>{unassignedStaff}</td>
                  <td className={td} />
                  <td className={td} />
                  <td className={td} />
                  <td className={td} />
                  <Num>{flowBaht(l.unassigned, "out")}</Num>
                  <td className={td} />
                  <td className={td} />
                </tr>
              )}
            </tbody>
          </FigureTable>
        ) : (
          <EmptyState
            compact
            text="ยังไม่มีพนักงาน กด「+ เพิ่มพนักงาน」เพื่อใส่ชื่อ ประเภท และค่าแรง"
          />
        )}
        <Caption className="block px-5 py-3">
          ค่าแรงรายวัน = วันทำงาน × อัตรา + ชั่วโมง OT × อัตรา OT ·
          เงินเดือนสะสม = เงินเดือน × วันที่ผ่านไป ÷ วันในเดือน
          (ใช้อัตราที่มีผลในแต่ละวัน) · จ่ายแล้ว = รายจ่ายประเภท ค่าแรง
          ที่เลือกพนักงานไว้ · ค่าแรงที่ไม่ได้เลือกพนักงานอยู่ในแถว{" "}
          {unassignedStaff}
        </Caption>
      </DayCard>

      <DayCard
        aria-label="วันทำงาน (พนักงานรายวัน)"
        title="วันทำงาน (พนักงานรายวัน)"
        aside={
          <Button
            size="sm"
            variant="primary"
            disabled={!daily.length}
            onClick={() => ws.jot({ kind: "workDay", values: { days: "1" } })}
          >
            + ลงวันทำงาน
          </Button>
        }
      >
        {l.shifts.length ? (
          <FigureTable aria-label="วันทำงาน" paginate>
            <thead>
              <tr>
                <th className={th}>วันที่</th>
                <th className={th}>พนักงาน</th>
                <th className={th}>ทำงานที่</th>
                <th className={cn(th, "text-right")}>วัน</th>
                <th className={cn(th, "text-right")}>OT</th>
                <th className={cn(th, "text-right")}>ค่าแรง</th>
                <th className={th}>ผู้ลง</th>
                <th className={th} />
              </tr>
            </thead>
            <tbody>
              {l.shifts.map(({ entry: e, pay }) => (
                <tr key={e.id} data-entry={e.id}>
                  <td className={cn(td, "whitespace-nowrap")}>
                    {dateLabel(e.date)}
                  </td>
                  <td className={td}>{nameOf(e.values.staff)}</td>
                  <td className={td}>{placeName(db.config, e.values.place)}</td>
                  <td className={cn(td, "text-right whitespace-nowrap")}>
                    {e.values.days === "0.5" ? "ครึ่งวัน" : "เต็มวัน"}
                  </td>
                  <td className={cn(td, "text-right whitespace-nowrap")}>
                    {Number(e.values.ot) > 0
                      ? `${qty(Number(e.values.ot))} ชม.`
                      : "—"}
                  </td>
                  <Num>{flowBaht(pay, "out")}</Num>
                  <td className={td}>
                    <Caption>{entryBy(e)}</Caption>
                  </td>
                  <td className={cn(td, "text-right")}>
                    <Button
                      size="sm"
                      variant="text"
                      onClick={() => ws.edit(e.id)}
                    >
                      แก้ไข
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </FigureTable>
        ) : (
          <EmptyState
            compact
            text={
              daily.length
                ? "ยังไม่ได้ลงวันทำงานในช่วงนี้"
                : "ยังไม่มีพนักงานรายวัน"
            }
          />
        )}
      </DayCard>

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
          ค่าแรง = รายจ่ายประเภท ค่าแรง ของทุกโปรเจกต์ ตามหน้าบัญชี
          (ไม่นับที่ยกเลิก) · ยอดขาย = ยอดขายของสาขาร้านหลังหัก GP
          รวมยอดเดิมและที่ไม่ระบุช่องทาง · ค่าแรงต่อยอดขาย = ค่าแรง ÷ ยอดขายนั้น
          · ขึ้น — เมื่อยังไม่มียอดขาย และรอยอดเงินขายเมื่อขายแล้วยังไม่จดเงิน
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

      {editing && (
        <StaffDialog
          ws={ws}
          member={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}
