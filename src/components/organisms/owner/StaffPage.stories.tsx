import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import {
  WithWorkspace,
  phone,
  sampleDb,
} from "@/components/organisms/workspace/storyWorkspace";
import { seed } from "@/lib/store";
import { StaffPage } from "./StaffPage";

const Staff = () => (
  <WithWorkspace account="owner">{(ws) => <StaffPage ws={ws} />}</WithWorkspace>
);

const meta = {
  title: "Organisms/Owner/StaffPage",
  component: Staff,
  parameters: { db: sampleDb },
} satisfies Meta<typeof Staff>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Staff (ดูอย่างเดียว) ตามเดือน/ปีที่เลือก
 *  · ค่าแรงที่จ่าย ยอดขายหลังหัก GP และค่าแรงต่อยอดขาย
 *  · ค่าแรงตามสาขาหรือสถานที่ที่จดไว้
 *  · บันทึกค่าแรงที่นับ */
export const Owner: Story = {};

/** ยังไม่มีข้อมูล: ค่าแรง ฿0 ค่าแรงต่อยอดขายขึ้น — ไม่มีตารางตามสาขา */
export const Empty: Story = { parameters: { db: seed } };

/** จอ 390px: ตารางอยู่ในการ์ด หน้าไม่เลื่อนออกข้าง */
export const Phone: Story = { ...phone };
