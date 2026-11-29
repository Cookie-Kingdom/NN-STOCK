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

/** Owner: การ์ดเงินชุดเดียวกับหน้า Finance (`MoneySummary`) คิดจากตารางเสมอ: เดือนนี้ (ยอดยกมา ·
 *  เงินเข้า เขียวมี + · เงินออก แดงมี − · เงินคงเหลือ = ยอดยกมา + เงินเข้า − เงินออก; เงินเข้า/ออกเทียบเดือนก่อน)
 *  และยังค้างอยู่ ณ วันนี้ (ยังไม่ได้รับ · ยังไม่ได้จ่าย = ยอดของ PO ที่ยังรอจ่าย สีเหลืองเมื่อมี) ·
 *  กราฟ 「เงินเข้า–ออก」 (ตารางใต้กราฟเป็นรายเดือนเสมอ) เลือกช่วงวันที่จากปฏิทินสองช่อง (เริ่มที่ 6 เดือนล่าสุด; เลือกรายวัน รายเดือน หรือรายปีได้ 「ค่าเริ่มต้น」 กลับไปค่าเดิม) อ่านทั้งบัญชี ไม่เปลี่ยนตามตัวกรอง · แตะแท่งเพื่อดูตัวเลข แตะนอกกราฟเพื่อปิด ·
 *  คอลัมน์ 「รายรับ / รายจ่าย」 ต่อจากวันที่ และตัวเลือก ทั้งหมด / รายรับ / รายจ่าย ข้างช่องค้นหา
 *  (ตัวกรองเดียวกับช่องใต้หัวคอลัมน์) · แถวรายรับ (ค่าสปอนเซอร์ ดอกเบี้ยรับ เงินโอนจาก LINE MAN)
 *  ยอดเป็น +฿ สีเขียวเมื่อรับแล้ว สถานะ รอรับ / รับแล้ว ไม่มีที่มา จำนวน และยอดตาม PO ·
 *  ค้นหา · แถวตัวกรองใต้หัวตาราง คอลัมน์ละช่อง (เลือกจากค่าที่มี
 *  พิมพ์คำ หรือพิมพ์ยอดขั้นต่ำ) และปุ่ม 「PO รอจ่าย (n)」
 *  ที่ตั้ง ที่มา = PO กับ สถานะ = รอจ่าย ในคลิกเดียว (กดซ้ำเพื่อล้าง) ·
 *  PO เนื้อ และ PO รมควัน ขึ้นเองเป็น 「PO เนื้อ」 กับ 「PO รมควัน」 (ยอดจ่ายจริงจากจ่ายเงินให้ผู้ขาย
 *  ตัดใบเก่าก่อน: PO รมควันแรกจ่ายแล้ว PO เนื้อแรกจ่ายไปครึ่งหนึ่งจึงรอจ่าย) ·
 *  ค่าใช้จ่ายที่จดเองครบทุกสถานะ กระดาษ A4 สองครั้งได้ SKU เดียวกัน (ใต้ชื่อรายการ) ·
 *  รายการจ่ายเงินจากหน้า Finance ขึ้นเองเป็นแถวของโปรเจกต์ สถานะจ่ายแล้ว มี 「แก้ไข」「ลบ」
 *  ของบันทึกต้นทาง (จ่ายเงิน ค่าใช้จ่ายของยอดขายสาขา ค่าส่งกล่องแจก: Owner แก้ได้ทุกบันทึก) และปุ่ม 「แนบเอกสาร」 เปิดฟอร์มแก้ไขของรายการจ่ายเงินนั้น (มีไฟล์แล้วเป็น 「เปิดเอกสาร」) (ค่าแรงสามคน ค่าเช่า ขนส่ง ค่ากล่องเข้าศาลาแดง ค่าส่งกล่องแจก) · ที่มาคือ
 *  ที่เลือกในฟอร์มจ่ายเงิน (ยิงโฆษณา = บัตรเครดิต · ค่าส่งกล่องของน้องฝน = พนักงานสำรองจ่าย)
 *  ไม่ได้เลือกคือเงินโอน · ตัวกรองที่มา 「Finance · จ่ายเงิน」 เลือกแถวกลุ่มนี้ · เงินที่จ่าย
 *  Foodiva / Chef House ถูก PO ตัดไปหมดจึงไม่มีแถวของตัวเอง ·
 *  กดเลข PO เพื่อไปหน้า Lots ที่ PO นั้น · แถวล่างคือยอดรวม ไม่รวมที่ยกเลิก: ยอดตาม PO
 *  และในช่องยอดรับ / จ่ายจริง รวมรับ (เฉพาะที่รับแล้ว) รวมจ่าย สุทธิ ·
 *  ใต้ตารางบอก 「แสดง n จาก m รายการ」 · ปุ่ม 「Download Excel」 ขวาสุดของแถบค้นหา โหลดไฟล์
 *  .xlsx ของทุกแถวที่ตรงตัวกรอง (ไม่ใช่แค่ 20 แถวที่แสดง) ไม่มีแถวตรงตัวกรองปุ่มกดไม่ได้ */
export const Owner: Story = {};

/** Original source/status labels, supplier and intentionally blank SKU/purpose. */
export const ImportedAccounting: Story = {
  parameters: { db: importedAccountingDb(today()) },
};

/** Opening 1,000 + receipts 300 - company spend 100 - staff spend 40 = 1,160; staff is still owed 40. */
export const OpeningCash: Story = {
  parameters: { db: cashOpeningDb(today()) },
};

/** กด 「รายรับ」 ข้างช่องค้นหา: เหลือแต่แถวรายรับ ช่องกรองใต้หัว 「รายรับ / รายจ่าย」 เปลี่ยนตาม
 *  รวมจ่ายเป็น ฿0 สุทธิเท่ากับรวมรับ · ตัวเลขและกราฟด้านบนไม่เปลี่ยน */
export const Income: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("radio", { name: "รายรับ" }));
    await expect(
      canvasElement.querySelectorAll('tbody tr[data-direction="in"]').length,
    ).toBeGreaterThan(0);
    await expect(
      canvasElement.querySelector('tbody tr[data-direction="out"]'),
    ).toBeNull();
  },
};

/** กด 「PO รอจ่าย」 แล้วพิมพ์ยอดขั้นต่ำใต้ 「ยอดตาม PO」: ตัวกรองทั้งสามใช้ร่วมกัน ยอดรวมและ
 *  「n จาก m รายการ」 ตามแถวที่เหลือ · มีปุ่ม 「ล้างตัวกรอง」 ข้างช่องค้นหา */
export const Filtered: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: /^PO รอจ่าย/ }));
    await userEvent.type(canvas.getByLabelText(/^กรอง ยอดตาม PO/), "1");
    await expect(
      canvas.getByRole("button", { name: "ล้างตัวกรอง" }),
    ).toBeVisible();
  },
};

/** ยังไม่มี PO และไม่มีค่าใช้จ่าย */
export const Empty: Story = { parameters: { db: seed } };

/** จอ 390px: ตัวเลขเรียงสองคอลัมน์ (สุทธิเต็มแถว) ตัวกรองขึ้นบรรทัดใหม่ ตารางเลื่อนซ้ายขวา */
export const Phone: Story = { ...phone };

/** The row of a hand-jotted expense, its 「แก้ไข」 pressed. */
const editExpense = async (canvasElement: HTMLElement) => {
  const row = (await within(canvasElement).findByText("QT-0315")).closest(
    "tr",
  )!;
  await userEvent.click(within(row).getByRole("button", { name: "แก้ไข" }));
  return within(canvasElement);
};

/** กด 「แก้ไข」 ที่แถวค่าใช้จ่าย QT-0315: ทุกช่องของแถวเป็นช่องกรอกในตาราง (วันที่ ที่มา เลขที่อ้างอิง
 *  ประเภท รายการ รายละเอียด ผู้ขาย รายการของ Project จำนวน ยอด สถานะ) ช่องที่ตารางไม่มีคอลัมน์
 *  (คลัง ลิงก์ หมายเหตุ) อยู่บรรทัดใต้แถว พร้อม 「แก้ในฟอร์ม」 สำหรับไฟล์แนบ · พิมพ์รายละเอียดแล้ว
 *  「✓ บันทึก」: แถวกลับเป็นตัวอักษร ค่าใหม่ขึ้นทันที */
export const EditRow: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await editExpense(canvasElement);
    await userEvent.type(
      canvas.getByRole("textbox", { name: "รายละเอียด / สเปก" }),
      "บดหยาบ",
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "บันทึก บันทึกค่าใช้จ่าย" }),
    );
    await expect(await canvas.findByText("บดหยาบ")).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: "บันทึก บันทึกค่าใช้จ่าย" }),
    ).toBeNull();
  },
};

/** พิมพ์แล้ว 「✕ ยกเลิก」: แถวกลับเป็นค่าเดิม ไม่มีการบันทึก */
export const CancelEdit: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await editExpense(canvasElement);
    await userEvent.type(
      canvas.getByRole("textbox", { name: "รายละเอียด / สเปก" }),
      "บดหยาบ",
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "ยกเลิก บันทึกค่าใช้จ่าย" }),
    );
    await expect(canvas.queryByText("บดหยาบ")).toBeNull();
  },
};

/** จำนวนซื้อที่ไม่ใช่ตัวเลขแล้ว 「✓ บันทึก」: ข้อความสีแดงของเว็บขึ้นใต้ปุ่ม แถวยังเปิดอยู่ */
export const RefusedEdit: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await editExpense(canvasElement);
    const count = canvas.getByRole("textbox", { name: "จำนวนซื้อ" });
    await userEvent.clear(count);
    await userEvent.type(count, "ห้า");
    await userEvent.click(
      canvas.getByRole("button", { name: "บันทึก บันทึกค่าใช้จ่าย" }),
    );
    await expect(
      canvas.getByRole("button", { name: "บันทึก บันทึกค่าใช้จ่าย" }),
    ).toBeVisible();
    await expect(
      canvas.getByRole("textbox", { name: "จำนวนซื้อ" }),
    ).toHaveValue("ห้า");
  },
};
