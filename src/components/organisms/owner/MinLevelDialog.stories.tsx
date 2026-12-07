import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, waitFor, within } from "storybook/test";
import { Button } from "@/components/atoms/Button";
import {
  WithWorkspace,
  phone,
  sampleDb,
} from "@/components/organisms/workspace/storyWorkspace";
import {
  branches,
  centralPlace,
  materialList,
  type Material,
} from "@/lib/store";
import { MinLevelDialog } from "./MinLevelDialog";

const material = materialList(sampleDb).find((m) => m.id === "m1")!;
const other = materialList(sampleDb).find((m) => m.id === "m2")!;

const Opened = ({ item, place }: { item: Material; place: string }) => {
  const [open, setOpen] = useState(true);
  return (
    <WithWorkspace account="owner">
      {(ws) => (
        <>
          <Button onClick={() => setOpen(true)}>เปิด</Button>
          {open && (
            <MinLevelDialog
              ws={ws}
              item={item}
              place={place}
              onClose={() => setOpen(false)}
            />
          )}
        </>
      )}
    </WithWorkspace>
  );
};

const meta = {
  title: "Organisms/Owner/MinLevelDialog",
  component: Opened,
  tags: ["!autodocs"],
  args: { item: material, place: centralPlace },
  argTypes: { item: { control: false } },
  parameters: { db: sampleDb },
} satisfies Meta<typeof Opened>;
export default meta;
type Story = StoryObj<typeof meta>;

/** ขั้นต่ำที่ Owner ตั้งไว้ (คลังกลาง 500): ช่องขั้นต่ำเริ่มจาก 500 ใต้ช่องบอกค่าตั้งต้น (พอใช้ 5 วัน)
 *  ปุ่ม「ใช้ค่าตั้งต้น」ล้างกลับเป็นค่าตั้งต้น */
export const Custom: Story = {
  play: async ({ canvasElement }) => {
    const dialog = within(
      within(canvasElement.ownerDocument.body).getByRole("dialog"),
    );
    await expect(dialog.getByRole("spinbutton")).toHaveValue(500);
    // The dialog scales in.
    await waitFor(() =>
      expect(
        dialog.getByRole("button", { name: "ใช้ค่าตั้งต้น" }),
      ).toBeVisible(),
    );
  },
};

/** ยังใช้ค่าตั้งต้น (สาขา: พอใช้ 2 วัน): ไม่มีปุ่ม「ใช้ค่าตั้งต้น」 */
export const Default: Story = {
  args: { item: other, place: branches[0] },
  play: async ({ canvasElement }) => {
    const dialog = within(
      within(canvasElement.ownerDocument.body).getByRole("dialog"),
    );
    await expect(
      dialog.queryByRole("button", { name: "ใช้ค่าตั้งต้น" }),
    ).not.toBeInTheDocument();
  },
};

export const Phone: Story = { ...phone };
