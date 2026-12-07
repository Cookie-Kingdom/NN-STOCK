import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import {
  phone,
  sampleDb,
} from "@/components/organisms/workspace/storyWorkspace";
import { today } from "@/lib/format";
import { seed } from "@/lib/store";
import { shopProject } from "@/lib/store/ledger";
import { PlTable } from "./PlTable";

const meta = {
  title: "Organisms/Owner/PlTable",
  component: PlTable,
  args: { db: sampleDb, month: today().slice(0, 7), full: true },
  argTypes: { db: { control: false } },
} satisfies Meta<typeof PlTable>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Owner: กลุ่มรายรับ (ยอดขาย, อื่นๆ, รวมรายรับ) กลุ่มรายจ่ายตามประเภทของฟอร์มรายจ่าย
 *  (หมวดเก่ารวมเข้าประเภทที่ใกล้ที่สุด, ประเภทที่ไม่มียอดทั้งสองช่วงไม่แสดง) รวมรายจ่าย
 *  กำไรจากการดำเนินงาน แล้วสินทรัพย์แยกบรรทัด · ค่าใช้จ่ายรายเดือนของช่วงที่ยังไม่มีรายการเป็นสีเหลือง
 *  · คอลัมน์「% ของรายได้รวม」ของช่วงนี้ (ซ่อนบนจอมือถือ) และหมายเหตุว่าเป็นตัวเลขประมาณ ไม่ใช่งบยื่นภาษี */
export const Full: Story = {};

/** ของโปรเจกต์: รายรับอื่นๆ นับเฉพาะที่จดให้โปรเจกต์นั้น ไม่รวมของบริษัทส่วนกลาง */
export const Project: Story = { args: { project: shopProject } };

/** ยังไม่มียอดขายและรายรับอื่นๆ: ไม่มีบรรทัดอื่นๆ ของรายรับ 「% ของรายได้รวม」เป็น — ทุกบรรทัด
 *  ไม่มี 0% หรือ NaN */
export const NoSales: Story = { args: { db: seed } };

/** Finance: ยอดจ่ายแยกประเภท ไม่มีกลุ่มรายรับ มีแต่ประเภท รวมยอดจ่าย และสินทรัพย์ */
export const Finance: Story = { args: { full: false } };

/** จอ 390px: ไม่มีคอลัมน์「% ของรายได้รวม」 */
export const Phone: Story = { ...phone };
