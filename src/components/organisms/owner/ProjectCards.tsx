"use client";

import type { ReactNode } from "react";
import { Caption } from "@/components/atoms/Text";
import { EmptyState } from "@/components/molecules/EmptyState";
import { baht, qty } from "@/lib/format";
import { projectProfitToDate, projects, type Database } from "@/lib/store";
import { balanceBaht } from "./MoneySummary";
import { FigureCard, percent } from "./PlTable";
import { Bars, StatusBadge } from "./overviewParts";

/** A project's Overview, after the company's blocks (mockup `projCards`): 「คืนทุนโปรเจกต์นี้」,
 *  its profit since its first sale against the investment spent on it, with the days left at
 *  that pace (`projectProfitToDate`, all estimates); and 「เทียบกับโปรเจกต์อื่น」, every live
 *  project's sales since its first one, this project's bar the dark one, its profit under. */
export function ProjectCards({
  db,
  project,
  today,
}: {
  db: Database;
  project: string;
  today: string;
}) {
  const t = projectProfitToDate(db, project, today);
  const row = (name: string, value: ReactNode) => (
    <li className="flex items-baseline justify-between gap-3 border-b border-border py-2 text-body-sm last:border-b-0">
      <span>{name}</span>
      <span className="font-semibold whitespace-nowrap tabular-nums">
        {value}
      </span>
    </li>
  );
  const others = projects(db.config)
    .filter((p) => !p.removed || p.id === project)
    .map((p) => ({ p, x: projectProfitToDate(db, p.id, today) }))
    .sort((a, b) => b.x.gross - a.x.gross);
  return (
    <>
      <FigureCard title="คืนทุนโปรเจกต์นี้" note="ตั้งแต่เริ่มจดยอดขาย">
        {!t.spent ? (
          <EmptyState
            compact
            text="ยังไม่ได้จดเงินลงทุนของโปรเจกต์นี้ · จดได้ที่หน้าเงินลงทุน"
            className="m-0 px-5 py-4"
          />
        ) : (
          <div className="px-5 py-4 max-md:px-4">
            <div
              role="progressbar"
              aria-label="คืนทุนแล้ว"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(Math.min(100, t.paidBack))}
              className="h-3 overflow-hidden rounded-full bg-surface-sunken"
            >
              <div
                className="h-full rounded-full bg-series-6 transition-[width] duration-(--motion-slow) ease-(--ease-enter)"
                style={{ width: `${Math.min(100, t.paidBack)}%` }}
              />
            </div>
            <div className="mt-2 flex items-baseline justify-between gap-3">
              <b className="text-body-sm font-semibold">
                คืนทุนแล้ว {percent(t.paidBack)}
              </b>
              <Caption>ลงทุนไป {baht(t.spent)}</Caption>
            </div>
            <ul className="m-0 mt-2 list-none p-0">
              {row("กำไรสะสมตั้งแต่เริ่มจด", balanceBaht(Math.round(t.profit)))}
              {row("ยังต้องคืนอีก", baht(Math.round(t.left)))}
              {row("กำไรเฉลี่ยต่อวัน", balanceBaht(Math.round(t.perDay)))}
            </ul>
            <p className="m-0 mt-2.5 flex flex-wrap items-center gap-1.5 text-caption text-text-secondary">
              <StatusBadge status="est" />
              {t.etaDays
                ? `ถ้ากำไรต่อวันเท่าช่วงนี้ จะคืนทุนในอีกราว ${qty(t.etaDays)} วัน`
                : t.left <= 0
                  ? "คืนทุนครบแล้ว"
                  : "ช่วงนี้ยังไม่มีกำไร จึงประมาณวันคืนทุนไม่ได้"}
              {" · ค่าบูธนับเต็มงาน"}
              {!t.cogsComplete && " · บางรายการยังไม่มีต้นทุน"}
            </p>
          </div>
        )}
      </FigureCard>
      <FigureCard
        title="เทียบกับโปรเจกต์อื่น"
        note="ยอดขายตั้งแต่เริ่มจด · แถบเข้ม = โปรเจกต์นี้"
      >
        <Bars
          total={others.reduce((a, o) => a + o.x.gross, 0)}
          rows={others.map(({ p, x }) => ({
            name: p.name,
            value: x.gross,
            muted: p.id !== project,
            note: <>กำไร {balanceBaht(Math.round(x.profit))}</>,
          }))}
        />
      </FigureCard>
    </>
  );
}
