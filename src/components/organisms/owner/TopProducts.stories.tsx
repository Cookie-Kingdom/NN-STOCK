import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Panel } from "@/components/atoms/Panel";
import { phone } from "@/components/organisms/workspace/storyWorkspace";
import { TopProducts, type ProductSale } from "./TopProducts";

const row = (
  id: string,
  name: string,
  unit: string,
  qty: number,
  price: number,
  cost: number | null,
): ProductSale => {
  const sales = qty * price;
  const gp = sales * 0.15;
  return {
    id,
    name,
    unit,
    qty,
    price,
    sales,
    gp,
    cost: cost === null ? null : qty * cost,
    profit: sales - gp - (cost === null ? 0 : qty * cost),
  };
};
const rows = [
  row("box", "กล่องมาตรฐาน", "กล่อง", 420, 350, 169),
  row("big", "กล่องใหญ่", "กล่อง", 120, 590, 320),
  row("tube", "น้ำพริกหลอด", "หลอด", 260, 60, 22),
  row("rice", "ข้าวเหนียว", "ห่อ", 300, 25, null),
  row("loss", "ชุดทดลอง", "ชุด", 40, 120, 115),
];

const meta = {
  title: "Organisms/Owner/TopProducts",
  component: TopProducts,
  args: { rows },
  decorators: [
    (Story) => (
      <Panel flush>
        <Story />
      </Panel>
    ),
  ],
} satisfies Meta<typeof TopProducts>;

export default meta;
type Story = StoryObj<typeof meta>;

/** เมนูขายดี: แท่งของแต่ละเมนูแบ่งเป็นต้นทุน (เทา) GP (เทาอ่อน) กำไร (สี 6) · ขวาคือกำไรและอัตรากำไร
 *  · ข้าวเหนียวยังไม่มีต้นทุน: บอก 「ยังไม่มีต้นทุน」 · ชุดทดลองขาดทุน: กำไรสีแดง */
export const Default: Story = {};

/** ยังไม่มียอดขาย */
export const Empty: Story = { args: { rows: [] } };

/** จอ 390px */
export const Phone: Story = { ...phone };

/** ช่วงนี้มีบันทึกขายที่ยังไม่จดเงิน: ทุกแถวขึ้น 「ยังคำนวณกำไรไม่ได้」 ไม่มีแถบเขียว ยอดเป็น
 *  「มูลค่าตามราคาเมนู」 · แถวที่ยังไม่มีต้นทุนมีปุ่ม 「เปิดสูตร」 */
export const MoneyMissing: Story = {
  args: { moneyMissing: true, onRecipe: () => {} },
};
