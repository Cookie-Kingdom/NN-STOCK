import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import {
  WithWorkspace,
  phone,
  wide,
  sampleDb,
} from "@/components/organisms/workspace/storyWorkspace";
import type { AccountId } from "@/lib/accounts";
import { accountById } from "@/lib/accounts";
import { today } from "@/lib/format";
import {
  adjustStock,
  branches,
  materialList,
  seed,
  type Database,
} from "@/lib/store";
import { Composer } from "@/components/organisms/workspace/Composer";
import { OwnerStock } from "./OwnerStock";

const emptyDb: Database = structuredClone(seed);

const Stock = ({ account }: { account: AccountId }) => (
  <WithWorkspace account={account}>
    {(ws) => (
      <>
        <OwnerStock ws={ws} />
        <Composer ws={ws} />
      </>
    )}
  </WithWorkspace>
);

const meta = {
  title: "Organisms/Owner/OwnerStock",
  component: Stock,
  args: { account: "owner" },
  argTypes: { account: { control: false } },
  parameters: { db: sampleDb },
} satisfies Meta<typeof Stock>;

export default meta;
type Story = StoryObj<typeof meta>;

// Each section is its own address; the story's router does not move, so it opens on one.
const at = (section: string) => ({
  nextjs: { navigation: { pathname: `/owner/inventory/${section}` } },
});

/** 「ภาพรวม Stock」: แถบเลือกสามแท็บ · การ์ด มูลค่า Stock รวม (สีน้ำเงิน) · ต้องเติม n รายการ
 *  (หมด · ต่ำกว่าขั้นต่ำ) · ใช้เกินสูตร (รอบนับล่าสุด) · ปุ่ม「เพิ่มรายการ」 ·
 *  ตาราง「ต้องเติม」: ที่ · รายการ + ป้ายสถานะ · คงเหลือ · ขั้นต่ำ (ดินสอเปิดตั้งขั้นต่ำ) · ใช้ต่อวัน ·
 *  พออีก · กำลังมา · แนะนำ ·「จัดสรร」เฉพาะของที่ไม่ใช่เนื้อที่สาขา ·
 *  ตาราง「Stock」: หัวกลุ่ม เนื้อ · เนื้อปรุงสุก · วัตถุดิบ และตาราง「Inventory」: วัสดุบรรจุภัณฑ์ ·
 *  รหัส · ยอดแต่ละที่ (แดง หมด เหลือง ต่ำกว่าขั้นต่ำ) ระหว่างส่ง · รวม · มูลค่า · พออีก ·
 *  ดินสอแก้ยอด (ไม่มีในแถวเนื้อ) · Waste ย้อนหลัง 7 วัน */
export const Overview: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole("region", { name: "ต้องเติม" }),
    ).toBeVisible();
    const table = within(canvas.getByRole("region", { name: "Stock" }));
    for (const column of ["รหัส", "มูลค่า", "พออีก", "ระหว่างส่ง"])
      await expect(
        table.getByRole("columnheader", { name: column }),
      ).toBeInTheDocument();
    await expect(
      table.getByRole("rowheader", { name: "เนื้อ" }),
    ).toBeInTheDocument();
    await expect(
      canvas.getByRole("region", { name: "Inventory" }),
    ).toBeVisible();
    await expect(
      within(canvas.getByRole("group", { name: "เพิ่มรายการ" })).getByRole(
        "button",
        { name: "เพิ่มรายการ" },
      ),
    ).toBeVisible();
  },
};

/** 「จัดสรร」ในแถวต้องเติมของสาขา: เปิดฟอร์มจัดสรรสินค้าจากคลังกลางไปสาขานั้น พร้อมจำนวนที่แนะนำ */
export const RefillTransfer: Story = {
  // Opens the composer's modal: not on the Docs page.
  tags: ["!autodocs"],
  play: async ({ canvasElement }) => {
    const refill = within(
      within(canvasElement).getByRole("region", { name: "ต้องเติม" }),
    );
    await userEvent.click(
      refill.getAllByRole("button", { name: /^จัดสรร / })[0],
    );
    await waitFor(() =>
      expect(
        within(canvasElement.ownerDocument.body).getByRole("dialog"),
      ).toBeVisible(),
    );
  },
};

/** ค้นหาแล้วไม่พบ: ทั้งสองตารางมีแถวเดียวบอกว่าไม่มีรายการที่ตรง */
export const NoMatch: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText("ค้นหา"), "zzz");
    await expect(canvas.getAllByText("ไม่พบรายการที่ค้นหา")).toHaveLength(2);
  },
};

/** 「เพิ่มรายการ」เปิดฟอร์ม ชื่อรายการ และประเภท */
export const AddItem: Story = {
  tags: ["!autodocs"],
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", { name: "เพิ่มรายการ" }),
    );
    const dialog = within(
      within(canvasElement.ownerDocument.body).getByRole("dialog"),
    );
    await expect(dialog.getByLabelText("ชื่อรายการ")).toBeVisible();
  },
};

/** ตัวกรองประเภท「เนื้อ」: เหลือเฉพาะแถวเนื้อ ไม่มีดินสอแก้ยอด */
export const ByType: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByLabelText("ประเภท"));
    await userEvent.click(
      within(canvasElement.ownerDocument.body).getByRole("option", {
        name: "เนื้อ",
      }),
    );
    const table = within(canvas.getByRole("region", { name: "Stock" }));
    await expect(
      table.queryByRole("button", { name: /^แก้ไข / }),
    ).not.toBeInTheDocument();
  },
};

const material = materialList(sampleDb).find((m) => m.code)!;
/** ดินสอท้ายแถวเปลี่ยนยอดแต่ละคลังเป็นช่องกรอก พร้อมบันทึกและยกเลิก */
export const AdjustBalance: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText("ค้นหา"), material.code);
    await userEvent.click(
      canvas.getByRole("button", { name: `แก้ไข ${material.name}` }),
    );
    await expect(
      canvas.getByRole("textbox", {
        name: `ยอดคงเหลือคลังกลาง ${material.name}`,
      }),
    ).toBeVisible();
  },
};

/** ฐานข้อมูลเปล่า: ตาราง Stock มีแค่เนื้อตั้งต้น · Inventory บอก「ยังไม่มีรายการ」 ·「ต้องเติม」บอก「ทุกที่มีของพอ」 */
export const Empty: Story = { parameters: { db: emptyDb } };

/** จอ 390px: ตารางซ่อน รหัส มูลค่า ใช้ต่อวัน กำลังมา · ตารางเลื่อนในกรอบของตัวเอง */
export const Phone: Story = { ...phone };

/** จอ 1920px */
export const Wide: Story = { ...wide };

/** 「ประวัติรายการ」: เลือกรายการและที่ · การ์ดของแต่ละที่ (คงเหลือ ขั้นต่ำ พออีก สถานะ「ตั้งขั้นต่ำ」) ·
 *  ทั้งหมด: การ์ด ระหว่างส่ง และรวมทุกที่ ด้วย · ตาราง วันที่ · สถานที่ · ประเภท · อ้างอิง · เข้า (เขียว) · ออก (แดง) · คงเหลือ ใหม่สุดก่อน แถว「ยกมา」ท้ายหน้าสุดท้าย · จอแคบซ่อนอ้างอิง ·
 *  บันทึกการจัดสรรและปรับยอดของรายการนั้น (ไม่ใช่เนื้อ) */
export const History: Story = {
  parameters: {
    ...at("history"),
    db: adjustStock(
      sampleDb,
      accountById("owner")!,
      { sku: material.code, place: branches[0], qty: "7", note: "นับจริง" },
      today(),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole("region", { name: "ประวัติรายการ" }),
    ).toBeVisible();
    // ยกมา closes the last page.
    await userEvent.click(
      canvas.getAllByRole("button", { name: /^ไปหน้า / }).at(-1)!,
    );
    await expect(canvas.getByText("ยกมา")).toBeInTheDocument();
  },
};

/** ประวัติรายการของคลังเดียว: ไม่มีคอลัมน์「สถานที่」 การ์ดเหลือใบเดียว ไม่มีการ์ดระหว่างส่ง */
export const HistoryOnePlace: Story = {
  parameters: at("history"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByLabelText("สถานที่"));
    await userEvent.click(
      within(canvasElement.ownerDocument.body).getByRole("option", {
        name: "คลังกลาง",
      }),
    );
    await expect(
      within(canvas.getByRole("region", { name: "ประวัติรายการ" })).queryByRole(
        "columnheader",
        { name: "สถานที่" },
      ),
    ).not.toBeInTheDocument();
  },
};

/** 「ใช้จริงเทียบสูตร」: ตารางทุกสาขา (รอบนับ · เนื้อเกินสูตร · มูลค่า) กดชื่อสาขาเพื่อเลือก ·
 *  การ์ดรายการที่ใช้เกินสูตรเกิน 5% (แดง) หรือ「ทุกรายการใช้ไม่เกินสูตร 5%」(เขียว) ·
 *  ตารางรายการ: นับตั้งต้น · รับเข้า · ส่งออก · นับปิด · ใช้จริง · ตามสูตร · ส่วนต่างพร้อม %
 *  (เกิน 5% แดง 2–5% เหลือง) · Waste ที่จด · มูลค่าส่วนต่าง */
export const Usage: Story = {
  parameters: at("usage"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("region", { name: "ทุกสาขา" })).toBeVisible();
    await expect(
      canvas.getByRole("region", { name: "รายการใช้จริงเทียบสูตร" }),
    ).toBeVisible();
  },
};

/** ยังไม่มีสาขาใดนับสองครั้ง: บอกให้ตั้งยอด/นับอย่างน้อย 2 ครั้งก่อน */
export const UsageEmpty: Story = {
  parameters: { ...at("usage"), db: emptyDb },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText(
        "ต้องตั้งยอด/นับอย่างน้อย 2 ครั้งที่สาขาเดียวกันก่อน",
      ),
    ).toBeVisible();
  },
};

/** ใช้จริงเทียบสูตรบนจอ 390px: ตารางรายการเหลือ รายการ ใช้จริง ตามสูตร ส่วนต่าง มูลค่า */
export const UsagePhone: Story = {
  ...phone,
  parameters: { ...phone.parameters, ...at("usage") },
};
