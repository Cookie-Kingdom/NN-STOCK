"use client";

import {
  Fragment,
  useMemo,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { Check, Pencil, Plus, X } from "lucide-react";
import { Button } from "@/components/atoms/Button";
import { Input } from "@/components/atoms/Input";
import { Panel } from "@/components/atoms/Panel";
import { Select, type Option } from "@/components/atoms/Select";
import { Spinner } from "@/components/atoms/Spinner";
import { Stat } from "@/components/atoms/Stat";
import { Caption, Muted } from "@/components/atoms/Text";
import { ActionWithError } from "@/components/molecules/ActionWithError";
import { DayCard } from "@/components/molecules/DayCard";
import { EditCell } from "@/components/molecules/EditCell";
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
import { useSaveMutation } from "@/components/organisms/shared/useSaveMutation";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { qty } from "@/lib/format";
import { latestDatabase } from "@/lib/persistence";
import {
  adjustStock,
  isMeatItem,
  placeLabel,
  places,
  stockStatuses,
  titles,
  type Entry,
  type InventoryRow,
  type Material,
  type PlaceStock,
  type Sheet,
  type StockStatus,
  type Values,
} from "@/lib/store";
import { cn } from "@/lib/utils";
import { AddItemDialog } from "./AddItemDialog";
import { balanceBaht } from "./MoneySummary";
import { SheetStatus } from "./OwnerMeatStock";
import { figureGrid } from "./PlTable";
import { StockNotes } from "./StockNotes";
import { codeOf, groupLabels } from "./inventoryParts";

const heads = places.map(placeLabel);
const anyOption = { value: "", label: "ทั้งหมด" };
const none = <Muted as="span">—</Muted>;
const columns = ["รหัส", "รายการ", ...heads, "รวม", "มูลค่า"];
const wideOnly = ["รหัส", "มูลค่า"];
const wide = (column: string) => wideOnly.includes(column) && "max-md:hidden";
const statuses: StockStatus[] = ["out", "ok"];
/** A row is หมด with nothing in the shop (every place). */
const statusOf = (row: InventoryRow): StockStatus =>
  row.total <= 0 ? "out" : "ok";
/** The 「Stock」 table's groups: meat, cooked meat and ingredients; packaging is 「Inventory」's. */
const stockGroup = (group: string) => group !== "material";
const inStock = (row: InventoryRow) => stockGroup(row.item.group);
/** The 「Stock」 table's 「ประเภท」 choices. */
const stockGroups = Object.entries(groupLabels)
  .filter(([group]) => stockGroup(group))
  .map(([value, label]) => ({ value, label }));
/** Meat is read only here: it is set on the Stock page. */
const editable = (item: Material) => !isMeatItem(item.id) && !!item.code;
/** A balance field's key in a table's draft. */
const cellKey = (sku: string, place: string) => `${sku}|${place}`;

/**
 * A table of the overview edited whole: its 「แก้ไข」 turns every editable row's places into
 * balance fields at once, one table at a time. The draft holds only what was typed (by
 * `cellKey`), so it survives paging and the filters; a field starts from the balance its row
 * shows. `save` sets, in one save, each typed balance that differs from the one shown: a
 * `stockAdjust` as of today. Nothing changed closes the table; a refusal (`mutate`'s Thai
 * message) is `error` and the table stays open.
 */
function useTableEdit(ws: Workspace) {
  const [open, setOpen] = useState<{ table: string; draft: Values } | null>(
    null,
  );
  const { error, setError, run, saving } = useSaveMutation("บันทึกไม่สำเร็จ");
  const cancel = () => {
    // A save in flight is not dropped.
    if (saving) return;
    setError("");
    setOpen(null);
  };
  const save = async (rows: InventoryRow[]) => {
    if (!open) return;
    const changed = rows.flatMap(({ item, places }) =>
      editable(item)
        ? places.flatMap(({ place, balance }) => {
            const typed = open.draft[cellKey(item.code, place)];
            return typed !== undefined && Number(typed) !== balance
              ? [{ sku: item.code, place, qty: typed }]
              : [];
          })
        : [],
    );
    if (!changed.length) return cancel();
    const next = await run(() =>
      changed.reduce(
        (db, change) =>
          adjustStock(
            db,
            ws.account,
            { ...change, note: "ปรับยอดจากตาราง" },
            ws.today,
          ),
        latestDatabase(),
      ),
    );
    if (!next) return;
    ws.setToast("บันทึกแล้ว: ตั้งยอด");
    setOpen(null);
  };
  return {
    /** The table being edited, or null. */
    table: open?.table ?? null,
    draft: open?.draft ?? {},
    error,
    saving,
    start: (table: string) => {
      setError("");
      setOpen({ table, draft: {} });
    },
    set: (key: string, value: string) => {
      setError("");
      setOpen(
        (last) => last && { ...last, draft: { ...last.draft, [key]: value } },
      );
    },
    cancel,
    save,
  };
}
type TableEdit = ReturnType<typeof useTableEdit>;

/** 「ภาพรวม Stock」: the stock's value, with 「จัดสรรสินค้า」 and 「เพิ่มรายการ」; then every item at every place in
 *  two tables, each with its own search and filters: 「Stock」 (meat, cooked meat and
 *  ingredients, each under its group's heading) and 「Inventory」 (packaging), each with a
 *  「แก้ไข」 at its head that sets the balances of all its rows at once (not meat). An item's name opens its 「ประวัติรายการ」. */
export function InventoryOverview({
  ws,
  rows,
  onItem,
}: {
  ws: Workspace;
  rows: InventoryRow[];
  onItem: (itemId: string) => void;
}) {
  const [adding, setAdding] = useState(false);
  const edit = useTableEdit(ws);
  // Worked out per rows, not on every keystroke of a filter or a balance field.
  const value = useMemo(
    () => rows.reduce((a, row) => a + (row.value ?? 0), 0),
    [rows],
  );
  // Every move or set balance of a coded item (meat's included: its set balances carry its code).
  const fedBy = (e: Entry) =>
    (e.kind === "transfer" || e.kind === "stockAdjust") && !!e.values.sku;
  /** The item's name, opening its 「ประวัติรายการ」. */
  const name = (item: Material) => (
    <button
      type="button"
      aria-label={`ดูประวัติ ${item.name}`}
      className="text-left font-semibold text-accent hover:underline"
      onClick={() => onItem(item.id)}
    >
      {item.name}
      {item.unit && ` (${item.unit})`}
    </button>
  );
  const table = (title: string, stock: boolean) => (
    <ItemTable
      ws={ws}
      title={title}
      sheet={stock ? "meat" : "materials"}
      groups={stock ? stockGroups : []}
      rows={rows.filter((row) => inStock(row) === stock)}
      edit={edit}
      name={name}
    />
  );

  return (
    <div className="flex flex-col gap-4">
      <Panel className={figureGrid} aria-label="สรุป Stock">
        <Stat label="มูลค่า Stock รวม" value={balanceBaht(value)} />
        {/* The page's buttons: 「จัดสรรสินค้า」 (the shell draws no jot button here) and 「เพิ่มรายการ」. */}
        <div
          role="group"
          aria-label="เพิ่มรายการ"
          className="flex flex-wrap gap-2 max-md:col-span-2"
        >
          <div role="group" aria-label="จดบันทึก" className="flex flex-1">
            <Button
              variant="primary"
              icon={<Plus />}
              className="flex-1 whitespace-nowrap"
              // Not while the seed stands in for the server payload: a form would read it.
              disabled={!ws.loaded}
              onClick={() => ws.jot({ kind: "transfer" })}
            >
              {titles.transfer}
            </Button>
          </div>
          <Button
            variant="primary"
            icon={<Plus />}
            className="flex-1 whitespace-nowrap"
            onClick={() => setAdding(true)}
          >
            เพิ่มรายการ
          </Button>
        </div>
      </Panel>

      {table("Stock", true)}
      {table("Inventory", false)}
      <StockNotes ws={ws} title="บันทึกการจัดสรรและปรับยอด" pick={fedBy} />
      {adding && <AddItemDialog ws={ws} onClose={() => setAdding(false)} />}
    </div>
  );
}

/** A table card of the overview: its own search and filters, then its rows at every place, paged,
 *  with their total and value below. With `groups` (more than one), a 「ประเภท」 filter and a
 *  heading row before each group (เนื้อ, เนื้อปรุงสุก, วัตถุดิบ). */
function ItemTable({
  ws,
  title,
  sheet,
  groups,
  rows: all,
  edit,
  name,
}: {
  ws: Workspace;
  title: string;
  sheet: Sheet;
  /** The groups the table holds; none, no 「ประเภท」 filter and no group headings. */
  groups: Option[];
  /** The table's rows, before its search and filters. */
  rows: InventoryRow[];
  edit: TableEdit;
  name: (item: Material) => ReactNode;
}) {
  const { db, today } = ws;
  const [search, setSearch] = useState("");
  const [group, setGroup] = useState("");
  const [status, setStatus] = useState("");
  const [place, setPlace] = useState("");
  const word = search.trim().toLowerCase();
  const grouped = groups.length > 0;
  const total = all.length;
  const rows = all.filter(
    (row) =>
      (!group || row.item.group === group) &&
      (!status || statusOf(row) === status) &&
      (!place || row.places.find((p) => p.place === place)?.balance !== 0) &&
      (!word ||
        [row.item.name, codeOf(db, row.item)].some((text) =>
          text.toLowerCase().includes(word),
        )),
  );
  const pagination = usePagination(
    rows.length,
    [group, status, place, word].join("|"),
  );
  const value = rows.reduce((a, row) => a + (row.value ?? 0), 0);
  const noCost = rows.some((row) => row.total > 0 && row.value === null);
  const page = rows.slice(pagination.start, pagination.end);
  const editing = edit.table === title;
  // In a balance field: Escape drops the drafts, Enter saves; Escape on the edit buttons
  // drops them too. Not in the search or the filters.
  const onKeyDown = (event: KeyboardEvent) => {
    // A list open in the card handles its own keys first.
    if (!editing || edit.saving || event.defaultPrevented) return;
    const target = event.target as HTMLElement;
    const field = target instanceof HTMLInputElement && !!target.closest("td");
    if (
      event.key === "Escape" &&
      (field || target.closest("[data-edit-actions]"))
    ) {
      event.preventDefault();
      edit.cancel();
    } else if (event.key === "Enter" && field) {
      event.preventDefault();
      void edit.save(all);
    }
  };
  return (
    <div className="flex flex-col gap-4">
      {/* Above its table's card, like the branch's Inventory search. */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <Input
          type="search"
          variant="filter"
          aria-label={`ค้นหา ${title}`}
          placeholder="ค้นหารายการ หรือรหัส"
          className="min-w-64 flex-1 max-md:basis-full"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        {/* One block, so the dropdowns wrap together under the search, never split. */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          {/* Each control named with its table's, like the search: both tables have them. */}
          {grouped && (
            <TableFilter label="ประเภท">
              <Select
                variant="filter"
                aria-label={`ประเภท ${title}`}
                value={group}
                onChange={setGroup}
                options={[anyOption, ...groups]}
              />
            </TableFilter>
          )}
          <TableFilter label="สถานะ">
            <Select
              variant="filter"
              aria-label={`สถานะ ${title}`}
              value={status}
              onChange={setStatus}
              options={[
                anyOption,
                ...statuses.map((value) => ({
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
              aria-label={`ที่เก็บ ${title}`}
              value={place}
              onChange={setPlace}
              options={[
                anyOption,
                ...places.map((value) => ({ value, label: placeLabel(value) })),
              ]}
            />
          </TableFilter>
        </div>
      </div>
      <DayCard
        aria-label={title}
        title={title}
        className="md:[&_:is(td,th)]:px-2 [&_:is(td,th)+:is(td,th)]:border-l"
        data-editing={editing ? "" : undefined}
        onKeyDown={onKeyDown}
        aside={
          <>
            <SheetStatus db={db} sheet={sheet} today={today} />
            <Caption aria-live="polite">
              {rows.length} จาก {total} รายการ
            </Caption>
            {/* At the card's head, so a phone reaches it without scrolling to a row. */}
            <ActionWithError
              data-edit-actions=""
              error={editing ? edit.error : undefined}
              errorClassName="max-w-64 whitespace-normal text-right"
            >
              {editing ? (
                <span className="inline-flex gap-1.5">
                  <Button
                    size="sm"
                    tone="danger"
                    icon={<X aria-hidden />}
                    aria-label={`ยกเลิก ${title}`}
                    disabled={edit.saving}
                    onClick={edit.cancel}
                  >
                    ยกเลิก
                  </Button>
                  <Button
                    size="sm"
                    variant="primary"
                    tone="success"
                    icon={edit.saving ? <Spinner /> : <Check aria-hidden />}
                    aria-label={`บันทึก ${title}`}
                    disabled={edit.saving}
                    onClick={() => void edit.save(all)}
                  >
                    บันทึก
                  </Button>
                </span>
              ) : (
                <Button
                  size="sm"
                  icon={<Pencil aria-hidden />}
                  aria-label={`แก้ไข ${title}`}
                  // One table at a time.
                  disabled={edit.table !== null}
                  onClick={() => edit.start(title)}
                >
                  แก้ไข
                </Button>
              )}
            </ActionWithError>
          </>
        }
      >
        <StockTable
          paginate={false}
          columns={columns}
          right={[...heads, "รวม", "มูลค่า"]}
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
            const open = editing && editable(item);
            // A group's heading before its first row on the page.
            const heading =
              grouped && page[index - 1]?.item.group !== item.group;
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
                <tr>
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
                    {item.removed && (
                      <span className="block text-caption text-text-secondary">
                        ลบแล้ว
                      </span>
                    )}
                  </Cell>
                  {row.places.map((p) =>
                    open ? (
                      // Room for a 7-digit figure: the whole table opens at once, so no read
                      // width (EditCell's floor) holds the column open.
                      <Cell key={p.place} right className="min-w-28">
                        {/* A native fieldset turns the field off during the save. */}
                        <fieldset disabled={edit.saving} className="contents">
                          <EditCell
                            editing
                            type="number"
                            label={`ยอดคงเหลือ${placeLabel(p.place)} ${item.name}`}
                            value={
                              edit.draft[cellKey(item.code, p.place)] ??
                              String(p.balance)
                            }
                            onChange={(value) =>
                              edit.set(cellKey(item.code, p.place), value)
                            }
                          />
                        </fieldset>
                      </Cell>
                    ) : (
                      <PlaceCell key={p.place} stock={p} />
                    ),
                  )}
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
    </div>
  );
}

/** One place of a row: red with the word หมด at zero or below. */
function PlaceCell({ stock }: { stock: PlaceStock }) {
  const out = stock.status === "out";
  return (
    <Cell right tone={out ? "danger" : undefined}>
      {qty(stock.balance)}
      {/* Not by colour alone: the word too. */}
      {out && (
        <span className="block text-caption font-semibold whitespace-nowrap">
          {stockStatuses.out}
        </span>
      )}
    </Cell>
  );
}
