import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Panel } from "@/components/atoms/Panel";
import { phone } from "@/components/organisms/workspace/storyWorkspace";
import { CashLineChart, type CashPoint } from "./CashLineChart";

/** Thirty days of a balance that rises with sales and drops on rent day. */
const days: CashPoint[] = Array.from({ length: 30 }, (_, i) => ({
  label: String(i + 1),
  title: `${i + 1} พ.ย. 2569`,
  value: 180000 + i * 6500 - (i >= 4 ? 60000 : 0) + ((i * 37) % 11) * 1200,
}));

const meta = {
  title: "Organisms/Owner/CashLineChart",
  component: CashLineChart,
  args: { label: "กราฟเส้นเงินในบัญชีบริษัทรายวัน", points: days },
  decorators: [
    (Story) => (
      <Panel>
        <Story />
      </Panel>
    ),
  ],
} satisfies Meta<typeof CashLineChart>;

export default meta;
type Story = StoryObj<typeof meta>;

/** เงินคงเหลือรายวัน: จุดสุดท้ายมีตัวเลขกำกับ · ชี้ แตะ หรือกดลูกศรซ้ายขวาเพื่ออ่านทีละวัน */
export const Default: Story = {};

/** เงินติดลบ: เส้นลงใต้ศูนย์ ตัวเลขสีแดง */
export const Negative: Story = {
  args: { points: days.map((p) => ({ ...p, value: p.value - 320000 })) },
};

/** ยังไม่มีบันทึก: เส้นราบที่ศูนย์ */
export const Empty: Story = {
  args: { points: days.map((p) => ({ ...p, value: 0 })) },
};

/** จอ 390px */
export const Phone: Story = { ...phone };
