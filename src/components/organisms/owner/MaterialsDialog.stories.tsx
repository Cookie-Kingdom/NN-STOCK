import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";
import { Button } from "@/components/atoms/Button";
import {
  WithWorkspace,
  sampleDb,
} from "@/components/organisms/workspace/storyWorkspace";
import { latestDatabase } from "@/lib/persistence";
import { ingredientList, materialList } from "@/lib/store";
import { MaterialsDialog } from "./MaterialsDialog";

const Opened = ({
  list = "materials",
}: {
  list?: "materials" | "ingredients";
}) => {
  const [open, setOpen] = useState(true);
  return (
    <WithWorkspace account="owner">
      {(ws) => (
        <>
          <Button onClick={() => setOpen(true)}>เปิดรายการ</Button>
          {ws.toast.message && <p role="status">{ws.toast.message}</p>}
          {open && (
            <MaterialsDialog
              ws={ws}
              list={list}
              onClose={() => setOpen(false)}
            />
          )}
        </>
      )}
    </WithWorkspace>
  );
};
const meta = {
  title: "Organisms/Owner/MaterialsDialog",
  component: Opened,
  tags: ["!autodocs"],
  parameters: { db: sampleDb },
} satisfies Meta<typeof Opened>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Both lists ask before soft deletion; opening the confirmation makes no write. */
export const DeleteConfirm: Story = {
  play: async ({ canvas, userEvent, args }) => {
    const item = (
      args.list === "ingredients"
        ? ingredientList(sampleDb.config)
        : materialList(sampleDb)
    ).find((row) => !row.removed)!;
    await userEvent.type(await canvas.findByRole("searchbox"), item.sku);
    await userEvent.click(
      await canvas.findByRole("button", { name: `ลบ ${item.name}` }),
    );
    await expect(
      await canvas.findByRole("dialog", {
        name: args.list === "ingredients" ? "ลบวัตถุดิบ" : "ลบวัสดุบรรจุภัณฑ์",
      }),
    ).toBeVisible();
    await expect(latestDatabase()).toEqual(sampleDb);
  },
};
export const DeleteConfirmDark: Story = {
  ...DeleteConfirm,
  globals: { theme: "dark" },
};
export const DeleteIngredientConfirm: Story = {
  ...DeleteConfirm,
  args: { list: "ingredients" },
};
export const DeleteIngredientConfirmDark: Story = {
  ...DeleteIngredientConfirm,
  globals: { theme: "dark" },
};

export const CancelThenDelete: Story = {
  play: async (context) => {
    const { canvas, userEvent, args } = context;
    const read = () =>
      args.list === "ingredients"
        ? ingredientList(latestDatabase().config)
        : materialList(latestDatabase());
    const item = read().find((row) => !row.removed)!;
    const title =
      args.list === "ingredients" ? "ลบวัตถุดิบ" : "ลบวัสดุบรรจุภัณฑ์";
    await DeleteConfirm.play!(context);
    await userEvent.click(
      within(canvas.getByRole("dialog", { name: title })).getByRole("button", {
        name: "ยกเลิก",
      }),
    );
    await expect(latestDatabase()).toEqual(sampleDb);
    await userEvent.click(
      canvas.getByRole("button", { name: `ลบ ${item.name}` }),
    );
    await userEvent.click(
      within(await canvas.findByRole("dialog", { name: title })).getByRole(
        "button",
        { name: "ยืนยัน" },
      ),
    );
    await expect(await canvas.findByRole("status")).toHaveTextContent(
      `ลบแล้ว: ${item.name}`,
    );
    await expect(
      read().find((row) => row.id === item.id)?.removed,
    ).toBeTruthy();
    await userEvent.click(
      canvas.getByRole("button", { name: /แสดงรายการที่ลบ/ }),
    );
    await expect(
      await canvas.findByRole("button", { name: `กู้คืน ${item.name}` }),
    ).toBeVisible();
  },
};
export const CancelThenDeleteIngredient: Story = {
  ...CancelThenDelete,
  args: { list: "ingredients" },
};
