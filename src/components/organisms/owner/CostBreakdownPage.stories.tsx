import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import {
  WithWorkspace,
  phone,
  sampleDb,
} from "@/components/organisms/workspace/storyWorkspace";
import { seed } from "@/lib/store";
import { CostBreakdownPage } from "./CostBreakdownPage";

const CostBreakdown = () => (
  <WithWorkspace account="owner">
    {(ws) => <CostBreakdownPage ws={ws} />}
  </WithWorkspace>
);

const meta = {
  title: "Organisms/Owner/CostBreakdownPage",
  component: CostBreakdown,
  parameters: { db: sampleDb },
} satisfies Meta<typeof CostBreakdown>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Cost Breakdown (ดูอย่างเดียว) ตามเดือน/ปีที่เลือก
 *  · ต้นทุนต่อสินค้า: ขายกี่ชิ้น ต้นทุนต่อชิ้นแยก เนื้อ วัตถุดิบ บรรจุภัณฑ์ ต้นทุนอื่น และต้นทุนรวม
 *  · กำไรส่วนเกินต่อสาขา: ยอดขายหลังหัก GP − ต้นทุนของที่ขาย (ยังไม่หักค่าใช้จ่ายคงที่) */
export const Owner: Story = {};

/** ยังไม่มีข้อมูล: ตารางสินค้าขึ้น "ไม่มียอดขายในช่วงนี้" ทุกสาขา ฿0 */
export const Empty: Story = { parameters: { db: seed } };

/** จอ 390px: ตารางอยู่ในการ์ด หน้าไม่เลื่อนออกข้าง */
export const Phone: Story = { ...phone };
