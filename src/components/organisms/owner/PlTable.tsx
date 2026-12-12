import type { ComponentProps, ReactNode } from "react";
import { ChevronDown, Table2 } from "lucide-react";
import { PaginatedTable } from "@/components/molecules/PaginatedTable";
import { Caption } from "@/components/atoms/Text";
import { DayCard } from "@/components/molecules/DayCard";
import { grid, td, th } from "@/components/organisms/shared/tableCell";
import { baht } from "@/lib/format";
import { periodName, shiftKey } from "@/lib/period";
import {
  assetType,
  capexCategory,
  expenseTypeOf,
  expenseTypes,
  incomeTypes,
  missingText,
  monthPl,
  type Database,
} from "@/lib/store";
import { cn } from "@/lib/utils";

const tones = {
  in: "text-success",
  out: "text-danger",
  /** A balance or net at or above zero. */
  net: "text-accent",
  warning: "bg-warning-subtle text-warning",
  ok: "bg-success-subtle text-success",
};

/** A right-aligned figure cell. `in` / `out` colour the figure (money in, money out), `net` a balance not below zero;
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
    <div className="-mx-5 mt-2 max-md:-mx-2.5">
      <FigureTable>{children}</FigureTable>
    </div>
  </details>
);

/** The expense type of the monthly bills (rent, utilities): yellow while the period has none. */
const monthlyType = expenseTypeOf("rent");
/** True while a period's `monthPl(...).byCategory` holds nothing of ค่าใช้จ่ายรายเดือน. */
export const monthlyExpenseMissing = (byCategory: Record<string, number>) =>
  !Object.entries(byCategory).reduce(
    (sum, [id, x]) => (expenseTypeOf(id) === monthlyType ? sum + x : sum),
    0,
  );

export const percent = (x: number) =>
  `${x.toLocaleString("th-TH", { maximumFractionDigits: Math.abs(x) < 10 ? 1 : 0 })}%`;
/** `part` of `whole` as a percentage; nothing when there is no whole. */
export const share = (part: number, whole: number) =>
  whole ? percent((part / whole) * 100) : "";

/** Green in, red out, a dash for nothing; a `net` line (profit) is blue, red below zero. */
const Money = ({ x, net = false }: { x: number; net?: boolean }) => (
  <Num tone={x > 0 ? (net ? "net" : "in") : x < 0 ? "out" : undefined}>
    {x ? baht(x) : "—"}
  </Num>
);

/** The month (or the year: `month` is then `YYYY`) and the one before it, side by side
 *  (V2-CAL-02), by the ประเภท of the income and expense forms. `full` (the Owner): รายรับ
 *  (ยอดขาย, already after the channels' GP; อื่นๆ when either period has some) and
 *  its subtotal, รายจ่าย by type and its subtotal, the operating profit, then สินทรัพย์ on its
 *  own line; each line also as a share of the period's whole revenue. With `project`, only that
 *  project's income and expenses count, as on its Overview. Without `full`: the types, what
 *  they add up to, then สินทรัพย์. A type with nothing in either period is not listed, except
 *  ค่าใช้จ่ายรายเดือน, yellow while the period has none (V2-PAY-04). */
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
  // Each line is a ประเภท of the expense form: an old pay category is folded into its nearest one.
  const byType = (pl: typeof a) => {
    const out: Record<string, number> = {};
    for (const [id, x] of Object.entries(pl.byCategory))
      if (id !== capexCategory)
        out[expenseTypeOf(id)] = (out[expenseTypeOf(id)] ?? 0) + x;
    return out;
  };
  const [ta, tb] = [byType(a), byType(b)];
  const missing = monthlyExpenseMissing(a.byCategory);
  const types = expenseTypes.filter(
    (t) => t !== assetType && (t === monthlyType || ta[t] || tb[t]),
  );
  /* This period's line as a share of this period's revenue, signed like the figure beside it.
   * `full` only: the categories alone are listed without the revenue.
   * Hidden on a phone, as the secondary columns of the other figure tables are. */
  const ofIncome = (x: number) =>
    full && (
      <Num className="max-md:hidden">
        {x && a.income
          ? `${x < 0 ? "−" : ""}${share(Math.abs(x), a.income)}`
          : "—"}
      </Num>
    );
  /** `subtotal` sums a group; `total` closes the table, on the sunken fill (`net`: the profit). */
  const line = (
    name: string,
    x: number,
    y: number,
    kind?: "subtotal" | "total" | "net",
    // An income type and an expense type may share a name (อื่นๆ).
    key = name,
  ) => (
    <tr
      key={key}
      className={cn(
        kind && "font-semibold",
        (kind === "total" || kind === "net") && "bg-surface-sunken",
      )}
    >
      <td className={td}>
        {name}
        {(kind === "net" || kind === "total") && missing && (
          <Caption className="block text-warning">
            ยังไม่รวมค่าใช้จ่ายรายเดือน
          </Caption>
        )}
      </td>
      <Money x={x} net={kind === "net"} />
      {ofIncome(x)}
      <Money x={y} net={kind === "net"} />
    </tr>
  );
  const heading = (name: string) => (
    <tr key={name}>
      <th
        scope="rowgroup"
        colSpan={full ? 4 : 3}
        className={cn(
          td,
          "bg-surface-head py-2 text-left text-caption font-semibold text-text-secondary",
        )}
      >
        {name}
      </th>
    </tr>
  );
  return (
    <FigureCard
      title={full ? `กำไรขาดทุนตามเงินรับจ่าย ราย${span}` : "ยอดจ่ายแยกประเภท"}
      note={
        full
          ? `ยอดตาม${span}ที่จ่ายเงิน เป็นตัวเลขประมาณสำหรับบริหาร ไม่ใช่งบสำหรับยื่นภาษี`
          : `ยอดตาม${span}ที่จ่ายเงิน`
      }
    >
      <FigureTable>
        <thead>
          <tr>
            <th className={th}>ประเภท</th>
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
          {full && [
            heading("รายรับ"),
            line(incomeTypes.sales, a.sales, b.sales),
            (a.otherIncome || b.otherIncome) !== 0 &&
              line(
                incomeTypes.other,
                a.otherIncome,
                b.otherIncome,
                undefined,
                "income-other",
              ),
            line("รวมรายรับ", a.income, b.income, "subtotal"),
            heading("รายจ่าย"),
          ]}
          {types.map((t) =>
            t === monthlyType && missing ? (
              <tr key={t}>
                <td className={td}>{t}</td>
                <Num tone="warning">{missingText}</Num>
                {ofIncome(0)}
                <Money x={-(tb[t] ?? 0)} />
              </tr>
            ) : (
              line(t, -(ta[t] ?? 0), -(tb[t] ?? 0))
            ),
          )}
          {full
            ? [
                line("รวมรายจ่าย", -a.opex, -b.opex, "subtotal"),
                line("กำไรจากการดำเนินงาน", a.profit, b.profit, "net"),
              ]
            : line("รวมยอดจ่าย", -a.opex, -b.opex, "total")}
          {line(`${assetType} (ไม่รวมในยอดข้างบน)`, -a.capex, -b.capex)}
        </tbody>
      </FigureTable>
    </FigureCard>
  );
}

export const figureGrid =
  "grid grid-cols-[repeat(auto-fit,minmax(190px,1fr))] gap-4 max-md:grid-cols-2 max-md:gap-3";
export const cardGrid =
  "grid grid-cols-[repeat(auto-fit,minmax(min(100%,360px),1fr))] items-start gap-4";
