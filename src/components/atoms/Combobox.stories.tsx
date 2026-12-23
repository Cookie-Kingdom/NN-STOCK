import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { Button } from "@/components/atoms/Button";
import { Combobox, SearchSelect } from "./Combobox";

const meta = {
  title: "Atoms/Combobox",
  component: Combobox,
  args: {
    value: "",
    onChange: () => {},
    placeholder: "พิมพ์หรือเลือกผู้ขาย",
    options: [
      { value: "Foodiva" },
      { value: "Chef House" },
      { value: "ร้านข้าวสารเจริญ" },
      { value: "ร้านเครื่องเทศเจ๊หมวย" },
      { value: "ร้านบรรจุภัณฑ์ไทย" },
    ],
  },
  argTypes: {
    disabled: { control: "boolean" },
  },
  // The story holds the text, so typing and picking show on the control.
  render: function Render(args) {
    const [value, setValue] = useState(args.value);
    return (
      <div className="w-72">
        <Combobox {...args} value={value} onChange={setValue} />
      </div>
    );
  },
} satisfies Meta<typeof Combobox>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Click it to list every suggestion, or type: the list narrows to the suggestions that
 *  hold the typed text (try "ร้าน"). Text that matches none stands as typed. */
export const Default: Story = {
  args: { disabled: false },
};

/** Holding a suggestion: a click lists them all again, with a check beside this one. */
export const Chosen: Story = {
  args: { value: "Chef House" },
};

/** `strict`: only a suggestion stands. Type "foodiva " and leave the field: it becomes
 *  "Foodiva"; type a name that is not listed and leave: the field is cleared. */
export const Strict: Story = {
  args: { strict: true, placeholder: "ค้นหาแล้วเลือกผู้ขาย" },
};

/** A suggestion with a `label` of its own (a SKU): shown beside the text, and typing it
 *  finds the row (try "0012"). */
export const WithLabels: Story = {
  args: {
    placeholder: "พิมพ์หรือเลือกรายการ",
    options: [
      { value: "ถุงซีลเนื้อ", label: "MAT-0011" },
      { value: "หมึกพิมพ์", label: "MAT-0012" },
      { value: "กล่องอินฟลูเอนเซอร์", label: "MAT-0013" },
    ],
  },
};

const onForget = fn();
/** `history`: names typed before, as a browser fills in a form. A click lists nothing; typing finds
 *  the names that hold the text, each over its `detail`. 「✕」 (or Shift+Delete) forgets one. */
export const History: Story = {
  args: {
    history: true,
    onForget,
    placeholder: undefined,
    options: [
      { value: "ร้านกอไก่", label: "ร้านกอไก่", detail: "คุณเอ · 99 สีลม" },
      { value: "ร้านขอไข่", label: "ร้านขอไข่" },
      { value: "Foodiva", label: "Foodiva" },
    ],
  },
  play: async ({ canvas, userEvent }) => {
    const input = canvas.getByRole("combobox");
    await userEvent.click(input);
    await expect(canvas.queryAllByRole("option")).toHaveLength(0);
    await userEvent.type(input, "ร้าน");
    await expect(canvas.getAllByRole("option")).toHaveLength(2);
    await expect(canvas.getByText("คุณเอ · 99 สีลม")).toBeVisible();
    await userEvent.click(
      canvas.getByRole("button", { name: "ลบ ร้านขอไข่ จากรายการที่จำไว้" }),
    );
    await expect(onForget).toHaveBeenCalledWith("ร้านขอไข่");
    await expect(input).toHaveValue("ร้าน");
  },
};
export const HistoryDark: Story = { ...History, globals: { theme: "dark" } };

/** `SearchSelect`: a Select that is searched. The value is the option's id, the field reads
 *  its label; type "ถุง" or "0012" and pick, or type junk and leave: the choice stands. */
export const Search: Story = {
  render: function Render() {
    const [value, setValue] = useState("");
    return (
      <div className="w-72">
        <SearchSelect
          aria-label="วัสดุ"
          placeholder="เลือกวัสดุ"
          value={value}
          onChange={setValue}
          options={[
            { value: "m1", label: "ถุงซีลเนื้อ", hint: "MAT-0011" },
            { value: "m2", label: "หมึกพิมพ์", hint: "MAT-0012" },
            { value: "m3", label: "กล่องอินฟลูเอนเซอร์", hint: "MAT-0013" },
          ]}
        />
      </div>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("combobox"));
    await expect(
      canvas.queryByRole("option", { name: "เลือกวัสดุ" }),
    ).toBeNull();
    await expect(canvas.getAllByRole("option")).toHaveLength(3);
    await userEvent.click(canvas.getByRole("option", { name: /ถุงซีลเนื้อ/ }));
    await expect(canvas.getByRole("combobox")).toHaveValue("ถุงซีลเนื้อ");
  },
};

export const SearchDark: Story = { ...Search, globals: { theme: "dark" } };

/** Enter commits a typed label or highlighted row before any form can submit. */
export const SearchEnter: Story = {
  render: function Render() {
    const [value, setValue] = useState("old");
    const [submitted, setSubmitted] = useState(0);
    return (
      <form
        onSubmit={(event) => {
          event.preventDefault();
          setSubmitted(submitted + 1);
        }}
      >
        <SearchSelect
          aria-label="รายการ"
          value={value}
          onChange={setValue}
          options={[
            { value: "old", label: "Old item" },
            { value: "new", label: "New item" },
          ]}
        />
        <output aria-label="ส่งแล้ว">{submitted}</output>
        <Button type="submit">Save</Button>
      </form>
    );
  },
  play: async ({ canvas, userEvent }) => {
    const input = canvas.getByRole("combobox");
    await userEvent.clear(input);
    await userEvent.type(input, "New item{Enter}");
    await expect(input).toHaveAttribute("data-value", "new");
    await expect(canvas.getByLabelText("ส่งแล้ว")).toHaveTextContent("0");
    await userEvent.clear(input);
    await userEvent.type(input, "unlisted{Enter}");
    await expect(input).toHaveValue("New item");
    await expect(input).toHaveAttribute("data-value", "new");
    await expect(canvas.getByLabelText("ส่งแล้ว")).toHaveTextContent("0");
    await userEvent.clear(input);
    await userEvent.type(input, "Old{ArrowDown}{Enter}");
    await expect(input).toHaveAttribute("data-value", "old");
    await expect(canvas.getByLabelText("ส่งแล้ว")).toHaveTextContent("0");
    await userEvent.click(canvas.getByRole("button", { name: "Save" }));
    await expect(canvas.getByLabelText("ส่งแล้ว")).toHaveTextContent("1");
  },
};
export const SearchEnterDark: Story = {
  ...SearchEnter,
  globals: { theme: "dark" },
};

const onAdd = fn();
/** `add`: แถวสุดท้ายของรายการเสมอ แม้ไม่มีตัวเลือกตรงกับคำที่พิมพ์ · ลูกศรขึ้นจากบนสุดไปที่แถวนี้ทันที */
export const AddChoice: Story = {
  args: { add: { label: "+ เพิ่มสินค้า", onAdd } },
  play: async ({ canvas, userEvent }) => {
    const input = canvas.getByRole("combobox");
    await userEvent.click(input);
    await expect(canvas.getAllByRole("option").at(-1)).toHaveTextContent(
      "+ เพิ่มสินค้า",
    );
    await userEvent.type(input, "ไม่มีในรายการ");
    await expect(canvas.getAllByRole("option")).toHaveLength(1);
    await userEvent.keyboard("{ArrowUp}{Enter}");
    await expect(onAdd).toHaveBeenCalledWith("ไม่มีในรายการ", input);
  },
};
export const AddChoiceDark: Story = {
  ...AddChoice,
  globals: { theme: "dark" },
};
