import { directMeatDb, rawCookedDb } from "../../../../.storybook/fixtures";
import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { today } from "@/lib/format";
import { Button } from "@/components/atoms/Button";
import {
  WithWorkspace,
  phone,
} from "@/components/organisms/workspace/storyWorkspace";
import { MeatStockDialog } from "./MeatStockDialog";
const Opened = () => {
  const [open, setOpen] = useState(true);
  return (
    <WithWorkspace account="owner">
      {(ws) => (
        <>
          <Button onClick={() => setOpen(true)}>เปิดรายการ</Button>
          {open && <MeatStockDialog ws={ws} onClose={() => setOpen(false)} />}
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
export const CookedOnly: Story = { parameters: { db: rawCookedDb(today()) } };
export const Phone: Story = { ...phone };
