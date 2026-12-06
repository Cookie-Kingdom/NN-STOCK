"use client";

import { useState } from "react";
import { Panel } from "@/components/atoms/Panel";
import { Select } from "@/components/atoms/Select";
import { Caption } from "@/components/atoms/Text";
import { ReadRow } from "@/components/atoms/ReadRow";
import { td, th } from "@/components/organisms/shared/tableCell";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { baht } from "@/lib/format";
import { cashBetween, ledgerChoices, monthPl, shopProject } from "@/lib/store";
import { cn } from "@/lib/utils";
import {
  FigureCard,
  FigureTable,
  Num,
  PlTable,
  cardGrid,
  share,
} from "./PlTable";
import { usePeriod } from "./overviewParts";

const company = "";

/** 「กำไรขาดทุน」: the P&L of a month or a year (`PlTable`), of the whole shop or one project,
 *  beside the money that really came in and went out over the same span, how the figures are
 *  counted, and (for the whole shop) each project's line. */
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
  const cash = cashBetween(db, key, `${key}~`, scope);
  return (
    <>
      <Panel className="flex flex-wrap items-center gap-3">
        {control}
        <Select
          aria-label="โปรเจกต์"
          className="min-w-56 max-md:flex-1"
          value={project}
          onChange={setProject}
          options={[
            { value: company, label: "ทั้งบริษัท" },
            ...projects.map((value) => ({ value, label: value })),
          ]}
        />
      </Panel>
      <div className={cardGrid}>
        <PlTable db={db} month={key} full project={scope} />
        <div className="flex flex-col gap-4">
          <FigureCard title="เงินสดเข้าออกจริง (ช่วงเดียวกัน)">
            <div className="px-5 py-1 max-md:px-4">
              <ReadRow
                label="เงินเข้า"
                value={
                  <span className="text-success">{baht(cash.received)}</span>
                }
              />
              <ReadRow
                label="เงินออก"
                value={<span className="text-danger">{baht(cash.paid)}</span>}
              />
            </div>
            <Caption className="px-5 pb-3 max-md:px-4">
              กำไรกับเงินสดไม่เท่ากัน เพราะค่าอุปกรณ์/ลงทุนไม่อยู่ในกำไร
              และเงินที่รอรับหรือรอจ่ายยังไม่นับ
            </Caption>
          </FigureCard>
          <FigureCard title="วิธีนับ">
            <ul className="m-0 grid gap-1 px-5 py-3 pl-9 text-body-sm text-text-secondary max-md:px-4 max-md:pl-8">
              <li>
                ยอดขายคือเงินรับที่จดว่ารับแล้ว นับตามวันที่ในบันทึกรายรับ
                (หลังหัก GP ของช่องทางแล้ว) ไม่ใช่ยอดขายที่สาขาจด
              </li>
              <li>
                ค่าใช้จ่ายคือเงินที่จ่ายจริงในช่วงนั้น
                แยกตามหมวดของรายการจ่ายเงิน และค่าใช้จ่ายที่จดว่าจ่ายแล้ว
              </li>
              <li>
                อุปกรณ์/ลงทุนแยกไว้บรรทัดล่าง ไม่หักจากกำไร
                ระบบไม่คิดค่าเสื่อมราคา
              </li>
              <li>
                ไม่มีต้นทุนขายแยก:
                ค่าเนื้อและค่ารมนับเป็นค่าใช้จ่ายในวันที่จ่ายเงิน
              </li>
              <li>
                รายการจ่ายเงินจากหน้า Finance ไม่ระบุโปรเจกต์
                จึงนับอยู่ในทุกโปรเจกต์ที่เลือก
              </li>
            </ul>
          </FigureCard>
        </div>
      </div>
      {!scope && (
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
                    <Num>{baht(pl.sales)}</Num>
                    <Num>{baht(pl.income - pl.gp)}</Num>
                    <Num tone={pl.opex ? "out" : undefined}>
                      {baht(-pl.opex)}
                    </Num>
                    <Num
                      tone={
                        pl.profit < 0 ? "out" : pl.profit > 0 ? "in" : undefined
                      }
                    >
                      {baht(pl.profit)}
                    </Num>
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
