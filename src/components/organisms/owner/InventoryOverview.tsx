"use client";

import { Fragment, useMemo, useState, type ReactNode } from "react";
import { Pencil, Plus } from "lucide-react";
import { Button } from "@/components/atoms/Button";
import { IconButton } from "@/components/atoms/IconButton";
import { Input } from "@/components/atoms/Input";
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
import {
  useRowEdit,
  type RowEdit,
} from "@/components/organisms/shared/useRowEdit";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { baht, qty } from "@/lib/format";
import {
  branches,
  centralPlace,
  isMeatItem,
  needRefill,
  placeLabel,
  places,
  stockStatuses,
  type Entry,
  type InventoryRow,
  type Material,
  type PlaceStock,
  type Sheet,
  type StockStatus,
} from "@/lib/store";
import { cn } from "@/lib/utils";
import { AddItemDialog } from "./AddItemDialog";
import { balanceBaht } from "./MoneySummary";
import { SheetStatus, WasteWeekCard } from "./OwnerMeatStock";
import { figureGrid } from "./PlTable";
import { StockNotes } from "./StockNotes";
import { BalanceInput, StockRowActions, setBalances } from "./StockRowEdit";
import {
  StatusBadge,
  amount,
  codeOf,
  daysText,
  groupLabels,
} from "./inventoryParts";

const heads = places.map(placeLabel);
const transit = "ระหว่างส่ง";
const all = { value: "", label: "ทั้งหมด" };
const none = <Muted as="span">—</Muted>;
const columns = [
  "รหัส",
  "รายการ",
  ...heads,
  transit,
  "รวม",
  "มูลค่า",
  "พออีก",
  "แก้ไข",
];
const wideOnly = ["รหัส", "มูลค่า"];
const wide = (column: string) => wideOnly.includes(column) && "max-md:hidden";
const refillColumns = [
  "ที่",
  "รายการ",
  "คงเหลือ",
  "ขั้นต่ำ",
  "ใช้ต่อวัน",
  "พออีก",
  "กำลังมา",
  "แนะนำ",
  // StockTable heads are text (it is shared): a visible name, not an sr-only one.
  "จัดสรร",
];
// The worst first: a row's status is its worst place's.
const order: StockStatus[] = ["out", "low", "ok"];
const worst = (row: InventoryRow) =>
  order.find((s) => row.places.some((p) => p.status === s));
/** A row's use a day, the shop over: the central warehouse's is the branches' together. */
const dailyUseOf = (row: InventoryRow) =>
  row.places.find((p) => p.place === centralPlace)?.dailyUse ?? 0;
/** The 「Stock」 table's: meat, cooked meat and ingredients; packaging is 「Inventory」's. */
const inStock = (row: InventoryRow) => row.item.group !== "material";

/** 「ภาพรวม Stock」: the stock's value, what needs refilling and what was used over the
 *  recipe, with 「เพิ่มรายการ」; then 「ต้องเติม」 (every item and place out or below its
 *  minimum, with the minimum's edit and 「จัดสรร」 from the central warehouse for what is not
 *  meat), and every item at every place, searched and filtered, in two tables: 「Stock」 (meat,
 *  cooked meat and ingredients, each under its group's heading) and 「Inventory」 (packaging),
 *  each row's balances set in the row (not meat). An item's name opens its 「ประวัติรายการ」. */
export function InventoryOverview({
  ws,
  rows,
  overspend,
  onItem,
  onMin,
}: {
  ws: Workspace;
  rows: InventoryRow[];
  /** What the branches used over the recipe between their latest counts, in baht. */
  overspend: number;
  onItem: (itemId: string) => void;
  onMin: (item: Material, place: string) => void;
}) {
  const { db, today } = ws;
  const [search, setSearch] = useState("");
  const [group, setGroup] = useState("");
  const [status, setStatus] = useState("");
  const [place, setPlace] = useState("");
  const [adding, setAdding] = useState(false);
  const edit = useRowEdit(
    (sku, draft) => setBalances(ws, sku, draft),
    () => ws.setToast("บันทึกแล้ว: ตั้งยอด"),
  );
  // Worked out per rows, not on every keystroke of a filter or a balance field.
  const { refill, value, noCost } = useMemo(
    () => ({
      refill: needRefill(rows),
      value: rows.reduce((a, row) => a + (row.value ?? 0), 0),
      noCost: rows.some((row) => row.total > 0 && row.value === null),
    }),
    [rows],
  );
  // Every move or set balance of a coded item (meat's included: its set balances carry its code).
  const fedBy = (e: Entry) =>
    (e.kind === "transfer" || e.kind === "stockAdjust") && !!e.values.sku;
  const word = search.trim().toLowerCase();
  const shown = useMemo(
    () =>
      rows.filter(
        (row) =>
          (!group || row.item.group === group) &&
          (!status || worst(row) === status) &&
          (!place ||
            (place === transit
              ? row.inTransit !== 0
              : row.places.find((p) => p.place === place)?.balance !== 0)) &&
          (!word ||
            [row.item.name, codeOf(db, row.item)].some((text) =>
              text.toLowerCase().includes(word),
            )),
      ),
    [rows, db, group, status, place, word],
  );
  const filters = [group, status, place, word].join("|");
  /** The item's name, opening its 「ประวัติรายการ」; `place` names a line of 「ต้องเติม」. */
  const name = (item: Material, place?: string) => (
    <button
      type="button"
      aria-label={`ดูประวัติ ${item.name}${place ? ` ${placeLabel(place)}` : ""}`}
      className="text-left font-semibold text-accent hover:underline"
      onClick={() => onItem(item.id)}
    >
      {item.name}
    </button>
  );
  const table = (title: string, stock: boolean) => (
    <ItemTable
      ws={ws}
      title={title}
      sheet={stock ? "meat" : "materials"}
      grouped={stock}
      rows={shown.filter((row) => inStock(row) === stock)}
      total={rows.filter((row) => inStock(row) === stock).length}
      filters={filters}
      edit={edit}
      name={name}
    />
  );

  return (
    <div className="flex flex-col gap-4">
      <Panel className={figureGrid} aria-label="สรุป Stock">
        <Stat
          label="มูลค่า Stock ทุกที่"
          value={balanceBaht(value)}
          note={noCost ? "บางรายการยังไม่มีต้นทุน ไม่รวมในยอดนี้" : undefined}
        />
        <Stat
          label="ต้องเติม"
          value={
            <span className={refill.length ? "text-danger" : "text-accent"}>
              {qty(refill.length)} รายการ
            </span>
          }
          note={`${stockStatuses.out} ${refill.filter((r) => r.status === "out").length} · ${stockStatuses.low} ${refill.filter((r) => r.status === "low").length}`}
        />
        <Stat
          label="ใช้เกินสูตร (รอบนับล่าสุด)"
          value={
            <span className={overspend > 0 ? "text-danger" : "text-accent"}>
              {baht(overspend)}
            </span>
          }
        />
        {/* The page's add button (the shell draws none here). */}
        <div
          role="group"
          aria-label="เพิ่มรายการ"
          className="grid max-md:col-span-2"
        >
          <Button
            variant="primary"
            icon={<Plus />}
            className="h-full"
            onClick={() => setAdding(true)}
          >
            เพิ่มรายการ
          </Button>
        </div>
      </Panel>

      <DayCard aria-label="ต้องเติม" title="ต้องเติม">
        <StockTable
          columns={refillColumns}
          right={refillColumns.slice(2)}
          wideOnly={["ใช้ต่อวัน", "กำลังมา"]}
        >
          {refill.map((r) => (
            <RefillRow
              key={`${r.place}|${r.item.id}`}
              ws={ws}
              stock={r}
              item={r.item}
              meat={isMeatItem(r.item.id)}
              name={name(r.item, r.place)}
              onMin={() => onMin(r.item, r.place)}
            />
          ))}
          {refill.length === 0 && (
            <tr>
              <Cell
                colSpan={refillColumns.length}
                className="py-8 text-center text-text-secondary"
              >
                ทุกที่มีของพอ
              </Cell>
            </tr>
          )}
        </StockTable>
      </DayCard>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <Input
          type="search"
          variant="filter"
          aria-label="ค้นหา"
          placeholder="ค้นหารายการ หรือรหัส"
          className="min-w-64 flex-1 max-md:basis-full"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <TableFilter label="ประเภท">
          <Select
            variant="filter"
            value={group}
            onChange={setGroup}
            options={[
              all,
              ...Object.entries(groupLabels).map(([value, label]) => ({
                value,
                label,
              })),
            ]}
          />
        </TableFilter>
        <TableFilter label="สถานะ">
          <Select
            variant="filter"
            value={status}
            onChange={setStatus}
            options={[
              all,
              ...order.map((value) => ({
                value,
                label: stockStatuses[value],
              })),
            ]}
          />
        </TableFilter>
        {/* The rows that hold something there (a balance that is not zero). */}
        <TableFilter label="ที่เก็บ">
          <Select
            variant="filter"
            value={place}
            onChange={setPlace}
            options={[
              all,
              ...places.map((value) => ({ value, label: placeLabel(value) })),
              { value: transit },
            ]}
          />
        </TableFilter>
      </div>
      {table("Stock", true)}
      {table("Inventory", false)}
      <WasteWeekCard db={db} sheet="materials" today={today} hint={false} />
      <StockNotes ws={ws} title="บันทึกการจัดสรรและปรับยอด" pick={fedBy} />
      {adding && <AddItemDialog ws={ws} onClose={() => setAdding(false)} />}
    </div>
  );
}

/** A table card of the overview: its rows at every place, paged, with their total and value
 *  below; `grouped`, a heading row before each group (เนื้อ, เนื้อปรุงสุก, วัตถุดิบ). */
function ItemTable({
  ws,
  title,
  sheet,
  grouped,
  rows,
  total,
  filters,
  edit,
  name,
}: {
  ws: Workspace;
  title: string;
  sheet: Sheet;
  grouped: boolean;
  /** The rows the filters left. */
  rows: InventoryRow[];
  /** The table's rows before the filters. */
  total: number;
  filters: string;
  edit: RowEdit;
  name: (item: Material) => ReactNode;
}) {
  const { db, today } = ws;
  const pagination = usePagination(rows.length, filters);
  const value = rows.reduce((a, row) => a + (row.value ?? 0), 0);
  const noCost = rows.some((row) => row.total > 0 && row.value === null);
  const page = rows.slice(pagination.start, pagination.end);
  return (
    <DayCard
      aria-label={title}
      title={title}
      className="md:[&_:is(td,th)]:px-2 [&_:is(td,th)+:is(td,th)]:border-l"
      aside={
        <>
          <SheetStatus db={db} sheet={sheet} today={today} />
          <Caption aria-live="polite">
            {rows.length} จาก {total} รายการ
          </Caption>
        </>
      }
    >
      <StockTable
        paginate={false}
        columns={columns}
        right={[...heads, transit, "รวม", "มูลค่า", "พออีก", "แก้ไข"]}
        wideOnly={wideOnly}
        foot={
          rows.length > 0 && (
            <tr>
              {columns.map((column) => (
                <td
                  key={column}
                  className={cn(
                    td,
                    tf,
                    "whitespace-nowrap",
                    column === "มูลค่า" && "text-right",
                    wide(column),
                  )}
                >
                  {column === "รายการ" && `รวม ${rows.length} รายการ`}
                  {column === "มูลค่า" && (
                    <>
                      {balanceBaht(value)}
                      {noCost && (
                        <span className="block text-caption font-normal text-text-secondary">
                          ยังไม่รวมบางรายการ
                        </span>
                      )}
                    </>
                  )}
                </td>
              ))}
            </tr>
          )
        }
      >
        {page.map((row, index) => {
          const { item } = row;
          // Meat is read only here: it is set on the Stock page.
          const editable = !isMeatItem(item.id) && !!item.sku;
          const open = editable && edit.editing(item.sku);
          const use = dailyUseOf(row);
          // A group's heading before its first row on the page.
          const heading = grouped && page[index - 1]?.item.group !== item.group;
          return (
            <Fragment key={item.id}>
              {heading && (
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
              <tr {...(editable ? edit.rowProps(item.sku) : {})}>
                <Cell
                  className={cn(
                    "font-mono whitespace-nowrap text-accent",
                    wide("รหัส"),
                  )}
                >
                  {codeOf(db, item) || none}
                </Cell>
                <Cell className="md:min-w-32">
                  {name(item)}
                  <span className="block text-caption text-text-secondary">
                    {[item.unit, item.removed && "ลบแล้ว"]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </Cell>
                {row.places.map((p) =>
                  open ? (
                    <BalanceInput
                      key={p.place}
                      edit={edit}
                      place={p.place}
                      name={item.name}
                    />
                  ) : (
                    <PlaceCell key={p.place} stock={p} unit={item.unit} />
                  ),
                )}
                <Cell right>{row.inTransit ? qty(row.inTransit) : none}</Cell>
                <Left n={row.total} />
                <Cell right className="max-md:hidden">
                  {row.value !== null ? (
                    balanceBaht(row.value)
                  ) : row.total ? (
                    <span className="text-caption text-text-secondary">
                      ยังไม่มีต้นทุน
                    </span>
                  ) : (
                    none
                  )}
                </Cell>
                <Cell right>{daysText(use > 0 ? row.total / use : null)}</Cell>
                <Cell right className="py-1.5">
                  {editable ? (
                    <StockRowActions
                      ws={ws}
                      edit={edit}
                      id={item.sku}
                      name={item.name}
                      // What the row shows, so only the places typed over change.
                      start={() =>
                        Object.fromEntries(
                          row.places.flatMap((p) => [
                            [p.place, String(p.balance)],
                            [`previous.${p.place}`, String(p.balance)],
                          ]),
                        )
                      }
                    />
                  ) : (
                    none
                  )}
                </Cell>
              </tr>
            </Fragment>
          );
        })}
        {rows.length === 0 && (
          <tr>
            <Cell
              colSpan={columns.length}
              className="py-8 text-center text-text-secondary"
            >
              {total ? "ไม่พบรายการที่ค้นหา" : "ยังไม่มีรายการ"}
            </Cell>
          </tr>
        )}
      </StockTable>
      <TablePagination total={rows.length} {...pagination} />
    </DayCard>
  );
}

/** One place of a row: red out (zero or below), amber below the minimum; the minimum and the
 *  days it lasts under the figure. */
function PlaceCell({ stock, unit }: { stock: PlaceStock; unit: string }) {
  const tone =
    stock.status === "out"
      ? "danger"
      : stock.status === "low"
        ? "warning"
        : undefined;
  return (
    <Cell right tone={tone}>
      {qty(stock.balance)}
      {/* Visible, not on hover: a phone has none. */}
      {/* Not by colour alone: the word too. */}
      {(stock.status === "out" || stock.status === "low") && (
        <span className="block text-caption font-semibold whitespace-nowrap">
          {stockStatuses[stock.status]}
        </span>
      )}
      <span className="block text-caption font-normal whitespace-nowrap text-text-secondary">
        ขั้นต่ำ {amount(stock.min, unit)}
        {stock.daysLeft !== null && ` · ${daysText(stock.daysLeft)}`}
      </span>
    </Cell>
  );
}

/** A line of 「ต้องเติม」: an item at a place out or below its minimum. */
function RefillRow({
  ws,
  stock,
  item,
  meat,
  name,
  onMin,
}: {
  ws: Workspace;
  stock: PlaceStock & { status: StockStatus | null };
  item: Material;
  meat: boolean;
  name: ReactNode;
  onMin: () => void;
}) {
  const { unit } = item;
  // From the central warehouse to a branch: not meat (sent from its PO รมควัน on Stock).
  const send = !meat && !!item.sku && branches.includes(stock.place);
  return (
    <tr>
      <Cell className="whitespace-nowrap">{placeLabel(stock.place)}</Cell>
      <Cell>
        <span className="inline-flex flex-wrap items-center gap-2">
          {name}
          {stock.status && <StatusBadge status={stock.status} />}
        </span>
      </Cell>
      <Left n={stock.balance} />
      <Cell right>
        <span className="inline-flex items-center gap-1">
          {amount(stock.min, unit)}
          {!stock.custom && (
            <span className="text-caption font-normal text-text-secondary">
              (ตั้งต้น)
            </span>
          )}
          <IconButton
            label={`ตั้งขั้นต่ำ ${item.name} ${placeLabel(stock.place)}`}
            icon={<Pencil size={14} />}
            onClick={onMin}
          />
        </span>
      </Cell>
      <Cell right className="max-md:hidden">
        {stock.dailyUse ? amount(stock.dailyUse, unit) : none}
      </Cell>
      <Cell right>{daysText(stock.daysLeft)}</Cell>
      <Cell right className="max-md:hidden">
        {stock.incoming ? amount(stock.incoming, unit) : none}
      </Cell>
      <Cell right>
        {stock.refill ? (
          amount(stock.refill, unit)
        ) : (
          <span className="text-caption font-normal text-text-secondary">
            {stock.incoming ? "ของที่กำลังมาพอแล้ว" : "—"}
          </span>
        )}
      </Cell>
      <Cell right className="py-1.5">
        {send ? (
          <Button
            size="sm"
            aria-label={`จัดสรร ${item.name} ไป${placeLabel(stock.place)}`}
            onClick={() =>
              ws.jot({
                kind: "transfer",
                values: {
                  item: item.name,
                  from: centralPlace,
                  to: stock.place,
                  ...(stock.refill > 0 && { qty: String(stock.refill) }),
                },
              })
            }
          >
            จัดสรร
          </Button>
        ) : (
          none
        )}
      </Cell>
    </tr>
  );
}
