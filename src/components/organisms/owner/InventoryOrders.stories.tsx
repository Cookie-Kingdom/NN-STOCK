import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { supplyOrdersDb } from "../../../../.storybook/fixtures";
import {
  WithWorkspace,
  phone,
} from "@/components/organisms/workspace/storyWorkspace";
import { today } from "@/lib/format";
import { latestDatabase } from "@/lib/persistence";
import { supplyOrders } from "@/lib/store";
import { OwnerStock } from "./OwnerStock";

const Orders = () => (
  <WithWorkspace account="owner">
    {(ws) => <OwnerStock ws={ws} />}
  </WithWorkspace>
);

const meta = {
  title: "Organisms/Owner/InventoryOrders",
  component: Orders,
  // The PO form and the receive dialog: modal dialogs stack on a docs page.
  tags: ["!autodocs"],
  parameters: {
    db: supplyOrdersDb(today()),
    nextjs: { navigation: { pathname: "/owner/inventory/orders" } },
  },
} satisfies Meta<typeof Orders>;
export default meta;
type Story = StoryObj<typeof meta>;

const body = (canvasElement: HTMLElement) =>
  within(canvasElement.ownerDocument.body);

/** 「สั่งซื้อและรับของ」: ปุ่ม「สร้างใบสั่งซื้อ」(เขียว) และ「ซื้อของ (จ่ายทันที)」พร้อมคำอธิบาย ·
 *  ตารางใบสั่งซื้อ ใหม่สุดก่อน: เลขที่ PS-ปี-ลำดับ · วันที่ · ผู้ขาย · ส่งที่ (คลังกลาง / ชื่อจุดขาย) ·
 *  รายการ (รับขาดเป็นสีแดง「(รับ x)」, วันหมดอายุใต้รายการ) · มูลค่า (น้ำเงิน) · สถานะ
 *  รอรับของ (เหลือง) / รับไม่ครบ (แดง, รับวันที่ · ครบกำหนดจ่าย) / ยกเลิก (เทา) ·
 *  ปุ่ม「รับของ」「ยกเลิก」เฉพาะใบที่รอรับของ */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const table = within(
      await within(canvasElement).findByRole("region", { name: "ใบสั่งซื้อ" }),
    );
    await expect(table.getByText("รอรับของ")).toBeVisible();
    await expect(table.getByText("รับไม่ครบ")).toBeVisible();
    // The cancelled PO's badge, and the waiting one's button.
    await expect(table.getAllByText("ยกเลิก")).toHaveLength(2);
    await expect(table.getByText(/ครบกำหนดจ่าย/)).toBeVisible();
    await expect(table.getAllByRole("button", { name: "รับของ" })).toHaveLength(
      1,
    );
  },
};

/** 「สร้างใบสั่งซื้อ」: ฟอร์มในหน้า ผู้ขาย · ส่งของที่ · วันที่สั่ง · เครดิตของผู้ขาย · แถวรายการ
 *  (คงเหลือทั้งบริษัท · จำนวน · ราคาต่อหน่วยเติมราคาล่าสุด · รวม) · บันทึกแล้วได้ใบใหม่รอรับของ */
export const NewOrder: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByRole("button", { name: "สร้างใบสั่งซื้อ" }),
    );
    const form = within(canvas.getByRole("region", { name: "ใบสั่งซื้อใหม่" }));
    await userEvent.click(form.getByLabelText("ผู้ขาย"));
    await userEvent.click(
      body(canvasElement).getByRole("option", { name: "แพ็คดี" }),
    );
    await expect(form.getByText(/เครดิต 30 วัน/)).toBeVisible();
    await userEvent.type(form.getByLabelText("จำนวน แถว 1"), "50");
    await userEvent.click(form.getByLabelText("รายการ แถว 1"));
    await userEvent.click(body(canvasElement).getAllByRole("option")[0]);
    await expect(form.getByText(/ล่าสุด/)).toBeVisible();
    const before = supplyOrders(latestDatabase()).length;
    await userEvent.click(
      form.getByRole("button", { name: "บันทึกใบสั่งซื้อ" }),
    );
    await waitFor(() =>
      expect(supplyOrders(latestDatabase())).toHaveLength(before + 1),
    );
  },
};

/** 「รับของ」: กล่องรับของ จำนวนที่รับจริงของแต่ละรายการ (เริ่มที่จำนวนที่สั่ง) · วันหมดอายุ (ถ้ามี) ·
 *  เลข Invoice ผู้ขาย · รับเกินที่สั่ง: เว็บไม่รับ บอกเหตุผลข้างปุ่ม */
export const Receive: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(
      await within(canvasElement).findByRole("button", { name: "รับของ" }),
    );
    const dialog = within(body(canvasElement).getByRole("dialog"));
    const qty = dialog.getAllByLabelText(/^รับจริง /)[0];
    await userEvent.clear(qty);
    await userEvent.type(qty, "999");
    await userEvent.click(dialog.getByRole("button", { name: "ยืนยันรับ" }));
    await expect(
      await dialog.findByText("จำนวนรับต้องไม่เกินที่สั่ง"),
    ).toBeVisible();
  },
};

/** มือถือ: ตารางใบสั่งซื้อเลื่อนซ้าย-ขวาได้ ปุ่มอยู่ครบ */
export const Phone: Story = { ...phone };
