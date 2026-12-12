import type { Meta, StoryObj } from "@storybook/nextjs-vite";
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

/** Owner (เมนู Phase 2 ตาม mockup): Overview ไม่มีหัวข้อ แล้ว "Daily Work" (Inventory, Lots & Document, Menu & Recipe, Staff, Daily Log), "Finance" (Accounting, Cost Breakdown, Investment, Feasibility), "System" (Settings, Maintenance ตอน dev) แล้วป้าย "Projects" กับหัวข้อโปรเจกต์ที่กดพับ/กางได้ · เปิดมาโปรเจกต์ที่ไม่มีหน้าที่เปิดอยู่จะพับไว้ */
export const Owner: Story = {};

/** หน้าใน Nerdnuea x LINE MAN: หัวข้อนั้นกางอยู่ หน้าในโปรเจกต์ (Overview, Sales, Stock, Daily Log, Finance) เยื้องหลังเส้นนำทาง */
export const Project: Story = {
  parameters: {
    nextjs: { navigation: { pathname: "/owner/nn-x-lm/finance" } },
  },
};

/** Nerdnuea x Paragon: ห้าหน้าเหมือน LINE MAN มีแต่ Finance ที่ใช้งานได้ ที่เหลือ Under Maintenance */
export const Paragon: Story = {
  parameters: {
    nextjs: { navigation: { pathname: "/owner/nn-x-prg/finance" } },
  },
};

/** สาขา: สามหน้า (Sales, Stock, Daily Log) ใต้หัวข้อ "Nerdnuea x LINE MAN" */
export const Branch: Story = {
  args: { account: "saladaeng" },
  parameters: { db: dbFor("saladaeng") },
};

const openMenu: Story["play"] = async ({ canvas, userEvent }) => {
  await userEvent.click(canvas.getByRole("button", { name: "เมนู" }));
};

/** จอ 390px, Owner: แถบติดขอบล่างที่มีสี่แท็บ (Overview, Lots & Document, Daily Log, Finance) กับปุ่ม "เมนู" · ไม่เลื่อนซ้ายขวา */
export const Phone: Story = { ...phone };

/** กด "เมนู": แผ่นขึ้นจากเหนือแถบล่าง มีทุกหน้าเรียงเหมือนแถบเมนูของจอกว้าง สองคอลัมน์ (tablet สามคอลัมน์) · หน้าของทั้งร้านอยู่ใต้หัวข้อ Daily Work / Finance / System · หน้าของแต่ละโปรเจกต์อยู่ใต้ป้าย "Projects" หลังเส้นนำทาง · ปิดด้วย Escape กดพื้นหลัง หรือกด "เมนู" อีกครั้ง */
export const PhoneMenu: Story = { ...phone, play: openMenu };

/** จอ 390px, สาขา: สามหน้าเป็นสามแท็บ (Sales, Stock, Daily Log) ไม่มีปุ่ม "เมนู" */
export const PhoneBranch: Story = {
  ...phone,
  args: { account: "saladaeng" },
  parameters: { ...phone.parameters, db: dbFor("saladaeng") },
};
