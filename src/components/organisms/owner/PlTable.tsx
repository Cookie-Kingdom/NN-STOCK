import type { ComponentProps, ReactNode } from "react";
import { ChevronDown, Table2 } from "lucide-react";
import { PaginatedTable } from "@/components/molecules/PaginatedTable";
import { Caption } from "@/components/atoms/Text";
import { DayCard } from "@/components/molecules/DayCard";
import { grid, td, th } from "@/components/organisms/shared/tableCell";
import { periodName, shiftKey } from "@/lib/period";
import {
  capexCategory,
  missingText,
  monthPl,
  payCategories,
  rentCategory,
  type Database,
} from "@/lib/store";
import { Money } from "@/lib/units";
import { cn } from "@/lib/utils";

const tones = {
  in: "text-success",
  out: "text-danger",
  net: "text-accent",
  warning: "bg-warning-subtle text-warning",
  ok: "bg-success-subtle text-success",
};

/** A right-aligned figure cell. `in` / `out` / `net` colour the figure (money in, money out,
 *  a balance not below zero);
 *  `warning` / `ok` fill the cell (not jotted or not paid yet, paid in full). */
export function Num({
  tone,
  className,
  ...props
}: ComponentProps<"td"> & { tone?: keyof typeof tones }) {
  return (
    <td
      data-tone={tone}
      className={cn(
        td,
        "text-right font-medium whitespace-nowrap tabular-nums",
        tone && tones[tone],
        className,
      )}
      {...props}
    />
  );
}

/** A card with a title, a muted note beside it and a figure table under them. */
export function FigureCard({
  title,
  note,
  children,
}: {
  title: string;
  note?: ReactNode;
  children: ReactNode;
}) {
  return (
    <DayCard
      aria-label={title}
      title={title}
      aside={note && <Caption>{note}</Caption>}
    >
      {children}
    </DayCard>
  );
}
export const FigureTable = ({
  paginate = false,
  ...props
}: ComponentProps<"table"> & { paginate?: boolean }) => (
  <PaginatedTable paginate={paginate}>
    <table className={grid} {...props} />
  </PaginatedTable>
);

/** The table under a chart, shut until its button is pressed: a figure per month, whatever
 *  step the bars are drawn at. The button is boxed as a secondary button so it is seen. */
export const ChartTable = ({ children }: { children: ReactNode }) => (
  <details className="group mt-3">
    <summary className="inline-flex min-h-9 cursor-pointer list-none items-center gap-2 rounded-md border border-accent/25 bg-accent-subtle px-3 text-body-sm font-medium text-accent outline-focus-ring hover:bg-accent/15 focus-visible:outline-2 pointer-coarse:min-h-11 [&::-webkit-details-marker]:hidden">
      <Table2 size={16} aria-hidden />
      <span className="group-open:hidden">ดูเป็นตารางรายเดือน</span>
      <span className="hidden group-open:inline">ซ่อนตาราง</span>
      <ChevronDown
        size={16}
        aria-hidden
        className="transition-transform group-open:rotate-180"
      />
    </summary>
    {/* On a phone the table meets the panel's edges and its cells close up, its figures step down to the caption size and its heads may wrap, so the last column fits. */}
    <div className="-mx-5 mt-2 max-md:-mx-4 max-md:[&_td]:px-1.5! max-md:[&_td]:text-caption! max-md:[&_th]:px-1.5! max-md:[&_th]:whitespace-normal!">
      <FigureTable>{children}</FigureTable>
    </div>
  </details>
);

export const percent = (x: number) =>
  `${x.toLocaleString("th-TH", { maximumFractionDigits: Math.abs(x) < 10 ? 1 : 0 })}%`;
/** `part` of `whole` as a percentage; nothing when there is no whole. */
export const share = (part: Money, whole: Money) =>
  whole.isZero() ? "" : percent((part.baht / whole.baht) * 100);

/** Green in, red out, a dash for nothing. */
const MoneyCell = ({ x }: { x: Money }) => (
  <Num tone={x.isPositive() ? "in" : x.isNegative() ? "out" : undefined}>
    {x.isZero() ? "—" : x.format()}
  </Num>
);

/** The month (or the year: `month` is then `YYYY`) and the one before it, side by side
 *  (V2-CAL-02). `full` (the Owner): sales (the receipts, already after the channels' GP),
 *  other income when either period has some, every category, the operating profit, then
 *  อุปกรณ์/ลงทุน on its own line; each line also as a share of the period's whole revenue
 *  (sales and other income). With `project`, only that project's other income counts, as on
 *  its Overview. Without `full`: the categories only and what they add up to. ค่าเช่า/น้ำไฟ with nothing jotted
 *  in the month is yellow (V2-PAY-04). */
export function PlTable({
  db,
  month,
  full = false,
  project,
}: {
  db: Database;
  month: string;
  full?: boolean;
  project?: string;
}) {
  const months = [month, shiftKey(month, -1)];
  const span = month.length === 4 ? "ปี" : "เดือน";
  const [a, b] = months.map((m) => monthPl(db, m, project));
  const names = Object.fromEntries(
    payCategories(db.config).map((c) => [c.id, c.name]),
  );
  // Also a category that Settings no longer lists but a payment still carries.
  const ids = [
    ...new Set([...Object.keys(a.byCategory), ...Object.keys(b.byCategory)]),
  ].filter((id) => id !== capexCategory);
  const of = (pl: typeof a, id: string) => pl.byCategory[id] ?? Money.zero;
  const paid = (pl: typeof a) => Money.sum(ids.map((id) => of(pl, id)));
  /* This period's line as a share of this period's revenue, signed like the figure beside it.
   * `full` only: the categories alone are listed without the revenue.
   * Hidden on a phone, as the secondary columns of the other figure tables are. */
  const ofIncome = (x: Money) =>
    full && (
      <Num className="max-md:hidden">
        {x.isZero() || a.income.isZero()
          ? "—"
          : `${x.isNegative() ? "−" : ""}${share(x.isNegative() ? x.negate() : x, a.income)}`}
      </Num>
    );
  const line = (name: string, x: Money, y: Money, total = false) => (
    <tr key={name} className={cn(total && "bg-surface-sunken font-semibold")}>
      <td className={td}>{name}</td>
      <MoneyCell x={x} />
      {ofIncome(x)}
      <MoneyCell x={y} />
    </tr>
  );
  return (
    <FigureCard
      title={full ? `P&L ราย${span}` : "ยอดจ่ายแยกหมวด"}
      note={
        full
          ? `ยอดตาม${span}ที่จ่ายเงิน เป็นตัวเลขประมาณสำหรับบริหาร ไม่ใช่งบสำหรับยื่นภาษี`
          : `ยอดตาม${span}ที่จ่ายเงิน`
      }
    >
      <FigureTable>
        <thead>
          <tr>
            <th className={th}>รายการ</th>
            {months.map((m, i) => [
              <th key={m} className={cn(th, "text-right")}>
                {periodName(m)}
              </th>,
              full && !i && (
                <th key="share" className={cn(th, "text-right max-md:hidden")}>
                  % ของรายได้รวม
                </th>
              ),
            ])}
          </tr>
        </thead>
        <tbody>
          {full && line("ยอดขาย", a.sales, b.sales)}
          {full &&
            !(a.otherIncome.isZero() && b.otherIncome.isZero()) &&
            line("รายได้อื่น", a.otherIncome, b.otherIncome)}
          {ids.map((id) =>
            id === rentCategory && of(a, id).isZero() ? (
              <tr key={id}>
                <td className={td}>{names[id] ?? id}</td>
                <Num tone="warning">{missingText}</Num>
                {ofIncome(Money.zero)}
                <MoneyCell x={of(b, id).negate()} />
              </tr>
            ) : (
              line(names[id] ?? id, of(a, id).negate(), of(b, id).negate())
            ),
          )}
          {full
            ? line("กำไรจากการดำเนินงาน", a.profit, b.profit, true)
            : line("รวมยอดจ่าย", paid(a).negate(), paid(b).negate(), true)}
          {line(
            `${names[capexCategory] ?? capexCategory} (ไม่รวมในยอดข้างบน)`,
            a.capex.negate(),
            b.capex.negate(),
          )}
        </tbody>
      </FigureTable>
    </FigureCard>
  );
}

export const figureGrid =
  "grid grid-cols-[repeat(auto-fit,minmax(190px,1fr))] gap-4 max-md:grid-cols-2 max-md:gap-3";
export const cardGrid =
  "grid items-start gap-4 xl:grid-cols-[repeat(auto-fit,minmax(360px,1fr))]";
