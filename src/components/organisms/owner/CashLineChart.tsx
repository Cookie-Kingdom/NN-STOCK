"use client";

import { baht, qty } from "@/lib/format";
import { cn } from "@/lib/utils";
import { isNegative } from "./MoneySummary";
import { niceStep } from "./RevenueChart";
import { useChartPointer } from "./useChartPointer";

export type CashPoint = { label: string; title: string; value: number };

/** A balance day by day as one line (below zero when the money ran out), its last point
 *  labelled with its figure. Pointing at, tapping or dragging across a day, or the arrow keys
 *  while the chart has focus, shows that day's balance (`useChartPointer`). */
export function CashLineChart({
  label,
  points,
}: {
  /** What the chart shows, for a screen reader. */
  label: string;
  points: CashPoint[];
}) {
  const { at, setAt, plotRef, plotProps } = useChartPointer(points.length);
  const values = points.map((p) => p.value);
  const high = Math.max(100, ...values);
  const low = Math.min(0, ...values);
  const step = niceStep(high - low);
  const top = Math.ceil(high / step) * step;
  const bottom = Math.floor(low / step) * step;
  const y = (value: number) => ((value - bottom) / (top - bottom)) * 100;
  const x = (index: number) => ((index + 0.5) / points.length) * 100;
  const lines = Array.from(
    { length: Math.round((top - bottom) / step) + 1 },
    (_, i) => bottom + i * step,
  );
  const line = points.map((p, i) => `${x(i)},${100 - y(p.value)}`).join(" ");
  const end = points.length - 1;
  const active = points[at];
  // About six dates under the axis, the last one always.
  const every = Math.max(1, Math.ceil(points.length / 6));
  const plot = "h-52 md:h-60";
  return (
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
        setAt(at < 0 ? end : Math.max(0, Math.min(end, at + by)));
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
            style={{ bottom: `${y(value)}%` }}
          />
        ))}
        {active && (
          <i
            className="absolute inset-y-0 border-l border-dashed border-border-strong"
            style={{ left: `${x(at)}%` }}
          />
        )}
        {points.length > 0 && (
          <svg
            aria-hidden
            className="pointer-events-none absolute inset-0 size-full overflow-visible"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
          >
            <polygon
              className="fill-series-1 opacity-10"
              points={`${x(0)},${100 - y(0)} ${line} ${x(end)},${100 - y(0)}`}
            />
            <polyline
              className="fill-none stroke-series-1"
              strokeWidth={2}
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
              points={line}
            />
          </svg>
        )}
        {[end, ...(active && at !== end ? [at] : [])].map(
          (i) =>
            points[i] && (
              <i
                key={i}
                className="pointer-events-none absolute size-2.5 -translate-x-1/2 translate-y-1/2 rounded-full bg-series-1 ring-2 ring-surface"
                style={{ left: `${x(i)}%`, bottom: `${y(points[i].value)}%` }}
              />
            ),
        )}
        {points[end] && !active && (
          <b
            className={cn(
              "pointer-events-none absolute right-0 mb-2 text-caption font-semibold whitespace-nowrap tabular-nums",
              isNegative(points[end].value) ? "text-danger" : "text-accent",
            )}
            style={{ bottom: `${y(points[end].value)}%` }}
          >
            {baht(points[end].value)}
          </b>
        )}
        {active && (
          <div
            role="status"
            className="pointer-events-none absolute top-0 z-10 grid w-48 gap-0.5 rounded-md border border-border bg-surface px-3 py-2.5 text-caption shadow-md"
            style={{
              left: `clamp(0px, calc(${x(at)}% ${
                at < points.length / 2 ? "+ 8px" : "- 8px - 12rem"
              }), calc(100% - 12rem))`,
            }}
          >
            <b className="mb-1 text-body-sm font-semibold">{active.title}</b>
            <span className="flex justify-between gap-4">
              <span className="text-text-secondary">เงินในบัญชี</span>
              <b
                className={cn(
                  "font-medium",
                  isNegative(active.value) ? "text-danger" : "text-accent",
                )}
              >
                {baht(active.value)}
              </b>
            </span>
          </div>
        )}
      </div>
      <div aria-hidden className="relative col-start-2 mt-1.5 h-4.5">
        {points.map(
          (p, i) =>
            (i === end || (i % every === 0 && end - i >= every * 0.6)) && (
              <span
                key={i}
                className={cn(
                  "absolute text-caption whitespace-nowrap text-text-secondary",
                  i === end ? "-translate-x-full" : "-translate-x-1/2",
                )}
                style={{ left: `${x(i)}%` }}
              >
                {p.label}
              </span>
            ),
        )}
      </div>
    </div>
  );
}
