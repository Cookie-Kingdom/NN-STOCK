import {
  directMeatDb,
  negativeDirectMeatDb,
} from "../../../../.storybook/fixtures";
import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { today } from "@/lib/format";
import { Button } from "@/components/atoms/Button";
import {
  WithWorkspace,
  phone,
} from "@/components/organisms/workspace/storyWorkspace";
import { MeatStockDialog } from "./MeatStockDialog";
const Opened = ({ mode = "add" }: { mode?: "add" | "edit" }) => {
  const [open, setOpen] = useState(true);
  return (
    <WithWorkspace account="owner">
      {(ws) => (
        <>
          <Button onClick={() => setOpen(true)}>เปิดรายการ</Button>
          {open && (
            <MeatStockDialog
              ws={ws}
              mode={mode}
              meatType={mode === "edit" ? "meat" : undefined}
              onClose={() => setOpen(false)}
            />
          )}
        </>
      )}
    </WithWorkspace>
  );
};
const meta = {
  title: "Organisms/Owner/MeatStockDialog",
  component: Opened,
  tags: ["!autodocs"],
  parameters: { db: directMeatDb(today()) },
} satisfies Meta<typeof Opened>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Add: Story = {};
export const Edit: Story = { args: { mode: "edit" } };
export const EditPhone: Story = { ...phone, args: { mode: "edit" } };
export const Phone: Story = { ...phone };

export const NegativeBalance: Story = {
  args: { mode: "edit" },
  parameters: { db: negativeDirectMeatDb(today()) },
};
