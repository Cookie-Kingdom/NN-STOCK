"use client";

import { Fragment, useMemo, useState } from "react";
import {
  Building2,
  Download,
  FolderKanban,
  Pencil,
  Square,
  SquareCheck,
  Trash2,
} from "lucide-react";
import { Badge } from "@/components/atoms/Badge";
import { Button } from "@/components/atoms/Button";
import { IconButton } from "@/components/atoms/IconButton";
import { Input } from "@/components/atoms/Input";
import { MissingMark } from "@/components/atoms/MissingMark";
import { ScrollX } from "@/components/atoms/ScrollX";
import { Panel } from "@/components/atoms/Panel";
import { Select } from "@/components/atoms/Select";
import { SearchSelect } from "@/components/atoms/Combobox";
import { Caption, Muted } from "@/components/atoms/Text";
import { ActionWithError } from "@/components/molecules/ActionWithError";
import { EmptyState } from "@/components/molecules/EmptyState";
import { SegmentedChoice } from "@/components/molecules/SegmentedChoice";
import {
  TablePagination,
  usePagination,
} from "@/components/molecules/TablePagination";
import { AttachmentList } from "@/components/organisms/shared/AttachmentList";
import { grid, td, tf, th } from "@/components/organisms/shared/tableCell";
import { useEntryActions } from "@/components/organisms/shared/useEntryActions";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { dateLabel } from "@/lib/format";
import { periodName, rangeBuckets, shiftKey, stepName } from "@/lib/period";
import {
  advances,
  cashBetween,
  cashCarried,
  documentStates,
  editBlock,
  ledgerPurposes,
  ledgerRows,
  projectName,
  ledgerSources,
  ledgerStatuses,
  ledgerSummary,
  salesParts,
  supplierBalances,
  liveEntries,
  voidBlock,
  type LedgerRow,
  type LedgerStatus,
} from "@/lib/store";
import { Money } from "@/lib/units";
import { cn } from "@/lib/utils";
import { CashFlowChart } from "./CashFlowChart";
import { ChartRange, useChartRange } from "./ChartRange";
import { balanceBaht, flowBaht, MoneySummary } from "./MoneySummary";
import { Delta } from "./overviewParts";
import { Num } from "./PlTable";
import { SupplierBalances } from "./SupplierBalances";

const statusTone: Record<LedgerStatus, "warning" | "success" | "danger"> = {
  pending: "warning",
  paid: "success",
  cancelled: "danger",
};
const none = <Muted as="span">—</Muted>;
const isWebLink = (value = "") => /^https?:\/\/\S+$/i.test(value);
const central = "ส่วนกลาง";
/** A row's Project as the table and the Project filter name it. */
const projectOf = (row: LedgerRow) =>
  row.purpose === "project" ? row.project : central;
const hasFile = (row: LedgerRow) =>
  !!(row.entry ?? row.payNote)?.values.attachment ||
  isWebLink(row.entry?.values.link);
/** A column of the table, but the last (แก้ไข / ลบ): its head, and how its filter reads a
 *  row. `pick` offers what the ledger holds (a row may answer to more than one choice),
 *  `text` finds the typed words in it, `min` keeps a figure of the typed number or more. */
type Column = {
  name: string;
  label?: (value: string) => string;
  /** Hidden narrower than this; the Excel still holds it. */
  hide?: keyof typeof narrow;
} &
  // `search`: the choices grow with the ledger, so the filter is searched.
  (
    | { filter: "pick"; values: (row: LedgerRow) => string[]; search?: true }
    | { filter: "text"; text: (row: LedgerRow) => string }
    | { filter: "min"; figure: (row: LedgerRow) => number | null }
  );
/** A column hidden on a tablet (`xl`: the 1180 one shows about 860px beside the menu) or on a
 *  phone as well (`md`). */
const narrow = { xl: "max-xl:hidden", md: "max-md:hidden" } as const;
/** The money column of the Owner, who alone receives money in. */
const moneyColumn = "ยอดรับ / จ่ายจริง";
/** The parts of a sales receipt (`salesParts`), each with its baht; null where not typed. */
const partsOf = (row: LedgerRow) =>
  Object.entries(salesParts).map(([key, label]) => {
    const typed = row.direction === "in" && row.entry?.values[key];
    return { label, baht: typed ? Money.of(Number(typed)) : null };
  });
/** The two ways money goes, as the table and its filters name them. */
const directions = { in: "รายรับ", out: "รายจ่าย" } as const;
const directionColumn = "รายรับ / รายจ่าย";
/** Money in with its sign ("+฿1,850"); `format` already signs a negative. */
const signed = (x: Money) => `${x.isPositive() ? "+" : ""}${x.format()}`;
const sourceColumn = "ที่มา / ประเภทบิล";
const statusColumn = "สถานะ";
const documentColumn = "เอกสาร";
const columns: Column[] = [
  {
    name: "วันที่",
    filter: "pick",
    values: (row) => [row.date.slice(0, 7)],
    label: periodName,
  },
  {
    name: directionColumn,
    filter: "pick",
    values: (row) => [directions[row.direction]],
  },
  {
    name: sourceColumn,
    hide: "md",
    filter: "pick",
    // A PO row is also found under the two kinds of PO together (the PO รอจ่าย button).
    values: (row) =>
      row.origin === "po"
        ? [ledgerSources.po, row.sourceLabel]
        : [row.sourceLabel],
  },
  {
    name: "เลขที่อ้างอิง (PO / ใบเสร็จ)",
    hide: "md",
    filter: "text",
    text: (row) => row.reference,
  },
  {
    name: "ประเภทสินค้า",
    hide: "xl",
    filter: "pick",
    values: (row) => [row.itemType],
  },
  { name: "รายการ", filter: "text", text: (row) => `${row.item} ${row.sku}` },
  {
    name: "รายละเอียด / สเปก",
    hide: "xl",
    filter: "text",
    text: (row) => row.detail,
  },
  // Who was paid, or on a รายรับ row who paid (the income form's รับจาก).
  {
    name: "ผู้ขาย / ผู้ให้บริการ",
    hide: "md",
    filter: "pick",
    values: (row) => [row.vendor],
    search: true,
  },
  {
    name: "รายการของ",
    hide: "xl",
    filter: "pick",
    values: (row) => [row.purposeLabel ?? ledgerPurposes[row.purpose]],
  },
  {
    name: "Project",
    hide: "xl",
    filter: "pick",
    values: (row) => [projectOf(row)],
    search: true,
  },
  {
    name: "จำนวนซื้อ",
    hide: "xl",
    filter: "min",
    figure: (row) => row.qty?.value ?? null,
  },
  {
    name: "ยอดตาม PO (งบที่กันไว้)",
    hide: "md",
    filter: "min",
    figure: (row) => row.poAmount?.baht ?? null,
  },
  {
    // One money column for both ways: the row's sign and colour say which.
    name: moneyColumn,
    filter: "min",
    figure: (row) => (row.paid === null ? null : Math.abs(row.paid.baht)),
  },
  {
    name: statusColumn,
    filter: "pick",
    // รอจ่าย / จ่ายแล้ว of money out, รอรับ / รับแล้ว of money in.
    values: (row) => [row.statusLabel],
  },
  {
    // On a phone it folds under สถานะ.
    name: documentColumn,
    hide: "md",
    filter: "pick",
    values: (row) => (row.documents ? [documentStates[row.documents]] : []),
  },
  {
    name: "เอกสารแนบ",
    hide: "md",
    filter: "pick",
    values: (row) => [hasFile(row) ? "มีไฟล์" : "ยังไม่มี"],
  },
];
/** The columns a Manager has: no direction (every row it receives is money out) and no name
 *  that speaks of money in. */
const outNames: Record<string, string> = {
  [moneyColumn]: "ยอดจ่ายจริง",
};
const outColumns = columns
  .filter(({ name }) => name !== directionColumn)
  .map((column) => ({ ...column, name: outNames[column.name] ?? column.name }));
/** The rows found as an Excel sheet: the table's columns under a bold head, with SKU and หน่วย
 *  in columns of their own; a date and a figure are cells Excel can sort and sum. */
const sheet = (rows: LedgerRow[], columns: Column[], outOnly: boolean) => [
  [
    ...columns.flatMap(({ name }) =>
      name === "รายการ"
        ? [name, "SKU"]
        : name === "จำนวนซื้อ"
          ? [name, "หน่วย"]
          : name === moneyColumn
            ? [name, ...Object.values(salesParts)]
            : [name],
    ),
  ].map((value) => ({ value, fontWeight: "bold" as const })),
  ...rows.map((row) => [
    { value: new Date(row.date), type: Date, format: "dd/mm/yyyy" },
    ...(outOnly ? [] : [directions[row.direction]]),
    row.sourceLabel,
    row.reference,
    row.itemType,
    row.item,
    row.sku,
    row.detail,
    row.vendor,
    row.purposeLabel ?? ledgerPurposes[row.purpose],
    projectOf(row),
    row.qty?.value ?? null,
    row.unit,
    row.poAmount?.baht ?? null,
    row.paid?.baht ?? null,
    ...(outOnly ? [] : partsOf(row).map(({ baht }) => baht?.baht ?? null)),
    row.statusLabel,
    row.documents && documentStates[row.documents],
    hasFile(row) ? "มีไฟล์" : "ยังไม่มี",
  ]),
];
/** The columns left of the first money column (ยอดตาม PO, or on a phone the paid one): what
 *  the total row's label spans. */
const beforeTotals = (columns: Column[]) =>
  columns.findIndex((c) => c.name.startsWith("ยอด"));
/** `columns` as a width shows them: all, without the `xl` ones, or without both. */
const widths = (columns: Column[]) =>
  [
    [columns, "max-xl:hidden"],
    [columns.filter((c) => c.hide !== "xl"), "hidden md:max-xl:table-cell"],
    [columns.filter((c) => !c.hide), "md:hidden"],
  ] as const;
/** A body cell's class by its column's name, as `columns` names it. */
const hideOf = Object.fromEntries(
  columns.map((c) => [c.name, c.hide && narrow[c.hide]]),
);
/** Whether `row` passes what was picked or typed in `column`'s filter; all pass an empty one,
 *  and a minimum that is not a number. */
function passes(column: Column, row: LedgerRow, typed: string) {
  if (!typed) return true;
  if (column.filter === "pick") return column.values(row).includes(typed);
  if (column.filter === "text")
    return column.text(row).toLowerCase().includes(typed.toLowerCase());
  const min = Number(typed.replace(/,/g, ""));
  const figure = column.figure(row);
  return Number.isNaN(min) || (figure !== null && figure >= min);
}
/* A cell of the filter row: the head's fill, and narrow enough to keep the column's width. */
const filterCell =
  "border-b border-border-strong bg-surface-head py-1.5 align-middle";
/** The shop's ledger, money both ways. Out: every PO เนื้อ and PO รมควัน (worked out from the
 *  PO, its invoice and the payments to its supplier), every other money-out line of Finance
 *  (edited or deleted through the note it is of) and every expense jotted by hand. In: every income jotted by
 *  hand. Newest first, under the figures worked out from it (this month's money in, out and
 *  the net of the two; what is still awaited and what the POs still to pay hold) and a span
 *  picked on two calendars as bars (by day up to 62 days, by month past that; six months first), with a search, a filter under the head of every column, and the
 *  totals of what is shown; over it what the company still owes each supplier
 *  (`SupplierBalances`), paid with 「จ่ายเงิน」. Green is money that came in (รับแล้ว), not money awaited. A Manager
 *  reads the money out alone: its copy holds no money in, so no figure made with it shows. */
export function AccountingPage({ ws }: { ws: Workspace }) {
  const { db, account, today } = ws;
  const outOnly = account.role === "manager";
  const shownColumns = outOnly ? outColumns : columns;
  const { remove, markDocuments } = useEntryActions(ws);
  /** What each column's filter holds, by the column's name. */
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [search, setSearch] = useState("");
  const [downloadError, setDownloadError] = useState("");
  // The chart's span: the last six months until another is picked.
  const range = useChartRange(`${shiftKey(today.slice(0, 7), -5)}-01`, today);
  const { from, to } = range;
  const month = today.slice(0, 7);
  // Each reads the whole log: worked out once per db and day, not on every keystroke of a filter.
  const { all, live, summary, cash, carried, previous, owing, balances } =
    useMemo(() => {
      // The table, its filter and the sheet name a project, not its slug.
      const all = ledgerRows(db).map((row) => ({
        ...row,
        project: projectName(db.config, row.project),
      }));
      return {
        all,
        // A Finance row is of the note it was worked out from (a payment, a branch's sale or
        // gift box): its 「แก้ไข」 and 「ลบ」 act on that note.
        live: new Map(liveEntries(db).map((e) => [e.id, e])),
        summary: ledgerSummary(all),
        cash: cashBetween(db, month, `${month}~`),
        carried: cashCarried(db, month),
        previous: cashBetween(
          db,
          shiftKey(month, -1),
          `${shiftKey(month, -1)}~`,
        ),
        owing: advances(db).filter((person) => person.left.isPositive()),
        balances: supplierBalances(db, ""),
      };
    }, [db, month]);
  const word = search.trim().toLowerCase();
  const rows = all.filter(
    (row) =>
      shownColumns.every((column) =>
        passes(column, row, (filters[column.name] ?? "").trim()),
      ) &&
      (!word ||
        [
          row.item,
          row.itemType,
          row.detail,
          row.vendor,
          row.reference,
          row.sku,
        ].some((text) => text.toLowerCase().includes(word))),
  );
  // A long ledger draws its first rows; the totals below still count every row found.
  const pagination = usePagination(
    rows.length,
    [word, ...shownColumns.map((column) => filters[column.name] ?? "")].join(
      "|",
    ),
  );
  // The whole ledger, never the rows found: a filter must not redraw the chart.
  const by = range.by;
  const { bars, months } = useMemo(() => {
    const span = rangeBuckets(from, to, by);
    const flowOf = (bar: (typeof span.bars)[number]) => {
      const cash = cashBetween(db, bar.from, bar.to);
      return {
        label: bar.label,
        title: bar.title,
        in: cash.received,
        out: cash.paid,
      };
    };
    const bars = span.bars.map(flowOf);
    return {
      bars,
      // The table under the chart is by month, whatever the bars' step.
      months:
        span.by === "month"
          ? bars
          : rangeBuckets(from, to, "month").bars.map(flowOf),
    };
  }, [db, from, to, by]);
  const flowTitle = outOnly ? "เงินออก" : "เงินเข้า–ออก";
  const spanName = `${dateLabel(from)} – ${dateLabel(to)}`;
  // The quick filter: the POs still to pay, in one click; a second click clears it.
  const poPending =
    filters[sourceColumn] === ledgerSources.po &&
    filters[statusColumn] === ledgerStatuses.pending;
  // The same for the money out whose document is still to come.
  const lacking = documentStates.pending;
  const documentsPending = filters[documentColumn] === lacking;
  const filtered = !!search || Object.values(filters).some(Boolean);
  // A cancelled row holds no money.
  const counted = rows.filter((row) => row.status !== "cancelled");
  const reserved = Money.of(
    counted.reduce((a, row) => a + (row.poExact ?? 0), 0),
  );
  const paidOf = (list: LedgerRow[]) =>
    Money.sum(list.flatMap((row) => row.paid ?? []));
  // As ledgerSummary counts: money in once it came (รับแล้ว), not while it is awaited.
  const totalIn = paidOf(
    counted.filter((row) => row.direction === "in" && row.status === "paid"),
  );
  const totalOut = paidOf(counted.filter((row) => row.direction === "out"));
  const net = totalIn.minus(totalOut);

  if (!all.length)
    return (
      <EmptyState
        text={
          outOnly
            ? 'ยังไม่มีรายการ PO เนื้อและ PO รมควันจากหน้า Lots & Documents จะอยู่ที่นี่ ส่วนรายจ่ายอื่นจดได้จากปุ่ม "บันทึกค่าใช้จ่าย"'
            : 'ยังไม่มีรายการ PO เนื้อและ PO รมควันจากหน้า Lots & Documents จะอยู่ที่นี่ ส่วนรายจ่ายและรายรับอื่นจดได้จากปุ่ม "บันทึกค่าใช้จ่าย" และ "บันทึกรายรับ"'
        }
      />
    );

  const cell = (row: LedgerRow) => {
    const e =
      row.entry ?? (row.origin === "finance" ? live.get(row.id) : undefined);
    const pay = row.payNote;
    const item = row.item ? (
      <>
        <span className="block">{row.item}</span>
        {row.sku && <Caption as="span">{row.sku}</Caption>}
      </>
    ) : (
      <MissingMark />
    );
    const Purpose = row.purpose === "project" ? FolderKanban : Building2;
    const moneyIn = row.direction === "in";
    // One press marks the document in hand, another takes it back.
    const received = row.documents === "received";
    const documents = !row.documents ? (
      none
    ) : row.spent.every((note) => !editBlock(db, note, account)) ? (
      <Button
        variant="table"
        tone={received ? "success" : undefined}
        icon={received ? <SquareCheck aria-hidden /> : <Square aria-hidden />}
        className={cn(
          "justify-start",
          received
            ? "border-success/30 bg-success-subtle"
            : "text-text-secondary",
        )}
        onClick={() =>
          markDocuments(
            row.spent,
            received ? "pending" : "received",
            row.item || row.reference || row.itemType,
          )
        }
      >
        {documentStates[row.documents]}
      </Button>
    ) : (
      <Badge tone={received ? "success" : "neutral"}>
        {documentStates[row.documents]}
      </Badge>
    );
    return (
      <tr key={row.id} data-source={row.origin} data-direction={row.direction}>
        <td className={cn(td, "whitespace-nowrap")}>{dateLabel(row.date)}</td>
        {!outOnly && (
          <td className={td}>
            <Badge tone={moneyIn ? "success" : "danger"}>
              {directions[row.direction]}
            </Badge>
          </td>
        )}
        <td className={cn(td, "whitespace-nowrap", hideOf[sourceColumn])}>
          {row.sourceLabel || none}
        </td>
        <td
          className={cn(
            td,
            "whitespace-nowrap",
            hideOf["เลขที่อ้างอิง (PO / ใบเสร็จ)"],
          )}
        >
          {row.lotId ? (
            <Button variant="link" onClick={() => ws.showLot(row.lotId!)}>
              {row.reference}
            </Button>
          ) : (
            row.reference || none
          )}
        </td>
        <td className={cn(td, hideOf["ประเภทสินค้า"])}>
          {row.itemType || <MissingMark />}
        </td>
        <td className={cn(td, "md:min-w-36")}>
          {item}
          {/* On a phone the source, reference and seller fold under the item. */}
          <Caption as="span" className="block md:hidden">
            {[
              row.sourceLabel,
              row.vendor,
              row.reference &&
                (row.lotId ? (
                  <Button variant="link" onClick={() => ws.showLot(row.lotId!)}>
                    {row.reference}
                  </Button>
                ) : (
                  row.reference
                )),
            ]
              .filter(Boolean)
              .map((part, i) => (
                <Fragment key={i}>
                  {i > 0 && " · "}
                  {part}
                </Fragment>
              ))}
          </Caption>
        </td>
        <td className={cn(td, "min-w-36", hideOf["รายละเอียด / สเปก"])}>
          {row.detail || none}
        </td>
        <td className={cn(td, hideOf["ผู้ขาย / ผู้ให้บริการ"])}>
          {row.vendor || none}
        </td>
        <td className={cn(td, "whitespace-nowrap", hideOf["รายการของ"])}>
          <span className="inline-flex items-center gap-1.5">
            <Purpose size={16} aria-hidden className="text-text-secondary" />
            {(row.purposeLabel ?? ledgerPurposes[row.purpose]) || none}
          </span>
        </td>
        <td className={cn(td, "whitespace-nowrap", hideOf.Project)}>
          {row.purpose === "project" ? (
            row.project || <MissingMark />
          ) : (
            <Muted as="span">{central}</Muted>
          )}
        </td>
        <Num className={hideOf["จำนวนซื้อ"]}>{row.qty?.format() ?? none}</Num>
        <Num className={hideOf["ยอดตาม PO (งบที่กันไว้)"]}>
          {row.poAmount?.format() ?? none}
        </Num>
        {/* Green once the money is in; one still awaited keeps its sign, not the colour. */}
        <Num tone={moneyIn && row.status === "paid" ? "in" : undefined}>
          {row.paid === null
            ? none
            : moneyIn
              ? signed(row.paid)
              : row.paid.format()}
          {partsOf(row).map(
            ({ label, baht }) =>
              baht && (
                <Caption
                  key={label}
                  as="span"
                  className="block font-normal whitespace-nowrap"
                >
                  {label} {baht.format()}
                </Caption>
              ),
          )}
        </Num>
        <td className={td}>
          <Badge tone={statusTone[row.status]}>{row.statusLabel}</Badge>
          {row.documents && (
            <span className="mt-1.5 block md:hidden">{documents}</span>
          )}
        </td>
        <td className={cn(td, "whitespace-nowrap", hideOf[documentColumn])}>
          {documents}
        </td>
        <td className={cn(td, "whitespace-nowrap", hideOf["เอกสารแนบ"])}>
          {row.lotId ? (
            <Button variant="table" onClick={() => ws.showLot(row.lotId!)}>
              เปิด PO
            </Button>
          ) : pay?.values.attachment ? (
            <AttachmentList values={pay.values} label="เปิดเอกสาร" />
          ) : pay && !editBlock(db, pay, account) ? (
            // The file field is on the note's own form.
            <Button variant="table" onClick={() => ws.edit(pay.id)}>
              แนบเอกสาร
            </Button>
          ) : e?.values.attachment || isWebLink(e?.values.link) ? (
            <div className="flex flex-col items-start gap-1">
              {e?.values.attachment && <AttachmentList values={e.values} />}
              {isWebLink(e?.values.link) && (
                <a
                  href={e!.values.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center text-body-sm text-accent underline-offset-4 hover:underline pointer-coarse:min-h-11"
                >
                  เปิดลิงก์
                </a>
              )}
            </div>
          ) : (
            none
          )}
        </td>
        <td className={cn(td, "px-2 whitespace-nowrap")}>
          {e && (
            <span className="flex gap-1">
              {!editBlock(db, e, account) && (
                <IconButton
                  label="แก้ไข"
                  icon={<Pencil size={16} />}
                  onClick={() => ws.edit(e.id)}
                />
              )}
              {!voidBlock(db, e, account) && (
                <IconButton
                  tone="danger"
                  label="ลบ"
                  icon={<Trash2 size={16} />}
                  className="text-danger"
                  onClick={() => remove(e)}
                />
              )}
            </span>
          )}
        </td>
      </tr>
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <Panel aria-label="สรุปเงิน">
        <MoneySummary
          period={periodName(month)}
          {...(!outOnly && {
            carried,
            received: {
              amount: cash.received,
              note: (
                <Delta
                  now={cash.received}
                  before={previous.received}
                  versus="จากเดือนก่อน"
                  none="เดือนก่อนไม่มีเงินเข้า"
                />
              ),
            },
          })}
          paid={{
            amount: cash.paid,
            note: (
              <Delta
                now={cash.paid}
                before={previous.paid}
                versus="จากเดือนก่อน"
                none="เดือนก่อนไม่มีเงินออก"
                upIsBad
              />
            ),
          }}
          toPay={{
            amount: summary.reserved.plus(
              Money.sum(owing.map((person) => person.left)),
            ),
            count: summary.waiting + owing.length,
          }}
        />
      </Panel>
      <Panel aria-label={flowTitle}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <h2 className="m-0 text-label text-text-secondary">
            {flowTitle}
            {stepName[by].name}
          </h2>
          <ChartRange range={range} max={today} />
        </div>
        <CashFlowChart
          label={`กราฟแท่ง${flowTitle}${stepName[by].name} ${spanName} · แตะหรือกดลูกศรซ้ายขวาเพื่ออ่านทีละ${stepName[by].unit}`}
          bars={bars}
          months={months}
          outOnly={outOnly}
        />
      </Panel>
      <SupplierBalances balances={balances} />
      <Panel flush className="overflow-hidden">
        {/* The strip over the table, as on Finance's list; px-3 is this table's cell inset. */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3 border-b border-border px-3 py-3">
          <Input
            type="search"
            variant="filter"
            aria-label="ค้นหา"
            placeholder="ค้นหารายการ ประเภท ผู้ขาย / ผู้ให้บริการ เลขอ้างอิง หรือ SKU"
            className="min-w-64 flex-1 max-md:basis-full"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          {/* The same state as the filter under the column's head: one filter, two controls. */}
          {!outOnly && (
            <SegmentedChoice
              label={directionColumn}
              value={filters[directionColumn] ?? ""}
              onChange={(value) =>
                setFilters({ ...filters, [directionColumn]: value })
              }
              options={[
                { value: "", label: "ทั้งหมด" },
                ...Object.values(directions).map((value) => ({
                  value,
                  label: value,
                })),
              ]}
            />
          )}
          <Button
            size="sm"
            aria-pressed={poPending}
            className="min-h-10 aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:text-accent-fg"
            onClick={() => {
              setFilters({
                ...filters,
                // A PO is money out: รายรับ picked beside it would find nothing.
                ...(filters[directionColumn] === directions.in && {
                  [directionColumn]: "",
                }),
                [sourceColumn]: poPending ? "" : ledgerSources.po,
                [statusColumn]: poPending ? "" : ledgerStatuses.pending,
              });
            }}
          >
            PO รอจ่าย ({summary.waiting})
          </Button>
          <Button
            size="sm"
            aria-pressed={documentsPending}
            className="min-h-10 aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:text-accent-fg"
            onClick={() =>
              setFilters({
                ...filters,
                // Money in waits for no document.
                ...(filters[directionColumn] === directions.in && {
                  [directionColumn]: "",
                }),
                [documentColumn]: documentsPending ? "" : lacking,
              })
            }
          >
            {lacking} ({all.filter((row) => row.documents === "pending").length}
            )
          </Button>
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
              disabled={!rows.length}
              onClick={async () => {
                setDownloadError("");
                try {
                  // Loaded on the click: the writer stays out of the page's bundle.
                  const { default: write } =
                    await import("write-excel-file/browser");
                  await write(sheet(rows, shownColumns, outOnly)).toFile(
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
        {/* relative: the sr-only head of the last column scrolls with the table, not the page. */}
        <ScrollX className="relative">
          <table
            className={grid}
            aria-label={outOnly ? "บัญชีรายจ่าย" : "บัญชีรายรับรายจ่าย"}
          >
            <thead>
              <tr>
                {shownColumns.map((column) => (
                  <th
                    key={column.name}
                    className={cn(
                      th,
                      column.filter === "min" && "text-right",
                      column.hide && narrow[column.hide],
                    )}
                  >
                    {column.name}
                  </th>
                ))}
                <th className={th}>
                  <span className="sr-only">แก้ไข / ลบ</span>
                </th>
              </tr>
              {/* td, not th: a filter is no heading of its column. */}
              <tr>
                {shownColumns.map((column) => {
                  const control = {
                    variant: "filter" as const,
                    "aria-label": `กรอง ${column.name}`,
                    value: filters[column.name] ?? "",
                  };
                  const set = (value: string) =>
                    setFilters({ ...filters, [column.name]: value });
                  const Pick =
                    column.filter === "pick" && column.search
                      ? SearchSelect
                      : Select;
                  return (
                    <td
                      key={column.name}
                      className={cn(
                        filterCell,
                        column.hide && narrow[column.hide],
                      )}
                    >
                      {column.filter === "pick" ? (
                        <Pick
                          {...control}
                          className="w-full min-w-24"
                          onChange={set}
                          options={[
                            { value: "", label: "ทั้งหมด" },
                            ...[...new Set(all.flatMap(column.values))]
                              .filter(Boolean)
                              .map((value) => ({
                                value,
                                label: column.label?.(value),
                              })),
                          ]}
                        />
                      ) : (
                        <Input
                          {...control}
                          className={cn(
                            "w-full min-w-20",
                            column.filter === "min" && "text-right",
                          )}
                          placeholder={column.filter === "min" ? "≥" : "ค้นหา"}
                          inputMode={
                            column.filter === "min" ? "decimal" : undefined
                          }
                          onChange={(event) => set(event.target.value)}
                        />
                      )}
                    </td>
                  );
                })}
                <td className={filterCell} />
              </tr>
            </thead>
            <tbody>
              {rows.slice(pagination.start, pagination.end).map(cell)}
              {!rows.length && (
                <tr>
                  <td
                    colSpan={shownColumns.length + 1}
                    className={cn(td, "text-text-secondary")}
                  >
                    ไม่มีรายการตามตัวกรอง
                  </td>
                </tr>
              )}
            </tbody>
            {rows.length > 0 && (
              <tfoot>
                {/* align-top: the first line of the money cell sits on the row's line. */}
                <tr className="[&>td]:align-top">
                  {/* One label per width: a span counts only the columns that width shows. */}
                  {widths(shownColumns).map(([shown, at]) => (
                    <td
                      key={at}
                      colSpan={beforeTotals(shown)}
                      className={cn(td, tf, at)}
                    >
                      รวม {counted.length} รายการ
                    </td>
                  ))}
                  <Num className={cn(tf, narrow.md)}>{reserved.format()}</Num>
                  <Num className={tf}>
                    <span className="grid grid-cols-[auto_auto] items-baseline justify-end gap-x-3 gap-y-1">
                      {!outOnly && (
                        <>
                          <Caption as="span">รวมรับ</Caption>
                          {flowBaht(totalIn, "in")}
                        </>
                      )}
                      <Caption as="span">รวมจ่าย</Caption>
                      {flowBaht(totalOut, "out")}
                      {!outOnly && (
                        <>
                          <Caption as="span">สุทธิ</Caption>
                          {balanceBaht(net)}
                        </>
                      )}
                    </span>
                  </Num>
                  {/* สถานะ, เอกสาร, เอกสารแนบ (the two not on a phone) and แก้ไข / ลบ. */}
                  <td colSpan={4} className={cn(td, tf, narrow.md)} />
                  <td colSpan={2} className={cn(td, tf, "md:hidden")} />
                </tr>
              </tfoot>
            )}
          </table>
        </ScrollX>
        <TablePagination total={rows.length} {...pagination} />
      </Panel>
      <Caption aria-live="polite">
        {rows.length} จาก {all.length} รายการ
      </Caption>
    </div>
  );
}
