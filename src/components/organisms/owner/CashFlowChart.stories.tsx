import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Panel } from "@/components/atoms/Panel";
import { phone } from "@/components/organisms/workspace/storyWorkspace";
import { Money } from "@/lib/units";
import { CashFlowChart, type FlowBar } from "./CashFlowChart";

const names = "พ.ค. มิ.ย. ก.ค. ส.ค. ก.ย. ต.ค.".split(" ");
/** Six months, each with more in than out. */
const months: FlowBar[] = names.map((label, i) => ({
  label,
  title: label,
  in: Money.of(310000 + i * 38000),
  out: Money.of(240000 + ((i * 5) % 4) * 31000),
}));

const meta = {
  title: "Organisms/Owner/CashFlowChart",
  component: CashFlowChart,
  args: {
    label: "กราฟแท่งเงินเข้า–ออกต่อเดือน",
    bars: months,
  },
  decorators: [
    (Story) => (
      <Panel>
        <Story />
      </Panel>
    ),
  ],
} satisfies Meta<typeof CashFlowChart>;

export default meta;
type Story = StoryObj<typeof meta>;

/** หกเดือน: แท่งซ้ายเขียวคือเงินเข้า แท่งขวาแดงคือเงินออก เส้นคือสุทธิ · ชี้ แตะ หรือลากนิ้วที่เดือน หรือกดลูกศร
 *  ซ้ายขวาเพื่อดูตัวเลข · แตะนอกพื้นที่แท่ง (แกน คำอธิบายสี ที่อื่นในหน้า) เพื่อปิด · "ดูเป็นตาราง" มีตัวเลขทุกเดือน */
export const Months: Story = {};

/** เดือนที่เงินออกมากกว่าเงินเข้า: เส้นสุทธิลงใต้ศูนย์ แกนมีค่าติดลบ ตัวเลขสุทธิเป็นสีแดงมีเครื่องหมายลบ */
export const NegativeNet: Story = {
  args: {
    bars: months.map((bar, i) =>
      i === 2 ? { ...bar, in: Money.of(60000), out: Money.of(420000) } : bar,
    ),
  },
};

/** ยังไม่มีเงินเข้า–ออกในช่วงนี้: ไม่มีแท่งและไม่มีเส้น */
export const Empty: Story = {
  args: {
    bars: months.map((bar) => ({ ...bar, in: Money.zero, out: Money.zero })),
  },
};

/** รายวัน 31 วัน: ป้ายใต้แกนเว้นเป็นช่วง ไม่เบียดกัน · แตะหรือลากนิ้วไปตามแท่ง (iPad) ตัวเลขตามนิ้ว หยุดตรงไหนค้างไว้ตรงนั้นจนแตะนอกพื้นที่แท่ง */
export const Days: Story = {
  args: {
    bars: Array.from({ length: 31 }, (_, i) => ({
      label: `${i + 1} ต.ค.`,
      title: `${i + 1} ต.ค. 2569`,
      in: Money.of(i % 3 ? 40000 + i * 1500 : 0),
      out: Money.of(25000 + ((i * 7) % 5) * 9000),
    })),
  },
};

/** จอ 390px */
export const Phone: Story = { ...phone };

/** Manager: แท่งเงินออกอย่างเดียว */
export const OutOnly: Story = { args: { outOnly: true } };
