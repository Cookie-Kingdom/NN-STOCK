import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";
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

/** 「ภาพรวม Stock」: แถบเลือกสองแท็บ · การ์ด มูลค่า Stock รวม (สีน้ำเงิน) · ปุ่ม「เพิ่มรายการ」 ·
 *  ตาราง「Stock」: หัวกลุ่ม เนื้อ · เนื้อปรุงสุก · วัตถุดิบ และตาราง「Inventory」: วัสดุบรรจุภัณฑ์ ·
 *  แต่ละตารางมีช่องค้นหา ตัวกรอง ประเภท (เฉพาะ Stock) · สถานะ (หมด / มีของ) · ที่เก็บ ·
 *  รหัส · ยอดแต่ละที่ (แดง「หมด」เมื่อ 0 หรือติดลบ) · รวม · มูลค่า ·
 *  ดินสอแก้ยอด (ไม่มีในแถวเนื้อ) ·
 *  ไม่มีคอลัมน์ระหว่างส่ง: ของที่ส่งเข้าสาขาทันที */
export const Overview: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const table = within(canvas.getByRole("region", { name: "Stock" }));
    for (const column of ["รหัส", "มูลค่า"])
      await expect(
        table.getByRole("columnheader", { name: column }),
      ).toBeInTheDocument();
    await expect(
      table.queryByRole("columnheader", { name: "ระหว่างส่ง" }),
    ).toBeNull();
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

/** ค้นหาแล้วไม่พบ: ช่องค้นหาของแต่ละตารางกรองเฉพาะตารางนั้น */
export const NoMatch: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText("ค้นหา Stock"), "zzz");
    await expect(canvas.getAllByText("ไม่พบรายการที่ค้นหา")).toHaveLength(1);
    await userEvent.type(canvas.getByLabelText("ค้นหา Inventory"), "zzz");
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
    await userEvent.click(canvas.getByLabelText("ประเภท Stock"));
    await userEvent.click(
      within(canvasElement.ownerDocument.body).getByRole("option", {
        name: "เนื้อ",
      }),
    );
    const table = within(canvas.getByRole("region", { name: "Stock" }));
    await expect(
      table.queryByRole("button", { name: /^แก้ไข / }),
    ).not.toBeInTheDocument();
    // Inventory holds packaging only: no 「ประเภท」 there.
    await expect(
      canvas.queryByLabelText("ประเภท Inventory"),
    ).not.toBeInTheDocument();
  },
};

const material = materialList(sampleDb).find((m) => m.code)!;
/** 「แก้ไข」 หัวการ์ด Inventory เปิดช่องยอดทุกแถวพร้อมกัน (อีกการ์ดกดไม่ได้) · บันทึกครั้งเดียว */
export const AdjustBalance: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const inventory = within(canvas.getByRole("region", { name: "Inventory" }));
    await userEvent.type(
      canvas.getByLabelText("ค้นหา Inventory"),
      material.code,
    );
    await userEvent.click(
      inventory.getByRole("button", { name: "แก้ไข Inventory" }),
    );
    await expect(
      canvas.getByRole("button", { name: "แก้ไข Stock" }),
    ).toBeDisabled();
    const field = inventory.getByRole("textbox", {
      name: `ยอดคงเหลือคลังกลาง ${material.name}`,
    });
    await userEvent.clear(field);
    await userEvent.type(field, "7");
    await userEvent.click(
      inventory.getByRole("button", { name: "บันทึก Inventory" }),
    );
    await expect(
      await inventory.findByRole("button", { name: "แก้ไข Inventory" }),
    ).toBeEnabled();
    await expect(
      inventory.queryByRole("textbox", { name: /^ยอดคงเหลือ/ }),
    ).not.toBeInTheDocument();
    await expect(
      inventory
        .getByRole("row", { name: new RegExp(`^${material.code}`) })
        .querySelectorAll("td")[2],
    ).toHaveTextContent(/^7/);
  },
};

/** ฐานข้อมูลเปล่า: ตาราง Stock มีแค่เนื้อตั้งต้น · Inventory บอก「ยังไม่มีรายการ」 */
export const Empty: Story = { parameters: { db: emptyDb } };

/** จอ 390px: ตารางซ่อน รหัส มูลค่า · ตารางเลื่อนในกรอบของตัวเอง */
export const Phone: Story = { ...phone };

/** จอ 1920px */
export const Wide: Story = { ...wide };

/** 「ประวัติรายการ」: เลือกรายการและที่ · การ์ดของแต่ละที่ (คงเหลือ, ป้าย「หมด」เมื่อ 0 หรือติดลบ) ·
 *  ทั้งหมด: การ์ด รวมทุกที่ ด้วย · ตาราง วันที่ · สถานที่ · ประเภท · อ้างอิง · เข้า (เขียว) · ออก (แดง) · คงเหลือ ใหม่สุดก่อน แถว「ยกมา」ท้ายหน้าสุดท้าย · จอแคบซ่อนอ้างอิง ·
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

/** ประวัติรายการของคลังเดียว: ไม่มีคอลัมน์「สถานที่」 การ์ดเหลือใบเดียว ไม่มีการ์ดรวมทุกที่ */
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
