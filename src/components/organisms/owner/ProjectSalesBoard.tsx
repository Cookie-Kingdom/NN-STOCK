"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { IconButton } from "@/components/atoms/IconButton";
import { MissingMark } from "@/components/atoms/MissingMark";
import { Panel } from "@/components/atoms/Panel";
import { Stat } from "@/components/atoms/Stat";
import { Caption } from "@/components/atoms/Text";
import { Notice } from "@/components/molecules/Notice";
import { td, th } from "@/components/organisms/shared/tableCell";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { baht, dateLabel, qty, thaiDay } from "@/lib/format";
import { periodName, shiftKey } from "@/lib/period";
import {
  channelSales,
  missingKeys,
  placeName,
  saleDays,
  saleLines,
  salesByPoint,
  salesChannels,
  salesIn,
  type SaleDayStatus,
} from "@/lib/store";
import { cn } from "@/lib/utils";
import { ChannelSalesChart, type ChannelSeries } from "./ChannelSalesChart";
import { StatusBadge } from "./overviewParts";
import { FigureTable, Num } from "./PlTable";

/** Each status of the grid: its mark, the words under the pointer and its fill (never the
 *  colour alone: the mark and the legend name it). */
const marks: Record<
  SaleDayStatus,
  { mark: string; text: string; tone: string }
> = {
  ok: { mark: "✓", text: "จดแล้ว", tone: "bg-success-subtle text-success" },
  closed: {
    mark: "–",
    text: "ปิด / ไม่เปิด",
    tone: "bg-surface-sunken text-text-secondary",
  },
  missing: {
    mark: "!",
    text: "ยังไม่ได้จด",
    tone: "bg-warning-subtle text-warning",
  },
  today: { mark: "·", text: "วันนี้", tone: "bg-accent-subtle text-accent" },
  off: { mark: "", text: "นอกวันขาย", tone: "bg-bg" },
};

/** A project's Sales over every point (mockup salesProjDash), for the Owner with no point
 *  picked: the month's sales, pieces, days not jotted and reports not jotted; the daily
 *  sales by channel (`ChannelSalesChart`); each point × day as jotted (`saleDays`); and every
 *  sale jotted at the project's points. A sale is jotted on one point's sheet (`SaleSheet`),
 *  never for "every point". */
export function ProjectSalesBoard({
  ws,
  project,
}: {
  ws: Workspace;
  project: string;
}) {
  const { db, today } = ws;
  const [month, setMonth] = useState(today.slice(0, 7));
  const scope = { project };
  const from = month,
    to = `${month}~`;
  const grid = saleDays(db, from, to, today, scope);
  const byPoint = salesByPoint(db, from, to, scope);
  const gross = byPoint.reduce((a, r) => a + r.gross, 0);
  const pieces = byPoint.reduce((a, r) => a + r.qty, 0);
  const gifts = byPoint.reduce((a, r) => a + r.gifts, 0);
  const channelKeys = salesChannels(db.config).map((c) => c.key);
  const sales = salesIn(db, from, to, scope).sort(
    (a, b) =>
      b.date.localeCompare(a.date) ||
      placeName(db.config, a.branch).localeCompare(
        placeName(db.config, b.branch),
        "th",
      ),
  );
  // A sold channel whose report is not jotted (`mutate` lists it as missing).
  const unreported = (values: Record<string, string>) =>
    missingKeys(values, "sale").some((k) => channelKeys.includes(k));
  const reportsMissing = sales.filter((e) => unreported(e.values)).length;

  const series: ChannelSeries[] = channelSales(db, from, to, scope).map(
    (c) => ({ key: c.key, name: c.name, slot: c.slot }),
  );
  const values = (a: string, b: string) => {
    const rows = channelSales(db, a, b, scope);
    return series.map((s) => rows.find((r) => r.key === s.key)?.sales ?? 0);
  };
  /* shortcut: a bar reads the sales once (31 passes a month); one pass that buckets by date
   * if a long log makes the page slow. */
  const bars = grid.days.map((d) => ({
    label: String(+d.slice(8)),
    title: thaiDay(d, { weekday: "long", day: "numeric", month: "long" }),
    values: d > today ? null : values(d, d),
  }));
  const months = [
    {
      label: periodName(month),
      title: periodName(month),
      values: values(from, to),
    },
  ];
  const status = grid.missing ? "inc" : "real";

  return (
    <div className="flex flex-col gap-4">
      <Notice tone="info" className="my-0">
        เลือกจุดขายที่ด้านบนเพื่อจดยอดขาย · ไม่ให้จดแบบ &quot;ทุกจุดขาย&quot;
        เพื่อกันลงผิดสาขาหรือผิดบูธ
      </Notice>
      <div className="inline-flex items-center self-start rounded-md border border-border bg-surface">
        <IconButton
          label="เดือนก่อนหน้า"
          icon={<ChevronLeft />}
          onClick={() => setMonth(shiftKey(month, -1))}
        />
        <output
          aria-live="polite"
          className="min-w-38 text-center text-body-sm font-medium"
        >
          {periodName(month)}
        </output>
        <IconButton
          label="เดือนถัดไป"
          icon={<ChevronRight />}
          disabled={month >= today.slice(0, 7)}
          onClick={() => setMonth(shiftKey(month, 1))}
        />
      </div>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(12rem,1fr))] gap-3">
        <Stat
          label={
            <span className="flex items-center justify-between gap-2">
              ยอดขาย <StatusBadge status={status} />
            </span>
          }
          value={<span className="text-success">{baht(gross)}</span>}
          note={`${periodName(month)} · ${grid.points.length} จุดขาย`}
        />
        <Stat
          label={
            <span className="flex items-center justify-between gap-2">
              จำนวนที่ขาย <StatusBadge status={status} />
            </span>
          }
          value={`${qty(pieces)} ชิ้น`}
          note={`แจก ${qty(gifts)} ชิ้น`}
        />
        <Stat
          label="วันที่ยังไม่ได้จดยอด"
          value={
            <span className={grid.missing ? "text-warning" : undefined}>
              {qty(grid.missing)} วัน
            </span>
          }
          note="นับเฉพาะวันที่จุดขายเปิด ไม่รวมวันนี้"
        />
        <Stat
          label="ยอดตามรายงานที่ยังไม่ได้จด"
          value={
            <span className={reportsMissing ? "text-warning" : undefined}>
              {qty(reportsMissing)} รายการ
            </span>
          }
          note="ใช้เทียบกับเงินที่ช่องทางโอนเข้า"
        />
      </div>

      <Panel aria-label="ยอดขายรายวัน">
        <Caption className="mb-3 block">
          ยอดขายรายวัน แยกตามช่องทาง (ก่อนหัก GP) · {periodName(month)}
        </Caption>
        <ChannelSalesChart
          label={`กราฟแท่งยอดขายรายวันแยกช่องทาง ${periodName(month)} · แตะหรือกดลูกศรซ้ายขวาเพื่ออ่านทีละวัน`}
          series={series}
          bars={bars}
          months={months}
        />
      </Panel>

      <Panel aria-label="สถานะการจดยอดรายวัน">
        <Caption className="mb-3 block">
          สถานะการจดยอดรายวัน · แต่ละจุดขาย · ชี้ช่องเพื่อดูรายละเอียด
        </Caption>
        <FigureTable aria-label="สถานะการจดยอดรายวัน">
          <thead>
            <tr>
              <th className={th}>จุดขาย</th>
              {grid.days.map((d) => (
                <th key={d} className={cn(th, "px-1! text-center")}>
                  {+d.slice(8)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {grid.points.map((pt) => (
              <tr key={pt.id}>
                <td className={cn(td, "whitespace-nowrap")}>{pt.name}</td>
                {grid.days.map((d) => {
                  const cell = grid.cells.find(
                    (c) => c.point === pt.id && c.date === d,
                  )!;
                  const m = marks[cell.status];
                  const tip = `${pt.name} · ${dateLabel(d)}: ${cell.status === "ok" ? `จดแล้ว · ${baht(cell.gross)}` : m.text}`;
                  return (
                    <td
                      key={d}
                      title={tip}
                      aria-label={tip}
                      data-status={cell.status}
                      className={cn(
                        td,
                        "px-1! text-center font-semibold",
                        m.tone,
                      )}
                    >
                      {m.mark}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </FigureTable>
        <ul className="m-0 mt-3 flex list-none flex-wrap gap-4 p-0 text-caption text-text-secondary">
          {Object.values(marks).map((m) => (
            <li key={m.text} className="flex items-center gap-1.5">
              <span
                aria-hidden
                className={cn(
                  "inline-flex h-4.5 w-5.5 items-center justify-center rounded-sm border border-border font-semibold",
                  m.tone,
                )}
              >
                {m.mark}
              </span>
              {m.text}
            </li>
          ))}
        </ul>
      </Panel>

      <Panel aria-label="ยอดที่จดทุกจุดขาย" className="flex flex-col gap-3">
        <h2 className="m-0 text-h3">ยอดที่จดทุกจุดขาย</h2>
        <FigureTable paginate aria-label="ยอดที่จดทุกจุดขาย">
          <thead>
            <tr>
              <th className={th}>วันที่</th>
              <th className={th}>จุดขาย</th>
              <th className={th}>ช่องทาง</th>
              <th className={`${th} text-right`}>ชิ้น</th>
              <th className={`${th} text-right`}>ยอดขาย</th>
              <th className={`${th} text-right`}>ยอดตามรายงาน</th>
              <th className={th}>ผู้จด</th>
            </tr>
          </thead>
          <tbody>
            {sales.length === 0 && (
              <tr>
                <td colSpan={7} className={cn(td, "text-center")}>
                  ยังไม่มียอดขาย
                </td>
              </tr>
            )}
            {sales.map((e) => {
              const lines = saleLines(db.config, e).filter((l) => !l.gift);
              const sold = [...new Set(lines.map((l) => l.channel))];
              const names = salesChannels(db.config, e.date);
              return (
                <tr key={e.id}>
                  <td className={cn(td, "whitespace-nowrap")}>
                    {dateLabel(e.date)}
                  </td>
                  <td className={td}>{placeName(db.config, e.branch)}</td>
                  {e.values.closed ? (
                    <td colSpan={4} className={cn(td, "text-text-secondary")}>
                      ไม่มีขาย (ปิด / ไม่เปิด)
                    </td>
                  ) : (
                    <>
                      <td className={td}>
                        {sold
                          .map((k) => names.find((c) => c.key === k)?.name ?? k)
                          .join(", ")}
                      </td>
                      <Num>{qty(lines.reduce((a, l) => a + l.qty, 0))}</Num>
                      <Num tone="in">
                        {baht(lines.reduce((a, l) => a + l.gross, 0))}
                      </Num>
                      <Num>
                        {unreported(e.values) ? (
                          <MissingMark />
                        ) : (
                          baht(
                            sold.reduce(
                              (a, k) => a + (Number(e.values[k]) || 0),
                              0,
                            ),
                          )
                        )}
                      </Num>
                    </>
                  )}
                  <td className={td}>
                    {e.actor === "owner"
                      ? `Owner · แทน ${placeName(db.config, e.branch)}`
                      : `ผู้ดูแล${placeName(db.config, e.branch)}`}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </FigureTable>
      </Panel>
    </div>
  );
}
