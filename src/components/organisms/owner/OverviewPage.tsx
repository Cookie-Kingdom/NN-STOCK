"use client";

import type { ReactNode } from "react";
import { Badge } from "@/components/atoms/Badge";
import { Stat } from "@/components/atoms/Stat";
import { Caption } from "@/components/atoms/Text";
import { td, th } from "@/components/organisms/shared/tableCell";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { baht, dateLabel, qty, thaiDay } from "@/lib/format";
import { shiftDays } from "@/lib/pickers";
import {
  cashBalances,
  channelSales,
  followUps,
  giftBoxes,
  inventoryOverview,
  liveEntries,
  pieceUnit,
  placeName,
  points,
  pointOpen,
  productSales,
  products,
  profitWaterfall,
  projects,
  salesByPoint,
  salesChannels,
  saleDays,
  scopePoints,
  unpricedSales,
  type Database,
  type Product,
} from "@/lib/store";
import { cn } from "@/lib/utils";
import { plStatement } from "./AccountingPl";
import { CashLineChart } from "./CashLineChart";
import {
  ChannelSalesChart,
  seriesTone,
  type ChannelBar,
} from "./ChannelSalesChart";
import { balanceBaht, flowBaht } from "./MoneySummary";
import { pieceCost } from "./FeasibilityPage";
import { FigureCard, FigureTable, Num, share } from "./PlTable";
import { ProfitWaterfall } from "./ProfitWaterfall";
import { ProjectCards } from "./ProjectCards";
import { TopProducts } from "./TopProducts";
import { Bars, StatusBadge, type FigureStatus } from "./overviewParts";

/** One piece of `product` as Menu & Recipe and Cost Breakdown cost it (`pieceCost`), or null
 *  while its recipe is `incomplete` (handoff T04): what `productSales` takes. */
export const menuCost = (db: Database, product: Product) => {
  const recipe = pieceCost(db, product);
  return recipe.incomplete ? null : recipe.total;
};

/** ภาพรวม (mockup `overviewMock`, 2026-12-13): the company's, or one project's (`project`),
 *  or one point's of it (`point`), always this month up to today (no period picker). Six
 *  headline figures with how far each can be trusted (จริง / ประมาณการ / ยังไม่ครบ; the net
 *  profit only for the company or a whole project); the daily sales by channel before GP (a
 *  day's points not jotted in its read-out); where the sales went (`ProfitWaterfall`); the
 *  best-selling menus; the sales per point (one point: per channel); the company's money
 *  since the first note; the follow-up counters (`followUps`); on a project, the payback and
 *  the other projects (`ProjectCards`); then the income per channel. */
export function OverviewPage({
  ws,
  project,
  point,
}: {
  ws: Workspace;
  /** A project's page: the project's id. */
  project?: string;
  /** One point of the project; none: all of them. */
  point?: string;
}) {
  const { db, today } = ws;
  const scope = { project, point };
  const company = !project;
  const full = !point;
  const month = today.slice(0, 7);
  const from = `${month}-01`;
  const ids = scopePoints(db.config, scope);
  const inScope = (branch: string) => !ids || ids.includes(branch);

  const channels = channelSales(db, from, today, scope);
  const settings = salesChannels(db.config);
  const gross = channels.reduce((a, c) => a + c.sales, 0);
  const pieces = channels.reduce((a, c) => a + c.pieces, 0);
  const unit = pieceUnit(products(db.config));
  const follow = followUps(db, scope, today);
  // Sold pieces with no money typed: the figures are short of them.
  const unpriced = unpricedSales(db, from, today).notes.filter((e) =>
    inScope(e.branch),
  ).length;
  const short = follow.unsold.length > 0 || unpriced > 0;
  const pl = full
    ? plStatement(db, month, today, company ? undefined : project)
    : null;
  const flow = profitWaterfall(db, scope, month, pl?.expenses);
  const isApp = (key: string) =>
    settings.find((s) => s.key === key)?.settle === "app";
  // Every app channel that sold in the period, a removed one too; none: the live ones' names.
  const appSold = channels.filter((c) => isApp(c.key));
  const apps = appSold.length
    ? appSold
    : settings.filter((c) => c.settle === "app" && !c.removed);
  const appIn = appSold.reduce((a, c) => a + c.net, 0);
  // The company's money since its first note (mockup: since opening).
  const first = liveEntries(db).reduce(
    (a, e) => (e.date < a ? e.date : a),
    today,
  );
  const cashDays: string[] = [];
  for (let d = first; d <= today; d = shiftDays(d, 1)) cashDays.push(d);
  const balances = cashBalances(db, cashDays);
  // The company: every place (Inventory's total); a project: its points' stock.
  const stockRows = inventoryOverview(db, today);
  const stock = company
    ? stockRows.map((r) => ({ held: r.total, value: r.value }))
    : stockRows.flatMap((r) =>
        r.places
          .filter((p) => inScope(p.place) && p.balance > 0)
          .map((p) => ({
            held: p.balance,
            value: r.unitCost === null ? null : p.balance * r.unitCost,
          })),
      );
  const stockWorth = stock.reduce((a, r) => a + (r.value ?? 0), 0);
  const noCost = stock.some((r) => r.held > 0 && r.value === null);

  const kpis: {
    label: string;
    value: ReactNode;
    note: string;
    status: FigureStatus;
  }[] = [
    {
      label: "ยอดขาย",
      value: flowBaht(gross, "in"),
      note: `${qty(pieces)} ${unit} · แจก ${qty(giftBoxes(db, month, scope).boxes)}`,
      status: short ? "inc" : "real",
    },
    {
      label: "กำไรขั้นต้น",
      value: balanceBaht(flow.grossProfit),
      note: `${share(flow.grossProfit, gross) || "—"} ของยอดขาย · หัก GP และต้นทุนแล้ว`,
      status: !flow.cogsComplete || short ? "inc" : "est",
    },
    ...(pl
      ? [
          {
            label: "กำไรสุทธิเดือนนี้",
            value: balanceBaht(pl.net),
            note: "หักค่าเช่า ค่าแรง ค่าเสื่อมแล้ว",
            status: (pl.pending || !flow.cogsComplete
              ? "inc"
              : "est") as FigureStatus,
          },
        ]
      : []),
    {
      label: `เงินเข้าจาก ${apps.map((c) => c.name).join(" / ") || "แอป"}`,
      value: flowBaht(appIn, "in"),
      note: "โอนเข้าบัญชีตามรอบ หัก GP แล้ว",
      status: "est",
    },
    {
      label: "เงินในบัญชีบริษัท",
      value: balanceBaht(balances.at(-1) ?? 0),
      note: "ทั้งบริษัท ณ วันนี้",
      status: "real",
    },
    {
      label: "มูลค่าสต๊อก",
      value: balanceBaht(stockWorth),
      note: company ? "รวมคลังกลางและทุกจุดขาย" : "ที่จุดขายในขอบเขตนี้",
      status: noCost ? "inc" : "real",
    },
  ];

  // ยอดขายรายวัน: this month's days, each channel before GP; the points not jotted that day.
  const days: string[] = [];
  for (let d = from; d <= today; d = shiftDays(d, 1)) days.push(d);
  const grid = saleDays(db, from, today, today, scope).cells;
  const bars: ChannelBar[] = days.map((day) => {
    const rows = channelSales(db, day, day, scope);
    const unjotted = grid
      .filter(
        (c) =>
          c.date === day && (c.status === "missing" || c.status === "today"),
      )
      .map((c) => placeName(db.config, c.point));
    return {
      label: String(+day.slice(8)),
      title: `${thaiDay(day, { weekday: "long", day: "numeric", month: "long" })}${unjotted.length ? ` · ยังไม่จด: ${unjotted.join(", ")}` : ""}`,
      values: channels.map(
        (s) => rows.find((r) => r.key === s.key)?.sales ?? 0,
      ),
    };
  });
  const span = `${dateLabel(from)} – ${dateLabel(today)}`;

  const menus = productSales(db, from, today, (p) => menuCost(db, p), scope);
  const live = new Set(
    projects(db.config)
      .filter((p) => !p.removed)
      .flatMap((p) => p.points.map((pt) => pt.id)),
  );
  const open = new Map(points(db.config).map((pt) => [pt.id, pt]));
  const byPoint = salesByPoint(db, from, today, scope).filter(
    (r) =>
      r.gross > 0 ||
      (live.has(r.point) && pointOpen(open.get(r.point)!, today)),
  );
  // One point in scope (a point picked, or a project of one): its sales per channel instead.
  const scoped = ids ?? [...open.keys()];
  const only = scoped.length === 1 ? scoped[0] : "";

  const counters: { text: string; n: number; names?: string[] }[] = [
    {
      text: "จุดขายที่ยังไม่จดยอดขายเมื่อวาน",
      n: follow.unsold.length,
      names: follow.unsold,
    },
    { text: "ของจัดสรรที่ยังไม่ยืนยันรับ", n: follow.unreceived },
    { text: "รับของไม่ครบตามที่ส่ง", n: follow.shortReceived },
    { text: "ยอดขายที่สต๊อกไม่พอตามสูตร", n: follow.shortSales },
    ...(company
      ? [
          {
            text: "PO รมควันที่ยังไม่มี Invoice ค่ารม",
            n: follow.noInvoice.length,
            names: follow.noInvoice,
          },
        ]
      : []),
    ...(projects(db.config).some(
      (p) => p.type === "booth" && p.points.some((pt) => inScope(pt.id)),
    )
      ? [
          {
            text: "บูธจบงานแล้วแต่ยังมีของค้าง",
            n: follow.leftovers.length,
            names: follow.leftovers,
          },
        ]
      : []),
  ];

  return (
    <div className="flex flex-col gap-4">
      <Caption>ข้อมูล {span}</Caption>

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
            value={kpi.value}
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

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <FigureCard title="ยอดขายรายวัน" note="แยกตามช่องทาง · ก่อนหัก GP">
          <div className="px-5 py-4 max-md:px-4">
            <ChannelSalesChart
              label={`กราฟแท่งยอดขายรายวันแยกช่องทาง ${span} · แตะหรือกดลูกศรซ้ายขวาเพื่ออ่านทีละวัน`}
              series={channels}
              bars={bars}
              months={[
                {
                  label: month,
                  title: span,
                  values: channels.map((c) => c.sales),
                },
              ]}
              empty={
                unpriced
                  ? `มียอดขายที่ยังขาดยอดเงิน ${qty(unpriced)} รายการ`
                  : undefined
              }
            />
          </div>
        </FigureCard>
        <FigureCard
          title="ยอดขายเหลือเป็นกำไรเท่าไร"
          note={
            full ? "เดือนนี้ถึงวันนี้" : "ระดับจุดขาย (ยังไม่หักค่าใช้จ่าย)"
          }
        >
          <ProfitWaterfall data={flow} otherIncome={pl?.otherIncome} />
        </FigureCard>
        <FigureCard
          title="เมนูขายดี"
          note="ยอดขายแต่ละเมนูไปเป็นต้นทุน GP และกำไร"
        >
          <TopProducts
            rows={menus.slice(0, 6)}
            moneyMissing={unpriced > 0}
            onRecipe={() => ws.setTab("menu")}
          />
        </FigureCard>
        {!only ? (
          <FigureCard title="ยอดขายตามจุดขาย" note="เรียงจากมากไปน้อย">
            <Bars
              total={byPoint.reduce((a, r) => a + r.gross, 0)}
              rows={byPoint.map((r) => ({
                name: r.name,
                value: r.gross,
                note: (
                  <>
                    {qty(r.qty)} {unit} · กำไร{" "}
                    {balanceBaht(Math.round(r.profit))}
                  </>
                ),
              }))}
            />
          </FigureCard>
        ) : (
          <FigureCard
            title="ยอดขายตามช่องทาง"
            note={placeName(db.config, only)}
          >
            <Bars
              total={gross}
              rows={channels.map((c) => ({
                name: c.name,
                value: c.sales,
                note: c.gp ? `GP ${c.gp}%` : undefined,
              }))}
            />
          </FigureCard>
        )}
        <FigureCard
          title="เงินในบัญชีบริษัท"
          note={`ตั้งแต่ ${dateLabel(first)}`}
        >
          <div className="px-5 py-4 max-md:px-4">
            <CashLineChart
              label={`กราฟเส้นเงินในบัญชีบริษัทรายวัน ${dateLabel(first)} – ${dateLabel(today)} · แตะหรือกดลูกศรซ้ายขวาเพื่ออ่านทีละวัน`}
              points={cashDays.map((day, i) => ({
                label: thaiDay(day, { day: "numeric", month: "short" }),
                title: dateLabel(day),
                value: balances[i],
              }))}
            />
          </div>
        </FigureCard>
        <FigureCard title="รายการที่ต้องตาม">
          <ul className="m-0 grid list-none gap-0 px-5 py-2 max-md:px-4">
            {counters.map((c) => (
              <li
                key={c.text}
                className="flex items-center justify-between gap-3 border-b border-border py-2.5 text-body-sm last:border-b-0"
              >
                <span>
                  {c.text}
                  {!!c.names?.length && (
                    <Caption as="span" className="ml-1.5">
                      {c.names.join(", ")}
                    </Caption>
                  )}
                </span>
                <Badge tone={c.n ? "warning" : "neutral"}>{qty(c.n)}</Badge>
              </li>
            ))}
          </ul>
          <p className="m-0 flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-border px-5 py-3 text-caption text-text-secondary max-md:px-4">
            <span className="inline-flex items-center gap-1.5">
              <StatusBadge status="real" /> จดครบ
            </span>
            <span className="inline-flex items-center gap-1.5">
              <StatusBadge status="est" /> คำนวณจาก GP หรือสูตร
            </span>
            <span className="inline-flex items-center gap-1.5">
              <StatusBadge status="inc" /> ยังจดไม่ครบ ตัวเลขอาจต่ำกว่าจริง
            </span>
          </p>
        </FigureCard>
        {project && <ProjectCards db={db} project={project} today={today} />}
      </div>

      <FigureCard title="รายได้ตามช่องทาง" note={span}>
        <FigureTable>
          <thead>
            <tr>
              <th className={th}>ช่องทาง</th>
              <th className={th}>วิธีที่เงินเข้า</th>
              <th className={cn(th, "text-right")}>จำนวน</th>
              <th className={cn(th, "text-right")}>ยอดขาย</th>
              <th className={cn(th, "text-right")}>GP</th>
              <th className={cn(th, "text-right")}>เงินเข้าร้าน</th>
              <th className={th}>สถานะเงิน</th>
            </tr>
          </thead>
          <tbody>
            {channels.map((row) => {
              const c = settings.find((s) => s.key === row.key);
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
                  <td className={cn(td, "text-text-secondary")}>
                    {c?.note || "—"}
                  </td>
                  <Num>{qty(row.pieces)}</Num>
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
                    {c?.settle === "handover" ? (
                      <Badge tone="warning">รอนำส่ง</Badge>
                    ) : (
                      <Badge tone="success">เข้าบัญชีแล้ว</Badge>
                    )}
                  </td>
                </tr>
              );
            })}
            {!channels.length && (
              <tr>
                <td className={cn(td, "text-text-secondary")} colSpan={7}>
                  ไม่มียอดขายในช่วงนี้
                </td>
              </tr>
            )}
          </tbody>
        </FigureTable>
      </FigureCard>
    </div>
  );
}
