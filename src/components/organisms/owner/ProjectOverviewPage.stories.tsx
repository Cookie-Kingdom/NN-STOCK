import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import {
  WithWorkspace,
  phone,
  sampleDb,
} from "@/components/organisms/workspace/storyWorkspace";
import { seed } from "@/lib/store";
import { today } from "@/lib/format";
import { legacyDb, paragonFinanceDb } from "../../../../.storybook/fixtures";
import { ProjectOverviewPage } from "./ProjectOverviewPage";

const Overview = ({ project }: { project?: string }) => (
  <WithWorkspace>
    {(ws) => <ProjectOverviewPage ws={ws} project={project} />}
  </WithWorkspace>
);

const meta = {
  title: "Organisms/Owner/ProjectOverviewPage",
  component: Overview,
  parameters: { db: sampleDb },
} satisfies Meta<typeof Overview>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Overview ของ Project (ใต้หัวข้อ Project ในเมนู) เป็นหน้าของตัวเอง แยกจาก Overview ของร้าน:
 *  Financial Overview: การ์ดเงิน 6 ใบของ Project แบบเดียวกับ Accounting พร้อม Badge เทียบรายได้
 *  ไม่มีหัวรายได้ตัวใหญ่เหนือกราฟ · ไม่รวมเงินของบริษัทหรือโปรเจกต์อื่น
 *  สลับดูรายเดือนหรือรายปี · กราฟแท่งเลือกช่วงวันที่เองได้จากปฏิทินสองช่อง (เริ่มที่ช่วงของหน้า; เลือกรายวัน รายเดือน หรือรายปีได้ 「ค่าเริ่มต้น」 กลับไปค่าเดิม) ส่วนบนสีอ่อนของแท่งคือรายได้อื่น
 *  ตัวเลขของช่วง (กำไร สินค้าที่ขาย และสินค้าแจก) จากรายได้ถึงกำไร (ยอดขาย ต่อด้วยรายได้อื่น แล้วหักลงมา)
 *  ยอดขายแยกสาขา แยกช่องทางขาย รายได้อื่นแยกรายการ แล้วตามด้วย P&L
 *  · ไม่มีตารางแต่ละ Project · ไม่มีกล่องยังไม่ได้จด (รายการนั้นอยู่ที่กระดิ่งและ Daily Log)
 *  · กล่องที่ขายบอกยอดขายต่อกล่อง (นับทุกสินค้าของ「รายการสินค้า」 มีหลายสินค้าจะนับเป็นชิ้น)
 *  · ไม่มีการ์ดต้นทุนต่อกล่อง: ราคาและต้นทุนของสินค้าอยู่ที่ Settings ของโปรเจกต์ */
export const Owner: Story = {};

/** ยังไม่มีบันทึก: กราฟว่าง ย้อนเดือนไม่ได้ · ไม่มีกล่องที่ขาย: ยอดขายต่อกล่องเป็น — */
export const Empty: Story = { parameters: { db: seed } };

/** ยอดขายที่นำเข้าจากไฟล์เดิม (หลัง GP แล้ว): นับในรายได้ ไม่หัก GP ซ้ำ
 *  · ยอดขายแยกสาขา มีแถว 「ไม่ระบุสาขา」 เมื่อมียอดที่ไฟล์เดิมไม่บอกสาขา
 *  · ยอดขายแยกช่องทางขาย มีแถว 「ยอดเดิม (หลัง GP แล้ว)」 */
export const LegacySales: Story = { parameters: { db: legacyDb(today()) } };

/** โปรเจกต์อื่น: หน้าเดียวกัน เฉพาะเงินของโปรเจกต์นั้น · ไม่มีสินค้าที่ขาย สินค้าแจก ยอดขายแยกสาขา
 *  และสรุปยอดขายสาขา เพราะมาจากที่สาขาจด ซึ่งเป็นของ Nerdnuea x Delivery เท่านั้น */
export const Paragon: Story = {
  args: { project: "nn-x-prg" },
  parameters: { db: paragonFinanceDb(today()) },
};

/** จอ 390px: คอลัมน์เดียว */
export const Phone: Story = { ...phone };
