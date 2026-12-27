"use client";

import { useMemo, useState } from "react";
import { Badge } from "@/components/atoms/Badge";
import { Input } from "@/components/atoms/Input";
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
  CodeCell,
  ItemCode,
  codeColumn,
  StockTable,
} from "@/components/organisms/branch/BranchStock";
import { useRowEdit } from "@/components/organisms/shared/useRowEdit";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { plainNumber } from "@/lib/format";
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
  skuCatalogue,
  stockLines,
  type Entry,
  type Material,
  type ProjectAsset,
} from "@/lib/store";
import { Money, Quantity } from "@/lib/units";
import { cn } from "@/lib/utils";
import {
  SheetCells,
  SheetStatus,
  WasteWeekCard,
  amount,
} from "./OwnerMeatStock";
import { figureGrid } from "./PlTable";
import { usePlaceFilter } from "./StockControls";
import { StockNotes, notedAt } from "./StockNotes";
import { ProjectsCell } from "./ProjectsCell";
import {
  AllocateButton,
  BalanceInput,
  StockRowActions,
  balancesOf,
  setBalances,
} from "./StockRowEdit";

const what = [codeColumn, "รายการ"];
const buttons = ["แก้ไข", "จัดสรร"];
const all = { value: "", label: "ทั้งหมด" };
/** What the สถานะ filter offers. */
const unset = "ยังไม่ตั้งยอด";
const statuses = ["พร้อมใช้", "หมด", unset];
const none = <Muted as="span">—</Muted>;
/** The purchase figures of an item nothing was bought of. */
const neverBought = {
  vendor: "",
  lastDate: "",
  qty: null,
  paid: Money.zero,
  times: 0,
};

/** A row of the table: what was bought under its SKU (`times` 0: never),
 *  for a row of the material list the `material` (a branch's cell is then its daily sheet's),
 *  and what it holds at every place (`held`). `unset`: a
 *  material no branch ever set or moved (`branchItem`'s `set`), with none in the central
 *  warehouse: its 0 is no figure yet. */
type Row = ProjectAsset & {
  material?: Material;
  held: Record<string, Quantity>;
  /** A material's daily sheet at each branch (`branchItem`); none for anything else. */
  sheets: Map<string, ReturnType<typeof branchItem>>;
  unset: boolean;
};

/** Inventory as the Owner sees it: everything owned and where it is, in one table with a row per item (its SKU) and a column per place (`places`; the projects share one, `ProjectsCell`). A row of the material list holds
 *  at a branch what its daily sheet says is left, with today's waste (V2-CAL-10), the day's
 *  status of each branch at the table's head and the waste of the last 7 days under it;
 *  packaging Accounting bought, for the company or a project
 *  (`projectAssets`), its SKU's balance at every place
 *  (`stockLines`); a material that was also bought is one row with both. A search and the
 *  สถานะ, Project and ที่เก็บ filters over it, as on Stock. A
 *  purchase is jotted and read on Accounting, a move between places or a return with the
 *  row's 「จัดสรร」, and a branch saves its sheet on its own Inventory page. The Owner sets a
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
  /** Whether a branch is shown: only one saves sheets and wastes. */
  const branched = !project || project === shopProject;
  const spots = useMemo(
    () => (project ? placesOf(project) : places(db.config)),
    [db.config, project],
  );
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const filter = usePlaceFilter(ws, project);
  const { grouped } = filter;
  // A branch by its own name, as on Stock: the columns are narrow.
  const heads = [
    ...spots
      .filter(filter.apart)
      .map((p) =>
        branches.some((b) => b === p) ? p : placeLabel(db.config, p),
      ),
    ...(grouped.length ? [`โปรเจกต์รวม (${grouped.length})`] : []),
  ];
  // One place alone is its own total.
  const where = [...heads, ...(branched ? ["รวม"] : []), "สถานะ"];
  const edit = useRowEdit(
    (sku, draft) => setBalances(ws, sku, draft),
    () => ws.setToast("บันทึกแล้ว: ตั้งยอด"),
  );
  // The whole log is read here: worked out once per db and day, not per keystroke.
  const { lines, ingredients, rows } = useMemo(() => {
    const lines = new Map(
      stockLines(db, today).map((line) => [line.sku, line]),
    );
    // An ingredient's row is on the Stock page, with the meat; its money still counts here.
    const ingredients = new Set(ingredientList(db.config).map((i) => i.sku));
    const boughtBy = (owner?: string) =>
      new Map(
        projectAssets(db, owner)
          .flatMap((group) => group.rows)
          .map((asset) => [asset.key, asset]),
      );
    const bought = boughtBy(project);
    // A project's page also lists what another owner bought and moved here, with no purchase.
    const listed = new Map<string, ProjectAsset & { material?: Material }>(
      bought,
    );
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
        const held: Row["held"] = Object.fromEntries(
          spots.map((p) => [
            p,
            sheets.get(p)?.remaining ?? line?.at[p] ?? zero,
          ]),
        );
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
    return { lines, ingredients, rows };
  }, [db, today, project, branched, spots]);
  /** What a transfer may name: the catalogue's items not deleted in Settings. */
  const movable = new Set(
    skuCatalogue(db)
      .filter((item) => !item.removed)
      .map((item) => item.sku),
  );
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
  /** The page's head: how many items are of each status. */
  const figures = [
    { label: "พร้อมใช้", tone: "bg-success-subtle text-success" },
    { label: "หมด", tone: "bg-danger-subtle text-danger" },
  ].map((figure) => ({
    ...figure,
    count: rows.filter((row) => statusOf(row) === figure.label).length,
  }));
  const word = search.trim().toLowerCase();
  const shown = rows.filter(
    (row) =>
      (!status || statusOf(row) === status) &&
      filter.shows(row.held) &&
      (!word ||
        [row.item, row.sku].some((text) => text.toLowerCase().includes(word))),
  );
  const pagination = usePagination(
    shown.length,
    [status, filter.key, word].join("|"),
  );
  const columns = [...what, ...where, ...buttons];

  return (
    <div className="flex flex-col gap-4">
      {rows.length > 0 && (
        <section className={figureGrid} aria-label="สถานะของในคลัง">
          {figures.map(({ label, tone, count }) => (
            <Stat
              key={label}
              className={cn("border-transparent", tone)}
              label={<b className={tone}>{label}</b>}
              value={
                <span className="text-text-primary">
                  {plainNumber(count)} รายการ
                </span>
              }
            />
          ))}
        </section>
      )}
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
        {/* A phone: a label column and full-width selects. A tablet: two by two. Wider: in a row. */}
        <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 max-xl:basis-full md:grid-cols-2 md:gap-x-5 xl:flex">
          <TableFilter label="สถานะ" className="max-md:contents">
            <Select
              variant="filter"
              className="max-xl:flex-1"
              value={status}
              onChange={setStatus}
              options={[all, ...statuses.map((value) => ({ value }))]}
            />
          </TableFilter>
          {filter.controls}
        </div>
      </div>
      <DayCard
        aria-label="รายการทั้งหมด"
        title="รายการทั้งหมด"
        // A figure and its unit on one line of a narrow column.
        className="[&_:is(td,th)]:px-1.5!"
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
          right={[...heads, "รวม", ...buttons]}
          pinEnd={2}
          equal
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
            const actions = row.sku ? (
              <StockRowActions
                ws={ws}
                edit={edit}
                id={row.sku}
                name={row.item}
                start={() => balancesOf(ws, row.sku)}
              />
            ) : undefined;
            const allocate = (to?: string) =>
              row.sku && (
                <AllocateButton
                  ws={ws}
                  name={row.item}
                  sku={row.sku}
                  held={row.held}
                  to={to}
                  disabled={!movable.has(row.sku) || edit.id !== null}
                />
              );
            return (
              <tr key={row.key} {...(row.sku ? edit.rowProps(row.sku) : {})}>
                <CodeCell>{row.sku}</CodeCell>
                <Cell className="font-semibold">
                  {row.item || none}
                  {row.sku && (
                    <ItemCode className="md:hidden">{row.sku}</ItemCode>
                  )}
                </Cell>
                {spots.filter(filter.apart).map((place) =>
                  open ? (
                    input(place)
                  ) : // A material at a branch: its daily sheet. Anything else: its balance.
                  row.sheets.has(place) ? (
                    <SheetCells
                      key={place}
                      sheet={row.sheets.get(place)!}
                      stacked
                      dash
                    />
                  ) : (
                    <Cell
                      key={place}
                      right
                      tone={row.held[place].isNegative() ? "danger" : undefined}
                    >
                      {amount(row.held[place])}
                    </Cell>
                  ),
                )}
                {grouped.length > 0 && (
                  <ProjectsCell
                    db={db}
                    name={row.item}
                    code={row.sku}
                    held={row.held}
                    projects={grouped}
                    edit={edit}
                    editing={open}
                    actions={actions}
                    allocate={allocate}
                  />
                )}
                {branched && (
                  <Cell
                    right
                    tone={totalOf(row).isNegative() ? "danger" : undefined}
                    className="font-semibold"
                  >
                    {row.material || line ? totalOf(row).format() : none}
                  </Cell>
                )}
                <Cell>
                  {row.material ? (
                    <Badge
                      className="px-1.5"
                      tone={
                        // Never set: grey, not a warning.
                        row.unset
                          ? "neutral"
                          : totalOf(row).isPositive()
                            ? "success"
                            : "danger"
                      }
                    >
                      {statusOf(row)}
                    </Badge>
                  ) : (
                    none
                  )}
                </Cell>
                <Cell right className="py-1.5">
                  {actions ?? none}
                </Cell>
                <Cell right className="py-1.5">
                  {allocate()}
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
