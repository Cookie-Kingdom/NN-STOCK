"use client";

import type { ReactNode } from "react";

import { Badge } from "@/components/atoms/Badge";
import { Caption } from "@/components/atoms/Text";
import { td, th } from "@/components/organisms/shared/tableCell";
import { baht, dateLabel } from "@/lib/format";
import { shiftKey } from "@/lib/period";
import { shiftDays } from "@/lib/pickers";
import {
  assetDepreciation,
  capitalSummary,
  cashBalances,
  ledgerAssets,
  ledgerRows,
  liveEntries,
  owedAt,
  stockValueAt,
  type Database,
} from "@/lib/store";
import { cn } from "@/lib/utils";
import { branchPl } from "./AccountingPl";
import { balanceBaht, flowBaht } from "./MoneySummary";
import { FigureCard, FigureTable, Num } from "./PlTable";

/** The first and the last day of `key` (`YYYY-MM` or `YYYY`), the last never past `today`:
 *  the cash, the stock and what is owed are known only up to now. */
const span = (key: string, today: string) => {
  const first = key.length === 7 ? `${key}-01` : `${key}-01-01`;
  const last =
    key.length === 7 ? shiftDays(`${shiftKey(key, 1)}-01`, -1) : `${key}-12-31`;
  return { before: shiftDays(first, -1), end: last < today ? last : today };
};

/** สะพานกำไร → เงินสด over `key` (Base Requirements §4): the company's cash at the end of the
 *  day before the period (`cashBalances`: ยอดยกมา + เงินเข้า − เงินออก, every project) +
 *  กำไรสุทธิ and ค่าเสื่อมราคา (`branchPl`) − the stock's growth (`stockValueAt`) − the growth
 *  of what the channels owe (`owedAt`) − the assets paid for in the period (`ledgerAssets`) +
 *  เงินลงทุน − ถอนทุน (`capitalSummary`) = `expected`; `actual` is the cash at the period's
 *  end (or today), `gap` = actual − expected: what the notes do not explain. */
export function financeBridge(db: Database, key: string, today: string) {
  const { before, end } = span(key, today);
  const pl = branchPl(db, key, today);
  const capital = capitalSummary(db, key);
  const [start, actual] = cashBalances(db, [before, end]);
  const steps = {
    profit: pl.net,
    depreciation: pl.depreciation,
    stock: -(stockValueAt(db, end) - stockValueAt(db, before)),
    owed: -(owedAt(db, end) - owedAt(db, before)),
    assets: -ledgerAssets(ledgerRows(db))
      .filter((r) => r.date.startsWith(key))
      .reduce((a, r) => a + (r.paid ?? 0), 0),
    invested: capital.invested,
    withdrawn: -capital.withdrawn,
  };
  const expected = Object.values(steps).reduce((a, x) => a + x, start);
  return { start, steps, expected, actual, gap: actual - expected, end };
}

/** งบดุลย่อ at the end of `key` (or today), Base Requirements §4: เงินสด (`cashBalances`) +
 *  Stock (`stockValueAt`) + เงินค้างรับ (`owedAt`) + อุปกรณ์ at book value (`assetDepreciation`)
 *  against เงินลงทุนสะสม + กำไรสะสม (each month's `branchPl` net from the month of the first
 *  note) − ถอนทุนสะสม (`capitalSummary`). `balanced` while the two differ by under ฿1. */
export function balanceSheet(db: Database, key: string, today: string) {
  const { end } = span(key, today);
  const capital = capitalSummary(db, key);
  const assets = {
    cash: cashBalances(db, [end])[0],
    stock: stockValueAt(db, end),
    owed: owedAt(db, end),
    equipment: assetDepreciation(db, key, today).reduce(
      (a, d) => a + d.book,
      0,
    ),
  };
  // shortcut: one `branchPl` per month since the first note; one pass if a long log makes the tab slow.
  let profit = 0;
  const first = liveEntries(db).reduce(
    (a, e) => (e.date < a ? e.date : a),
    today,
  );
  for (let m = first.slice(0, 7); m <= end.slice(0, 7); m = shiftKey(m, 1))
    profit += branchPl(db, m, today).net;
  const totalAssets = Object.values(assets).reduce((a, x) => a + x, 0);
  const equity = capital.investedAll + profit - capital.withdrawnAll;
  const gap = totalAssets - equity;
  return {
    end,
    assets,
    totalAssets,
    invested: capital.investedAll,
    profit,
    withdrawn: capital.withdrawnAll,
    equity,
    gap,
    balanced: Math.abs(gap) < 1,
  };
}

/** A step's effect on the cash: green when it adds, red when it takes; no sign. */
const effect = (x: number) => (x < 0 ? flowBaht(-x, "out") : flowBaht(x, "in"));

/** 「กำไร → เงินสด」: `financeBridge` as a waterfall, a row per step with its bar from the cash
 *  before it to the cash after it; the totals are bars from zero. */
export function ProfitToCash({
  db,
  period,
  today,
}: {
  db: Database;
  period: string;
  today: string;
}) {
  const b = financeBridge(db, period, today);
  const names: Record<keyof typeof b.steps, string> = {
    profit: "กำไรสุทธิ",
    depreciation: "บวกค่าเสื่อมราคา (ไม่ใช่เงินออก)",
    stock: "Stock เพิ่ม / ลด",
    owed: "เงินค้างรับเพิ่ม / ลด",
    assets: "ซื้ออุปกรณ์",
    invested: "เงินลงทุน",
    withdrawn: "ถอนทุน",
  };
  let running = b.start;
  const rows = [
    { name: "เงินสดต้นงวด", from: 0, to: b.start, total: true },
    ...(Object.keys(names) as (keyof typeof names)[]).map((k) => ({
      name: names[k],
      from: running,
      to: (running += b.steps[k]),
      total: false,
    })),
    { name: "เงินสดปลายงวดตามสูตร", from: 0, to: b.expected, total: true },
    {
      name: "ส่วนต่างที่อธิบายไม่ได้",
      from: b.expected,
      to: b.actual,
      total: false,
    },
    { name: "เงินสดปลายงวดจริง", from: 0, to: b.actual, total: true },
  ];
  const lo = Math.min(0, ...rows.flatMap((r) => [r.from, r.to]));
  const hi = Math.max(0, ...rows.flatMap((r) => [r.from, r.to]));
  const at = (x: number) => (hi > lo ? ((x - lo) / (hi - lo)) * 100 : 0);
  return (
    <FigureCard
      title="กำไร → เงินสด"
      note={`เงินสดทั้งบริษัท ถึง ${dateLabel(b.end)}`}
    >
      <FigureTable aria-label="กำไร → เงินสด">
        <thead>
          <tr>
            <th className={th}>รายการ</th>
            <th className={cn(th, "text-right")}>ผลต่อเงินสด</th>
            <th className={cn(th, "text-right")}>เงินสดหลังรายการ</th>
            <th className={cn(th, "w-2/5 max-md:hidden")}>
              <span className="sr-only">กราฟน้ำตก</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const x = r.to - r.from;
            return (
              <tr
                key={r.name}
                className={r.total ? "font-semibold" : undefined}
              >
                <td className={td}>{r.name}</td>
                <Num>{r.total ? "" : effect(x)}</Num>
                <Num>{balanceBaht(r.to)}</Num>
                <td className={cn(td, "max-md:hidden")} aria-hidden>
                  <div className="relative h-4">
                    <div
                      className={cn(
                        "absolute inset-y-0 rounded-sm",
                        r.total
                          ? r.to < 0
                            ? "bg-danger"
                            : "bg-accent"
                          : x < 0
                            ? "bg-danger/70"
                            : "bg-success/70",
                      )}
                      style={{
                        left: `${at(Math.min(r.from, r.to))}%`,
                        width: `max(1px, ${at(Math.max(r.from, r.to)) - at(Math.min(r.from, r.to))}%)`,
                      }}
                    />
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </FigureTable>
      <Caption className="block px-5 py-3">
        เงินสดปลายงวด = เงินสดต้นงวด + กำไรสุทธิ + ค่าเสื่อมราคา − Stock
        ที่เพิ่ม − เงินค้างรับที่เพิ่ม − ซื้ออุปกรณ์ + เงินลงทุน − ถอนทุน ·
        กำไรสุทธิและค่าเสื่อมราคาจากกำไรแยกสาขา (หน้า Accounting) · Stock
        คิดมูลค่าแบบหน้า Inventory · เงินค้างรับ = ยอดขายหลังหัก GP
        ที่ยังไม่ถึงวันเงินเข้าของช่องทาง (ตั้งใน Settings) · ส่วนต่าง =
        เงินสดจริง − เงินสดตามสูตร ถ้าไม่ใช่ศูนย์ แปลว่ามีข้อมูลตกหล่น
      </Caption>
    </FigureCard>
  );
}

/** 「งบดุล」: `balanceSheet` as rows, and the check: green 「กระทบยอดผ่าน」 or red with the gap. */
export function BalanceSheet({
  db,
  period,
  today,
}: {
  db: Database;
  period: string;
  today: string;
}) {
  const s = balanceSheet(db, period, today);
  const line = (name: string, value: ReactNode, strong = false) => (
    <tr key={name} className={strong ? "font-semibold" : undefined}>
      <td className={td}>{name}</td>
      <Num>{value}</Num>
    </tr>
  );
  const head = (name: string) => (
    <tr>
      <th scope="colgroup" className={th} colSpan={2}>
        {name}
      </th>
    </tr>
  );
  return (
    <FigureCard
      title="งบดุล"
      note={
        s.balanced ? (
          <Badge tone="success">กระทบยอดผ่าน</Badge>
        ) : (
          <Badge tone="danger">
            ต่างกัน {baht(Math.abs(s.gap))} — มีข้อมูลตกหล่น
          </Badge>
        )
      }
    >
      <FigureTable aria-label="งบดุล">
        <tbody>
          {head(`สินทรัพย์ ณ ${dateLabel(s.end)}`)}
          {line("เงินสด", balanceBaht(s.assets.cash))}
          {line("Stock", balanceBaht(s.assets.stock))}
          {line("เงินค้างรับ", balanceBaht(s.assets.owed))}
          {line("อุปกรณ์ (หลังหักค่าเสื่อม)", balanceBaht(s.assets.equipment))}
          {line("รวมสินทรัพย์", balanceBaht(s.totalAssets), true)}
        </tbody>
        <tbody>
          {head("ทุน")}
          {line("เงินลงทุนสะสม", balanceBaht(s.invested))}
          {line("กำไรสะสม", balanceBaht(s.profit))}
          {line("ถอนทุนสะสม", flowBaht(s.withdrawn, "out"))}
          {line("รวมทุน", balanceBaht(s.equity), true)}
        </tbody>
      </FigureTable>
      <Caption className="block px-5 py-3">
        สินทรัพย์ = เงินสด + Stock + เงินค้างรับ + อุปกรณ์หลังหักค่าเสื่อม · ทุน
        = เงินลงทุนสะสม + กำไรสะสม − ถอนทุนสะสม · กำไรสะสม =
        กำไรสุทธิแยกสาขาทุกเดือนตั้งแต่บันทึกแรก · สองฝั่งต่างกันไม่เกิน ฿1
        ถือว่ากระทบยอดผ่าน
      </Caption>
    </FigureCard>
  );
}
