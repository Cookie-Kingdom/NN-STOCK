import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { Button } from "@/components/atoms/Button";
import { latestDatabase } from "@/lib/persistence";
import { projects } from "@/lib/store";
import { AddProjectDialog } from "./AddProjectDialog";
import { WithWorkspace, phone, sampleDb } from "./storyWorkspace";

const Opened = () => {
  const [open, setOpen] = useState(true);
  return (
    <WithWorkspace account="owner">
      {(ws) => (
        <>
          <Button onClick={() => setOpen(true)}>เปิด</Button>
          {open && <AddProjectDialog ws={ws} onClose={() => setOpen(false)} />}
        </>
      )}
    </WithWorkspace>
  );
};

const meta = {
  title: "Organisms/Workspace/AddProjectDialog",
  component: Opened,
  tags: ["!autodocs"],
  parameters: { db: sampleDb },
} satisfies Meta<typeof Opened>;
export default meta;
type Story = StoryObj<typeof meta>;

const dialogOf = (canvasElement: HTMLElement) =>
  within(within(canvasElement.ownerDocument.body).getByRole("dialog"));

/** ฟอร์มเพิ่มโปรเจกต์ (mockup `addProject`): ประเภท (ออกบูธ · Delivery) · ชื่อโปรเจกต์ · ชื่อจุดขาย ·
 *  วันเริ่ม/วันจบ (เฉพาะบูธ; วันเริ่มตั้งต้นวันนี้) · ช่องทางขาย (บูธเริ่มที่ เงินสดหน้าบูธ + QR,
 *  Delivery เริ่มที่ LINE MAN + Grab) · ปุ่ม「เพิ่ม」กดไม่ได้จนกว่าจะใส่ชื่อโปรเจกต์และจุดขาย ·
 *  บูธที่ไม่ใส่วันจบ หรือไม่เลือกช่องทาง: เว็บไม่รับ บอกเหตุผลข้างปุ่ม */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const dialog = dialogOf(canvasElement);
    const add = dialog.getByRole("button", { name: "เพิ่ม" });
    await expect(add).toBeDisabled();
    await expect(
      dialog.getByRole("checkbox", { name: "เงินสดหน้าบูธ" }),
    ).toBeChecked();
    await expect(
      dialog.getByRole("checkbox", { name: "LINE MAN" }),
    ).not.toBeChecked();
    await userEvent.type(
      dialog.getByLabelText("ชื่อโปรเจกต์"),
      "Nerdnuea x ICONSIAM",
    );
    await userEvent.type(
      dialog.getByLabelText("ชื่อจุดขาย"),
      "บูธ ICONSIAM ชั้น G",
    );
    await expect(add).toBeEnabled();
    // No last day: refused by mutate, said beside the button.
    await userEvent.click(add);
    await expect(await dialog.findByRole("alert")).toHaveTextContent("วันจบ");
  },
};

/** Delivery: ไม่มีช่องวันที่ ช่องทางเริ่มที่แอป · กด「เพิ่ม」บันทึกเป็นโน้ต config หนึ่งรายการ
 *  (slug จากชื่อ, จุดขายได้ pt-<n>) แล้ว popup ปิด */
export const Delivery: Story = {
  play: async ({ canvasElement }) => {
    const dialog = dialogOf(canvasElement);
    await userEvent.click(dialog.getByRole("combobox", { name: "ประเภท" }));
    await userEvent.click(
      within(canvasElement.ownerDocument.body).getByRole("option", {
        name: "Delivery",
      }),
    );
    await expect(dialog.queryByText("วันจบ")).not.toBeInTheDocument();
    await expect(
      dialog.getByRole("checkbox", { name: "LINE MAN" }),
    ).toBeChecked();
    await userEvent.type(
      dialog.getByLabelText("ชื่อโปรเจกต์"),
      "Nerdnuea Express",
    );
    await userEvent.type(dialog.getByLabelText("ชื่อจุดขาย"), "ครัวลาดพร้าว");
    await userEvent.click(dialog.getByRole("button", { name: "เพิ่ม" }));
    await waitFor(() =>
      expect(
        projects(latestDatabase().config).find(
          (p) => p.slug === "nerdnuea-express",
        ),
      ).toMatchObject({ type: "delivery", points: [{ name: "ครัวลาดพร้าว" }] }),
    );
  },
};

export const Phone: Story = { ...phone };
