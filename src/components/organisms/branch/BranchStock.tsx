"use client";

import { useState, type ComponentProps, type ReactNode } from "react";
import { Button } from "@/components/atoms/Button";
import { Input } from "@/components/atoms/Input";
import { PaginatedTable } from "@/components/molecules/PaginatedTable";
import { Caption, Muted } from "@/components/atoms/Text";
import { DayCard } from "@/components/molecules/DayCard";
import { grid, td, th } from "@/components/organisms/shared/tableCell";
import { useStableColumns } from "@/components/organisms/shared/useStableColumns";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { qty as fmt, thaiDay } from "@/lib/format";
import { meatTypeOf, pendingTransfers, stockLines } from "@/lib/store";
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

/** 「รอรับของ」 (T10): what was sent to the branch and waits for its receipt, oldest first, each
 *  with 「รับของ」, which opens the receipt on it. Nothing while none waits. */
function PendingTransfers({ ws }: { ws: Workspace }) {
  const list = pendingTransfers(ws.db, ws.account.branch ?? "");
  if (!list.length) return null;
  return (
    <DayCard
      aria-label="รอรับของ"
      title="รอรับของ"
      tone="warning"
      className="[&_:is(td,th)+:is(td,th)]:border-l"
      aside={<Caption>{list.length} รายการ</Caption>}
    >
      <StockTable
        paginate={false}
        columns={["เลขที่", "รายการ", "จำนวน", "วันที่ส่ง", ""]}
        right={["จำนวน"]}
      >
        {list.map((e) => (
          <tr key={e.id}>
            <Cell className="font-mono whitespace-nowrap text-accent">
              {e.values.transferNumber || <Muted as="span">—</Muted>}
            </Cell>
            <Cell className="font-semibold">
              {e.values.itemName || e.values.item || <Muted as="span">—</Muted>}
            </Cell>
            <Cell right>
              {fmt(Number(e.values.qty) || 0)}
              {/* Meat (by kind, or on a PO รมควัน) is in kg. */}
              {(e.values.meatType ||
                (e.lotId &&
                  meatTypeOf(ws.db.lots.find((lot) => lot.id === e.lotId)))) &&
                " กก."}
            </Cell>
            <Cell className="whitespace-nowrap">{thaiDay(e.date)}</Cell>
            <Cell className="w-px">
              <Button
                size="sm"
                variant="primary"
                onClick={() =>
                  ws.jot({
                    kind: "transferReceive",
                    values: { transferId: e.id },
                  })
                }
              >
                รับของ
              </Button>
            </Cell>
          </tr>
        ))}
      </StockTable>
    </DayCard>
  );
}

/** A branch's Stock: what waits for its receipt (`PendingTransfers`), then the daily sheet of
 *  its meat, its raw rice (a branch that steams its own, V2-BR-08) and its chili. */
export function BranchMeatStock({ ws }: { ws: Workspace }) {
  return (
    <div className="flex flex-col gap-4">
      <PendingTransfers ws={ws} />
      <DailySheet ws={ws} sheet="meat" />
    </div>
  );
}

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
      (line.at[branch] ?? 0) !== 0 &&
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
            columns={["รหัส", "รายการ", "คงเหลือ"]}
            right={["คงเหลือ"]}
          >
            {others.map((line) => (
              <tr key={line.sku}>
                <Cell className="font-mono whitespace-nowrap text-accent">
                  {line.sku}
                </Cell>
                <Cell className="font-semibold">
                  {line.name || <Muted as="span">—</Muted>}
                </Cell>
                <Left n={line.at[branch]} />
              </tr>
            ))}
          </StockTable>
        </DayCard>
      )}
      {/* A line per subject, close together: one note, not four. */}
      <div className="flex flex-col gap-1">
        <Caption>
          {
            '"สินทรัพย์อื่นของสาขา" คือของที่ซื้อเข้าหรือย้ายมาให้สาขา ไม่อยู่ในใบสต๊อกรายวัน ตัวเลขสีแดงคือยอดติดลบ'
          }
        </Caption>
        <Caption>เนื้อและวัตถุดิบอยู่ที่หน้า Stock</Caption>
      </div>
    </div>
  );
}
