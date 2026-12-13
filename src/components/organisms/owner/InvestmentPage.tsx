"use client";

import { useState } from "react";
import { Badge } from "@/components/atoms/Badge";
import { Button } from "@/components/atoms/Button";
import { Panel } from "@/components/atoms/Panel";
import { Stat } from "@/components/atoms/Stat";
import { Caption } from "@/components/atoms/Text";
import { DayCard } from "@/components/molecules/DayCard";
import { EmptyState } from "@/components/molecules/EmptyState";
import { td, th } from "@/components/organisms/shared/tableCell";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { baht, dateLabel } from "@/lib/format";
import {
  capitalSummary,
  investCategories,
  investmentSummary,
  ledgerPurposes,
  projectName,
  type InvestCategory,
} from "@/lib/store";
import { cn } from "@/lib/utils";
import { BudgetDialog } from "./BudgetDialog";
import { balanceBaht, flowBaht } from "./MoneySummary";
import { FigureCard, FigureTable, Num, percent } from "./PlTable";
import { Bars, usePeriod } from "./overviewParts";

type Project = ReturnType<typeof investmentSummary>["byProject"][number];

/** Each project's spend against its budget (the mockup's 「แต่ละโปรเจกต์ใช้ไปเท่าไหร่」): the grey
 *  track is the budget, the bar what was spent, red with 「เกินงบ」 past it. Scaled to the
 *  biggest budget or spend. */
function BudgetBars({ rows }: { rows: Project[] }) {
  const max = Math.max(1, ...rows.map((r) => Math.max(r.budget, r.spent)));
  return (
    <div className="grid gap-3.5 px-5 py-4 max-md:px-4">
      {rows.map((r) => {
        const track = Math.max(r.budget, r.spent);
        return (
          <div key={r.key}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-body-sm">
              <span>{r.name}</span>
              <span className="font-semibold whitespace-nowrap">
                {flowBaht(r.spent, "out")}{" "}
                <Caption as="span">/ {baht(r.budget)}</Caption>
                {r.over && (
                  <Badge tone="danger" className="ml-2">
                    เกินงบ {baht(r.spent - r.budget)}
                  </Badge>
                )}
                {r.unbudgeted && (
                  <Badge tone="warning" className="ml-2">
                    ยังไม่ตั้งงบ
                  </Badge>
                )}
              </span>
            </div>
            <div
              className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-surface-sunken"
              style={{ width: `${(track / max) * 100}%` }}
            >
              <div
                className={cn(
                  "h-full rounded-full",
                  r.over ? "bg-danger" : "bg-text-secondary",
                )}
                style={{ width: `${track ? (r.spent / track) * 100 : 0}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Investment (Owner, the mockup's 「เงินลงทุนเข้ามาเท่าไหร่ ลงไปที่โปรเจกต์ไหน ใช้กับอะไร」): the
 *  capital in up to the end of the period picked, what is allocated to the company and each
 *  project (`investBudgets`), what was spent from it (expenses tagged `investCategory`) by
 *  project and by category, and what is left. Over budget is warned, never refused. The lists
 *  are the period's: spends, and capital in and taken out (ถอนทุน, kept from before). */
export function InvestmentPage({ ws }: { ws: Workspace }) {
  const { db, today } = ws;
  const { key, period, control } = usePeriod(db, today);
  const s = investmentSummary(db, key);
  const c = capitalSummary(db, key);
  const rounds = capitalSummary(db, "").rows.filter(
    (r) => r.direction === "in" && r.date <= `${key}~`,
  ).length;
  const spends = s.rows.filter((r) => r.date >= key);
  const [editing, setEditing] = useState<Project | null>(null);
  const projectOf = (r: (typeof s.rows)[number]) =>
    r.purpose === "project" && r.project
      ? projectName(db.config, r.project)
      : ledgerPurposes.company;
  return (
    <div className="flex flex-col gap-4">
      {control}

      <Panel aria-label="สรุปเงินลงทุน">
        <div className="grid auto-rows-fr grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
          <Stat
            label="เงินลงทุนเข้าบริษัท"
            value={flowBaht(s.capitalIn, "in")}
            note={`${rounds} รอบ · ถอนทุน ${baht(s.withdrawn)}`}
          />
          <Stat
            label="จัดสรรให้โปรเจกต์แล้ว"
            value={balanceBaht(s.allocated)}
            note={<>ยังไม่จัดสรร {balanceBaht(s.unallocated)}</>}
          />
          <Stat
            label="ใช้ไปแล้ว"
            value={flowBaht(s.spent, "out")}
            note={
              s.capital > 0
                ? `${percent((s.spent / s.capital) * 100)} ของเงินลงทุน`
                : "ยังไม่มีเงินลงทุน"
            }
          />
          <Stat
            label="เงินลงทุนคงเหลือ"
            value={balanceBaht(s.left)}
            note="ยังไม่ได้ใช้ · ถึงสิ้นช่วงนี้"
          />
        </div>
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <FigureCard
          title="แต่ละโปรเจกต์ใช้ไปเท่าไหร่"
          note="แท่ง = ใช้ไป · พื้นเทา = งบ"
        >
          <BudgetBars rows={s.byProject} />
        </FigureCard>
        <FigureCard title="ใช้ไปกับอะไร" note="ถึงสิ้นช่วงนี้">
          {s.spent ? (
            <Bars
              way="out"
              total={s.spent}
              rows={s.byCategory
                .filter((r) => r.amount)
                .map((r) => ({ name: r.label, value: r.amount }))}
            />
          ) : (
            <EmptyState compact text="ยังไม่มีรายจ่ายที่ใช้เงินลงทุน" />
          )}
        </FigureCard>
      </div>

      <FigureCard title="งบแต่ละโปรเจกต์" note="ถึงสิ้นช่วงนี้">
        <FigureTable aria-label="งบแต่ละโปรเจกต์">
          <thead>
            <tr>
              <th className={th}>โปรเจกต์</th>
              <th className={cn(th, "text-right")}>งบที่จัดสรร</th>
              <th className={cn(th, "text-right")}>ใช้ไป</th>
              <th className={cn(th, "text-right")}>คงเหลือ</th>
              <th className={th}>ใช้มากที่สุด</th>
              <th className={th} />
            </tr>
          </thead>
          <tbody>
            {s.byProject.map((r) => (
              <tr key={r.key}>
                <td className={td}>{r.name}</td>
                <Num>{balanceBaht(r.budget)}</Num>
                <Num>{flowBaht(r.spent, "out")}</Num>
                <Num>{balanceBaht(r.left)}</Num>
                <td className={td}>
                  {r.topCats.length ? (
                    r.topCats.map((t) => (
                      <Caption key={t.category} className="block">
                        {t.label} {baht(t.amount)}
                      </Caption>
                    ))
                  ) : (
                    <Caption>—</Caption>
                  )}
                </td>
                <td className={cn(td, "text-right")}>
                  <Button size="sm" onClick={() => setEditing(r)}>
                    แก้งบ
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </FigureTable>
      </FigureCard>

      <DayCard
        aria-label="รายการใช้เงินลงทุน"
        title="รายการใช้เงินลงทุน"
        aside={
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              tone="success"
              onClick={() =>
                ws.jot({ kind: "income", values: { incomeType: "capital" } })
              }
            >
              + เงินลงทุนเข้า
            </Button>
            <Button
              size="sm"
              variant="primary"
              onClick={() =>
                ws.jot({ kind: "expense", values: { investCategory: "equip" } })
              }
            >
              + บันทึกการใช้เงินลงทุน
            </Button>
          </div>
        }
      >
        {spends.length ? (
          <FigureTable aria-label="รายการใช้เงินลงทุน">
            <thead>
              <tr>
                <th className={th}>วันที่</th>
                <th className={th}>โปรเจกต์</th>
                <th className={th}>หมวด</th>
                <th className={th}>รายการ</th>
                <th className={cn(th, "text-right")}>จำนวนเงิน</th>
                <th className={th} />
              </tr>
            </thead>
            <tbody>
              {spends.map((r) => (
                <tr key={r.id} data-entry={r.entry?.id ?? r.id}>
                  <td className={cn(td, "whitespace-nowrap")}>
                    {dateLabel(r.date)}
                  </td>
                  <td className={td}>{projectOf(r)}</td>
                  <td className={td}>
                    <Badge>
                      {
                        investCategories[
                          r.entry!.values.investCategory as InvestCategory
                        ]
                      }
                    </Badge>
                  </td>
                  <td className={td}>{r.item || r.itemType}</td>
                  <Num>{flowBaht(r.paid ?? 0, "out")}</Num>
                  <td className={cn(td, "text-right")}>
                    {r.entry && (
                      <Button
                        size="sm"
                        variant="text"
                        onClick={() => ws.edit(r.entry!.id)}
                      >
                        แก้ไข
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </FigureTable>
        ) : (
          <EmptyState
            compact
            text="ยังไม่มีการใช้เงินลงทุนในช่วงนี้ กด「+ บันทึกการใช้เงินลงทุน」หรือติ๊ก「ใช้เงินลงทุน (หมวด)」ในรายจ่ายที่หน้าบัญชี"
          />
        )}
      </DayCard>

      <FigureCard title="เงินลงทุนเข้าและถอนทุน" note={period.range}>
        {c.rows.length ? (
          <FigureTable aria-label="เงินลงทุนเข้าและถอนทุน">
            <thead>
              <tr>
                <th className={th}>วันที่</th>
                <th className={th}>ประเภท</th>
                <th className={th}>รายละเอียด</th>
                <th className={cn(th, "text-right")}>จำนวนเงิน</th>
              </tr>
            </thead>
            <tbody>
              {c.rows.map((r) => (
                <tr key={r.id} data-entry={r.id}>
                  <td className={cn(td, "whitespace-nowrap")}>
                    {dateLabel(r.date)}
                  </td>
                  <td className={cn(td, "whitespace-nowrap")}>{r.itemType}</td>
                  <td className={td}>
                    {[r.item, r.detail, r.entry?.values.note]
                      .filter(Boolean)
                      .join(" · ") || "—"}
                  </td>
                  <Num>{flowBaht(r.paid ?? 0, r.direction)}</Num>
                </tr>
              ))}
            </tbody>
          </FigureTable>
        ) : (
          <EmptyState
            compact
            text="ยังไม่มีเงินลงทุนหรือถอนทุนในช่วงนี้ กด「+ เงินลงทุนเข้า」หรือจดรายจ่ายประเภท ถอนทุน ที่หน้าบัญชี"
          />
        )}
      </FigureCard>

      <Caption className="block">
        เงินลงทุน = เงินที่ใส่เพื่อเริ่มโปรเจกต์ (ตกแต่ง อุปกรณ์ มัดจำ
        สต๊อกตั้งต้น) ไม่ใช่ค่าใช้จ่ายรายเดือน ·
        รายจ่ายที่ติดหมวดเงินลงทุนยังนับในกำไรขาดทุนตามประเภทของมัน ·
        ใช้เกินงบบันทึกได้ แต่ขึ้นเตือน
      </Caption>

      {editing && (
        <BudgetDialog
          ws={ws}
          budgetKey={editing.key}
          name={editing.name}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}
