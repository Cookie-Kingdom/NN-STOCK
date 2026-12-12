import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";
import {
  WithWorkspace,
  phone,
  wide,
  sampleDb,
} from "@/components/organisms/workspace/storyWorkspace";
import { accountById } from "@/lib/accounts";
import { today } from "@/lib/format";
import { mutate, productMoney, seed, type Database } from "@/lib/store";
import { MenuPage } from "./MenuPage";

const Menu = () => (
  <WithWorkspace account="owner">{(ws) => <MenuPage ws={ws} />}</WithWorkspace>
);

const meta = {
  title: "Organisms/Owner/MenuPage",
  component: Menu,
  // ProductDialog is a modal <dialog>: it would stack on a Docs page.
  tags: ["!autodocs"],
  parameters: { db: sampleDb },
} satisfies Meta<typeof Menu>;

export default meta;
type Story = StoryObj<typeof meta>;

/** ค้นหา · ปุ่ม「เพิ่มเมนู」· ตาราง SKU · เมนู (จำนวนส่วนประกอบ, ป้ายหยุดขาย/ลบแล้ว) · ต้นทุน/ชิ้น
 *  (ใต้ตัวเลขบอก「ไม่มีต้นทุน」ของส่วนประกอบที่ยังไม่มีต้นทุน) · ราคาและกำไรต่อชิ้นของแต่ละช่องทางขาย
 *  (กำไรติดลบสีแดง) · Food cost % · ขายแล้ว · แก้ไข · หมายเหตุใต้ตาราง */
export const Overview: Story = {
  play: async ({ canvas }) => {
    const table = within(await canvas.findByRole("region", { name: "เมนู" }));
    for (const column of ["ต้นทุน/ชิ้น", "Food cost", "ขายแล้ว"])
      await expect(
        table.getByRole("columnheader", { name: column }),
      ).toBeInTheDocument();
    await expect(
      canvas.getByRole("button", { name: "เพิ่มเมนู" }),
    ).toBeVisible();
  },
};

/** กด「แก้ไข」แถวแรก: popup สินค้าเดิม พร้อมต้นทุนเฉลี่ยต่อหน่วยและรวมของแต่ละส่วนประกอบ ·
 *  สรุป ต้นทุนวัตถุดิบ · ต้นทุนอื่น · ต้นทุนรวม · GP รับสุทธิ กำไร ใต้ราคาแต่ละช่องทาง ·
 *  คำเตือนเหนือปุ่ม (ไม่กันการบันทึก) */
export const EditMenu: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      (await canvas.findAllByRole("button", { name: /^(แก้ไข|ใส่สูตร) / }))[0],
    );
    await expect(await canvas.findByText(/^ต้นทุนรวมต่อ/)).toBeVisible();
  },
};

/** กด「เพิ่มเมนู」: popup ว่าง ต้นทุนรวม ฿0.00 */
export const AddMenu: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: "เพิ่มเมนู" }),
    );
  },
};

/** ฐานข้อมูลเปล่า: มีแค่กล่องมาตรฐาน ยังไม่ได้ใส่สูตร (T03): ปุ่ม 「ใส่สูตร」 · ต้นทุน/ชิ้น
 *  「ยังขาดสูตร」 · ใต้ราคา 「ยังคำนวณกำไรไม่ได้」 · Food cost 「รอสูตร」 */
export const Empty: Story = {
  parameters: { db: structuredClone(seed) as Database },
};

/** จอ 390px: ซ่อนคอลัมน์ SKU · ตารางเลื่อนในกรอบของตัวเอง */
export const Phone: Story = { ...phone };

/** จอ 1920px */
export const Wide: Story = { ...wide };

/** ช่องทางขาย LINE MAN และ Grab: กล่องมาตรฐานเลือกขายเฉพาะ Grab ช่อง LINE MAN ของแถวนี้เป็น「—」·
 *  กด「แก้ไข กล่องมาตรฐาน」: popup มีแถวราคาเฉพาะ Grab พร้อมปุ่ม「ลบ」และ「เพิ่มช่องทาง」เหลือ LINE MAN ·
 *  สินค้าอื่นที่ยังไม่เคยเลือกช่องทางคิดทุกช่องทางตามเดิม */
export const ChosenChannels: Story = {
  parameters: {
    db: mutate(
      sampleDb,
      accountById("owner")!,
      "config",
      {
        salesChannels: JSON.stringify([
          { key: "lineMan", name: "LINE MAN", gp: "10" },
          { key: "sales.grab", name: "Grab", gp: "30" },
        ]),
        productMoney: JSON.stringify([
          {
            id: "box",
            price: String(productMoney(sampleDb.config, "box").price ?? ""),
            cost: String(productMoney(sampleDb.config, "box").cost ?? ""),
            channels: ["sales.grab"],
          },
        ]),
      },
      "",
      today(),
    ),
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      // The sample box has no recipe yet: its button reads 「ใส่สูตร」 (UX-09).
      await canvas.findByRole("button", { name: "ใส่สูตร กล่องมาตรฐาน" }),
    );
    await expect(
      await canvas.findByRole("textbox", { name: "ราคาขาย Grab" }),
    ).toBeVisible();
    await expect(
      canvas.queryByRole("textbox", { name: "ราคาขาย LINE MAN" }),
    ).not.toBeInTheDocument();
  },
};
