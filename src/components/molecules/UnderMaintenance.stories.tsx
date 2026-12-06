import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { phone } from "../organisms/workspace/storyWorkspace";
import { UnderMaintenance } from "./UnderMaintenance";

const meta = {
  title: "Molecules/UnderMaintenance",
  component: UnderMaintenance,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof UnderMaintenance>;

export default meta;
type Story = StoryObj<typeof meta>;

/** หน้าที่อยู่ในเมนูของ Phase 2 แต่ยังไม่ได้สร้าง (Feasibility, Investment, Staff, Menu & Recipe,
 *  Cost Breakdown, Sales ของ Owner, หน้าใน Nerdnuea x Paragon ยกเว้น Finance): ข้อความกลางพื้นที่ใต้หัวหน้า */
export const Default: Story = {};

/** จอ 390px */
export const Phone: Story = { ...phone };
