import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect } from "storybook/test";
import {
  WithWorkspace,
  sampleDb,
} from "@/components/organisms/workspace/storyWorkspace";
import type { AccountId } from "@/lib/accounts";
import type { Remembered } from "@/lib/store";
import { RememberedField } from "./RememberedField";

function Field({
  account = "owner",
  group,
}: {
  account?: AccountId;
  group: Remembered;
}) {
  const [value, setValue] = useState("");
  return (
    <WithWorkspace account={account}>
      {(ws) => (
        <div className="h-60 w-72">
          <RememberedField
            ws={ws}
            group={group}
            aria-label="ชื่อ"
            value={value}
            onChange={setValue}
          />
        </div>
      )}
    </WithWorkspace>
  );
}

const meta = {
  title: "Organisms/Shared/RememberedField",
  component: Field,
  tags: ["!autodocs"],
  args: { group: "person" },
  parameters: { db: sampleDb },
} satisfies Meta<typeof Field>;

export default meta;
type Story = StoryObj<typeof meta>;

/** ชื่อคนที่เคยบันทึก: พิมพ์ "น้อง" แล้วขึ้นน้องฝน กด「✕」เพื่อลบจากรายการที่จำไว้ (เฉพาะ Owner) */
export const Default: Story = {
  play: async ({ canvas, userEvent }) => {
    const input = await canvas.findByRole("combobox");
    await userEvent.type(input, "น้อง");
    await expect(canvas.getByRole("option")).toHaveTextContent("น้องฝน");
    await userEvent.click(canvas.getByRole("button", { name: /^ลบ น้องฝน/ }));
    await expect(canvas.queryByRole("option")).toBeNull();
  },
};
export const Dark: Story = { ...Default, globals: { theme: "dark" } };

/** บัญชีสาขา: ค้นชื่อได้ ไม่มี「✕」 */
export const Branch: Story = {
  args: { account: "saladaeng" },
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(await canvas.findByRole("combobox"), "น้อง");
    await expect(canvas.getByRole("option")).toBeVisible();
    await expect(canvas.queryByRole("button", { name: /^ลบ/ })).toBeNull();
  },
};
