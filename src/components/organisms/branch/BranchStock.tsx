"use client";

import {
  useState,
  type ComponentProps,
  type CSSProperties,
  type ReactNode,
} from "react";
import { Input } from "@/components/atoms/Input";
import { PaginatedTable } from "@/components/molecules/PaginatedTable";
import { Caption, Muted } from "@/components/atoms/Text";
import { DayCard } from "@/components/molecules/DayCard";
import { grid, td, th } from "@/components/organisms/shared/tableCell";
import { useStableColumns } from "@/components/organisms/shared/useStableColumns";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { stockLines } from "@/lib/store";
import type { Quantity } from "@/lib/units";
import { cn } from "@/lib/utils";
import { DailySheet } from "./DailySheet";

const tones = {
  warning: "bg-warning-subtle font-medium text-warning",
  success: "bg-success-subtle font-medium text-success",
  danger: "bg-danger-subtle font-medium text-danger",
};

/** A table cell. `tone` fills it (yellow late, green ready, red below zero) and is
 *  also `data-tone`, for the tests; `right` is a figure. */
export function Cell({
  tone,
  right,
  className,
  ...props
}: ComponentProps<"td"> & { tone?: keyof typeof tones; right?: boolean }) {
  return (
    <td
      data-tone={tone}
      className={cn(
        td,
        right && "text-right font-medium whitespace-nowrap",
        tone && tones[tone],
        className,
      )}
      {...props}
    />
  );
}

/** On a phone, the first column a row shows (the first cell, or the one after a first cell
 *  a `wideOnly` column hides) stays put while the rest scroll sideways under it: opaque as
 *  its row (a toned cell keeps its own fill), and ruled on its right by a shadow, as a
 *  collapsed border does not move with a sticky cell. Literal classes: Tailwind reads them. */
const pinned = [
  "max-md:[&_tr>:is(:first-child:not([class*=':hidden']),[class*=':hidden']:first-child+*)]:sticky",
  "max-md:[&_tr>:is(:first-child:not([class*=':hidden']),[class*=':hidden']:first-child+*)]:left-0",
  "max-md:[&_tr>:is(:first-child:not([class*=':hidden']),[class*=':hidden']:first-child+*)]:z-1",
  "max-md:[&_tr>:is(:first-child:not([class*=':hidden']),[class*=':hidden']:first-child+*)]:shadow-[inset_-1px_0_0_var(--color-border)]",
  "max-md:[&_tbody_tr>td:is(:first-child:not([class*=':hidden']),[class*=':hidden']:first-child+*):not([data-tone])]:bg-surface",
  "max-md:[&_tbody_tr:hover>td:is(:first-child:not([class*=':hidden']),[class*=':hidden']:first-child+*):not([data-tone])]:bg-surface-sunken",
];

/** The last `pinEnd` columns, the row's buttons (จัดสรร, before it แก้ไข): as wide as those, and
 *  from a tablet up at the right edge while the others scroll under them. A phone has no room
 *  beside its pinned name. */
const pinnedEnd = {
  1: [
    "[&_th:last-child]:w-20! [&_:is(td,th):last-child]:px-2",
    "md:[&_tr>:last-child]:sticky md:[&_tr>:last-child]:right-0 md:[&_tr>:last-child]:z-1",
    "md:[&_tr>:last-child]:shadow-[inset_1px_0_0_var(--color-border)]",
    "md:[&_tbody_tr>td:last-child]:bg-surface md:[&_tbody_tr:hover>td:last-child]:bg-surface-sunken",
  ],
  2: [
    "[&_th:nth-last-child(2)]:w-22! pointer-coarse:[&_th:nth-last-child(2)]:w-28! [&_:is(td,th):nth-last-child(2)]:px-2",
    "md:[&_tr>:nth-last-child(2)]:sticky md:[&_tr>:nth-last-child(2)]:right-19 md:[&_tr>:nth-last-child(2)]:z-1",
    "md:[&_tr>:nth-last-child(2)]:shadow-[inset_1px_0_0_var(--color-border)]",
    "md:[&_tbody_tr>td:nth-last-child(2)]:bg-surface md:[&_tbody_tr:hover>td:nth-last-child(2)]:bg-surface-sunken",
  ],
};

/** The column of an item's code, before its name. A phone has no room for it: there the code
 *  is under the name (`ItemCode`). */
export const codeColumn = "รหัส";

/** `--cols` is how many shares the width is cut in: one a column, and some more for the name
 *  (`data-name`; less on a phone, where it is pinned), which takes what the others leave.
 *  `--n` leaves out the code's column, hidden on a phone. */
const equalColumns = [
  "table-fixed [--cols:calc(var(--n)+var(--more))] max-md:[--cols:calc(var(--n)+0.4)]",
  "min-w-[calc(var(--cols)*5.4rem)] pointer-coarse:min-w-[calc(var(--cols)*7.5rem)]",
  "[&_th:not([data-name])]:w-[calc(100%/var(--cols))]",
  "[&_:is(td,th)]:wrap-break-word [&_:is(td,th)]:whitespace-normal",
  // An editable name's floor (`EditCell`) would run past its column.
  "[&_td>span]:min-w-0",
];

/** `columns` named in `right` hold figures; those in `wideOnly` are left out below
 *  md (a phone), their cells hiding themselves the same way
 *  (`max-md:hidden`). */
export function StockTable({
  columns,
  right = [],
  wideOnly = [],
  wrap = [],
  foot,
  paginate = true,
  equal,
  pinEnd,
  children,
}: {
  columns: string[];
  right?: string[];
  wideOnly?: string[];
  /** Columns whose long header may break, so it does not set the column's width. */
  wrap?: string[];
  /** The total row(s), in a `tfoot`. */
  foot?: ReactNode;
  paginate?: boolean;
  /** Every column but the name (somewhat wider) as wide as the others, long text on more
   *  lines. Scrolls sideways once a column would be too narrow to read. */
  equal?: boolean;
  /** How many of the last columns hold the row's buttons, kept in view (`pinnedEnd`). */
  pinEnd?: 1 | 2;
  children: ReactNode;
}) {
  const table = useStableColumns();
  const coded = columns[0] === codeColumn;
  return (
    // No fade at the start edge on a phone: the pinned column sits there, ruled.
    <div
      className={cn(
        "contents max-md:[&_[data-scroll-x][data-more-start]]:[--fade-start:0px]",
        pinEnd && "md:[&_[data-scroll-x][data-more-end]]:[--fade-end:0px]",
      )}
    >
      <PaginatedTable paginate={paginate}>
        <table
          ref={table}
          className={cn(
            grid,
            "tabular-nums",
            pinned,
            pinEnd && pinnedEnd[1],
            pinEnd === 2 && pinnedEnd[2],
            equal && equalColumns,
          )}
          style={
            equal
              ? ({
                  "--n": columns.length - (coded ? 1 : 0),
                  "--more": coded && !pinEnd ? 1.2 : 1.1,
                } as CSSProperties)
              : undefined
          }
        >
          <thead>
            <tr>
              {columns.map((column, at) => (
                <th
                  key={column}
                  data-name={at === (coded ? 1 : 0) || undefined}
                  className={cn(
                    th,
                    right.includes(column) && "text-right",
                    column === codeColumn && "max-md:hidden",
                    wideOnly.includes(column) && "max-md:hidden",
                    wrap.includes(column) && "whitespace-normal",
                  )}
                >
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>{children}</tbody>
          {foot && <tfoot>{foot}</tfoot>}
        </table>
      </PaginatedTable>
    </div>
  );
}

/** An item's code in the column of its own (`codeColumn`). */
export const CodeCell = ({ children }: { children?: ReactNode }) => (
  <Cell className="font-mono whitespace-nowrap text-accent max-md:hidden">
    {children || <Muted as="span">—</Muted>}
  </Cell>
);

/** An item's code under its name: on a phone, where a table hides `CodeCell` (`md:hidden`), and
 *  outside tables. */
export const ItemCode = ({ className, ...props }: ComponentProps<"span">) => (
  <span
    className={cn(
      "block font-mono text-caption font-normal whitespace-nowrap text-accent",
      className,
    )}
    {...props}
  />
);

/** What is left: red below zero. */
export const Left = ({ n }: { n: Quantity }) => (
  <Cell right tone={n.isNegative() ? "danger" : undefined}>
    {n.digits()}
  </Cell>
);

/** A branch's Stock: the daily sheet of its meat, its raw rice (a branch that steams its own,
 *  V2-BR-08), its chili and the finished goods. */
export const BranchMeatStock = ({ ws }: { ws: Workspace }) => (
  <DailySheet ws={ws} sheet="meat" />
);

/** A branch's Inventory: the daily sheet of its materials and, read-only, whatever else it
 *  holds: every SKU that is not a material of the list and whose balance at the branch is not
 *  zero. One search over the sheet's rows and that table. */
export function BranchStock({ ws }: { ws: Workspace }) {
  const { db, today } = ws;
  const branch = ws.account.branch ?? "";
  const [search, setSearch] = useState("");
  const word = search.trim().toLowerCase();
  const others = stockLines(db, today).filter(
    (line) =>
      !line.materialId &&
      line.at[branch]?.isZero() === false &&
      (!word ||
        line.name.toLowerCase().includes(word) ||
        line.sku.toLowerCase().includes(word)),
  );
  return (
    <div className="flex flex-col gap-4">
      <Input
        type="search"
        variant="filter"
        aria-label="ค้นหา"
        placeholder="ค้นหารายการ หรือรหัส"
        className="min-h-11"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />
      <DailySheet ws={ws} sheet="materials" word={word} />
      {others.length > 0 && (
        <DayCard
          aria-label="สินทรัพย์อื่นของสาขา"
          title="สินทรัพย์อื่นของสาขา"
          className="[&_:is(td,th)+:is(td,th)]:border-l"
          aside={<Caption>{others.length} รายการ</Caption>}
        >
          <StockTable
            columns={[codeColumn, "รายการ", "คงเหลือ"]}
            right={["คงเหลือ"]}
          >
            {others.map((line) => (
              <tr key={line.sku}>
                <CodeCell>{line.sku}</CodeCell>
                <Cell className="font-semibold">
                  {line.name || <Muted as="span">—</Muted>}
                  <ItemCode className="md:hidden">{line.sku}</ItemCode>
                </Cell>
                <Left n={line.at[branch]} />
              </tr>
            ))}
          </StockTable>
        </DayCard>
      )}
    </div>
  );
}
