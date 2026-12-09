"use client";

import { Fragment, useMemo, useState } from "react";
import { Badge } from "@/components/atoms/Badge";
import { Input } from "@/components/atoms/Input";
import { Panel } from "@/components/atoms/Panel";
import { Select } from "@/components/atoms/Select";
import { Stat } from "@/components/atoms/Stat";
import { Caption, Muted } from "@/components/atoms/Text";
import { DayCard } from "@/components/molecules/DayCard";
import { SegmentedChoice } from "@/components/molecules/SegmentedChoice";
import {
  TablePagination,
  usePagination,
} from "@/components/molecules/TablePagination";
import { TableFilter } from "@/components/molecules/TableFilter";
import { Cell, StockTable } from "@/components/organisms/branch/BranchStock";
import { td } from "@/components/organisms/shared/tableCell";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { dateLabel, qty } from "@/lib/format";
import { periodName, shiftKey } from "@/lib/period";
import {
  centralPlace,
  placeLabel,
  places,
  stockCard,
  stockMoves,
  stockSummary,
  type InventoryRow,
  type StockBucket,
} from "@/lib/store";
import { cn } from "@/lib/utils";
import { flowBaht } from "./MoneySummary";
import { figureGrid } from "./PlTable";
import { codeOf, groupLabels } from "./inventoryParts";

const none = <Muted as="span">—</Muted>;
const bucketLabels: Record<StockBucket, string> = {
  in: "รับเข้า",
  used: "ใช้ไป",
  out: "ส่งออก",
  waste: "Waste",
};
const buckets = Object.keys(bucketLabels) as StockBucket[];
/** The columns each place really has: the central warehouse buys and sends, a branch uses. */
const placeBuckets: Record<"central" | "branch", StockBucket[]> = {
  central: ["in", "out"],
  branch: ["in", "used", "waste"],
};

type Line = { row: InventoryRow; summary: ReturnType<typeof stockSummary> };

/** 「ประวัติรายการ」: a month's moves in and out of every item at one place: ยกมา, the place's
 *  buckets of `stockSummary` (`placeBuckets`; an adjustment counts in or out by its sign), คงเหลือ;
 *  a bucket's figure opens its lines. The place is the main choice, above the filters. A card
 *  per bucket values the shown rows at each item's cost now (`unitCost`). `itemId`: the item
 *  whose name was clicked on the overview; the search opens on its code (or name). */
export function InventoryHistory({
  ws,
  rows,
  itemId,
}: {
  ws: Workspace;
  rows: InventoryRow[];
  itemId: string;
}) {
  const { db, today } = ws;
  const [place, setPlace] = useState(centralPlace);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [search, setSearch] = useState(() => {
    const item = rows.find((r) => r.item.id === itemId)?.item;
    return item ? codeOf(db, item) || item.name : "";
  });
  const [open, setOpen] = useState("");
  const pre = useMemo(
    () => ({ moves: stockMoves(db).moves, items: rows.map((r) => r.item) }),
    [db, rows],
  );
  // Every month from the first move of any item to today's, newest first.
  const months = useMemo(() => {
    let first = today;
    for (const r of rows) {
      const date = stockCard(db, r.item.id, "all", today, pre).rows[0]?.date;
      if (date && date < first) first = date;
    }
    const list: string[] = [];
    for (let m = today.slice(0, 7); m >= first.slice(0, 7); m = shiftKey(m, -1))
      list.push(m);
    return list;
  }, [db, today, rows, pre]);
  // The items with a balance brought forward or a move in the month.
  const lines = useMemo(
    (): Line[] =>
      rows
        .map((row) => ({
          row,
          summary: stockSummary(db, row.item.id, place, month, today, pre),
        }))
        .filter(
          ({ summary }) =>
            summary.opening !== 0 ||
            buckets.some((b) => summary.buckets[b].lines.length),
        ),
    [rows, place, month, db, today, pre],
  );
  const word = search.trim().toLowerCase();
  const shown = lines.filter(
    ({ row: { item } }) =>
      !word ||
      [item.name, codeOf(db, item)].some((text) =>
        text.toLowerCase().includes(word),
      ),
  );
  const pagination = usePagination(
    shown.length,
    [place, month, word].join("|"),
  );
  if (!rows.length)
    return (
      <Panel className="py-8 text-center text-text-secondary">
        ยังไม่มีรายการ เพิ่มเนื้อ วัตถุดิบ หรือวัสดุบรรจุภัณฑ์ที่หน้า Product
      </Panel>
    );

  // Any other bucket a shown row moved in too, so ยกมา + the columns is always คงเหลือ.
  const base = placeBuckets[place === centralPlace ? "central" : "branch"];
  const columnsOf = buckets.filter(
    (b) =>
      base.includes(b) ||
      shown.some(({ summary }) => summary.buckets[b].lines.length),
  );
  const columns = [
    "รายการ",
    "ยกมา",
    ...columnsOf.map((b) => bucketLabels[b]),
    "คงเหลือ",
  ];
  const worth = (b: StockBucket) => {
    let money = 0;
    let missing = false;
    for (const { row, summary } of shown) {
      const n = summary.buckets[b].qty;
      if (!n) continue;
      if (row.unitCost === null) missing = true;
      else money += n * row.unitCost;
    }
    return { money, note: missing && "ยังไม่รวมบางรายการ" };
  };
  const page = shown.slice(pagination.start, pagination.end);
  const where = placeLabel(place);

  return (
    <div className="flex flex-col gap-4">
      <SegmentedChoice
        label="สถานที่"
        className="self-start"
        value={place}
        onChange={setPlace}
        options={places.map((value) => ({ value, label: placeLabel(value) }))}
      />
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <TableFilter label="เดือน">
          <Select
            variant="filter"
            value={month}
            onChange={setMonth}
            options={months.map((value) => ({
              value,
              label: periodName(value),
            }))}
          />
        </TableFilter>
        <Input
          type="search"
          variant="filter"
          aria-label="ค้นหารายการ"
          placeholder="ค้นหารายการ หรือรหัส"
          className="min-w-64 flex-1 max-md:basis-full"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>
      <Panel className={figureGrid} aria-label="สรุปการเคลื่อนไหว">
        {columnsOf.map((b) => {
          const { money, note } = worth(b);
          return (
            <Stat
              key={b}
              label={`มูลค่า${b === "waste" ? " " : ""}${bucketLabels[b]}`}
              // Out of stock: a positive figure under its own label.
              value={
                b === "in" ? flowBaht(money, "in") : flowBaht(-money, "out")
              }
              note={note}
            />
          );
        })}
      </Panel>
      <DayCard
        aria-label="ประวัติรายการ"
        title={where}
        aside={<Caption>{periodName(month)}</Caption>}
      >
        <StockTable paginate={false} columns={columns} right={columns.slice(1)}>
          {page.map(({ row, summary }, index) => {
            const { item } = row;
            const opened = columnsOf.find(
              (b) => open === [place, month, item.id, b].join("|"),
            );
            return (
              <Fragment key={item.id}>
                {/* A group's heading before its first row on the page. */}
                {page[index - 1]?.row.item.group !== item.group && (
                  <tr>
                    <th
                      scope="rowgroup"
                      colSpan={columns.length}
                      className={cn(
                        td,
                        "bg-surface-head py-2 text-left text-caption font-semibold text-text-secondary",
                      )}
                    >
                      {groupLabels[item.group]}
                    </th>
                  </tr>
                )}
                <tr>
                  <Cell className="md:min-w-32">
                    <span className="font-semibold">
                      {item.name}
                      {item.unit && ` (${item.unit})`}
                    </span>
                    <span className="block text-caption text-text-secondary">
                      {[codeOf(db, item), item.removed && "ลบแล้ว"]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </Cell>
                  <Cell right>{qty(summary.opening)}</Cell>
                  {columnsOf.map((b) => {
                    const { qty: n, lines } = summary.buckets[b];
                    const key = [place, month, item.id, b].join("|");
                    // In is green, out red. Out goes without its minus.
                    const shownQty = (b === "in" ? n : -n) + 0;
                    const tone = b === "in" ? "text-success" : "text-danger";
                    return (
                      <Cell key={b} right>
                        {lines.length ? (
                          <button
                            type="button"
                            aria-label={`${bucketLabels[b]} ${item.name} ${where} ${qty(shownQty)}`}
                            aria-expanded={opened === b}
                            className={cn(
                              "font-medium hover:underline",
                              n && tone,
                            )}
                            onClick={() => setOpen(opened === b ? "" : key)}
                          >
                            {qty(shownQty)}
                          </button>
                        ) : (
                          none
                        )}
                      </Cell>
                    );
                  })}
                  <Cell
                    right
                    className={cn(summary.closing < 0 && "text-danger")}
                  >
                    {qty(summary.closing)}
                  </Cell>
                </tr>
                {opened && (
                  <tr>
                    <td
                      colSpan={columns.length}
                      className={cn(td, "bg-surface-sunken")}
                    >
                      <ul
                        aria-label={`${bucketLabels[opened]} ${item.name} ${where}`}
                        className="flex flex-col gap-1.5"
                      >
                        {summary.buckets[opened].lines.map((l, i) => (
                          <li
                            key={`${l.entryId ?? ""}|${i}`}
                            className="flex flex-wrap items-center gap-x-3 gap-y-1"
                          >
                            <span className="whitespace-nowrap">
                              {dateLabel(l.date)}
                            </span>
                            <Badge>{l.type}</Badge>
                            <span className="text-text-secondary">
                              {l.ref || none}
                            </span>
                            <span
                              className={cn(
                                "ml-auto font-medium whitespace-nowrap tabular-nums",
                                l.qty > 0 ? "text-success" : "text-danger",
                              )}
                            >
                              {l.qty > 0 ? "+" : ""}
                              {qty(l.qty)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
          {shown.length === 0 && (
            <tr>
              <Cell
                colSpan={columns.length}
                className="py-8 text-center text-text-secondary"
              >
                {lines.length
                  ? "ไม่พบรายการที่ค้นหา"
                  : "ไม่มีการเคลื่อนไหวในเดือนนี้"}
              </Cell>
            </tr>
          )}
        </StockTable>
        <TablePagination total={shown.length} {...pagination} />
      </DayCard>
    </div>
  );
}
