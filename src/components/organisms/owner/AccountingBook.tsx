"use client";

import { useMemo, useState } from "react";
import { Download } from "lucide-react";
import { Badge } from "@/components/atoms/Badge";
import { Button } from "@/components/atoms/Button";
import { Input } from "@/components/atoms/Input";
import { MissingMark } from "@/components/atoms/MissingMark";
import { ScrollX } from "@/components/atoms/ScrollX";
import { Panel } from "@/components/atoms/Panel";
import { Stat } from "@/components/atoms/Stat";
import { Caption } from "@/components/atoms/Text";
import { ActionWithError } from "@/components/molecules/ActionWithError";
import { EmptyState } from "@/components/molecules/EmptyState";
import {
  TablePagination,
  usePagination,
} from "@/components/molecules/TablePagination";
import { grid, td, tf, th } from "@/components/organisms/shared/tableCell";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { baht, dateLabel, qty } from "@/lib/format";
import { periodName } from "@/lib/period";
import {
  cashBetween,
  cashOpening,
  expenseTypes,
  incomeTypes,
  ledgerPurposes,
  missingText,
  placeLabel,
  type Values,
} from "@/lib/store";
import { cn } from "@/lib/utils";
import { balanceBaht, flowBaht, isNegative } from "./MoneySummary";
import { Num } from "./PlTable";
import {
  FilterRow,
  directions,
  hasFile,
  none,
  passes,
  projectOf,
  type BookLine,
  type Column,
  type Ledger,
} from "./accountingParts";
import { RowActions } from "./AccountingRowDialog";

const directionColumn = "รายรับ / รายจ่าย";
/** เงินคงเหลือ against last month's (this month's ยอดยกมา), in %: null when that was 0. */
const versus = (left: number, carried: number) =>
  Math.round(carried)
    ? Math.round(((left - carried) / Math.abs(carried)) * 1000) / 10
    : null;
const columnsFor = (config: Values): Column<BookLine>[] => [
  {
    name: "วันที่",
    filter: "pick",
    values: ({ row }) => [row.date.slice(0, 7)],
    label: periodName,
  },
  {
    name: directionColumn,
    filter: "pick",
    values: ({ row }) => [directions[row.direction]],
  },
  {
    name: "ประเภท",
    filter: "pick",
    values: ({ row }) => [row.itemType || missingText],
    // Every type the forms offer, before any row has it (an income row's: `ledgerRows`); with
    // รายรับ / รายจ่าย picked, only that side's.
    fixed: (filters) => [
      ...(filters[directionColumn] === directions.out
        ? []
        : [incomeTypes.sales, incomeTypes.other, incomeTypes.capital]),
      ...(filters[directionColumn] === directions.in ? [] : expenseTypes),
    ],
    within: [directionColumn],
  },
  {
    name: "รายการ",
    filter: "text",
    text: ({ row }) => row.item || row.reference,
  },
  {
    name: "โปรเจกต์",
    filter: "pick",
    values: ({ row }) => [projectOf(row, config)],
  },
  { name: "เงินเข้า", filter: "min", figure: (line) => line.amountIn },
  { name: "เงินออก", filter: "min", figure: (line) => line.amountOut },
  { name: "คงเหลือ", filter: "min", figure: (line) => line.balance },
];
const sourceColumn = "ที่มา / ประเภทบิล";
const statusColumn = "สถานะ";
/** The rows found as an Excel sheet: every detail of the ledger under a bold head, then the
 *  book's money in, out and balance; a date and a figure are cells Excel can sort and sum. */
const sheet = (lines: BookLine[], config: Values) => [
  [
    "วันที่",
    directionColumn,
    sourceColumn,
    "เลขที่อ้างอิง (PO / ใบเสร็จ)",
    "ประเภท",
    "รายการ",
    "รหัส",
    "รายละเอียด / สเปก",
    "ผู้ขาย / รับจาก",
    "รายการของ",
    "โปรเจกต์",
    "สถานที่",
    "จำนวนซื้อ",
    "หน่วย",
    "ยอดตาม PO (งบที่กันไว้)",
    "ยอดรับ / จ่ายจริง",
    statusColumn,
    "เอกสารแนบ",
    "เงินเข้า",
    "เงินออก",
    "คงเหลือ",
  ].map((value) => ({ value, fontWeight: "bold" as const })),
  ...lines.map(({ row, amountIn, amountOut, balance }) => [
    { value: new Date(row.date), type: Date, format: "dd/mm/yyyy" },
    directions[row.direction],
    row.sourceLabel,
    row.reference,
    row.itemType,
    row.item,
    row.sku,
    row.detail,
    row.vendor,
    row.purposeLabel ?? ledgerPurposes[row.purpose],
    projectOf(row, config),
    row.location ? placeLabel(row.location) : "",
    row.qty,
    row.unit,
    row.poAmount,
    row.paid,
    row.statusLabel,
    hasFile(row) ? "มีไฟล์" : "ยังไม่มี",
    amountIn,
    amountOut,
    balance,
  ]),
];

/** 「บัญชี」: one book of the money that really came in and went out, newest first, under this
 *  month's money cards (ยอดยกมา, เงินเข้า, เงินออก, เงินคงเหลือ with its change from last month).
 *  Only rows in the book (`ledgerBook`, `inBook`): what is owed is in 「ค้างชำระ」, each payment
 *  toward it a row here on its own date. Green in, red out.
 *  The balance runs over the whole ledger from Settings' ยอดเงินยกมา, so no filter changes it.
 *  A search, a filter under every column, Excel, and the totals of what is found. */
export function AccountingBook({
  ws,
  ledger,
}: {
  ws: Workspace;
  ledger: Ledger;
}) {
  const { db, today } = ws;
  const { all, book } = ledger;
  const columns = useMemo(() => columnsFor(db.config), [db.config]);
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [search, setSearch] = useState("");
  const [downloadError, setDownloadError] = useState("");
  const month = today.slice(0, 7);
  // Each reads the whole log: worked out once per db and month, not on every keystroke.
  const { lines, cash, carried } = useMemo(() => {
    const before = cashBetween(db, "", month);
    return {
      lines: all.flatMap((row) => book.get(row) ?? []),
      cash: cashBetween(db, month, `${month}~`),
      carried: before.received - before.paid + cashOpening(db, `${month}~`),
    };
  }, [db, all, book, month]);
  const word = search.trim().toLowerCase();
  const found = lines.filter(
    (line) =>
      columns.every((column) =>
        passes(column, line, (filters[column.name] ?? "").trim()),
      ) &&
      (!word ||
        [
          line.row.item,
          line.row.itemType,
          line.row.detail,
          line.row.vendor,
          line.row.reference,
          line.row.sku,
        ].some((text) => text.toLowerCase().includes(word))),
  );
  // A long ledger draws its first rows; the totals below still count every row found.
  const pagination = usePagination(
    found.length,
    [word, ...columns.map((c) => filters[c.name] ?? "")].join("|"),
  );
  const filtered = !!search || Object.values(filters).some(Boolean);
  const counted = found;
  const totalIn = counted.reduce((a, line) => a + (line.amountIn ?? 0), 0);
  const totalOut = counted.reduce((a, line) => a + (line.amountOut ?? 0), 0);

  const left = carried + cash.received - cash.paid;
  const change = versus(left, carried);
  const head = "m-0 mb-3 text-label text-text-secondary";
  const summaryPanel = (
    <Panel aria-label="สรุปเงิน">
      <div className="grid gap-x-4 gap-y-5">
        <section aria-label="สรุปเงินของช่วงนี้" className="flex flex-col">
          <h3 className={head}>{periodName(month)}</h3>
          <div className="grid flex-1 auto-rows-fr grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
            <Stat label="ยอดยกมา" value={balanceBaht(carried)} />
            <Stat label="เงินเข้า" value={flowBaht(cash.received, "in")} />
            <Stat label="เงินออก" value={flowBaht(cash.paid, "out")} />
            <Stat
              label="เงินคงเหลือ"
              value={balanceBaht(left)}
              note={
                change !== null && (
                  <>
                    ส่วนต่างจากเดือนที่แล้ว{" "}
                    <Badge
                      tone={
                        change > 0
                          ? "success"
                          : change < 0
                            ? "danger"
                            : "neutral"
                      }
                    >
                      {change > 0 ? "+" : change < 0 ? "−" : ""}
                      {qty(Math.abs(change))}%
                    </Badge>
                  </>
                )
              }
            />
          </div>
        </section>
      </div>
    </Panel>
  );
  if (!lines.length)
    return (
      <>
        {summaryPanel}
        <EmptyState text='ยังไม่มีรายการ PO เนื้อและ PO รมควันจากหน้าล็อตรมควัน จะอยู่ที่นี่ ส่วนรายจ่ายและรายรับอื่นจดได้จากปุ่ม "บันทึกรายจ่าย" และ "บันทึกรายรับ"' />
      </>
    );

  /** A money cell: green in, red out. */
  const money = (line: BookLine, amount: number | null) => (
    <Num
      className={
        amount === null
          ? undefined
          : line.row.direction === "in"
            ? "text-success"
            : "text-danger"
      }
    >
      {amount === null ? none : baht(amount)}
    </Num>
  );
  const cell = (line: BookLine) => {
    const { row } = line;
    const moneyIn = row.direction === "in";
    return (
      <tr
        key={row.id}
        data-source={row.origin}
        data-direction={row.direction}
        data-status={row.status}
      >
        <td className={cn(td, "whitespace-nowrap")}>{dateLabel(row.date)}</td>
        <td className={cn(td, "text-center")}>
          <Badge tone={moneyIn ? "success" : "danger"}>
            {directions[row.direction]}
          </Badge>
        </td>
        <td className={cn(td, "whitespace-nowrap")}>
          {row.itemType || <MissingMark />}
        </td>
        <td className={cn(td, "min-w-48")}>
          {row.item || row.reference || <MissingMark />}
        </td>
        <td className={cn(td, "whitespace-nowrap")}>
          {projectOf(row, db.config)}
        </td>
        {moneyIn ? money(line, line.amountIn) : <Num />}
        {moneyIn ? <Num /> : money(line, line.amountOut)}
        <Num
          className={isNegative(line.balance) ? "text-danger" : "text-accent"}
        >
          {baht(line.balance)}
        </Num>
        <td className={cn(td, "px-1 whitespace-nowrap")}>
          <RowActions ws={ws} row={row} ledger={ledger} />
        </td>
      </tr>
    );
  };

  return (
    <>
      {summaryPanel}
      <Panel flush className="overflow-hidden">
        {/* The strip over the table, as on Finance's list; px-3 is this table's cell inset. */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3 border-b border-border px-3 py-3">
          <Input
            type="search"
            variant="filter"
            aria-label="ค้นหา"
            placeholder="ค้นหารายการ ประเภท ผู้ขาย เลขอ้างอิง หรือรหัส"
            className="min-w-64 flex-1 max-md:basis-full"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          {filtered && (
            <Button
              size="sm"
              className="min-h-10"
              onClick={() => {
                setFilters({});
                setSearch("");
              }}
            >
              ล้างตัวกรอง
            </Button>
          )}
          <ActionWithError error={downloadError} className="ml-auto">
            <Button
              size="sm"
              className="min-h-10"
              disabled={!found.length}
              onClick={async () => {
                setDownloadError("");
                try {
                  // Loaded on the click: the writer stays out of the page's bundle.
                  const { default: write } =
                    await import("write-excel-file/browser");
                  await write(sheet(found, db.config)).toFile(
                    `accounting-${today}.xlsx`,
                  );
                } catch {
                  setDownloadError("ดาวน์โหลดไม่สำเร็จ ลองอีกครั้ง");
                }
              }}
            >
              <Download size={16} aria-hidden />
              Download Excel
            </Button>
          </ActionWithError>
        </div>
        <ScrollX className="relative">
          <table className={grid} aria-label="บัญชีรายรับรายจ่าย">
            <thead>
              <tr>
                {columns.map((column) => (
                  <th key={column.name} className={cn(th, "text-center")}>
                    {column.name}
                  </th>
                ))}
                <th className={th}>
                  <span className="sr-only">รายละเอียด / ลบ</span>
                </th>
              </tr>
              <FilterRow
                columns={columns}
                all={lines}
                filters={filters}
                setFilters={setFilters}
              />
            </thead>
            <tbody>
              {found.slice(pagination.start, pagination.end).map(cell)}
              {!found.length && (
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
            {found.length > 0 && (
              <tfoot>
                <tr className="[&>td]:align-top">
                  <td colSpan={5} className={cn(td, tf)}>
                    รวม {counted.length} รายการ
                  </td>
                  <Num className={tf}>
                    <Caption as="span" className="block">
                      รวมเงินเข้า
                    </Caption>
                    <span className="text-success">{baht(totalIn)}</span>
                  </Num>
                  <Num className={tf}>
                    <Caption as="span" className="block">
                      รวมเงินออก
                    </Caption>
                    <span className="text-danger">{baht(totalOut)}</span>
                  </Num>
                  <Num className={tf}>
                    <Caption as="span" className="block">
                      สุทธิ
                    </Caption>
                    {balanceBaht(totalIn - totalOut)}
                  </Num>
                  <td className={cn(td, tf)} />
                </tr>
              </tfoot>
            )}
          </table>
        </ScrollX>
        <TablePagination total={found.length} {...pagination} />
      </Panel>
      <Caption aria-live="polite">
        {found.length} จาก {lines.length} รายการ
      </Caption>
    </>
  );
}
