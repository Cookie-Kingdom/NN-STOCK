import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn } from "storybook/test";
import { addressText } from "@/lib/address";
import { AddressFields } from "./AddressFields";

const meta = {
  title: "Molecules/AddressFields",
  component: AddressFields,
  args: { label: "ที่อยู่บริษัท", value: "", onChange: fn() },
  decorators: [
    (Story) => (
      <div className="grid max-w-2xl grid-cols-2 gap-4.5">
        <Story />
      </div>
    ),
  ],
  // The fields are controlled: the story keeps the value and shows the line it prints.
  render: function Render(args) {
    const [value, setValue] = useState(args.value);
    return (
      <>
        <AddressFields
          {...args}
          value={value}
          onChange={(next) => {
            setValue(next);
            args.onChange(next);
          }}
        />
        <p className="col-span-full m-0 text-body-sm whitespace-pre-line">
          พิมพ์บนเอกสาร: {addressText(value) || "—"}
        </p>
      </>
    );
  },
} satisfies Meta<typeof AddressFields>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {};

/** Typed in the one box: its line breaks are kept and printed. */
export const Typed: Story = {
  args: {
    value:
      "295/87 หมู่ 5 ซอยรามอินทรา 119/1\nแขวงมีนบุรี เขตมีนบุรี กรุงเทพมหานคร 10510",
  },
  play: async ({ canvas, userEvent, args }) => {
    const box = canvas.getByRole("textbox", { name: "ที่อยู่บริษัท" });
    await expect(box).toHaveValue(args.value);
    await userEvent.type(box, "{enter}โทร 02-000-0000");
    await expect(args.onChange).toHaveBeenLastCalledWith(
      `${args.value}\nโทร 02-000-0000`,
    );
  },
};

/** Saved in parts (2026-12-11 to 12-16): shown as its one line; the first edit saves text. */
export const SavedInParts: Story = {
  args: {
    label: "ที่อยู่ลูกค้า",
    value: JSON.stringify({
      house: "12/3",
      road: "บางนา-ตราด",
      subdistrict: "บางพลีใหญ่",
      district: "บางพลี",
      province: "สมุทรปราการ",
      postcode: "10540",
    }),
  },
  play: async ({ canvas, userEvent, args }) => {
    const line =
      "12/3 ถนนบางนา-ตราด ตำบลบางพลีใหญ่ อำเภอบางพลี จังหวัดสมุทรปราการ 10540";
    const box = canvas.getByRole("textbox", { name: "ที่อยู่ลูกค้า" });
    await expect(box).toHaveValue(line);
    await userEvent.type(box, " ");
    await expect(args.onChange).toHaveBeenLastCalledWith(`${line} `);
  },
};
