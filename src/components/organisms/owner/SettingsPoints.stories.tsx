import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import {
  WithWorkspace,
  phone,
  sampleDb,
} from "@/components/organisms/workspace/storyWorkspace";
import { latestDatabase } from "@/lib/persistence";
import { points } from "@/lib/store";
import { SettingsPoints } from "./SettingsPoints";

const Points = () => (
  <WithWorkspace account="owner">
    {(ws) => <SettingsPoints ws={ws} />}
  </WithWorkspace>
);

const meta = {
  title: "Organisms/Owner/SettingsPoints",
  component: Points,
  // The point's form is a modal dialog.
  tags: ["!autodocs"],
  parameters: { db: sampleDb },
} satisfies Meta<typeof Points>;
export default meta;
type Story = StoryObj<typeof meta>;

const dialogOf = (canvasElement: HTMLElement) =>
  within(within(canvasElement.ownerDocument.body).getByRole("dialog"));

/** 「จุดขาย」: ทุกจุดขายของทุกโปรเจกต์ · ประเภท (Delivery / บูธ พร้อมวันเริ่ม–วันจบ และค่าเช่า) ·
 *  ช่องทางขาย · สถานะ เปิดขาย (เขียว) / ยังไม่เริ่ม (เหลือง) / จบแล้ว (เทา) · ปุ่ม「แก้ไข」ทุกแถว ·
 *  ปุ่ม「เพิ่มจุดขาย」ที่หัวการ์ด */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const card = within(
      await within(canvasElement).findByRole("region", { name: "จุดขาย" }),
    );
    await expect(card.getByText("สาขาศาลาแดง")).toBeVisible();
    await expect(card.getAllByText("เปิดขาย").length).toBeGreaterThan(0);
  },
};

/** 「เพิ่มจุดขาย」: โปรเจกต์ · ชื่อจุดขาย · (บูธ: วันเริ่ม วันจบ ค่าเช่า) · ช่องทางขาย ·
 *  บันทึกแล้วจุดขายใหม่ได้รหัส pt- */
export const Add: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(
      await within(canvasElement).findByRole("button", { name: "เพิ่มจุดขาย" }),
    );
    const dialog = dialogOf(canvasElement);
    await userEvent.type(dialog.getByLabelText("ชื่อจุดขาย"), "สาขาบางนา");
    await userEvent.click(dialog.getAllByRole("checkbox")[0]);
    await userEvent.click(dialog.getByRole("button", { name: "บันทึก" }));
    await waitFor(() =>
      expect(
        points(latestDatabase().config).find((pt) => pt.name === "สาขาบางนา")
          ?.id,
      ).toMatch(/^pt-\d+$/),
    );
  },
};

/** มือถือ */
export const Phone: Story = { ...phone };
