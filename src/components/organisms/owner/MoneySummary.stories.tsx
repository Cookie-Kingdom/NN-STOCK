import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Panel } from "@/components/atoms/Panel";
import { phone } from "@/components/organisms/workspace/storyWorkspace";
import { Money } from "@/lib/units";
import { MoneySummary } from "./MoneySummary";

const meta = {
  title: "Organisms/Owner/MoneySummary",
  component: MoneySummary,
  args: {
    period: "พ.ย. 2569",
    carried: Money.of(52400),
    received: { amount: Money.of(31800), note: "มากกว่าเดือนก่อน 12.5%" },
    paid: { amount: Money.of(24650), note: "น้อยกว่าเดือนก่อน 3%" },
    toReceive: { amount: Money.of(1850), note: "รอรับ 2 รายการ" },
    toPay: { amount: Money.of(127000), note: "PO รอจ่าย 3 รายการ" },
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

/** การ์ดเงินชุดเดียวของหน้า Accounting และ Finance: ยอดยกมา เงินเข้า เงินออก เงินคงเหลือ
 *  (= ยอดยกมา + เงินเข้า − เงินออก) แล้วยอดที่ยังไม่ได้รับ / ยังไม่ได้จ่าย ณ วันนี้ (สีเหลืองเมื่อมี) */
export const Default: Story = {};

/** เงินออกมากกว่าที่มี: ยอดยกมาและเงินคงเหลือติดลบเป็นสีแดง ไม่มีอะไรค้าง */
export const Negative: Story = {
  args: {
    carried: Money.of(-8200),
    received: { amount: Money.zero, note: "เดือนก่อนไม่มีเงินเข้า" },
    toReceive: { amount: Money.zero, note: "รอรับ 0 รายการ" },
    toPay: { amount: Money.zero, note: "PO รอจ่าย 0 รายการ" },
  },
};

/** Mixed note lengths and an extra line keep all six cards aligned on wide screens. */
export const UnevenNotes: Story = {
  args: {
    period: "พฤศจิกายน 2569",
    carried: Money.of(-20500),
    received: {
      amount: Money.of(502179),
      note: (
        <>
          รายได้หลังหัก GP
          <span className="mt-2 block">ช่วงก่อนไม่มีรายได้</span>
        </>
      ),
    },
    paid: {
      amount: Money.of(326690),
      note: "รวมพนักงานสำรองจ่าย ฿2,560 · คืนเงินไม่หักซ้ำ",
    },
    toReceive: { amount: Money.of(2400), note: "รอรับ 1 รายการ" },
    toPay: {
      amount: Money.of(324260),
      note: "PO รอจ่าย 4 รายการ · ค้างคืนพนักงาน ฿2,260",
    },
  },
};

/** จอ 390px: การ์ดสองใบต่อแถว */
export const Phone: Story = { ...phone };

/** Manager: ไม่ส่งยอดยกมา เงินเข้า และยังไม่ได้รับ จึงเหลือเงินออกกับยังไม่ได้จ่าย */
export const OutOnly: Story = {
  args: { carried: undefined, received: undefined, toReceive: undefined },
};
