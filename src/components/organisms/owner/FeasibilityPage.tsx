"use client";

import type { ReactNode } from "react";
import { MissingMark } from "@/components/atoms/MissingMark";
import { Caption } from "@/components/atoms/Text";
import { td, th } from "@/components/organisms/shared/tableCell";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { qty } from "@/lib/format";
import {
  channelSales,
  entries,
  fixedCosts,
  legacySale,
  live,
  pieceUnit,
  productQty,
  giftQty,
  products,
  recipePieceCost,
  type Database,
  unpricedSales,
} from "@/lib/store";
import { balanceBaht, flowBaht } from "./MoneySummary";
import { FigureCard, FigureTable, Num } from "./PlTable";
import { usePeriod } from "./overviewParts";

/** The months of `key` the monthly fixed costs run over: a month is 1; a year is 12, or
 *  January through today's month for the year that holds `today`. */
export const fixedMonths = (key: string, today: string) =>
  key.length === 7
    ? 1
    : key < today.slice(0, 4)
      ? 12
      : key === today.slice(0, 4)
        ? +today.slice(5, 7)
        : 0;

/** 「ค่าใช้จ่ายคงที่ต่อเดือน」 (Settings) over `months` months, of the live rows `test` keeps:
 *  the list as it is now, the same every month (a row has no start date). */
export const fixedOver = (
  db: Database,
  months: number,
  test: (branch: string) => boolean,
) =>
  live(fixedCosts(db.config)).reduce(
    (a, c) => a + (test(c.branch) ? c.amount : 0),
    0,
  ) * months;

/** One piece of `product`: its recipe at each item's moving average cost now plus its other
 *  cost, in baht or as a % of the food cost (`recipePieceCost`), as Menu & Recipe works it out. */
export const pieceCost = recipePieceCost;

/** Break-even over `key` (`YYYY-MM` or `YYYY`), from the notes alone: the branches' `sale`
 *  notes after each channel's GP (`channelSales`), their pieces and gifts costed at each product's recipe
 *  at moving average cost now plus its other cost (`recipeCost`), and the monthly fixed costs
 *  of Settings × the months of the period (`fixedOver`, `fixedMonths`), the branches' apart
 *  from ส่วนกลาง. `needed` = fixed ÷ margin per piece, null with the `reason` why: money or a
 *  recipe missing (`pending`: `unpricedSales` holds a note, or a product sold has an
 *  `incomplete` recipe, named in `missing`), no fixed cost, no piece sold, or no margin
 *  (`hint`: what to check); `neededPerDay` = `needed` ÷ the days of those months
 *  (`monthDays`), rounded up.
 *  `today` left out counts a year whole. */
export function feasibility(db: Database, key: string, today = "9999-12-31") {
  const to = `${key}~`;
  const list = products(db.config);
  const sold = list.map(() => 0);
  const given = list.map(() => 0);
  for (const sale of entries(db, "sale"))
    // An old-books sale (ยอดเดิม) is out of the margin, its pieces with its money.
    if (sale.date >= key && sale.date <= to && !sale.values[legacySale.key])
      list.forEach((p, i) => {
        sold[i] += productQty(p, sale.values);
        given[i] += giftQty(p, sale.values);
      });
  let cost = 0;
  const missing: string[] = [];
  list.forEach((p, i) => {
    if (!sold[i] && !given[i]) return;
    const recipe = pieceCost(db, p);
    // The gifts are cost of sales (as Cost Breakdown and the P&L): the pieces sold carry them.
    cost += (sold[i] + given[i]) * recipe.total;
    if (recipe.incomplete) missing.push(p.name);
  });
  const pieces = sold.reduce((a, b) => a + b, 0);
  // ยอดเดิม and ไม่ระบุช่องทาง (no slot) are money with no pieces: kept out of the margin.
  let net = 0,
    unpieced = 0;
  for (const c of channelSales(db, key, to))
    if (c.slot === null) unpieced += c.net;
    else net += c.net;
  const months = fixedMonths(key, today);
  const fixed = {
    branch: fixedOver(db, months, (branch) => branch !== ""),
    central: fixedOver(db, months, (branch) => branch === ""),
  };
  const fixedTotal = fixed.branch + fixed.central;
  const year = +key.slice(0, 4),
    first = key.length === 7 ? +key.slice(5) - 1 : 0;
  const monthDays =
    (Date.UTC(year, first + months, 1) - Date.UTC(year, first, 1)) / 86400000;
  const margin = pieces ? (net - cost) / pieces : null;
  // Missing money or a recipe still short: the margin is not known, so no break-even (UX-19).
  const pending =
    unpricedSales(db, key, to).notes.length > 0 || !!missing.length;
  // ceil(0 ÷ margin) would read as nothing to sell: no fixed cost is no break-even either.
  const reason =
    pending || !fixedTotal
      ? "ยังหาจุดคุ้มทุนไม่ได้"
      : margin === null
        ? "ยังไม่มียอดขายในช่วงนี้"
        : margin <= 0
          ? "ราคาขายยังไม่ครอบคลุมต้นทุนต่อกล่อง"
          : null;
  const needed = reason === null ? Math.ceil(fixedTotal / margin!) : null;
  return {
    pieces,
    net,
    unpieced,
    cost,
    missing,
    margin,
    fixed,
    fixedTotal,
    months,
    monthDays,
    pending,
    reason,
    hint:
      reason === "ยังหาจุดคุ้มทุนไม่ได้"
        ? "ตรวจยอดขายและเพิ่มค่าใช้จ่ายประจำ"
        : null,
    needed,
    neededPerDay:
      needed === null || !monthDays ? null : Math.ceil(needed / monthDays),
  };
}

/** Feasibility (Base Requirements §5 จุดคุ้มทุน), read-only: for the month or year picked,
 *  the margin one piece leaves (sales after GP less its recipe cost), the fixed spending, and
 *  the pieces a period and a day it takes to cover that, beside the pieces sold. No what-if:
 *  the figures come from the notes only (`feasibility`). */
export function FeasibilityPage({ ws }: { ws: Workspace }) {
  const { db, today } = ws;
  const { key, span, period, control } = usePeriod(db, today);
  const f = feasibility(db, key, today);
  const unit = pieceUnit(products(db.config));
  const pieces = (x: number | null) => (x === null ? "—" : `${qty(x)} ${unit}`);
  // What must be sold: over the whole months the fixed costs cover; what was sold: over the days gone by.
  const days = period.days;
  const rows = [["ขายจริง", f.pieces, f.pieces / days]] as const;
  const wait = <MissingMark>รอยอดเงินขายหรือสูตร</MissingMark>;

  const row = (name: string, value: ReactNode) => (
    <tr key={name}>
      <td className={td}>{name}</td>
      <Num>{value}</Num>
    </tr>
  );
  return (
    <div className="flex flex-col gap-4">
      {control}

      <FigureCard title="จุดคุ้มทุน" note={period.range}>
        <FigureTable aria-label="จุดคุ้มทุน">
          <thead>
            <tr>
              <th className={th} />
              <th className={`${th} text-right`}>ต่อ{span}</th>
              <th className={`${th} text-right`}>ต่อวัน</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className={td}>ต้องขายเพื่อคุ้มค่าใช้จ่ายคงที่</td>
              {f.reason === null ? (
                <>
                  <Num>{pieces(f.needed)}</Num>
                  <Num>{pieces(f.neededPerDay)}</Num>
                </>
              ) : (
                <td className={`${td} text-right text-warning`} colSpan={2}>
                  {f.reason}
                  {f.hint && <Caption className="block">{f.hint}</Caption>}
                </td>
              )}
            </tr>
            {rows.map(([name, total, day]) => (
              <tr key={name}>
                <td className={td}>{name}</td>
                <Num>{pieces(total)}</Num>
                <Num>{pieces(day)}</Num>
              </tr>
            ))}
          </tbody>
        </FigureTable>
        <Caption className="block px-5 py-3">
          ต้องขาย = ค่าใช้จ่ายคงที่ ÷ กำไรส่วนเกินต่อชิ้น (ปัดขึ้น) ·{" "}
          {`ต้องขายต่อวัน = หารด้วยวันทั้งหมดของ ${qty(f.months)} เดือน (${qty(f.monthDays)} วัน) · `}
          {`ขายจริงต่อวัน = หารด้วยวันที่ผ่านไป (${qty(days)} วัน) · `}
          ยังหาจุดคุ้มทุนไม่ได้เมื่อยอดเงินขายหรือสูตรยังขาด
          หรือยังไม่มีค่าใช้จ่ายคงที่
        </Caption>
      </FigureCard>

      <FigureCard title="กำไรส่วนเกินต่อชิ้น" note="จากยอดขายสาขาที่จด">
        <FigureTable aria-label="กำไรส่วนเกินต่อชิ้น">
          <tbody>
            {row("ยอดขายหลังหัก GP", flowBaht(f.net, "in"))}
            {f.unpieced > 0 &&
              row(
                "ยอดขายที่ไม่มีจำนวนชิ้น (ไม่นับ)",
                flowBaht(f.unpieced, "in"),
              )}
            {row("ต้นทุนของที่ขาย", flowBaht(f.cost, "out"))}
            {row(
              "กำไรส่วนเกิน",
              f.pending ? wait : balanceBaht(f.net - f.cost),
            )}
            {row("จำนวนที่ขาย", pieces(f.pieces))}
            {row(
              "กำไรส่วนเกินต่อชิ้น",
              f.pending
                ? wait
                : f.margin === null
                  ? "—"
                  : balanceBaht(f.margin),
            )}
          </tbody>
        </FigureTable>
        <Caption className="block px-5 py-3">
          ต้นทุน = จำนวนชิ้น × สูตรของสินค้า ที่ต้นทุนเฉลี่ย (moving average) ณ
          ตอนนี้ + ต้นทุนอื่นต่อชิ้น
          {f.missing.length > 0 && (
            <span className="block text-warning">
              ต้นทุนยังไม่ครบ: {f.missing.join(", ")}
            </span>
          )}
          {f.unpieced > 0 && (
            <span className="block">
              ยอดเดิม (เงินและจำนวนชิ้น) และเงินที่ไม่ระบุช่องทาง
              ไม่นับในกำไรต่อชิ้น
            </span>
          )}
        </Caption>
      </FigureCard>

      <FigureCard title="ค่าใช้จ่ายคงที่" note={period.name}>
        <FigureTable aria-label="ค่าใช้จ่ายคงที่">
          <tbody>
            {row("ของสาขา", flowBaht(f.fixed.branch, "out"))}
            {row("ส่วนกลาง", flowBaht(f.fixed.central, "out"))}
            {row("รวม", flowBaht(f.fixedTotal, "out"))}
          </tbody>
        </FigureTable>
        <Caption className="block px-5 py-3">
          {f.fixedTotal === 0 && (
            <span className="block text-warning">
              ยังไม่มีค่าใช้จ่ายคงที่: เพิ่มได้ที่หน้าตั้งค่า
              「ค่าใช้จ่ายคงที่ต่อเดือน」
            </span>
          )}
          ค่าใช้จ่ายคงที่ต่อเดือนจากหน้าตั้งค่า × {qty(f.months)} เดือน ·
          ทุกเดือนใช้รายการตามที่ตั้งไว้ตอนนี้ (รายการไม่มีวันเริ่ม)
          ไม่นับรายการที่ลบแล้ว
        </Caption>
      </FigureCard>
    </div>
  );
}
