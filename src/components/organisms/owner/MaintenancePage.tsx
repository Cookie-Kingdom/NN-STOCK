"use client";

import { Muted } from "@/components/atoms/Text";
import { DayCard } from "@/components/molecules/DayCard";
import { Cell, StockTable } from "@/components/organisms/branch/BranchStock";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { dateLabel } from "@/lib/format";
import { entryBy } from "@/lib/store";
import { ProductPage } from "./SettingsPage";

/** Config keys kept as fallbacks or from retired settings: no page shows them. */
const legacyKeys: [key: string, use: string][] = [
  ["boxPrice", "ราคากล่องมาตรฐาน ใช้เมื่อกล่องยังไม่ได้ตั้งราคา"],
  ["packCost", "ต้นทุนนอกจากเนื้อของกล่องมาตรฐาน ใช้เมื่อยังไม่ได้ตั้งต้นทุน"],
  ["packKg", "กก. เนื้อต่อกล่อง ใช้กับกล่องที่ไม่มีเนื้อในสูตร"],
  ["boxRecipe", "สูตรต่อกล่องเดิม ใช้เมื่อยังไม่เคยบันทึกรายการสินค้า"],
  ["foodivaContact", "ผู้ติดต่อ Foodiva เดิม ก่อนมีรายชื่อผู้ขาย"],
  ["foodivaAddress", "ที่อยู่ Foodiva เดิม ก่อนมีรายชื่อผู้ขาย"],
  ["rawRiceBranches", "สาขาที่นึ่งข้าวเหนียวเอง (มีแถวข้าวดิบในใบสต๊อก)"],
  ["skuHigh", "รหัสรายการสูงสุดที่ Owner บันทึกล่าสุด ใช้ออกรหัสถัดไป"],
  [
    "materialListAfter",
    "บันทึกรายการวัสดุของสาขาล่าสุดที่รวมอยู่ในรายการที่บันทึกแล้ว",
  ],
  ["stockMinimums", "ขั้นต่ำสต๊อกที่เลิกใช้ เก็บไว้ให้สคริปต์ย้ายรหัส"],
];

/** Developer only (`devTools` in nav.ts): the shared catalogue lists, which no menu page
 *  edits yet, and values no page shows. Delete with its tab when development ends. */
export function MaintenancePage({ ws }: { ws: Workspace }) {
  const { db } = ws;
  const oldLots = db.lots.filter((lot) => lot.old);
  const firstDate = (lotId: string) =>
    db.entries
      .filter((e) => e.lotId === lotId)
      .map((e) => e.date)
      .sort()[0];
  const configSaves = db.entries
    .filter((e) => e.kind === "config")
    .sort((a, b) => (b.date + b.at).localeCompare(a.date + a.at));

  return (
    <div className="flex flex-col gap-4">
      <ProductPage ws={ws} />
      <DayCard aria-label="ค่าตั้งค่าเดิม" title="ค่าตั้งค่าเดิม">
        <StockTable columns={["คีย์", "ค่า", "ใช้ทำอะไร"]} paginate={false}>
          {legacyKeys.map(([key, use]) => (
            <tr key={key}>
              <Cell className="font-mono">{key}</Cell>
              <Cell className="font-mono break-all">
                {db.config[key] || "—"}
              </Cell>
              <Cell>{use}</Cell>
            </tr>
          ))}
        </StockTable>
      </DayCard>
      <DayCard aria-label="ล็อตจากสมุดงานเดิม" title="ล็อตจากสมุดงานเดิม">
        {oldLots.length ? (
          <StockTable columns={["รหัส", "เลข PO", "วันที่", "ประเภท"]}>
            {oldLots.map((lot) => (
              <tr key={lot.id}>
                <Cell className="font-mono">{lot.id}</Cell>
                <Cell>{lot.poId}</Cell>
                <Cell>
                  {firstDate(lot.id) ? dateLabel(firstDate(lot.id)) : "—"}
                </Cell>
                <Cell>
                  {lot.kind === "shipment" ? "Lot รมควัน" : "PO เนื้อ"}
                </Cell>
              </tr>
            ))}
          </StockTable>
        ) : (
          <Muted className="m-0 px-5 py-4">ไม่มี</Muted>
        )}
      </DayCard>
      <DayCard
        aria-label="ประวัติการบันทึกตั้งค่า"
        title="ประวัติการบันทึกตั้งค่า"
      >
        {configSaves.length ? (
          <StockTable columns={["วันที่", "ผู้บันทึก", "คีย์ที่เปลี่ยน"]}>
            {configSaves.map((e) => (
              <tr key={e.id}>
                <Cell>{dateLabel(e.date)}</Cell>
                <Cell>{entryBy(e)}</Cell>
                <Cell className="font-mono break-all">
                  {Object.keys(e.values).join(", ")}
                </Cell>
              </tr>
            ))}
          </StockTable>
        ) : (
          <Muted className="m-0 px-5 py-4">ไม่มี</Muted>
        )}
      </DayCard>
    </div>
  );
}
