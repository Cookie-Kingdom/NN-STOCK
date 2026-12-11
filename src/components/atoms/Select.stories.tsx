import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { Button } from "@/components/atoms/Button";
import { Input } from "@/components/atoms/Input";
import { Dialog } from "@/components/molecules/Dialog";
import { FormField } from "@/components/molecules/FormField";
import { phone } from "@/components/organisms/workspace/storyWorkspace";
import { ScrollX } from "./ScrollX";
import { Select } from "./Select";

const meta = {
  title: "Atoms/Select",
  component: Select,
  args: {
    value: "",
    placeholder: "เลือกสาขา",
    onChange: () => {},
    options: [
      { value: "saladaeng", label: "ศาลาแดง" },
      { value: "minburi", label: "มีนบุรี" },
    ],
  },
  argTypes: {
    variant: { control: "inline-radio", options: ["form", "table", "filter"] },
    disabled: { control: "boolean" },
  },
  // The story holds the value, so picking a row shows on the control.
  render: function Render(args) {
    const [value, setValue] = useState(args.value);
    return (
      <div className="w-72">
        <Select {...args} value={value} onChange={setValue} />
      </div>
    );
  },
} satisfies Meta<typeof Select>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Pick the state in Controls:
 *  - `variant`: form (default), table, or filter (compact, for a filter bar)
 *  - `disabled`: cannot be changed
 *
 *  Click it, or focus it and press Enter, Space or an arrow, to open the list. */
export const Default: Story = {
  args: {
    variant: "form",
    disabled: false,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("combobox"));
    await expect(
      canvas.queryByRole("option", { name: "เลือกสาขา" }),
    ).toBeNull();
    await expect(canvas.getAllByRole("option")).toHaveLength(2);
    await userEvent.keyboard("{ArrowDown}{Enter}");
    await expect(canvas.getByRole("combobox")).toHaveTextContent("มีนบุรี");
  },
};

export const Dark: Story = { globals: { theme: "dark" } };

/** A choice is made: its label on the control, and a check beside it in the list. */
export const Chosen: Story = {
  args: { value: "minburi" },
};

/** More rows than fit: the list scrolls and opens on the chosen row. Near the bottom of
 *  the window it opens upwards. */
export const LongList: Story = {
  args: {
    value: "14:00",
    placeholder: "เลือกเวลา",
    options: [
      ...Array.from({ length: 24 }, (_, hour) => ({
        value: `${String(hour).padStart(2, "0")}:00`,
      })),
    ],
  },
};

/** In a filter bar: as wide as its text, and the list may be wider than the control. */
export const Filter: Story = {
  args: {
    variant: "filter",
    options: [
      { value: "", label: "ทั้งหมด" },
      { value: "Nerdnuea x LINE MAN" },
      { value: "งานอีเวนต์" },
      { value: "ส่วนกลาง" },
    ],
  },
  render: function Render(args) {
    const [value, setValue] = useState(args.value);
    return <Select {...args} value={value} onChange={setValue} />;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("combobox"));
    await expect(
      canvas.getByRole("option", { name: "ทั้งหมด" }),
    ).toBeInTheDocument();
  },
};

/** The last field of a phone form, right above the dialog's footer. With a touch screen
 *  (DevTools: device toolbar) the list sits in the page under the box and, as it opens,
 *  scrolls the dialog's body until the whole list is above 「บันทึก」. */
export const PhoneInDialog: Story = {
  // A modal <dialog> would cover the Docs page.
  tags: ["!autodocs"],
  ...phone,
  args: {
    placeholder: "เลือกประเภท",
    options: ["วัตถุดิบ", "บรรจุภัณฑ์", "อุปกรณ์", "อื่น ๆ"].map((value) => ({
      value,
    })),
  },
  render: function Render(args) {
    const [value, setValue] = useState(args.value);
    return (
      <Dialog title="เพิ่มรายการ" onClose={() => {}}>
        <div className="grid min-h-0 flex-auto scroll-area content-start gap-4 overflow-y-auto p-4">
          {Array.from({ length: 6 }, (_, i) => (
            <FormField key={i} label={`ช่อง ${i + 1}`}>
              <Input />
            </FormField>
          ))}
          <FormField label="ประเภท">
            <Select {...args} value={value} onChange={setValue} />
          </FormField>
        </div>
        <footer className="flex justify-end border-t border-border bg-bg px-4 py-3">
          <Button tone="success" variant="primary">
            บันทึก
          </Button>
        </footer>
      </Dialog>
    );
  },
};

/** In a table row inside a `ScrollX`: the list is in the top layer, never clipped by the
 *  table box, on a touch screen too (check with a touch device in the viewport toolbar). */
export const InTable: Story = {
  args: {
    variant: "table",
    placeholder: "เลือกประเภท",
    options: [
      { value: "raw", label: "เนื้อดิบ" },
      { value: "cooked", label: "เนื้อสุก" },
    ],
  },
  render: function Render(args) {
    const [value, setValue] = useState(args.value);
    return (
      <ScrollX className="max-w-80 rounded-lg border border-border bg-surface">
        <table className="border-collapse text-body-sm">
          <tbody>
            <tr>
              <td className="px-4 py-3 whitespace-nowrap">RM-0001</td>
              <td className="w-40 px-4 py-3">
                <Select {...args} value={value} onChange={setValue} />
              </td>
              <td className="px-4 py-3 whitespace-nowrap">หน่วยนับ กก.</td>
            </tr>
          </tbody>
        </table>
      </ScrollX>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("combobox"));
    await expect(canvas.getByRole("listbox")).toHaveAttribute("popover");
  },
};
