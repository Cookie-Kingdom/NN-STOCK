"use client";

import { useMemo, useState } from "react";
import { Badge } from "@/components/atoms/Badge";
import { Button } from "@/components/atoms/Button";
import { MissingMark } from "@/components/atoms/MissingMark";
import { Panel } from "@/components/atoms/Panel";
import { ScrollX } from "@/components/atoms/ScrollX";
import { Stat } from "@/components/atoms/Stat";
import { Caption, Muted } from "@/components/atoms/Text";
import { EditCell } from "@/components/molecules/EditCell";
import { EmptyState } from "@/components/molecules/EmptyState";
import { RowEditActions } from "@/components/molecules/RowEditActions";
import { grid, td, th } from "@/components/organisms/shared/tableCell";
import { useRowEdit } from "@/components/organisms/shared/useRowEdit";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { dateLabel, qty } from "@/lib/format";
import { latestDatabase } from "@/lib/persistence";
import {
  assetDepreciation,
  boughtBy,
  ledgerAssets,
  mutate,
  placeLabel,
  skuNames,
  type LedgerRow,
  type Values,
} from "@/lib/store";
import { cn } from "@/lib/utils";
import { Num, figureGrid } from "./PlTable";
import {
  FilterRow,
  central,
  none,
  passes,
  projectOf,
  statusTone,
  type Column,
  type Ledger,
} from "./accountingParts";
import { RowActions } from "./AccountingRowDialog";
import { balanceBaht, flowBaht } from "./MoneySummary";
import { usePeriod } from "./overviewParts";
import { SkuDialog, assetsTitle } from "./SkuDialog";

const unplaced = "ยังไม่ระบุ";
const placeOf = (row: LedgerRow) =>
  row.location ? placeLabel(row.location) : unplaced;
const columns: Column<LedgerRow>[] = [
  { name: "วันที่ซื้อ", filter: "text", text: (row) => dateLabel(row.date) },
  { name: "รายการ", filter: "text", text: (row) => `${row.item} ${row.sku}` },
  { name: "โปรเจกต์", filter: "pick", values: (row) => [projectOf(row)] },
  { name: "สถานที่", filter: "pick", values: (row) => [placeOf(row)] },
  {
    name: "ผู้ขาย",
    filter: "pick",
    values: (row) => [row.vendor],
    search: true,
  },
  { name: "จำนวน", filter: "min", figure: (row) => row.qty },
  { name: "ราคาทุน", filter: "min", figure: (row) => row.paid },
  { name: "สถานะ", filter: "pick", values: (row) => [row.statusLabel] },
];

/** 「สินทรัพย์」: what the expenses of ประเภทสินค้า สินทรัพย์ bought (`ledgerAssets`), at cost,
 *  where each stands (the expense's สถานที่), the cost in all and per place, a filter under
 *  every column, and the row's 「รายละเอียด」 「แก้ไข」 「ลบ」. Over the period picked: each
 *  asset's depreciation (`AssetLives`, its life set there) and 「รายการสินทรัพย์」 (`SkuDialog`). */
export function AccountingAssets({
  ws,
  ledger,
}: {
  ws: Workspace;
  ledger: Ledger;
}) {
  const { db, today } = ws;
  const { key, control } = usePeriod(db, today);
  const [managing, setManaging] = useState(false);
  const [filters, setFilters] = useState<Record<string, string>>({});
  const assets = useMemo(() => ledgerAssets(ledger.all), [ledger]);
  // The stats and the per-asset table count what was held by the end of the period.
  const held = assets.filter((row) => boughtBy(row, key));
  const worn = assetDepreciation(db, key, today, held);
  const total = (pick: (d: (typeof worn)[number]) => number) =>
    worn.reduce((a, d) => a + pick(d), 0);
  // What was paid, or the amount jotted on one still to pay: the book's figure of an expense.
  const sum = (rows: LedgerRow[]) =>
    rows.reduce((a, row) => a + (row.paid ?? 0), 0);
  const places = [...new Set(held.map(placeOf))];
  const rows = assets.filter((row) =>
    columns.every((column) =>
      passes(column, row, (filters[column.name] ?? "").trim()),
    ),
  );
  const head = (
    <Panel className="flex flex-wrap items-stretch justify-between gap-3">
      {control}
      <Button onClick={() => setManaging(true)}>{assetsTitle}</Button>
      {managing && <SkuDialog ws={ws} onClose={() => setManaging(false)} />}
    </Panel>
  );
  if (!assets.length)
    return (
      <>
        {head}
        <AssetLives ws={ws} worn={worn} />
        <EmptyState text="ยังไม่มีสินทรัพย์" />
      </>
    );
  return (
    <>
      {head}
      <Panel className={figureGrid} aria-label="สรุปสินทรัพย์">
        <Stat
          label="ราคาทุนรวม"
          value={balanceBaht(sum(held))}
          note={`${held.length} รายการ`}
        />
        <Stat
          label="ค่าเสื่อมราคางวดนี้"
          value={flowBaht(
            total((d) => d.period),
            "out",
          )}
        />
        <Stat
          label="ค่าเสื่อมราคาสะสม"
          value={flowBaht(
            total((d) => d.accumulated),
            "out",
          )}
        />
        <Stat
          label="มูลค่าตามบัญชี"
          value={balanceBaht(total((d) => d.book))}
        />
        {places.map((place) => {
          const of = held.filter((row) => placeOf(row) === place);
          return (
            <Stat
              key={place}
              label={place}
              value={balanceBaht(sum(of))}
              note={`${of.length} รายการ`}
            />
          );
        })}
      </Panel>
      <AssetLives ws={ws} worn={worn} />
      <Panel flush className="overflow-hidden">
        <ScrollX className="relative">
          <table className={grid} aria-label="สินทรัพย์">
            <thead>
              <tr>
                {columns.map((column) => (
                  <th
                    key={column.name}
                    className={cn(th, column.filter === "min" && "text-right")}
                  >
                    {column.name}
                  </th>
                ))}
                <th className={th}>
                  <span className="sr-only">รายละเอียด / แก้ไข / ลบ</span>
                </th>
              </tr>
              <FilterRow
                columns={columns}
                all={assets}
                filters={filters}
                setFilters={setFilters}
              />
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td className={cn(td, "whitespace-nowrap")}>
                    {dateLabel(row.date)}
                  </td>
                  <td className={cn(td, "min-w-40")}>
                    {row.item ? (
                      <>
                        <span className="block">{row.item}</span>
                        {row.sku && <Caption as="span">{row.sku}</Caption>}
                      </>
                    ) : (
                      <MissingMark />
                    )}
                  </td>
                  <td className={cn(td, "whitespace-nowrap")}>
                    {row.purpose === "project" ? (
                      row.project || <MissingMark />
                    ) : (
                      <Muted as="span">{central}</Muted>
                    )}
                  </td>
                  <td className={cn(td, "whitespace-nowrap")}>
                    {row.location ? (
                      placeLabel(row.location)
                    ) : (
                      <Muted as="span">{unplaced}</Muted>
                    )}
                  </td>
                  <td className={td}>{row.vendor || none}</td>
                  <Num>
                    {row.qty === null
                      ? none
                      : `${qty(row.qty)}${row.unit && ` ${row.unit}`}`}
                  </Num>
                  <Num>{row.paid === null ? none : balanceBaht(row.paid)}</Num>
                  <td className={td}>
                    <Badge tone={statusTone[row.status]}>
                      {row.statusLabel}
                    </Badge>
                  </td>
                  <td className={cn(td, "px-2 whitespace-nowrap")}>
                    <RowActions ws={ws} row={row} ledger={ledger} />
                  </td>
                </tr>
              ))}
              {!rows.length && (
                <tr>
                  <td
                    colSpan={columns.length + 1}
                    className={cn(td, "text-text-secondary")}
                  >
                    ไม่มีรายการตามตัวกรอง
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </ScrollX>
      </Panel>
    </>
  );
}

/** Per asset of 「รายการสินทรัพย์」 (a deleted one only while bought), then the purchases of no
 *  code there: cost, useful life (edited in place, saved on its `skuNames` row), depreciation
 *  of the period, accumulated and book value (`depreciation`, each purchase apart, summed). */
function AssetLives({
  ws,
  worn,
}: {
  ws: Workspace;
  worn: ReturnType<typeof assetDepreciation>;
}) {
  const { db, account, today } = ws;
  const edit = useRowEdit(
    (sku, draft) => {
      const latest = latestDatabase();
      const rows: Values[] = JSON.parse(latest.config.skuNames || "[]");
      return mutate(
        latest,
        account,
        "config",
        {
          skuNames: JSON.stringify(
            rows.map((row) =>
              row.sku === sku ? { ...row, life: draft.life.trim() } : row,
            ),
          ),
        },
        "",
        today,
      );
    },
    (sku) =>
      ws.setToast(
        `บันทึกแล้ว: อายุการใช้งาน ${skuNames(db.config).get(sku)?.name ?? ""}`,
      ),
  );
  const busy = edit.saving || edit.id !== null;
  const sum = (sku: string | null) => {
    const of = worn.filter((d) =>
      sku === null ? !skuNames(db.config).has(d.row.sku) : d.row.sku === sku,
    );
    const add = (pick: (d: (typeof of)[number]) => number) =>
      of.reduce((a, d) => a + pick(d), 0);
    return {
      bought: of.length,
      cost: add((d) => d.cost),
      period: add((d) => d.period),
      accumulated: add((d) => d.accumulated),
      book: add((d) => d.book),
    };
  };
  const rows = [
    ...[...skuNames(db.config)].map(([sku, asset]) => ({
      sku,
      name: asset.name,
      removed: asset.removed,
      life: asset.life ?? "",
      ...sum(sku),
    })),
    {
      sku: "",
      name: "ไม่มีรหัสสินทรัพย์",
      removed: "",
      life: "",
      ...sum(null),
    },
  ].filter((row) => (row.sku && !row.removed) || row.bought);
  if (!rows.length) return null;
  return (
    <Panel flush className="overflow-hidden">
      <ScrollX className="relative">
        <table className={grid} aria-label="ค่าเสื่อมราคาแยกตามสินทรัพย์">
          <thead>
            <tr>
              <th className={th}>สินทรัพย์</th>
              {[
                "ราคาทุน",
                "อายุการใช้งาน (ปี)",
                "ค่าเสื่อมราคางวดนี้",
                "ค่าเสื่อมราคาสะสม",
                "มูลค่าตามบัญชี",
              ].map((name) => (
                <th key={name} className={cn(th, "text-right")}>
                  {name}
                </th>
              ))}
              <th className={th}>
                <span className="sr-only">แก้ไขอายุการใช้งาน</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.sku} {...edit.rowProps(row.sku)}>
                <td className={cn(td, "min-w-40")}>
                  <span className="block">
                    {row.name}
                    {row.removed && <Badge className="ml-2">ลบแล้ว</Badge>}
                  </span>
                  {row.sku && <Caption as="span">{row.sku}</Caption>}
                </td>
                <Num>{balanceBaht(row.cost)}</Num>
                <Num>
                  {row.sku ? (
                    <EditCell
                      editing={edit.editing(row.sku)}
                      autoFocus
                      type="number"
                      min="0"
                      label={`อายุการใช้งาน (ปี) ${row.name}`}
                      value={edit.draft.life ?? ""}
                      onChange={(life) => edit.set("life", life)}
                    >
                      {row.life ? qty(Number(row.life)) : none}
                    </EditCell>
                  ) : (
                    none
                  )}
                </Num>
                <Num>{flowBaht(row.period, "out")}</Num>
                <Num>{flowBaht(row.accumulated, "out")}</Num>
                <Num>{balanceBaht(row.book)}</Num>
                <td className={cn(td, "px-2 whitespace-nowrap")}>
                  {row.sku && (
                    <RowEditActions
                      name={row.name}
                      editing={edit.editing(row.sku)}
                      saving={edit.saving}
                      error={edit.error}
                      disabled={busy}
                      onEdit={() => edit.start(row.sku, { life: row.life })}
                      onSave={edit.save}
                      onCancel={edit.cancel}
                    />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollX>
    </Panel>
  );
}
