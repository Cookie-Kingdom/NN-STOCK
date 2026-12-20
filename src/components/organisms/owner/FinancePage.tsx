"use client";

import { useState, type ReactNode } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { Badge } from "@/components/atoms/Badge";
import { Button } from "@/components/atoms/Button";
import { IconButton } from "@/components/atoms/IconButton";
import { MissingMark } from "@/components/atoms/MissingMark";
import { Panel } from "@/components/atoms/Panel";
import { Caption, Muted } from "@/components/atoms/Text";
import { SegmentedChoice } from "@/components/molecules/SegmentedChoice";
import {
  fieldLabel,
  fieldText,
  fieldsOf,
  noteAmount,
  noteLine,
  noteSub,
} from "@/components/organisms/shared/noteText";
import { AttachmentList } from "@/components/organisms/shared/AttachmentList";
import { td, th } from "@/components/organisms/shared/tableCell";
import { useEntryActions } from "@/components/organisms/shared/useEntryActions";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { dateLabel } from "@/lib/format";
import { periodName, rangeBuckets, shiftKey, stepName } from "@/lib/period";
import { shiftDays } from "@/lib/pickers";
import {
  advances,
  cashBetween,
  cashOpening,
  editBlock,
  incomeStatuses,
  incomeTypes,
  ledgerSources,
  liveEntries,
  receivables,
  salesChannels,
  shopProject,
  supplierBalances,
  titles,
  visibleNotes,
  voidBlock,
  type Entry,
  type LedgerSource,
} from "@/lib/store";
import { Money } from "@/lib/units";
import { cn } from "@/lib/utils";
import { BranchSalesSummary } from "./BranchSalesSummary";
import { CashFlowChart } from "./CashFlowChart";
import { ChartRange, useChartRange } from "./ChartRange";
import { MoneySummary, outBaht } from "./MoneySummary";
import { FigureCard, FigureTable, Num, PlTable, cardGrid } from "./PlTable";
import { usePeriod } from "./overviewParts";

/** What is still open over the rows: one paid past its figure takes nothing off the others. */
const openOf = (rows: { left: Money }[]) =>
  Money.sum(rows.map((x) => x.left).filter((left) => left.isPositive()));
const none = <Muted as="span">—</Muted>;

/** The project's money as it really moved, both ways, by month or by year. From the top: the
 *  cash position (what came in, what left the shop, what is left of the two, and what is
 *  still to receive and to pay as of today), then whose pocket the money out left
 *  (V2-PAY-08); a span picked on two calendars as a chart (the months around the period first;
 *  by day up to 62 days); what was paid in each category;
 *  what each sales channel still owes (V2-CAL-25) with the button that jots its receipt, what
 *  is still unpaid per supplier, what each person paid out of pocket and is still owed
 *  (V2-PAY-07) with the button that pays them back; each branch's sales per day or month
 *  (`BranchSalesSummary`); and the latest money in and out, a table
 *  with 「แก้ไข」 and 「ลบ」 at the end of each row. Money in is the `income` notes jotted for
 *  the project (V2-PAY-09), never the sales as jotted: the revenue is the project's Overview.
 *  A Manager reads the money out alone: its copy holds no money in, so no figure made with it
 *  shows. */
export function FinancePage({
  ws,
  project = shopProject,
}: {
  ws: Workspace;
  project?: string;
}) {
  const { account, today } = ws;
  const shop = project === shopProject;
  const outOnly = account.role === "manager";
  const ofProject = (e: Entry) =>
    e.values.purpose === "project" && e.values.project === project;
  const isIncome = (e: Entry) => e.kind === "income" && ofProject(e);
  const isExpense = (e: Entry) => e.kind === "expense" && ofProject(e);
  // A read-only resolved view excludes shop-wide payments; edits always use the full ws.db.
  const db = shop
    ? ws.db
    : {
        ...ws.db,
        lots: [],
        entries: liveEntries(ws.db).filter((e) => isIncome(e) || isExpense(e)),
      };
  const { remove } = useEntryActions(ws);
  const { view, key, span, control } = usePeriod(db, today);
  const [show, setShow] = useState<"all" | "in" | "out">("all");
  const cash = cashBetween(db, key, `${key}~`, project);
  // "" .. key: every date before the period's first day ("2026-11-01" > "2026-11").
  const before = cashBetween(db, "", key, project);
  const carried = before.received
    .minus(before.paid)
    .plus(cashOpening(db, `${key}~`, project));
  const balances = supplierBalances(db);
  const advanced = advances(db, project);
  const due = receivables(db);
  const unpaid = openOf(balances);
  const owed = openOf(advanced);
  // Only the channels with a receipt jotted: what another one was paid is not known.
  const known = due.channels.filter(
    (c) => (c.key || !c.sold.isZero()) && c.jotted,
  );
  const unreceived = openOf(known);
  /* The chart opens on the month and the five before it, or a year as its twelve months,
   * never past today (a future bar would read as a real ฿0).
   * ponytail: a bar reads the whole log once: one pass that buckets by date if a long log
   * makes the page slow. */
  const end =
    view === "year" ? `${key}-12-31` : shiftDays(`${shiftKey(key, 1)}-01`, -1);
  const range = useChartRange(
    view === "year" ? `${key}-01-01` : `${shiftKey(key, -5)}-01`,
    end < today ? end : today,
  );
  const flow = rangeBuckets(range.from, range.to, range.by);
  const flowOf = (bar: (typeof flow.bars)[number]) => {
    const of = cashBetween(db, bar.from, bar.to, project);
    return {
      label: bar.label,
      title: bar.title,
      in: of.received,
      out: of.paid,
    };
  };
  const bars = flow.bars.map(flowOf);
  // The table under the chart is by month, whatever the bars' step.
  const months =
    flow.by === "month"
      ? bars
      : rangeBuckets(range.from, range.to, "month").bars.map(flowOf);
  const flowTitle = outOnly ? "เงินออก" : "เงินเข้า–ออก";
  const flowName = `${flowTitle}${stepName[flow.by].name} ${dateLabel(range.from)} – ${dateLabel(range.to)}`;
  const latest = visibleNotes(db, account).filter(
    (e) =>
      (e.kind === "pay" ||
        e.kind === "reimburse" ||
        isIncome(e) ||
        isExpense(e)) &&
      (show === "all" || show === (isIncome(e) ? "in" : "out")),
  );
  const payFields = fieldsOf(db, "pay", account);
  const payField = (key: string) => payFields.find((f) => f.key === key);
  const payment = (e: Entry) => {
    const v = e.values;
    const pay = e.kind === "pay";
    const income = e.kind === "income";
    const expense = e.kind === "expense";
    // The summary without what has a column of its own.
    const line = expense
      ? [v.item, v.detail].filter(Boolean).join(" · ")
      : income
        ? [
            salesChannels(db.config).find((c) => c.key === v.channel)?.name,
            v.item,
            v.status !== "paid" &&
              incomeStatuses[v.status as keyof typeof incomeStatuses],
          ]
            .filter(Boolean)
            .join(" · ")
        : noteLine(db, {
            ...e,
            values: pay
              ? { ...v, category: "", supplier: "" }
              : { ...v, payer: "" },
          });
    const sub = noteSub(db, e, account);
    const amount = noteAmount(db, e);
    return (
      <tr key={e.id} data-entry={e.id} data-kind={e.kind}>
        <td className={cn(td, "whitespace-nowrap")}>{dateLabel(e.date)}</td>
        {!outOnly && (
          <td className={cn(td, "whitespace-nowrap")}>
            <Badge tone={income ? "success" : "danger"}>
              {income ? "รายรับ" : "รายจ่าย"}
            </Badge>
          </td>
        )}
        <td className={cn(td, "whitespace-nowrap")}>
          {income ? (
            incomeTypes[v.incomeType === "sales" ? "sales" : "other"]
          ) : expense ? (
            v.itemType || none
          ) : !pay ? (
            titles[e.kind]
          ) : v.category ? (
            fieldText(db, payField("category"), v.category)
          ) : (
            <MissingMark />
          )}
        </td>
        <td className={cn(td, "min-w-48")}>
          {line || (!sub && none)}
          {sub && (
            <Caption as="span" className="block">
              {sub}
            </Caption>
          )}
        </td>
        {/* A payment's seller; of money paid back, who got it; of money in, who paid it. */}
        <td className={td}>
          {income
            ? v.customer || none
            : expense
              ? v.vendor || none
              : pay
                ? v.supplier || none
                : v.payer || <MissingMark />}
        </td>
        <td className={cn(td, "whitespace-nowrap")}>
          {/* A payment with no source reads as a transfer, as on Accounting. */}
          {pay
            ? fieldText(db, payField("source"), v.source || "transfer")
            : expense
              ? ledgerSources[v.source as LedgerSource] || none
              : none}
        </td>
        <Num tone={amount?.tone}>{amount?.text ?? <MissingMark />}</Num>
        <td className={cn(td, "whitespace-nowrap")}>
          {v.attachment ? <AttachmentList values={v} /> : none}
        </td>
        <td className={cn(td, "px-2 whitespace-nowrap")}>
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
        </td>
      </tr>
    );
  };
  // A quiet figure under the lead ones: the label, figure and note of a `Stat`, unboxed.
  const line = (label: string, value: ReactNode, note?: string) => (
    <div>
      <small className="block text-caption text-text-secondary">{label}</small>
      <strong className="mt-1 block text-body font-semibold tabular-nums">
        {value}
      </strong>
      {note && (
        <small className="mt-0.5 block text-caption text-text-secondary">
          {note}
        </small>
      )}
    </div>
  );

  return (
    <div className="flex flex-col gap-4">
      {control}
      {/* The groups are sections, not divs: a figure is found as the div holding its label. */}
      <Panel aria-label={`เงินของ${span}`}>
        <MoneySummary
          period={periodName(key)}
          {...(!outOnly && {
            carried,
            received: {
              amount: cash.received,
              note: `ค่าขาย ${cash.salesReceived.format()} · รายได้อื่น ${cash.otherReceived.format()}`,
            },
            toReceive: {
              amount: unreceived,
              // No receipt jotted for any channel that sold: there is no figure to give.
              value:
                !known.length && due.channels.some((c) => !c.sold.isZero()) ? (
                  <MissingMark />
                ) : undefined,
              note: due.pending.count
                ? `รอรับอีก ${due.pending.count} รายการ ${due.pending.amount.format()}`
                : "ไม่มีรายการรอรับ",
            },
          })}
          paid={{
            amount: cash.paid,
            note: `บริษัทจ่ายเอง ${cash.company.format()} · พนักงานสำรองจ่าย ${cash.advanced.format()} · คืนเงินไม่หักซ้ำ`,
          }}
          toPay={{
            amount: unpaid.plus(owed),
            note: `ค้างผู้ขาย ${unpaid.format()} · ค้างคืนพนักงาน ${owed.format()}`,
          }}
        />
        <section className="mt-5 border-t border-border pt-4">
          <h3 className="m-0 mb-3 text-label text-text-secondary">
            เงินออกของ{span}นี้ ใครเป็นคนจ่าย
          </h3>
          <section className="grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-x-6 gap-y-3 max-md:grid-cols-2">
            {line(
              "ยอดจ่ายทั้งหมด",
              outBaht(cash.paid),
              `ค่าใช้จ่ายทั้ง${span} รวมหมวดอุปกรณ์/ลงทุน`,
            )}
            {line("บริษัทจ่ายเอง", outBaht(cash.company))}
            {line(
              "พนักงานสำรองจ่าย",
              cash.advanced.format(),
              outOnly
                ? "จ่ายไปแล้ว รวมในยอดจ่ายทั้งหมด แม้ยังไม่ได้คืนพนักงาน"
                : "จ่ายไปแล้ว หักจากเงินคงเหลือแล้ว แม้ยังไม่ได้คืนพนักงาน",
            )}
            {line(
              "เงินคืนพนักงาน",
              outBaht(cash.repaid),
              outOnly
                ? "ลดหนี้พนักงาน ไม่นับเป็นเงินออกซ้ำ"
                : "ลดหนี้พนักงาน ไม่หักเงินคงเหลือซ้ำ",
            )}
          </section>
        </section>
      </Panel>
      <Panel aria-label={flowTitle}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div>
            <h2 className="m-0 text-label text-text-secondary">{flowName}</h2>
          </div>
          <ChartRange range={range} max={today} />
        </div>
        <CashFlowChart
          label={`กราฟแท่ง${flowName} · แตะหรือกดลูกศรซ้ายขวาเพื่ออ่านทีละ${stepName[flow.by].unit}`}
          bars={bars}
          months={months}
          outOnly={outOnly}
        />
      </Panel>
      <div className={cardGrid}>
        <PlTable db={db} month={key} project={project} />
        {shop && (
          <div className="flex min-w-0 flex-col gap-4">
            {!outOnly && (
              <FigureCard
                title="ยอดค้างรับแยกช่องทางขาย"
                note="ยอดขายทั้งหมดหลังหัก GP หักเงินที่รับแล้ว นับถึงวันนี้"
              >
                {due.channels.length ? (
                  <FigureTable paginate>
                    <thead>
                      <tr>
                        <th className={th}>ช่องทาง</th>
                        {["ขายหลังหัก GP", "รับแล้ว", "ค้างรับ"].map((name) => (
                          <th key={name} className={cn(th, "text-right")}>
                            {name}
                          </th>
                        ))}
                        <th className={th}>
                          <span className="sr-only">รับเงิน</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {due.channels.map((x) => (
                        <tr key={x.key}>
                          <td className={cn(td, "whitespace-nowrap")}>
                            {x.name}
                          </td>
                          {/* Receipts that name no channel: only the old books' sales to set them against. */}
                          <Num>
                            {x.key || !x.sold.isZero() ? x.sold.format() : "—"}
                          </Num>
                          {/* No receipt jotted: what it paid before is not known, so no figure. */}
                          <Num>
                            {x.jotted ? x.received.format() : <MissingMark />}
                          </Num>
                          {!x.key && x.sold.isZero() ? (
                            <Num>—</Num>
                          ) : !x.jotted ? (
                            <Num>
                              <MissingMark />
                            </Num>
                          ) : x.left.isPositive() ? (
                            <Num tone="warning">{x.left.format()}</Num>
                          ) : x.left.isNegative() ? (
                            <Num tone="warning">
                              รับเกิน {x.left.negate().format()}
                            </Num>
                          ) : (
                            <Num tone="ok">รับครบแล้ว</Num>
                          )}
                          <td className={cn(td, "text-right")}>
                            {x.key && (!x.jotted || x.left.isPositive()) && (
                              <Button
                                variant="text"
                                aria-label={`รับเงิน ${x.name}`}
                                onClick={() =>
                                  ws.jot({
                                    kind: "income",
                                    values: {
                                      incomeType: "sales",
                                      channel: x.key,
                                      purpose: "project",
                                      project,
                                      amount: x.left.isPositive()
                                        ? String(x.left.baht)
                                        : "",
                                    },
                                  })
                                }
                              >
                                รับเงิน
                              </Button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </FigureTable>
                ) : (
                  <Muted className="px-5 py-3 text-body-sm max-md:px-4">
                    ยังไม่มีช่องทางขาย
                  </Muted>
                )}
              </FigureCard>
            )}
            <FigureCard
              title="ยอดค้างจ่ายแยกผู้ขาย"
              note="ยอดตามใบทั้งหมดหักเงินที่จ่ายแล้ว นับถึงวันนี้"
            >
              {balances.length ? (
                <FigureTable paginate>
                  <thead>
                    <tr>
                      <th className={th}>ผู้ขาย</th>
                      {["ยอดตามใบ", "จ่ายแล้ว", "ค้างจ่าย"].map((name) => (
                        <th key={name} className={cn(th, "text-right")}>
                          {name}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {balances.map((x) => (
                      <tr key={x.supplier}>
                        <td className={td}>{x.supplier}</td>
                        <Num>{x.billed.format()}</Num>
                        <Num>{x.paid.format()}</Num>
                        {x.left.isPositive() ? (
                          <Num tone="warning">{x.left.format()}</Num>
                        ) : (
                          <Num tone="ok">จ่ายครบแล้ว</Num>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </FigureTable>
              ) : (
                <Muted className="px-5 py-3 text-body-sm max-md:px-4">
                  ยังไม่มีใบจากผู้ขาย
                </Muted>
              )}
            </FigureCard>
            <FigureCard
              title="เงินที่พนักงานสำรองจ่าย"
              note="ยอดสำรองจ่ายหักยอดที่คืนแล้ว นับถึงวันนี้"
            >
              {advanced.length ? (
                <FigureTable paginate>
                  <thead>
                    <tr>
                      <th className={th}>ผู้จ่าย</th>
                      {["สำรองจ่าย", "คืนแล้ว", "ค้างคืน"].map((name) => (
                        <th key={name} className={cn(th, "text-right")}>
                          {name}
                        </th>
                      ))}
                      <th className={th}>
                        <span className="sr-only">คืนเงิน</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {advanced.map((x) => (
                      <tr key={x.payer}>
                        <td className={cn(td, "whitespace-nowrap")}>
                          {x.payer || <MissingMark />}
                        </td>
                        <Num>{x.advanced.format()}</Num>
                        <Num>{x.repaid.format()}</Num>
                        {x.left.isPositive() ? (
                          <Num tone="warning">{x.left.format()}</Num>
                        ) : x.left.isNegative() ? (
                          <Num tone="warning">
                            คืนเกิน {x.left.negate().format()}
                          </Num>
                        ) : (
                          <Num tone="ok">คืนครบแล้ว</Num>
                        )}
                        <td className={cn(td, "text-right")}>
                          {x.payer && x.left.isPositive() && (
                            <Button
                              variant="text"
                              aria-label={`คืนเงิน ${x.payer}`}
                              onClick={() =>
                                ws.jot({
                                  kind: "reimburse",
                                  values: {
                                    payer: x.payer,
                                    amount: String(x.left.baht),
                                  },
                                })
                              }
                            >
                              คืนเงิน
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </FigureTable>
              ) : (
                <Muted className="px-5 py-3 text-body-sm max-md:px-4">
                  ยังไม่มีเงินที่พนักงานสำรองจ่าย
                </Muted>
              )}
            </FigureCard>
          </div>
        )}
      </div>
      {shop && !outOnly && <BranchSalesSummary db={db} period={key} />}
      <FigureCard
        title={`รายการ${flowTitle}ล่าสุด`}
        note={`${latest.length} รายการ จากทุกช่วงเวลา`}
      >
        {!outOnly && (
          <div className="border-b border-border px-5 py-3 max-md:px-4">
            <SegmentedChoice
              label="แสดงรายการ"
              value={show}
              onChange={setShow}
              options={[
                { value: "all", label: "ทั้งหมด" },
                { value: "in", label: "รายรับ" },
                { value: "out", label: "รายจ่าย" },
              ]}
            />
          </div>
        )}
        {latest.length ? (
          <FigureTable paginate>
            <thead>
              <tr>
                <th className={th}>วันที่</th>
                {!outOnly && <th className={th}>รายรับ / รายจ่าย</th>}
                <th className={th}>{fieldLabel(payFields, "category")}</th>
                <th className={th}>รายการ</th>
                <th className={th}>คู่รายการ</th>
                <th className={th}>{fieldLabel(payFields, "source")}</th>
                <th className={cn(th, "text-right")}>จำนวนเงิน</th>
                <th className={th}>เอกสารแนบ</th>
                <th className={th}>
                  <span className="sr-only">แก้ไข / ลบ</span>
                </th>
              </tr>
            </thead>
            <tbody>{latest.map(payment)}</tbody>
          </FigureTable>
        ) : (
          <Muted className="px-5 py-3 text-body-sm max-md:px-4">
            {show === "in"
              ? "ยังไม่มีรายรับของ Project"
              : show === "out"
                ? "ยังไม่มีรายการจ่ายเงิน"
                : `ยังไม่มีรายการ${flowTitle}`}
          </Muted>
        )}
      </FigureCard>
    </div>
  );
}
