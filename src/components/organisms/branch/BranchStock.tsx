"use client";

import { useState, type ComponentProps, type ReactNode } from "react";
import { Button } from "@/components/atoms/Button";
import { Input } from "@/components/atoms/Input";
import { PaginatedTable } from "@/components/molecules/PaginatedTable";
import { Caption, Muted } from "@/components/atoms/Text";
import { DayCard } from "@/components/molecules/DayCard";
import { FormError } from "@/components/molecules/FormError";
import { grid, td, th } from "@/components/organisms/shared/tableCell";
import { useSaveMutation } from "@/components/organisms/shared/useSaveMutation";
import { useStableColumns } from "@/components/organisms/shared/useStableColumns";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { dateLabel } from "@/lib/format";
import { latestDatabase } from "@/lib/persistence";
import {
  isItemCode,
  mutate,
  pendingTransfers,
  placeLabel,
  stockLines,
  titles,
  type Entry,
} from "@/lib/store";
import { Quantity, kgUnit } from "@/lib/units";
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

/** `columns` named in `right` hold figures; those in `wideOnly` are left out below
 *  `wideAt` (md: a phone; xl: a tablet too), their cells hiding themselves the same way
 *  (`max-md:hidden` / `max-xl:hidden`). */
export function StockTable({
  columns,
  right = [],
  wideOnly = [],
  wideAt = "md",
  wrap = [],
  foot,
  paginate = true,
  children,
}: {
  columns: string[];
  right?: string[];
  wideOnly?: string[];
  wideAt?: "md" | "xl";
  /** Columns whose long header may break, so it does not set the column's width. */
  wrap?: string[];
  /** The total row(s), in a `tfoot`. */
  foot?: ReactNode;
  paginate?: boolean;
  children: ReactNode;
}) {
  const table = useStableColumns();
  return (
    // No fade at the start edge on a phone: the pinned column sits there, ruled.
    <div className="contents max-md:[&_[data-scroll-x][data-more-start]]:[--fade-start:0px]">
      <PaginatedTable paginate={paginate}>
        <table ref={table} className={cn(grid, "tabular-nums", pinned)}>
          <thead>
            <tr>
              {columns.map((column) => (
                <th
                  key={column}
                  className={cn(
                    th,
                    right.includes(column) && "text-right",
                    wideOnly.includes(column) &&
                      (wideAt === "xl" ? "max-xl:hidden" : "max-md:hidden"),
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

/** What is left: red below zero. */
export const Left = ({ n }: { n: Quantity }) => (
  <Cell right tone={n.isNegative() ? "danger" : undefined}>
    {n.digits()}
  </Cell>
);

/** What a transfer sent: smoked meat in kg, a SKU by its own count. */
const sentQty = ({ lotId, values: v }: Entry) =>
  Quantity.of(Number(v.qty), lotId || v.meatType ? kgUnit : "");

/** A branch's Stock: the smoked meat sent to it waiting to be confirmed (a transfer on a PO
 *  รมควัน, only while there is any), then the daily sheet of its meat, its raw rice (a branch
 *  that steams its own, V2-BR-08) and its chili. */
export function BranchMeatStock({ ws }: { ws: Workspace }) {
  const pending = pendingTransfers(ws.db, ws.account.branch ?? "").filter(
    (e) => e.lotId || e.values.meatType,
  );
  return (
    <div className="flex flex-col gap-4">
      {pending.length > 0 && <PendingTransfers ws={ws} rows={pending} />}
      <DailySheet ws={ws} sheet="meat" />
      <Caption>วัสดุอยู่ที่หน้า Inventory</Caption>
    </div>
  );
}

/** The transfers sent to a branch with "สาขาต้องกดยืนยันรับ" that it has yet to confirm, a row
 *  each. 「ยืนยันรับ」 saves a `transferReceive` dated today for the whole transfer: from then
 *  on the quantity is in the branch's stock. */
function PendingTransfers({ ws, rows }: { ws: Workspace; rows: Entry[] }) {
  const { account, today } = ws;
  const { error, setError, run, saving } = useSaveMutation("บันทึกไม่สำเร็จ");
  const receive = async (e: Entry) => {
    setError("");
    const next = await run(() =>
      mutate(
        latestDatabase(),
        account,
        "transferReceive",
        { transferId: e.id },
        "",
        today,
      ),
    );
    if (next)
      ws.setToast(
        `จดแล้ว: ${titles.transferReceive} · ${e.values.itemName} ${sentQty(e).digits()}`,
      );
  };
  return (
    <DayCard
      aria-label="รอยืนยันรับสินค้า"
      title="รอยืนยันรับสินค้า"
      tone="warning"
      className="[&_:is(td,th)+:is(td,th)]:border-l"
      aside={<Caption>{rows.length} รายการ</Caption>}
    >
      {/* A phone keeps the name, the quantity and the button. */}
      <StockTable
        columns={["วันที่", "รายการ", "จำนวน", "คลังต้นทาง", "ยืนยัน"]}
        right={["จำนวน", "ยืนยัน"]}
        wideOnly={["วันที่", "คลังต้นทาง"]}
      >
        {rows.map((e) => (
          <tr key={e.id}>
            <Cell className="whitespace-nowrap max-md:hidden">
              {dateLabel(e.date)}
            </Cell>
            <Cell className="font-semibold">
              {e.values.itemName}
              {/* An old ledger code names nothing: only an item's code shows. */}
              {isItemCode(ws.db, e.values.sku) && (
                <span className="block font-mono text-caption font-normal text-accent">
                  {e.values.sku}
                </span>
              )}
            </Cell>
            <Cell right>{sentQty(e).format()}</Cell>
            <Cell className="whitespace-nowrap max-md:hidden">
              {placeLabel(e.values.from)}
            </Cell>
            <Cell right className="py-1.5">
              <Button
                tone="success"
                variant="primary"
                aria-label={`ยืนยันรับ ${e.values.itemName}`}
                disabled={saving}
                onClick={() => receive(e)}
              >
                ยืนยันรับ
              </Button>
            </Cell>
          </tr>
        ))}
      </StockTable>
      <FormError error={error} className="mx-5 my-3 max-md:mx-4" />
    </DayCard>
  );
}

/** A branch's Inventory: the transfers waiting for it to confirm (`PendingTransfers`, only
 *  while there are any), the daily sheet of its materials and, read-only, whatever else it
 *  holds: every SKU that is not a material of the list and whose balance at the branch is not
 *  zero. One search over the sheet's rows and that table. */
export function BranchStock({ ws }: { ws: Workspace }) {
  const { db, today } = ws;
  const branch = ws.account.branch ?? "";
  const [search, setSearch] = useState("");
  // Smoked meat waits on the Stock page.
  const pending = pendingTransfers(db, branch).filter(
    (e) => !e.lotId && !e.values.meatType,
  );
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
        placeholder="ค้นหารายการ หรือ SKU"
        className="min-h-11"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />
      {pending.length > 0 && <PendingTransfers ws={ws} rows={pending} />}
      <DailySheet ws={ws} sheet="materials" word={word} />
      {others.length > 0 && (
        <DayCard
          aria-label="สินทรัพย์อื่นของสาขา"
          title="สินทรัพย์อื่นของสาขา"
          className="[&_:is(td,th)+:is(td,th)]:border-l"
          aside={<Caption>{others.length} รายการ</Caption>}
        >
          <StockTable
            columns={["SKU", "รายการ", "คงเหลือ"]}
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
            '"รอยืนยันรับสินค้า" คือของที่ส่งมาให้สาขา จะเข้ายอดของสาขาเมื่อกด "ยืนยันรับ"'
          }
        </Caption>
        <Caption>
          {
            '"สินทรัพย์อื่นของสาขา" คือของที่ซื้อเข้าหรือจัดสรรมาให้สาขา ไม่อยู่ในใบสต๊อกรายวัน ตัวเลขสีแดงคือยอดติดลบ'
          }
        </Caption>
        <Caption>เนื้อและวัตถุดิบอยู่ที่หน้า Stock</Caption>
      </div>
    </div>
  );
}
