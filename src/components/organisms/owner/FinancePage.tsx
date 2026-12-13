"use client";

import type { ReactNode } from "react";
import { Badge } from "@/components/atoms/Badge";
import { Button } from "@/components/atoms/Button";
import { Stat } from "@/components/atoms/Stat";
import { Caption, Muted } from "@/components/atoms/Text";
import { Notice } from "@/components/molecules/Notice";
import { td, th } from "@/components/organisms/shared/tableCell";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { baht, dateLabel, thaiDay } from "@/lib/format";
import { shiftDays } from "@/lib/pickers";
import {
  appPayouts,
  boothCash,
  ledgerPayables,
  ledgerRows,
  pointOf,
  salesChannels,
  shopProject,
} from "@/lib/store";
import { cn } from "@/lib/utils";
import { ChannelSalesChart, type ChannelBar } from "./ChannelSalesChart";
import { balanceBaht, flowBaht } from "./MoneySummary";
import { FigureCard, FigureTable, Num } from "./PlTable";
import { Bars, StatusBadge, type FigureStatus } from "./overviewParts";

/** A project's การเงิน (mockup `finance` + `financeDash`, 2026-12-13), this month up to today:
 *  what the app channels pay in after GP (`appPayouts`, worked out from the sales), the booth
 *  cash still to hand over (`boothCash`) and what the company still owes (`ledgerPayables`,
 *  company-wide as the mockup has it); a chart of the app payouts per day by channel, or the
 *  booths' cash when the project sells on no app; what is owed, oldest bill first; then the
 *  booth-cash table with 「บันทึกรับเงินสด」 (an `income` sales note of the cash channel naming
 *  the point) and the payables table. The profit → cash bridge and the balance sheet are not
 *  here any more (`FinanceBridge.tsx` stays for Accounting). */
export function FinancePage({
  ws,
  project = shopProject,
  point,
}: {
  ws: Workspace;
  project?: string;
  /** One point of the project; none: all of them. */
  point?: string;
}) {
  const { db, today } = ws;
  const scope = { project, point };
  const from = `${today.slice(0, 7)}-01`;
  const span = `${dateLabel(from)} – ${dateLabel(today)}`;
  const settings = salesChannels(db.config);

  const app = appPayouts(db, from, today, scope);
  const paying = app.channels.filter((c) => c.total);
  const cash = boothCash(db, scope);
  const booths = cash.rows.filter((r) => r.sold || r.received);
  const unpaid = ledgerPayables(ledgerRows(db)).sort((a, b) =>
    a.date.localeCompare(b.date),
  );
  const owed = unpaid.reduce((a, x) => a + x.amount, 0);

  const kpis: {
    label: string;
    value: ReactNode;
    note: string;
    status: FigureStatus;
  }[] = [
    ...(paying.length
      ? [
          {
            label: `เงินเข้าจาก ${paying.map((c) => c.name).join(" / ")}`,
            value: flowBaht(app.total, "in"),
            note: `${span} · โอนตามรอบ หัก GP แล้ว`,
            status: "real" as const,
          },
        ]
      : []),
    ...(cash.rows.length
      ? [
          {
            label: "เงินสดหน้าบูธรอนำส่ง",
            value: balanceBaht(cash.waiting),
            note: `${cash.rows.filter((r) => r.waiting > 0).length} บูธยังไม่นำส่งครบ`,
            status: "real" as const,
          },
        ]
      : []),
    {
      label: "ค้างจ่าย",
      value: flowBaht(owed, "out"),
      note: `${unpaid.length} รายการ · ทั้งบริษัท`,
      status: "real",
    },
  ];

  const days: string[] = [];
  for (let d = from; d <= today; d = shiftDays(d, 1)) days.push(d);
  // A channel's colour is its place in Settings, as on the Overview.
  const series = paying.map((c) => ({
    key: c.key,
    name: c.name,
    slot: settings.findIndex((s) => s.key === c.key),
  }));
  const bars: ChannelBar[] = days.map((day) => {
    const on = app.days.find((d) => d.date === day);
    return {
      label: String(+day.slice(8)),
      title: thaiDay(day, { weekday: "long", day: "numeric", month: "long" }),
      values: series.map((s) => on?.byChannel[s.key] ?? 0),
    };
  });

  /** The booth's cash channel: the first `handover` one it sells on. */
  const cashChannel = (pt: string) =>
    pointOf(db.config, pt)?.channels.find(
      (key) => settings.find((c) => c.key === key)?.settle === "handover",
    ) ?? "";

  return (
    <div className="flex flex-col gap-4">
      <Caption>ข้อมูล {span}</Caption>
      <section
        aria-label="ตัวเลขหลัก"
        className="grid auto-rows-fr grid-cols-2 gap-3 md:grid-cols-3 md:gap-4"
      >
        {kpis.map((kpi) => (
          <Stat
            key={kpi.label}
            aria-label={kpi.label}
            className="bg-surface"
            label={kpi.label}
            value={kpi.value}
            note={
              <>
                {kpi.note}
                <span className="mt-2 flex">
                  <StatusBadge status={kpi.status} />
                </span>
              </>
            }
          />
        ))}
      </section>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        {series.length ? (
          <FigureCard title="เงินเข้าจากแอปรายวัน" note="หลังหัก GP">
            <div className="px-5 py-4 max-md:px-4">
              <ChannelSalesChart
                label={`กราฟแท่งเงินเข้าจากแอปรายวัน ${span} · แตะหรือกดลูกศรซ้ายขวาเพื่ออ่านทีละวัน`}
                series={series}
                bars={bars}
                months={[
                  {
                    label: span,
                    title: span,
                    values: paying.map((c) => c.total),
                  },
                ]}
              />
            </div>
          </FigureCard>
        ) : (
          <FigureCard title="เงินสดหน้าบูธ" note="ขายได้ เทียบ นำส่งแล้ว">
            {booths.length ? (
              <Bars
                total={booths.reduce((a, r) => a + r.sold, 0)}
                rows={booths.map((r) => ({
                  name: r.name,
                  value: r.sold,
                  note: `รอนำส่ง ${baht(Math.max(0, r.waiting))}`,
                }))}
              />
            ) : (
              <Muted className="px-5 py-4 text-body-sm max-md:px-4">
                ไม่มียอดเงินสด
              </Muted>
            )}
          </FigureCard>
        )}
        <FigureCard title="ค้างจ่ายเรียงตามวันที่" note="ใบเก่าสุดอยู่บนสุด">
          {unpaid.length ? (
            <Bars
              way="out"
              total={owed}
              rows={unpaid.map((x) => ({
                name: x.to || "ไม่ระบุผู้ขาย",
                value: x.amount,
                note: `${x.label} · ${dateLabel(x.date)}`,
              }))}
            />
          ) : (
            <Muted className="px-5 py-4 text-body-sm max-md:px-4">
              ไม่มีค้างจ่าย
            </Muted>
          )}
        </FigureCard>
      </div>

      {!!series.length && (
        <Notice className="my-0">
          {series.map((s) => s.name).join(" / ")} โอนเงินเข้าบัญชีเองตามรอบ (หัก
          GP แล้ว) ไม่ต้องจดรับเงิน · ดูรายการเงินเข้าได้ที่หน้าบัญชี
        </Notice>
      )}

      {!!cash.rows.length && (
        <FigureCard title="เงินสดหน้าบูธ" note="ทุกวันที่ขาย ถึงวันนี้">
          <FigureTable>
            <thead>
              <tr>
                <th className={th}>บูธ</th>
                <th className={cn(th, "text-right")}>เงินสดที่ขายได้</th>
                <th className={cn(th, "text-right")}>นำส่งแล้ว</th>
                <th className={cn(th, "text-right")}>รอนำส่ง</th>
                <th className={th}>
                  <span className="sr-only">บันทึกรับเงินสด</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {cash.rows.map((r) => (
                <tr key={r.point}>
                  <td className={td}>{r.name}</td>
                  <Num>{flowBaht(r.sold, "in")}</Num>
                  <Num>{flowBaht(r.received, "in")}</Num>
                  <Num>{balanceBaht(r.waiting)}</Num>
                  <td className={cn(td, "text-right")}>
                    {r.waiting > 0 && (
                      <Button
                        variant="text"
                        aria-label={`บันทึกรับเงินสด ${r.name}`}
                        onClick={() =>
                          ws.jot({
                            kind: "income",
                            values: {
                              incomeType: "sales",
                              channel: cashChannel(r.point),
                              point: r.point,
                              purpose: "project",
                              project,
                              amount: String(+r.waiting.toFixed(2)),
                            },
                          })
                        }
                      >
                        บันทึกรับเงินสด
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </FigureTable>
        </FigureCard>
      )}

      <FigureCard title="ค้างจ่าย" note="ทั้งบริษัท ถึงวันนี้">
        {unpaid.length ? (
          <FigureTable paginate>
            <thead>
              <tr>
                <th className={th}>จ่ายให้</th>
                <th className={th}>เอกสาร</th>
                <th className={cn(th, "text-right")}>จำนวน</th>
                <th className={th}>วันที่ใบ</th>
                <th className={th}>สถานะ</th>
              </tr>
            </thead>
            <tbody>
              {unpaid.map((x) => (
                <tr key={x.id}>
                  <td className={td}>{x.to || "—"}</td>
                  <td className={td}>{x.label || "—"}</td>
                  <Num>{flowBaht(x.amount, "out")}</Num>
                  <td className={cn(td, "whitespace-nowrap")}>
                    {dateLabel(x.date)}
                  </td>
                  <td className={td}>
                    <Badge tone="warning">ค้างจ่าย</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </FigureTable>
        ) : (
          <Muted className="px-5 py-4 text-body-sm max-md:px-4">
            ไม่มีค้างจ่าย
          </Muted>
        )}
      </FigureCard>
    </div>
  );
}
