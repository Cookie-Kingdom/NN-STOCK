import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";
import { Button } from "@/components/atoms/Button";
import {
  WithWorkspace,
  phone,
  sampleDb,
} from "@/components/organisms/workspace/storyWorkspace";
import { AddItemDialog } from "./AddItemDialog";

const Opened = () => {
  const [open, setOpen] = useState(true);
  return (
    <WithWorkspace account="owner">
      {(ws) => (
        <>
          <Button onClick={() => setOpen(true)}>เปิด</Button>
          {open && <AddItemDialog ws={ws} onClose={() => setOpen(false)} />}
        </>
      )}
    </WithWorkspace>
  );
};

const meta = {
  title: "Organisms/Owner/AddItemDialog",
  component: Opened,
  tags: ["!autodocs"],
  parameters: { db: sampleDb },
} satisfies Meta<typeof Opened>;
export default meta;
type Story = StoryObj<typeof meta>;

/** ฟอร์มเพิ่มรายการ: ชื่อรายการ · ประเภท (เนื้อ · เนื้อปรุงสุก · วัตถุดิบ · วัสดุบรรจุภัณฑ์) ·
 *  ไม่มีปุ่มยกเลิก (ปิดด้วย ×) · ปุ่มบันทึกกดไม่ได้จนกว่าจะใส่ชื่อ (ชื่อซ้ำในประเภทเดียวกัน:
 *  「มีรายการนี้อยู่แล้ว」 ใต้ช่องชื่อรายการ ทดสอบ mutate ใน tests/unit/inventory.test.ts) */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const dialog = within(
      within(canvasElement.ownerDocument.body).getByRole("dialog"),
    );
    await expect(dialog.getByLabelText("ชื่อรายการ")).toBeInTheDocument();
    await expect(
      dialog.getByRole("combobox", { name: "ประเภท" }),
    ).toHaveTextContent("เนื้อ");
    await expect(dialog.getByRole("button", { name: "บันทึก" })).toBeDisabled();
    await expect(
      dialog.queryByRole("button", { name: "ยกเลิก" }),
    ).not.toBeInTheDocument();
  },
};

export const Phone: Story = { ...phone };
