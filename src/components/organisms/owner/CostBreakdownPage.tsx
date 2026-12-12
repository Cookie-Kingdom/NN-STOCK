"use client";

import type { ReactNode } from "react";
import { MissingMark } from "@/components/atoms/MissingMark";
import { Caption } from "@/components/atoms/Text";
import { td, th } from "@/components/organisms/shared/tableCell";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { qty } from "@/lib/format";
import {
  branches,
  entries,
  isIngredientItem,
  isMeatItem,
  legacySale,
  netSalesByBranch,
  noBranch,
  pieceUnit,
  productQty,
  products,
  salesChannels,
  type Database,
  unpricedSales,
} from "@/lib/store";
import { pieceCost } from "./FeasibilityPage";
import { balanceBaht, flowBaht } from "./MoneySummary";
import { FigureCard, FigureTable, Num } from "./PlTable";
import { usePeriod } from "./overviewParts";

/** Cost Breakdown over `key` (`YYYY-MM` or `YYYY`), from the notes alone, as `feasibility`
 *  reads them: the pieces of each product in the branches' `sale` notes (a note with
 *  「ยอดเดิม」 typed left out), each costed at its recipe now (`pieceCost`) split into meat,
 *  ingredients, materials and its other cost; and per branch its sales after the channels'
 *  GP (`netSalesByBranch`), of which `unpieced` is the money with no pieces (ยอดเดิม, ไม่ระบุ
 *  ช่องทาง), the cost of its pieces and `contribution` = `net` − `cost`; `pending` while it sold
 *  pieces with no money typed (`unpricedSales`). A product row's `incomplete` and `noRecipe`
 *  come from `recipeCost`. No fixed costs here:
 *  Accounting's `branchPl` takes each branch's off this. */
export function costBreakdown(db: Database, key: string) {
  const to = `${key}~`;
  const list = products(db.config);
  const sold = list.map(() => 0);
  const pieces: Record<string, number[]> = {};
  const net: Record<string, number> = {};
  for (const sale of entries(db, "sale")) {
    if (sale.date < key || sale.date > to) continue;
    // What the channels hold after GP as of the sale's day (T15); the rest of the branch's
    // sales has no pieces.
    net[sale.branch] =
      (net[sale.branch] ?? 0) +
      salesChannels(db.config, sale.date).reduce(
        (a, c) => a + (Number(sale.values[c.key]) || 0) * (1 - c.gp / 100),
        0,
      );
    if (sale.values[legacySale.key]) continue;
    const by = (pieces[sale.branch] ??= list.map(() => 0));
    list.forEach((p, i) => {
      by[i] += productQty(p, sale.values);
      sold[i] += productQty(p, sale.values);
    });
  }
  const rows = list.flatMap((p, i) => {
    if (!sold[i]) return [];
    const recipe = pieceCost(db, p);
    const part = (test: (id: string) => boolean) =>
      recipe.rows.reduce((a, r) => a + (test(r.id) ? (r.rowCost ?? 0) : 0), 0);
    const meat = part(isMeatItem);
    const ingredients = part(isIngredientItem);
    return [
      {
        id: p.id,
        name: p.name,
        unit: p.unit,
        pieces: sold[i],
        meat,
        ingredients,
        materials: recipe.food - meat - ingredients,
        other: recipe.other,
        perPiece: recipe.total,
        cost: sold[i] * recipe.total,
        missing: recipe.missing,
        incomplete: recipe.incomplete,
        noRecipe: !recipe.rows.length,
      },
    ];
  });
  const perPiece = new Map(
    rows.map((r) => [list.findIndex((p) => p.id === r.id), r.perPiece]),
  );
  const all = netSalesByBranch(db, key, to);
  const short = unpricedSales(db, key, to).branches;
  // A sale from the old books names no branch ("").
  const branchRows = [...branches, ...("" in all ? [""] : [])].map((branch) => {
    const by = pieces[branch] ?? [];
    const cost = by.reduce((a, n, i) => a + n * (perPiece.get(i) ?? 0), 0);
    const pieced = net[branch] ?? 0;
    return {
      branch,
      pieces: by.reduce((a, b) => a + b, 0),
      net: pieced,
      unpieced: (all[branch] ?? 0) - pieced,
      cost,
      contribution: pieced - cost,
      // Pieces sold with no money typed: the contribution waits, it is no loss (handoff UX-18).
      pending: short.includes(branch),
    };
  });
  return { rows, branches: branchRows };
}

/** Cost Breakdown (Base Requirements §1 Q1 ต้นทุนจริงต่อกล่อง, Q3 กำไรต่อสาขา), read-only: for
 *  the month or year picked, each product sold with its cost per piece split by component,
 *  and each branch's sales after GP less the cost of what it sold (`costBreakdown`). */
export function CostBreakdownPage({ ws }: { ws: Workspace }) {
  const { db, today } = ws;
  const { key, period, control } = usePeriod(db, today);
  const { rows, branches: branchRows } = costBreakdown(db, key);
  const unit = pieceUnit(products(db.config));
  const missing = rows.filter((r) => r.missing.length);
  const wait = <MissingMark>รอยอดเงิน</MissingMark>;
  const unpieced = branchRows.some((b) => Math.abs(b.unpieced) >= 0.005);
  const out = (x: number) => flowBaht(x, "out");
  const head = (labels: string[]) => (
    <thead>
      <tr>
        {labels.map((label, i) => (
          <th key={label} className={i ? `${th} text-right` : th}>
            {label}
          </th>
        ))}
      </tr>
    </thead>
  );
  const empty = (span: number): ReactNode => (
    <tr>
      <td className={td} colSpan={span}>
        ไม่มียอดขายในช่วงนี้
      </td>
    </tr>
  );

  return (
    <div className="flex flex-col gap-4">
      {control}

      <FigureCard title="ต้นทุนต่อสินค้า" note={period.range}>
        <FigureTable aria-label="ต้นทุนต่อสินค้า">
          {head([
            "สินค้า",
            "ขาย",
            "เนื้อ",
            "วัตถุดิบ",
            "บรรจุภัณฑ์",
            "ต้นทุนอื่น",
            "ต้นทุนต่อชิ้น",
            "ต้นทุนรวม",
          ])}
          <tbody>
            {rows.length === 0 && empty(8)}
            {rows.map((r) => (
              <tr key={r.id}>
                <td className={td}>
                  {r.name}
                  {r.incomplete && (
                    <Caption className="block text-warning">
                      {r.noRecipe
                        ? "ยังไม่ได้ใส่สูตร"
                        : `ยังขาดราคา: ${r.missing.join(", ")}`}
                    </Caption>
                  )}
                </td>
                <Num>{`${qty(r.pieces)} ${r.unit}`}</Num>
                <Num>{out(r.meat)}</Num>
                <Num>{out(r.ingredients)}</Num>
                <Num>{out(r.materials)}</Num>
                <Num>{out(r.other)}</Num>
                <Num>{out(r.perPiece)}</Num>
                <Num>{out(r.cost)}</Num>
              </tr>
            ))}
          </tbody>
        </FigureTable>
        <Caption className="block px-5 py-3">
          <details>
            <summary className="cursor-pointer">คิดอย่างไร</summary>
            ต้นทุนต่อชิ้น = สูตรของสินค้า ที่ต้นทุนเฉลี่ย (moving average) ณ
            ตอนนี้ + ต้นทุนอื่นต่อชิ้น (หน้า Menu & Recipe) · ต้นทุนรวม =
            จำนวนที่ขาย × ต้นทุนต่อชิ้น · ไม่นับบันทึกที่มียอดเดิม
          </details>
          {missing.length > 0 && (
            <span className="block text-warning">
              ต้นทุนยังไม่ครบ:{" "}
              {missing
                .map((r) => `${r.name} (${r.missing.join(", ")})`)
                .join(" · ")}
            </span>
          )}
        </Caption>
      </FigureCard>

      <FigureCard title="กำไรส่วนเกินต่อสาขา" note={period.range}>
        <FigureTable aria-label="กำไรส่วนเกินต่อสาขา">
          {head([
            "สาขา",
            "ขาย",
            "ยอดขายหลังหัก GP",
            ...(unpieced ? ["ยอดขายที่ไม่มีจำนวนชิ้น (ไม่นับ)"] : []),
            "ต้นทุนของที่ขาย",
            "กำไรส่วนเกิน",
          ])}
          <tbody>
            {branchRows.map((b) => (
              <tr key={b.branch}>
                <td className={td}>{b.branch || noBranch}</td>
                <Num>{`${qty(b.pieces)} ${unit}`}</Num>
                <Num>{b.pending && !b.net ? wait : flowBaht(b.net, "in")}</Num>
                {unpieced && <Num>{flowBaht(b.unpieced, "in")}</Num>}
                <Num>{out(b.cost)}</Num>
                <Num>{b.pending ? wait : balanceBaht(b.contribution)}</Num>
              </tr>
            ))}
          </tbody>
        </FigureTable>
        <Caption className="block px-5 py-3">
          กำไรส่วนเกิน = ยอดขายหลังหัก GP − ต้นทุนของที่ขาย ·
          ยังไม่หักค่าใช้จ่ายคงที่ ดูกำไรหลังหักค่าใช้จ่ายคงที่ของสาขาได้ที่
          Accounting แท็บกำไรขาดทุน 「กำไรแยกสาขา」
          {unpieced && (
            <span className="block">
              ยอดเดิมและเงินที่ไม่ระบุช่องทางไม่มีจำนวนชิ้น ไม่นับในกำไรส่วนเกิน
            </span>
          )}
        </Caption>
      </FigureCard>
    </div>
  );
}
