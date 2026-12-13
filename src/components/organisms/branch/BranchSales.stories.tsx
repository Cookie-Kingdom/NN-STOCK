import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Composer } from "@/components/organisms/workspace/Composer";
import {
  WithWorkspace,
  dbFor,
  phone,
} from "@/components/organisms/workspace/storyWorkspace";
import type { AccountId } from "@/lib/accounts";
import { seed } from "@/lib/store";
import { BranchSales } from "./BranchSales";

/** The page and the composer, as the shell has them: 「แก้ไข」 and 「ลบ」 of a row open it. */
const Sales = ({ account }: { account: AccountId }) => (
  <WithWorkspace account={account}>
    {(ws) => (
      <>
        <BranchSales ws={ws} />
        <Composer ws={ws} />
      </>
    )}
  </WithWorkspace>
);

const meta = {
  title: "Organisms/Branch/BranchSales",
  component: Sales,
  // A form with its confirm dialogs, and 「แก้ไข」 / 「ลบ」 open a modal <dialog>: one per
  // story would stack on a Docs page.
  tags: ["!autodocs"],
  args: { account: "saladaeng" },
  argTypes: { account: { control: false } },
  parameters: { db: dbFor("saladaeng") },
} satisfies Meta<typeof Sales>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Sales ของศาลาแดง: ฟอร์มจดยอดของวัน ผู้จดคือบัญชีสาขา · ตารางเมนู × ช่องทาง (LINE MAN, Grab) พร้อมราคา
 *  กล่องแจก ยอดตามรายงานต่อช่องทาง ข้อเตือน ของที่จะตัดจากสต๊อก (เห็นต้นทุน) ·「วันนี้สาขาปิด / ไม่มีขาย」·
 *  ยอดที่จดล่าสุด 6 รายการ กดแถวเพื่อดูค่า แก้ไขและลบได้ */
export const WithNotes: Story = {};

/** ยังไม่เคยจดยอดขาย: ยอดที่จดล่าสุดบอกว่ายังไม่มียอดขาย */
export const Empty: Story = {
  args: { account: "minburi" },
  parameters: { db: dbFor("minburi", seed) },
};

/** จอ 390px: ตารางอยู่ในกล่องเลื่อนข้าง หน้าไม่เลื่อนออกข้าง */
export const Phone: Story = { ...phone };
