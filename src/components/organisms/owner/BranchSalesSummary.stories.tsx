import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import {
  phone,
  sampleDb,
} from "@/components/organisms/workspace/storyWorkspace";
import { today } from "@/lib/format";
import { seed } from "@/lib/store";
import { legacyDb } from "../../../../.storybook/fixtures";
import { BranchSalesSummary } from "./BranchSalesSummary";

const meta = {
  title: "Organisms/Owner/BranchSalesSummary",
  component: BranchSalesSummary,
  args: { db: sampleDb, period: today().slice(0, 7) },
  argTypes: { db: { control: false } },
} satisfies Meta<typeof BranchSalesSummary>;

export default meta;
type Story = StoryObj<typeof meta>;

/** สรุปยอดขายสาขา (ที่ Overview และ Finance ของโปรเจกต์): เปิดมาเป็นรายเดือน หนึ่งแถวต่อเดือน
 *  สาขา และสินค้า ใหม่สุดก่อน กับจำนวนที่สาขาจด แถว「รวม」ท้ายตารางรวมจำนวนของแถวที่กรองอยู่
 *  · สลับ「รายเดือน | รายวัน」(รายวันขึ้นวันที่พร้อมปี เช่น 24 ต.ค. 2569) · กรองตามวันที่ สาขา สินค้า
 *  · เส้นแบ่งคอลัมน์และแถวที่ชี้อยู่แบบ Accounting · หน้าละ 10 แถว พร้อมจำนวนทั้งหมดและปุ่มเปลี่ยนหน้าเมื่อเกิน 10 แถว */
export const Month: Story = {};

/** มุมมองปี: รายเดือนเป็นหนึ่งแถวต่อเดือนต่อสาขา */
export const Year: Story = { args: { period: today().slice(0, 4) } };

/** ยอดจากไฟล์เดิมที่ไม่บอกสาขา: แถว「ไม่ระบุสาขา」 อยู่ท้ายของวันนั้น */
export const LegacySales: Story = {
  args: { db: legacyDb(today()) },
};

/** ยังไม่มียอดขายในช่วงนี้ */
export const Empty: Story = { args: { db: seed } };

/** จอ 390px: ตารางเลื่อนในการ์ด หน้าไม่เลื่อนออกข้าง */
export const Phone: Story = { ...phone };
