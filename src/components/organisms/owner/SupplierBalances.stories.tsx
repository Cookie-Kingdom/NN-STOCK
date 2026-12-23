import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import {
  phone,
  sampleDb,
} from "@/components/organisms/workspace/storyWorkspace";
import { supplierBalances } from "@/lib/store";
import { SupplierBalances } from "./SupplierBalances";

const meta = {
  title: "Organisms/Owner/SupplierBalances",
  component: SupplierBalances,
  args: { balances: supplierBalances(sampleDb, "") },
  argTypes: { balances: { control: false } },
} satisfies Meta<typeof SupplierBalances>;

export default meta;
type Story = StoryObj<typeof meta>;

/** ยอดค้างจ่ายแยกผู้ขาย / ผู้ให้บริการ (ของบริษัทที่ Accounting ของร้านที่ Finance): ยอดตามใบ
 *  จ่ายแล้ว ค้างจ่าย · เหลือง = ยังไม่ครบ เขียว = จ่ายครบแล้ว */
export const Default: Story = {};

/** ยังไม่มีใบจากผู้ขาย / ผู้ให้บริการ */
export const Empty: Story = { args: { balances: [] } };

/** จอ 390px: ยอดตามใบและจ่ายแล้วพับอยู่ใต้ชื่อ */
export const Phone: Story = { ...phone };
