"use client";

import { Panel } from "@/components/atoms/Panel";
import { Stat } from "@/components/atoms/Stat";
import { Caption } from "@/components/atoms/Text";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { dateLabel, thaiDay } from "@/lib/format";
import { rangeBuckets, stepName } from "@/lib/period";
import {
  branches,
  capexCategory,
  giftBoxes,
  monthPl,
  payCategories,
  plBetween,
  pieceUnit,
  products,
  legacySale,
  noBranch,
  salesChannels,
  advances,
  cashBetween,
  cashOpening,
  ledgerRows,
  ledgerSummary,
} from "@/lib/store";
import { shopProject } from "@/lib/store/ledger";
import { Money } from "@/lib/units";
import { cn } from "@/lib/utils";
import { BranchSalesSummary } from "./BranchSalesSummary";
import { FigureCard, PlTable, figureGrid, share } from "./PlTable";
import { ChartRange, useChartRange } from "./ChartRange";
import { RevenueChart } from "./RevenueChart";
import { Bars, Delta, usePeriod } from "./overviewParts";
import { MoneySummary } from "./MoneySummary";

const hint = "mt-1 block text-caption font-normal text-text-secondary";

/** The project's Financial Overview: cash, outstanding balances and operating results by
 *  month or year. Revenue against the like-for-like span before it, a chart over a span picked on two calendars (the period until another is picked; a bar a day up to 62 days, else a month),
 *  the figures of the period, how the revenue becomes the operating profit, the branches,
 *  the sales channels and the other income, each branch's sales per day or month
 *  (`BranchSalesSummary`), then the P&L. One vocabulary all the way down:
 *  รายได้รวม is ยอดขาย (the sales receipts) and รายได้อื่น (V2-PAY-09) together; a figure per
 *  box or per channel is of ยอดขาย alone, the branches' share is of what they jotted, and
 *  each says so. Only the project's own
 *  other income counts, the company's left out. The shop's Overview (`OverviewPage`) is a
 *  page of its own: nothing of this layout is shared with it. */
export function ProjectOverviewPage({ ws }: { ws: Workspace }) {
  const { db, today } = ws;
  const { key, span, current, period, control } = usePeriod(db, today);

  const now = monthPl(db, key, shopProject);
  // "" .. key: every date before the period's first day ("2026-11-01" > "2026-11").
  const cash = cashBetween(db, key, `${key}~`, shopProject);
  const cashBefore = cashBetween(db, "", key, shopProject);
  const summary = ledgerSummary(
    ledgerRows(db).filter(
      (row) => row.purpose === "project" && row.project === shopProject,
    ),
    today.slice(0, 7),
  );
  const owed = Money.sum(
    advances(db, shopProject)
      .map((person) => person.left)
      .filter((left) => left.isPositive()),
  );
  const before = plBetween(
    db,
    period.before.from,
    period.before.to,
    shopProject,
  );
  // The chart's own span: the page's period until another is picked.
  const range = useChartRange(period.start, period.end);
  const chart = rangeBuckets(range.from, range.to, range.by);
  /* ponytail: a bar reads the whole log once (twice with its mark): 62 passes for 62 days.
   * One pass that buckets by date if a long log makes the page slow. */
  const bars = chart.bars.map((bar) => {
    const pl =
      bar.from > today ? null : plBetween(db, bar.from, bar.to, shopProject);
    return {
      label: chart.byDay ? String(+bar.from.slice(8)) : bar.label,
      title: chart.byDay
        ? thaiDay(bar.from, { weekday: "long", day: "numeric", month: "long" })
        : bar.title,
      value: pl && pl.income,
      part: pl && pl.otherIncome,
      mark: !pl
        ? null
        : !chart.byDay
          ? pl.profit
          : bar.before
            ? plBetween(db, bar.before, bar.before, shopProject).income
            : null,
    };
  });
  // The table under the chart is by month, whatever the bars' step; a month's mark is its profit.
  const months =
    chart.by === "month"
      ? bars
      : rangeBuckets(range.from, range.to, "month").bars.map((bar) => {
          const pl =
            bar.from > today
              ? null
              : plBetween(db, bar.from, bar.to, shopProject);
          return {
            label: bar.label,
            title: bar.title,
            value: pl && pl.income,
            part: pl && pl.otherIncome,
            mark: pl && pl.profit,
          };
        });
  const chartName = `${stepName[chart.by].name} ${dateLabel(range.from)} – ${dateLabel(range.to)}`;
  const names = Object.fromEntries(
    payCategories(db.config).map((c) => [c.id, c.name]),
  );
  // From the revenue down to the profit: the four largest categories, the rest as one.
  const paid = Object.entries(now.byCategory)
    .filter(([id, amount]) => id !== capexCategory && !amount.isZero())
    .sort((a, b) => b[1].compare(a[1]));
  const rest = Money.sum(paid.slice(4).map(([, amount]) => amount));
  const lines: [string, Money][] = [
    ...paid.slice(0, 4).map(([id, x]): [string, Money] => [names[id] ?? id, x]),
    ["หมวดอื่น ๆ", rest],
  ];
  // Each step starts where the one above it ended, the first at the whole revenue.
  const steps = lines
    .filter(([, amount]) => !amount.isZero())
    .map(([name, amount], i, all) => ({
      name,
      amount,
      left: now.income.minus(Money.sum(all.slice(0, i + 1).map(([, x]) => x))),
    }));
  const scale = Math.max(now.income.baht, now.income.minus(now.profit).baht, 1);
  // A channel deleted in Settings stays only while it has sales in the period.
  const sold = (channel: string) => now.byChannel[channel] ?? Money.zero;
  const channels = salesChannels(db.config).filter(
    (c) => !c.removed || !sold(c.key).isZero(),
  );
  // Pieces of every product; they are boxes while the box is the only one.
  const piece = pieceUnit(products(db.config));
  const several = piece !== "กล่อง";
  const gifts = giftBoxes(db, key);
  const fall =
    "grid grid-cols-[minmax(7.5em,max-content)_minmax(0,1fr)_max-content] items-center gap-x-3.5 gap-y-2.5 px-5 py-4 text-body-sm max-md:px-4";
  const track = "relative h-5.5";
  const bar =
    "absolute top-0.5 h-4.5 min-w-0.5 rounded-sm transition-[left,width] duration-(--motion-slow) ease-(--ease-enter)";

  return (
    <div className="flex flex-col gap-4">
      {control}

      <Panel aria-label="สรุปเงิน">
        <MoneySummary
          period={period.name}
          carried={cashBefore.received
            .minus(cashBefore.paid)
            .plus(cashOpening(db, `${key}~`, shopProject))}
          received={{
            amount: cash.received,
            note: (
              <span className="flex flex-col items-start gap-1.5">
                <span>รายได้รวมของโปรเจกต์</span>
                <Delta
                  now={now.income}
                  before={before.income}
                  versus={period.versus}
                />
              </span>
            ),
          }}
          paid={{
            amount: cash.paid,
            note: `รวมพนักงานสำรองจ่าย ${cash.advanced.format()} · คืนเงินไม่หักซ้ำ`,
          }}
          toReceive={{
            amount: summary.pendingIn.amount,
            note: `รอรับ ${summary.pendingIn.count} รายการ`,
          }}
          toPay={{
            amount: summary.reserved.plus(owed),
            note: `PO รอจ่าย ${summary.waiting} รายการ · ค้างคืนพนักงาน ${owed.format()}`,
          }}
        />
      </Panel>

      <Panel aria-label="รายได้รวม">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <Caption>รายได้รวม{chartName}</Caption>
          <ChartRange range={range} />
        </div>
        <RevenueChart
          label={`กราฟแท่งรายได้รวม${chartName} · แตะหรือกดลูกศรซ้ายขวาเพื่ออ่านทีละ${stepName[chart.by].unit}`}
          bars={bars}
          months={{ bars: months, markName: "กำไรจากการดำเนินงาน" }}
          name="รายได้รวม"
          baseName="ยอดขาย"
          partName="รายได้อื่น"
          markName={
            chart.byDay ? "วันเดียวกันของเดือนก่อน" : "กำไรจากการดำเนินงาน"
          }
          markAs={chart.byDay ? "tick" : "line"}
        />
      </Panel>

      <Panel className={figureGrid} aria-label={`ตัวเลขของ${span}`}>
        <Stat
          label="กำไรจากการดำเนินงาน"
          value={
            <span
              className={
                now.profit.isNegative() ? "text-danger" : "text-success"
              }
            >
              {now.profit.format()}
            </span>
          }
          note={
            now.income.isZero()
              ? "ยังไม่มีรายได้"
              : `รายได้รวม − ค่าใช้จ่าย (ไม่รวมอุปกรณ์/ลงทุน) · ${share(now.profit, now.income)} ของรายได้รวม`
          }
        />
        <Stat
          label={several ? "สินค้าที่ขาย" : "กล่องที่ขาย"}
          value={now.boxes.format()}
          note={`เฉลี่ย${piece}ละ ${now.boxes.isZero() ? "—" : Money.of(now.sales.baht / now.boxes.value).format()} · ขายเฉลี่ยวันละ ${Money.of(now.sales.baht / period.days).format()}`}
        />
        <Stat
          label={`${several ? "สินค้าแจก" : "กล่องแจก"}${current ? `${span}นี้` : ` ${period.name}`}`}
          value={
            <>
              {gifts.boxes.format()}
              <small className={hint}>
                {gifts.value !== null &&
                  `ต้นทุนประมาณ ${gifts.value.format()} `}
                ไม่นับในกำไร–ขาดทุน
              </small>
            </>
          }
        />
      </Panel>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <FigureCard title="จากรายได้ถึงกำไร" note={period.name}>
          <div className={fall}>
            <span className="font-semibold">ยอดขาย</span>
            <div className={track}>
              <div
                className={cn(bar, "left-0 bg-success")}
                style={{ width: `${(now.sales.baht / scale) * 100}%` }}
              />
            </div>
            <span className="text-right font-semibold">
              {now.sales.format()}
            </span>
            {/* Starts where the sales end: the pair reads as the whole revenue, which the
                deductions under it step down from. */}
            {!now.otherIncome.isZero() && (
              <>
                <span className="font-semibold">รายได้อื่น</span>
                <div className={track}>
                  <div
                    className={cn(bar, "bg-success")}
                    style={{
                      left: `${(now.sales.baht / scale) * 100}%`,
                      width: `${(Math.max(now.otherIncome.baht, 0) / scale) * 100}%`,
                    }}
                  />
                </div>
                <span className="text-right font-semibold whitespace-nowrap">
                  {now.otherIncome.format()}{" "}
                  <Caption as="span">
                    {share(now.otherIncome, now.income)}
                  </Caption>
                </span>
              </>
            )}
            {steps.map(({ name, amount, left }) => (
              <div key={name} className="contents">
                <span>{name}</span>
                <div className={track}>
                  <div
                    className={cn(bar, "bg-danger/80")}
                    style={{
                      left: `${(Math.max(left.baht, 0) / scale) * 100}%`,
                      width: `${(Math.max(Math.min(amount.baht, left.plus(amount).baht), 0) / scale) * 100}%`,
                    }}
                  />
                </div>
                <span className="text-right whitespace-nowrap">
                  {amount.negate().format()}{" "}
                  <Caption as="span">{share(amount, now.income)}</Caption>
                </span>
              </div>
            ))}
            <hr className="col-span-full m-0 border-0 border-t border-border" />
            <span className="font-semibold">กำไรจากการดำเนินงาน</span>
            <div className={track}>
              <div
                className={cn(
                  bar,
                  "left-0",
                  now.profit.isNegative() ? "bg-danger/80" : "bg-text-primary",
                )}
                style={{
                  width: `${(Math.abs(now.profit.baht) / scale) * 100}%`,
                }}
              />
            </div>
            <span
              className={cn(
                "text-right font-semibold",
                now.profit.isNegative() ? "text-danger" : "text-success",
              )}
            >
              {now.profit.format()}
            </span>
          </div>
        </FigureCard>
        <div className="grid gap-4">
          <FigureCard title="ยอดขายแยกสาขา" note="ตามที่สาขาจด">
            <Bars
              total={Money.sum(Object.values(now.byBranch))}
              rows={[
                ...branches.map((name) => ({
                  name,
                  value: now.byBranch[name] ?? Money.zero,
                })),
                // Sales from the old books that name no branch, when there are some.
                ...(now.byBranch[""] && !now.byBranch[""].isZero()
                  ? [{ name: noBranch, value: now.byBranch[""] }]
                  : []),
              ].sort((a, b) => b.value.compare(a.value))}
            />
          </FigureCard>
          <FigureCard
            title="ยอดขายแยกช่องทางขาย"
            note="ยอดรับเงินค่าขาย ช่องทางหัก GP แล้ว"
          >
            <Bars
              total={now.sales}
              rows={[
                ...channels.map((c) => ({
                  name: c.name,
                  value: sold(c.key),
                  note: c.gp ? `หัก GP ${c.gp}% แล้ว` : "ไม่มี GP",
                })),
                ...(sold(legacySale.key).isZero()
                  ? []
                  : [
                      {
                        name: legacySale.name,
                        value: sold(legacySale.key),
                        note: "ยอดจากไฟล์เดิมที่หัก GP มาแล้ว จึงไม่หักซ้ำ",
                      },
                    ]),
              ].sort((a, b) => b.value.compare(a.value))}
            />
          </FigureCard>
          {!now.otherIncome.isZero() && (
            <FigureCard
              title="รายได้อื่นแยกรายการ"
              note="นับเมื่อได้รับเงินแล้ว"
            >
              <Bars
                total={now.otherIncome}
                rows={Object.entries(now.byIncome)
                  .map(([item, value]) => ({
                    name: item || "ไม่ระบุรายการ",
                    value,
                  }))
                  .sort((a, b) => b.value.compare(a.value))}
              />
            </FigureCard>
          )}
        </div>
      </div>

      <BranchSalesSummary db={db} period={key} />

      <PlTable db={db} month={key} full project={shopProject} />
    </div>
  );
}
