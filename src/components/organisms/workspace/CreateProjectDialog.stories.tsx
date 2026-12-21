import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, waitFor } from "storybook/test";
import { Button } from "@/components/atoms/Button";
import { latestDatabase } from "@/lib/persistence";
import { projects } from "@/lib/store";
import { CreateProjectDialog } from "./CreateProjectDialog";
import { WithWorkspace, sampleDb } from "./storyWorkspace";

const Opened = () => {
  const [open, setOpen] = useState(true);
  return (
    <WithWorkspace account="owner">
      {(ws) => (
        <>
          <Button onClick={() => setOpen(true)}>สร้างโปรเจกต์</Button>
          {ws.toast.message && <p role="status">{ws.toast.message}</p>}
          {open && (
            <CreateProjectDialog ws={ws} onClose={() => setOpen(false)} />
          )}
        </>
      )}
    </WithWorkspace>
  );
};
const meta = {
  title: "Organisms/Workspace/CreateProjectDialog",
  component: Opened,
  tags: ["!autodocs"],
  parameters: { db: sampleDb },
} satisfies Meta<typeof Opened>;
export default meta;
type Story = StoryObj<typeof meta>;

/** ถามชื่อโปรเจกต์อย่างเดียว ·「บันทึก」กดได้เมื่อใส่ชื่อแล้ว */
export const Empty: Story = {};
export const EmptyDark: Story = { globals: { theme: "dark" } };

/** ชื่อที่มีโปรเจกต์ใช้อยู่แล้ว (ตัวพิมพ์เล็กใหญ่ไม่นับ) ขึ้นข้อความแดงทันที และกดบันทึกไม่ได้ */
export const NameTaken: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(
      canvas.getByLabelText("ชื่อโปรเจกต์"),
      "nerdnuea x delivery",
    );
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "มีรายการนี้อยู่แล้ว",
    );
    await expect(canvas.getByRole("button", { name: "บันทึก" })).toBeDisabled();
  },
};

/** บันทึก: โปรเจกต์ใหม่ต่อท้าย config.projects ได้ slug จากชื่อ แล้ว popup ปิด */
export const Save: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(
      canvas.getByLabelText("ชื่อโปรเจกต์"),
      "Nerdnuea x ICONSIAM",
    );
    await userEvent.click(canvas.getByRole("button", { name: "บันทึก" }));
    await waitFor(() =>
      expect(projects(latestDatabase().config).at(-1)).toEqual({
        slug: "nerdnuea-x-iconsiam",
        name: "Nerdnuea x ICONSIAM",
      }),
    );
    await expect(canvas.queryByRole("dialog")).not.toBeInTheDocument();
  },
};
