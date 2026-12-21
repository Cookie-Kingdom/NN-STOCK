import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import type { AccountId } from "@/lib/accounts";
import { MockSavedAccounts } from "../../../../.storybook/mocks/session";
import { AppSidebar } from "./AppSidebar";
import { WithWorkspace, dbFor, phone, sampleDb } from "./storyWorkspace";

const Sidebar = ({ account }: { account: AccountId }) => (
  <div className="grid grid-cols-[256px_1fr] max-lg:block">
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

/** Owner: Overview, Accounting, Settings ของร้านอยู่บนสุด · ล่างลงมาเป็นกลุ่ม「โปรเจกต์」: Overview, Lots, Stock, Inventory, Daily Log, Finance, Settings อยู่ใต้หัวข้อ "Nerdnuea x Delivery" และ Finance ใต้หัวข้อ "Nerdnuea x Paragon" แต่ละหัวข้อขนาดเท่าปุ่มหน้าอื่นและกดพับ/กางได้ (หน้าในกลุ่มเยื้องเข้ามาหลังเส้นนำทางใต้ไอคอนหัวข้อ เลื่อนพับลงอย่างนุ่มนวล ลูกศรหมุนตาม) · กระดิ่งเปิดรายการที่ยังไม่ได้จด (รายการเดียวกับกล่องในหน้า Daily Log) · แถวสุดท้ายของกลุ่มคือ「สร้างโปรเจกต์」 (popup: CreateProjectDialog) */
export const Owner: Story = {};

/** Paragon's group holds its Finance alone (the Owner's only), at /owner/nn-x-prg/finance. */
export const Paragon: Story = {
  parameters: {
    nextjs: { navigation: { pathname: "/owner/nn-x-prg/finance" } },
  },
};

/** สาขา: สี่หน้า (Sales, Stock, Inventory, Daily Log) ใต้หัวข้อ "Nerdnuea x Delivery" */
export const Branch: Story = {
  args: { account: "saladaeng" },
  parameters: { db: dbFor("saladaeng") },
};

const openMenu: Story["play"] = async ({ canvas, userEvent }) => {
  await userEvent.click(canvas.getByRole("button", { name: "เมนู" }));
};

/** จอ 390px, Owner (สิบหน้า): แถบบน (ชื่อบัญชี กระดิ่ง ธีม ออกจากระบบ) และแถบติดขอบล่างที่มีสี่แท็บ (Overview, Lots, Daily Log, Finance) กับปุ่ม "เมนู" · ไม่เลื่อนซ้ายขวา */
export const Phone: Story = { ...phone };

/** กด "เมนู": แผ่นขึ้นจากเหนือแถบล่าง มีทุกหน้าเรียงเหมือนแถบเมนูของจอกว้าง · หน้าของร้านก่อน แล้วกลุ่ม「โปรเจกต์」: หน้าใต้หัวข้อ "Nerdnuea x Delivery" และ "Nerdnuea x Paragon" เรียงสองคอลัมน์หลังเส้นนำทาง ปิดท้ายด้วย「สร้างโปรเจกต์」 · ปิดด้วย Escape กดพื้นหลัง หรือกด "เมนู" อีกครั้ง */
export const PhoneMenu: Story = { ...phone, play: openMenu };

/** จอ 390px, สาขา: สี่หน้าเป็นสี่แท็บ (Sales, Stock, Inventory, Daily Log) ไม่มีปุ่ม "เมนู" */
export const PhoneBranch: Story = {
  ...phone,
  args: { account: "saladaeng" },
  parameters: { ...phone.parameters, db: dbFor("saladaeng") },
};

const openAccounts: Story = {
  decorators: [
    (Story) => (
      <MockSavedAccounts
        value={[
          { id: "owner", name: "Owner" },
          { id: "saladaeng", name: "สาขาศาลาแดง" },
          { id: "minburi", name: "สาขามีนบุรี" },
        ]}
      >
        <Story />
      </MockSavedAccounts>
    ),
  ],
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "สลับบัญชี" }));
  },
};

/** กด "สลับบัญชี" ข้างปุ่มออกจากระบบ: แผงเปิดขึ้นเหนือปุ่ม มีบัญชีที่เคยเข้าสู่ระบบบนเครื่องนี้ (บัญชีที่เปิดอยู่มีป้าย "ใช้งานอยู่" กดไม่ได้) กดบัญชีอื่นเพื่อสลับโดยไม่ต้องใส่รหัสผ่าน · "เพิ่มบัญชี" ไปหน้าเข้าสู่ระบบ (`/?add`) · ปิดด้วย Escape หรือกดข้างนอก */
export const Accounts: Story = openAccounts;

/** จอ 390px: ปุ่มอยู่บนแถบบน แผงเปิดลงใต้ปุ่ม ไม่ล้นขอบจอ */
export const PhoneAccounts: Story = { ...phone, ...openAccounts };

const openSignOut: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "ออกจากระบบ" }));
  },
};

/** กด "ออกจากระบบ": เว็บถามก่อน「ออกจากระบบ?」บอกว่าบัญชีจะถูกนำออกจากบัญชีที่บันทึกไว้บนเครื่องนี้ · เคอร์เซอร์เริ่มที่「ยกเลิก」·「ยกเลิก」หรือ Escape ปิดโดยไม่ออก · กด「ออกจากระบบ」ใน popup จึงออกจริง */
export const SignOut: Story = openSignOut;

/** จอ 390px: popup เป็นแผ่นชิดล่างจอ */
export const PhoneSignOut: Story = { ...phone, ...openSignOut };

/** Manager: ไม่มี Overview · มี Settings ของโปรเจกต์ไว้เพิ่มวัสดุและวัตถุดิบ */
export const Manager: Story = {
  args: { account: "manager" },
  parameters: { db: dbFor("manager") },
};

export const PhoneMenuManager: Story = {
  ...phone,
  args: { account: "manager" },
  parameters: { ...phone.parameters, db: dbFor("manager") },
  play: openMenu,
};
