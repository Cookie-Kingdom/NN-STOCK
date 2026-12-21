"use client";

import { Fragment, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { Badge } from "@/components/atoms/Badge";
import { Button } from "@/components/atoms/Button";
import { MissingMark } from "@/components/atoms/MissingMark";
import { Panel } from "@/components/atoms/Panel";
import { Stat } from "@/components/atoms/Stat";
import { Caption, Muted } from "@/components/atoms/Text";
import { DayCard } from "@/components/molecules/DayCard";
import { EditCell } from "@/components/molecules/EditCell";
import { Cell, StockTable } from "@/components/organisms/branch/BranchStock";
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
  ingredientList,
  isMeatItem,
  lotMeatType,
  meatStock,
  meatTypes,
  orderLine,
  rawMeatTypes,
  cookedMeatTypes,
  pendingTransfers,
  placeLabel,
  places,
  purchaseLots,
  poInfo,
  stockLines,
  titles,
  sheetItems,
  sheetNote,
  sheetOf,
  wasteWeek,
  type Database,
  type Entry,
  type Material,
  type Sheet,
} from "@/lib/store";

import { MeatStockDialog } from "./MeatStockDialog";
import { figureGrid } from "./PlTable";
import { StockNotes } from "./StockNotes";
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

/** One item at one branch on `today`, as its daily sheet reads (`branchItem`): what is left
 *  (red below zero; the latest balance, and that it is, while today's sheet is not saved) and
 *  today's waste with its reason, each in the item's unit. Two cells, or `stacked` one cell
 *  with the waste under the balance (the Inventory table has no room for a column more). */
export function SheetCells({
  db,
  branch,
  item,
  today,
  stacked,
}: {
  db: Database;
  branch: string;
  item: Material;
  today: string;
  stacked?: boolean;
}) {
  const { remaining, waste, reason, saved } = branchItem(
    db,
    branch,
    item.id,
    today,
  );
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
        {!saved && <span className={under}>ยังไม่บันทึกวันนี้</span>}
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
          บันทึกแล้ว {saved} จาก {branches.length * 7} ใบ ({branches.length}{" "}
          สาขา × 7 วัน) · วันที่ไม่บันทึกไม่ถือว่า waste เป็น 0
        </Caption>
      }
    >
      {items.size ? (
        <StockTable columns={columns} right={["Waste"]}>
          {[...items.values()].map((item) => (
            <Fragment key={item.id}>
              <tr>
                <Cell className="font-semibold">{item.name}</Cell>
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

/** Raw PO balances and cooked stock by code; expand a row to trace lots and allocate meat.
 * Legacy shipments retain their original meat identity until explicitly migrated. */
export function OwnerMeatStock({ ws }: { ws: Workspace }) {
  const { db, today } = ws;
  const [adding, setAdding] = useState(false);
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
  /** The notes this page is worked out from: the meat added or set directly, the meat sent to
   *  a branch (no SKU), and an ingredient's moves and set balances. */
  const fedBy = (e: Entry) =>
    e.kind === "meatStock" ||
    (e.kind === "transfer" &&
      (!e.values.sku || ingredients.has(e.values.sku))) ||
    (e.kind === "stockAdjust" &&
      (ingredients.has(e.values.sku ?? "") ||
        types.some((type) => type.code === e.values.sku)));
  const where = [...places.map(placeLabel), "ระหว่างส่ง", "รวม", "สถานะ"];
  // Each reads the whole log: worked out once per db and day, not on every keystroke of a row edit.
  const { waiting, held, whereOf, legacyHeld, heldKg, centralKg } =
    useMemo(() => {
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
      /** Where an item is besides the branches: a kind of meat in the smoked meat kept in the central warehouse
       *  (its คลังกลาง) and on its way to a branch, by its meat code; an ingredient in the central
       *  warehouse and on its way, by its ING code (`stockLines`). */
      const whereOf = (item: Material) => {
        if (!isMeatItem(item.id)) {
          const line = lines.get(item.sku);
          const zero = Quantity.zero(item.unit);
          return {
            code: item.sku,
            central: line?.at[centralPlace] ?? zero,
            transit: line?.inTransit ?? zero,
          };
        }
        return {
          code: meatTypes(db.config).find((type) => type.id === item.id)?.code,
          central: centralMeatStock(db, item.id),
          transit: Quantity.sum(
            sent
              .filter(
                (e) =>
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
          branches.some(
            (branch) =>
              !branchItem(db, branch, type.id, today).remaining.isZero(),
          )
        );
      });
      // The head's figures: the เนื้อดิบ table's ฝากผู้ขาย and the cooked table's คลังกลาง, summed.
      const raw = new Set(rawMeatTypes(db.config).map((type) => type.id));
      const heldKg = Quantity.sum(
        held.filter((po) => raw.has(po.meatType)).map((po) => po.kg),
        kgUnit,
      );
      const centralKg = Quantity.sum(
        cookedMeatTypes(db.config).map((type) => centralMeatStock(db, type.id)),
        kgUnit,
      );
      return { waiting, held, whereOf, legacyHeld, heldKg, centralKg };
    }, [db, today]);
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
      name: (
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
                  branches.flatMap((branch) => {
                    const balance = String(
                      branchItem(db, branch, id, today).remaining.rounded()
                        .value,
                    );
                    return [
                      [branch, balance],
                      [`previous.${branch}`, balance],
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
      <Panel
        // Two figures and two button cards: four even tracks, so the row never wraps.
        className={cn(
          figureGrid,
          manager ? "md:grid-cols-3" : "md:grid-cols-4",
        )}
        aria-label="สรุปเนื้อ"
      >
        <Stat
          label="เนื้อดิบฝากผู้ขาย"
          value={heldKg.format()}
          note="ยอดฝากผู้ขายรวมจาก PO เนื้อ"
        />
        <Stat
          label="เนื้อรมควันที่คลังกลาง"
          value={centralKg.format()}
          note="เนื้อปรุงสุกที่คลังกลาง รวมทุกรหัส"
        />
        {/* The page's jot buttons, a tile each: two tracks of the row, the row's gap between. */}
        <div
          role="group"
          aria-label="จดบันทึก"
          className={
            manager
              ? "grid max-md:col-span-2"
              : "col-span-2 grid grid-cols-2 gap-4 max-md:gap-3"
          }
        >
          <Button
            variant="primary"
            icon={<Plus />}
            className="h-full"
            // A meat type picked opens the meat layout of the form.
            onClick={() => {
              const first = manager
                ? undefined
                : cookedMeatTypes(db.config).find((type) => !type.removed);
              ws.jot({
                kind: "transfer",
                values: first
                  ? { meatType: first.id, from: centralPlace }
                  : undefined,
              });
            }}
          >
            {manager ? titles.transfer : "จัดสรรเนื้อ"}
          </Button>
          {!manager && (
            <Button
              variant="secondary"
              className="h-full"
              onClick={() => setAdding(true)}
            >
              เพิ่มเนื้อ
            </Button>
          )}
        </div>
      </Panel>
      {adding && <MeatStockDialog ws={ws} onClose={() => setAdding(false)} />}
      <DayCard
        aria-label="เนื้อดิบ (กก.)"
        title="เนื้อดิบ (กก.)"
        aside={
          <Caption>
            ยอดจาก PO เนื้อ{!manager && " · แก้ไขข้อมูลต้นทางได้ที่ Lots"}
          </Caption>
        }
      >
        <StockTable
          columns={["รหัส", "รายการ", "ฝากผู้ขาย", "รายละเอียด"]}
          right={["ฝากผู้ขาย"]}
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
            if (type.removed && !pos.length && !processing.length) return null;
            return (
              <tr key={type.id}>
                <Cell className="font-mono whitespace-nowrap text-accent max-md:hidden">
                  {type.code}
                </Cell>
                <Cell className="min-w-28 font-semibold">{type.name}</Cell>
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
                            {lot.poId} · {lot.values.supplier} · ฝากผู้ขาย{" "}
                            {kg.format()}
                          </span>
                        ))}
                        {processing.map(({ lot, round }) => (
                          <div
                            key={round.dispatch.id}
                            className="flex flex-wrap items-center gap-2"
                          >
                            <span>
                              {lot.poId} · {round.number} · Chef House · ส่ง{" "}
                              {round.sentKg.format()} · รอจดหลังรมควัน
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
      {[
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
        { title: "วัตถุดิบของสาขา", types: null, legacy: false },
      ]
        .filter((group) => !group.legacy || legacyHeld)
        .map((group) => (
          <DayCard
            key={group.title}
            aria-label={group.title}
            title={group.title}
            // A light rule between the columns.
            className="[&_:is(td,th)+:is(td,th)]:border-l"
            aside={<SheetStatus db={db} sheet="meat" today={today} />}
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
              {(group.types
                ? group.types.map((type): Material => ({
                    id: type.id,
                    sku: type.code,
                    name: type.name,
                    unit: kgUnit,
                    removed: type.removed,
                  }))
                : sheetItems(db, "meat").filter((item) => !isMeatItem(item.id))
              ).map((item) => {
                const { code, central, transit } = whereOf(item);
                const sheets = branches.map((b) =>
                  branchItem(db, b, item.id, today),
                );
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
                // Never set at a branch and nothing anywhere: no figure yet, grey (as Inventory).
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
                    </Cell>
                    {open ? (
                      (meat?.kg ?? input(centralPlace))
                    ) : (
                      <Cell
                        right
                        tone={central.isNegative() ? "danger" : undefined}
                      >
                        {central.format()}
                      </Cell>
                    )}
                    {branches.map((branch) =>
                      open ? (
                        input(branch)
                      ) : (
                        <SheetCells
                          key={branch}
                          db={db}
                          branch={branch}
                          item={item}
                          today={today}
                          stacked
                        />
                      ),
                    )}
                    <Cell right>
                      {transit.isZero() ? none : transit.digits()}
                    </Cell>
                    <Cell
                      right
                      tone={total.isNegative() ? "danger" : undefined}
                    >
                      {total.format()}
                    </Cell>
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
              })}
            </StockTable>
          </DayCard>
        ))}
      <WasteWeekCard db={db} sheet="meat" today={today} />
      <StockNotes ws={ws} title="บันทึกเนื้อและวัตถุดิบ" pick={fedBy} />
      <Caption className="flex flex-col gap-1">
        {[
          manager
            ? `ผู้ดูแลสาขาบันทึกใบสต๊อกรายวันจากหน้า Stock ของสาขา เนื้อทั้งหมดให้ Owner จัดสรร หน้านี้ดูได้อย่างเดียว ส่วนวัตถุดิบย้ายได้จากปุ่ม "${titles.transfer}"`
            : 'ผู้ดูแลสาขาบันทึกใบสต๊อกรายวันจากหน้า Stock ของสาขา "จัดสรรเนื้อ" ส่งเนื้อรมควันจากคลังกลางไปสาขา เข้าสต๊อกสาขาทันทีหรือเมื่อสาขากดยืนยันรับ',
          "ไอคอนแก้ไขท้ายแถวของวัตถุดิบเปิดช่องยอดคงเหลือของคลังกลางและแต่ละสาขาในแถว พร้อมปุ่มบันทึกและยกเลิก ใช้วันที่ปัจจุบันอัตโนมัติ ยอดที่ตั้งเป็นยอดสิ้นวันนั้นและคงอยู่แม้มีการบันทึกย้อนหลัง บันทึกเนื้อและวัตถุดิบท้ายหน้าแก้ไขหรือลบได้",
          ...(manager
            ? []
            : [
                "เพิ่มเนื้อได้โดยตรง กดไอคอนแก้ไขท้ายแถวเพื่อเปลี่ยนชื่อและยอดในแถว (ใช้วันที่ปัจจุบันอัตโนมัติ) เก็บประวัติใน Daily Log ไม่สร้าง PO หนี้ หรือต้นทุน ชื่อชนิดเนื้อใช้ร่วมกับ Settings",
              ]),
          "PO จากไฟล์เดิมไม่นับเป็นสต๊อก · SO เดิมที่ไม่ได้ระบุเนื้อปรุงสุกยังนับในชนิดเนื้อเดิมจนกว่าจะย้ายข้อมูลอย่างชัดเจน",
          `เนื้อปรุงสุกหนึ่งแถวต่อรหัส รวมเนื้อที่กลับจากรมควันและเนื้อที่เพิ่มโดยตรงเป็นของคลังกลาง ${manager ? "" : "กด 「จัดสรรเนื้อ」 เพื่อส่งตามชนิดเนื้อ "}คลังกลางของเนื้อคือเนื้อรมควันที่เก็บไว้ ของวัตถุดิบคือยอดซื้อเข้าจากหน้า Accounting ลบยอดที่จัดสรรออก ระหว่างส่งคือของที่ส่งแล้วและรอสาขากดยืนยันรับ ช่องรวมนับของระหว่างส่งด้วย`,
          "คงเหลือ = ยอดยกมา + รับเข้า − ใช้ไป − ตัดจากยอดขาย ของใบสต๊อกรายวัน Waste นับรวมอยู่ในยอดใช้ไปแล้ว",
          "ตัดจากยอดขาย: เว็บตัดให้เองจากยอดขายและกล่องที่แจก ตามส่วนประกอบของสินค้าใน Settings ยกเว้นเนื้อ ที่สาขาชั่งแล้วกรอกเองในยอดใช้ไป",
          "วันนี้ยังไม่บันทึก: คงเหลือคือยอดล่าสุดที่ยกมา",
          '"—" = ยังไม่มีตัวเลขของวันนี้',
          "ช่องสีแดงคือยอดติดลบ",
        ].map((line) => (
          <span key={line}>{line}</span>
        ))}
      </Caption>
    </div>
  );
}
