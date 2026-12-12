"use client";

import { useState } from "react";
import { Panel } from "@/components/atoms/Panel";
import { Select } from "@/components/atoms/Select";
import { td, th } from "@/components/organisms/shared/tableCell";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { baht } from "@/lib/format";
import { Caption } from "@/components/atoms/Text";
import { MissingMark } from "@/components/atoms/MissingMark";
import {
  assetDepreciation,
  ledgerChoices,
  monthPl,
  noBranch,
  shopProject,
  type Database,
} from "@/lib/store";
import { cn } from "@/lib/utils";
import { costBreakdown } from "./CostBreakdownPage";
import { fixedMonths, fixedOver } from "./FeasibilityPage";
import { FigureCard, FigureTable, Num, PlTable, share } from "./PlTable";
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

/** The card of `branchPl`, under the cash P&L. */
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
          {pl.rows.map((r) => line(r.branch || noBranch, r))}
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
        Settings ไม่ใช่เงินจ่ายจริงแบบตารางด้านบน · กำไรส่วนเกินสาขา =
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

/** 「กำไรขาดทุน」: the P&L of a month or a year (`PlTable`), of the whole shop or one project,
 *  and (for the whole shop) each project's line. No cash card: the app keeps no cash apart. */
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
      <PlTable db={db} month={key} full project={scope} />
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
                const pl = monthPl(db, key, name);
                return (
                  <tr key={name}>
                    <td className={td}>{name}</td>
                    <Num>{flowBaht(pl.sales, "in")}</Num>
                    <Num>{balanceBaht(pl.income - pl.gp)}</Num>
                    <Num tone="out">{baht(-pl.opex)}</Num>
                    <Num>{balanceBaht(pl.profit)}</Num>
                    <Num>{share(pl.profit, pl.sales) || "—"}</Num>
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
