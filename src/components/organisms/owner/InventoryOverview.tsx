"use client";

import { Fragment, useMemo, useState, type KeyboardEvent } from "react";
import { Check, Pencil, Plus, X } from "lucide-react";
import { Button } from "@/components/atoms/Button";
import { Input } from "@/components/atoms/Input";
import { Panel } from "@/components/atoms/Panel";
import { Select, type Option } from "@/components/atoms/Select";
import { Spinner } from "@/components/atoms/Spinner";
import { Stat } from "@/components/atoms/Stat";
import { Textarea } from "@/components/atoms/Textarea";
import { Caption, Muted } from "@/components/atoms/Text";
import { ActionWithError } from "@/components/molecules/ActionWithError";
import { DayCard } from "@/components/molecules/DayCard";
import { Dialog } from "@/components/molecules/Dialog";
import { EditCell } from "@/components/molecules/EditCell";
import { FileUploadField } from "@/components/molecules/FileUploadField";
import { FormField } from "@/components/molecules/FormField";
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
import { saveAttachment } from "@/lib/attachment-store";
import { baht, qty } from "@/lib/format";
import { attachmentFolder } from "@/lib/forms";
import { latestDatabase } from "@/lib/persistence";
import {
  adjustStock,
  centralPlace,
  isMeatItem,
  placeName,
  placesOf,
  shopProject,
  stockStatuses,
  supplyOrders,
  titles,
  type InventoryRow,
  type Material,
  type PlaceStock,
  type StockStatus,
  type Values,
} from "@/lib/store";
import { cn } from "@/lib/utils";
import { AddItemDialog } from "./AddItemDialog";
import { waitingOrders } from "./InventoryOrders";
import { balanceBaht } from "./MoneySummary";
import { figureGrid } from "./PlTable";
import { codeOf, groupLabels } from "./inventoryParts";

const anyOption = { value: "", label: "ทั้งหมด" };
const none = <Muted as="span">—</Muted>;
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

/** One balance the table edit changes: `before` is the balance the row showed. */
type Change = {
  sku: string;
  place: string;
  qty: string;
  before: number;
  name: string;
};
/** What the confirm asks for (T11): the reason, who counted and the evidence. */
type Count = { note: string; countedBy: string; file: File | null };

/**
 * A table of the overview edited whole: its 「แก้ไข」 turns every editable row's places into
 * balance fields at once, one table at a time. The draft holds only what was typed (by
 * `cellKey`), so it survives paging and the filters; a field starts from the balance its row
 * shows. `save` lists each typed balance that differs from the one shown (`asking`) for the
 * confirm, which asks for a reason, who counted and the evidence (T11); `confirm` sets them in
 * one save: a `stockAdjust` each as of today, with the balance shown as `before`. Nothing
 * changed closes the table; a refusal (`mutate`'s Thai message) is `error` and the confirm
 * stays open.
 */
function useTableEdit(ws: Workspace) {
  const [open, setOpen] = useState<{ table: string; draft: Values } | null>(
    null,
  );
  const [asking, setAsking] = useState<Change[] | null>(null);
  const { error, setError, run, saving } = useSaveMutation("บันทึกไม่สำเร็จ");
  const cancel = () => {
    // A save in flight is not dropped.
    if (saving) return;
    setError("");
    setAsking(null);
    setOpen(null);
  };
  const save = (rows: InventoryRow[]) => {
    if (!open) return;
    const changed = rows.flatMap(({ item, places }) =>
      editable(item)
        ? places.flatMap(({ place, balance }): Change[] => {
            const typed = open.draft[cellKey(item.code, place)];
            return typed !== undefined && Number(typed) !== balance
              ? [
                  {
                    sku: item.code,
                    place,
                    qty: typed,
                    before: balance,
                    name: item.name,
                  },
                ]
              : [];
          })
        : [],
    );
    if (!changed.length) return cancel();
    setError("");
    setAsking(changed);
  };
  const confirm = async ({ note, countedBy, file }: Count) => {
    if (!asking) return;
    // Uploaded once, even when a conflict makes `run` build the change again.
    let stored: string | undefined;
    const next = await run(async () => {
      const evidence: Values = file
        ? {
            attachment: file.name,
            attachmentStorageKey: (stored ??= await saveAttachment(
              file,
              attachmentFolder("stockAdjust", {}),
            )),
          }
        : {};
      return asking.reduce(
        (db, { sku, place, qty, before }) =>
          adjustStock(
            db,
            ws.account,
            {
              sku,
              place,
              qty,
              before: String(before),
              note: note.trim(),
              countedBy: countedBy.trim(),
              ...evidence,
            },
            ws.today,
          ),
        latestDatabase(),
      );
    });
    if (!next) return;
    ws.setToast("บันทึกแล้ว: ตั้งยอด");
    setAsking(null);
    setOpen(null);
  };
  return {
    /** The table being edited, or null. */
    table: open?.table ?? null,
    draft: open?.draft ?? {},
    /** The changes the confirm lists, or null while it is closed. */
    asking,
    error,
    setError,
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
    /** Back to the table, its draft kept. */
    back: () => {
      if (saving) return;
      setError("");
      setAsking(null);
    },
    confirm,
  };
}
type TableEdit = ReturnType<typeof useTableEdit>;

/** 「ภาพรวม Stock」: the stock's value, with 「ย้ายของ」 and 「สร้างสินค้าใหม่」; then every item at every place in
 *  two tables, each with its own search and filters: 「Stock」 (meat, cooked meat and
 *  ingredients, each under its group's heading) and 「Inventory」 (packaging), each with a
 *  「แก้ไข」 at its head that sets the balances of all its rows at once (not meat). */
export function InventoryOverview({
  ws,
  rows,
}: {
  ws: Workspace;
  rows: InventoryRow[];
}) {
  const [adding, setAdding] = useState(false);
  const edit = useTableEdit(ws);
  const waiting = useMemo(() => waitingOrders(supplyOrders(ws.db)), [ws.db]);
  // Worked out per rows, not on every keystroke of a filter or a balance field.
  // The costed rows only, as the two tables' footers add them; the rest are named (T07).
  const [value, noCost] = useMemo(
    () => [
      rows.reduce((a, row) => a + (row.value ?? 0), 0),
      rows
        .filter((row) => row.total !== 0 && row.value === null)
        .map((row) => row.item.name),
    ],
    [rows],
  );
  const table = (title: string, stock: boolean) => (
    <ItemTable
      ws={ws}
      title={title}
      groups={stock ? stockGroups : []}
      rows={rows.filter((row) => inStock(row) === stock)}
      edit={edit}
    />
  );

  return (
    <div className="flex flex-col gap-4">
      <Panel className={figureGrid} aria-label="สรุป Stock">
        <Stat
          label="มูลค่า Stock รวม"
          value={balanceBaht(value)}
          note={
            noCost.length > 0 &&
            (noCost.length <= 3 ? (
              `เฉพาะรายการที่มีต้นทุน · ยังไม่มีต้นทุน: ${noCost.join(", ")}`
            ) : (
              <details>
                <summary className="cursor-pointer">
                  เฉพาะรายการที่มีต้นทุน · ยังไม่มีต้นทุน {noCost.length} รายการ
                </summary>
                {noCost.join(", ")}
              </details>
            ))
          }
        />
        <Stat
          label="PO รอรับของ"
          value={`${waiting.count} ใบ`}
          note={
            <>
              มูลค่า <span className="text-accent">{baht(waiting.value)}</span>
              {" · "}
              <Button
                variant="link"
                className="text-caption"
                onClick={() => ws.setStockSection("orders")}
              >
                ดูใบสั่งซื้อ
              </Button>
            </>
          }
        />
        {/* The page's buttons: 「ย้ายของ」 (the shell draws no jot button here) and 「สร้างสินค้าใหม่」. */}
        <div
          role="group"
          aria-label="จัดการสต๊อก"
          className="flex flex-wrap gap-2 max-md:col-span-2"
        >
          <div role="group" aria-label="จดบันทึก" className="flex flex-1">
            <Button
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
            icon={<Plus />}
            className="flex-1 whitespace-nowrap"
            onClick={() => setAdding(true)}
          >
            สร้างสินค้าใหม่
          </Button>
          {/* UX-05: goods of an item that exists come in as Accounting's expense form,
              for the shop project (the purchases stock counts) into the central warehouse. */}
          <Button
            variant="primary"
            icon={<Plus />}
            className="flex-1 whitespace-nowrap"
            disabled={!ws.loaded}
            onClick={() =>
              ws.jot({
                kind: "expense",
                values: {
                  purpose: "project",
                  project: shopProject,
                  warehouse: centralPlace,
                },
              })
            }
          >
            รับของเข้า
          </Button>
        </div>
      </Panel>

      {table("Stock", true)}
      {table("Inventory", false)}
      {adding && <AddItemDialog ws={ws} onClose={() => setAdding(false)} />}
      {edit.asking && <CountDialog edit={edit} config={ws.db.config} />}
    </div>
  );
}

/** A table card of the overview: its own search and filters, then its rows at every place, paged,
 *  with their total and value below. With `groups` (more than one), a 「ประเภท」 filter and a
 *  heading row before each group (เนื้อ, เนื้อปรุงสุก, วัตถุดิบ). */
function ItemTable({
  ws,
  title,
  groups,
  rows: all,
  edit,
}: {
  ws: Workspace;
  title: string;
  /** The groups the table holds; none, no 「ประเภท」 filter and no group headings. */
  groups: Option[];
  /** The table's rows, before its search and filters. */
  rows: InventoryRow[];
  edit: TableEdit;
}) {
  const { db } = ws;
  // The places the rows hold (`inventoryOverview`): the central warehouse, then every point.
  const placeIds = placesOf(db.config);
  const heads = placeIds.map((p) => placeName(db.config, p));
  const columns = ["รหัส", "รายการ", ...heads, "รวม", "มูลค่า"];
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
  const noCost = rows.some((row) => row.total !== 0 && row.value === null);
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
      edit.save(all);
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
                ...placeIds.map((value) => ({
                  value,
                  label: placeName(db.config, value),
                })),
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
            <Caption aria-live="polite">
              {rows.length} จาก {total} รายการ
            </Caption>
            {/* At the card's head, so a phone reaches it without scrolling to a row. */}
            <ActionWithError
              data-edit-actions=""
              error={editing && !edit.asking ? edit.error : undefined}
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
                    onClick={() => edit.save(all)}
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
                    <span className="font-semibold">
                      {item.name}
                      {item.unit && ` (${item.unit})`}
                    </span>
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
                            label={`ยอดคงเหลือ${placeName(db.config, p.place)} ${item.name}`}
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

/** One place of a row: red with the word หมด at zero or below; under it, what is on its way
 *  there (ระหว่างส่ง) and what its receipts came up short (ค้างตรวจ), when not 0 (T10). */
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
      {!!stock.incoming && (
        <span className="block text-caption whitespace-nowrap text-text-secondary">
          ระหว่างส่ง {qty(stock.incoming)}
        </span>
      )}
      {!!stock.toCheck && (
        <span className="block text-caption whitespace-nowrap text-warning">
          ค้างตรวจ {qty(stock.toCheck)}
        </span>
      )}
    </Cell>
  );
}

/** 「ยืนยันตั้งยอด」 (T11): each balance the table edit changes, before → after, then the
 *  reason (required), who counted and the evidence; 「ยืนยัน」 saves them all. */
function CountDialog({ edit, config }: { edit: TableEdit; config: Values }) {
  const [count, setCount] = useState<Count>({
    note: "",
    countedBy: "",
    file: null,
  });
  const change = (next: Partial<Count>) => {
    edit.setError("");
    setCount((last) => ({ ...last, ...next }));
  };
  return (
    <Dialog size="sm" title="ยืนยันตั้งยอด" onClose={edit.back}>
      <form
        className="flex min-h-0 flex-auto flex-col"
        onSubmit={(event) => {
          event.preventDefault();
          void edit.confirm(count);
        }}
      >
        <div className="grid min-h-0 scroll-area gap-4 overflow-y-auto px-6.5 py-5 max-md:px-4">
          <ul aria-label="ยอดที่เปลี่ยน" className="m-0 grid gap-1.5 p-0">
            {edit.asking?.map((c) => (
              <li
                key={cellKey(c.sku, c.place)}
                className="flex flex-wrap justify-between gap-x-3"
              >
                <span>
                  {c.name} · {placeName(config, c.place)}
                </span>
                <span className="whitespace-nowrap tabular-nums">
                  {qty(c.before)} → {qty(Number(c.qty))}
                </span>
              </li>
            ))}
          </ul>
          <FormField label="เหตุผล">
            <Textarea
              aria-label="เหตุผล"
              variant="form"
              required
              rows={2}
              value={count.note}
              onChange={(event) => change({ note: event.target.value })}
            />
          </FormField>
          <FormField label="ผู้นับ" optional>
            <Input
              aria-label="ผู้นับ"
              variant="form"
              value={count.countedBy}
              onChange={(event) => change({ countedBy: event.target.value })}
            />
          </FormField>
          <FileUploadField
            label="หลักฐานการนับ"
            optional
            accept=".pdf,.png,.jpg,.jpeg,.webp,.heic,.heif"
            maxBytes={2 * 1024 * 1024}
            oversizeMessage="ไฟล์ใหญ่เกิน 2 MB กรุณาเลือกไฟล์ที่เล็กกว่านี้"
            fileName={count.file?.name}
            onFile={(file) => change({ file })}
          />
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-3 border-t border-border px-6.5 py-3 max-md:px-4">
          {edit.error && (
            <span role="alert" className="mr-auto text-body-sm text-danger">
              {edit.error}
            </span>
          )}
          <Button
            tone="danger"
            type="button"
            disabled={edit.saving}
            onClick={edit.back}
          >
            ยกเลิก
          </Button>
          <Button
            tone="success"
            type="submit"
            variant="primary"
            disabled={!count.note.trim() || edit.saving}
            icon={edit.saving ? <Spinner /> : undefined}
          >
            ยืนยัน
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
