import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";
import {
  WithWorkspace,
  phone,
} from "@/components/organisms/workspace/storyWorkspace";
import { today } from "@/lib/format";
import { seed } from "@/lib/store";
import { staffDb } from "../../../../.storybook/fixtures";
import { StaffPage } from "./StaffPage";

const Staff = () => (
  <WithWorkspace account="owner">{(ws) => <StaffPage ws={ws} />}</WithWorkspace>
);

const meta = {
  title: "Organisms/Owner/StaffPage",
  component: Staff,
  parameters: { db: staffDb(today()) },
} satisfies Meta<typeof Staff>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Staff ตามเดือน/ปีที่เลือก ถึงวันนี้
 *  · ตัวเลขบน: พนักงาน (รายวัน · รายเดือน) ค่าแรงสะสม จ่ายแล้ว ต้องจ่ายอีก
 *  · ต้องจ่ายใครเท่าไหร่: อัตรา วันทำงาน (+OT) ค่าแรงสะสม จ่ายแล้ว ต้องจ่าย ปุ่ม「จ่ายค่าแรง」「แก้ไข」
 *    และแถว ไม่ระบุพนักงาน สำหรับค่าแรงที่ไม่ได้เลือกพนักงาน
 *  · วันทำงานของพนักงานรายวัน ปุ่ม「+ ลงวันทำงาน」
 *  · เดิม: ค่าแรงที่จ่ายต่อยอดขาย ค่าแรงตามสาขา บันทึกค่าแรง */
export const Owner: Story = {
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    const table = within(
      page.getByRole("table", { name: "ต้องจ่ายใครเท่าไหร่" }),
    );
    await expect(table.getByText("แพร")).toBeInTheDocument();
    await expect(table.getByText("ต้น")).toBeInTheDocument();
    await expect(
      table.getAllByRole("button", { name: "จ่ายค่าแรง" }).length,
    ).toBeGreaterThan(0);
    await expect(
      page.getByRole("table", { name: "วันทำงาน" }),
    ).toBeInTheDocument();
  },
};

/** ยังไม่มีข้อมูล: พนักงาน 0 คน ค่าแรง ฿0 ข้อความให้เพิ่มพนักงาน ปุ่มลงวันทำงานกดไม่ได้ */
export const Empty: Story = {
  parameters: { db: seed },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    await expect(page.getByText(/ยังไม่มีพนักงาน กด/)).toBeInTheDocument();
    await expect(
      page.getByRole("button", { name: "+ ลงวันทำงาน" }),
    ).toBeDisabled();
  },
};

/** จอ 390px: ตารางอยู่ในการ์ด หน้าไม่เลื่อนออกข้าง */
export const Phone: Story = { ...phone };
