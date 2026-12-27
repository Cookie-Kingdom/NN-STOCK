import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import type { AccountId } from "@/lib/accounts";
import { seed } from "@/lib/store";
import { NotificationPopover } from "./NotificationPopover";
import { WithWorkspace, dbFor, sampleDb } from "./storyWorkspace";

const Bell = ({ account }: { account: AccountId }) => (
  <div className="max-w-80">
    <WithWorkspace account={account}>
      {(ws) => <NotificationPopover ws={ws} />}
    </WithWorkspace>
  </div>
);

const meta = {
  title: "Organisms/Workspace/NotificationPopover",
  component: Bell,
  args: { account: "owner" },
  argTypes: { account: { control: false } },
  parameters: { db: sampleDb },
} satisfies Meta<typeof Bell>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Owner: สิ่งที่สาขาและ Manager จด แก้ไข หรือลบใน 7 วันล่าสุด บอกว่าทำอะไร ใครทำ เมื่อไร
 *  กดกระดิ่งเพื่อเปิดรายการ กดรายการแล้วไปหน้า Daily Log */
export const Owner: Story = {};

/** Opening the bell clears its badge, while the list stays. */
export const Read: Story = {
  play: async ({ canvasElement }) => {
    const bell = canvasElement.querySelector<HTMLButtonElement>(
      "button[popovertarget]",
    )!;
    bell.click();
  },
};

/** สาขา: เฉพาะที่บัญชีอื่นทำกับของสาขาตัวเอง */
export const Branch: Story = {
  args: { account: "saladaeng" },
  parameters: { db: dbFor("saladaeng") },
};

/** ยังไม่มีรายการจากบัญชีอื่น: กระดิ่งไม่มีตัวเลข */
export const Empty: Story = {
  parameters: { db: seed },
};

/** Manager: สิ่งที่ Owner และสาขาทำ เท่าที่ Manager เห็น */
export const Manager: Story = {
  args: { account: "manager" },
  parameters: { db: dbFor("manager") },
};
