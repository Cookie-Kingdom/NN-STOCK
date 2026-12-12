import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Panel } from "@/components/atoms/Panel";
import { phone } from "@/components/organisms/workspace/storyWorkspace";
import {
  ChannelSalesChart,
  type ChannelBar,
  type ChannelSeries,
} from "./ChannelSalesChart";

const series: ChannelSeries[] = [
  { key: "lineMan", name: "LINE MAN", slot: 0 },
  { key: "sales.grab", name: "Grab", slot: 1 },
  { key: "sales.cash", name: "เงินสด", slot: 2 },
  { key: "sales.legacy", name: "ยอดเดิม", slot: null },
  { key: "salesTotal", name: "ไม่ระบุช่องทาง", slot: null },
];
const names = "พ.ค. มิ.ย. ก.ค. ส.ค. ก.ย. ต.ค.".split(" ");
/** Six months; the old books' sales only in the first two. */
const months: ChannelBar[] = names.map((label, i) => ({
  label,
  title: label,
  values: [
    42000 + i * 5200,
    18000 + ((i * 7) % 5) * 2400,
    9000 + i * 900,
    i < 2 ? 15000 : 0,
    i === 4 ? 3200 : 0,
  ],
}));

const meta = {
  title: "Organisms/Owner/ChannelSalesChart",
  component: ChannelSalesChart,
  args: {
    label: "กราฟแท่งยอดขายหลังหัก GP แยกช่องทางต่อเดือน",
    series,
    bars: months,
  },
  decorators: [
    (Story) => (
      <Panel>
        <Story />
      </Panel>
    ),
  ],
} satisfies Meta<typeof ChannelSalesChart>;

export default meta;
type Story = StoryObj<typeof meta>;

/** หกเดือน: แท่งซ้อนสีละช่องทางตามลำดับใน Settings (สี 1–5) · ยอดเดิมและไม่ระบุช่องทางเป็นสีเทา
 *  · ชี้ แตะ หรือลากนิ้วที่แท่ง หรือกดลูกศรซ้ายขวา: บอกยอดแต่ละช่องทางและรวม
 *  · "ดูเป็นตารางรายเดือน" มีคอลัมน์ละช่องทางและรวม */
export const Default: Story = {};

/** ยังไม่มียอดขาย: แท่งว่าง ตารางไม่มีแถว */
export const Empty: Story = {
  args: {
    series: [],
    bars: names.map((label) => ({ label, title: label, values: [] })),
  },
};

/** จอ 390px: ตารางเลื่อนแนวนอน */
export const Phone: Story = { ...phone };

/** ขายแล้วแต่ยังไม่จดเงิน: ข้อความ `empty` แทน 「ยังไม่มียอดขายในช่วงนี้」 · ช่องที่รอเงิน (`pending`)
 *  ในตารางขึ้น 「รอยอดเงิน」 แทน — */
export const MoneyMissing: Story = {
  args: {
    series: series.slice(0, 1),
    bars: names.map((label) => ({
      label,
      title: label,
      values: [0],
      pending: [label === "ก.ย."],
    })),
    empty: "ขายแล้ว 10 กล่อง ยังขาดยอดเงิน",
  },
};
