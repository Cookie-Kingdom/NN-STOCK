import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";
import {
  WithWorkspace,
  dbFor,
  phone,
  sampleDb,
} from "@/components/organisms/workspace/storyWorkspace";
import type { AccountId } from "@/lib/accounts";
import { mutate, seed } from "@/lib/store";
import { today } from "@/lib/format";
import { importedAccountingDb } from "../../../../.storybook/fixtures";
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
 *  เงินเข้า เขียว · เงินออก แดง ไม่มีเครื่องหมาย · เงินคงเหลือ = ยอดยกมา + เงินเข้า − เงินออก; เงินเข้า/ออกเทียบเดือนก่อน)
 *  และยังค้างอยู่ ณ วันนี้ (ยังไม่ได้จ่าย สีเหลืองเมื่อมี พร้อมป้าย 「รอจ่าย n รายการ」) ·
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
 *  รายการจ่ายเงินขึ้นเองเป็นแถวของเจ้าของเงิน (โปรเจกต์หรือส่วนกลาง) สถานะจ่ายแล้ว มี 「แก้ไข」「ลบ」
 *  ของบันทึกต้นทาง (จ่ายเงิน ค่าใช้จ่ายของยอดขายสาขา ค่าส่งกล่องแจก: Owner แก้ได้ทุกบันทึก) และปุ่ม 「แนบเอกสาร」 เปิดฟอร์มแก้ไขของรายการจ่ายเงินนั้น (มีไฟล์แล้วเป็น 「เปิดเอกสาร」) (ค่าแรงสามคน ค่าเช่า ขนส่ง ค่ากล่องเข้าศาลาแดง ค่าส่งกล่องแจก) · ที่มาคือ
 *  ที่เลือกในฟอร์มจ่ายเงิน (ยิงโฆษณา = บัตรเครดิต · ค่าส่งกล่องของน้องฝน = พนักงานสำรองจ่าย)
 *  ไม่ได้เลือกคือเงินโอน · ตัวกรองที่มา 「Finance · จ่ายเงิน」 เลือกแถวกลุ่มนี้ · เงินที่จ่าย
 *  Foodiva / Chef House ถูก PO ตัดไปหมดจึงไม่มีแถวของตัวเอง ·
 *  กดเลข PO เพื่อไปหน้า Lots ที่ PO นั้น · แถวล่างคือยอดรวม ไม่รวมที่ยกเลิก: ยอดตาม PO
 *  และในช่องยอดรับ / จ่ายจริง รวมรับ (เฉพาะที่รับแล้ว) รวมจ่าย สุทธิ ·
 *  ใต้ตารางบอก 「แสดง n จาก m รายการ」 · ปุ่ม 「Download Excel」 ขวาสุดของแถบค้นหา โหลดไฟล์
 *  .xlsx ของทุกแถวที่ตรงตัวกรอง (ไม่ใช่แค่แถวที่แสดงในหน้าปัจจุบัน) ไม่มีแถวตรงตัวกรองปุ่มกดไม่ได้ */
export const Owner: Story = {};

/** The memoized chart keeps its heading in step with its controls. */
export const ChartSteps: Story = {
  play: async ({ canvas }) => {
    for (const name of ["รายวัน", "รายเดือน", "รายปี"]) {
      await userEvent.click(canvas.getByRole("radio", { name }));
      await expect(
        canvas.getByRole("heading", { name: `เงินเข้า–ออก${name}` }),
      ).toBeVisible();
    }
  },
};
export const ChartStepsDark: Story = {
  ...ChartSteps,
  globals: { theme: "dark" },
};

/** Original source cells, with native paid/received statuses and blank SKU/purpose. */
export const ImportedAccounting: Story = {
  parameters: { db: importedAccountingDb(today()) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByText("จ่ายแล้ว", { exact: true, selector: "span" }),
    ).toBeVisible();
    await expect(
      canvas.getByText("รับแล้ว", { exact: true, selector: "span" }),
    ).toBeVisible();
    await expect(
      canvas.queryByText("รอเคลียร์เงินสำรอง", { exact: true }),
    ).toBeNull();
    await expect(
      canvas.queryByText("รอยืนยันเหตุผลการโอน", { exact: true }),
    ).toBeNull();
  },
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

/** กด 「ยังไม่ได้เอกสาร (n)」: เหลือแต่รายจ่ายที่ยังขาดเอกสาร · ปุ่มในคอลัมน์ 「เอกสาร」 สลับ
 *  ได้เอกสาร / ยังไม่ได้เอกสาร ในแถว (รายรับ และ PO ที่ยังไม่ได้จ่าย ไม่มีปุ่ม) */
export const DocumentsPending: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      canvas.getByRole("button", { name: /^ยังไม่ได้เอกสาร \(/ }),
    );
    await expect(
      canvasElement.querySelector('tbody tr[data-direction="in"]'),
    ).toBeNull();
    await expect(
      canvas.queryByRole("button", { name: /^ได้เอกสาร$/ }),
    ).toBeNull();
  },
};

/** รับเงินค่าขายที่กรอก ยอดก่อน VAT ยอด VAT และค่า GP: แสดงใต้ยอดรับจริง (Excel แยกเป็นคอลัมน์) */
export const SalesParts: Story = {
  parameters: {
    db: mutate(
      seed,
      { role: "owner" },
      "income",
      {
        incomeType: "sales",
        channel: "lineMan",
        beforeVat: "10000",
        vat: "700",
        gp: "1070",
        amount: "9555.10",
      },
      "",
      today(),
    ),
  },
};

/** ยังไม่มี PO และไม่มีค่าใช้จ่าย */
export const Empty: Story = { parameters: { db: seed } };

/** จอ 390px: ตัวเลขเรียงสองคอลัมน์ (สุทธิเต็มแถว) ตัวกรองขึ้นบรรทัดใหม่ ตารางเหลือวันที่
 *  รายรับ / รายจ่าย รายการ ยอดรับ / จ่ายจริง สถานะ และแก้ไข / ลบ (ที่มา ผู้ขาย และเลขอ้างอิงอยู่ใต้รายการ
 *  คอลัมน์อื่นยังอยู่ใน Excel) แถวรวมนับเฉพาะคอลัมน์ที่เห็น */
export const Phone: Story = { ...phone };

/** 820px, a tablet held upright: where the wide tables fold their side columns away. */
const tablet = {
  parameters: {
    viewport: {
      options: {
        tablet: { name: "820px", styles: { width: "820px", height: "1180px" } },
      },
    },
  },
  globals: { viewport: { value: "tablet", isRotated: false } },
};

/** จอ 820px: ซ่อนประเภทสินค้า รายละเอียด / สเปก รายการของ Project และจำนวนซื้อ (ยังอยู่ใน Excel) */
export const Tablet: Story = { ...tablet };

/** Manager: เฉพาะรายจ่าย ไม่มียอดยกมา เงินเข้า คงเหลือ ตัวกรองรายรับ / รายจ่าย และยอดสุทธิ */
export const Manager: Story = {
  args: { account: "manager" },
  parameters: { db: dbFor("manager") },
  play: async ({ canvasElement }) => {
    await expect(canvasElement).not.toHaveTextContent(/รายรับ|เงินเข้า|สุทธิ/);
  },
};

export const ManagerPhone: Story = {
  ...phone,
  args: { account: "manager" },
  parameters: { ...phone.parameters, db: dbFor("manager") },
};
