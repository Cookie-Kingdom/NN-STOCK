"use client";

import { MissingMark } from "@/components/atoms/MissingMark";
import { td, th } from "@/components/organisms/shared/tableCell";
import { qty } from "@/lib/format";
import { legacySale } from "@/lib/store";
import { cn } from "@/lib/utils";
import { flowBaht } from "./MoneySummary";
import { ChartTable, Num } from "./PlTable";
import { niceStep } from "./RevenueChart";
import { useChartPointer } from "./useChartPointer";

/** A series of the chart: a sales channel (`slot`: its place in Settings), or a row that is
 *  no channel's (`slot` null: the old books' sales, sales with no channel). */
export type ChannelSeries = { key: string; name: string; slot: number | null };
export type ChannelBar = {
  label: string;
  title: string;
  /** Each series' figure, in the order of `series`; null: not reached yet. */
  values: number[] | null;
  /** Per series: it sold pieces with no money typed (`unpricedSales`), so its figure waits. */
  pending?: boolean[];
};

/** Slots 1-5 of the chart palette, in Settings order (a sixth channel takes slot 1 again);
 *  the two rows that are no channel's are the greys. Static class names, for Tailwind. */
const slotTones = [
  "bg-series-1",
  "bg-series-2",
  "bg-series-3",
  "bg-series-4",
  "bg-series-5",
];
export const seriesTone = (series: ChannelSeries) =>
  series.slot !== null
    ? slotTones[series.slot % slotTones.length]
    : series.key === legacySale.key
      ? "bg-series-neutral"
      : "bg-series-neutral-subtle";

/** Sales after GP over a period, a stacked bar per bucket with a colour per sales channel
 *  (never the colour alone: the legend, the read-out and the table name each one). Built as
 *  `RevenueChart` is: pointing at, tapping or dragging across a bar, or the arrow keys while
 *  the chart has focus, shows each channel and the total (`useChartPointer`); the table under
 *  it holds the figures of each month (`months`), whatever the bars' step. */
export function ChannelSalesChart({
  label,
  series,
  bars,
  months = bars,
  empty = "ยังไม่มียอดขายในช่วงนี้",
}: {
  /** What the chart shows, for a screen reader. */
  label: string;
  series: ChannelSeries[];
  bars: ChannelBar[];
  /** The table's rows, a month each: the bars themselves when they are months. */
  months?: ChannelBar[];
  /** Said over an empty plot: pieces sold with no money are not "no sales". */
  empty?: string;
}) {
  const waiting = <MissingMark>รอยอดเงิน</MissingMark>;
  const { at, setAt, plotRef, plotProps } = useChartPointer(bars.length);
  const total = (bar: ChannelBar) =>
    bar.values?.reduce((a, x) => a + Math.max(0, x), 0) ?? 0;
  const step = niceStep(Math.max(100, ...bars.map(total)));
  const top = Math.ceil(Math.max(100, ...bars.map(total)) / step) * step;
  const lines = Array.from(
    { length: Math.round(top / step) + 1 },
    (_, i) => i * step,
  );
  const tones = series.map((s) => seriesTone(s));
  const active = bars[at];
  const last = Math.max(
    0,
    bars.findLastIndex((bar) => total(bar)),
  );
  const plot = "h-60 md:h-72";
  return (
    <div className="@container">
      <div className="mb-3 flex flex-wrap gap-x-4.5 gap-y-1 text-caption text-text-secondary">
        {series.map((s, i) => (
          <span key={s.key} className="inline-flex items-center gap-1.5">
            <i className={cn("size-2.5 rounded-[3px]", tones[i])} />
            {s.name}
          </span>
        ))}
      </div>
      <div
        role="group"
        aria-label={label}
        tabIndex={0}
        className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 rounded-md pt-2.5 outline-offset-4 outline-focus-ring focus-visible:outline-2"
        onBlur={() => setAt(-1)}
        onKeyDown={(event) => {
          const by =
            event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
          if (!by) return;
          event.preventDefault();
          setAt(
            at < 0 ? last : Math.max(0, Math.min(bars.length - 1, at + by)),
          );
        }}
      >
        <div
          aria-hidden
          className={cn(plot, "flex flex-col-reverse justify-between")}
        >
          {lines.map((value) => (
            <span
              key={value}
              className="flex h-0 items-center justify-end text-caption text-text-secondary"
            >
              {qty(value)}
            </span>
          ))}
        </div>
        <div
          ref={plotRef}
          className={cn(plot, "relative touch-pan-y")}
          {...plotProps}
        >
          {lines.map((value) => (
            <i
              key={value}
              className={cn(
                "absolute inset-x-0 border-t",
                value === 0 ? "border-border-strong" : "border-border",
              )}
              style={{ bottom: `${(value / top) * 100}%` }}
            />
          ))}
          {active && (
            <i
              className="absolute inset-y-0 rounded-sm bg-surface-sunken"
              style={{
                left: `${(at / bars.length) * 100}%`,
                width: `${100 / bars.length}%`,
              }}
            />
          )}
          <div className="absolute inset-0 flex">
            {bars.map((bar, i) => (
              <div key={i} className="relative flex-1">
                {total(bar) > 0 && (
                  <i
                    className="absolute bottom-0 left-1/2 flex w-[64%] max-w-8.5 min-w-[3px] -translate-x-1/2 flex-col-reverse overflow-hidden rounded-t-sm transition-[height] duration-(--motion-slow) ease-(--ease-enter)"
                    style={{ height: `${(total(bar) / top) * 100}%` }}
                  >
                    {bar.values!.map(
                      (value, j) =>
                        value > 0 && (
                          <span
                            key={j}
                            className={cn(
                              "block shrink-0 not-first:border-b not-first:border-surface",
                              tones[j],
                            )}
                            style={{ height: `${(value / total(bar)) * 100}%` }}
                          />
                        ),
                    )}
                  </i>
                )}
              </div>
            ))}
          </div>
          {!bars.some(total) && (
            <p className="absolute inset-0 m-0 grid place-items-center text-body-sm text-text-secondary">
              {empty}
            </p>
          )}
          {active && (
            <div
              role="status"
              className="pointer-events-none absolute top-0 z-10 grid w-52 gap-0.5 rounded-md border border-border bg-surface px-3 py-2.5 text-caption shadow-md"
              style={{
                // Beside the bar, on the side with more room, and never past the plot.
                left: `clamp(0px, calc(${((at + 0.5) / bars.length) * 100}% ${
                  at < bars.length / 2
                    ? `+ ${50 / bars.length}% + 8px`
                    : `- ${50 / bars.length}% - 8px - 13rem`
                }), calc(100% - 13rem))`,
              }}
            >
              <b className="mb-1 text-body-sm font-semibold">{active.title}</b>
              {active.values === null ? (
                <span className="text-text-secondary">ยังไม่ถึง</span>
              ) : (
                <>
                  {series.map(
                    (s, j) =>
                      (!!active.values![j] || active.pending?.[j]) && (
                        <span
                          key={s.key}
                          className="flex justify-between gap-4"
                        >
                          <span className="inline-flex items-center gap-1.5 text-text-secondary">
                            <i
                              className={cn("size-2 rounded-[2px]", tones[j])}
                            />
                            {s.name}
                          </span>
                          <span>
                            {active.values![j] || !active.pending?.[j]
                              ? flowBaht(active.values![j], "in")
                              : "รอยอดเงิน"}
                          </span>
                        </span>
                      ),
                  )}
                  <span className="flex justify-between gap-4">
                    <span className="text-text-secondary">รวม</span>
                    <b className="font-medium">
                      {flowBaht(total(active), "in")}
                    </b>
                  </span>
                </>
              )}
            </div>
          )}
        </div>
        <div aria-hidden className="col-start-2 mt-1.5 flex">
          {bars.map((bar, i) => (
            <span
              key={i}
              className={cn(
                "flex min-w-0 flex-1 justify-center text-caption whitespace-nowrap text-text-secondary",
                // A month of days: every fifth one where a bar is narrower than its number.
                bars.length > 12 &&
                  i > 0 &&
                  (i + 1) % 5 > 0 &&
                  "invisible @3xl:visible",
              )}
            >
              {bar.label}
            </span>
          ))}
        </div>
      </div>
      <ChartTable>
        <thead>
          <tr>
            <th className={th}>เดือน</th>
            {series.map((s) => (
              <th key={s.key} className={cn(th, "text-right")}>
                {s.name}
              </th>
            ))}
            <th className={cn(th, "text-right")}>รวม</th>
          </tr>
        </thead>
        <tbody>
          {months.map(
            (bar, i) =>
              bar.values !== null && (
                <tr key={i}>
                  <td className={td}>{bar.title}</td>
                  {bar.values.map((value, j) => (
                    <Num key={j}>
                      {value
                        ? flowBaht(value, "in")
                        : bar.pending?.[j]
                          ? waiting
                          : "—"}
                    </Num>
                  ))}
                  <Num className="font-semibold">
                    {!total(bar) && bar.pending?.some(Boolean)
                      ? waiting
                      : flowBaht(total(bar), "in")}
                  </Num>
                </tr>
              ),
          )}
        </tbody>
      </ChartTable>
    </div>
  );
}
