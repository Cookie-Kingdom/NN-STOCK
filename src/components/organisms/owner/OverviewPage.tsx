"use client";

import { Panel } from "@/components/atoms/Panel";
import { Caption } from "@/components/atoms/Text";
import { td, th } from "@/components/organisms/shared/tableCell";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { dateLabel, thaiDay } from "@/lib/format";
import { rangeBuckets, stepName } from "@/lib/period";
import {
  branches,
  capexCategory,
  monthPl,
  netSalesByBranch,
  payCategories,
  plBetween,
  noBranch,
  live,
  salesChannels,
  advances,
  cashBetween,
  cashOpening,
  ledgerRows,
  ledgerSummary,
  projectName,
} from "@/lib/store";
import { shopProject } from "@/lib/store/ledger";
import { Money } from "@/lib/units";
import { cn } from "@/lib/utils";
import { FigureCard, FigureTable, Num, share } from "./PlTable";
import { ChartRange, useChartRange } from "./ChartRange";
import { RevenueChart } from "./RevenueChart";
import { Bars, Delta, usePeriod } from "./overviewParts";
import { MoneySummary } from "./MoneySummary";

/** The company's Financial Overview: cash, outstanding balances and operating results
 *  across projects, by month or year. Every
 *  revenue figure here is after the sales channels' GP (`income − gp`: the sales less the GP,
 *  and the other income of V2-PAY-09), and says so: the total against the like-for-like span
 *  before it, a chart over a span picked on two calendars (the period until another is picked; a bar a day up to 62 days, else a month), a row per project and one for the company's own
 *  other income, how that revenue becomes the operating profit, the branches and the other
 *  income. One project's detail (its P&L, its channels, its boxes) is on the project's
 *  Overview (`ProjectOverviewPage`), a page of its own: nothing of this layout is shared
 *  with it. */
export function OverviewPage({ ws }: { ws: Workspace }) {
  const { db, today } = ws;
  const { key, period, control } = usePeriod(db, today);

  const now = monthPl(db, key);
  const before = plBetween(db, period.before.from, period.before.to);
  // The project's own figures, and what is left is the company's.
  const own = monthPl(db, key, shopProject);
  const ownBefore = plBetween(
    db,
    period.before.from,
    period.before.to,
    shopProject,
  );
  const central = now.otherIncome.minus(own.otherIncome);
  const centralBefore = before.otherIncome.minus(ownBefore.otherIncome);
  /** What the shop keeps of a span's revenue: the channels' GP is never its money. Sales
   *  from the old books carry no GP (`saleMoney`), so nothing is taken off them twice. */
  const net = (pl: { income: Money; gp: Money }) => pl.income.minus(pl.gp);
  // "" .. key: every date before the period's first day ("2026-11-01" > "2026-11").
  const cash = cashBetween(db, key, `${key}~`);
  const cashBefore = cashBetween(db, "", key);
  const summary = ledgerSummary(ledgerRows(db), today.slice(0, 7));
  const owed = Money.sum(
    advances(db)
      .map((person) => person.left)
      .filter((left) => left.isPositive()),
  );
  const netSales = now.sales.minus(now.gp);
  // The chart's own span: the page's period until another is picked.
  const range = useChartRange(period.start, period.end);
  const chart = rangeBuckets(range.from, range.to, range.by);
  /* ponytail: a bar reads the whole log once (twice with its mark): 62 passes for 62 days.
   * One pass that buckets by date if a long log makes the page slow. */
  const bars = chart.bars.map((bar) => {
    const pl = bar.from > today ? null : plBetween(db, bar.from, bar.to);
    return {
      label: chart.byDay ? String(+bar.from.slice(8)) : bar.label,
      title: chart.byDay
        ? thaiDay(bar.from, { weekday: "long", day: "numeric", month: "long" })
        : bar.title,
      value: pl && net(pl),
      part: pl && pl.otherIncome,
      mark: !pl
        ? null
        : !chart.byDay
          ? pl.profit
          : bar.before
            ? net(plBetween(db, bar.before, bar.before))
            : null,
    };
  });
  // The table under the chart is by month, whatever the bars' step; a month's mark is its profit.
  const months =
    chart.by === "month"
      ? bars
      : rangeBuckets(range.from, range.to, "month").bars.map((bar) => {
          const pl = bar.from > today ? null : plBetween(db, bar.from, bar.to);
          return {
            label: bar.label,
            title: bar.title,
            value: pl && net(pl),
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
      left: net(now).minus(Money.sum(all.slice(0, i + 1).map(([, x]) => x))),
    }));
  const scale = Math.max(net(now).baht, net(now).minus(now.profit).baht, 1);
  const byBranch = netSalesByBranch(db, key, `${key}~`);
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
            .plus(cashOpening(db, `${key}~`))}
          received={{
            amount: cash.received,
            note: (
              <span className="flex flex-col items-start gap-1.5">
                <span>รายได้หลังหัก GP</span>
                <Delta
                  now={net(now)}
                  before={net(before)}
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

      <Panel aria-label="รายได้หลังหัก GP">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <Caption>รายได้หลังหัก GP {chartName}</Caption>
          <ChartRange range={range} />
        </div>
        <RevenueChart
          label={`กราฟแท่งรายได้หลังหัก GP ${chartName} · แตะหรือกดลูกศรซ้ายขวาเพื่ออ่านทีละ${stepName[chart.by].unit}`}
          bars={bars}
          months={{ bars: months, markName: "กำไรจากการดำเนินงาน" }}
          name="รายได้หลังหัก GP"
          baseName="ยอดขายหลังหัก GP"
          partName="รายได้อื่น"
          markName={
            chart.byDay ? "วันเดียวกันของเดือนก่อน" : "กำไรจากการดำเนินงาน"
          }
          markAs={chart.byDay ? "tick" : "line"}
        />
      </Panel>

      {/* ponytail: the shop has one project, and every sale and payment is its own; only
          other income can be the company's (ส่วนกลาง), so the two rows add up to the figure
          at the top. Split the figures per project (a row and a bar colour each) when a
          second one is stored. */}
      <FigureCard title="รายได้แต่ละ Project" note={period.name}>
        <FigureTable>
          <thead>
            <tr>
              <th className={th}>Project</th>
              <th className={cn(th, "text-right")}>รายได้หลังหัก GP</th>
              <th className={cn(th, "text-right max-md:hidden")}>
                เทียบช่วงก่อน
              </th>
              <th className={cn(th, "text-right")}>กำไร</th>
              <th className={cn(th, "text-right max-md:hidden")}>อัตรากำไร</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className={td}>
                <span className="flex items-center gap-2.5">
                  <i className="size-3 shrink-0 rounded-[3px] bg-accent" />
                  <span>
                    <strong className="block font-semibold">
                      {projectName(db.config, shopProject)}
                    </strong>
                    <Caption>
                      {live(salesChannels(db.config))
                        .map((c) => c.name)
                        .join(" · ")}
                    </Caption>
                  </span>
                </span>
              </td>
              <Num className="font-semibold">{net(own).format()}</Num>
              <Num className="max-md:hidden">
                <Delta now={net(own)} before={net(ownBefore)} />
                {net(own).isZero() && net(ownBefore).isZero() && "—"}
              </Num>
              <Num
                tone={
                  own.profit.isNegative()
                    ? "out"
                    : own.profit.isPositive()
                      ? "in"
                      : undefined
                }
              >
                {own.profit.format()}
              </Num>
              <Num className="max-md:hidden">
                {share(own.profit, net(own)) || "—"}
              </Num>
            </tr>
            {/* The company's other income has no expense of its own on this page: all of
                it is profit, so a margin would say nothing. */}
            {!(central.isZero() && centralBefore.isZero()) && (
              <tr>
                <td className={td}>
                  <span className="flex items-center gap-2.5">
                    <i className="size-3 shrink-0 rounded-[3px] bg-border-strong" />
                    <span>
                      <strong className="block font-semibold">ส่วนกลาง</strong>
                      <Caption>รายได้อื่นที่ไม่ผูกกับ Project</Caption>
                    </span>
                  </span>
                </td>
                <Num className="font-semibold">{central.format()}</Num>
                <Num className="max-md:hidden">
                  <Delta now={central} before={centralBefore} />
                </Num>
                <Num
                  tone={
                    central.isNegative()
                      ? "out"
                      : central.isPositive()
                        ? "in"
                        : undefined
                  }
                >
                  {central.format()}
                </Num>
                <Num className="max-md:hidden">—</Num>
              </tr>
            )}
          </tbody>
        </FigureTable>
      </FigureCard>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <FigureCard title="จากรายได้ถึงกำไร" note={period.name}>
          <div className={fall}>
            <span className="font-semibold">ยอดขายหลังหัก GP</span>
            <div className={track}>
              <div
                className={cn(bar, "left-0 bg-success")}
                style={{
                  width: `${(Math.max(netSales.baht, 0) / scale) * 100}%`,
                }}
              />
            </div>
            <span className="text-right font-semibold">
              {netSales.format()}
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
                      left: `${(Math.max(netSales.baht, 0) / scale) * 100}%`,
                      width: `${(Math.max(now.otherIncome.baht, 0) / scale) * 100}%`,
                    }}
                  />
                </div>
                <span className="text-right font-semibold whitespace-nowrap">
                  {now.otherIncome.format()}{" "}
                  <Caption as="span">
                    {share(now.otherIncome, net(now))}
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
                  <Caption as="span">{share(amount, net(now))}</Caption>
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
          <FigureCard
            title="ยอดขายแยกสาขา"
            note="ตามที่สาขาจด · หลังหัก GP ช่องทางขาย"
          >
            <Bars
              total={Money.sum(Object.values(byBranch))}
              rows={[
                ...branches.map((name) => ({
                  name,
                  value: byBranch[name] ?? Money.zero,
                })),
                // Sales from the old books that name no branch, when there are some.
                ...(byBranch[""] && !byBranch[""].isZero()
                  ? [{ name: noBranch, value: byBranch[""] }]
                  : []),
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
    </div>
  );
}
