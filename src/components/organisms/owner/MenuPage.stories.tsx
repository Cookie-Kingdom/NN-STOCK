import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, waitFor, within } from "storybook/test";
import {
  WithWorkspace,
  phone,
  wide,
} from "@/components/organisms/workspace/storyWorkspace";
import { today } from "@/lib/format";
import { seed, type Database } from "@/lib/store";
import { menuDb } from "../../../../.storybook/fixtures";
import { MenuPage } from "./MenuPage";

const Menu = () => (
  <WithWorkspace account="owner">{(ws) => <MenuPage ws={ws} />}</WithWorkspace>
);

const meta = {
  title: "Organisms/Owner/MenuPage",
  component: Menu,
  // The delete confirmation is a modal <dialog>: it would stack on a Docs page.
  tags: ["!autodocs"],
  parameters: { db: menuDb(today()) },
} satisfies Meta<typeof Menu>;

export default meta;
type Story = StoryObj<typeof meta>;

/** แท็บ「รายการเมนู」/「เปรียบเทียบเมนู」· การ์ดต่อโปรเจกต์ (จำนวนเมนูและชื่อ) · ค้นหา · ตัวกรองโปรเจกต์
 *  และหมวด · 「เพิ่มเมนู」· ตาราง รหัส · หมวด · เมนู (จำนวนวัตถุดิบ) · ขายที่ · ต้นทุน/หน่วย (「ไม่มีต้นทุน」)
 *  · ราคา → กำไรต่อหน่วยทีละช่องทาง · Food cost % (แดงเกิน 45%, เทียบราคาช่องทางแรก) · ขายแล้ว · ✎ ✕ */
export const Overview: Story = {
  play: async ({ canvas }) => {
    const table = within(await canvas.findByRole("region", { name: "เมนู" }));
    for (const column of ["หมวด", "ขายที่", "Food cost %", "ขายแล้ว"])
      await expect(
        table.getByRole("columnheader", { name: column }),
      ).toBeInTheDocument();
    // The project card, then its pills in the table.
    await expect(canvas.getAllByText("Nerdnuea x Paragon")[0]).toBeVisible();
    await expect(
      canvas.getByRole("radio", { name: "เปรียบเทียบเมนู" }),
    ).toBeVisible();
  },
};

/** ตัวกรองหมวด「สลัด」: เหลือสลัดเนื้อรมควันเมนูเดียว */
export const FilterCategory: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole("combobox", { name: "หมวด" }),
    );
    await userEvent.click(await canvas.findByRole("option", { name: "สลัด" }));
    await expect(await canvas.findByText("1 จาก 5 เมนู")).toBeVisible();
  },
};

/** ✎ ข้าวซี่โครงรมควัน: หน้าแก้ไขเมนูเต็มหน้าแทนตาราง */
export const EditMenu: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: "แก้ไข ข้าวซี่โครงรมควัน" }),
    );
    await expect(
      await canvas.findByRole("heading", { name: "แก้ไขเมนู" }),
    ).toBeVisible();
  },
};

/** ✕ เนื้อแดดเดียว (ยังไม่มียอดขาย): ถาม「ลบเมนู เนื้อแดดเดียว?」ก่อนลบถาวร ·
 *  ✕ เมนูที่มียอดขายแล้วไม่ถาม (แจ้งว่าลบไม่ได้) */
export const DeleteUnsold: Story = {
  play: async ({ canvasElement, userEvent }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByRole("button", { name: "ลบ ข้าวซี่โครงรมควัน" }),
    );
    await expect(canvas.queryByRole("dialog")).not.toBeInTheDocument();
    await userEvent.click(
      canvas.getByRole("button", { name: "ลบ เนื้อแดดเดียว" }),
    );
    const page = within(canvasElement.ownerDocument.body);
    await waitFor(() =>
      expect(
        page.getByRole("dialog", { name: "ลบเมนู เนื้อแดดเดียว?" }),
      ).toBeVisible(),
    );
  },
};

/** ฐานข้อมูลเปล่า: มีแค่กล่องมาตรฐาน (บันทึกก่อนมีโปรเจกต์: ขายที่「ทุกโปรเจกต์」) ยังไม่ได้ใส่สูตร ·
 *  ต้นทุน/หน่วย「ยังขาดสูตร」· ราคา「ยังไม่ตั้งราคา」 */
export const Empty: Story = {
  parameters: { db: structuredClone(seed) as Database },
};

/** จอ 390px: ซ่อนคอลัมน์รหัส · ตารางเลื่อนในกรอบของตัวเอง */
export const Phone: Story = { ...phone };

/** จอ 1920px */
export const Wide: Story = { ...wide };
