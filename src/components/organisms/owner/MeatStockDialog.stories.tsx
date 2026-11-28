import { directMeatDb } from "../../../../.storybook/fixtures";
import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { today } from "@/lib/format";
import { Button } from "@/components/atoms/Button";
import {
  WithWorkspace,
  phone,
} from "@/components/organisms/workspace/storyWorkspace";
import { MeatStockDialog } from "./MeatStockDialog";
const Opened = ({ mode = "add" }: { mode?: "add" | "adjust" }) => {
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
export const Adjust: Story = { args: { mode: "adjust" } };
export const Phone: Story = { ...phone };
