import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import {
  WithWorkspace,
  phone,
  sampleDb,
} from "@/components/organisms/workspace/storyWorkspace";
import { seed } from "@/lib/store";
import { today } from "@/lib/format";
import { legacyDb } from "../../../../.storybook/fixtures";
import { OwnerSalesPage } from "./OwnerSalesPage";

const Sales = () => (
  <WithWorkspace account="owner">
    {(ws) => <OwnerSalesPage ws={ws} />}
  </WithWorkspace>
);

const meta = {
  title: "Organisms/Owner/OwnerSalesPage",
  component: Sales,
  parameters: { db: sampleDb },
} satisfies Meta<typeof Sales>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Sales ของ Owner (ดูอย่างเดียว ไม่จด): ตามเดือน/ปีที่เลือก
 *  · ยอดขายตามสาขา หลังหัก GP เรียงมากไปน้อย พร้อมจำนวนชิ้นและวันที่ขายดีสุด
 *  · กราฟยอดขายแท่งซ้อนสีละสาขา ปรับช่วงเองได้ มีตารางรายเดือนใต้กราฟ
 *  · สรุปยอดขายสาขา: สาขา × สินค้า × วันหรือเดือน กรองได้ */
export const Owner: Story = {};

/** ยังไม่มียอดขาย: กราฟว่าง ทุกสาขา ฿0 ตารางบอกว่ายังไม่มียอดขาย */
export const Empty: Story = { parameters: { db: seed } };

/** ยอดจากไฟล์เดิมที่ไม่บอกสาขา: 「ไม่ระบุสาขา」 สีเทาในกราฟ และเป็นแถวของตัวเอง */
export const LegacySales: Story = { parameters: { db: legacyDb(today()) } };

/** จอ 390px: ตารางและกราฟอยู่ในการ์ด หน้าไม่เลื่อนออกข้าง */
export const Phone: Story = { ...phone };
