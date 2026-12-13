import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fireEvent, userEvent, waitFor, within } from "storybook/test";
import { Button } from "@/components/atoms/Button";
import {
  WithWorkspace,
  phone,
} from "@/components/organisms/workspace/storyWorkspace";
import { today } from "@/lib/format";
import { latestDatabase } from "@/lib/persistence";
import { staffList, type StaffMember } from "@/lib/store";
import { staffDb } from "../../../../.storybook/fixtures";
import { StaffDialog } from "./StaffDialog";

const db = staffDb(today());

const Opened = ({ member }: { member?: StaffMember }) => {
  const [open, setOpen] = useState(true);
  return (
    <WithWorkspace account="owner">
      {(ws) => (
        <>
          <Button onClick={() => setOpen(true)}>เปิด</Button>
          {open && (
            <StaffDialog
              ws={ws}
              member={member}
              onClose={() => setOpen(false)}
            />
          )}
        </>
      )}
    </WithWorkspace>
  );
};

const meta = {
  title: "Organisms/Owner/StaffDialog",
  component: Opened,
  tags: ["!autodocs"],
  parameters: { db },
} satisfies Meta<typeof Opened>;
export default meta;
type Story = StoryObj<typeof meta>;

const dialogOf = (canvasElement: HTMLElement) =>
  within(within(canvasElement.ownerDocument.body).getByRole("dialog"));

/** เพิ่มพนักงาน (mockup `addStaff`): ชื่อ · ตำแหน่ง · ประเภท รายวัน/รายเดือน · ค่าแรง · OT (เฉพาะรายวัน) ·
 *  ประจำที่ · ปุ่ม「เพิ่ม」กดไม่ได้จนกว่าจะใส่ชื่อและค่าแรง · ชื่อซ้ำ: เว็บไม่รับ บอกเหตุผลข้างปุ่ม ·
 *  เพิ่มแล้วได้รหัส ST- ถัดไป */
export const Add: Story = {
  play: async ({ canvasElement }) => {
    const dialog = dialogOf(canvasElement);
    const add = dialog.getByRole("button", { name: "เพิ่ม" });
    await expect(add).toBeDisabled();
    // shortcut: userEvent.type does not reach React inputs in this Storybook; fireEvent.change does.
    fireEvent.change(dialog.getByLabelText("ชื่อ"), {
      target: { value: "แพร" },
    });
    fireEvent.change(dialog.getByLabelText("ค่าแรง"), {
      target: { value: "520" },
    });
    await userEvent.click(add);
    await expect(await dialog.findByRole("alert")).toHaveTextContent(
      "มีรายการนี้อยู่แล้ว",
    );
    fireEvent.change(dialog.getByLabelText("ชื่อ"), {
      target: { value: "มิว" },
    });
    await userEvent.click(add);
    await waitFor(() =>
      expect(staffList(latestDatabase().config).at(-1)).toMatchObject({
        id: "ST-0004",
        name: "มิว",
        rate: 520,
      }),
    );
  },
};

/** แก้ไขพนักงาน: ประเภทแก้ไม่ได้ · เปลี่ยนค่าแรงแล้วมีช่อง「อัตราใหม่มีผลตั้งแต่」(ตั้งต้นวันนี้) ·
 *  ปุ่ม「ลบพนักงาน」 */
export const Edit: Story = {
  args: { member: staffList(db.config)[0] },
  play: async ({ canvasElement }) => {
    const dialog = dialogOf(canvasElement);
    await expect(
      dialog.getByRole("combobox", { name: "ประเภท" }),
    ).toBeDisabled();
    await expect(dialog.queryByText("อัตราใหม่มีผลตั้งแต่")).toBeNull();
    fireEvent.change(dialog.getByLabelText("ค่าแรง"), {
      target: { value: "550" },
    });
    await expect(dialog.getByText("อัตราใหม่มีผลตั้งแต่")).toBeInTheDocument();
    await expect(
      dialog.getByRole("button", { name: "ลบพนักงาน" }),
    ).toBeInTheDocument();
  },
};

/** จอ 390px */
export const Phone: Story = { ...phone };
