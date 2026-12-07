"use client";

import { useMemo, useState } from "react";
import { Badge } from "@/components/atoms/Badge";
import { Button } from "@/components/atoms/Button";
import { Panel } from "@/components/atoms/Panel";
import { Select } from "@/components/atoms/Select";
import { Stat } from "@/components/atoms/Stat";
import { Caption, Muted } from "@/components/atoms/Text";
import { DayCard } from "@/components/molecules/DayCard";
import {
  TablePagination,
  usePagination,
} from "@/components/molecules/TablePagination";
import { TableFilter } from "@/components/molecules/TableFilter";
import {
  Cell,
  Left,
  StockTable,
} from "@/components/organisms/branch/BranchStock";
import { td, tf } from "@/components/organisms/shared/tableCell";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { dateLabel, qty } from "@/lib/format";
import {
  placeLabel,
  places,
  stockCard,
  type Entry,
  type InventoryRow,
  type Material,
} from "@/lib/store";
import { cn } from "@/lib/utils";
import { figureGrid } from "./PlTable";
import { StockNotes } from "./StockNotes";
import {
  StatusBadge,
  amount,
  codeOf,
  daysText,
  groupLabels,
} from "./inventoryParts";

const none = <Muted as="span">—</Muted>;

/** 「ประวัติรายการ」: one item (`itemId`) at one place or the shop as a whole: each place's
 *  balance, minimum (with 「ตั้งขั้นต่ำ」), days left and status, then its moves newest first
 *  (`stockCard`) down to the balance brought forward (ยกมา), and the item's transfer and set
 *  balance notes to edit or delete (not meat: it is on the Stock page). */
export function InventoryHistory({
  ws,
  rows,
  itemId,
  onItem,
  onMin,
}: {
  ws: Workspace;
  rows: InventoryRow[];
  itemId: string;
  onItem: (itemId: string) => void;
  onMin: (item: Material, place: string) => void;
}) {
  const { db, today } = ws;
  const [place, setPlace] = useState("all");
  const row = rows.find((r) => r.item.id === itemId) ?? rows[0];
  const id = row?.item.id ?? "";
  // The card, and its lines newest first.
  const { card, lines } = useMemo(() => {
    const card = id ? stockCard(db, id, place, today) : null;
    return { card, lines: card ? [...card.rows].reverse() : [] };
  }, [db, today, id, place]);
  const pagination = usePagination(lines.length, `${id}|${place}`);
  if (!row || !card)
    return (
      <Panel className="py-8 text-center text-text-secondary">
        ยังไม่มีรายการ เพิ่มเนื้อ วัตถุดิบ หรือวัสดุบรรจุภัณฑ์ที่หน้า Product
      </Panel>
    );
  const { item } = row;
  const every = place === "all";
  const columns = [
    "วันที่",
    ...(every ? ["สถานที่"] : []),
    "ประเภท",
    "อ้างอิง",
    "เข้า",
    "ออก",
    "คงเหลือ",
  ];
  const shownPlaces = row.places.filter((p) => every || p.place === place);
  const sku = item.group !== "meat" && item.sku;
  const ofItem = (e: Entry) =>
    (e.kind === "transfer" || e.kind === "stockAdjust") &&
    !!sku &&
    e.values.sku === sku;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <TableFilter label="รายการ">
          <Select
            variant="filter"
            value={item.id}
            onChange={onItem}
            options={rows.map((r) => ({
              value: r.item.id,
              label: r.item.name,
              hint:
                [codeOf(db, r.item), groupLabels[r.item.group]]
                  .filter(Boolean)
                  .join(" · ") || undefined,
            }))}
          />
        </TableFilter>
        <TableFilter label="สถานที่">
          <Select
            variant="filter"
            value={place}
            onChange={setPlace}
            options={[
              { value: "all", label: "ทั้งหมด" },
              ...places.map((value) => ({ value, label: placeLabel(value) })),
            ]}
          />
        </TableFilter>
      </div>
      <Panel className={figureGrid} aria-label={`ยอดของ ${item.name}`}>
        {shownPlaces.map((p) => (
          <Stat
            key={p.place}
            label={placeLabel(p.place)}
            value={amount(p.balance, item.unit)}
            note={
              <span className="flex flex-col items-start gap-2">
                <span>
                  ขั้นต่ำ {amount(p.min, item.unit)}
                  {!p.custom && " (ตั้งต้น)"} · พออีก {daysText(p.daysLeft)}
                </span>
                {p.status && <StatusBadge status={p.status} />}
                <Button
                  size="sm"
                  aria-label={`ตั้งขั้นต่ำ ${item.name} ${placeLabel(p.place)}`}
                  onClick={() => onMin(item, p.place)}
                >
                  ตั้งขั้นต่ำ
                </Button>
              </span>
            }
          />
        ))}
        {/* The table's balance of the shop as a whole counts what is on its way too. */}
        {every && (
          <>
            <Stat
              label="ระหว่างส่ง"
              value={amount(row.inTransit, item.unit)}
              note="ส่งแล้ว รอสาขายืนยันรับ"
            />
            <Stat
              label="รวมทุกที่"
              value={amount(row.total, item.unit)}
              note="รวมของระหว่างส่ง"
            />
          </>
        )}
      </Panel>
      <DayCard
        aria-label="ประวัติรายการ"
        title={`${item.name}${codeOf(db, item) ? ` · ${codeOf(db, item)}` : ""}`}
        aside={
          <Caption>
            {every
              ? "ทั้งร้าน: ไม่นับการย้ายระหว่างคลังกับสาขา (รวมของระหว่างส่งแล้ว)"
              : `หน่วย: ${item.unit || "—"}`}
          </Caption>
        }
      >
        <StockTable
          paginate={false}
          columns={columns}
          right={["เข้า", "ออก", "คงเหลือ"]}
          wideOnly={["อ้างอิง"]}
        >
          {lines.slice(pagination.start, pagination.end).map((r, index) => (
            <tr key={`${r.entryId ?? ""}|${r.place}|${r.type}|${index}`}>
              <Cell className="whitespace-nowrap">{dateLabel(r.date)}</Cell>
              {every && (
                <Cell className="whitespace-nowrap">{placeLabel(r.place)}</Cell>
              )}
              <Cell>
                <Badge>{r.type}</Badge>
              </Cell>
              <Cell className="max-md:hidden">{r.ref || none}</Cell>
              <Cell right className="text-success">
                {r.qty > 0 ? qty(r.qty) : ""}
              </Cell>
              <Cell right className="text-danger">
                {r.qty < 0 ? qty(-r.qty) : ""}
              </Cell>
              <Left n={r.balance} />
            </tr>
          ))}
          {/* ยกมา: what the oldest line starts from, under the last page only. */}
          {pagination.page === pagination.totalPages && (
            <tr>
              {columns.map((column, index) => (
                <td
                  key={column}
                  className={cn(
                    td,
                    tf,
                    column === "อ้างอิง" && "max-md:hidden",
                    column === "คงเหลือ" && "text-right whitespace-nowrap",
                  )}
                >
                  {index === 0
                    ? "ยกมา"
                    : column === "คงเหลือ"
                      ? qty(card.opening)
                      : ""}
                </td>
              ))}
            </tr>
          )}
          {lines.length === 0 && (
            <tr>
              <Cell
                colSpan={columns.length}
                className="py-8 text-center text-text-secondary"
              >
                ยังไม่มีการเคลื่อนไหว
              </Cell>
            </tr>
          )}
        </StockTable>
        <TablePagination total={lines.length} {...pagination} />
      </DayCard>
      {sku && (
        <StockNotes ws={ws} title="บันทึกการจัดสรรและปรับยอด" pick={ofItem} />
      )}
    </div>
  );
}
