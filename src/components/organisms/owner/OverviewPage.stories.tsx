import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import {
  WithWorkspace,
  phone,
  sampleDb,
} from "@/components/organisms/workspace/storyWorkspace";
import { seed } from "@/lib/store";
import { today } from "@/lib/format";
import { legacyDb } from "../../../../.storybook/fixtures";
import { OverviewPage } from "./OverviewPage";

const Overview = () => (
  <WithWorkspace>{(ws) => <OverviewPage ws={ws} />}</WithWorkspace>
);

const meta = {
  title: "Organisms/Owner/OverviewPage",
  component: Overview,
  parameters: { db: sampleDb },
} satisfies Meta<typeof Overview>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Owner (decision 005): ตามเดือน/ปีที่เลือก
 *  · KPI 6 ช่องพร้อมป้าย จริง / ประมาณการ / ยังไม่ครบ: ยอดขาย (หลังหัก GP) กำไรขั้นต้น กำไรสุทธิ
 *  ค้างรับจากช่องทาง เงินในบัญชีบริษัท มูลค่าสต๊อก (มือถือ 2 คอลัมน์ แท็บเล็ต 3 จอกว้าง 6)
 *  · กราฟยอดขายแท่งซ้อนสีละช่องทาง ปรับช่วงเองได้ มีตารางรายเดือนใต้กราฟ
 *  · เมนูขายดี ยอดขายตามจุดขาย เงินในบัญชีบริษัท (กราฟเส้น) รายการที่ต้องตาม (กดแล้วเปิดแบบกระดิ่ง)
 *  · ตารางรายได้ตามช่องทาง: ยอดขาย GP ควรได้รับ สถานะเงิน · รายได้อื่นแยกรายการเมื่อมี
 *  · ไม่มีสรุปเงิน รายได้แต่ละโปรเจกต์ จากรายได้ถึงกำไร ยอดขายแยกสาขาแบบเดิม */
export const Owner: Story = {};

/** ยังไม่มีบันทึก: กราฟว่าง ย้อนเดือนไม่ได้ ทุกยอดเป็น ฿0 · เมนูขายดีและรายการที่ต้องตามว่าง */
export const Empty: Story = { parameters: { db: seed } };

/** ยอดขายที่นำเข้าจากไฟล์เดิม (หลัง GP แล้ว): แถว 「ยอดเดิม」 สีเทาในกราฟและตาราง ไม่หัก GP ซ้ำ
 *  · ยอดขายตามจุดขาย มีแถว 「ไม่ระบุสาขา」 เมื่อไฟล์เดิมไม่บอกสาขา */
export const LegacySales: Story = { parameters: { db: legacyDb(today()) } };

/** จอ 390px: คอลัมน์เดียว KPI สองคอลัมน์ */
export const Phone: Story = { ...phone };
