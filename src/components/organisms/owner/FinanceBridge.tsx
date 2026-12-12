"use client";

import type { ReactNode } from "react";

import { Badge } from "@/components/atoms/Badge";
import { Button } from "@/components/atoms/Button";
import { Caption } from "@/components/atoms/Text";
import { td, th } from "@/components/organisms/shared/tableCell";
import { baht, dateLabel } from "@/lib/format";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import type { Tab } from "@/lib/nav";
import { shiftKey } from "@/lib/period";
import { shiftDays } from "@/lib/pickers";
import {
  assetDepreciation,
  cashBalances,
  cashBetween,
  cashOpening,
  owedAt,
  plBetween,
  stockValueAt,
  supplierBalances,
  type Database,
} from "@/lib/store";
import { cn } from "@/lib/utils";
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

/** The company's money over the dates `from`..`to` (text bounds, as `plBetween`), split as the
 *  cash P&L splits it: `pl` (`plBetween`, every project) and what moved the cash outside it,
 *  read from the same lists (`cashBetween`), so the parts add up to the cash's change:
 *  `invested` = money in that is not revenue (เงินลงทุน), `withdrawn` = money out that is no
 *  P&L category (ถอนทุน). */
const cashParts = (db: Database, from: string, to: string) => {
  const pl = plBetween(db, from, to);
  const cash = cashBetween(db, from, to);
  return {
    pl,
    invested: cash.received - pl.income,
    withdrawn: cash.paid - pl.opex - pl.capex,
  };
};

/** สะพานกำไร → เงินสด over `key` (owner 2026-12-12, over Finance.md 2026-12-12), the company's
 *  cash on a cash basis: the cash at the end of the day before the period (`cashBalances`) +
 *  the cash P&L (`plBetween` `profit`: receipts − every paid expense, stock bought included,
 *  so no stock or receivable step) − อุปกรณ์ (`capex`, outside the P&L) + เงินลงทุน − ถอนทุน +
 *  the ยอดยกมา dated in the period (`cashOpening`) = `expected`. Every step comes from the
 *  rows `cashBalances` adds, so `gap` = actual − expected is 0 unless the rows disagree. */
export function financeBridge(db: Database, key: string, today: string) {
  const { before, end } = span(key, today);
  const { pl, invested, withdrawn } = cashParts(db, key, `${key}~`);
  const [start, actual] = cashBalances(db, [before, end]);
  const steps = {
    profit: pl.profit,
    assets: -pl.capex,
    invested,
    withdrawn: -withdrawn,
    opening: cashOpening(db, end) - cashOpening(db, before),
  };
  const expected = Object.values(steps).reduce((a, x) => a + x, start);
  return { start, steps, expected, actual, gap: actual - expected, end };
}

/** Whether assets = liabilities + equity: `balanced` while they differ by under ฿1. Never
 *  writes a balancing note: a gap stays on screen until the records behind it are fixed. */
export const checkBalance = (
  assets: number,
  liabilities: number,
  equity: number,
) => {
  const gap = assets - liabilities - equity;
  return { gap, balanced: Math.abs(gap) < 1 };
};

/** งบดุลย่อ of the company at the end of `key` (or today): assets = liabilities + equity.
 *  Assets: เงินสด (`cashBalances`), Stock (`stockValueAt`, costed items only), เงินค้างรับ
 *  (`owedAt`), อุปกรณ์ at book value (`assetDepreciation`). Liabilities: ค้างผู้ขาย
 *  (`supplierBalances` `left` as of `end`; one paid ahead lowers it). Equity: ทุนยกมา (the ยอดยกมา,
 *  `cashOpening`, not yet confirmed) + เงินลงทุน − ถอนทุน + กำไรสะสม.
 *  กำไรสะสม basis: the cash P&L from the first note expensed every purchase when paid and
 *  counted a sale when received, so on its own it double-counts against the Stock and the
 *  เงินค้างรับ on the asset side and misses the bills still unpaid. It is turned to the same
 *  basis as the assets (cash → accrual): + Stock still held + เงินค้างรับ − ค้างผู้ขาย −
 *  ค่าเสื่อมสะสม − the book value of an asset sold or written off (its gain or loss on
 *  disposal = what it brought, in the cash P&L as income, − that book value). The two sides then differ only where two records disagree (an asset's
 *  cost against the อุปกรณ์ paid). */
export function balanceSheet(db: Database, key: string, today: string) {
  const { end } = span(key, today);
  const stock = stockValueAt(db, end);
  const worn = assetDepreciation(db, key, today);
  const assets = {
    cash: cashBalances(db, [end])[0],
    stock: stock.value,
    owed: owedAt(db, end),
    equipment: worn.reduce((a, d) => a + d.book, 0),
  };
  const payables = supplierBalances(db, end).reduce((a, s) => a + s.left, 0);
  const all = cashParts(db, "0", end);
  const opening = cashOpening(db, end);
  const profit =
    all.pl.profit +
    assets.stock +
    assets.owed -
    payables -
    // Worn, and once sold or written off the book value left too (cost − book = all of it):
    // the money it brought is income in the cash P&L, so equity moves by the gain or loss.
    worn.reduce((a, d) => a + d.cost - d.book, 0);
  const totalAssets = Object.values(assets).reduce((a, x) => a + x, 0);
  const equity = opening + all.invested - all.withdrawn + profit;
  return {
    end,
    assets,
    stockComplete: stock.complete,
    stockMissing: stock.missing,
    totalAssets,
    payables,
    opening,
    invested: all.invested,
    profit,
    withdrawn: all.withdrawn,
    equity,
    ...checkBalance(totalAssets, payables, equity),
  };
}

/** A step's effect on the cash: green when it adds, red when it takes; no sign. */
const effect = (x: number) => (x < 0 ? flowBaht(-x, "out") : flowBaht(x, "in"));

/** A button to the Owner's page (or Accounting's section) where the figure's notes are. */
function GoTo({
  ws,
  tab,
  section,
  children,
}: {
  ws: Workspace;
  tab: Tab;
  section?: string;
  children: ReactNode;
}) {
  return (
    <Button
      variant="text"
      onClick={() => {
        ws.setTab(tab);
        if (section) ws.setAccountingSection(section);
      }}
    >
      {children}
    </Button>
  );
}

const costedOnly = "เฉพาะรายการที่มีต้นทุน";

/** 「กำไร → เงินสด」: `financeBridge` as a waterfall, a row per step with its bar from the cash
 *  before it to the cash after it; the totals are bars from zero. */
export function ProfitToCash({
  ws,
  db,
  period,
  today,
}: {
  ws: Workspace;
  db: Database;
  period: string;
  today: string;
}) {
  const b = financeBridge(db, period, today);
  const names: Record<keyof typeof b.steps, string> = {
    profit: "กำไรขาดทุนตามเงินรับจ่าย",
    assets: "ซื้ออุปกรณ์",
    invested: "เงินลงทุน",
    withdrawn: "ถอนทุน",
    opening: "ยอดเงินยกมาที่ตั้งในช่วงนี้",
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
      name:
        Math.abs(b.gap) < 0.005
          ? "ยอดเงินจริงตรงกับที่คำนวณ"
          : b.gap > 0
            ? "ยอดเงินจริงสูงกว่าที่คำนวณ"
            : "ยอดเงินจริงต่ำกว่าที่คำนวณ",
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
      title="เงินสดทั้งบริษัท: กำไร → เงินสด"
      note={`เงินสดทั้งบริษัท ทุกโปรเจกต์และส่วนกลาง ถึง ${dateLabel(b.end)}`}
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
      <div className="flex flex-wrap items-center gap-3 px-5 py-3">
        <Caption className="min-w-0 flex-1">
          เงินสดปลายงวด = เงินสดต้นงวด + กำไรขาดทุนตามเงินรับจ่าย
          (รายรับที่ได้รับ − รายจ่ายที่จ่าย รวมของเข้าสต๊อก) − ซื้ออุปกรณ์ +
          เงินลงทุน − ถอนทุน + ยอดเงินยกมาที่ตั้งในช่วงนี้ ·
          ทุกแถวมาจากสมุดบัญชีหน้า Accounting · ส่วนต่าง = เงินสดจริง −
          เงินสดตามสูตร
        </Caption>
        <GoTo ws={ws} tab="accounting">
          ตรวจที่มาของยอด
        </GoTo>
      </div>
    </FigureCard>
  );
}

/** 「งบดุล」: `balanceSheet` as rows, and the check: green 「กระทบยอดผ่าน」 or red with the gap
 *  and the places to check (ยอดยกมา, ค้างผู้ขาย, ทุน). */
export function BalanceSheet({
  ws,
  db,
  period,
  today,
}: {
  ws: Workspace;
  db: Database;
  period: string;
  today: string;
}) {
  const s = balanceSheet(db, period, today);
  const line = (name: ReactNode, value: ReactNode, strong = false) => (
    <tr key={String(name)} className={strong ? "font-semibold" : undefined}>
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
            งบยังไม่สมดุล ต่างกัน {baht(Math.abs(s.gap))}
          </Badge>
        )
      }
    >
      <FigureTable aria-label="งบดุล">
        <tbody>
          {head(`สินทรัพย์ ณ ${dateLabel(s.end)} (ทั้งบริษัท)`)}
          {line("เงินสด", balanceBaht(s.assets.cash))}
          {line(
            s.stockComplete ? "Stock" : `Stock (${costedOnly})`,
            balanceBaht(s.assets.stock),
          )}
          {line("เงินค้างรับ", balanceBaht(s.assets.owed))}
          {line("อุปกรณ์ (หลังหักค่าเสื่อม)", balanceBaht(s.assets.equipment))}
          {line("รวมสินทรัพย์", balanceBaht(s.totalAssets), true)}
        </tbody>
        <tbody>
          {head("หนี้สิน")}
          {line("ค้างผู้ขาย", balanceBaht(s.payables))}
          {line("รวมหนี้สิน", balanceBaht(s.payables), true)}
        </tbody>
        <tbody>
          {head("ทุน")}
          {line("ทุนยกมา (ยอดเงินยกมา ยังไม่ยืนยัน)", balanceBaht(s.opening))}
          {line("เงินลงทุนสะสม", balanceBaht(s.invested))}
          {line("ถอนทุนสะสม", flowBaht(s.withdrawn, "out"))}
          {line("กำไรสะสม", balanceBaht(s.profit))}
          {line("รวมทุน", balanceBaht(s.equity), true)}
          {line("รวมหนี้สินและทุน", balanceBaht(s.payables + s.equity), true)}
        </tbody>
      </FigureTable>
      {!s.stockComplete && (
        <Caption className="block px-5 pt-3 text-warning">
          Stock {costedOnly} · ยังไม่มีต้นทุน: {s.stockMissing.join(", ")}
        </Caption>
      )}
      {!s.balanced && (
        <div className="flex flex-wrap items-center gap-2 px-5 pt-3">
          <Caption>ตรวจหลักฐานก่อน ระบบไม่ลงรายการชดเชยให้เอง:</Caption>
          <GoTo ws={ws} tab="settings">
            ยอดเงินยกมา
          </GoTo>
          <GoTo ws={ws} tab="accounting" section="payables">
            ค้างผู้ขาย
          </GoTo>
          <GoTo ws={ws} tab="investment">
            ทุน
          </GoTo>
        </div>
      )}
      <Caption className="block px-5 py-3">
        สินทรัพย์ = เงินสด + Stock + เงินค้างรับ + อุปกรณ์หลังหักค่าเสื่อม ·
        หนี้สิน = ยอดค้างจ่ายผู้ขาย · ทุน = ทุนยกมา + เงินลงทุนสะสม − ถอนทุนสะสม
        + กำไรสะสม · กำไรสะสม = กำไรขาดทุนตามเงินรับจ่ายตั้งแต่บันทึกแรก + Stock
        ที่ยังอยู่ + เงินค้างรับ − ค้างผู้ขาย − ค่าเสื่อมสะสม −
        มูลค่าตามบัญชีของสินทรัพย์ที่ขาย / ตัดแล้ว · สองฝั่งต่างกันไม่เกิน ฿1
        ถือว่ากระทบยอดผ่าน
      </Caption>
    </FigureCard>
  );
}
