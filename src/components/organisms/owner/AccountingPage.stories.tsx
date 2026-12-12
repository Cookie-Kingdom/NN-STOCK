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
 *  คอลัมน์โปรเจกต์ต่อจากรายการ · ช่องในตารางมีแค่ข้อความของหัวคอลัมน์ (ไม่มีรหัสใต้ชื่อรายการ)
 *  รายละเอียดอื่นอยู่ในปุ่ม 「รายละเอียด」 (ไม่มีถังขยะในแถว: 「ลบ」 อยู่ในรายละเอียด UX-12 รวมทั้งการจ่ายเงิน) ·
 *  คอลัมน์ 「รายรับ / รายจ่าย」 ต่อจากวันที่
 *  กรองได้จากช่องใต้หัวคอลัมน์เท่านั้น · แถวรายรับ (ประเภท ยอดขาย / อื่นๆ)
 *  ยอดอยู่ในช่องเงินเข้า สีเขียวไม่มี + ไม่มีที่มา จำนวน และยอดตาม PO ·
 *  ค้นหา · แถวตัวกรองใต้หัวตาราง คอลัมน์ละช่อง (เลือกจากค่าที่มี
 *  พิมพ์คำ หรือพิมพ์ยอดขั้นต่ำ) ·
 *  PO และค้างชำระไม่ขึ้นเป็นแถว: การจ่ายแต่ละครั้งเป็นแถวรายจ่ายของวันที่จ่าย ชื่อและประเภทตาม PO /
 *  ค้างชำระนั้น (จ่ายให้ผู้ขายตัด PO ใบเก่าก่อน: PO รมควันแรกจ่ายครบ PO เนื้อแรกจ่ายมัดจำครึ่งหนึ่ง ·
 *  ค่าซ่อมตู้แช่จ่ายงวดแรก · เครื่องชั่งดิจิทัลจ่ายครบ) ·
 *  กระดาษ A4 (ประเภทอื่นๆ) ไม่มีรหัส ·
 *  รายการจ่ายเงินจากหน้า Finance ขึ้นเองเป็นแถวของโปรเจกต์ สถานะจ่ายแล้ว ปุ่ม 「รายละเอียด」
 *  เปิดเป็นฟอร์มรายจ่ายอ่านอย่างเดียว (เหมือนค่าใช้จ่ายของยอดขายสาขาและค่าส่งกล่องแจก) ในฟอร์มมีปุ่ม 「ลบ」 ของบันทึกจ่ายเงินต้นทาง (ค่าแรงสามคน ค่าเช่า ขนส่ง ค่ากล่องเข้าศาลาแดง ค่าส่งกล่องแจก) · ที่มาคือ
 *  ที่เลือกในฟอร์มจ่ายเงิน (ยิงโฆษณา = บัตรเครดิต)
 *  ไม่ได้เลือกคือเงินโอน · ตัวกรองที่มา 「Finance · จ่ายเงิน」 เลือกแถวกลุ่มนี้ · เงินที่จ่าย
 *  Foodiva / Chef House ถูก PO ตัดไปหมดจึงไม่มีแถวส่วนที่เหลือ ·
 *  แถวล่างคือยอดรวม: รวมเงินเข้า รวมเงินออก สุทธิ ·
 *  ใต้ตารางบอก 「แสดง n จาก m รายการ」 · ปุ่ม 「Download Excel」 ขวาสุดของแถบค้นหา โหลดไฟล์
 *  .xlsx ของทุกแถวที่ตรงตัวกรอง (ไม่ใช่แค่แถวที่แสดงในหน้าปัจจุบัน) ไม่มีแถวตรงตัวกรองปุ่มกดไม่ได้ */
export const Owner: Story = {};

/** Original source cells, with native paid/received statuses and blank code/purpose. */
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
/** 「งบกำไรขาดทุน」: งบของเดือนเทียบเดือนก่อน + % ยอดขาย · ยอดขาย (แยกช่องทาง ก่อนหัก GP) หัก GP
 *  หักต้นทุนขายตามสูตร = กำไรขั้นต้น · ค่าใช้จ่ายดำเนินงานตามหมวด (ไม่มีวัตถุดิบ บรรจุภัณฑ์ เนื้อ ค่ารม
 *  สินทรัพย์) ค่าแรงพนักงาน ค่าเสื่อมราคา Waste · รวมค่าใช้จ่าย · กำไร (ขาดทุน) สุทธิ (น้ำเงินเมื่อไม่ติดลบ) ·
 *  ข้างงบมีการ์ดเงินสดเข้าออกจริง (เข้าเขียว ออกแดง ไม่มีเครื่องหมาย) · ใต้งบ 「กำไรแยกสาขา」 และแยกตามโปรเจกต์ */
export const ProfitAndLoss = tab("pl");
/** 「สินทรัพย์」: แถบบนมีตัวเลือกเดือน / ปี และปุ่ม 「รายการสินทรัพย์」 · การ์ดราคาทุนสินทรัพย์ที่ใช้อยู่
 *  ค่าเสื่อมราคางวดนี้ (เข้างบกำไรขาดทุน) ค่าเสื่อมราคาสะสม (แดง) มูลค่าตามบัญชีคงเหลือ (น้ำเงิน) และแยกตามสถานที่ ·
 *  「ทะเบียนสินทรัพย์」 แถวละสินทรัพย์: เริ่มใช้งาน · รายการ (ประเภท · รหัส) · สถานที่ · ราคาทุน (ซาก) · อายุ (เดือน)
 *  · ค่าเสื่อม/เดือน · ค่าเสื่อมสะสม · มูลค่าคงเหลือ · สถานะ (ใช้งาน / ยังไม่เริ่มใช้ / ตัดครบแล้ว / ขาย / ตัดแล้ว)
 *  · ปุ่มรายละเอียด; ยังไม่ตั้งอายุ = — ไม่คิดค่าเสื่อม · ไม่มีคอลัมน์โปรเจกต์ */
export const Assets = tab("assets");

/** The sample's assets with a useful life: ตู้เย็น 2 ปี, เครื่องซีลสูญญากาศ 5 ปี. */
const withLives = {
  ...sampleDb,
  config: {
    ...sampleDb.config,
    skuNames: JSON.stringify(
      (JSON.parse(sampleDb.config.skuNames || "[]") as { name: string }[]).map(
        (row) => ({
          ...row,
          life:
            (
              { ตู้เย็น: "2", เครื่องซีลสูญญากาศ: "5" } as Record<
                string,
                string
              >
            )[row.name] ?? "",
        }),
      ),
    ),
  },
};
/** 「สินทรัพย์」 ที่รหัสตั้งอายุ (ปี) ไว้: ตู้เย็น 25,800 ÷ 24 = 1,075 ต่อเดือน · เครื่องซีล 6,900 ÷ 60 = 115
 *  ต่อเดือน คิดตั้งแต่เดือนที่ซื้อ ไม่มีมูลค่าซาก */
export const AssetsWithLife: Story = {
  parameters: { ...tab("assets").parameters, db: withLives },
};
/** The sample's assets with their own terms on the note: the first an equipment of 60 months, in
 *  use a month after it was bought, salvage 1 บาท; the second sold for 3,000 this month. */
const withTerms = {
  ...sampleDb,
  entries: (() => {
    let n = 0;
    return sampleDb.entries.map((e) =>
      e.kind === "expense" && e.values.itemType === "สินทรัพย์" && n++ < 2
        ? {
            ...e,
            values: {
              ...e.values,
              ...(n === 1
                ? { assetKind: "equip", assetLife: "60", salvage: "1" }
                : {
                    assetKind: "fitout",
                    assetLife: "24",
                    disposedOn: today(),
                    disposedFor: "3000",
                  }),
            },
          }
        : e,
    );
  })(),
};
/** 「สินทรัพย์」 ที่ตั้งประเภท อายุ (เดือน) มูลค่าซาก และขาย / ตัดในบันทึก: แถวแรกมี 「อุปกรณ์และเครื่องครัว」
 *  ใต้ชื่อ อายุ 60 เดือน ซาก ฿1 · อีกแถวสถานะ 「ขาย / ตัดแล้ว」 วันที่ และกำไร / ขาดทุน มูลค่าคงเหลือ 0 */
export const AssetsWithTerms: Story = {
  parameters: { ...tab("assets").parameters, db: withTerms },
};
/** 「รายการสินทรัพย์」 เปิดจากแท็บสินทรัพย์: popup เดิม (เพิ่ม แก้ชื่อ ลบ กู้คืน) รหัสใหม่เป็น AST- */
export const AssetCatalogue: Story = {
  parameters: tab("assets").parameters,
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", { name: "รายการสินทรัพย์" }),
    );
  },
};

/** 「งบกำไรขาดทุน」 ที่มีค่าใช้จ่ายคงที่ใน Settings: ใต้งบมีการ์ด 「กำไรแยกสาขา」 แถวละสาขา
 *  (ยอดขายหลังหัก GP · ต้นทุนของที่ขาย · ค่าใช้จ่ายคงที่ของสาขา · กำไรส่วนเกินสาขา) แถวรวมทุกสาขา
 *  ค่าใช้จ่ายคงที่ส่วนกลาง ค่าเสื่อมราคา (ตามอายุที่ตั้งในแท็บสินทรัพย์ ไม่แบ่งให้สาขา) และกำไรสุทธิ
 *  (น้ำเงินเมื่อไม่ติดลบ แดงเมื่อติดลบ) */
export const ProfitByBranch: Story = {
  parameters: {
    ...tab("pl").parameters,
    db: {
      ...withLives,
      config: {
        ...withLives.config,
        fixedCosts: JSON.stringify([
          {
            id: "fc-1",
            name: "ค่าเช่าศาลาแดง",
            amount: "25000",
            branch: "ศาลาแดง",
          },
          {
            id: "fc-2",
            name: "ค่าเช่ามีนบุรี",
            amount: "18000",
            branch: "มีนบุรี",
          },
          { id: "fc-3", name: "เงินเดือนออฟฟิศ", amount: "45000", branch: "" },
        ]),
      },
    },
  },
};
