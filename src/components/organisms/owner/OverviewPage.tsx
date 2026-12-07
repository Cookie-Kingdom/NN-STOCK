"use client";

import { Badge } from "@/components/atoms/Badge";
import { Panel } from "@/components/atoms/Panel";
import { Stat } from "@/components/atoms/Stat";
import { Caption } from "@/components/atoms/Text";
import { AlertListItem } from "@/components/molecules/AlertListItem";
import { EmptyState } from "@/components/molecules/EmptyState";
import { ShowMore, useShowMore } from "@/components/molecules/ShowMore";
import { td, th } from "@/components/organisms/shared/tableCell";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { baht, dateLabel, qty, thaiDay } from "@/lib/format";
import { shiftDays } from "@/lib/pickers";
import { rangeBuckets, stepName } from "@/lib/period";
import {
  branchSalesSummary,
  branches,
  cashBalances,
  channelSales,
  giftBoxes,
  legacySale,
  monthPl,
  netSalesByBranch,
  noBranch,
  pieceUnit,
  productSales,
  products,
  receivables,
  salesDue,
  stockValue,
  todoOpens,
} from "@/lib/store";
import { cn } from "@/lib/utils";
import { CashLineChart } from "./CashLineChart";
import {
  ChannelSalesChart,
  seriesTone,
  type ChannelBar,
} from "./ChannelSalesChart";
import { ChartRange, useChartRange } from "./ChartRange";
import { balanceBaht, flowBaht } from "./MoneySummary";
import { FigureCard, FigureTable, Num, share } from "./PlTable";
import { TopProducts } from "./TopProducts";
import {
  Bars,
  StatusBadge,
  usePeriod,
  type FigureStatus,
} from "./overviewParts";

/** The shop's Overview (decision 005), by month or year: six headline figures, each with how
 *  far it can be trusted (จริง / ประมาณการ / ยังไม่ครบ); the sales after each channel's GP as
 *  stacked bars per channel over a span of its own (the period until another is picked); the
 *  best-selling products split into cost, GP and profit; the sales per branch; the company's
 *  money day by day; the Owner's bell list; and the sales, GP and money still owed per
 *  channel. The sales figures are the branches' `sale` notes after the channels' GP; the net
 *  profit is the receipts less the expenses (`monthPl`). One project's detail is on its own
 *  Overview (`ProjectOverviewPage`): nothing of this layout is shared with it. */
export function OverviewPage({ ws }: { ws: Workspace }) {
  const { db, today } = ws;
  const { key, period, control } = usePeriod(db, today);
  const to = `${key}~`;
  const last = period.end < today ? period.end : today;

  const channels = channelSales(db, key, to);
  const netSales = channels.reduce((a, c) => a + c.net, 0);
  const menus = productSales(db, key, to);
  const sold = menus.reduce((a, m) => a + m.qty, 0);
  const unit = pieceUnit(products(db.config));
  const cost = menus.reduce((a, m) => a + (m.cost ?? 0), 0);
  const gross = netSales - cost;
  const pl = monthPl(db, key);
  const owed = receivables(db).channels;
  const toReceive = owed.reduce((a, c) => a + Math.max(0, c.left), 0);
  const days: string[] = [];
  for (let d = period.start; d <= last; d = shiftDays(d, 1)) days.push(d);
  const balances = cashBalances(db, days);
  const stock = stockValue(db);
  const kpis: {
    label: string;
    value: number;
    note: string;
    status: FigureStatus;
    way?: "in";
  }[] = [
    {
      label: "ยอดขาย",
      value: netSales,
      note: `${qty(sold)} ${unit} · แจก ${qty(giftBoxes(db, key).boxes)} · หลังหัก GP`,
      status: salesDue(db, key, to) ? "inc" : "real",
      way: "in",
    },
    {
      label: "กำไรขั้นต้น",
      value: gross,
      note: `${share(gross, netSales) || "—"} ของยอดขาย · หักต้นทุนสินค้าแล้ว`,
      status: menus.some((m) => m.cost === null) ? "inc" : "est",
    },
    {
      label: "กำไรสุทธิ",
      value: pl.profit,
      note: "รายได้ที่รับแล้ว − ค่าใช้จ่าย",
      status: "real",
    },
    {
      label: "ค้างรับจากช่องทาง",
      value: toReceive,
      note: "ยอดที่ช่องทางขายยังไม่โอน นับทุกวัน",
      way: "in",
      status: "est",
    },
    {
      label: "เงินในบัญชีบริษัท",
      value: balances.at(-1) ?? 0,
      note: `เงินคงเหลือ ณ ${dateLabel(last)}`,
      status: "real",
    },
    {
      label: "มูลค่าสต๊อก",
      value: stock.value,
      note: "เนื้อที่ Foodiva ถือ + คลังกลาง ณ วันนี้",
      status: stock.complete ? "real" : "inc",
    },
  ];

  // The chart's own span: the page's period until another is picked.
  const range = useChartRange(period.start, period.end);
  const chart = rangeBuckets(range.from, range.to, range.by);
  const series = channelSales(db, range.from, range.to);
  const values = (from: string, to: string) => {
    const rows = channelSales(db, from, to);
    return series.map((s) => rows.find((r) => r.key === s.key)?.net ?? 0);
  };
  /* ponytail: a bar reads the sales once: 62 passes for 62 days. One pass that buckets by
   * date if a long log makes the page slow. */
  const bars: ChannelBar[] = chart.bars.map((bar) => ({
    label: chart.byDay ? String(+bar.from.slice(8)) : bar.label,
    title: chart.byDay
      ? thaiDay(bar.from, { weekday: "long", day: "numeric", month: "long" })
      : bar.title,
    values: bar.from > today ? null : values(bar.from, bar.to),
  }));
  // The table under the chart is by month, whatever the bars' step.
  const months =
    chart.by === "month"
      ? bars
      : rangeBuckets(range.from, range.to, "month").bars.map((bar) => ({
          label: bar.label,
          title: bar.title,
          values: bar.from > today ? null : values(bar.from, bar.to),
        }));
  const chartName = ` ${stepName[chart.by].name} ${dateLabel(range.from)} – ${dateLabel(range.to)}`;

  const byBranch = netSalesByBranch(db, key, to);
  const counted = branchSalesSummary(db, key, "month").rows;
  const piecesOf = (branch: string) =>
    counted
      .filter((row) => row.branch === branch)
      .reduce(
        (a, row) => a + Object.values(row.counts).reduce((x, y) => x + y, 0),
        0,
      );
  const branchRows = [
    ...branches,
    // Sales from the old books that name no branch, when there are some.
    ...(byBranch[""] ? [""] : []),
  ]
    .map((branch) => ({
      name: branch || noBranch,
      value: byBranch[branch] ?? 0,
      note: `${qty(piecesOf(branch))} ${unit}`,
    }))
    .sort((a, b) => b.value - a.value);

  const todos = ws.todos;
  const { limit, more } = useShowMore("", 6);

  return (
    <div className="flex flex-col gap-4">
      {control}

      <section
        aria-label="ตัวเลขหลัก"
        className="grid auto-rows-fr grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 2xl:grid-cols-6"
      >
        {kpis.map((kpi) => (
          <Stat
            key={kpi.label}
            aria-label={kpi.label}
            className="bg-surface"
            label={kpi.label}
            value={
              kpi.way ? flowBaht(kpi.value, kpi.way) : balanceBaht(kpi.value)
            }
            // Under the figure, as the mockup has it: a 2-column phone has no room beside the label.
            note={
              <>
                {kpi.note}
                <span className="mt-2 flex">
                  <StatusBadge status={kpi.status} />
                </span>
              </>
            }
          />
        ))}
      </section>

      <Panel aria-label="ยอดขาย">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <Caption>ยอดขายหลังหัก GP แยกช่องทาง{chartName}</Caption>
          <ChartRange range={range} />
        </div>
        <ChannelSalesChart
          label={`กราฟแท่งยอดขายหลังหัก GP แยกช่องทาง${chartName} · แตะหรือกดลูกศรซ้ายขวาเพื่ออ่านทีละ${stepName[chart.by].unit}`}
          series={series}
          bars={bars}
          months={months}
        />
      </Panel>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <FigureCard
          title="เมนูขายดี"
          note={`${period.name} · ค่าประมาณจากราคาและต้นทุนสินค้า`}
        >
          <TopProducts rows={menus.slice(0, 6)} />
        </FigureCard>
        <FigureCard
          title="ยอดขายตามจุดขาย"
          note={`${period.name} · หลังหัก GP`}
        >
          <Bars
            total={Object.values(byBranch).reduce((a, b) => a + b, 0)}
            rows={branchRows}
          />
        </FigureCard>
        <FigureCard
          title="เงินในบัญชีบริษัท"
          note={`เงินคงเหลือรายวัน ${dateLabel(period.start)} – ${dateLabel(last)}`}
        >
          <div className="px-5 py-4 max-md:px-4">
            <CashLineChart
              label={`กราฟเส้นเงินในบัญชีบริษัทรายวัน ${dateLabel(period.start)} – ${dateLabel(last)} · แตะหรือกดลูกศรซ้ายขวาเพื่ออ่านทีละวัน`}
              points={days.map((day, i) => ({
                label:
                  String(+day.slice(8)) +
                  (key.length === 4
                    ? ` ${thaiDay(day, { month: "short" })}`
                    : ""),
                title: dateLabel(day),
                value: balances[i],
              }))}
            />
          </div>
        </FigureCard>
        <FigureCard
          title="รายการที่ต้องตาม"
          note={todos.length ? `${todos.length} รายการ` : undefined}
        >
          {todos.length ? (
            <div className="grid gap-1.75 px-5 py-4 max-md:px-4">
              {todos
                .slice(0, limit)
                .map((todo, index) =>
                  todoOpens(todo) ? (
                    <AlertListItem
                      as="button"
                      key={`${todo.text}-${index}`}
                      title={todo.text}
                      className="min-h-11 items-center"
                      onClick={() => ws.openTodo(todo)}
                    />
                  ) : (
                    <AlertListItem
                      key={`${todo.text}-${index}`}
                      title={todo.text}
                      className="min-h-11 items-center border-transparent bg-bg p-2.5"
                    />
                  ),
                )}
            </div>
          ) : (
            <EmptyState
              compact
              text="ไม่มีรายการค้าง"
              className="m-0 px-5 py-4"
            />
          )}
          <ShowMore shown={limit} total={todos.length} onMore={more} />
          <p className="m-0 flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-border px-5 py-3 text-caption text-text-secondary max-md:px-4">
            <span className="inline-flex items-center gap-1.5">
              <StatusBadge status="real" /> จดครบ
            </span>
            <span className="inline-flex items-center gap-1.5">
              <StatusBadge status="est" /> คำนวณจาก GP หรือต้นทุนสินค้า
            </span>
            <span className="inline-flex items-center gap-1.5">
              <StatusBadge status="inc" /> ยังจดไม่ครบ ตัวเลขอาจต่ำกว่าจริง
            </span>
          </p>
        </FigureCard>
      </div>

      <FigureCard title="รายได้ตามช่องทาง" note={period.name}>
        <FigureTable>
          <thead>
            <tr>
              <th className={th}>ช่องทาง</th>
              <th className={cn(th, "text-right")}>ยอดขาย</th>
              <th className={cn(th, "text-right")}>GP</th>
              <th className={cn(th, "text-right")}>ควรได้รับ</th>
              <th className={th}>สถานะเงิน</th>
            </tr>
          </thead>
          <tbody>
            {channels.map((row) => {
              // The old books' sales are the receivables' row with no channel.
              const left =
                row.key === legacySale.key
                  ? owed.find((c) => c.key === "")?.left
                  : owed.find((c) => c.key === row.key)?.left;
              return (
                <tr key={row.key}>
                  <td className={td}>
                    <span className="flex items-center gap-2.5">
                      <i
                        className={cn(
                          "size-3 shrink-0 rounded-[3px]",
                          seriesTone(row),
                        )}
                      />
                      {row.name}
                    </span>
                  </td>
                  <Num>{flowBaht(row.sales, "in")}</Num>
                  <Num>
                    {row.gpAmount ? (
                      <>
                        <span className="text-danger">
                          {baht(-row.gpAmount)}
                        </span>{" "}
                        <Caption as="span">{row.gp}%</Caption>
                      </>
                    ) : (
                      "—"
                    )}
                  </Num>
                  <Num className="font-semibold">{flowBaht(row.net, "in")}</Num>
                  <td className={td}>
                    {left === undefined ? (
                      "—"
                    ) : left > 0 ? (
                      <Badge tone="warning">ค้างรับ {baht(left)}</Badge>
                    ) : (
                      <Badge tone="success">รับครบ</Badge>
                    )}
                  </td>
                </tr>
              );
            })}
            {!channels.length && (
              <tr>
                <td className={cn(td, "text-text-secondary")} colSpan={5}>
                  ยังไม่มียอดขายในช่วงนี้
                </td>
              </tr>
            )}
          </tbody>
        </FigureTable>
      </FigureCard>

      {!!pl.otherIncome && (
        <FigureCard title="รายได้อื่นแยกรายการ" note="นับเมื่อได้รับเงินแล้ว">
          <Bars
            total={pl.otherIncome}
            rows={Object.entries(pl.byIncome)
              .map(([item, value]) => ({
                name: item || "ไม่ระบุรายการ",
                value,
              }))
              .sort((a, b) => b.value - a.value)}
          />
        </FigureCard>
      )}
    </div>
  );
}
