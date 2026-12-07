"use client";

import { useMemo, useState } from "react";
import { Badge } from "@/components/atoms/Badge";
import { MissingMark } from "@/components/atoms/MissingMark";
import { Panel } from "@/components/atoms/Panel";
import { ScrollX } from "@/components/atoms/ScrollX";
import { Stat } from "@/components/atoms/Stat";
import { Caption, Muted } from "@/components/atoms/Text";
import { EmptyState } from "@/components/molecules/EmptyState";
import { Notice } from "@/components/molecules/Notice";
import { grid, td, th } from "@/components/organisms/shared/tableCell";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { dateLabel, qty } from "@/lib/format";
import { ledgerAssets, placeLabel, type LedgerRow } from "@/lib/store";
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
import { balanceBaht } from "./MoneySummary";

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
 *  with no depreciation: where each stands (the expense's สถานที่), the cost in all and per
 *  place, a filter under every column, and the row's 「รายละเอียด」 「แก้ไข」 「ลบ」. */
export function AccountingAssets({
  ws,
  ledger,
}: {
  ws: Workspace;
  ledger: Ledger;
}) {
  const [filters, setFilters] = useState<Record<string, string>>({});
  const assets = useMemo(() => ledgerAssets(ledger.all), [ledger]);
  // What was paid, or the amount jotted on one still to pay: the book's figure of an expense.
  const sum = (rows: LedgerRow[]) =>
    rows.reduce((a, row) => a + (row.paid ?? 0), 0);
  const places = [...new Set(assets.map(placeOf))];
  const rows = assets.filter((row) =>
    columns.every((column) =>
      passes(column, row, (filters[column.name] ?? "").trim()),
    ),
  );
  const notice = (
    <Notice className="my-0 text-body-sm">
      สินทรัพย์มาจากค่าใช้จ่ายที่ประเภทสินค้าเป็น 「สินทรัพย์」
      ระบุสถานที่ได้ในฟอร์มบันทึกรายจ่าย · ราคาทุนตามที่จ่าย ไม่คิดค่าเสื่อมราคา
    </Notice>
  );
  if (!assets.length)
    return (
      <>
        {notice}
        <EmptyState text="ยังไม่มีสินทรัพย์" />
      </>
    );
  return (
    <>
      {notice}
      <Panel className={figureGrid} aria-label="สรุปสินทรัพย์">
        <Stat
          label="ราคาทุนรวม"
          value={balanceBaht(sum(assets))}
          note={`${assets.length} รายการ`}
        />
        {places.map((place) => {
          const of = assets.filter((row) => placeOf(row) === place);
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
