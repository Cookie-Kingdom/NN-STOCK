"use client";

import { useMemo, useState } from "react";
import { Badge } from "@/components/atoms/Badge";
import { DatePicker } from "@/components/atoms/DatePicker";
import { Panel } from "@/components/atoms/Panel";
import { Select } from "@/components/atoms/Select";
import { Caption } from "@/components/atoms/Text";
import { Notice } from "@/components/molecules/Notice";
import { TableFilter } from "@/components/molecules/TableFilter";
import { td, th } from "@/components/organisms/shared/tableCell";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { baht, qty } from "@/lib/format";
import { shiftDays } from "@/lib/pickers";
import {
  channelMargin,
  channelPrice,
  live,
  menuQuadrants,
  menuStats,
  productChannels,
  productMoney,
  salesChannels,
  type Database,
} from "@/lib/store";
import { balanceBaht } from "./MoneySummary";
import { FigureCard, FigureTable, Num, cardGrid, percent } from "./PlTable";

type Stat = ReturnType<typeof menuStats>["rows"][number];

/** The parts one piece's price on its first channel goes to (mockup ราคา LINE MAN ไปไหน): the
 *  recipe's meat, ingredients and materials, the other cost, the channel's GP and the profit
 *  left (none when it loses). */
const segments = [
  ["meat", "เนื้อ", "bg-series-1"],
  ["ingredient", "วัตถุดิบ", "bg-series-3"],
  ["material", "บรรจุภัณฑ์", "bg-series-4"],
  ["other", "ต้นทุนอื่น", "bg-series-5"],
  ["gp", "GP", "bg-series-2"],
  ["profit", "กำไร", "bg-series-6"],
] as const;
function priceParts(db: Database, m: Stat) {
  const channels = live(salesChannels(db.config));
  const first = productChannels(
    channels,
    productMoney(db.config, m.product.id).channels,
  )[0];
  const price = first ? channelPrice(db.config, m.product.id, first.key) : null;
  if (!first || !price) return null;
  const margin = channelMargin(price, first.gp, m.cost.total);
  const group = (g: string) =>
    m.cost.rows
      .filter((r) => r.group === g)
      .reduce((a, r) => a + (r.rowCost ?? 0), 0);
  const value: Record<(typeof segments)[number][0], number> = {
    meat: group("meat"),
    ingredient: group("ingredient"),
    material: group("material"),
    other: m.cost.other,
    gp: margin.gp,
    profit: Math.max(0, margin.margin),
  };
  return { channel: first.name, price, margin: margin.margin, value };
}

/** Menu & Recipe 「เปรียบเทียบเมนู」 (2026-12-13, mockup `menuCompare`), from the sales of a span
 *  (`menuStats`, the last 30 days until another is picked): two menus side by side with a
 *  verdict and 「ดีกว่า」 on the better figure, where one piece's price goes, the menus ranked by
 *  pieces and by profit, the menu matrix (pieces × profit a piece, the averages dashed) and
 *  every menu with its group and what to do. Profit = each line's price − GP − the recipe's
 *  cost now; rent and wages are not in it. */
export function MenuCompare({ ws }: { ws: Workspace }) {
  const { db, today } = ws;
  const [from, setFrom] = useState(() => shiftDays(today, -29));
  const [to, setTo] = useState(today);
  const stats = useMemo(() => menuStats(db, from, to), [db, from, to]);
  const { rows, avgQty, avgProfit } = stats;
  const ranked = [...rows].sort((x, y) => y.qty - x.qty);
  const [pick, setPick] = useState<[string, string]>([
    ranked[0]?.product.id ?? "",
    ranked[1]?.product.id ?? "",
  ]);
  const a = rows.find((r) => r.product.id === pick[0]) ?? ranked[0];
  const b = rows.find((r) => r.product.id === pick[1]) ?? ranked[1];
  if (!a || !b)
    return (
      <Notice tone="info">
        เพิ่มเมนูอย่างน้อย 2 เมนูก่อน จึงเปรียบเทียบได้
      </Notice>
    );
  const options = rows.map((r) => ({
    value: r.product.id,
    label: r.product.name,
  }));
  const more = a.qty >= b.qty ? [a, b] : [b, a];
  const fatter = a.perUnit >= b.perUnit ? [a, b] : [b, a];
  const richer = a.profit >= b.profit ? [a, b] : [b, a];
  const ratio =
    a.qty && b.qty ? Math.max(a.qty, b.qty) / Math.min(a.qty, b.qty) : null;
  // [label, figure, as shown, more is better (null: neither)]
  const lines: [
    string,
    (m: Stat) => number,
    (x: number) => string,
    boolean | null,
  ][] = [
    ["ขายได้ (ชิ้น)", (m) => m.qty, qty, true],
    [
      "ขายเฉลี่ยต่อวัน",
      (m) => m.perDay,
      (x) => `${qty(Math.round(x * 10) / 10)} ชิ้น`,
      true,
    ],
    ["ยอดขาย", (m) => m.gross, baht, true],
    ["ราคาขายเฉลี่ย", (m) => m.avgPrice ?? 0, baht, null],
    ["ต้นทุนต่อชิ้น", (m) => m.cost.total, baht, false],
    ["Food cost % (ต้นทุน ÷ ราคา)", (m) => m.foodCost ?? 0, percent, false],
    ["GP ที่โดนหักต่อชิ้น", (m) => m.gpPerUnit, baht, false],
    ["กำไรต่อชิ้น", (m) => m.perUnit, baht, true],
    ["กำไรรวม (ทำเงินให้ร้าน)", (m) => m.profit, baht, true],
  ];
  const better = (
    f: (m: Stat) => number,
    up: boolean | null,
    x: Stat,
    y: Stat,
  ) =>
    up !== null &&
    x.qty + y.qty > 0 &&
    f(x) !== f(y) &&
    (up ? f(x) > f(y) : f(x) < f(y));
  const channelName = (key: string) =>
    salesChannels(db.config).find((c) => c.key === key)?.name ?? key;
  const group = (m: Stat) =>
    m.quadrant ? (
      <Badge tone={menuQuadrants[m.quadrant].tone}>
        {menuQuadrants[m.quadrant].name}
      </Badge>
    ) : (
      <Badge>ยังไม่มียอดขาย</Badge>
    );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
        <TableFilter label="ตั้งแต่">
          <DatePicker
            variant="filter"
            title="ตั้งแต่วันที่"
            value={from}
            max={to}
            onChange={setFrom}
          />
        </TableFilter>
        <TableFilter label="ถึง">
          <DatePicker
            variant="filter"
            title="ถึงวันที่"
            value={to}
            min={from}
            max={today}
            onChange={setTo}
          />
        </TableFilter>
        <Caption>{stats.days} วัน</Caption>
      </div>

      <Panel aria-label="เทียบตัวต่อตัว" flush>
        <div className="flex flex-wrap items-center gap-3 px-5 pt-4 max-md:px-4">
          <h2 className="m-0 text-h3">เทียบตัวต่อตัว</h2>
          <Select
            variant="filter"
            aria-label="เมนู A"
            value={a.product.id}
            onChange={(id) => setPick([id, b.product.id])}
            options={options}
          />
          <Caption>กับ</Caption>
          <Select
            variant="filter"
            aria-label="เมนู B"
            value={b.product.id}
            onChange={(id) => setPick([a.product.id, id])}
            options={options}
          />
        </div>
        <Notice tone="info" className="mx-5 mt-3 max-md:mx-4">
          {a === b ? (
            "เลือกเมนูที่ต่างกันเพื่อเปรียบเทียบ"
          ) : (
            <>
              <b>{more[0].product.name}</b> ขายได้มากกว่า
              {ratio ? ` ${ratio.toFixed(1)} เท่า` : ""} ·{" "}
              <b>{fatter[0].product.name}</b> ได้กำไรต่อชิ้นมากกว่า{" "}
              {baht(fatter[0].perUnit - fatter[1].perUnit)} → รวมแล้ว{" "}
              <b>{richer[0].product.name}</b> ทำเงินให้ร้านมากกว่า{" "}
              {baht(richer[0].profit - richer[1].profit)} ในช่วงนี้
            </>
          )}
        </Notice>
        <FigureTable aria-label="เทียบตัวต่อตัว" className="mt-3">
          <thead>
            <tr>
              <th className={th} />
              <th className={`${th} text-right`}>{a.product.name}</th>
              <th className={`${th} text-right`}>{b.product.name}</th>
            </tr>
          </thead>
          <tbody>
            {lines.map(([label, f, show, up]) => (
              <tr key={label}>
                <td className={td}>{label}</td>
                {[
                  [a, b],
                  [b, a],
                ].map(([x, y]) => (
                  <Num key={x === a ? "a" : "b"}>
                    {show(f(x))}
                    {better(f, up, x, y) && (
                      <Badge tone="success" className="ml-2">
                        ดีกว่า
                      </Badge>
                    )}
                  </Num>
                ))}
              </tr>
            ))}
            <tr>
              <td className={td}>ขายผ่านช่องทาง</td>
              {[a, b].map((m, i) => (
                <Num key={i} className="whitespace-normal">
                  {Object.entries(m.byChannel)
                    .map(([key, n]) => `${channelName(key)} ${qty(n)}`)
                    .join(" · ") || "—"}
                </Num>
              ))}
            </tr>
            <tr>
              <td className={td}>กลุ่มในเมทริกซ์</td>
              {[a, b].map((m, i) => (
                <Num key={i} className="whitespace-normal">
                  {group(m)}
                  {m.quadrant && (
                    <Caption className="block">
                      {menuQuadrants[m.quadrant].advice}
                    </Caption>
                  )}
                </Num>
              ))}
            </tr>
          </tbody>
        </FigureTable>
        <PriceBars db={db} menus={a === b ? [a] : [a, b]} />
      </Panel>

      <div className={cardGrid}>
        <RankCard
          title="ขายได้กี่ชิ้น"
          note="เมนูไหนขายดี"
          rows={rows}
          f={(m) => m.qty}
          show={(x) => `${qty(x)} ชิ้น`}
        />
        <RankCard
          title="ทำกำไรรวมเท่าไหร่"
          note="เมนูไหนทำเงิน"
          rows={rows}
          f={(m) => m.profit}
          show={baht}
        />
      </div>

      <MenuMatrix rows={rows} avgQty={avgQty} avgProfit={avgProfit} />

      <FigureCard
        title="ทุกเมนู"
        note="กำไร = ราคาที่ขายจริงแต่ละช่องทาง − GP − ต้นทุนตามสูตร (ยังไม่หักค่าเช่าและค่าแรง) · ค่าเฉลี่ยคิดจากเมนูที่มียอดขาย"
      >
        <FigureTable aria-label="ทุกเมนู">
          <thead>
            <tr>
              {[
                "เมนู",
                "ขายได้",
                "ต้นทุน/ชิ้น",
                "Food cost %",
                "กำไร/ชิ้น",
                "กำไรรวม",
                "กลุ่ม",
                "ควรทำอะไร",
              ].map((label, i) => (
                <th
                  key={label}
                  className={i && i < 6 ? `${th} text-right` : th}
                >
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[...rows]
              .sort((x, y) => y.profit - x.profit)
              .map((m) => (
                <tr key={m.product.id}>
                  <td className={td}>
                    {m.product.name}
                    <Caption className="block">{m.product.code}</Caption>
                  </td>
                  <Num>{qty(m.qty)}</Num>
                  <Num>
                    {baht(m.cost.total)}
                    {/* A cost still short (T03): the profit here is too high. */}
                    {m.cost.incomplete && (
                      <Caption className="block font-normal text-warning">
                        ต้นทุนยังไม่ครบ
                      </Caption>
                    )}
                  </Num>
                  <Num
                    className={
                      (m.foodCost ?? 0) > 45 ? "text-danger" : undefined
                    }
                  >
                    {m.foodCost === null ? "—" : percent(m.foodCost)}
                  </Num>
                  <Num>{balanceBaht(m.perUnit)}</Num>
                  <Num>{balanceBaht(m.profit)}</Num>
                  <td className={td}>{group(m)}</td>
                  <td className={`${td} text-caption`}>
                    {m.quadrant
                      ? menuQuadrants[m.quadrant].advice
                      : "ลองวางขายหรือทำโปรเพื่อเก็บข้อมูล"}
                  </td>
                </tr>
              ))}
          </tbody>
        </FigureTable>
      </FigureCard>
    </div>
  );
}

/** Where one piece's price on each menu's first channel goes, a stacked bar per menu. */
function PriceBars({ db, menus }: { db: Database; menus: Stat[] }) {
  const parts = menus.map((m) => ({ m, parts: priceParts(db, m) }));
  return (
    <section
      aria-label="ราคาหนึ่งหน่วยไปไหนบ้าง"
      className="px-5 py-4 max-md:px-4"
    >
      <h3 className="m-0 text-h3">ราคาหนึ่งหน่วยไปไหนบ้าง</h3>
      <ul className="m-0 mt-2 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-caption text-text-secondary">
        {segments.map(([key, label, color]) => (
          <li key={key} className="flex items-center gap-1.5">
            <span aria-hidden className={`size-2.5 rounded-sm ${color}`} />
            {label}
          </li>
        ))}
      </ul>
      <div className="mt-3 grid gap-3">
        {parts.map(({ m, parts: p }) => (
          <div
            key={m.product.id}
            className="grid grid-cols-[minmax(0,10rem)_minmax(0,1fr)_auto] items-center gap-3 max-md:grid-cols-[minmax(0,1fr)_auto]"
          >
            <span className="text-body-sm">
              {m.product.name}
              <Caption className="block">
                {p ? `ราคา ${p.channel} ${baht(p.price)}` : "ยังไม่ตั้งราคา"}
              </Caption>
            </span>
            {p ? (
              <div
                role="img"
                aria-label={segments
                  .map(([key, label]) => `${label} ${baht(p.value[key])}`)
                  .join(" · ")}
                className="flex h-6.5 overflow-hidden rounded-md bg-surface-sunken max-md:col-span-full max-md:row-start-2"
              >
                {segments.map(([key, label, color]) => {
                  const share = (p.value[key] / p.price) * 100;
                  return share > 0 ? (
                    <div
                      key={key}
                      title={`${label} ${baht(p.value[key])} · ${percent(share)} ของราคา`}
                      className={color}
                      style={{ width: `${share}%` }}
                    />
                  ) : null;
                })}
              </div>
            ) : (
              <span />
            )}
            <span className="text-right text-body-sm font-semibold">
              {p ? balanceBaht(p.margin) : "—"}
            </span>
            {p && (
              <Caption className="col-start-2 -mt-2 block max-md:col-span-full max-md:col-start-1">
                {segments
                  .filter(([key]) => p.value[key] > 0)
                  .map(([key, label]) => `${label} ${baht(p.value[key])}`)
                  .join(" · ")}
              </Caption>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

/** A ranking: a row per menu, its figure and a bar as long as its share of the largest. */
function RankCard({
  title,
  note,
  rows,
  f,
  show,
}: {
  title: string;
  note: string;
  rows: Stat[];
  f: (m: Stat) => number;
  show: (x: number) => string;
}) {
  const list = [...rows].sort((x, y) => f(y) - f(x));
  const max = Math.max(1, ...list.map(f));
  return (
    <FigureCard title={title} note={note}>
      <div className="grid gap-3 px-5 py-4 max-md:px-4">
        {list.map((m) => (
          <div key={m.product.id}>
            <div className="flex items-baseline justify-between gap-3 text-body-sm">
              <span>{m.product.name}</span>
              <span className="font-semibold whitespace-nowrap">
                {show(f(m))}
              </span>
            </div>
            <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-surface-sunken">
              <div
                className="h-full rounded-full bg-series-1"
                style={{ width: `${(Math.max(0, f(m)) / max) * 100}%` }}
              />
            </div>
          </div>
        ))}
      </div>
    </FigureCard>
  );
}

/** The menu matrix (mockup เมทริกซ์เมนู): each menu sold as a dot at its pieces × its profit a
 *  piece, the averages dashed, the four groups named in their corners. */
function MenuMatrix({
  rows,
  avgQty,
  avgProfit,
}: {
  rows: Stat[];
  avgQty: number;
  avgProfit: number;
}) {
  const sold = rows.filter((m) => m.qty > 0);
  const W = 760,
    H = 330,
    L = 64,
    R = 20,
    T = 20,
    B = 40;
  const xMax = Math.max(1, ...sold.map((m) => m.qty)) * 1.12;
  const yMax = Math.max(1, ...sold.map((m) => m.perUnit)) * 1.15;
  const yMin = Math.min(0, ...sold.map((m) => m.perUnit));
  const X = (v: number) => L + (v / xMax) * (W - L - R);
  const Y = (v: number) => T + ((yMax - v) / (yMax - yMin)) * (H - T - B);
  const unsold = rows.filter((m) => !m.qty);
  return (
    <FigureCard
      title="เมทริกซ์เมนู"
      note="แนวนอน = ขายได้กี่ชิ้น · แนวตั้ง = กำไรต่อชิ้น · เส้นประ = ค่าเฉลี่ย"
    >
      <div className="px-5 py-4 max-md:px-2">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label="เมทริกซ์เมนู ขายได้เทียบกำไรต่อชิ้น"
          className="w-full text-caption"
        >
          <rect
            x={X(avgQty)}
            y={T}
            width={Math.max(0, W - R - X(avgQty))}
            height={Math.max(0, Y(avgProfit) - T)}
            className="fill-success-subtle"
          />
          <text
            x={W - R - 6}
            y={T + 16}
            textAnchor="end"
            className="fill-success"
          >
            {menuQuadrants.star.name}
          </text>
          <text x={L + 6} y={T + 16} className="fill-text-secondary">
            {menuQuadrants.puzzle.name}
          </text>
          <text
            x={W - R - 6}
            y={H - B - 8}
            textAnchor="end"
            className="fill-text-secondary"
          >
            {menuQuadrants.horse.name}
          </text>
          <text x={L + 6} y={H - B - 8} className="fill-danger">
            {menuQuadrants.dog.name}
          </text>
          <line
            x1={L}
            x2={W - R}
            y1={H - B}
            y2={H - B}
            className="stroke-border-strong"
          />
          <line
            x1={L}
            x2={L}
            y1={T}
            y2={H - B}
            className="stroke-border-strong"
          />
          <line
            x1={X(avgQty)}
            x2={X(avgQty)}
            y1={T}
            y2={H - B}
            strokeDasharray="4 4"
            className="stroke-border-strong"
          />
          <line
            x1={L}
            x2={W - R}
            y1={Y(avgProfit)}
            y2={Y(avgProfit)}
            strokeDasharray="4 4"
            className="stroke-border-strong"
          />
          <text
            x={(L + W - R) / 2}
            y={H - 8}
            textAnchor="middle"
            className="fill-text-secondary"
          >
            ขายได้ (ชิ้น)
          </text>
          <text
            x={L - 8}
            y={Y(avgProfit) + 4}
            textAnchor="end"
            className="fill-text-secondary"
          >
            {baht(avgProfit)}
          </text>
          <text
            x={X(avgQty)}
            y={H - B + 16}
            textAnchor="middle"
            className="fill-text-secondary"
          >
            {qty(Math.round(avgQty))}
          </text>
          {sold.map((m) => (
            <g key={m.product.id}>
              <title>
                {`${m.product.name} · ขายได้ ${qty(m.qty)} ชิ้น · กำไร ${baht(m.perUnit)}/ชิ้น · ${m.quadrant ? menuQuadrants[m.quadrant].name : ""}`}
              </title>
              <circle
                cx={X(m.qty)}
                cy={Y(m.perUnit)}
                r={6}
                strokeWidth={2}
                className="fill-series-1 stroke-surface"
              />
              <text
                x={X(m.qty) + 10}
                y={Y(m.perUnit) - 8}
                className="fill-text-primary"
              >
                {m.product.name}
              </text>
            </g>
          ))}
        </svg>
        {unsold.length > 0 && (
          <Caption className="block">
            ไม่แสดงเมนูที่ยังไม่มียอดขาย:{" "}
            {unsold.map((m) => m.product.name).join(", ")}
          </Caption>
        )}
      </div>
    </FigureCard>
  );
}
