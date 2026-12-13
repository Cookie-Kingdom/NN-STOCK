import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";
import type { AccountId } from "@/lib/accounts";
import { AppSidebar } from "./AppSidebar";
import { WithWorkspace, dbFor, phone, sampleDb } from "./storyWorkspace";

const Sidebar = ({ account }: { account: AccountId }) => (
  <div className="grid h-dvh grid-cols-[264px_1fr] max-lg:block">
    <WithWorkspace account={account}>
      {(ws) => <AppSidebar ws={ws} />}
    </WithWorkspace>
  </div>
);

const meta = {
  title: "Organisms/Workspace/AppSidebar",
  component: Sidebar,
  args: { account: "owner" },
  argTypes: { account: { control: false } },
  parameters: { db: sampleDb, layout: "fullscreen" },
} satisfies Meta<typeof Sidebar>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Owner: ภาพรวม บนสุด · "งานประจำวัน" (คลังสินค้า, ล็อตรมควัน, เมนูและสูตร, พนักงาน, ประวัติรายการ) · "การเงิน" (บัญชี, วิเคราะห์ต้นทุน, เงินลงทุน, จุดคุ้มทุนและคืนทุน) · "ระบบ" (ตั้งค่า, Maintenance ตอน dev) · "โปรเจกต์" กับปุ่ม「+ เพิ่ม」แล้วแต่ละโปรเจกต์มีป้ายประเภท (Delivery สีน้ำเงิน · บูธ สีชมพู · จบแล้ว สีเทา: บูธที่เลยวันจบ เช่น Central World ในข้อมูลตัวอย่าง) · เปิดมาโปรเจกต์ที่ไม่มีหน้าที่เปิดอยู่จะพับไว้ */
export const Owner: Story = {
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("button", { name: "เพิ่มโปรเจกต์" }),
    ).toBeVisible();
    await expect(
      canvas.getByRole("button", { name: /Nerdnuea x Central World/ }),
    ).toHaveTextContent("จบแล้ว");
  },
};

/** หน้าในโปรเจกต์ เนิร์ดเนื้อ Delivery: หัวข้อนั้นกางอยู่ ห้าหน้า (ภาพรวม, ยอดขาย, สต๊อก, ประวัติรายการ, การเงิน) เยื้องหลังเส้นนำทาง · กดหัวข้อพับ กดอีกครั้งกาง · โปรเจกต์อื่นที่กางเองก็กางค้างไว้ */
export const Project: Story = {
  parameters: {
    nextjs: { navigation: { pathname: "/owner/delivery/finance" } },
  },
  play: async ({ canvas, userEvent }) => {
    const delivery = canvas.getByRole("button", {
      name: /เนิร์ดเนื้อ Delivery/,
    });
    const paragon = canvas.getByRole("button", { name: /Nerdnuea x Paragon/ });
    await expect(delivery).toHaveAttribute("aria-expanded", "true");
    await expect(paragon).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(delivery);
    await expect(delivery).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(delivery);
    await expect(delivery).toHaveAttribute("aria-expanded", "true");
    await userEvent.click(paragon);
    await expect(paragon).toHaveAttribute("aria-expanded", "true");
  },
};

/** โปรเจกต์บูธ Paragon: ห้าหน้าเหมือนกัน */
export const Paragon: Story = {
  parameters: {
    nextjs: { navigation: { pathname: "/owner/paragon/overview" } },
  },
};

/** กด「+ เพิ่ม」: เปิด popup เพิ่มโปรเจกต์ (ดู AddProjectDialog) */
export const AddProject: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "เพิ่มโปรเจกต์" }),
    );
    await expect(
      await within(canvasElement.ownerDocument.body).findByRole("dialog", {
        name: "เพิ่มโปรเจกต์",
      }),
    ).toBeInTheDocument();
  },
};

/** สาขา: ไม่มีหน้าของทั้งร้าน มีแค่โปรเจกต์ของสาขา (เนิร์ดเนื้อ Delivery) สามหน้า (ยอดขาย, สต๊อก, ประวัติรายการ) ไม่มีปุ่มเพิ่ม */
export const Branch: Story = {
  args: { account: "saladaeng" },
  parameters: {
    db: dbFor("saladaeng"),
    nextjs: { navigation: { pathname: "/branch/delivery/stock" } },
  },
};

const openMenu: Story["play"] = async ({ canvas, userEvent }) => {
  await userEvent.click(canvas.getByRole("button", { name: "เมนู" }));
};

/** จอ 390px, Owner: แถบติดขอบล่างที่มีสี่แท็บ (ภาพรวม, คลังสินค้า, ล็อตรมควัน, ประวัติรายการ) กับปุ่ม "เมนู" · ไม่เลื่อนซ้ายขวา */
export const Phone: Story = { ...phone };

/** กด "เมนู": แผ่นขึ้นจากเหนือแถบล่าง มีทุกหน้าเรียงเหมือนแถบเมนูของจอกว้าง สองคอลัมน์ (tablet สามคอลัมน์) · หน้าของทั้งร้านอยู่ใต้หัวข้อ งานประจำวัน / การเงิน / ระบบ · แต่ละโปรเจกต์ (มีป้ายประเภท) อยู่ใต้ "โปรเจกต์" กับปุ่ม「+ เพิ่ม」· ปิดด้วย Escape กดพื้นหลัง หรือกด "เมนู" อีกครั้ง */
export const PhoneMenu: Story = { ...phone, play: openMenu };

/** จอ 390px, สาขา: สามหน้าเป็นสามแท็บ (ยอดขาย, สต๊อก, ประวัติรายการ) ไม่มีปุ่ม "เมนู" */
export const PhoneBranch: Story = {
  ...phone,
  args: { account: "saladaeng" },
  parameters: {
    ...phone.parameters,
    db: dbFor("saladaeng"),
    nextjs: { navigation: { pathname: "/branch/delivery/stock" } },
  },
};
