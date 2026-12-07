import type { ReactNode } from "react";
import { Stat } from "@/components/atoms/Stat";
import { baht } from "@/lib/format";

/** Below zero as `baht()` prints it (with its minus), so the colour and the sign always agree. */
export const isNegative = (x: number) => x <= -0.005;
/** A balance (ยอดยกมา, เงินคงเหลือ): red with its minus below zero, else blue; never a "+". */
export const balanceBaht = (x: number) => (
  <span className={isNegative(x) ? "text-danger" : "text-accent"}>
    {baht(x)}
  </span>
);
/** Money in or out, under a label that already says which: no sign, green in and red out, zero included. */
export const flowBaht = (x: number, way: "in" | "out") => (
  <span className={way === "in" ? "text-success" : "text-danger"}>
    {baht(x)}
  </span>
);
/** A figure still open: amber while there is any, blue at zero (no money figure is black). */
const openBaht = (x: number) => (
  <span className={Math.round(x) > 0 ? "text-warning" : "text-accent"}>
    {baht(x)}
  </span>
);

type Figure = { amount: number; note: ReactNode };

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
  carried: number;
  received: Figure;
  paid: Figure;
  /** `value` replaces the figure when it is not known (ยังไม่ได้จด). */
  toReceive: Figure & { value?: ReactNode };
  toPay: Figure;
}) {
  const head = "m-0 mb-3 text-label text-text-secondary";
  const left = carried + received.amount - paid.amount;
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
            value={balanceBaht(carried)}
            note={`เงินคงเหลือรวมทุกเดือนก่อน ${period}`}
          />
          <Stat
            label="เงินเข้า"
            value={flowBaht(received.amount, "in")}
            note={received.note}
          />
          <Stat
            label="เงินออก"
            value={flowBaht(paid.amount, "out")}
            note={paid.note}
          />
          <Stat
            label="เงินคงเหลือ"
            value={balanceBaht(left)}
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
