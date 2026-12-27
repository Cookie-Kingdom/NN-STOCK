import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, within } from "storybook/test";
import { ConfirmDialog } from "./ConfirmDialog";

const meta = {
  title: "Molecules/ConfirmDialog",
  component: ConfirmDialog,
  // A modal <dialog> per story would stack on a Docs page.
  tags: ["!autodocs"],
  args: {
    title: "ลบรายการ",
    children:
      "ลบ「เนื้อวากิว」? จะหายจากรายการและฟอร์มใหม่ ส่วนยอดที่เคยจดยังนับตามเดิม",
    onConfirm: fn(),
    onClose: fn(),
  },
} satisfies Meta<typeof ConfirmDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The ask before a Settings row is deleted: 「ยกเลิก」 has focus, so Enter does no harm. */
export const Default: Story = {
  play: async () => {
    const body = within(document.body);
    const cancel = await body.findByRole("button", { name: "ยกเลิก" });
    const confirm = body.getByRole("button", { name: "ยืนยัน" });
    await expect(cancel).toHaveFocus();
    await expect(
      cancel.compareDocumentPosition(confirm) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  },
};
export const Dark: Story = { ...Default, globals: { theme: "dark" } };

/** 「ยืนยัน」 pressed: both buttons off while the save runs. */
export const Saving: Story = { args: { saving: true } };

/** The save was refused: the reason in place of the message, the confirm off. */
export const Error: Story = {
  args: { error: "รายการเนื้อดิบ: 「เนื้อ」ลบไม่ได้" },
};

export const AddMeat: Story = {
  args: {
    title: "เพิ่มชนิดเนื้อ",
    children:
      "เพิ่ม「เนื้อวัว」เป็นเนื้อดิบ (RM) ? บันทึกแล้วเปลี่ยนประเภทและรหัสไม่ได้",
  },
};
