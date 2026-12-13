"use client";

import { Caption } from "@/components/atoms/Text";
import { EmptyState } from "@/components/molecules/EmptyState";
import { baht } from "@/lib/format";
import type { profitWaterfall } from "@/lib/store";
import { cn } from "@/lib/utils";
import { balanceBaht, flowBaht } from "./MoneySummary";
import { share } from "./PlTable";

type Waterfall = ReturnType<typeof profitWaterfall>;
type StepKey = Waterfall["steps"][number]["key"] | "other";
type Step = {
  key: StepKey;
  label: string;
  value: number;
  /** total: from zero; neg: taken off the level before it; pos: added to it. */
  type: "total" | "neg" | "pos";
};

/** What a step is called in full and its colour: the totals in the dark tone (net profit in
 *  the profit slot, red below zero), the GP and the cost in the greys of `TopProducts`, other
 *  income in green. */
const looks: Record<StepKey, { full: string; tone: string }> = {
  gross: { full: "ยอดขาย", tone: "bg-text-secondary" },
  gp: { full: "GP / ส่วนแบ่งช่องทาง", tone: "bg-series-neutral-subtle" },
  cogs: { full: "ต้นทุนขายตามสูตร", tone: "bg-series-neutral" },
  grossProfit: { full: "กำไรขั้นต้น", tone: "bg-text-secondary" },
  other: { full: "รายได้อื่นที่ได้รับ", tone: "bg-success/70" },
  opex: {
    full: "ค่าเช่า ค่าแรง ค่าเสื่อม ของเสีย ฯลฯ",
    tone: "bg-series-neutral",
  },
  net: { full: "กำไรสุทธิ", tone: "bg-series-6" },
};

/** ยอดขายเหลือเป็นกำไรเท่าไร (mockup `waterfall`): `profitWaterfall`'s steps as columns, a
 *  total from zero and a deduction hanging from the level before it, each with its figure
 *  above and its share of the sales under its name (all visible: no pointer needed). With
 *  the expenses, a non-zero `otherIncome` (`plStatement`) is a step of its own before them,
 *  so the net is the statement's (กำไรสุทธิเดือนนี้). */
export function ProfitWaterfall({
  data,
  otherIncome = 0,
}: {
  data: Waterfall;
  otherIncome?: number;
}) {
  if (!data.gross)
    return (
      <EmptyState
        compact
        text="ยังไม่มียอดขายในช่วงนี้"
        className="m-0 px-5 py-4"
      />
    );
  const other = data.opex !== null && otherIncome ? otherIncome : 0;
  const steps: Step[] = data.steps.flatMap((s): Step[] =>
    s.key === "opex" && other
      ? [{ key: "other", label: "รายได้อื่น", value: other, type: "pos" }, s]
      : s.key === "net"
        ? [{ ...s, value: s.value + other }]
        : [s],
  );
  // A total stands from zero; a deduction hangs from the level the step before it left.
  const bars = steps.reduce<(Step & { from: number; to: number })[]>(
    (done, s) => {
      const level = done.at(-1)?.to ?? 0;
      return [
        ...done,
        s.type === "total"
          ? { ...s, from: 0, to: s.value }
          : {
              ...s,
              from: level,
              to: level + (s.type === "pos" ? s.value : -s.value),
            },
      ];
    },
    [],
  );
  const lo = Math.min(0, ...bars.flatMap((b) => [b.from, b.to]));
  const hi = Math.max(1, ...bars.flatMap((b) => [b.from, b.to]));
  const y = (x: number) => ((x - lo) / (hi - lo)) * 100;
  return (
    <div className="px-5 py-4 max-md:px-4">
      <ol
        aria-label="ยอดขายเหลือเป็นกำไรเท่าไร"
        className="m-0 grid list-none gap-1 p-0"
        style={{
          gridTemplateColumns: `repeat(${bars.length}, minmax(0, 1fr))`,
        }}
      >
        {bars.map((b) => {
          const tone =
            b.type === "total" && b.value < 0 ? "bg-danger" : looks[b.key].tone;
          return (
            <li key={b.key} className="flex min-w-0 flex-col">
              <div className="relative h-44 md:h-52">
                <i
                  aria-hidden
                  className={cn(
                    "absolute left-1/2 w-[64%] max-w-13 min-w-1.5 -translate-x-1/2 rounded-sm",
                    tone,
                  )}
                  style={{
                    bottom: `${y(Math.min(b.from, b.to))}%`,
                    height: `max(1px, ${y(Math.max(b.from, b.to)) - y(Math.min(b.from, b.to))}%)`,
                  }}
                />
                <span
                  className="absolute inset-x-0 text-center text-caption font-medium whitespace-nowrap tabular-nums"
                  style={{
                    bottom: `calc(${y(Math.max(b.from, b.to))}% + 4px)`,
                  }}
                >
                  {b.type === "total" ? (
                    balanceBaht(b.value)
                  ) : b.type === "pos" ? (
                    flowBaht(b.value, "in")
                  ) : (
                    <span className="text-danger">{baht(-b.value)}</span>
                  )}
                </span>
              </div>
              <span
                className="mt-1.5 border-t border-border-strong pt-1.5 text-center text-caption"
                title={looks[b.key].full}
              >
                {b.label}
              </span>
              {b.key !== "gross" && (
                <Caption className="text-center">
                  {share(Math.abs(b.value), data.gross)}
                </Caption>
              )}
            </li>
          );
        })}
      </ol>
      <Caption className="mt-3 block">
        % = สัดส่วนของยอดขาย
        {!data.cogsComplete && " · ต้นทุนขายยังไม่ครบ บางรายการยังไม่มีต้นทุน"}
      </Caption>
    </div>
  );
}
