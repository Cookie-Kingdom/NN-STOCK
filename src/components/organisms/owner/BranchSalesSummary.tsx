"use client";

import { useState } from "react";
import { Button } from "@/components/atoms/Button";
import { DatePicker } from "@/components/atoms/DatePicker";
import { Select } from "@/components/atoms/Select";
import { Muted } from "@/components/atoms/Text";
import { SegmentedChoice } from "@/components/molecules/SegmentedChoice";
import {
  TablePagination,
  usePagination,
} from "@/components/molecules/TablePagination";
import { TableFilter } from "@/components/molecules/TableFilter";
import { td, tf, th } from "@/components/organisms/shared/tableCell";
import { dateLabel } from "@/lib/format";
import { periodName } from "@/lib/period";
import {
  branchSalesSummary,
  noBranch,
  products,
  type Database,
} from "@/lib/store";
import { Quantity } from "@/lib/units";
import { cn } from "@/lib/utils";
import { FigureCard, FigureTable, Num } from "./PlTable";

const all = { value: "", label: "ทั้งหมด" };
/* A narrower inset on a phone; `!` beats the table grid's own px-3 on its cells. */
const tight = "max-md:px-1.5!";

/** สรุปยอดขายสาขา: how many of each product each branch sold, per month (first) or per day of
 *  the page's period (`period`, a `YYYY-MM` or a `YYYY`): one row per month, branch and product,
 *  filtered by any of the three, with the pieces of the rows shown added up under them.
 *  Shared by the project's Overview and Finance. */
export function BranchSalesSummary({
  db,
  period,
}: {
  db: Database;
  period: string;
}) {
  const [by, setBy] = useState<"day" | "month">("month");
  const [date, setDate] = useState("");
  const [branch, setBranch] = useState("");
  const [product, setProduct] = useState("");
  const list = products(db.config);
  // One row per product a day's branch sold, in the products' order.
  const sales = branchSalesSummary(db, period, by).rows.flatMap((row) =>
    list
      .filter((p) => row.counts[p.id]?.isZero() === false)
      .map((p) => ({
        key: row.key,
        branch: row.branch || noBranch,
        product: p,
        count: row.counts[p.id],
      })),
  );
  const label = (key: string) =>
    by === "day" ? dateLabel(key) : periodName(key);
  const distinct = (values: string[]) => [...new Set(values)];
  const dates = distinct(sales.map((r) => r.key));
  const names = distinct(sales.map((r) => r.branch));
  const sold = list.filter((p) => sales.some((r) => r.product === p));
  // A choice the period or the รายวัน/รายเดือน switch took away reads as ทั้งหมด.
  const pick = (value: string, values: string[]) =>
    values.includes(value) ? value : "";
  // A day is picked on the calendar, so it stands with no sale on it; a month from the list.
  const at =
    by === "day"
      ? date.length === 10 && date.startsWith(period)
        ? date
        : ""
      : pick(date, dates);
  const of = pick(branch, names);
  const what = pick(
    product,
    sold.map((p) => p.id),
  );
  const rows = sales.filter(
    (r) =>
      (!at || r.key === at) &&
      (!of || r.branch === of) &&
      (!what || r.product.id === what),
  );
  const pagination = usePagination(
    rows.length,
    `${period} ${by} ${at} ${of} ${what}`,
  );
  return (
    <FigureCard title="สรุปยอดขายสาขา" note="ตามที่สาขาจด">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3 border-b border-border px-3 py-3">
        <SegmentedChoice
          label="แสดงยอดขาย"
          value={by}
          onChange={setBy}
          options={[
            { value: "month", label: "รายเดือน" },
            { value: "day", label: "รายวัน" },
          ]}
        />
        {sales.length > 0 && (
          <>
            {by === "day" ? (
              <TableFilter label="วันที่">
                <DatePicker
                  variant="filter"
                  title="วันที่ขาย"
                  placeholder="ทุกวัน"
                  value={at}
                  onChange={setDate}
                  min={dates[dates.length - 1]}
                  max={dates[0]}
                  clearable
                />
              </TableFilter>
            ) : (
              <TableFilter label="เดือน">
                <Select
                  variant="filter"
                  value={at}
                  onChange={setDate}
                  options={[
                    all,
                    ...dates.map((value) => ({ value, label: label(value) })),
                  ]}
                />
              </TableFilter>
            )}
            <TableFilter label="สาขา">
              <Select
                variant="filter"
                value={of}
                onChange={setBranch}
                options={[all, ...names.map((value) => ({ value }))]}
              />
            </TableFilter>
            <TableFilter label="สินค้า">
              <Select
                variant="filter"
                value={what}
                onChange={setProduct}
                options={[
                  all,
                  ...sold.map((p) => ({ value: p.id, label: p.name })),
                ]}
              />
            </TableFilter>
            {(at || of || what) && (
              <Button
                size="sm"
                className="min-h-10"
                onClick={() => {
                  setDate("");
                  setBranch("");
                  setProduct("");
                }}
              >
                ล้างตัวกรอง
              </Button>
            )}
          </>
        )}
      </div>
      {rows.length ? (
        <>
          <FigureTable paginate={false}>
            <thead>
              <tr>
                <th className={cn(th, tight)}>
                  {by === "day" ? "วันที่" : "เดือน"}
                </th>
                <th className={cn(th, tight)}>สาขา</th>
                <th className={cn(th, tight)}>สินค้า</th>
                <th className={cn(th, tight, "text-right")}>จำนวน</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(pagination.start, pagination.end).map((row) => (
                <tr key={`${row.key} ${row.branch} ${row.product.id}`}>
                  <td className={cn(td, tight, "whitespace-nowrap")}>
                    {label(row.key)}
                  </td>
                  <td className={cn(td, tight, "whitespace-nowrap")}>
                    {row.branch}
                  </td>
                  <td className={cn(td, tight)}>{row.product.name}</td>
                  <Num className={tight}>{row.count.format()}</Num>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td className={cn(td, tf, tight)} colSpan={3}>
                  รวม
                </td>
                <Num className={cn(tf, tight)}>
                  {Quantity.sum(
                    rows.map((r) => r.count),
                    // A unit only when every row counts the same product.
                    rows.every((r) => r.product === rows[0].product)
                      ? rows[0].product.unit
                      : "",
                  ).format()}
                </Num>
              </tr>
            </tfoot>
          </FigureTable>
          <TablePagination total={rows.length} {...pagination} />
        </>
      ) : sales.length ? (
        <Muted className="px-5 py-3 text-body-sm max-md:px-4">
          ไม่มียอดขายที่ตรงกับตัวกรอง
        </Muted>
      ) : (
        <Muted className="px-5 py-3 text-body-sm max-md:px-4">
          ยังไม่มียอดขายของสาขาใน{periodName(period)}
        </Muted>
      )}
    </FigureCard>
  );
}
