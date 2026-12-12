import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import {
  WithWorkspace,
  phone,
  sampleDb,
} from "@/components/organisms/workspace/storyWorkspace";
import { seed } from "@/lib/store";
import { FeasibilityPage } from "./FeasibilityPage";

const Feasibility = () => (
  <WithWorkspace account="owner">
    {(ws) => <FeasibilityPage ws={ws} />}
  </WithWorkspace>
);

const meta = {
  title: "Organisms/Owner/FeasibilityPage",
  component: Feasibility,
  parameters: { db: sampleDb },
} satisfies Meta<typeof Feasibility>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Feasibility (ดูอย่างเดียว) ตามเดือน/ปีที่เลือก
 *  · จุดคุ้มทุน: ต้องขายกี่ชิ้นต่อช่วงและต่อวัน เทียบกับที่ขายจริง
 *  · กำไรส่วนเกินต่อชิ้น: ยอดขายหลังหัก GP − ต้นทุนตามสูตร (moving average) ÷ จำนวนที่ขาย
 *  · ค่าใช้จ่ายคงที่: จากหน้า Settings แยกของสาขา / ส่วนกลาง (ไม่มีรายการ: ฿0 พร้อมข้อความชี้ไป Settings) */
export const Owner: Story = {};

/** ยังไม่มีข้อมูล: จุดคุ้มทุนและกำไรต่อชิ้นขึ้น — ทุกยอด ฿0 */
export const Empty: Story = { parameters: { db: seed } };

/** จอ 390px: ตารางอยู่ในการ์ด หน้าไม่เลื่อนออกข้าง */
export const Phone: Story = { ...phone };

/** มีค่าใช้จ่ายคงที่ใน Settings: ของสาขา 43,000 · ส่วนกลาง 45,000 ต่อเดือน (คูณจำนวนเดือนของช่วง)
 *  ต้องขายต่อวัน = ต้องขาย ÷ วันทั้งหมดของเดือนในช่วง */
export const WithFixedCosts: Story = {
  parameters: {
    db: {
      ...sampleDb,
      config: {
        ...sampleDb.config,
        fixedCosts: JSON.stringify([
          {
            id: "fc-1",
            name: "ค่าเช่าศาลาแดง",
            amount: "25000",
            branch: "ศาลาแดง",
          },
          {
            id: "fc-2",
            name: "ค่าเช่ามีนบุรี",
            amount: "18000",
            branch: "มีนบุรี",
          },
          { id: "fc-3", name: "เงินเดือนออฟฟิศ", amount: "45000", branch: "" },
        ]),
      },
    },
  },
};
