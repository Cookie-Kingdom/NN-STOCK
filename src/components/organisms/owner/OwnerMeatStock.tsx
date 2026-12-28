"use client";

import { Fragment, useMemo, useState, type ReactNode } from "react";
import { ArrowRight, LayoutGrid, List } from "lucide-react";
import { Badge } from "@/components/atoms/Badge";
import { Button } from "@/components/atoms/Button";
import { Input } from "@/components/atoms/Input";
import { MissingMark } from "@/components/atoms/MissingMark";
import { Panel } from "@/components/atoms/Panel";
import { Stat } from "@/components/atoms/Stat";
import { Caption, Muted } from "@/components/atoms/Text";
import { DayCard } from "@/components/molecules/DayCard";
import { EditCell } from "@/components/molecules/EditCell";
import { SegmentedChoice } from "@/components/molecules/SegmentedChoice";
import {
  Cell,
  CodeCell,
  ItemCode,
  StockTable,
  codeColumn,
} from "@/components/organisms/branch/BranchStock";
import { useRowEdit } from "@/components/organisms/shared/useRowEdit";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { thaiDay } from "@/lib/format";
import { latestDatabase } from "@/lib/persistence";
import { Quantity, Weight, kgUnit } from "@/lib/units";
import { cn } from "@/lib/utils";
import {
  branchItem,
  branches,
  centralPlace,
  centralMeatStock,
  editMeatStock,
  entries,
  ingredientList,
  isMeatItem,
  isFinishedItem,
  finishedType,
  meatStock,
  meatTypes,
  orderLine,
  rawMeatTypes,
  cookedMeatTypes,
  placeLabel,
  places,
  placesOf,
  purchaseLots,
  poInfo,
  shopProject,
  smokerOf,
  stockLines,
  sheetItems,
  sheetNote,
  sheetOf,
  wasteWeek,
  type Database,
  type Entry,
  type Material,
  type Sheet,
  type Values,
} from "@/lib/store";

import { usePlaceFilter } from "./StockControls";
import { ProjectsCell } from "./ProjectsCell";
import { StockNotes, notedAt } from "./StockNotes";
import {
  AllocateButton,
  BalanceInput,
  StockRowActions,
  balancesOf,
  setBalances,
  setMeatBalances,
} from "./StockRowEdit";

const none = <Muted as="span">—</Muted>;
/** A balance, or the dash of a zero. */
export const amount = (n: Quantity) => (n.isZero() ? none : n.format());
const under = "block text-caption font-normal";

/** Each branch's day on `sheet`: saved (and by whom) or waiting. */
export function SheetStatus({
  db,
  sheet,
  today,
}: {
  db: Database;
  sheet: Sheet;
  today: string;
}) {
  return branches.map((branch) => {
    const saved = sheetNote(db, "daily", branch, sheet, today);
    const reporter = saved?.values.reporter;
    return (
      <Badge key={branch} tone={saved ? "success" : "warning"}>
        สาขา{branch} ·{" "}
        {saved
          ? `บันทึกวันนี้แล้ว${reporter ? ` · ${reporter}` : ""}`
          : "รอบันทึกวันนี้"}
      </Badge>
    );
  });
}

/** One item at one branch on a day, as its daily sheet reads (`sheet`, `branchItem`): what is left
 *  (red below zero; the latest balance while today's sheet is not saved, which the head's capsule says) and
 *  today's waste with its reason, each in the item's unit. Two cells, or `stacked` one cell
 *  with the waste under the balance (the Inventory table has no room for a column more). */
export function SheetCells({
  sheet: { remaining, waste, reason, saved },
  stacked,
  dash,
}: {
  sheet: ReturnType<typeof branchItem>;
  stacked?: boolean;
  /** A zero balance reads as a dash. */
  dash?: boolean;
}) {
  const wasted = (
    <>
      {waste.format()}
      {waste.isPositive() && (
        <span className={`${under} whitespace-normal`}>
          {reason || <MissingMark>ยังไม่ได้จดสาเหตุ</MissingMark>}
        </span>
      )}
    </>
  );
  return (
    <>
      <Cell right tone={remaining.isNegative() ? "danger" : undefined}>
        {dash ? amount(remaining) : remaining.format()}
        {stacked && waste.isPositive() && (
          <span className={under}>Waste {wasted}</span>
        )}
      </Cell>
      {!stacked && <Cell right>{saved ? wasted : none}</Cell>}
    </>
  );
}

/** How many of the branch-day sheets of the last 7 days were saved. */
const wasteSaved = (db: Database, sheet: Sheet, today: string) =>
  `บันทึกแล้ว ${branches.reduce((a, b) => a + wasteWeek(db, b, today).saved[sheet], 0)} จาก ${branches.length * 7} ใบ`;

/** A part of the page kept folded: its name and one figure, pressed to open it under the row. */
function FoldedCard({
  title,
  note,
  open,
  onToggle,
}: {
  title: string;
  note: ReactNode;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={onToggle}
      className="flex min-w-0 flex-1 basis-72 items-center justify-between gap-4 rounded-lg border border-l-4 border-border border-l-accent bg-surface px-5 py-4 text-left hover:bg-surface-sunken"
    >
      <span>
        <b className="block text-h3">{title}</b>
        <span className="mt-1 block text-body-sm text-text-secondary">
          {note}
        </span>
      </span>
      <ArrowRight
        size={20}
        aria-hidden
        className={cn("shrink-0 transition-transform", open && "rotate-90")}
      />
    </button>
  );
}

/** Waste ย้อนหลัง 7 วัน of `sheet`, both branches (`wasteWeek`): per item its total, then a
 *  line per day and branch, newest first. The head says how many of the branch-day sheets
 *  were saved: a day with none is not a day of no waste. */
export function WasteWeekCard({
  db,
  sheet,
  today,
}: {
  db: Database;
  sheet: Sheet;
  today: string;
}) {
  const weeks = branches.map((branch) => ({
    branch,
    ...wasteWeek(db, branch, today),
  }));
  // One row per item over the branches: both read one list, so an id is one unit.
  const items = new Map<
    string,
    Material & {
      lines: {
        date: string;
        branch: string;
        waste: Quantity;
        reason: string;
      }[];
    }
  >();
  for (const { branch, items: list } of weeks)
    for (const { days, ...item } of list) {
      if (sheetOf(item.id) !== sheet) continue;
      const row = items.get(item.id) ?? { ...item, lines: [] };
      row.lines.push(...days.map((day) => ({ ...day, branch })));
      items.set(item.id, row);
    }
  const columns = [codeColumn, "รายการ", "วันที่", "สาขา", "Waste", "สาเหตุ"];
  return (
    <DayCard
      aria-label="Waste ย้อนหลัง 7 วัน"
      title="Waste ย้อนหลัง 7 วัน"
      aside={<Caption>{wasteSaved(db, sheet, today)}</Caption>}
    >
      {items.size ? (
        <StockTable columns={columns} right={["Waste"]} equal>
          {[...items.values()].map((item) => (
            <Fragment key={item.id}>
              <tr>
                <CodeCell>{item.sku}</CodeCell>
                <Cell className="font-semibold">
                  {item.name}
                  {item.sku && (
                    <ItemCode className="md:hidden">{item.sku}</ItemCode>
                  )}
                </Cell>
                <Cell colSpan={2} className="text-text-secondary">
                  รวม 7 วัน
                </Cell>
                <Cell right className="font-semibold">
                  {Quantity.sum(item.lines.map((line) => line.waste)).format()}
                </Cell>
                <Cell />
              </tr>
              {item.lines
                .sort((a, b) => b.date.localeCompare(a.date))
                .map((line) => (
                  <tr key={line.date + line.branch}>
                    <Cell className="max-md:hidden" />
                    <Cell />
                    <Cell className="whitespace-nowrap">
                      {thaiDay(line.date)}
                    </Cell>
                    <Cell className="whitespace-nowrap">สาขา{line.branch}</Cell>
                    <Cell right>{line.waste.format()}</Cell>
                    <Cell>
                      {line.reason || (
                        <MissingMark>ยังไม่ได้จดสาเหตุ</MissingMark>
                      )}
                    </Cell>
                  </tr>
                ))}
            </Fragment>
          ))}
        </StockTable>
      ) : (
        <p className="m-0 px-5 py-8 text-center text-text-secondary max-md:px-4">
          ยังไม่มี waste ที่บันทึกในช่วงนี้
        </p>
      )}
    </DayCard>
  );
}

/** รวม's head tinted, before สถานะ and as many columns of buttons as the index. */
const totalHead = [
  "[&_th:nth-last-child(2)]:px-2 [&_th:nth-last-child(2)]:bg-accent-subtle [&_th:nth-last-child(2)]:text-accent",
  "[&_th:nth-last-child(3)]:px-2 [&_th:nth-last-child(3)]:bg-accent-subtle [&_th:nth-last-child(3)]:text-accent",
  "[&_th:nth-last-child(4)]:px-2 [&_th:nth-last-child(4)]:bg-accent-subtle [&_th:nth-last-child(4)]:text-accent",
];

const viewLabel = (Icon: typeof List, name: string) => (
  <span className="inline-flex items-center gap-2">
    <Icon size={16} aria-hidden />
    {name}
  </span>
);

/** Every place but คลังกลาง: the branches, then the projects; or those of one `project`. */
const sitesOf = (config: Values, project?: string) =>
  project
    ? placesOf(project)
    : places(config).filter((place) => place !== centralPlace);

/** สินค้าคงเหลือ in one table (cooked meat, finished goods, ingredients: a tab each), a row per
 * item and a column per place (the projects share one, `ProjectsCell`), or as a list; over it the raw meat still at its sellers, and
 * under it, folded, the week's waste and what old notes hold under an unsplit kind.
 * With `project`, that project's page: the balances and notes of its own places alone, with
 * nothing of the raw meat, the POs or คลังกลาง. */
export function OwnerMeatStock({
  ws,
  project,
}: {
  ws: Workspace;
  project?: string;
}) {
  const { db, today } = ws;
  /** Whether a branch is shown: only one saves sheets, wastes and waits for a transfer. */
  const branched = !project || project === shopProject;
  const filter = usePlaceFilter(ws, project);
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState("");
  const [view, setView] = useState<"list" | "matrix">("matrix");
  const [folded, setFolded] = useState<"waste" | "legacy" | null>(null);
  /** A Manager reads the meat and sets or moves the ingredients: the Owner allocates meat. */
  const manager = ws.account.role === "manager";
  /** The one row edited in place, as `scope:id`: a kind of meat's name and balance, added
   *  directly (`direct`) or at the central warehouse (`central`, `editMeatStock`), or an
   *  ingredient's balances by its SKU (`sku`, `adjustStock`). */
  const edit = useRowEdit(
    (at, draft) => {
      const split = at.indexOf(":");
      const scope = at.slice(0, split);
      const id = at.slice(split + 1);
      if (scope === "sku") return setBalances(ws, id, draft);
      if (scope === "central") return setMeatBalances(ws, id, draft);
      return editMeatStock(
        latestDatabase(),
        ws.account,
        id,
        {
          name: draft.name,
          kg: draft.kg,
          note: draft.note.trim(),
          previousName: draft.previousName,
          previousKg: draft.previousKg,
          scope: scope as "direct" | "central",
        },
        draft.date,
      );
    },
    () => ws.setToast("บันทึกแล้ว"),
  );
  const types = meatTypes(db.config);
  const ingredients = new Set(ingredientList(db.config).map((i) => i.sku));
  const sites = useMemo(
    () => sitesOf(db.config, project),
    [db.config, project],
  );
  const oldLots = new Set(
    db.lots.filter((lot) => lot.old).map((lot) => lot.id),
  );
  /** The notes this page is worked out from: the meat back from the smoker (into คลังกลาง, so not
   *  on a project's page), added or set directly, the meat sent to a place (no SKU), and an
   *  ingredient's moves and set balances. */
  const fedBy = (e: Entry) =>
    (!project || notedAt(e, sites)) &&
    (e.kind === "meatStock" ||
      (e.kind === "smoked" && !oldLots.has(e.lotId)) ||
      (e.kind === "transfer" &&
        (!e.values.sku || ingredients.has(e.values.sku))) ||
      (e.kind === "stockAdjust" &&
        (ingredients.has(e.values.sku ?? "") ||
          types.some((type) => type.code === e.values.sku))));
  const spots = project ? sites : [centralPlace, ...sites];
  /** A branch by its own name: the columns are narrow. */
  const headOf = (place: string) =>
    branches.some((b) => b === place) ? place : placeLabel(db.config, place);
  // Each reads the whole log: worked out once per db and day, not on every keystroke of a row edit.
  const { waiting, held, groups } = useMemo(() => {
    const { waiting } = meatStock(db);
    // Each PO line apart, one sent past what it held (old data) too.
    const held = purchaseLots(db)
      .filter((lot) => !lot.old)
      .flatMap((lot) =>
        poInfo(db, lot.id).lines.map((line) => ({
          lot,
          kg: line.heldKg,
          lineId: line.id,
          meatType: line.meatType,
        })),
      )
      .filter(({ kg }) => !kg.isZero());
    const lines = new Map(
      stockLines(db, today).map((line) => [line.sku, line]),
    );
    /** Where an item is besides the `sites` (no คลังกลาง on a project's page): a kind of meat in the
     *  smoked meat kept in the central warehouse, by its meat code; an ingredient in the central
     *  warehouse, by its ING code (`stockLines`). */
    const whereOf = (item: Material) => {
      if (!isMeatItem(item.id)) {
        const line = lines.get(item.sku);
        return {
          code: item.sku,
          central:
            (!project && line?.at[centralPlace]) || Quantity.zero(item.unit),
        };
      }
      return {
        code: meatTypes(db.config).find((type) => type.id === item.id)?.code,
        central: project ? Weight.zero : centralMeatStock(db, item.id),
      };
    };
    /** Whether any kind of meat still holds an old (unsplit) figure somewhere. */
    const legacyHeld = rawMeatTypes(db.config).some((type) => {
      const stock = whereOf({
        id: type.id,
        sku: type.code,
        name: type.name,
        unit: kgUnit,
      });
      return (
        !stock.central.isZero() ||
        sites.some(
          (place) => !branchItem(db, place, type.id, today).remaining.isZero(),
        )
      );
    });
    /** Each table's rows, an item each with where it is and its `sites`' figures. */
    const groups = [
      {
        title: "เนื้อปรุงสุก",
        types: cookedMeatTypes(db.config),
        legacy: false,
      },
      {
        title: "ข้อมูลจากระบบเดิม",
        types: rawMeatTypes(db.config),
        legacy: true,
      },
      {
        title: finishedType,
        types: null,
        finished: true,
        legacy: false,
      },
      {
        title: branched ? "วัตถุดิบสาขา" : "วัตถุดิบ",
        types: null,
        legacy: false,
      },
    ]
      .filter((group) => !group.legacy || legacyHeld)
      .map((group) => ({
        ...group,
        rows: (group.types
          ? group.types.map((type): Material => ({
              id: type.id,
              sku: type.code,
              name: type.name,
              unit: kgUnit,
              removed: type.removed,
            }))
          : sheetItems(db, "meat").filter(
              (item) =>
                !isMeatItem(item.id) &&
                isFinishedItem(item.id) === !!group.finished,
            )
        ).map((item) => ({
          item,
          ...whereOf(item),
          sheets: sites.map((place) => branchItem(db, place, item.id, today)),
        })),
      }));
    return { waiting, held, groups };
  }, [db, today, project, branched, sites]);
  /** The page's head: a coloured group of cards per kind of goods.
   *  The goods the shop sells or makes them from, a card each: raw meat at its sellers, cooked
   *  meat and finished goods at every place (the tables' รวม). A project's page
   *  has only what it holds; a row deleted in Settings shows only while it has a figure. */
  const cards = (group?: (typeof groups)[number]) =>
    (group?.rows ?? []).map(({ item, central, sheets }) => ({
      id: item.id,
      name: item.name,
      removed: item.removed,
      total: Quantity.sum([central, ...sheets.map((sheet) => sheet.remaining)]),
      note: project
        ? undefined
        : `${placeLabel(db.config, centralPlace)} ${central.format()}`,
    }));
  const mainGoods = [
    {
      title: "เนื้อดิบ",
      tone: "bg-meat-raw-subtle text-meat-raw",
      cards: project
        ? []
        : rawMeatTypes(db.config).map((type) => ({
            id: type.id,
            name: type.name,
            removed: type.removed,
            total: Quantity.sum(
              held.filter((po) => po.meatType === type.id).map((po) => po.kg),
              kgUnit,
            ),
            note: "ฝากผู้ขาย / ผู้ให้บริการ",
          })),
    },
    {
      title: "เนื้อปรุงสุก",
      tone: "bg-meat-cooked-subtle text-meat-cooked",
      cards: cards(groups.find((group) => group.types && !group.legacy)),
    },
    {
      title: finishedType,
      tone: "bg-accent-subtle text-accent",
      cards: cards(groups.find((group) => group.finished)),
    },
  ]
    .map((group) => ({
      ...group,
      cards: group.cards.filter(
        ({ removed, total }) => !total.isZero() || (!removed && !project),
      ),
    }))
    .filter((group) => group.cards.length > 0);
  type StockRow = (typeof groups)[number]["rows"][number];
  const totalOf = ({ central, sheets }: StockRow) =>
    Quantity.sum([central, ...sheets.map((sheet) => sheet.remaining)]);
  /** What a row holds at each of the `spots`. */
  const heldAt = ({ central, sheets }: StockRow): Record<string, Quantity> => ({
    [centralPlace]: central,
    ...Object.fromEntries(
      sites.map((place, i) => [place, sheets[i].remaining]),
    ),
  });
  /** Never set at any place and nothing anywhere: no figure yet, grey (as Inventory). */
  const isUnset = (row: StockRow) =>
    row.sheets.every((sheet) => !sheet.set) && totalOf(row).isZero();
  const stock = groups.filter((group) => !group.legacy);
  const word = search.trim().toLowerCase();
  const inTab = stock
    .filter((group) => !tab || group.title === tab)
    .flatMap((group) => group.rows)
    // A row deleted in Settings only while it has a figure.
    .filter((row) => !(row.item.removed && isUnset(row)));
  const shown = inTab.filter(
    (row) =>
      filter.shows(heldAt(row)) &&
      (!word ||
        [row.item.name, row.code ?? ""].some((text) =>
          text.toLowerCase().includes(word),
        )),
  );
  /** What an old note holds under a raw kind, not yet split into what the smoking gave. */
  const legacy = (groups.find((group) => group.legacy)?.rows ?? []).filter(
    ({ central, sheets }) =>
      !central.isZero() || sheets.some((sheet) => !sheet.remaining.isZero()),
  );
  /** A kind of meat's row: its name and its balance (`kg`) in place. */
  const meatEdit = (
    id: string,
    name: string,
    kg: Quantity,
    scope: "direct" | "central",
  ) => {
    const key = `${scope}:${id}`;
    const open = edit.editing(key);
    return {
      open,
      // The name and คลังกลาง's balance are the company's page's to change.
      name: project ? undefined : (
        <EditCell
          editing={open}
          label={`ชื่อชนิดเนื้อ ${name}`}
          value={edit.draft.name ?? ""}
          onChange={(value) => edit.set("name", value)}
        >
          {name}
        </EditCell>
      ),
      kg: (
        <Cell right className="py-1.5">
          <EditCell
            editing
            type="number"
            label={`ยอดคงเหลือ (กก.) ${name}`}
            value={edit.draft.kg ?? ""}
            onChange={(value) => edit.set("kg", value)}
          />
        </Cell>
      ),
      actions: (
        <StockRowActions
          ws={ws}
          edit={edit}
          id={key}
          name={name}
          disabled={!!types.find((type) => type.id === id)?.removed}
          start={() => ({
            name,
            kg: String(kg.rounded().value),
            previousName: name,
            previousKg: String(kg.rounded().value),
            ...(scope === "central"
              ? Object.fromEntries(
                  sites.flatMap((place) => {
                    const balance = String(
                      branchItem(db, place, id, today).remaining.rounded()
                        .value,
                    );
                    return [
                      [place, balance],
                      [`previous.${place}`, balance],
                    ];
                  }),
                )
              : {}),
          })}
        />
      ),
    };
  };
  /** Items with a column per place (`matrix`), or with the places that hold any on one line.
   *  Balances are edited in the matrix; `readOnly` for the old notes' figures. */
  const stockTable = (
    rows: StockRow[],
    matrix: boolean,
    readOnly?: boolean,
  ) => {
    const totalled = branched || !matrix;
    const editable = matrix && !readOnly;
    const { grouped } = filter;
    const heads = matrix
      ? [
          ...spots.filter(filter.apart).map(headOf),
          ...(grouped.length ? [`โปรเจกต์รวม (${grouped.length})`] : []),
        ]
      : [];
    const buttons = readOnly ? [] : matrix ? ["แก้ไข", "จัดสรร"] : ["จัดสรร"];
    const columns = [
      codeColumn,
      "สินค้า",
      ...(matrix ? heads : ["ที่เก็บ"]),
      ...(totalled ? ["รวม"] : []),
      "สถานะ",
      ...buttons,
    ];
    return (
      <div
        className={cn(
          !readOnly && "overflow-hidden rounded-lg border border-border",
          totalled && totalHead[buttons.length],
        )}
      >
        <StockTable
          // Another choice of rows starts at its first page.
          key={[tab, filter.key, word, matrix].join("|")}
          columns={columns}
          right={["รวม", ...heads, ...buttons]}
          equal={matrix}
          pinEnd={readOnly ? undefined : matrix ? 2 : 1}
        >
          {rows.map((row) => {
            const { item, code, central, sheets } = row;
            const total = totalOf(row);
            const unset = isUnset(row);
            const allocate = (to?: string) =>
              item.sku &&
              (!isMeatItem(item.id) || !manager) && (
                <AllocateButton
                  to={to}
                  ws={ws}
                  name={item.name}
                  sku={item.sku}
                  meatType={isMeatItem(item.id) ? item.id : undefined}
                  held={heldAt(row)}
                  disabled={!!item.removed || edit.id !== null}
                />
              );
            // A kind of meat: its name and central balance. An ingredient: its balances.
            const meat =
              editable && isMeatItem(item.id)
                ? meatEdit(item.id, item.name, central, "central")
                : null;
            const key = meat ? `central:${item.id}` : `sku:${item.sku}`;
            const open = editable && edit.editing(key);
            const input = (place: string) => (
              <BalanceInput
                key={place}
                db={db}
                edit={edit}
                place={place}
                name={item.name}
              />
            );
            const actions = meat ? (
              !manager && meat.actions
            ) : item.sku ? (
              <StockRowActions
                ws={ws}
                edit={edit}
                id={key}
                name={item.name}
                disabled={!!item.removed}
                start={() => balancesOf(ws, item.sku)}
              />
            ) : null;
            return (
              <tr key={item.id} {...(editable ? edit.rowProps(key) : {})}>
                <CodeCell>{code}</CodeCell>
                <Cell className="font-semibold">
                  {meat?.name ?? item.name}
                  {/* The name's field takes both lines. */}
                  {code && (
                    <ItemCode
                      className={cn("md:hidden", open && meat && "invisible")}
                    >
                      {code}
                    </ItemCode>
                  )}
                </Cell>
                {!matrix && (
                  <Cell>
                    {spots
                      .filter((place) => !heldAt(row)[place].isZero())
                      .map(
                        (place) =>
                          `${headOf(place)} ${heldAt(row)[place].format()}`,
                      )
                      .join(" · ") || none}
                  </Cell>
                )}
                {matrix &&
                  !project &&
                  (open ? (
                    (meat?.kg ?? input(centralPlace))
                  ) : (
                    <Cell
                      right
                      tone={central.isNegative() ? "danger" : undefined}
                    >
                      {amount(central)}
                    </Cell>
                  ))}
                {matrix &&
                  sites.map(
                    (place, i) =>
                      filter.apart(place) &&
                      (open ? (
                        input(place)
                      ) : (
                        <SheetCells
                          key={place}
                          sheet={sheets[i]}
                          stacked
                          dash
                        />
                      )),
                  )}
                {matrix && grouped.length > 0 && (
                  <ProjectsCell
                    db={db}
                    name={item.name}
                    code={code}
                    held={heldAt(row)}
                    projects={grouped}
                    edit={edit}
                    editing={open}
                    actions={editable && actions}
                    allocate={readOnly ? undefined : allocate}
                  />
                )}
                {totalled && (
                  <Cell
                    right
                    tone={total.isNegative() ? "danger" : undefined}
                    className={cn(
                      "px-2! font-semibold",
                      !total.isNegative() && "bg-accent-subtle",
                    )}
                  >
                    {total.format()}
                  </Cell>
                )}
                <Cell className="px-1.5!">
                  <Badge
                    className="px-1.5"
                    tone={
                      unset
                        ? "neutral"
                        : total.isPositive()
                          ? "success"
                          : "danger"
                    }
                  >
                    {unset
                      ? "ยังไม่ตั้งยอด"
                      : total.isPositive()
                        ? "พร้อมใช้"
                        : "หมด"}
                  </Badge>
                </Cell>
                {editable && (
                  <Cell right className="py-1.5">
                    {actions}
                  </Cell>
                )}
                {!readOnly && (
                  <Cell right className="py-1.5">
                    {allocate()}
                  </Cell>
                )}
              </tr>
            );
          })}
          {rows.length === 0 && (
            <tr>
              <Cell
                colSpan={columns.length}
                className="py-6 text-center text-text-secondary"
              >
                {inTab.length
                  ? "ไม่พบรายการที่ค้นหา"
                  : "ยังไม่มีรายการ เพิ่มใน Settings"}
              </Cell>
            </tr>
          )}
        </StockTable>
      </div>
    );
  };
  return (
    <div className="flex flex-col gap-4">
      {mainGoods.length > 0 && (
        <div className="flex flex-wrap gap-4 max-md:gap-3">
          {mainGoods.map(({ title, tone, cards }) => (
            <section
              key={title}
              aria-label={`ยอดรวม${title}`}
              className={cn("min-w-0 rounded-lg p-4 max-md:p-3", tone)}
              // As wide as its number of cards.
              style={{ flex: `${cards.length} 1 ${cards.length * 150}px` }}
            >
              <h2 className="m-0 mb-3 text-body font-semibold">{title}</h2>
              <div className="grid grid-cols-[repeat(auto-fit,minmax(120px,1fr))] gap-3">
                {cards.map(({ id, name, total, note }) => (
                  <Stat
                    key={id}
                    className="border-transparent bg-surface text-text-primary"
                    label={name}
                    value={
                      <span className={cn(total.isNegative() && "text-danger")}>
                        {total.format()}
                      </span>
                    }
                    note={note}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
      {/* Raw meat is kept at the seller, at no place of the table below. */}
      {!project && (
        <DayCard aria-label="เนื้อดิบ (กก.)" title="เนื้อดิบ (กก.)">
          <StockTable
            columns={[
              codeColumn,
              "สินค้า",
              "ฝากผู้ขาย / ผู้ให้บริการ",
              "รายละเอียด",
            ]}
            right={["ฝากผู้ขาย / ผู้ให้บริการ"]}
            equal
          >
            {rawMeatTypes(db.config).map((type) => {
              const pos = held.filter((po) => po.meatType === type.id);
              // A round sends its PO รมควัน line's raw kind.
              const processing = waiting.filter(
                ({ lot, round }) =>
                  orderLine(db, lot.id, round.lineId)?.meatType === type.id,
              );
              const kg = Quantity.sum(
                pos.map((po) => po.kg),
                kgUnit,
              );
              if (type.removed && !pos.length && !processing.length)
                return null;
              return (
                <tr key={type.id}>
                  <CodeCell>{type.code}</CodeCell>
                  <Cell className="font-semibold">
                    {type.name}
                    <ItemCode className="md:hidden">{type.code}</ItemCode>
                  </Cell>
                  <Cell right tone={kg.isNegative() ? "danger" : undefined}>
                    {kg.format()}
                  </Cell>
                  <Cell>
                    {pos.length || processing.length ? (
                      <details>
                        <summary className="cursor-pointer text-accent pointer-coarse:min-h-11 pointer-coarse:content-center">
                          รายละเอียด PO และรอบรมควัน
                        </summary>
                        <div className="flex flex-col gap-2 py-2 text-caption">
                          {pos.map(({ lot, kg, lineId }) => (
                            <span key={`${lot.id}:${lineId}`}>
                              {lot.poId} ·{" "}
                              {
                                entries(db, "purchase", lot.id).at(-1)?.values
                                  .supplier
                              }{" "}
                              · ฝากผู้ขาย / ผู้ให้บริการ {kg.format()}
                            </span>
                          ))}
                          {processing.map(({ lot, round }) => (
                            <div
                              key={round.dispatch.id}
                              className="flex flex-wrap items-center gap-2"
                            >
                              <span>
                                {lot.poId} · {round.number} ·{" "}
                                {smokerOf(
                                  entries(db, "smokeOrder", lot.id).at(-1)
                                    ?.values,
                                )}{" "}
                                · ส่ง {round.sentKg.format()} · รอจดหลังรมควัน
                              </span>
                              {!manager && (
                                <Button
                                  variant="table-secondary"
                                  aria-label={`จดหลังรมควัน ${lot.poId} ${round.number}`}
                                  onClick={() =>
                                    ws.jot({
                                      kind: "smoked",
                                      lotId: lot.id,
                                      values: { dispatchId: round.dispatch.id },
                                    })
                                  }
                                >
                                  + จดหลังรมควัน
                                </Button>
                              )}
                            </div>
                          ))}
                        </div>
                      </details>
                    ) : (
                      <Muted as="span">-</Muted>
                    )}
                  </Cell>
                </tr>
              );
            })}
          </StockTable>
        </DayCard>
      )}
      <Panel flush aria-label="สินค้าคงเหลือ" className="p-5 max-md:p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="m-0 text-h2">สินค้าคงเหลือ</h2>
          {/* One place alone has nothing to lay side by side. */}
          {spots.length > 1 && (
            <SegmentedChoice
              label="รูปแบบตาราง"
              value={view}
              onChange={setView}
              options={[
                { value: "list", label: viewLabel(List, "List") },
                { value: "matrix", label: viewLabel(LayoutGrid, "Matrix") },
              ]}
            />
          )}
        </div>
        <SegmentedChoice
          tabs
          label="ประเภท"
          value={tab}
          onChange={setTab}
          options={[
            { value: "", label: "ทั้งหมด" },
            ...stock.map(({ title }) => ({ value: title, label: title })),
          ]}
        />
        <div className="my-4 flex flex-wrap items-center gap-x-5 gap-y-3">
          <Input
            type="search"
            variant="filter"
            aria-label="ค้นหา"
            placeholder="ค้นหาสินค้า / รหัส"
            className="min-w-64 flex-1 max-md:basis-full"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 max-md:basis-full md:flex md:gap-x-5">
            {filter.controls}
          </div>
        </div>
        {stockTable(shown, view === "matrix" || spots.length === 1)}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <Caption>— = ยอดเป็นศูนย์</Caption>
          {branched && (
            <span className="flex flex-wrap gap-1.5">
              <SheetStatus db={db} sheet="meat" today={today} />
            </span>
          )}
        </div>
      </Panel>
      {(branched || legacy.length > 0) && (
        <div className="flex flex-wrap gap-4">
          {branched && (
            <FoldedCard
              title="Waste · 7 วันล่าสุด"
              note={wasteSaved(db, "meat", today)}
              open={folded === "waste"}
              onToggle={() => setFolded(folded === "waste" ? null : "waste")}
            />
          )}
          {legacy.length > 0 && (
            <FoldedCard
              title="ข้อมูลจากระบบเดิม"
              note={`${Quantity.sum(legacy.map(totalOf)).format()} · ยังไม่แยกผลผลิต`}
              open={folded === "legacy"}
              onToggle={() => setFolded(folded === "legacy" ? null : "legacy")}
            />
          )}
        </div>
      )}
      {branched && folded === "waste" && (
        <WasteWeekCard db={db} sheet="meat" today={today} />
      )}
      {legacy.length > 0 && folded === "legacy" && (
        <DayCard aria-label="ข้อมูลจากระบบเดิม" title="ข้อมูลจากระบบเดิม">
          {stockTable(legacy, true, true)}
        </DayCard>
      )}
      <StockNotes ws={ws} title="บันทึกเนื้อและวัตถุดิบ" pick={fedBy} />
    </div>
  );
}
