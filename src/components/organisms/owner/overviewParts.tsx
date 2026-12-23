"use client";

import { useState } from "react";
import {
  ArrowDownRight,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { IconButton } from "@/components/atoms/IconButton";
import { Badge } from "@/components/atoms/Badge";
import { Caption } from "@/components/atoms/Text";
import { SegmentedChoice } from "@/components/molecules/SegmentedChoice";
import { thaiDay } from "@/lib/format";
import {
  rangeBuckets,
  revenuePeriod,
  shiftKey,
  type ChartStep,
} from "@/lib/period";
import {
  advances,
  capexCategory,
  liveEntries,
  payCategories,
  plBetween,
  supplierBalances,
  type Database,
} from "@/lib/store";
import { Money } from "@/lib/units";
import { percent, share } from "./PlTable";

/* The small pieces the shop's Overview, the project's Overview and Finance draw with. No page
 * layout lives here: each page lays out its own sections, so a change to one page's sections
 * never reaches another page. */

/** 「ยังไม่ได้จ่าย」 of a project, on its Overview and its Finance: the suppliers and the people
 *  still to pay. One paid past its figure takes nothing off the others. */
export function toPayOf(db: Database, project: string) {
  const open = [...supplierBalances(db, project), ...advances(db, project)]
    .map((x) => x.left)
    .filter((left) => left.isPositive());
  return { amount: Money.sum(open), count: open.length };
}

/** How a figure moved against the like-for-like span before it: green up, red down, and
 *  never the colour alone (an arrow and a word). `versus` names that span, `none` is said
 *  when that span had nothing, and `upIsBad` swaps the colours for money out. */
export function Delta({
  now,
  before,
  versus,
  none = "ช่วงก่อนไม่มีรายได้",
  upIsBad = false,
}: {
  now: Money;
  before: Money;
  versus?: string;
  none?: string;
  upIsBad?: boolean;
}) {
  const chip = "gap-1 whitespace-normal [&>svg]:size-3.5 [&>svg]:shrink-0";
  if (before.isZero())
    return now.isZero() ? null : <Badge className={chip}>{none}</Badge>;
  const change = (now.minus(before).baht / before.baht) * 100;
  const up = change >= 0;
  return (
    <Badge className={chip} tone={up !== upIsBad ? "success" : "danger"}>
      {up ? <ArrowUpRight /> : <ArrowDownRight />}
      {up ? "เพิ่ม" : "ลด"} {percent(Math.abs(change))} {versus}
    </Badge>
  );
}

/** Rows of a name, a figure and a bar as long as its share of the longest. */
export function Bars({
  total,
  rows,
}: {
  total: Money;
  rows: { name: string; value: Money }[];
}) {
  const max = Math.max(1, ...rows.map((row) => row.value.baht));
  return (
    <div className="grid gap-3.5 px-5 py-4 max-md:px-4">
      {rows.map((row) => (
        <div key={row.name}>
          <div className="flex items-baseline justify-between gap-3 text-body-sm">
            <span>{row.name}</span>
            <span className="font-semibold whitespace-nowrap">
              {row.value.format()}{" "}
              <Caption as="span">{share(row.value, total)}</Caption>
            </span>
          </div>
          <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-surface-sunken">
            <div
              className="h-full rounded-full bg-text-secondary transition-[width] duration-(--motion-slow) ease-(--ease-enter)"
              style={{ width: `${(row.value.baht / max) * 100}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

/** The period a page shows, a month or a year, and the control that picks it: month or year,
 *  then back and forward, never before the first live entry nor past today's. Opens on this
 *  month. */
export function usePeriod(db: Database, today: string) {
  const [view, setView] = useState<"month" | "year">("month");
  const [month, setMonth] = useState(today.slice(0, 7));
  const [year, setYear] = useState(today.slice(0, 4));
  const key = view === "month" ? month : year;
  const step = (by: number) =>
    view === "month"
      ? setMonth(shiftKey(month, by))
      : setYear(shiftKey(year, by));
  const first = liveEntries(db).reduce(
    (a, e) => (e.date < a ? e.date : a),
    today,
  );
  const current = key === today.slice(0, key.length);
  const period = revenuePeriod(key, today);
  const span = view === "month" ? "เดือน" : "ปี";
  return {
    view,
    key,
    /** เดือน or ปี. */
    span,
    /** The period that holds today. */
    current,
    period,
    control: (
      <div className="flex flex-wrap items-center gap-3">
        <SegmentedChoice
          label="ช่วงเวลา"
          value={view}
          onChange={setView}
          options={[
            { value: "month", label: "เดือน" },
            { value: "year", label: "ปี" },
          ]}
        />
        <div className="inline-flex items-center rounded-md border border-border bg-surface max-md:flex-1 max-md:justify-between">
          <IconButton
            label={`${span}ก่อนหน้า`}
            icon={<ChevronLeft />}
            disabled={shiftKey(key, -1) < first.slice(0, key.length)}
            onClick={() => step(-1)}
          />
          <output
            aria-live="polite"
            className="min-w-38 text-center text-body-sm font-medium"
          >
            {period.name}
          </output>
          <IconButton
            label={`${span}ถัดไป`}
            icon={<ChevronRight />}
            disabled={current}
            onClick={() => step(1)}
          />
        </div>
      </div>
    ),
  };
}

type Pl = ReturnType<typeof plBetween>;

/** The revenue chart's bars over `range` and the months of the table under it, each bar
 *  `value` of its span's P&L (of `project` alone when given). A bar's part is its other
 *  income; its mark the profit, or by day the same day of the month before. */
export function revenueBars(
  db: Database,
  today: string,
  range: { from: string; to: string; by: ChartStep },
  value: (pl: Pl) => Money,
  project?: string,
) {
  const chart = rangeBuckets(range.from, range.to, range.by);
  /* ponytail: a bar reads the whole log once (twice with its mark): 62 passes for 62 days.
   * One pass that buckets by date if a long log makes the page slow. */
  const bars = chart.bars.map((bar) => {
    const pl =
      bar.from > today ? null : plBetween(db, bar.from, bar.to, project);
    return {
      label: chart.byDay ? String(+bar.from.slice(8)) : bar.label,
      title: chart.byDay
        ? thaiDay(bar.from, { weekday: "long", day: "numeric", month: "long" })
        : bar.title,
      value: pl && value(pl),
      part: pl && pl.otherIncome,
      mark: !pl
        ? null
        : !chart.byDay
          ? pl.profit
          : bar.before
            ? value(plBetween(db, bar.before, bar.before, project))
            : null,
    };
  });
  // The table under the chart is by month, whatever the bars' step; a month's mark is its profit.
  const months =
    chart.by === "month"
      ? bars
      : rangeBuckets(range.from, range.to, "month").bars.map((bar) => {
          const pl =
            bar.from > today ? null : plBetween(db, bar.from, bar.to, project);
          return {
            label: bar.label,
            title: bar.title,
            value: pl && value(pl),
            part: pl && pl.otherIncome,
            mark: pl && pl.profit,
          };
        });
  return { chart, bars, months };
}

/** From `revenue` down to the period's profit: the four largest pay categories, the rest as
 *  one, each step starting where the one above it ended; `scale` is the widest bar. */
export function profitSteps(db: Database, now: Pl, revenue: Money) {
  const names = Object.fromEntries(
    payCategories(db.config).map((c) => [c.id, c.name]),
  );
  const paid = Object.entries(now.byCategory)
    .filter(([id, amount]) => id !== capexCategory && !amount.isZero())
    .sort((a, b) => b[1].compare(a[1]));
  const rest = Money.sum(paid.slice(4).map(([, amount]) => amount));
  const lines: [string, Money][] = [
    ...paid.slice(0, 4).map(([id, x]): [string, Money] => [names[id] ?? id, x]),
    ["หมวดอื่น ๆ", rest],
  ];
  const steps = lines
    .filter(([, amount]) => !amount.isZero())
    .map(([name, amount], i, all) => ({
      name,
      amount,
      left: revenue.minus(Money.sum(all.slice(0, i + 1).map(([, x]) => x))),
    }));
  const scale = Math.max(revenue.baht, revenue.minus(now.profit).baht, 1);
  return { steps, scale };
}
