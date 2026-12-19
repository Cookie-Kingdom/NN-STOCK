"use client";

import { td, th } from "@/components/organisms/shared/tableCell";
import { plainNumber } from "@/lib/format";
import { Money } from "@/lib/units";
import { cn } from "@/lib/utils";
import { ChartTable, Num } from "./PlTable";
import { useChartPointer } from "./useChartPointer";

export type ChartBar = {
  label: string;
  title: string;
  /** Null: not reached yet (a day or a month after today). */
  value: Money | null;
  /** The figure the bar is read against, when there is one. */
  mark: Money | null;
  /** The share of `value` that is drawn as a second tone at the top of the bar (other income
   *  over the sales), when the chart is given a `partName`. */
  part?: Money | null;
};

/** The second tone of a bar: the accent thinned over the surface, opaque so the grid lines do
 *  not show through it. */
const partTone =
  "bg-[color-mix(in_oklab,var(--color-accent)_45%,var(--color-surface))]";

/** The step of an axis of about four lines over `range`: 1, 2, 2.5 or 5 times a power of ten. */
function niceStep(range: number) {
  const raw = range / 4;
  const pow = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= raw)!;
}

/** Bars of baht over a period, each read against a mark on the same axis: a tick across the
 *  bar (`markAs="tick"`: the same day of the month before) or a line over the bars
 *  (`markAs="line"`: the profit, which may go below zero). With `partName`, the `part` of a
 *  bar is its top, in a lighter tone, and the legend, the read-out and the table name both
 *  halves (never the tone alone); a chart with no part anywhere is drawn as without it.
 *  Pointing at, tapping or dragging across a bar, or the arrow keys while the chart has focus,
 *  shows its figures (`useChartPointer`: after a tap they stay until a tap outside the plot);
 *  the table under it holds the figures of each month (`months`), whatever the bars' step. */
export function RevenueChart({
  label,
  bars,
  months = { bars, markName: "" },
  name,
  markName,
  markAs,
  baseName,
  partName,
}: {
  /** What the chart shows, for a screen reader. */
  label: string;
  bars: ChartBar[];
  /** The table's rows, a month each, and what their mark is; the bars themselves (and
   *  `markName`) when they are months. */
  months?: { bars: ChartBar[]; markName: string };
  name: string;
  markName: string;
  markAs: "tick" | "line";
  /** What a bar is without its `part` (ยอดขาย) and what the part is (รายได้อื่น). */
  baseName?: string;
  partName?: string;
}) {
  const { at, setAt, plotRef, plotProps } = useChartPointer(bars.length);
  const all = bars.flatMap((bar) => [
    bar.value?.baht ?? 0,
    bar.mark?.baht ?? 0,
  ]);
  const high = Math.max(100, ...all);
  const low = Math.min(0, ...all);
  const step = niceStep(high - low);
  const top = Math.ceil(high / step) * step;
  const bottom = Math.floor(low / step) * step;
  const y = (value: number) => ((value - bottom) / (top - bottom)) * 100;
  const x = (index: number) => ((index + 0.5) / bars.length) * 100;
  const lines = Array.from(
    { length: Math.round((top - bottom) / step) + 1 },
    (_, i) => bottom + i * step,
  );
  const marked = bars
    .map((bar, i) => ({ mark: bar.mark, i }))
    .filter(
      (point): point is { mark: Money; i: number } => point.mark !== null,
    );
  const some = (x: Money | null) => !!x && !x.isZero();
  const part = ({ value, part }: ChartBar) =>
    partName && value && part?.isPositive()
      ? part.gt(value)
        ? value
        : part
      : Money.zero;
  const hasPart = (bar: ChartBar) => !part(bar).isZero();
  const split = bars.some(hasPart);
  const active = bars[at];
  const last = bars.findLastIndex((bar) => bar.value !== null);
  const plot = "h-60 md:h-72";
  return (
    <div className="@container">
      <div className="mb-3 flex flex-wrap gap-x-4.5 gap-y-1 text-caption text-text-secondary">
        <span className="inline-flex items-center gap-1.5">
          <i className="size-2.5 rounded-[3px] bg-accent" />
          {(split && baseName) || name}
        </span>
        {split && (
          <span className="inline-flex items-center gap-1.5">
            <i className={cn("size-2.5 rounded-[3px]", partTone)} />
            {partName}
          </span>
        )}
        <span className="inline-flex items-center gap-1.5">
          <i
            className={cn(
              "h-0.5 rounded-full bg-text-primary",
              markAs === "tick" ? "w-3.5" : "w-4.5",
            )}
          />
          {markName}
        </span>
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
              {plainNumber(value)}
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
              style={{ bottom: `${y(value)}%` }}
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
                {some(bar.value) && (
                  <i
                    className="absolute left-1/2 w-[64%] max-w-8.5 min-w-[3px] -translate-x-1/2 rounded-t-sm bg-accent transition-[height] duration-(--motion-slow) ease-(--ease-enter)"
                    style={{
                      bottom: `${y(0)}%`,
                      height: `${y(bar.value!.baht) - y(0)}%`,
                    }}
                  />
                )}
                {hasPart(bar) && (
                  <i
                    className={cn(
                      "absolute left-1/2 w-[64%] max-w-8.5 min-w-[3px] -translate-x-1/2 rounded-t-sm border-b border-surface transition-[height,bottom] duration-(--motion-slow) ease-(--ease-enter)",
                      partTone,
                    )}
                    style={{
                      bottom: `${y(bar.value!.minus(part(bar)).baht)}%`,
                      height: `${y(bar.value!.baht) - y(bar.value!.minus(part(bar)).baht)}%`,
                    }}
                  />
                )}
                {markAs === "tick" && some(bar.mark) && (
                  <i
                    className="absolute left-1/2 h-0.5 w-[82%] max-w-10.5 min-w-1.5 -translate-x-1/2 rounded-full bg-text-primary"
                    style={{ bottom: `calc(${y(bar.mark!.baht)}% - 1px)` }}
                  />
                )}
              </div>
            ))}
          </div>
          {markAs === "line" && (
            <>
              <svg
                aria-hidden
                className="pointer-events-none absolute inset-0 size-full overflow-visible"
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
              >
                <polyline
                  className="fill-none stroke-text-primary"
                  strokeWidth={2}
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                  points={marked
                    .map(({ mark, i }) => `${x(i)},${100 - y(mark.baht)}`)
                    .join(" ")}
                />
              </svg>
              {marked.map(({ mark, i }) => (
                <i
                  key={i}
                  className="pointer-events-none absolute size-2.5 -translate-x-1/2 translate-y-1/2 rounded-full bg-text-primary ring-2 ring-surface"
                  style={{ left: `${x(i)}%`, bottom: `${y(mark.baht)}%` }}
                />
              ))}
            </>
          )}
          {!bars.some((bar) => some(bar.value)) && (
            <p className="absolute inset-0 m-0 grid place-items-center text-body-sm text-text-secondary">
              ยังไม่มีรายได้ในช่วงนี้
            </p>
          )}
          {active && (
            <div
              role="status"
              className="pointer-events-none absolute top-0 z-10 grid w-52 gap-0.5 rounded-md border border-border bg-surface px-3 py-2.5 text-caption shadow-md"
              style={{
                // Beside the bar, on the side with more room, and never past the plot.
                left: `clamp(0px, calc(${x(at)}% ${
                  at < bars.length / 2
                    ? `+ ${50 / bars.length}% + 8px`
                    : `- ${50 / bars.length}% - 8px - 13rem`
                }), calc(100% - 13rem))`,
              }}
            >
              <b className="mb-1 text-body-sm font-semibold">{active.title}</b>
              {active.value === null ? (
                <span className="text-text-secondary">ยังไม่ถึง</span>
              ) : (
                <>
                  <span className="flex justify-between gap-4">
                    <span className="text-text-secondary">{name}</span>
                    <b className="font-medium">{active.value.format()}</b>
                  </span>
                  {hasPart(active) && (
                    <>
                      <span className="flex justify-between gap-4">
                        <span className="text-text-secondary">
                          {baseName ?? name}
                        </span>
                        <span>{active.value.minus(part(active)).format()}</span>
                      </span>
                      <span className="flex justify-between gap-4">
                        <span className="text-text-secondary">{partName}</span>
                        <span>{part(active).format()}</span>
                      </span>
                    </>
                  )}
                  {active.mark !== null && (
                    <span className="flex justify-between gap-4">
                      <span className="text-text-secondary">{markName}</span>
                      <b
                        className={cn(
                          "font-medium",
                          active.mark.isNegative() && "text-danger",
                        )}
                      >
                        {active.mark.format()}
                      </b>
                    </span>
                  )}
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
            <th className={cn(th, "text-right")}>{name}</th>
            {split && <th className={cn(th, "text-right")}>{partName}</th>}
            <th className={cn(th, "text-right")}>
              {months.markName || markName}
            </th>
          </tr>
        </thead>
        <tbody>
          {months.bars.map(
            (bar, i) =>
              bar.value !== null && (
                <tr key={i}>
                  <td className={td}>{bar.title}</td>
                  <Num>{bar.value.format()}</Num>
                  {split && (
                    <Num>{hasPart(bar) ? part(bar).format() : "—"}</Num>
                  )}
                  <Num>{bar.mark?.format() ?? "—"}</Num>
                </tr>
              ),
          )}
        </tbody>
      </ChartTable>
    </div>
  );
}
