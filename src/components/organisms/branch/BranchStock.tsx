"use client";

import type { ComponentProps, ReactNode } from "react";
import { PaginatedTable } from "@/components/molecules/PaginatedTable";
import { Muted } from "@/components/atoms/Text";
import { grid, td, th } from "@/components/organisms/shared/tableCell";
import { useStableColumns } from "@/components/organisms/shared/useStableColumns";
import { qty as fmt, thaiDay } from "@/lib/format";
import { cn } from "@/lib/utils";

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

/** `columns` named in `right` hold figures; those in `wideOnly` are left out on a phone
 *  (their cells hide themselves, `max-md:hidden`). */
export function StockTable({
  columns,
  right = [],
  wideOnly = [],
  wrap = [],
  foot,
  paginate = true,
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
  children: ReactNode;
}) {
  const table = useStableColumns();
  return (
    <PaginatedTable paginate={paginate}>
      <table ref={table} className={cn(grid, "tabular-nums")}>
        <thead>
          <tr>
            {columns.map((column) => (
              <th
                key={column}
                className={cn(
                  th,
                  right.includes(column) && "text-right",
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
  );
}

/** What is left: red below zero. */
export const Left = ({ n }: { n: number }) => (
  <Cell right tone={n < 0 ? "danger" : undefined}>
    {fmt(n)}
  </Cell>
);

/** What is left at one place and its last count. */
export type Held = { qty: number; countedOn: string; stale: boolean };

/** One place's cell of a row: the figure, and under it the last count. Red with nothing
 *  left, yellow with a late count; no cell at all (a dash) where the item cannot be. */
export function HeldCell({ held, today }: { held?: Held; today: string }) {
  if (!held)
    return (
      <Cell right>
        <Muted as="span">—</Muted>
      </Cell>
    );
  const { qty, countedOn, stale } = held;
  return (
    <Cell right tone={qty <= 0 ? "danger" : stale ? "warning" : undefined}>
      {fmt(qty)}
      <span className="block text-caption font-normal">
        {!countedOn
          ? "ยังไม่เคยนับ"
          : countedOn === today
            ? "นับวันนี้"
            : `นับ ${thaiDay(countedOn)}${stale ? " · เกิน 7 วัน" : ""}`}
      </span>
    </Cell>
  );
}

/** A row's status: out, a late count (`late` says it, and where), or ready. */
export function StatusCell({
  total,
  late,
  className,
}: {
  total: number;
  late?: string;
  className?: string;
}) {
  return (
    <Cell
      tone={total <= 0 ? "danger" : late ? "warning" : "success"}
      className={cn("whitespace-nowrap", className)}
    >
      {total <= 0 ? "หมด" : late || "พร้อมใช้"}
    </Cell>
  );
}

/** A row's total and status over `places`. `extra` is what the row holds where nothing is
 *  counted (the central warehouse): in the total, never late. */
export function StatusCells({
  at,
  places,
  extra = 0,
  className,
}: {
  at: Record<string, Held>;
  places: string[];
  extra?: number;
  /** Of the status cell. */
  className?: string;
}) {
  const total = places.reduce(
    (sum, place) => sum + (at[place]?.qty ?? 0),
    extra,
  );
  const late = places.filter((place) => at[place]?.stale);
  return (
    <>
      <Cell right tone={total < 0 ? "danger" : undefined}>
        {fmt(total)}
      </Cell>
      <StatusCell
        total={total}
        late={late.length ? `ยังไม่ได้นับ: ${late.join(", ")}` : undefined}
        className={className}
      />
    </>
  );
}
