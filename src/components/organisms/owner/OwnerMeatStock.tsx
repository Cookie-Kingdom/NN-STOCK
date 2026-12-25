"use client";

import { Fragment, useMemo } from "react";
import { Badge } from "@/components/atoms/Badge";
import { Button } from "@/components/atoms/Button";
import { MissingMark } from "@/components/atoms/MissingMark";
import { Stat } from "@/components/atoms/Stat";
import { Caption, Muted } from "@/components/atoms/Text";
import { DayCard } from "@/components/molecules/DayCard";
import { EditCell } from "@/components/molecules/EditCell";
import {
  Cell,
  ItemCode,
  StockTable,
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
  lotMeatType,
  meatStock,
  meatTypes,
  orderLine,
  rawMeatTypes,
  cookedMeatTypes,
  pendingTransfers,
  placeLabel,
  places,
  placesOf,
  projectName,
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

import { transit as onItsWay, usePlaceFilter } from "./StockControls";
import { StockNotes, notedAt } from "./StockNotes";
import {
  BalanceInput,
  StockRowActions,
  balancesOf,
  setBalances,
  setMeatBalances,
} from "./StockRowEdit";

const none = <Muted as="span">—</Muted>;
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
}: {
  sheet: ReturnType<typeof branchItem>;
  stacked?: boolean;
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
        {remaining.format()}
        {stacked && waste.isPositive() && (
          <span className={under}>Waste {wasted}</span>
        )}
      </Cell>
      {!stacked && <Cell right>{saved ? wasted : none}</Cell>}
    </>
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
  const saved = weeks.reduce((a, week) => a + week.saved[sheet], 0);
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
  const columns = ["รายการ", "วันที่", "สาขา", "Waste", "สาเหตุ"];
  return (
    <DayCard
      aria-label="Waste ย้อนหลัง 7 วัน"
      title="Waste ย้อนหลัง 7 วัน"
      aside={
        <Caption>
          บันทึกแล้ว {saved} จาก {branches.length * 7} ใบ
        </Caption>
      }
    >
      {items.size ? (
        <StockTable columns={columns} right={["Waste"]}>
          {[...items.values()].map((item) => (
            <Fragment key={item.id}>
              <tr>
                <Cell className="font-semibold">
                  {item.name}
                  {item.sku && <ItemCode>{item.sku}</ItemCode>}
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

/** Every place but คลังกลาง: the branches, then the projects; or those of one `project`. */
const sitesOf = (config: Values, project?: string) =>
  project
    ? placesOf(project)
    : places(config).filter((place) => place !== centralPlace);

/** Raw PO balances and cooked stock by code; expand a row to trace lots and allocate meat.
 * Legacy shipments retain their original meat identity until explicitly migrated.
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
  /** The notes this page is worked out from: the meat added or set directly, the meat sent to
   *  a place (no SKU), and an ingredient's moves and set balances. */
  const fedBy = (e: Entry) =>
    (!project || notedAt(e, sites)) &&
    (e.kind === "meatStock" ||
      (e.kind === "transfer" &&
        (!e.values.sku || ingredients.has(e.values.sku))) ||
      (e.kind === "stockAdjust" &&
        (ingredients.has(e.values.sku ?? "") ||
          types.some((type) => type.code === e.values.sku))));
  const where = [
    ...(project ? sites : [centralPlace, ...sites]).map((place) =>
      placeLabel(db.config, place),
    ),
    // One place alone, with nothing on its way, is its own total.
    ...(branched ? ["ระหว่างส่ง", "รวม"] : []),
    "สถานะ",
  ];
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
    const sent = branches.flatMap((branch) => pendingTransfers(db, branch));
    /** Where an item is besides the `sites` (no คลังกลาง on a project's page, and on its way
     *  only to a branch): a kind of meat in the smoked meat kept in the central warehouse
     *  (its คลังกลาง) and on its way to a branch, by its meat code; an ingredient in the central
     *  warehouse and on its way, by its ING code (`stockLines`). */
    const whereOf = (item: Material) => {
      if (!isMeatItem(item.id)) {
        const line = lines.get(item.sku);
        return {
          code: item.sku,
          central:
            (!project && line?.at[centralPlace]) || Quantity.zero(item.unit),
          transit: (branched && line?.inTransit) || Quantity.zero(item.unit),
        };
      }
      return {
        code: meatTypes(db.config).find((type) => type.id === item.id)?.code,
        central: project ? Weight.zero : centralMeatStock(db, item.id),
        transit: Quantity.sum(
          sent
            .filter(
              (e) =>
                branched &&
                (e.lotId
                  ? lotMeatType(db, e.lotId, e.values.lineId)
                  : e.values.meatType) === item.id,
            )
            .map((e) => Weight.of(Number(e.values.qty))),
          kgUnit,
        ),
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
        !stock.transit.isZero() ||
        sites.some(
          (place) => !branchItem(db, place, type.id, today).remaining.isZero(),
        )
      );
    });
    /** Each table's rows, an item each with where it is and its `sites`' figures. */
    const groups = [
      {
        title: "เนื้อปรุงสุก (กก.)",
        types: cookedMeatTypes(db.config),
        legacy: false,
      },
      {
        title: "เนื้อจากบันทึกเดิม (ยังไม่แยกผลผลิต)",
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
        title: branched ? "วัตถุดิบของสาขา" : "วัตถุดิบ",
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
   *  meat and finished goods at every place and on their way (the tables' รวม). A project's page
   *  has only what it holds; a row deleted in Settings shows only while it has a figure. */
  const cards = (group?: (typeof groups)[number]) =>
    (group?.rows ?? []).map(({ item, central, transit, sheets }) => ({
      id: item.id,
      name: item.name,
      removed: item.removed,
      total: Quantity.sum([
        central,
        transit,
        ...sheets.map((sheet) => sheet.remaining),
      ]),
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
  /** The rows the filters leave. */
  const shownRows = (rows: (typeof groups)[number]["rows"]) =>
    rows.filter(({ central, transit, sheets }) =>
      filter.shows({
        [centralPlace]: central,
        [onItsWay]: transit,
        ...Object.fromEntries(
          sites.map((place, i) => [place, sheets[i].remaining]),
        ),
      }),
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
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 md:flex md:gap-x-5">
        {filter.controls}
      </div>
      {/* Raw meat is kept at the seller, at no place a filter names. */}
      {!project && !filter.active && (
        <DayCard aria-label="เนื้อดิบ (กก.)" title="เนื้อดิบ (กก.)">
          <StockTable
            columns={[
              "รหัส",
              "รายการ",
              "ฝากผู้ขาย / ผู้ให้บริการ",
              "รายละเอียด",
            ]}
            right={["ฝากผู้ขาย / ผู้ให้บริการ"]}
            wideOnly={["รหัส"]}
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
                  <Cell className="font-mono whitespace-nowrap text-accent max-md:hidden">
                    {type.code}
                  </Cell>
                  <Cell className="min-w-28 font-semibold">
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
      {groups.map((group) => (
        <DayCard
          key={group.title}
          aria-label={group.title}
          title={group.title}
          // A light rule between the columns.
          className="[&_:is(td,th)+:is(td,th)]:border-l"
          aside={branched && <SheetStatus db={db} sheet="meat" today={today} />}
        >
          <StockTable
            columns={[
              "รหัส",
              "รายการ",
              ...where,
              ...(manager && group.types ? [] : ["แก้ไข"]),
            ]}
            right={[...where.slice(0, -1), "แก้ไข"]}
            wideOnly={["รหัส"]}
          >
            {shownRows(group.rows).map(
              ({ item, code, central, transit, sheets }) => {
                if (
                  group.legacy &&
                  central.isZero() &&
                  transit.isZero() &&
                  sheets.every((sheet) => sheet.remaining.isZero())
                )
                  return null;
                const total = Quantity.sum([
                  central,
                  transit,
                  ...sheets.map((sheet) => sheet.remaining),
                ]);
                // Never set at any place and nothing anywhere: no figure yet, grey (as Inventory).
                const unset =
                  sheets.every((sheet) => !sheet.set) && total.isZero();
                // A row deleted in Settings only while it has a figure.
                if (item.removed && unset) return null;
                // A kind of meat: its name and central balance. An ingredient: its balances.
                const meat = isMeatItem(item.id)
                  ? meatEdit(item.id, item.name, central, "central")
                  : null;
                const key = meat ? `central:${item.id}` : `sku:${item.sku}`;
                const open = edit.editing(key);
                const input = (place: string) => (
                  <BalanceInput
                    key={place}
                    db={db}
                    edit={edit}
                    place={place}
                    name={item.name}
                  />
                );
                return (
                  <tr key={item.id} {...edit.rowProps(key)}>
                    <Cell className="font-mono whitespace-nowrap text-accent max-md:hidden">
                      {code || none}
                    </Cell>
                    <Cell className="min-w-28 font-semibold">
                      {meat?.name ?? item.name}
                      {code && (
                        <ItemCode className="md:hidden">{code}</ItemCode>
                      )}
                    </Cell>
                    {project ? null : open ? (
                      (meat?.kg ?? input(centralPlace))
                    ) : (
                      <Cell
                        right
                        tone={central.isNegative() ? "danger" : undefined}
                      >
                        {central.format()}
                      </Cell>
                    )}
                    {sites.map((place, i) =>
                      open ? (
                        input(place)
                      ) : (
                        <SheetCells key={place} sheet={sheets[i]} stacked />
                      ),
                    )}
                    {branched && (
                      <>
                        <Cell right>
                          {transit.isZero() ? none : transit.digits()}
                        </Cell>
                        <Cell
                          right
                          tone={total.isNegative() ? "danger" : undefined}
                        >
                          {total.format()}
                        </Cell>
                      </>
                    )}
                    <Cell
                      tone={
                        unset
                          ? undefined
                          : total.isPositive()
                            ? "success"
                            : "danger"
                      }
                      className={cn(
                        "whitespace-nowrap",
                        unset && "text-text-secondary",
                      )}
                    >
                      {unset
                        ? "ยังไม่ตั้งยอด"
                        : total.isPositive()
                          ? "พร้อมใช้"
                          : "หมด"}
                    </Cell>
                    {!(manager && group.types) && (
                      <Cell right className="py-1.5">
                        {group.legacy ? null : meat ? (
                          meat.actions
                        ) : item.sku ? (
                          <StockRowActions
                            ws={ws}
                            edit={edit}
                            id={key}
                            name={item.name}
                            disabled={!!item.removed}
                            start={() => balancesOf(ws, item.sku)}
                          />
                        ) : null}
                      </Cell>
                    )}
                  </tr>
                );
              },
            )}
            {shownRows(group.rows).length === 0 && (
              <tr>
                <Cell
                  colSpan={where.length + 3}
                  className="py-6 text-center text-text-secondary"
                >
                  {group.rows.length
                    ? "ไม่พบรายการที่กรอง"
                    : `ยังไม่มีรายการ เพิ่มใน Settings ของ ${projectName(db.config, shopProject)}`}
                </Cell>
              </tr>
            )}
          </StockTable>
        </DayCard>
      ))}
      {branched && <WasteWeekCard db={db} sheet="meat" today={today} />}
      <StockNotes ws={ws} title="บันทึกเนื้อและวัตถุดิบ" pick={fedBy} />
    </div>
  );
}
