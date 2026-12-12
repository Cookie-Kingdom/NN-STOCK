"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/atoms/Button";
import { MissingMark } from "@/components/atoms/MissingMark";
import { Panel } from "@/components/atoms/Panel";
import { Select } from "@/components/atoms/Select";
import { Caption } from "@/components/atoms/Text";
import { TableFilter } from "@/components/molecules/TableFilter";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { dateLabel, qty, thaiDay } from "@/lib/format";
import { rangeBuckets, stepName } from "@/lib/period";
import {
  branchSalesSummary,
  branches,
  kindsForPage,
  netSalesByBranch,
  noBranch,
  pieceUnit,
  products,
  titles,
  unpricedSales,
} from "@/lib/store";
import { BranchSalesSummary } from "./BranchSalesSummary";
import {
  ChannelSalesChart,
  type ChannelBar,
  type ChannelSeries,
} from "./ChannelSalesChart";
import { ChartRange, useChartRange } from "./ChartRange";
import { FigureCard } from "./PlTable";
import { Bars, usePeriod } from "./overviewParts";

/** The Owner's Sales (Base Requirements §5 ยอดขาย), read-only: which branch sells best and on
 *  which day, from the branches' live `sale` notes. The month or year picked; each branch's
 *  sales after GP over it, with its pieces and its best day; the sales after GP as stacked
 *  bars a colour per branch over a span of its own (the period until another is picked); and
 *  each branch's pieces per product per day or month (`BranchSalesSummary`). A branch's own
 *  Sales, where it jots, is `BranchSales`; 「บันทึกแทนสาขา」 opens the branch's own forms here
 *  for the branch picked (T12: the note is the branch's, stamped as the Owner's). */
export function OwnerSalesPage({ ws }: { ws: Workspace }) {
  const { db, today } = ws;
  const { key, period, control } = usePeriod(db, today);
  const to = `${key}~`;
  const unit = pieceUnit(products(db.config));
  const [asBranch, setAsBranch] = useState(branches[0]);

  const byBranch = netSalesByBranch(db, key, to);
  // Pieces sold with no money typed: their money waits, it is not 0 (handoff UX-03).
  const unpriced = unpricedSales(db, key, to);
  const days = branchSalesSummary(db, key, "day").rows;
  // A sale from the old books names no branch ("").
  const names = [...branches, ...(byBranch[""] ? [""] : [])];
  const branchRows = names
    .map((branch) => {
      const rows = days.filter((row) => row.branch === branch);
      const pieces = rows.reduce(
        (a, row) => a + Object.values(row.counts).reduce((x, y) => x + y, 0),
        0,
      );
      // The day of the most sales after GP, as the bars; rows are newest first, so a tie keeps the latest.
      const best = rows
        .map((row) => ({
          key: row.key,
          net: netSalesByBranch(db, row.key, row.key)[branch] ?? 0,
        }))
        // No best day while every day's money is 0 or not typed.
        .reduce<{ key: string; net: number } | null>(
          (a, day) => (day.net > (a?.net ?? 0) ? day : a),
          null,
        );
      const short = unpriced.branches.includes(branch);
      return {
        name: branch || noBranch,
        value: byBranch[branch] ?? 0,
        note: `${qty(pieces)} ${unit}${best ? ` · ขายดีสุด ${dateLabel(best.key)}` : ""}${short && byBranch[branch] ? " · เฉพาะรายการที่จดแล้ว" : ""}`,
        pending:
          short && !byBranch[branch] ? (
            <MissingMark>รอยอดเงิน</MissingMark>
          ) : undefined,
      };
    })
    .sort((a, b) => b.value - a.value);

  // The chart's own span: the page's period until another is picked.
  const range = useChartRange(period.start, period.end);
  const chart = rangeBuckets(range.from, range.to, range.by);
  const chartUnpriced = unpricedSales(db, range.from, range.to).pieces;
  const series: ChannelSeries[] = names.map((branch, i) => ({
    key: branch,
    name: branch || noBranch,
    slot: branch ? i : null,
  }));
  const values = (from: string, to: string) => {
    const net = netSalesByBranch(db, from, to);
    return series.map((s) => net[s.key] ?? 0);
  };
  const pending = (from: string, to: string) => {
    const short = unpricedSales(db, from, to).branches;
    return series.map((s) => short.includes(s.key));
  };
  /* ponytail: a bar reads the sales once: 62 passes for 62 days. One pass that buckets by
   * date if a long log makes the page slow. */
  const bars: ChannelBar[] = chart.bars.map((bar) => ({
    label: chart.byDay ? String(+bar.from.slice(8)) : bar.label,
    title: chart.byDay
      ? thaiDay(bar.from, { weekday: "long", day: "numeric", month: "long" })
      : bar.title,
    values: bar.from > today ? null : values(bar.from, bar.to),
    pending: pending(bar.from, bar.to),
  }));
  // The table under the chart is by month, whatever the bars' step.
  const months =
    chart.by === "month"
      ? bars
      : rangeBuckets(range.from, range.to, "month").bars.map((bar) => ({
          label: bar.label,
          title: bar.title,
          values: bar.from > today ? null : values(bar.from, bar.to),
          pending: pending(bar.from, bar.to),
        }));
  const chartName = ` ${stepName[chart.by].name} ${dateLabel(range.from)} – ${dateLabel(range.to)}`;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {control}
        <div
          role="group"
          aria-label="บันทึกแทนสาขา"
          className="flex flex-wrap items-center gap-2"
        >
          <TableFilter label="บันทึกแทนสาขา">
            <Select
              variant="filter"
              aria-label="สาขาที่บันทึกแทน"
              value={asBranch}
              onChange={setAsBranch}
              options={branches.map((value) => ({ value }))}
            />
          </TableFilter>
          {kindsForPage({ role: "branch", branch: asBranch }, "sales").map(
            (kind) => (
              <Button
                key={kind}
                variant="primary"
                icon={<Plus />}
                className="whitespace-nowrap"
                // Not while the seed stands in for the server payload: a form would read it.
                disabled={!ws.loaded}
                onClick={() => ws.jot({ kind, asBranch })}
              >
                {titles[kind]}
              </Button>
            ),
          )}
        </div>
      </div>

      <FigureCard title="ยอดขายตามสาขา" note={`${period.name} · หลังหัก GP`}>
        <Bars
          total={Object.values(byBranch).reduce((a, b) => a + b, 0)}
          rows={branchRows}
        />
      </FigureCard>

      <Panel aria-label="ยอดขายแยกสาขา">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <Caption>ยอดขายหลังหัก GP แยกสาขา{chartName}</Caption>
          <ChartRange range={range} />
        </div>
        <ChannelSalesChart
          label={`กราฟแท่งยอดขายหลังหัก GP แยกสาขา${chartName} · แตะหรือกดลูกศรซ้ายขวาเพื่ออ่านทีละ${stepName[chart.by].unit}`}
          series={series}
          bars={bars}
          months={months}
          empty={
            chartUnpriced
              ? `ขายแล้ว ${qty(chartUnpriced)} ${unit} ยังขาดยอดเงิน`
              : undefined
          }
        />
      </Panel>

      <BranchSalesSummary db={db} period={key} />
    </div>
  );
}
