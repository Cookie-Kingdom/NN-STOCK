import { directMeatDb, rawCookedDb } from "../../../../.storybook/fixtures";
import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";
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
/** เลือก「เพิ่มชนิดเนื้อใหม่…」: มีช่องชื่อชนิดเนื้อและ「หน่วยนับ」(ล็อกเป็น กก.) ·
 *  ปุ่มบันทึกกดไม่ได้จนกว่าจะใส่ชื่อ จำนวน และเหตุผล */
export const NewKind: Story = {
  play: async ({ canvasElement, userEvent }) => {
    const dialog = within(
      within(canvasElement.ownerDocument.body).getByRole("dialog"),
    );
    await userEvent.click(dialog.getByRole("combobox", { name: "ชนิดเนื้อ" }));
    await userEvent.click(
      within(canvasElement.ownerDocument.body).getByRole("option", {
        name: "เพิ่มชนิดเนื้อใหม่…",
      }),
    );
    const unit = dialog.getByLabelText("หน่วยนับ");
    await expect(unit).toBeDisabled();
    await expect(unit).toHaveValue("กก.");
    await userEvent.type(dialog.getByLabelText("จำนวนรับเข้า (กก.)"), "5");
    await userEvent.type(dialog.getByLabelText("เหตุผล / ที่มา"), "ทดสอบ");
    const saveButton = dialog.getByRole("button", { name: "บันทึก" });
    await expect(saveButton).toBeDisabled();
    await userEvent.type(dialog.getByLabelText("ชื่อชนิดเนื้อ"), "อกไก่");
    await expect(saveButton).toBeEnabled();
  },
};
