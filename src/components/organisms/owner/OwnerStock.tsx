"use client";

import { useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { Badge } from "@/components/atoms/Badge";
import { Button } from "@/components/atoms/Button";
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
import { useRowEdit } from "@/components/organisms/shared/useRowEdit";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { dateLabel, plainNumber } from "@/lib/format";
import {
  branchItem,
  branches,
  ingredientList,
  materialList,
  placeLabel,
  places,
  placesOf,
  projectAssets,
  shopProject,
  stockLines,
  titles,
  type Entry,
  type Material,
  type ProjectAsset,
} from "@/lib/store";
import { Money, Quantity } from "@/lib/units";
import { cn } from "@/lib/utils";
import { SheetCells, SheetStatus, WasteWeekCard } from "./OwnerMeatStock";
import { figureGrid } from "./PlTable";
import { StockNotes, notedAt } from "./StockNotes";
import {
  BalanceInput,
  StockRowActions,
  balancesOf,
  setBalances,
} from "./StockRowEdit";

const transit = "ระหว่างส่ง";
// What it is, where it is, its purchase details.
const what = ["SKU", "รายการ", "รายละเอียด / สเปก"];
const cost = ["ผู้ขาย / ผู้ให้บริการ", "วันที่ซื้อล่าสุด", "จำนวนซื้อ"];
const action = "แก้ไข";
const all = { value: "", label: "ทั้งหมด" };
/** The สถานะ filter: whether a material is left anywhere (or was never set), and a balance
 *  below zero. */
const negative = "ติดลบ";
const unset = "ยังไม่ตั้งยอด";
const statuses = ["พร้อมใช้", "หมด", unset, negative];
const none = <Muted as="span">—</Muted>;
const blank = <Cell right>{none}</Cell>;
/** What was sent and waits for the branch to confirm: a dash with nothing on its way. */
const Transit = ({ n }: { n: Quantity }) => (
  <Cell right>{n.isZero() ? none : n.digits()}</Cell>
);

/** The purchase figures of an item nothing was bought of. */
const neverBought = {
  vendor: "",
  lastDate: "",
  qty: null,
  paid: Money.zero,
  times: 0,
};

/** A row of the table: what was bought under its SKU (`times` 0: never), its ประเภทสินค้า,
 *  for a row of the material list the `material` (a branch's cell is then its daily sheet's),
 *  and what it holds at every place and on its way (`held`, by the place or `transit`). `unset`: a
 *  material no branch ever set or moved (`branchItem`'s `set`), with none in the central
 *  warehouse or on its way: its 0 is no figure yet. */
type Row = ProjectAsset & {
  type: string;
  material?: Material;
  held: Record<string, Quantity>;
  /** A material's daily sheet at each branch (`branchItem`); none for anything else. */
  sheets: Map<string, ReturnType<typeof branchItem>>;
  unset: boolean;
};

/** Inventory as the Owner sees it: everything owned and where it is, in one table with a row per item (its SKU) and a column per place (`places`). A row of the material list holds
 *  at a branch what its daily sheet says is left, with today's waste (V2-CAL-10), the day's
 *  status of each branch at the table's head and the waste of the last 7 days under it;
 *  packaging Accounting bought, for the company or a project
 *  (`projectAssets`), its SKU's balance at every place
 *  (`stockLines`); a material that was also bought is one row with both. A search and the
 *  ประเภท, สถานะ and ที่เก็บ filters over it, the totals of the rows shown at its foot. A
 *  purchase is jotted on Accounting, a move between places with 「จัดสรรสินค้า」 (`transfer`)
 *  beside the figures, and a branch saves its sheet on its own Inventory page. The Owner sets a
 *  row's balances in the row itself (「แก้ไข」: a field per place, the day and a reason,
 *  `adjustStock`) and edits or deletes the moves in the
 *  notes under the table (`StockNotes`). The meat and the ingredients are on the Stock page
 *  (`OwnerMeatStock`). With `project`, that project's page: the balances and notes of its own
 *  places alone, and what was bought at its own cost; one with no branches lists only what it
 *  bought or was ever sent. */
export function OwnerStock({
  ws,
  project,
}: {
  ws: Workspace;
  project?: string;
}) {
  const { db, today } = ws;
  /** Whether a branch is shown: only one saves sheets, wastes and waits for a transfer. */
  const branched = !project || project === shopProject;
  const spots = useMemo(
    () => (project ? placesOf(project) : places(db.config)),
    [db.config, project],
  );
  const heads = spots.map((p) => placeLabel(db.config, p));
  // One place alone, with nothing on its way, is its own total.
  const where = [...heads, ...(branched ? [transit, "รวม"] : []), "สถานะ"];
  const [search, setSearch] = useState("");
  const [type, setType] = useState("");
  const [status, setStatus] = useState("");
  const [picked, setPlace] = useState("");
  // A place whose project was deleted since it was picked reads as ทั้งหมด.
  const place = [...spots, transit].includes(picked) ? picked : "";
  const edit = useRowEdit(
    (sku, draft) => setBalances(ws, sku, draft),
    () => ws.setToast("บันทึกแล้ว: ตั้งยอด"),
  );
  // The whole log is read here: worked out once per db and day, not per keystroke.
  const { lines, bought, ingredients, rows } = useMemo(() => {
    const lines = new Map(
      stockLines(db, today).map((line) => [line.sku, line]),
    );
    // An ingredient's row is on the Stock page, with the meat; its money still counts here.
    const ingredients = new Set(ingredientList(db.config).map((i) => i.sku));
    const boughtBy = (owner?: string) => {
      const bought = new Map<string, Omit<Row, "held" | "sheets" | "unset">>();
      for (const group of projectAssets(db, owner))
        for (const asset of group.rows) {
          const row = bought.get(asset.key);
          // One row per item: bought under a second ประเภท, it adds to the first.
          if (row) {
            row.paid = row.paid.plus(asset.paid);
            row.times += asset.times;
            if (asset.qty) row.qty = row.qty?.plus(asset.qty) ?? asset.qty;
          } else
            bought.set(asset.key, {
              ...asset,
              type: group.type || "ไม่ระบุประเภท",
            });
        }
      return bought;
    };
    const bought = boughtBy(project);
    // A project's page also lists what another owner bought and moved here, with no purchase.
    const listed = new Map(bought);
    if (project)
      for (const [key, row] of boughtBy())
        if (!listed.has(key)) listed.set(key, { ...row, ...neverBought });
    const materials = materialList(db);
    const rows: Row[] = [
      ...materials.map((m) => ({
        // "" until the materials list is saved again (a list stored before SKUs): nothing was
        // bought or moved under it.
        ...((m.sku && listed.get(m.sku)) || {
          key: m.id,
          sku: m.sku,
          detail: "",
          ...neverBought,
          type: "วัสดุ",
        }),
        item: m.name,
        material: m,
      })),
      ...[...listed.values()].filter(
        (row) =>
          !ingredients.has(row.sku) &&
          (!row.sku || materials.every((m) => m.sku !== row.sku)),
      ),
    ]
      .map((row) => {
        // None for a row without a SKU, or one with no quantity ever typed.
        const line = lines.get(row.sku);
        const { material } = row;
        // A material: each branch's daily sheet; a project's own place reads the same way.
        const sheets = new Map(
          material
            ? (project ? placesOf(project) : branches).map((b) => [
                b,
                branchItem(db, b, material.id, today),
              ])
            : [],
        );
        const zero = Quantity.zero(material?.unit);
        const held: Row["held"] = {
          ...Object.fromEntries(
            spots.map((p) => [
              p,
              sheets.get(p)?.remaining ?? line?.at[p] ?? zero,
            ]),
          ),
          [transit]: (branched && line?.inTransit) || zero,
        };
        return {
          ...row,
          held,
          sheets,
          unset:
            !!material &&
            [...sheets.values()].every((sheet) => !sheet.set) &&
            Object.values(held).every((n) => n.isZero()),
        };
      })
      // A material deleted in Settings, or any on the page of a project with no daily sheets,
      // only while it has a figure or a purchase.
      .filter(
        (row) =>
          !((row.material?.removed || !branched) && row.unset && !row.times),
      )
      // Nor, on a project's page, an item it neither bought nor holds.
      .filter(
        (row) =>
          !project ||
          row.material ||
          row.times ||
          Object.values(row.held).some((n) => !n.isZero()),
      );
    return { lines, bought, ingredients, rows };
  }, [db, today, project, branched, spots]);
  /** The moves of a SKU the Stock page does not list (an ingredient's are there). */
  const fedBy = (e: Entry) =>
    (e.kind === "transfer" || e.kind === "stockAdjust") &&
    !!e.values.sku &&
    !ingredients.has(e.values.sku) &&
    (!project || notedAt(e, spots));
  const totalOf = (row: Row) => Quantity.sum(Object.values(row.held));
  /** A material's status; "" for anything else. */
  const statusOf = (row: Row) =>
    !row.material
      ? ""
      : row.unset
        ? unset
        : totalOf(row).isPositive()
          ? "พร้อมใช้"
          : "หมด";
  const types = [...new Set(rows.map((row) => row.type))];
  const word = search.trim().toLowerCase();
  const shown = rows.filter(
    (row) =>
      (!type || row.type === type) &&
      (!status ||
        (status === negative
          ? Object.values(row.held).some((n) => n.isNegative())
          : statusOf(row) === status)) &&
      (!place || !row.held[place].isZero()) &&
      (!word ||
        [row.item, row.sku, row.detail, row.vendor].some((text) =>
          text.toLowerCase().includes(word),
        )),
  );
  const pagination = usePagination(
    shown.length,
    [type, status, place, word].join("|"),
  );
  const columns = [...what, ...where, ...cost, action];
  // A phone keeps the name and where it is.
  const wideOnly = ["SKU", "รายละเอียด / สเปก", ...cost];
  const wide = (column: string) => wideOnly.includes(column) && "max-xl:hidden";

  return (
    <div className="flex flex-col gap-4">
      <Panel className={figureGrid} aria-label="สรุปวัสดุบรรจุภัณฑ์">
        <Stat
          label="มูลค่าวัสดุบรรจุภัณฑ์ที่ซื้อเข้า"
          value={Money.sum(
            [...bought.values()].map((row) => row.paid),
          ).format()}
        />
        <Stat
          label="วัสดุบรรจุภัณฑ์ที่ซื้อ"
          value={`${plainNumber(bought.size)} รายการ`}
          note={
            <Badge>
              {plainNumber(
                new Set([...bought.values()].map((row) => row.type)).size,
              )}{" "}
              ประเภท
            </Badge>
          }
        />
        {/* The page's jot button (the shell draws none here): a tile of the row, so it is
            as easy to find as the figures. */}
        <div
          role="group"
          aria-label="จดบันทึก"
          className="grid max-md:col-span-2"
        >
          <Button
            variant="primary"
            icon={<Plus />}
            className="h-full"
            onClick={() =>
              ws.jot({
                kind: "transfer",
                // A project of one place sends to it, until another is picked.
                values: branched ? undefined : { to: project! },
              })
            }
          >
            {titles.transfer}
          </Button>
        </div>
      </Panel>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <Input
          type="search"
          variant="filter"
          aria-label="ค้นหา"
          placeholder="ค้นหารายการ หรือ SKU"
          className="min-w-64 flex-1 max-md:basis-full"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        {/* A phone: a label column and full-width selects. Wider: the three on one row. */}
        <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 max-md:basis-full md:flex md:gap-x-5">
          <TableFilter label="ประเภท" className="max-md:contents">
            <Select
              variant="filter"
              className="max-md:flex-1"
              value={type}
              onChange={setType}
              options={[all, ...types.map((value) => ({ value }))]}
            />
          </TableFilter>
          <TableFilter label="สถานะ" className="max-md:contents">
            <Select
              variant="filter"
              className="max-md:flex-1"
              value={status}
              onChange={setStatus}
              options={[all, ...statuses.map((value) => ({ value }))]}
            />
          </TableFilter>
          {/* The rows that hold something there (a balance that is not zero). */}
          <TableFilter label="ที่เก็บ" className="max-md:contents">
            <Select
              variant="filter"
              className="max-md:flex-1"
              value={place}
              onChange={setPlace}
              options={[
                all,
                ...spots.map((value, i) => ({ value, label: heads[i] })),
                ...(branched ? [{ value: transit }] : []),
              ]}
            />
          </TableFilter>
        </div>
      </div>
      <DayCard
        aria-label="รายการทั้งหมด"
        title="รายการทั้งหมด"
        // Many columns (one per place): tighter cells, and a light rule between them.
        className="md:[&_:is(td,th)]:px-2 [&_:is(td,th)+:is(td,th)]:border-l"
        aside={
          <>
            {branched && (
              <SheetStatus db={db} sheet="materials" today={today} />
            )}
            <Caption aria-live="polite">
              {shown.length} จาก {rows.length} รายการ
            </Caption>
          </>
        }
      >
        <StockTable
          paginate={false}
          columns={columns}
          right={[...heads, transit, "รวม", "จำนวนซื้อ", action]}
          wideOnly={wideOnly}
          wideAt="xl"
          foot={
            shown.length > 0 && (
              <tr>
                {columns.map((column) => (
                  <td
                    key={column}
                    className={cn(td, tf, "whitespace-nowrap", wide(column))}
                  >
                    {column === "รายการ" && `รวม ${shown.length} รายการ`}
                  </td>
                ))}
              </tr>
            )
          }
        >
          {shown.slice(pagination.start, pagination.end).map((row) => {
            const line = lines.get(row.sku);
            const open = !!row.sku && edit.editing(row.sku);
            const input = (place: string) => (
              <BalanceInput
                key={place}
                db={db}
                edit={edit}
                place={place}
                name={row.item}
              />
            );
            return (
              <tr key={row.key} {...(row.sku ? edit.rowProps(row.sku) : {})}>
                <Cell
                  className={cn(
                    "font-mono whitespace-nowrap text-accent",
                    wide("SKU"),
                  )}
                >
                  {row.sku || none}
                </Cell>
                <Cell className="min-w-28 font-semibold md:min-w-32">
                  {row.item || none}
                </Cell>
                <Cell className="min-w-24 max-xl:hidden">
                  {row.detail || none}
                </Cell>
                {spots.map((place) =>
                  open ? (
                    input(place)
                  ) : // A material at a branch: its daily sheet. Anything else: its balance.
                  row.sheets.has(place) ? (
                    <SheetCells
                      key={place}
                      sheet={row.sheets.get(place)!}
                      stacked
                    />
                  ) : line ? (
                    <Left key={place} n={row.held[place]} />
                  ) : (
                    <Cell key={place} right>
                      {none}
                    </Cell>
                  ),
                )}
                {branched && (
                  <>
                    <Transit n={row.held[transit]} />
                    {row.material || line ? <Left n={totalOf(row)} /> : blank}
                  </>
                )}
                {row.material ? (
                  <Cell
                    // Never set: grey, not a warning.
                    tone={
                      row.unset
                        ? undefined
                        : totalOf(row).isPositive()
                          ? "success"
                          : "danger"
                    }
                    className={cn(
                      "whitespace-nowrap",
                      row.unset && "text-text-secondary",
                    )}
                  >
                    {statusOf(row)}
                  </Cell>
                ) : (
                  <Cell>{none}</Cell>
                )}
                <Cell className="min-w-24 max-xl:hidden">
                  {row.vendor || none}
                </Cell>
                <Cell
                  className={cn("whitespace-nowrap", wide("วันที่ซื้อล่าสุด"))}
                >
                  {row.times ? dateLabel(row.lastDate) : none}
                </Cell>
                <Cell right className="max-xl:hidden">
                  {row.qty?.digits() ?? none}
                </Cell>
                <Cell right className="py-1.5">
                  {row.sku ? (
                    <StockRowActions
                      ws={ws}
                      edit={edit}
                      id={row.sku}
                      name={row.item}
                      start={() => balancesOf(ws, row.sku)}
                    />
                  ) : (
                    none
                  )}
                </Cell>
              </tr>
            );
          })}
          {shown.length === 0 && (
            <tr>
              <Cell
                colSpan={columns.length}
                className="py-8 text-center text-text-secondary"
              >
                {rows.length
                  ? "ไม่พบรายการที่ค้นหา"
                  : !branched
                    ? "ยังไม่มีวัสดุบรรจุภัณฑ์ของโปรเจกต์นี้ จัดสรรจากคลังกลาง หรือบันทึกซื้อใน Finance ของโปรเจกต์"
                    : "ยังไม่มีวัสดุบรรจุภัณฑ์ เพิ่มรายชื่อวัสดุใน Settings หรือบันทึกซื้อประเภทวัสดุบรรจุภัณฑ์ใน Accounting"}
              </Cell>
            </tr>
          )}
        </StockTable>
        <TablePagination total={shown.length} {...pagination} />
      </DayCard>
      {branched && <WasteWeekCard db={db} sheet="materials" today={today} />}
      <StockNotes ws={ws} title="บันทึกการจัดสรรและปรับยอด" pick={fedBy} />
    </div>
  );
}
