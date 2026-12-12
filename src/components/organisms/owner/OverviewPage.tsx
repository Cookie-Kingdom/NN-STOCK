"use client";

import type { ReactNode } from "react";
import { Badge } from "@/components/atoms/Badge";
import { MissingMark } from "@/components/atoms/MissingMark";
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
  inventoryOverview,
  legacySale,
  monthPl,
  netSalesByBranch,
  noBranch,
  pieceUnit,
  productSales,
  products,
  receivables,
  salesDue,
  todoOpens,
  type Database,
  type Product,
  unpricedSales,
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
import { pieceCost } from "./FeasibilityPage";
import {
  FigureCard,
  FigureTable,
  Num,
  monthlyExpenseMissing,
  share,
} from "./PlTable";
import { TopProducts } from "./TopProducts";
import {
  Bars,
  StatusBadge,
  usePeriod,
  type FigureStatus,
} from "./overviewParts";

/** One piece of `product` as Menu & Recipe and Cost Breakdown cost it (`pieceCost`), or null
 *  while its recipe is `incomplete` (handoff T04): what `productSales` takes. */
export const menuCost = (db: Database, product: Product) => {
  const recipe = pieceCost(db, product);
  return recipe.incomplete ? null : recipe.total;
};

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
  const menus = productSales(db, key, to, (p) => menuCost(db, p));
  const sold = menus.reduce((a, m) => a + m.qty, 0);
  const unit = pieceUnit(products(db.config));
  const cost = menus.reduce((a, m) => a + (m.cost ?? 0), 0);
  const gross = netSales - cost;
  const pl = monthPl(db, key);
  // Pieces sold with no money typed: the money figures wait for them (handoff UX-03).
  const unpriced = unpricedSales(db, key, to);
  const noMoney = unpriced.notes.length > 0;
  // A sale's money or a menu's cost not typed yet: no margin % from part of the figures.
  const partialGross = noMoney || menus.some((m) => m.cost === null);
  const waitMoney = <MissingMark>รอยอดเงินขาย</MissingMark>;
  const owed = receivables(db).channels;
  const toReceive = owed.reduce((a, c) => a + Math.max(0, c.left), 0);
  const owedShort = owed.some((c) => !c.complete);
  const days: string[] = [];
  for (let d = period.start; d <= last; d = shiftDays(d, 1)) days.push(d);
  const balances = cashBalances(db, days);
  // As the Inventory page totals it: the rows with a cost; one holding stock with none is left out.
  const stockRows = inventoryOverview(db, today);
  const stockWorth = stockRows.reduce((a, r) => a + (r.value ?? 0), 0);
  const noCost = stockRows.filter(
    (r) => r.total !== 0 && r.value === null,
  ).length;
  // UX-02: จริง only once the period holds its monthly bills; else a way to the P&L.
  const billsMissing = monthlyExpenseMissing(pl.byCategory);
  const kpis: {
    label: string;
    value: number;
    note: string;
    status: FigureStatus;
    way?: "in";
    /** Stands in for the figure while it waits for data. */
    pending?: ReactNode;
    /** Stands in for the status badge. */
    badge?: ReactNode;
  }[] = [
    {
      label: "ยอดขาย",
      value: netSales,
      note: `${qty(sold)} ${unit} · แจก ${qty(giftBoxes(db, key).boxes)} · หลังหัก GP${noMoney ? ` · ขาดยอดเงิน ${qty(unpriced.pieces)} ${unit} เฉพาะรายการที่จดแล้ว` : ""}`,
      status: salesDue(db, key, to) || noMoney ? "inc" : "real",
      pending: noMoney && !netSales ? waitMoney : undefined,
      way: "in",
    },
    {
      label: "กำไรขั้นต้น",
      value: gross,
      note: partialGross
        ? "เฉพาะรายการที่จดแล้ว · หักต้นทุนสินค้าแล้ว"
        : `${share(gross, netSales) || "—"} ของยอดขาย · หักต้นทุนสินค้าแล้ว`,
      status: partialGross ? "inc" : "est",
      // Every piece costed against only part of the money would read as a loss.
      pending: noMoney ? waitMoney : undefined,
    },
    {
      label: "กำไรสุทธิ",
      value: pl.profit,
      note: "รายได้ที่รับแล้ว − ค่าใช้จ่าย",
      status: billsMissing ? "inc" : "real",
      badge: billsMissing && (
        <button
          type="button"
          className="cursor-pointer rounded-md outline-offset-2 outline-focus-ring focus-visible:outline-2"
          onClick={() => {
            ws.setTab("accounting");
            ws.setAccountingSection("pl");
          }}
        >
          <MissingMark>
            รอค่าใช้จ่าย{key.length === 7 ? "เดือนนี้" : "รายเดือน"}
          </MissingMark>
        </button>
      ),
    },
    {
      label: "ค้างรับจากช่องทาง",
      value: toReceive,
      note: `ยอดที่ช่องทางขายยังไม่โอน นับทุกวัน${owedShort ? " · เฉพาะรายการที่จดแล้ว" : ""}`,
      way: "in",
      status: owedShort ? "inc" : "est",
      pending:
        owedShort && !toReceive ? (
          <MissingMark>รอตรวจยอดรับ</MissingMark>
        ) : undefined,
    },
    {
      label: "เงินในบัญชีบริษัท",
      value: balances.at(-1) ?? 0,
      note: `เงินคงเหลือ ณ ${dateLabel(last)}`,
      status: "real",
    },
    {
      label: "มูลค่าสต๊อก",
      value: stockWorth,
      note: noCost
        ? `เฉพาะรายการที่มีต้นทุน · ยังไม่มีต้นทุน ${qty(noCost)} รายการ`
        : "ทุกรายการในคลังตามหน้า Inventory ณ วันนี้",
      status: noCost ? "inc" : "real",
    },
  ];

  // The chart's own span: the page's period until another is picked.
  const range = useChartRange(period.start, period.end);
  const chart = rangeBuckets(range.from, range.to, range.by);
  const series = channelSales(db, range.from, range.to);
  const chartUnpriced = unpricedSales(db, range.from, range.to);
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
      pending:
        !byBranch[branch] && unpriced.branches.includes(branch) ? (
          <MissingMark>รอยอดเงิน</MissingMark>
        ) : undefined,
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
              kpi.pending ??
              (kpi.way ? flowBaht(kpi.value, kpi.way) : balanceBaht(kpi.value))
            }
            // Under the figure, as the mockup has it: a 2-column phone has no room beside the label.
            note={
              <>
                {kpi.note}
                <span className="mt-2 flex">
                  {kpi.badge || <StatusBadge status={kpi.status} />}
                </span>
              </>
            }
          />
        ))}
      </section>

      <Panel aria-label="ยอดขาย">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <Caption>
            ยอดขายหลังหัก GP แยกช่องทาง{chartName}
            {chartUnpriced.pieces > 0 &&
              series.length > 0 &&
              ` · เฉพาะรายการที่จดแล้ว ขาดยอดเงิน ${qty(chartUnpriced.pieces)} ${unit}`}
          </Caption>
          <ChartRange range={range} />
        </div>
        <ChannelSalesChart
          label={`กราฟแท่งยอดขายหลังหัก GP แยกช่องทาง${chartName} · แตะหรือกดลูกศรซ้ายขวาเพื่ออ่านทีละ${stepName[chart.by].unit}`}
          series={series}
          bars={bars}
          months={months}
          empty={
            chartUnpriced.pieces
              ? `ขายแล้ว ${qty(chartUnpriced.pieces)} ${unit} ยังขาดยอดเงิน`
              : undefined
          }
        />
      </Panel>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <FigureCard
          title="เมนูขายดี"
          note={`${period.name} · ค่าประมาณจากราคาและต้นทุนสินค้า`}
        >
          <TopProducts
            rows={menus.slice(0, 6)}
            moneyMissing={noMoney}
            onRecipe={() => ws.setTab("menu")}
          />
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
              const due = owed.find(
                (c) => c.key === (row.key === legacySale.key ? "" : row.key),
              );
              const left = due?.left;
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
                    ) : left <= 0 && !due?.complete ? (
                      <MissingMark>รอตรวจยอดรับ</MissingMark>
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
                  {noMoney
                    ? `ขายแล้ว ${qty(unpriced.pieces)} ${unit} ยังขาดยอดเงิน`
                    : "ยังไม่มียอดขายในช่วงนี้"}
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
