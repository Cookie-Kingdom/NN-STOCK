import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { ScrollX } from "./ScrollX";

const meta = {
  title: "Atoms/ScrollX",
  component: ScrollX,
  decorators: [
    (Story) => (
      <div className="max-w-80 rounded-lg border border-border bg-surface">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ScrollX>;

export default meta;
type Story = StoryObj<typeof meta>;

const cells = [
  "รหัส",
  "ชื่อรายการ",
  "หน่วยนับ",
  "คงเหลือ",
  "รับเพิ่ม",
  "ใช้ไป",
];

/** A table wider than its box: the right edge fades until it is scrolled to, then the left
 *  edge does. */
export const Wide: Story = {
  args: {
    children: (
      <table className="border-collapse text-body-sm">
        <tbody>
          {[1, 2, 3].map((row) => (
            <tr key={row}>
              {cells.map((cell) => (
                <td
                  key={cell}
                  className="border-b border-border px-4 py-3 whitespace-nowrap"
                >
                  {cell} {row}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    ),
  },
};

/** A table that fits: no fade. */
export const Fits: Story = {
  args: {
    children: (
      <table className="w-full border-collapse text-body-sm">
        <tbody>
          <tr>
            <td className="border-b border-border px-4 py-3">MAT-0001</td>
            <td className="border-b border-border px-4 py-3">กล่อง</td>
          </tr>
        </tbody>
      </table>
    ),
  },
};
