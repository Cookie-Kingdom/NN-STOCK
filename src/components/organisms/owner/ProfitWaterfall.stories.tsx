import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect } from "storybook/test";
import type { profitWaterfall } from "@/lib/store";
import { FigureCard } from "./PlTable";
import { ProfitWaterfall } from "./ProfitWaterfall";

type Waterfall = ReturnType<typeof profitWaterfall>;

/** `profitWaterfall`'s result for these figures, as the domain builds it. */
const waterfall = (
  gross: number,
  gp: number,
  cogs: number,
  opex?: number,
  cogsComplete = true,
): Waterfall => {
  const grossProfit = gross - gp - cogs;
  return {
    gross,
    gp,
    cogs,
    cogsComplete,
    grossProfit,
    opex: opex ?? null,
    net: opex === undefined ? null : grossProfit - opex,
    steps: [
      { key: "gross", label: "ยอดขาย", value: gross, type: "total" },
      { key: "gp", label: "GP", value: gp, type: "neg" },
      { key: "cogs", label: "ต้นทุนขาย", value: cogs, type: "neg" },
      {
        key: "grossProfit",
        label: "กำไรขั้นต้น",
        value: grossProfit,
        type: "total",
      },
      ...(opex === undefined
        ? []
        : [
            {
              key: "opex" as const,
              label: "ค่าใช้จ่าย",
              value: opex,
              type: "neg" as const,
            },
            {
              key: "net" as const,
              label: "กำไรสุทธิ",
              value: grossProfit - opex,
              type: "total" as const,
            },
          ]),
    ],
  };
};

const meta = {
  title: "Organisms/Owner/ProfitWaterfall",
  component: ProfitWaterfall,
  decorators: [
    (Story) => (
      <div className="max-w-xl">
        <FigureCard title="ยอดขายเหลือเป็นกำไรเท่าไร" note="เดือนนี้ถึงวันนี้">
          <Story />
        </FigureCard>
      </div>
    ),
  ],
  args: { data: waterfall(218050, 21805, 16225, 73240) },
} satisfies Meta<typeof ProfitWaterfall>;

export default meta;
type Story = StoryObj<typeof meta>;

/** ทั้งบริษัท / ทุกจุดขาย: ยอดขาย → GP → ต้นทุนขาย → กำไรขั้นต้น → ค่าใช้จ่าย → กำไรสุทธิ (สีกำไร)
 *  ตัวเลขบนแท่ง % ของยอดขายใต้ชื่อ */
export const Profit: Story = {};

/** มีรายได้อื่นในเดือน: แท่งเขียว 「รายได้อื่น」 ก่อนค่าใช้จ่าย กำไรสุทธิเท่ากับ KPI กำไรสุทธิเดือนนี้ */
export const WithOtherIncome: Story = {
  args: { otherIncome: 4662.35 },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("รายได้อื่น")).toBeInTheDocument();
    await expect(canvas.getByText("฿111,442.35")).toBeInTheDocument();
  },
};

/** ค่าใช้จ่ายเกินกำไรขั้นต้น: กำไรสุทธิติดลบ แท่งแดง ตัวเลขแดง */
export const NetBelowZero: Story = {
  args: { data: waterfall(19600, 0, 1425, 48000) },
};

/** จุดขายเดียว: ไม่หักค่าใช้จ่าย หยุดที่กำไรขั้นต้น และไม่มีแท่งรายได้อื่น */
export const PointLevel: Story = {
  args: { data: waterfall(111300, 11130, 8600), otherIncome: 4250 },
  play: async ({ canvas }) => {
    await expect(canvas.queryByText("กำไรสุทธิ")).toBeNull();
    await expect(canvas.queryByText("รายได้อื่น")).toBeNull();
  },
};

/** ต้นทุนบางรายการยังไม่มี: บรรทัดใต้กราฟบอก 「ต้นทุนขายยังไม่ครบ」 */
export const IncompleteCost: Story = {
  args: { data: waterfall(218050, 21805, 9100, 73240, false) },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/ต้นทุนขายยังไม่ครบ/)).toBeInTheDocument();
  },
};

/** ยังไม่มียอดขาย: 「ยังไม่มียอดขายในช่วงนี้」 */
export const Empty: Story = { args: { data: waterfall(0, 0, 0, 12000) } };
