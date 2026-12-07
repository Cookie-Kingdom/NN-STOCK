"use client";

import { useState } from "react";
import { Panel } from "@/components/atoms/Panel";
import { Select } from "@/components/atoms/Select";
import { td, th } from "@/components/organisms/shared/tableCell";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { baht } from "@/lib/format";
import { ledgerChoices, monthPl, shopProject } from "@/lib/store";
import { cn } from "@/lib/utils";
import { FigureCard, FigureTable, Num, PlTable, share } from "./PlTable";
import { balanceBaht, flowBaht } from "./MoneySummary";
import { usePeriod } from "./overviewParts";

const company = "";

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
