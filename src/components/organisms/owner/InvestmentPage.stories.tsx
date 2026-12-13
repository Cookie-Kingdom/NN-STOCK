import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";
import {
  WithWorkspace,
  phone,
} from "@/components/organisms/workspace/storyWorkspace";
import { today } from "@/lib/format";
import { capitalOutType, mutate, seed } from "@/lib/store";
import { investmentDb } from "../../../../.storybook/fixtures";
import { InvestmentPage } from "./InvestmentPage";

/** Budgets per project with spends (Paragon past its budget), plus a withdrawal this month. */
const capitalDb = mutate(
  investmentDb(today()),
  { role: "owner" },
  "expense",
  {
    source: "transfer",
    itemType: capitalOutType,
    amount: "50000",
    detail: "ถอนคืนผู้ถือหุ้น",
  },
  "",
  today(),
);

const Investment = () => (
  <WithWorkspace account="owner">
    {(ws) => <InvestmentPage ws={ws} />}
  </WithWorkspace>
);

const meta = {
  title: "Organisms/Owner/InvestmentPage",
  component: Investment,
  parameters: { db: capitalDb },
} satisfies Meta<typeof Investment>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Investment (mockup) ถึงสิ้นเดือน/ปีที่เลือก
 *  · เงินลงทุนเข้าบริษัท (กี่รอบ · ถอนทุน) จัดสรรแล้ว (ยังไม่จัดสรร) ใช้ไปแล้ว คงเหลือ
 *  · แต่ละโปรเจกต์ใช้ไปเทียบงบ (Paragon เกินงบ ขึ้นป้ายแดง) และใช้ไปกับอะไรตาม 6 หมวด
 *  · งบแต่ละโปรเจกต์ ปุ่ม「แก้งบ」 · รายการใช้เงินลงทุน ปุ่ม「+ เงินลงทุนเข้า」「+ บันทึกการใช้เงินลงทุน」
 *  · เงินลงทุนเข้าและถอนทุนของช่วงนี้ */
export const Owner: Story = {
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    await expect(page.getByText(/^เกินงบ ฿/)).toBeInTheDocument();
    await expect(
      page.getAllByRole("button", { name: "แก้งบ" }).length,
    ).toBeGreaterThan(1);
  },
};

/** ยังไม่มีข้อมูล: ทุกยอด ฿0 และข้อความว่ายังไม่มีรายการ */
export const Empty: Story = { parameters: { db: seed } };

/** จอ 390px: ตัวเลขสองคอลัมน์ ตารางอยู่ในการ์ด */
export const Phone: Story = { ...phone };
