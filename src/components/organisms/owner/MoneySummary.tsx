import type { ReactNode } from "react";
import { Stat } from "@/components/atoms/Stat";
import { Money } from "@/lib/units";
import { cn } from "@/lib/utils";

/** Money with its sign and tone: green and "+" in, red and "−" out, a plain zero. */
export const signedBaht = (x: Money) =>
  x.isPositive() ? (
    <span className="text-success">+{x.format()}</span>
  ) : x.isNegative() ? (
    <span className="text-danger">{x.format()}</span>
  ) : (
    x.format()
  );
/** Money out, red and with its minus; nothing out is a plain zero. */
export const outBaht = (x: Money) =>
  x.isZero() ? (
    x.format()
  ) : (
    <span className="text-danger">{x.negate().format()}</span>
  );
/** A figure still open: amber while there is any. */
const openBaht = (x: Money) => (
  <span className={cn(x.isPositive() && "text-warning")}>{x.format()}</span>
);

type Figure = { amount: Money; note: ReactNode };

/** The money cards of Accounting and Finance, worded the same on both: what was left before
 *  the period (ยอดยกมา), what came in and went out in it, and what is left of the three
 *  (เงินคงเหลือ = ยอดยกมา + เงินเข้า − เงินออก); then what is still to come in and to pay,
 *  as of today. Each page works out its own figures and notes. The groups are sections,
 *  not divs: a test finds a figure as the div holding its label. */
export function MoneySummary({
  period,
  carried,
  received,
  paid,
  toReceive,
  toPay,
}: {
  /** The period the first four cards count, as a name: "พ.ย. 2569". */
  period: string;
  carried: Money;
  received: Figure;
  paid: Figure;
  /** `value` replaces the figure when it is not known (ยังไม่ได้จด). */
  toReceive: Figure & { value?: ReactNode };
  toPay: Figure;
}) {
  const head = "m-0 mb-3 text-label text-text-secondary";
  const left = carried.plus(received.amount).minus(paid.amount);
  return (
    <section className="grid gap-x-4 gap-y-5 xl:grid-cols-6">
      <section
        aria-label="สรุปเงินของช่วงนี้"
        className="flex flex-col xl:col-span-4"
      >
        <h3 className={head}>{period}</h3>
        <section className="grid flex-1 auto-rows-fr grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
          <Stat
            label="ยอดยกมา"
            value={signedBaht(carried)}
            note={`เงินคงเหลือรวมทุกเดือนก่อน ${period}`}
          />
          <Stat
            label="เงินเข้า"
            value={signedBaht(received.amount)}
            note={received.note}
          />
          <Stat label="เงินออก" value={outBaht(paid.amount)} note={paid.note} />
          <Stat
            label="เงินคงเหลือ"
            value={signedBaht(left)}
            note="ยอดยกมา + เงินเข้า − เงินออก"
          />
        </section>
      </section>
      <section
        aria-label="ยอดที่ยังค้าง"
        className="flex flex-col xl:col-span-2"
      >
        <h3 className={head}>ยังค้างอยู่ ณ วันนี้</h3>
        <section className="grid flex-1 auto-rows-fr grid-cols-2 gap-3 md:gap-4">
          <Stat
            label="ยังไม่ได้รับ"
            value={toReceive.value ?? openBaht(toReceive.amount)}
            note={toReceive.note}
          />
          <Stat
            label="ยังไม่ได้จ่าย"
            value={openBaht(toPay.amount)}
            note={toPay.note}
          />
        </section>
      </section>
    </section>
  );
}
