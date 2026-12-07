"use client";

import { useState } from "react";
import { Panel } from "@/components/atoms/Panel";
import { Caption, Muted } from "@/components/atoms/Text";
import { DayCard } from "@/components/molecules/DayCard";
import { Notice } from "@/components/molecules/Notice";
import { Cell, StockTable } from "@/components/organisms/branch/BranchStock";
import { baht, dateLabel, qty } from "@/lib/format";
import { placeLabel, type usageSummary } from "@/lib/store";
import { cn } from "@/lib/utils";
import { cardGrid } from "./PlTable";
import { amount } from "./inventoryParts";

type Summary = ReturnType<typeof usageSummary>;

const none = <Muted as="span">—</Muted>;
/** A difference with its sign: "+12.5", "−3". */
const signed = (n: number) =>
  `${n > 0.005 ? "+" : n < -0.005 ? "−" : ""}${qty(Math.abs(n))}`;
const pctText = (pct: number) => `${signed(Math.round(pct * 10) / 10)}%`;
/** Over 5% red, 2–5% amber. */
const pctTone = (pct: number | null) =>
  pct === null
    ? undefined
    : pct > 5
      ? "text-danger"
      : pct > 2
        ? "text-warning"
        : undefined;
/** Money used over the recipe red; under it green. */
const valueText = (value: number) => (
  <span className={value > 0.005 ? "text-danger" : "text-success"}>
    {baht(value)}
  </span>
);
const columns = [
  "รายการ",
  "นับตั้งต้น",
  "รับเข้า",
  "ส่งออก",
  "นับปิด",
  "ใช้จริง",
  "ตามสูตร",
  "ส่วนต่าง",
  "Waste ที่จด",
  "มูลค่าส่วนต่าง",
];

/** 「ใช้จริงเทียบสูตร」: each branch with two counts (`usageSummary`) between its latest two,
 *  the meat over the recipe and the value of the differences; the picked branch's items over
 *  5%, and every item's count, in, out, actual use, recipe use and difference. */
export function InventoryUsage({ usage }: { usage: Summary[] }) {
  const counted = usage.filter((u) => u.rows.length > 0);
  const [picked, setPicked] = useState("");
  const summary =
    counted.find((u) => u.branch === picked) ?? counted[0] ?? null;
  if (!summary)
    return (
      <Panel className="py-8 text-center text-text-secondary">
        ต้องตั้งยอด/นับอย่างน้อย 2 ครั้งที่สาขาเดียวกันก่อน
      </Panel>
    );
  // The items over 5%, each with its % (typed: no null left).
  const over = summary.rows.flatMap((r) =>
    r.pct !== null && r.pct > 5 ? [{ ...r, pct: r.pct }] : [],
  );
  return (
    <div className="flex flex-col gap-4">
      <Notice className="my-0">
        ใช้จริง = นับตั้งต้น + รับเข้า − ส่งออก − นับปิด · ตามสูตร =
        ของที่ตัดจากบันทึกขายและกล่องแจกตามสูตรสินค้า · ถ้าใช้จริงมากกว่าสูตร
        แปลว่าตักเกิน มี Waste ที่ไม่ได้จด หรือจดยอดขายไม่ครบ
      </Notice>
      <div className={cardGrid}>
        <DayCard aria-label="ทุกสาขา" title="ทุกสาขา">
          <StockTable
            paginate={false}
            columns={["สาขา", "รอบนับ", "เนื้อเกินสูตร", "มูลค่า"]}
            right={["เนื้อเกินสูตร", "มูลค่า"]}
          >
            {counted.map((u) => {
              const on = u === summary;
              return (
                <tr key={u.branch} className={cn(on && "bg-accent-subtle")}>
                  <Cell>
                    <button
                      type="button"
                      aria-pressed={on}
                      className="text-left font-semibold text-accent hover:underline"
                      onClick={() => setPicked(u.branch)}
                    >
                      {placeLabel(u.branch)}
                    </button>
                  </Cell>
                  <Cell className="whitespace-nowrap">
                    {dateLabel(u.from ?? "")} → {dateLabel(u.to ?? "")}
                  </Cell>
                  <Cell right className={pctTone(u.meatPct)}>
                    {u.meatPct === null ? none : pctText(u.meatPct)}
                  </Cell>
                  <Cell right>{valueText(u.value)}</Cell>
                </tr>
              );
            })}
          </StockTable>
        </DayCard>
        <DayCard
          aria-label={`ใช้เกินสูตร ${placeLabel(summary.branch)}`}
          title={placeLabel(summary.branch)}
          aside={
            <Caption>
              นับ {dateLabel(summary.from ?? "")} →{" "}
              {dateLabel(summary.to ?? "")}
            </Caption>
          }
        >
          <div className="flex flex-col gap-2 px-5 py-4 max-md:px-4">
            {over.length ? (
              over.map((r) => (
                <Notice key={r.itemId} tone="danger" className="my-0">
                  {r.item.name} ใช้เกินสูตร {pctText(r.pct)}(
                  {amount(r.diff, r.item.unit)}
                  {r.value !== null && ` · ${baht(r.value)}`}) · ตรวจการตัก/ชั่ง
                  และ Waste ที่ไม่ได้จด
                </Notice>
              ))
            ) : (
              <Notice tone="success" className="my-0">
                ทุกรายการใช้ไม่เกินสูตร 5%
              </Notice>
            )}
          </div>
        </DayCard>
      </div>
      <DayCard
        aria-label="รายการใช้จริงเทียบสูตร"
        title={`รายการของ${placeLabel(summary.branch)}`}
      >
        <StockTable
          columns={columns}
          right={columns.slice(1)}
          wideOnly={[
            "นับตั้งต้น",
            "รับเข้า",
            "ส่งออก",
            "นับปิด",
            "Waste ที่จด",
          ]}
        >
          {summary.rows.map((r) => (
            <tr key={r.itemId}>
              <Cell className="font-semibold">
                {r.item.name}
                <span className="block text-caption font-normal text-text-secondary">
                  {r.item.unit}
                </span>
              </Cell>
              <Cell right className="max-md:hidden">
                {qty(r.open)}
              </Cell>
              <Cell right className="max-md:hidden">
                {r.inQty ? qty(r.inQty) : none}
              </Cell>
              <Cell right className="max-md:hidden">
                {r.outQty ? qty(r.outQty) : none}
              </Cell>
              <Cell right className="max-md:hidden">
                {qty(r.close)}
              </Cell>
              <Cell right className="font-semibold">
                {qty(r.actual)}
              </Cell>
              <Cell right>{qty(r.theoretical)}</Cell>
              <Cell right className={pctTone(r.pct)}>
                {signed(r.diff)}
                {r.pct !== null && (
                  <span className="block text-caption font-normal">
                    {pctText(r.pct)}
                  </span>
                )}
              </Cell>
              <Cell right className="max-md:hidden">
                {r.waste ? qty(r.waste) : none}
              </Cell>
              <Cell right>
                {r.value === null ? (
                  <span className="text-caption font-normal text-text-secondary">
                    ยังไม่มีต้นทุน
                  </span>
                ) : (
                  valueText(r.value)
                )}
              </Cell>
            </tr>
          ))}
        </StockTable>
      </DayCard>
      <Caption>
        รอบนับคือการตั้งยอดของ Owner สองครั้งล่าสุดที่สาขา · ส่วนต่างเกิน 5%
        สีแดง · 2–5% สีเหลือง · ตั้งยอดครั้งถัดไปที่แถวในแท็บภาพรวมสต๊อก
        จะเป็นรอบนับใหม่อัตโนมัติ
      </Caption>
    </div>
  );
}
