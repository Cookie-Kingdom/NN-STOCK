"use client";

import { Input } from "@/components/atoms/Input";
import { Select } from "@/components/atoms/Select";
import { SearchSelect } from "@/components/atoms/Combobox";
import { Muted } from "@/components/atoms/Text";
import { baht } from "@/lib/format";
import {
  type Entry,
  type LedgerRow,
  type LedgerStatus,
  type ledgerBook,
} from "@/lib/store";
import { cn } from "@/lib/utils";

/** A row of the book: its money in or out and the balance after it (`ledgerBook`). */
export type BookLine = ReturnType<typeof ledgerBook>[number];
/** What the page works out once per db and day and every section reads. */
export type Ledger = {
  all: LedgerRow[];
  /** A Finance row is of the note it was worked out from (a payment, a branch's sale or
   *  gift box): its 「แก้ไข」 and 「ลบ」 act on that note. */
  live: Map<string, Entry>;
  book: Map<LedgerRow, BookLine>;
};

export const statusTone: Record<
  LedgerStatus,
  "warning" | "success" | "danger"
> = {
  pending: "warning",
  paid: "success",
  cancelled: "danger",
};
export const none = <Muted as="span">—</Muted>;
export const isWebLink = (value = "") => /^https?:\/\/\S+$/i.test(value);
export const central = "ส่วนกลาง";
/** A row's Project as the tables and the Project filter name it. */
export const projectOf = (row: LedgerRow) =>
  row.purpose === "project" ? row.project : central;
export const hasFile = (row: LedgerRow) =>
  !!(row.entry ?? row.payNote)?.values.attachment ||
  isWebLink(row.entry?.values.link);
/** The two ways money goes, as the table and its filters name them. */
export const directions = { in: "รายรับ", out: "รายจ่าย" } as const;
/** Money in with its sign ("+฿1,850"); `baht` already signs a negative. */
export const signed = (x: number) => (x >= 0.005 ? `+${baht(x)}` : baht(x));
/** The colour of a signed figure: green above zero, red below (the sign says it too). */
export const signTone = (x: number) =>
  Math.round(x) > 0 ? "text-success" : Math.round(x) < 0 ? "text-danger" : "";
/** The note a row's 「แก้ไข」 and 「ลบ」 act on: a hand-jotted row's own, a Finance row's source. */
export const entryOf = (row: LedgerRow, live: Ledger["live"]) =>
  row.entry ?? (row.origin === "finance" ? live.get(row.id) : undefined);

/** A column of a table, but the last (actions): its head, and how its filter reads a row.
 *  `pick` offers what the rows hold (a row may answer to more than one choice), `text` finds
 *  the typed words in it, `min` keeps a figure of the typed number or more. */
export type Column<T> = { name: string; label?: (value: string) => string } &
  // `search`: the choices grow with the ledger, so the filter is searched.
  (
    | { filter: "pick"; values: (row: T) => string[]; search?: true }
    | { filter: "text"; text: (row: T) => string }
    | { filter: "min"; figure: (row: T) => number | null }
  );
/** Whether `row` passes what was picked or typed in `column`'s filter; all pass an empty one,
 *  and a minimum that is not a number. */
export function passes<T>(column: Column<T>, row: T, typed: string) {
  if (!typed) return true;
  if (column.filter === "pick") return column.values(row).includes(typed);
  if (column.filter === "text")
    return column.text(row).toLowerCase().includes(typed.toLowerCase());
  const min = Number(typed.replace(/,/g, ""));
  const figure = column.figure(row);
  return Number.isNaN(min) || (figure !== null && figure >= min);
}
/* A cell of the filter row: the head's fill, and narrow enough to keep the column's width. */
const filterCell =
  "border-b border-border-strong bg-surface-head py-1.5 align-middle";

/** The row under a table's head: a filter per column (choices from `all`), then an empty cell
 *  under the actions. td, not th: a filter is no heading of its column. */
export function FilterRow<T>({
  columns,
  all,
  filters,
  setFilters,
}: {
  columns: Column<T>[];
  all: T[];
  filters: Record<string, string>;
  setFilters: (filters: Record<string, string>) => void;
}) {
  return (
    <tr>
      {columns.map((column) => {
        const control = {
          variant: "filter" as const,
          "aria-label": `กรอง ${column.name}`,
          value: filters[column.name] ?? "",
        };
        const set = (value: string) =>
          setFilters({ ...filters, [column.name]: value });
        const Pick =
          column.filter === "pick" && column.search ? SearchSelect : Select;
        return (
          <td key={column.name} className={filterCell}>
            {column.filter === "pick" ? (
              <Pick
                {...control}
                className="w-full min-w-24"
                onChange={set}
                options={[
                  { value: "", label: "ทั้งหมด" },
                  ...[...new Set(all.flatMap(column.values))]
                    .filter(Boolean)
                    .map((value) => ({
                      value,
                      label: column.label?.(value),
                    })),
                ]}
              />
            ) : (
              <Input
                {...control}
                className={cn(
                  "w-full min-w-20",
                  column.filter === "min" && "text-right",
                )}
                placeholder={column.filter === "min" ? "≥" : "ค้นหา"}
                inputMode={column.filter === "min" ? "decimal" : undefined}
                onChange={(event) => set(event.target.value)}
              />
            )}
          </td>
        );
      })}
      <td className={filterCell} />
    </tr>
  );
}
