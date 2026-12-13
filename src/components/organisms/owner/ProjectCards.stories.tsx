import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect } from "storybook/test";
import { sampleDb } from "@/components/organisms/workspace/storyWorkspace";
import { paragonProject, shopProject } from "@/lib/store";
import { today } from "@/lib/format";
import { investmentDb } from "../../../../.storybook/fixtures";
import { boothInvestedDb } from "./OverviewPage.fixtures";
import { ProjectCards } from "./ProjectCards";

const meta = {
  title: "Organisms/Owner/ProjectCards",
  component: ProjectCards,
  decorators: [
    (Story) => (
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Story />
      </div>
    ),
  ],
  args: { db: boothInvestedDb(), project: paragonProject, today: today() },
} satisfies Meta<typeof ProjectCards>;

export default meta;
type Story = StoryObj<typeof meta>;

/** คืนทุนไปบางส่วน (บูธ Paragon กับค่าตกแต่งบูธ): แถบ % คืนทุน ลงทุนไป กำไรสะสม ยังต้องคืนอีก
 *  กำไรเฉลี่ยต่อวัน และป้าย ประมาณการ พร้อมวันคืนทุนโดยประมาณ · เทียบกับโปรเจกต์อื่น แถบเข้ม = โปรเจกต์นี้
 *  ใต้แถบกำไรของแต่ละโปรเจกต์ */
export const PartPaidBack: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/^คืนทุนแล้ว/)).toBeInTheDocument();
    await expect(canvas.getByText("เทียบกับโปรเจกต์อื่น")).toBeInTheDocument();
  },
};

/** คืนทุนครบแล้ว (Delivery กำไรสะสมเกินเงินลงทุน): ยังต้องคืนอีก ฿0 「คืนทุนครบแล้ว」 */
export const PaidBack: Story = {
  args: { db: investmentDb(today()), project: shopProject },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/คืนทุนครบแล้ว/)).toBeInTheDocument();
  },
};

/** ยังไม่ได้จดเงินลงทุนของโปรเจกต์: ข้อความชวนไปจดที่หน้าเงินลงทุน · การ์ดเทียบยังแสดง */
export const NoInvestment: Story = {
  args: { db: sampleDb },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText(/ยังไม่ได้จดเงินลงทุนของโปรเจกต์นี้/),
    ).toBeInTheDocument();
  },
};

/** เทียบกับโปรเจกต์อื่นจากมุมของ Delivery: แถบของ Delivery เข้ม ที่เหลือจาง */
export const OtherProjects: Story = {
  args: { db: boothInvestedDb(), project: shopProject },
};
