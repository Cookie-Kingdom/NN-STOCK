import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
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
        <p className="col-span-full m-0 text-body-sm">
          พิมพ์บนเอกสาร: {addressText(value) || "—"}
        </p>
      </>
    );
  },
} satisfies Meta<typeof AddressFields>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {};

export const Bangkok: Story = {
  args: {
    value: JSON.stringify({
      house: "295/87",
      moo: "5",
      soi: "รามอินทรา 119/1",
      subdistrict: "มีนบุรี",
      district: "มีนบุรี",
      province: "กรุงเทพมหานคร",
      postcode: "10510",
    }),
  },
};

export const Province: Story = {
  args: {
    label: "ที่อยู่ลูกค้า",
    value: JSON.stringify({
      house: "12/3",
      moo: "4",
      building: "อาคารสยามทาวเวอร์",
      room: "ชั้น 5 ห้อง 502",
      road: "บางนา-ตราด",
      subdistrict: "บางพลีใหญ่",
      district: "บางพลี",
      province: "สมุทรปราการ",
      postcode: "10540",
    }),
  },
};

/** An address of one line, saved before the parts. */
export const OldLine: Story = {
  args: { value: "99 ถนนสีลม แขวงสีลม เขตบางรัก กรุงเทพฯ 10500" },
};
