import type { ReactNode } from "react";
import { Badge } from "@/components/atoms/Badge";
import { Stat } from "@/components/atoms/Stat";
import { Money } from "@/lib/units";
import { cn } from "@/lib/utils";

/** A balance (ยอดยกมา, เงินคงเหลือ): a minus below zero, never a plus; red below zero, blue
 *  otherwise. */
export const balanceBaht = (x: Money) => (
  <span
    className={cn(
      "whitespace-nowrap",
      x.isNegative() ? "text-danger" : "text-accent",
    )}
  >
    {x.format()}
  </span>
);
/** Money under a label that already says เงินเข้า or เงินออก: no sign, green in, red out. */
export const flowBaht = (x: Money, way: "in" | "out") => (
  <span
    className={cn(
      "whitespace-nowrap",
      way === "in" ? "text-success" : "text-danger",
    )}
  >
    {x.format()}
  </span>
);
/** A figure still open: amber while there is any. */
const openBaht = (x: Money) => (
  <span className={cn(x.isPositive() && "text-warning")}>{x.format()}</span>
);

/** `note`: a trend under the figure, nothing that explains it. */
type Figure = { amount: Money; note?: ReactNode };

/** The money cards of Overview, Accounting and Finance, worded the same on each: what was left
 *  before the period (ยอดยกมา), what came in and went out in it, and what is left of the three
 *  (เงินคงเหลือ = ยอดยกมา + เงินเข้า − เงินออก); then what is still to pay as of today, with
 *  how many items wait. Without `received` (a Manager's, who is not shown money in) only the
 *  money out and what is still to pay. Each page works out its own figures. The groups are
 *  sections, not divs: a test finds a figure as the div holding its label. */
export function MoneySummary({
  period,
  carried,
  received,
  paid,
  toPay,
}: {
  /** The period the first four cards count, as a name: "พ.ย. 2569". */
  period: string;
  carried?: Money;
  received?: Figure;
  paid: Figure;
  /** `count`: the items still to pay, shown as a pill while there are any. */
  toPay: { amount: Money; count: number };
}) {
  const head = "m-0 mb-3 text-label text-text-secondary";
  return (
    // Five equal columns with money in: four cards of the period, one still to pay.
    <section
      className={cn(
        "grid gap-x-4 gap-y-5",
        received ? "xl:grid-cols-5" : "xl:grid-cols-2",
      )}
    >
      <section
        aria-label="สรุปเงินของช่วงนี้"
        className={cn("flex flex-col", received && "xl:col-span-4")}
      >
        <h3 className={head}>{period}</h3>
        <section
          className={cn(
            "grid flex-1 auto-rows-fr gap-3 md:gap-4",
            received && "grid-cols-2 lg:grid-cols-4",
          )}
        >
          {carried && <Stat label="ยอดยกมา" value={balanceBaht(carried)} />}
          {received && (
            <Stat
              label="เงินเข้า"
              value={flowBaht(received.amount, "in")}
              note={received.note}
            />
          )}
          <Stat
            label="เงินออก"
            value={flowBaht(paid.amount, "out")}
            note={paid.note}
          />
          {carried && received && (
            <Stat
              label="เงินคงเหลือ"
              value={balanceBaht(
                carried.plus(received.amount).minus(paid.amount),
              )}
            />
          )}
        </section>
      </section>
      <section aria-label="ยอดที่ยังค้าง" className="flex flex-col">
        <h3 className={head}>ยังค้างอยู่ ณ วันนี้</h3>
        {/* Below xl the card keeps the width of one card above it. */}
        <section
          className={cn(
            "grid flex-1 auto-rows-fr gap-3 md:gap-4",
            received && "grid-cols-2 lg:grid-cols-4 xl:grid-cols-1",
          )}
        >
          <Stat
            label="ยังไม่ได้จ่าย"
            value={openBaht(toPay.amount)}
            note={
              toPay.count > 0 && (
                <Badge tone="warning">รอจ่าย {toPay.count} รายการ</Badge>
              )
            }
          />
        </section>
      </section>
    </section>
  );
}
