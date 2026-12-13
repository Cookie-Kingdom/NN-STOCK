"use client";

import { useState } from "react";
import { Panel } from "@/components/atoms/Panel";
import { Select } from "@/components/atoms/Select";
import { td, th } from "@/components/organisms/shared/tableCell";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { baht } from "@/lib/format";
import { periodName, shiftKey } from "@/lib/period";
import { Caption } from "@/components/atoms/Text";
import { MissingMark } from "@/components/atoms/MissingMark";
import {
  legacySale,
  saleTotal,
  assetDepreciation,
  capexCategory,
  capitalOutType,
  cashBetween,
  entries,
  expensesPaid,
  inflows,
  labourType,
  ledgerChoices,
  noBranch,
  outflows,
  payCategories,
  payrollCategory,
  placeName,
  salesChannels,
  saleLines,
  scopePoints,
  shopProject,
  wasteValue,
  type Database,
} from "@/lib/store";
import { cn } from "@/lib/utils";
import { costBreakdown } from "./CostBreakdownPage";
import { fixedMonths, fixedOver } from "./FeasibilityPage";
import { FigureCard, FigureTable, Num, share } from "./PlTable";
import { balanceBaht, flowBaht } from "./MoneySummary";
import { usePeriod } from "./overviewParts";

const company = "";

/** 「กำไรแยกสาขา」 over `key` (`YYYY-MM` or `YYYY`): each branch's row of `costBreakdown` (sales
 *  after GP and the recipe cost of what it sold, 「ยอดเดิม」 and money with no pieces left out)
 *  less its own fixed costs of Settings × the months (`fixedOver`, `fixedMonths`); then the
 *  branches' total less the ส่วนกลาง fixed costs and the assets' depreciation of the period
 *  (`assetDepreciation`), neither split to a branch, = `net`. A row's `pending` (from
 *  `costBreakdown`: it sold pieces with no money typed) makes `totals.pending` and `pending`:
 *  its figures are kept as numbers, but they are no loss to show (handoff UX-18). */
export function branchPl(db: Database, key: string, today: string) {
  const months = fixedMonths(key, today);
  const rows = costBreakdown(db, key).branches.map((b) => {
    // A sale with no branch ("") carries no fixed cost: "" in the list is ส่วนกลาง.
    const fixed = b.branch
      ? fixedOver(db, months, (branch) => branch === b.branch)
      : 0;
    return { ...b, fixed, profit: b.contribution - fixed };
  });
  const sum = (pick: (r: (typeof rows)[number]) => number) =>
    rows.reduce((a, r) => a + pick(r), 0);
  const total = sum((r) => r.profit);
  const central = fixedOver(db, months, (branch) => branch === "");
  const depreciation = assetDepreciation(db, key, today).reduce(
    (a, d) => a + d.period,
    0,
  );
  return {
    rows,
    totals: {
      net: sum((r) => r.net),
      unpieced: sum((r) => r.unpieced),
      cost: sum((r) => r.cost),
      fixed: sum((r) => r.fixed),
      profit: total,
      pending: rows.some((r) => r.pending),
    },
    central,
    depreciation,
    net: total - central - depreciation,
    pending: rows.some((r) => r.pending),
  };
}

/** Bought for stock or kept, never an operating expense of the statement: the meat, its
 *  smoking, packaging and ingredients are in the cost of what was sold (`costBreakdown`), an
 *  asset is in its depreciation, and ถอนทุน is no expense at all. */
const stockCategories = new Set([
  "meat",
  "smoke",
  "packaging",
  "ingredient",
  capexCategory,
  capitalOutType,
]);
/** The pay categories of wages: Settings' ค่าแรง and an expense note's ประเภท ค่าแรง. */
const wageCategories = new Set([payrollCategory, labourType]);

/** 「งบกำไรขาดทุน」 (Accounting 2026-12-12, the mockup's statement) over `key` (`YYYY-MM` or
 *  `YYYY`), of the whole company or one `project`. Revenue on the day sold: the points'
 *  `sale` notes per channel before GP (`saleLines`; of the project's points when given; a
 *  sales `income` is the money for them, never revenue again, 2026-12-13); less the channels'
 *  GP and the recipe cost of the pieces sold (`costBreakdown`) = `grossProfit`. Other income (no capital) adds. The
 *  expenses on the day jotted or paid: each pay category of the money out (`outflows`, the
 *  shop project's) and of the `expense` notes, but stock bought (`stockCategories`) and wages
 *  apart (`wages`); the assets' depreciation and the book value of those sold or written off
 *  in the period (`writtenOff`, `assetDepreciation`: what a sale brought is income once its
 *  `income` note is jotted, so it counts once, and the gain or loss is the two together, as
 *  the balance sheet reads it); the stock written off as Waste (`wasteValue`, the shop's). `net` =
 *  grossProfit + otherIncome − expenses. `pending`: a branch sold pieces with no money typed;
 *  `unpieced`: money of no pieces (`costBreakdown`), outside the revenue. */
export function plStatement(
  db: Database,
  key: string,
  today: string,
  project?: string,
) {
  const to = `${key}~`;
  const within = (date: string) => date >= key && date <= to;
  const shops = project === undefined || project === shopProject;
  // The points' sales (saleLines, 2026-12-13): every project's, or the one given.
  const ids = scopePoints(db.config, project === undefined ? {} : { project });
  // Money of no channel counts as revenue too, as saleMoney counts it: the old books' (already
  // after GP) and a total jotted beyond the channels.
  const channelName = new Map([
    ...salesChannels(db.config).map((c): [string, string] => [c.key, c.name]),
    [legacySale.key, legacySale.name],
    [saleTotal.key, saleTotal.name],
  ]);
  const channels: Record<string, number> = {};
  let gp = 0;
  for (const sale of entries(db, "sale"))
    if (within(sale.date) && (!ids || ids.includes(sale.branch)))
      for (const l of saleLines(db.config, sale)) {
        const name = channelName.get(l.channel);
        if (!name || !l.gross) continue;
        channels[name] = (channels[name] ?? 0) + l.gross;
        gp += l.gp;
      }
  let otherIncome = 0;
  for (const i of inflows(db))
    if (
      within(i.date) &&
      i.type !== "capital" &&
      (project === undefined ||
        (i.purpose === "project" && i.project === project))
    ) {
      // A sales receipt is money for sales the points already jotted.
      if (i.type !== "sales") otherIncome += i.amount;
    }
  const sales = Object.values(channels).reduce((a, x) => a + x, 0);
  const sold = costBreakdown(db, key).branches.filter(
    (b) => !ids || ids.includes(b.branch),
  );
  const cogs = sold.reduce((a, b) => a + b.cost, 0);
  const grossProfit = sales - gp - cogs;
  const names = new Map(payCategories(db.config).map((c) => [c.id, c.name]));
  const opex: Record<string, number> = {};
  let wages = 0;
  for (const o of [
    ...(shops ? outflows(db) : []),
    ...expensesPaid(db, project),
  ])
    if (within(o.date) && !stockCategories.has(o.category)) {
      if (wageCategories.has(o.category)) wages += o.amount;
      else {
        const name = names.get(o.category) ?? o.category;
        opex[name] = (opex[name] ?? 0) + o.amount;
      }
    }
  const worn = assetDepreciation(db, key, today).filter(
    (d) =>
      project === undefined ||
      (d.row.purpose === "project" && d.row.project === project),
  );
  const depreciation = worn.reduce((a, d) => a + d.period, 0);
  // What a disposal brought − its gain = the book value it had then.
  const writtenOff = worn.reduce(
    (a, d) =>
      a +
      (d.terms.disposedOn && within(d.terms.disposedOn)
        ? (d.terms.disposedFor ?? 0) - d.disposal
        : 0),
    0,
  );
  const waste = shops ? wasteValue(db, key) : { value: 0, missing: [] };
  const expenses =
    Object.values(opex).reduce((a, x) => a + x, 0) +
    wages +
    depreciation +
    waste.value +
    writtenOff;
  return {
    channels,
    sales,
    gp,
    cogs,
    grossProfit,
    otherIncome,
    opex,
    wages,
    depreciation,
    writtenOff,
    waste: waste.value,
    wasteMissing: waste.missing,
    expenses,
    net: grossProfit + otherIncome - expenses,
    pending: sold.some((b) => b.pending),
    unpieced: sold.reduce((a, b) => a + b.unpieced, 0),
  };
}

/** A statement figure: green in, red out (a deduction is negative), a dash for nothing; the
 *  profit lines blue at or above zero. */
const Money = ({ x, net = false }: { x: number; net?: boolean }) => (
  <Num tone={x > 0 ? (net ? "net" : "in") : x < 0 ? "out" : undefined}>
    {Math.abs(x) >= 0.005 ? baht(x) : "—"}
  </Num>
);

/** The statement of `plStatement` for `key` and the period before it, each line also as a
 *  share of this period's sales (hidden on a phone). */
function Statement({
  db,
  month,
  today,
  project,
}: {
  db: Database;
  month: string;
  today: string;
  project?: string;
}) {
  const [a, b] = [month, shiftKey(month, -1)].map((m) =>
    plStatement(db, m, today, project),
  );
  const keys = (pick: (s: typeof a) => Record<string, number>) => [
    ...new Set([...Object.keys(pick(a)), ...Object.keys(pick(b))]),
  ];
  const line = (
    name: string,
    x: number,
    y: number,
    kind?: "indent" | "strong" | "net",
  ) => (
    <tr
      key={name}
      className={cn(
        (kind === "strong" || kind === "net") && "font-semibold",
        kind === "net" && "bg-surface-sunken",
      )}
    >
      <td className={cn(td, kind === "indent" && "text-text-secondary")}>
        {/* The table's own cell padding wins over a td's: the indent is the text's. */}
        <span className={cn(kind === "indent" && "pl-5")}>{name}</span>
      </td>
      <Money x={x} net={kind === "strong" || kind === "net"} />
      <Num className="max-md:hidden">
        {Math.abs(x) >= 0.005 && a.sales
          ? `${x < 0 ? "−" : ""}${share(Math.abs(x), a.sales)}`
          : "—"}
      </Num>
      <Money x={y} net={kind === "strong" || kind === "net"} />
    </tr>
  );
  const heading = (name: string) => (
    <tr key={name}>
      <th
        scope="rowgroup"
        colSpan={4}
        className={cn(
          td,
          "bg-surface-head py-2 text-left text-caption font-semibold text-text-secondary",
        )}
      >
        {name}
      </th>
    </tr>
  );
  const either = (pick: (s: typeof a) => number) =>
    Math.abs(pick(a)) >= 0.005 || Math.abs(pick(b)) >= 0.005;
  return (
    <FigureCard
      title="งบกำไรขาดทุน"
      note="รายได้นับวันที่ขาย ค่าใช้จ่ายนับวันที่จด เป็นตัวเลขสำหรับบริหาร ไม่ใช่งบสำหรับยื่นภาษี"
    >
      <FigureTable aria-label="งบกำไรขาดทุน">
        <thead>
          <tr>
            <th className={th}>รายการ</th>
            <th className={cn(th, "text-right")}>{periodName(month)}</th>
            <th className={cn(th, "text-right max-md:hidden")}>% ยอดขาย</th>
            <th className={cn(th, "text-right")}>
              {periodName(shiftKey(month, -1))}
            </th>
          </tr>
        </thead>
        <tbody>
          {line("ยอดขาย", a.sales, b.sales, "strong")}
          {keys((s) => s.channels).map((name) =>
            line(name, a.channels[name] ?? 0, b.channels[name] ?? 0, "indent"),
          )}
          {line("หัก GP / ส่วนแบ่งช่องทาง", -a.gp, -b.gp)}
          {line("หัก ต้นทุนขาย (วัตถุดิบตามสูตร)", -a.cogs, -b.cogs)}
          {line("กำไรขั้นต้น", a.grossProfit, b.grossProfit, "strong")}
          {either((s) => s.otherIncome) &&
            line("รายได้อื่น", a.otherIncome, b.otherIncome)}
          {heading("ค่าใช้จ่ายดำเนินงาน")}
          {keys((s) => s.opex).map((name) =>
            line(name, -(a.opex[name] ?? 0), -(b.opex[name] ?? 0), "indent"),
          )}
          {line("ค่าแรงพนักงาน", -a.wages, -b.wages, "indent")}
          {line(
            "ค่าเสื่อมราคาอุปกรณ์และการปรับปรุงร้าน",
            -a.depreciation,
            -b.depreciation,
            "indent",
          )}
          {either((s) => s.writtenOff) &&
            line(
              "มูลค่าตามบัญชีของสินทรัพย์ที่ขาย / ตัด (เงินที่ขายได้อยู่ในรายได้อื่น)",
              -a.writtenOff,
              -b.writtenOff,
              "indent",
            )}
          {either((s) => s.waste) &&
            line("Waste", -a.waste, -b.waste, "indent")}
          {line("รวมค่าใช้จ่าย", -a.expenses, -b.expenses)}
          {line("กำไร (ขาดทุน) สุทธิ", a.net, b.net, "net")}
        </tbody>
      </FigureTable>
      <Caption className="block px-5 py-3">
        ยอดขายตามที่สาขาจด ก่อนหัก GP · ต้นทุนขาย = สูตร × ต้นทุนเฉลี่ย ณ ตอนนี้
        · ซื้อวัตถุดิบ บรรจุภัณฑ์ เนื้อ และค่ารม ไม่นับเป็นค่าใช้จ่าย
        เพราะอยู่ในต้นทุนขายแล้ว ·
        ซื้อสินทรัพย์นับเป็นค่าเสื่อมราคาตามแท็บสินทรัพย์ · Waste = จำนวนที่จด ×
        ต้นทุนเฉลี่ย ณ ตอนนี้
        {a.pending && (
          <span className="block text-warning">
            รอยอดเงิน: สาขาที่ขายแล้วแต่ยังไม่จดเงิน ยอดขายยังไม่ครบ
          </span>
        )}
        {Math.abs(a.unpieced) >= 0.005 && (
          <span className="block">
            ยอดเดิมและเงินที่ไม่ระบุช่องทาง {baht(a.unpieced)} ไม่นับในงบนี้
          </span>
        )}
        {a.wasteMissing.length > 0 && (
          <span className="block text-warning">
            Waste ยังไม่รวม {a.wasteMissing.join(", ")} (ยังไม่มีต้นทุน)
          </span>
        )}
      </Caption>
    </FigureCard>
  );
}

/** 「เงินสดเข้าออกจริง」 of the same period (`cashBetween`), beside the statement: why profit is
 *  not cash. The whole company only: the money out of a payment is the shop's. */
function CashCard({ db, month }: { db: Database; month: string }) {
  const cash = cashBetween(db, month, `${month}~`);
  return (
    <FigureCard title="เงินสดเข้าออกจริง (ช่วงเดียวกัน)">
      <FigureTable aria-label="เงินสดเข้าออกจริง">
        <tbody>
          <tr>
            <td className={td}>เงินเข้า</td>
            <Num>{flowBaht(cash.received, "in")}</Num>
          </tr>
          <tr>
            <td className={td}>เงินออก</td>
            <Num>{flowBaht(cash.paid, "out")}</Num>
          </tr>
        </tbody>
      </FigureTable>
      <Caption className="block px-5 py-3">
        กำไรกับเงินสดไม่เท่ากัน เพราะช่องทางขายยังโอนไม่ครบ
        เงินซื้อของเข้าสต็อกและสินทรัพย์จ่ายออกไปแล้วแต่ยังไม่เป็นค่าใช้จ่าย
        และค่าเสื่อมไม่ใช่เงินที่จ่ายออกจริง
      </Caption>
    </FigureCard>
  );
}

/** The card of `branchPl`, under the statement. */
function BranchPl({
  db,
  month,
  today,
}: {
  db: Database;
  month: string;
  today: string;
}) {
  const pl = branchPl(db, month, today);
  const unpieced = pl.rows.some((r) => Math.abs(r.unpieced) >= 0.005);
  const out = (x: number) => flowBaht(x, "out");
  const wait = <MissingMark>รอยอดเงิน</MissingMark>;
  const line = (
    name: string,
    r: {
      net: number;
      unpieced: number;
      cost: number;
      fixed: number;
      profit: number;
      pending: boolean;
    },
    strong = false,
  ) => (
    <tr key={name} className={strong ? "font-semibold" : undefined}>
      <td className={td}>{name}</td>
      <Num>{r.pending && !r.net ? wait : flowBaht(r.net, "in")}</Num>
      {unpieced && <Num>{flowBaht(r.unpieced, "in")}</Num>}
      <Num>{out(r.cost)}</Num>
      <Num>{out(r.fixed)}</Num>
      <Num>{r.pending ? wait : balanceBaht(r.profit)}</Num>
    </tr>
  );
  const span = unpieced ? 5 : 4;
  return (
    <FigureCard title="กำไรแยกสาขา">
      <FigureTable aria-label="กำไรแยกสาขา">
        <thead>
          <tr>
            <th className={th}>สาขา</th>
            {[
              "ยอดขายหลังหัก GP",
              ...(unpieced ? ["ยอดขายที่ไม่มีจำนวนชิ้น (ไม่นับ)"] : []),
              "ต้นทุนของที่ขาย",
              "ค่าใช้จ่ายคงที่ของสาขา",
              "กำไรส่วนเกินสาขา",
            ].map((name) => (
              <th key={name} className={cn(th, "text-right")}>
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {pl.rows.map((r) =>
            line(r.branch ? placeName(db.config, r.branch) : noBranch, r),
          )}
          {line("รวมทุกสาขา", pl.totals, true)}
          <tr>
            <td className={td}>ค่าใช้จ่ายคงที่ส่วนกลาง</td>
            <td className={td} colSpan={span - 1} />
            <Num>{out(pl.central)}</Num>
          </tr>
          <tr>
            <td className={td}>ค่าเสื่อมราคา</td>
            <td className={td} colSpan={span - 1} />
            <Num>{out(pl.depreciation)}</Num>
          </tr>
          <tr className="font-semibold">
            <td className={td}>กำไรสุทธิ</td>
            <td className={td} colSpan={span - 1} />
            <Num>{pl.pending ? wait : balanceBaht(pl.net)}</Num>
          </tr>
        </tbody>
      </FigureTable>
      <Caption className="block px-5 py-3">
        คิดจากต้นทุนตามสูตร (moving average ณ ตอนนี้) และค่าใช้จ่ายคงที่ในหน้า
        ตั้งค่า ไม่ใช่ค่าใช้จ่ายที่จดแบบงบกำไรขาดทุนด้านบน · กำไรส่วนเกินสาขา =
        ยอดขายหลังหัก GP − ต้นทุนของที่ขาย − ค่าใช้จ่ายคงที่ของสาขา · กำไรสุทธิ
        = รวมทุกสาขา − ส่วนกลาง − ค่าเสื่อมราคา (ไม่แบ่งให้สาขา) ·
        ค่าเสื่อมราคาตามอายุการใช้งานที่ตั้งในแท็บสินทรัพย์ · ค่าใช้จ่ายคงที่ =
        ยอดต่อเดือน × จำนวนเดือนของช่วงนี้ ทุกเดือนใช้รายการตามที่ตั้งไว้ตอนนี้
        (รายการไม่มีวันเริ่ม) · ไม่นับบันทึกที่มียอดเดิม
        {pl.pending && (
          <span className="block text-warning">
            รอยอดเงิน: สาขาที่ขายแล้วแต่ยังไม่จดเงิน ยังสรุปกำไรไม่ได้
          </span>
        )}
        {unpieced && (
          <span className="block">
            ยอดเดิมและเงินที่ไม่ระบุช่องทางไม่มีจำนวนชิ้น ไม่นับในกำไร
          </span>
        )}
      </Caption>
    </FigureCard>
  );
}

/** 「งบกำไรขาดทุน」: the statement of a month or a year (`plStatement`), of the whole shop or one
 *  project, with the period's real cash beside it (the whole shop), then (the whole shop) the
 *  profit by branch and each project's line. */
export function AccountingPl({ ws }: { ws: Workspace }) {
  const { db, today } = ws;
  const { key, control } = usePeriod(db, today);
  const [project, setProject] = useState(company);
  // Every project a ledger note names, as the expense and income forms offer them.
  const projects = [
    ...new Set([
      ...ledgerChoices(db, "project", [shopProject]),
      ...ledgerChoices(db, "project", [], "income"),
    ]),
  ];
  const scope = project || undefined;
  return (
    <>
      <Panel className="flex flex-wrap items-stretch gap-3">
        {control}
        {/* The Select's wrapper is the flex item: it fills the row on a phone, as the stepper does. */}
        <div className="flex min-w-56 max-md:basis-full [&>*]:flex-1">
          <Select
            variant="filter"
            aria-label="โปรเจกต์"
            className="flex-1"
            value={project}
            onChange={setProject}
            options={[
              { value: company, label: "ทั้งบริษัท" },
              ...projects.map((value) => ({ value, label: value })),
            ]}
          />
        </div>
      </Panel>
      <div className="grid items-start gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Statement db={db} month={key} today={today} project={scope} />
        {!scope && <CashCard db={db} month={key} />}
      </div>
      {!scope && <BranchPl db={db} month={key} today={today} />}
      {!scope && projects.length >= 2 && (
        <FigureCard title="แยกตามโปรเจกต์">
          <FigureTable aria-label="แยกตามโปรเจกต์">
            <thead>
              <tr>
                <th className={th}>โปรเจกต์</th>
                {[
                  "ยอดขาย",
                  "กำไรขั้นต้น",
                  "ค่าใช้จ่าย",
                  "กำไรสุทธิ",
                  "% ยอดขาย",
                ].map((name) => (
                  <th key={name} className={cn(th, "text-right")}>
                    {name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {projects.map((name) => {
                const pl = plStatement(db, key, today, name);
                return (
                  <tr key={name}>
                    <td className={td}>{name}</td>
                    <Num>{flowBaht(pl.sales, "in")}</Num>
                    <Num>{balanceBaht(pl.grossProfit)}</Num>
                    <Num tone="out">{baht(-pl.expenses)}</Num>
                    <Num>{balanceBaht(pl.net)}</Num>
                    <Num>{share(pl.net, pl.sales) || "—"}</Num>
                  </tr>
                );
              })}
            </tbody>
          </FigureTable>
        </FigureCard>
      )}
    </>
  );
}
