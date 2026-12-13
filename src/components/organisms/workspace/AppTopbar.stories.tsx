import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";
import type { AccountId } from "@/lib/accounts";
import { MockSavedAccounts } from "../../../../.storybook/mocks/session";
import { AppTopbar } from "./AppTopbar";
import { WithWorkspace, dbFor, phone, sampleDb } from "./storyWorkspace";

const Topbar = ({ account }: { account: AccountId }) => (
  <WithWorkspace account={account}>
    {(ws) => <AppTopbar ws={ws} />}
  </WithWorkspace>
);

const meta = {
  title: "Organisms/Workspace/AppTopbar",
  component: Topbar,
  args: { account: "owner" },
  argTypes: { account: { control: false } },
  parameters: { db: sampleDb, layout: "fullscreen" },
} satisfies Meta<typeof Topbar>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Owner บนหน้าของทั้งร้าน: ซ้ายบอก "ทุกโปรเจกต์" · ขวา กระดิ่ง ธีม ชื่อบัญชี สลับบัญชี ออกจากระบบ */
export const Owner: Story = {};

/** หน้าในโปรเจกต์: ซ้ายบอกชื่อโปรเจกต์ (เนิร์ดเนื้อ Delivery) แล้วช่อง「จุดขาย」: ทุกจุดขายของโปรเจกต์ หรือจุดเดียว */
export const Project: Story = {
  parameters: {
    nextjs: { navigation: { pathname: "/owner/delivery/finance" } },
  },
};

/** โปรเจกต์บูธ เลือกจุดขายเดียว: ป้ายวันของบูธ「บูธ 1 ธ.ค.–14 ธ.ค.」(ก่อนวันเริ่มต่อ「· ยังไม่เริ่ม」 เลยวันจบแล้วต่อ「· ปิดแล้ว」) · จุดที่ไม่ได้ขายวันนี้ในรายการบอก「(นอกช่วงขาย)」 */
export const BoothPoint: Story = {
  parameters: {
    nextjs: { navigation: { pathname: "/owner/paragon/overview" } },
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole("combobox", { name: "จุดขาย" }));
    await userEvent.click(
      within(canvasElement.ownerDocument.body).getByRole("option", {
        name: /บูธ Paragon Food Hall/,
      }),
    );
    await expect(canvas.getByText(/^บูธ \d/)).toBeVisible();
  },
};

/** สาขา: ซ้ายบอกสาขาของบัญชีและโปรเจกต์ ไม่มีช่องเลือกจุดขาย ป้าย「Delivery」 */
export const Branch: Story = {
  args: { account: "saladaeng" },
  parameters: {
    db: dbFor("saladaeng"),
    nextjs: { navigation: { pathname: "/branch/delivery/sales" } },
  },
};

/** จอ 390px: โลโก้กับขอบเขตของหน้าอยู่ซ้าย ปุ่มอยู่ขวา ไม่มีชื่อบัญชี */
export const Phone: Story = { ...phone };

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

/** กด "สลับบัญชี" ข้างปุ่มออกจากระบบ: แผงเปิดลงใต้ปุ่ม มีบัญชีที่เคยเข้าสู่ระบบบนเครื่องนี้ (บัญชีที่เปิดอยู่มีป้าย "ใช้งานอยู่" กดไม่ได้) กดบัญชีอื่นเพื่อสลับโดยไม่ต้องใส่รหัสผ่าน · "เพิ่มบัญชี" ไปหน้าเข้าสู่ระบบ (`/?add`) · ปิดด้วย Escape หรือกดข้างนอก */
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
