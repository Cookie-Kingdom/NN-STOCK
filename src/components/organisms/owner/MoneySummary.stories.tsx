import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Panel } from "@/components/atoms/Panel";
import { phone } from "@/components/organisms/workspace/storyWorkspace";
import { Money } from "@/lib/units";
import { MoneySummary } from "./MoneySummary";
import { Delta } from "./overviewParts";

const meta = {
  title: "Organisms/Owner/MoneySummary",
  component: MoneySummary,
  args: {
    period: "พ.ย. 2569",
    carried: Money.of(52400),
    received: {
      amount: Money.of(31800),
      note: (
        <Delta
          now={Money.of(31800)}
          before={Money.of(28267)}
          versus="จากเดือนก่อน"
        />
      ),
    },
    paid: {
      amount: Money.of(24650),
      note: (
        <Delta
          now={Money.of(24650)}
          before={Money.of(25412)}
          versus="จากเดือนก่อน"
          upIsBad
        />
      ),
    },
    toPay: { amount: Money.of(127000), count: 3 },
  },
  decorators: [
    (Story) => (
      <Panel>
        <Story />
      </Panel>
    ),
  ],
} satisfies Meta<typeof MoneySummary>;

export default meta;
type Story = StoryObj<typeof meta>;

/** การ์ดเงินชุดเดียวของหน้า Overview, Accounting และ Finance: ยอดยกมา เงินเข้า เงินออก เงินคงเหลือ
 *  แล้วยอดที่ยังไม่ได้จ่าย ณ วันนี้ (สีเหลืองเมื่อมี พร้อมจำนวนรายการที่รอจ่าย) */
export const Default: Story = {};

/** เงินออกมากกว่าที่มี: ยอดยกมาและเงินคงเหลือติดลบเป็นสีแดง ไม่มีอะไรค้าง จึงไม่มีป้ายรอจ่าย */
export const Negative: Story = {
  args: {
    carried: Money.of(-8200),
    received: { amount: Money.zero },
    toPay: { amount: Money.zero, count: 0 },
  },
};

/** จอ 390px: การ์ดสองใบต่อแถว */
export const Phone: Story = { ...phone };

/** Manager: ไม่ส่งยอดยกมาและเงินเข้า จึงเหลือเงินออกกับยังไม่ได้จ่าย */
export const OutOnly: Story = {
  args: { carried: undefined, received: undefined },
};
