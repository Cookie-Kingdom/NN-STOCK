import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";
import {
  WithWorkspace,
  phone,
  sampleDb,
} from "@/components/organisms/workspace/storyWorkspace";
import type { AccountId } from "@/lib/accounts";
import { seed } from "@/lib/store";
import { today } from "@/lib/format";
import {
  cashOpeningDb,
  importedAccountingDb,
} from "../../../../.storybook/fixtures";
import { AccountingPage } from "./AccountingPage";

const Accounting = ({ account }: { account: AccountId }) => (
  <WithWorkspace account={account}>
    {(ws) => <AccountingPage ws={ws} />}
  </WithWorkspace>
);

const meta = {
  title: "Organisms/Owner/AccountingPage",
  component: Accounting,
  args: { account: "owner" },
  argTypes: { account: { control: false } },
  parameters: { db: sampleDb },
} satisfies Meta<typeof Accounting>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Owner: การ์ดเงินของเดือนนี้ (ยอดยกมา · เงินเข้า เขียวไม่มีเครื่องหมาย · เงินออก แดงไม่มีเครื่องหมาย ·
 *  เงินคงเหลือ = ยอดยกมา + เงินเข้า − เงินออก มี Badge % ต่างจากเดือนที่แล้ว;
 *  ยอดยกมา เงินคงเหลือ และคงเหลือไม่มี + เลย: ไม่ติดลบสีน้ำเงิน ติดลบสีแดงมี −) ไม่มีคำอธิบายใต้ตัวเลข
 *  ไม่มีการ์ดค้างจ่าย (เงินค้างอยู่ในแท็บค้างชำระ) ·
 *  ตารางมีแค่ วันที่ · รายรับ / รายจ่าย · รายการ · เงินเข้า · เงินออก · คงเหลือ (คงเหลือคิดจากทั้งบัญชี ไม่เปลี่ยนตามตัวกรอง;
 *  มีแต่เงินที่เข้าออกจริง ไม่มีแถวรอจ่าย เงินเข้าสีเขียว เงินออกสีแดง ไม่แสดงรายการที่ยกเลิก)
 *  คอลัมน์โปรเจกต์ต่อจากรายการ · ช่องในตารางมีแค่ข้อความของหัวคอลัมน์ (ไม่มี SKU ใต้ชื่อรายการ)
 *  รายละเอียดอื่นอยู่ในปุ่ม 「รายละเอียด」 · คอลัมน์ 「รายรับ / รายจ่าย」 ต่อจากวันที่
 *  กรองได้จากช่องใต้หัวคอลัมน์เท่านั้น · แถวรายรับ (ค่าสปอนเซอร์ ดอกเบี้ยรับ เงินโอนจาก LINE MAN)
 *  ยอดอยู่ในช่องเงินเข้า สีเขียวไม่มี + ไม่มีที่มา จำนวน และยอดตาม PO ·
 *  ค้นหา · แถวตัวกรองใต้หัวตาราง คอลัมน์ละช่อง (เลือกจากค่าที่มี
 *  พิมพ์คำ หรือพิมพ์ยอดขั้นต่ำ) ·
 *  PO และค้างชำระไม่ขึ้นเป็นแถว: การจ่ายแต่ละครั้งเป็นแถวรายจ่ายของวันที่จ่าย ชื่อและประเภทตาม PO /
 *  ค้างชำระนั้น (จ่ายให้ผู้ขายตัด PO ใบเก่าก่อน: PO รมควันแรกจ่ายครบ PO เนื้อแรกจ่ายมัดจำครึ่งหนึ่ง ·
 *  ค่าซ่อมตู้แช่จ่ายงวดแรก · เครื่องชั่งดิจิทัลจ่ายครบ) ·
 *  กระดาษ A4 สองครั้งได้ SKU เดียวกัน (ดูในรายละเอียด) ·
 *  รายการจ่ายเงินจากหน้า Finance ขึ้นเองเป็นแถวของโปรเจกต์ สถานะจ่ายแล้ว มี 「แก้ไข」「ลบ」
 *  ของบันทึกต้นทาง (จ่ายเงิน ค่าใช้จ่ายของยอดขายสาขา ค่าส่งกล่องแจก: Owner แก้ได้ทุกบันทึก) และปุ่ม 「แนบเอกสาร」 เปิดฟอร์มแก้ไขของรายการจ่ายเงินนั้น (มีไฟล์แล้วเป็น 「เปิดเอกสาร」) (ค่าแรงสามคน ค่าเช่า ขนส่ง ค่ากล่องเข้าศาลาแดง ค่าส่งกล่องแจก) · ที่มาคือ
 *  ที่เลือกในฟอร์มจ่ายเงิน (ยิงโฆษณา = บัตรเครดิต)
 *  ไม่ได้เลือกคือเงินโอน · ตัวกรองที่มา 「Finance · จ่ายเงิน」 เลือกแถวกลุ่มนี้ · เงินที่จ่าย
 *  Foodiva / Chef House ถูก PO ตัดไปหมดจึงไม่มีแถวส่วนที่เหลือ ·
 *  แถวล่างคือยอดรวม: รวมเงินเข้า รวมเงินออก สุทธิ ·
 *  ใต้ตารางบอก 「แสดง n จาก m รายการ」 · ปุ่ม 「Download Excel」 ขวาสุดของแถบค้นหา โหลดไฟล์
 *  .xlsx ของทุกแถวที่ตรงตัวกรอง (ไม่ใช่แค่แถวที่แสดงในหน้าปัจจุบัน) ไม่มีแถวตรงตัวกรองปุ่มกดไม่ได้ */
export const Owner: Story = {};

/** Original source cells, with native paid/received statuses and blank SKU/purpose. */
export const ImportedAccounting: Story = {
  parameters: { db: importedAccountingDb(today()) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.queryByText("รอเคลียร์เงินสำรอง", { exact: true }),
    ).toBeNull();
    await expect(
      canvas.queryByText("รอยืนยันเหตุผลการโอน", { exact: true }),
    ).toBeNull();
  },
};

/** Opening 1,000 + receipts 300 - company spend 100 - staff spend 40 = 1,160. */
export const OpeningCash: Story = {
  parameters: { db: cashOpeningDb(today()) },
};

/** พิมพ์ยอดขั้นต่ำใต้ 「เงินออก」: ยอดรวมและ 「n จาก m รายการ」 ตามแถวที่เหลือ ·
 *  มีปุ่ม 「ล้างตัวกรอง」 ข้างช่องค้นหา */
export const Filtered: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText(/^กรอง เงินออก/), "1");
    await expect(
      canvas.getByRole("button", { name: "ล้างตัวกรอง" }),
    ).toBeVisible();
  },
};

/** ยังไม่มี PO และไม่มีค่าใช้จ่าย */
export const Empty: Story = { parameters: { db: seed } };

/** จอ 390px: ตัวเลขเรียงสองคอลัมน์ (สุทธิเต็มแถว) ตัวกรองขึ้นบรรทัดใหม่ ตารางเลื่อนซ้ายขวา */
export const Phone: Story = { ...phone };

/** 「รายละเอียด」 ของแถวแรก: ช่องที่ตารางไม่แสดง แยกตามชนิดแถว (PO · ค่าใช้จ่าย · รายรับ · Finance) */
export const RowDetail: Story = {
  tags: ["!autodocs"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      canvas.getAllByRole("button", { name: "รายละเอียด" })[0],
    );
  },
};

// Each section is its own address; the story's router does not move, so it opens on one.
const tab = (section: string): Story => ({
  parameters: {
    nextjs: { navigation: { pathname: `/owner/accounting/${section}` } },
  },
});
/** 「ค้างชำระ」: ไม่มีการ์ดสรุป · ตาราง PO ที่ยังจ่ายไม่ครบ (ประเภทเป็นข้อความ 「ใบสั่งซื้อ」 ไม่มี Badge)
 *  คอลัมน์ 「ยอดค้าง」 (เต็มยอดของ PO) และ 「คงเหลือ」 พร้อมปุ่ม 「ชำระยอดค้าง」 · แถวท้ายรวมจำนวนรายการ
 *  ยอดค้าง และคงเหลือ (สีเหลืองเมื่อยังค้าง) · ตาราง 「รายการปิดยอด」 ของ PO ที่จ่ายครบ คอลัมน์ 「ยอดชำระ」
 *  ยอดรวมสีน้ำเงิน มีปุ่ม 「แก้ไข」 และ 「กู้คืน」 (ไอคอนสีน้ำเงิน) */
export const Payables = tab("payables");
/** 「กำไรขาดทุน」: P&L ของเดือน เลือกโปรเจกต์ได้ และแยกตามโปรเจกต์ */
export const ProfitAndLoss = tab("pl");
/** 「สินทรัพย์」: ค่าใช้จ่ายประเภทสินทรัพย์ ราคาทุนรวมและแยกตามสถานที่ */
export const Assets = tab("assets");
