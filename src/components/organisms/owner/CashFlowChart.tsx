"use client";

import { td, th } from "@/components/organisms/shared/tableCell";
import { plainNumber } from "@/lib/format";
import type { Money } from "@/lib/units";
import { cn } from "@/lib/utils";
import { ChartTable, Num } from "./PlTable";
import { useChartPointer } from "./useChartPointer";

export type FlowBar = { label: string; title: string; in: Money; out: Money };

/** The step of an axis of about four lines over `range`, as `RevenueChart` steps its own. */
function niceStep(range: number) {
  const raw = range / 4;
  const pow = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= raw)!;
}

/** Money in less money out, with its sign: "+฿1,200", "−฿300", "฿0". */
const signed = (x: Money) => `${x.isPositive() ? "+" : ""}${x.format()}`;
const netTone = (x: Money) =>
  x.isPositive() ? "in" : x.isNegative() ? "out" : undefined;
const moved = (bar: FlowBar) => !bar.in.isZero() || !bar.out.isZero();

/** Money in and money out of each bucket as a pair of bars on one baht axis (in on the left
 *  and green, out on the right and red), and what is left of the two as a line over them,
 *  which goes below zero when more left than came. Built as `RevenueChart` is: pointing at, tapping
 *  or dragging across a bucket, or the arrow keys while the chart has focus, shows its figures
 *  (`useChartPointer`: after a tap they stay until a tap outside the plot); the table under it
 *  holds the figures of each month (`months`), whatever the bars' step. `outOnly` (a Manager,
 *  who is not shown money in) draws the money out alone. */
export function CashFlowChart({
  label,
  bars,
  months = bars,
  outOnly = false,
}: {
  /** What the chart shows, for a screen reader. */
  label: string;
  bars: FlowBar[];
  /** The table's rows, a month each: the bars themselves when they are months. */
  months?: FlowBar[];
  outOnly?: boolean;
}) {
  const { at, setAt, plotRef, plotProps } = useChartPointer(bars.length);
  const nets = bars.map((bar) => bar.in.minus(bar.out));
  const empty = !bars.some(moved);
  const all = bars.flatMap((bar, i) =>
    outOnly ? [bar.out.baht] : [bar.in.baht, bar.out.baht, nets[i].baht],
  );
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
  const active = bars[at];
  // Where the arrow keys start: the newest bucket with money in it.
  const last = Math.max(0, bars.findLastIndex(moved));
  const plot = "h-60 md:h-72";
  // A label on every n-th bucket only: a bar a day for two months would crowd the axis.
  const every = Math.ceil(bars.length / 12);
  const bar =
    "absolute w-[30%] max-w-5 min-w-[3px] rounded-t-sm transition-[height] duration-(--motion-slow) ease-(--ease-enter)";
  const figure = (name: string, text: string, tone?: "in" | "out") => (
    <span className="flex justify-between gap-4">
      <span className="text-text-secondary">{name}</span>
      <b
        className={cn(
          "font-medium",
          tone === "in" && "text-success",
          tone === "out" && "text-danger",
        )}
      >
        {text}
      </b>
    </span>
  );
  return (
    <div className="@container">
      {/* The side of each bar is named too: green and red alone do not tell them apart. */}
      <div className="mb-3 flex flex-wrap gap-x-4.5 gap-y-1 text-caption text-text-secondary">
        {!outOnly && (
          <span className="inline-flex items-center gap-1.5">
            <i className="size-2.5 rounded-[3px] bg-success" />
            เงินเข้า (แท่งซ้าย)
          </span>
        )}
        <span className="inline-flex items-center gap-1.5">
          <i className="size-2.5 rounded-[3px] bg-danger" />
          {outOnly ? "เงินออก" : "เงินออก (แท่งขวา)"}
        </span>
        {!outOnly && (
          <span className="inline-flex items-center gap-1.5">
            <i className="h-0.5 w-4.5 rounded-full bg-text-primary" />
            สุทธิ (เส้น)
          </span>
        )}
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
            {bars.map((flow, i) => (
              <div key={i} className="relative flex-1">
                {!outOnly && flow.in.isPositive() && (
                  <i
                    className={cn(bar, "right-1/2 mr-px bg-success")}
                    style={{
                      bottom: `${y(0)}%`,
                      height: `${y(flow.in.baht) - y(0)}%`,
                    }}
                  />
                )}
                {flow.out.isPositive() && (
                  <i
                    className={cn(
                      bar,
                      "bg-danger",
                      outOnly ? "left-1/2 -translate-x-1/2" : "left-1/2 ml-px",
                    )}
                    style={{
                      bottom: `${y(0)}%`,
                      height: `${y(flow.out.baht) - y(0)}%`,
                    }}
                  />
                )}
              </div>
            ))}
          </div>
          {empty ? (
            <p className="absolute inset-0 m-0 grid place-items-center text-body-sm text-text-secondary">
              {outOnly
                ? "ยังไม่มีเงินออกในช่วงนี้"
                : "ยังไม่มีเงินเข้า–ออกในช่วงนี้"}
            </p>
          ) : outOnly ? null : (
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
                  points={nets
                    .map((net, i) => `${x(i)},${100 - y(net.baht)}`)
                    .join(" ")}
                />
              </svg>
              {nets.map((net, i) => (
                <i
                  key={i}
                  className="pointer-events-none absolute size-2.5 -translate-x-1/2 translate-y-1/2 rounded-full bg-text-primary ring-2 ring-surface"
                  style={{ left: `${x(i)}%`, bottom: `${y(net.baht)}%` }}
                />
              ))}
            </>
          )}
          {active && (
            <div
              role="status"
              className="pointer-events-none absolute top-0 z-10 grid w-52 gap-0.5 rounded-md border border-border bg-surface px-3 py-2.5 text-caption shadow-md"
              style={{
                // Beside the bucket, on the side with more room, and never past the plot.
                left: `clamp(0px, calc(${x(at)}% ${
                  at < bars.length / 2
                    ? `+ ${50 / bars.length}% + 8px`
                    : `- ${50 / bars.length}% - 8px - 13rem`
                }), calc(100% - 13rem))`,
              }}
            >
              <b className="mb-1 text-body-sm font-semibold">{active.title}</b>
              {!outOnly &&
                figure("เงินเข้า", signed(active.in), netTone(active.in))}
              {figure(
                "เงินออก",
                active.out.negate().format(),
                netTone(active.out.negate()),
              )}
              {!outOnly && figure("สุทธิ", signed(nets[at]), netTone(nets[at]))}
            </div>
          )}
        </div>
        <div aria-hidden className="col-start-2 mt-1.5 flex">
          {bars.map((flow, i) => (
            <span
              key={i}
              className="flex min-w-0 flex-1 justify-center text-caption whitespace-nowrap text-text-secondary"
            >
              {i % every ? "" : flow.label}
            </span>
          ))}
        </div>
      </div>
      <ChartTable>
        <thead>
          <tr>
            <th className={th}>เดือน</th>
            {(outOnly ? ["เงินออก"] : ["เงินเข้า", "เงินออก", "สุทธิ"]).map(
              (name) => (
                <th key={name} className={cn(th, "text-right")}>
                  {name}
                </th>
              ),
            )}
          </tr>
        </thead>
        <tbody>
          {months.map((flow, i) => (
            <tr key={i}>
              <td className={td}>{flow.title}</td>
              {!outOnly && <Num tone={netTone(flow.in)}>{signed(flow.in)}</Num>}
              <Num tone={netTone(flow.out.negate())}>
                {flow.out.negate().format()}
              </Num>
              {!outOnly && (
                <Num tone={netTone(flow.in.minus(flow.out))}>
                  {signed(flow.in.minus(flow.out))}
                </Num>
              )}
            </tr>
          ))}
        </tbody>
      </ChartTable>
    </div>
  );
}
