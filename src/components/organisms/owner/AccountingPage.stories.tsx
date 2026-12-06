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

/** Owner: การ์ดเงินของเดือนนี้ (ยอดยกมา · เงินเข้า เขียวมี + · เงินออก แดงมี − ·
 *  เงินคงเหลือ = ยอดยกมา + เงินเข้า − เงินออก มี Badge % ต่างจากเดือนที่แล้ว) ไม่มีคำอธิบายใต้ตัวเลข
 *  และ 「ค้างจ่าย」 ณ วันนี้ (ยอดของรายการในแท็บค้างชำระ สีเหลืองเมื่อมี ใต้ตัวเลขบอกแค่ n รายการ) ·
 *  ตารางมีแค่ วันที่ · รายรับ / รายจ่าย · รายการ · เงินเข้า · เงินออก · คงเหลือ (คงเหลือคิดจากทั้งบัญชี ไม่เปลี่ยนตามตัวกรอง;
 *  รายการรอจ่าย นับยอดที่ตั้งไว้ เป็นตัวเลขสีเหลือง เงินเข้าสีเขียว เงินออกสีแดง ไม่แสดงรายการที่ยกเลิก)
 *  คอลัมน์ Project ต่อจากรายการ · ช่องในตารางมีแค่ข้อความของหัวคอลัมน์ (ไม่มี SKU ใต้ชื่อรายการ)
 *  รายละเอียดอื่นอยู่ในปุ่ม 「รายละเอียด」 · คอลัมน์ 「รายรับ / รายจ่าย」 ต่อจากวันที่
 *  กรองได้จากช่องใต้หัวคอลัมน์เท่านั้น · แถวรายรับ (ค่าสปอนเซอร์ ดอกเบี้ยรับ เงินโอนจาก LINE MAN)
 *  ยอดเป็น +฿ สีเขียว ไม่มีที่มา จำนวน และยอดตาม PO ·
 *  ค้นหา · แถวตัวกรองใต้หัวตาราง คอลัมน์ละช่อง (เลือกจากค่าที่มี
 *  พิมพ์คำ หรือพิมพ์ยอดขั้นต่ำ) ·
 *  PO เนื้อ และ PO รมควัน ขึ้นเองเป็น 「PO เนื้อ」 กับ 「PO รมควัน」 (ยอดจ่ายจริงจากจ่ายเงินให้ผู้ขาย
 *  ตัดใบเก่าก่อน: PO รมควันแรกจ่ายแล้ว PO เนื้อแรกจ่ายไปครึ่งหนึ่งจึงรอจ่าย) ·
 *  ค่าใช้จ่ายที่จดเองครบทุกสถานะ กระดาษ A4 สองครั้งได้ SKU เดียวกัน (ดูในรายละเอียด) ·
 *  รายการจ่ายเงินจากหน้า Finance ขึ้นเองเป็นแถวของโปรเจกต์ สถานะจ่ายแล้ว มี 「แก้ไข」「ลบ」
 *  ของบันทึกต้นทาง (จ่ายเงิน ค่าใช้จ่ายของยอดขายสาขา ค่าส่งกล่องแจก: Owner แก้ได้ทุกบันทึก) และปุ่ม 「แนบเอกสาร」 เปิดฟอร์มแก้ไขของรายการจ่ายเงินนั้น (มีไฟล์แล้วเป็น 「เปิดเอกสาร」) (ค่าแรงสามคน ค่าเช่า ขนส่ง ค่ากล่องเข้าศาลาแดง ค่าส่งกล่องแจก) · ที่มาคือ
 *  ที่เลือกในฟอร์มจ่ายเงิน (ยิงโฆษณา = บัตรเครดิต · ค่าส่งกล่องของน้องฝน = พนักงานสำรองจ่าย)
 *  ไม่ได้เลือกคือเงินโอน · ตัวกรองที่มา 「Finance · จ่ายเงิน」 เลือกแถวกลุ่มนี้ · เงินที่จ่าย
 *  Foodiva / Chef House ถูก PO ตัดไปหมดจึงไม่มีแถวของตัวเอง ·
 *  กดเลข PO เพื่อไปหน้า Lots ที่ PO นั้น · แถวล่างคือยอดรวม ไม่รวมที่ยกเลิก: ยอดตาม PO
 *  และในช่องยอดรับ / จ่ายจริง รวมรับ (เฉพาะที่รับแล้ว) รวมจ่าย สุทธิ ·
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

const tab = (name: string): Story => ({
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("radio", { name }));
  },
});
/** 「ค้างชำระ」: PO ที่ยังจ่ายไม่ครบ และค่าใช้จ่ายรอจ่าย พร้อมปุ่ม 「จ่ายเงิน」 */
export const Payables = tab("ค้างชำระ");
/** 「กำไรขาดทุน」: P&L ของเดือน เลือกโปรเจกต์ได้ เงินเข้าออกจริงช่วงเดียวกัน และแยกตามโปรเจกต์ */
export const ProfitAndLoss = tab("กำไรขาดทุน");
/** 「สินทรัพย์」: ค่าใช้จ่ายประเภทสินทรัพย์ ราคาทุนรวมและแยกตามสถานที่ */
export const Assets = tab("สินทรัพย์");
