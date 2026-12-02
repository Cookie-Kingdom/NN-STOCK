import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";
import { Button } from "@/components/atoms/Button";
import { Panel } from "@/components/atoms/Panel";
import { TablePagination, usePagination } from "./TablePagination";

function Rows({ total = 47 }: { total?: number }) {
  const [resetKey, reset] = useState(0);
  const [count, setCount] = useState(total);
  const pagination = usePagination(count, String(resetKey));
  return (
    <div className="flex max-w-240 flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => reset(resetKey + 1)}>
          เปลี่ยนหน้าจอ
        </Button>
        <Button size="sm" onClick={() => setCount(11)}>
          เหลือ 11 รายการ
        </Button>
      </div>
      <Panel flush>
        <table className="w-full text-body-sm">
          <thead>
            <tr>
              <th className="px-5 py-2 text-left">รายการ</th>
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: count }, (_, i) => i + 1)
              .slice(pagination.start, pagination.end)
              .map((i) => (
                <tr key={i}>
                  <td className="border-t border-border px-5 py-2">
                    รายการที่ {i}
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
        <TablePagination total={count} {...pagination} />
      </Panel>
    </div>
  );
}

const meta = {
  title: "Molecules/TablePagination",
  component: Rows,
  args: { total: 47 },
} satisfies Meta<typeof Rows>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Dark: Story = { globals: { theme: "dark" } };
export const Phone: Story = {
  decorators: [
    (Story) => (
      <div className="w-80 max-w-full">
        <Story />
      </div>
    ),
  ],
};
export const TenRows: Story = {
  args: { total: 10 },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("navigation")).not.toBeInTheDocument();
    await expect(canvas.getAllByRole("row")).toHaveLength(11);
  },
};
export const ElevenRows: Story = {
  args: { total: 11 },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("navigation")).toBeInTheDocument();
    await expect(canvas.getAllByRole("row")).toHaveLength(11);
  },
};
export const Paging: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    await expect(canvas.getByText("1–10 จาก 47 รายการ")).toBeInTheDocument();
    await expect(
      canvas.getByRole("button", { name: "หน้าก่อนหน้า" }),
    ).toBeDisabled();
    await userEvent.click(canvas.getByRole("button", { name: "หน้าถัดไป" }));
    await expect(canvas.getByText("11–20 จาก 47 รายการ")).toBeInTheDocument();
    await expect(canvas.queryByText("รายการที่ 1")).not.toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "ไปหน้า 3" }));
    await expect(canvas.getByText("21–30 จาก 47 รายการ")).toBeInTheDocument();
    await expect(
      canvas.getByRole("button", { name: "ไปหน้า 3" }),
    ).toHaveAttribute("aria-current", "page");
    await userEvent.click(canvas.getByRole("button", { name: "หน้าก่อนหน้า" }));
    await expect(canvas.getByText("11–20 จาก 47 รายการ")).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "ไปหน้า 1" }));
    await expect(canvas.getByText("1–10 จาก 47 รายการ")).toBeInTheDocument();
    await userEvent.click(
      canvas.getByRole("combobox", { name: "จำนวนแถวต่อหน้า" }),
    );
    const body = within(canvasElement.ownerDocument.body);
    await expect(body.getAllByRole("option")).toHaveLength(5);
    await userEvent.click(body.getByRole("option", { name: "20" }));
    await expect(canvas.getByText("1–20 จาก 47 รายการ")).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "หน้าถัดไป" }));
    await userEvent.click(canvas.getByRole("button", { name: "หน้าถัดไป" }));
    await expect(canvas.getByText("41–47 จาก 47 รายการ")).toBeInTheDocument();
    await expect(
      canvas.getByRole("button", { name: "หน้าถัดไป" }),
    ).toBeDisabled();
    await userEvent.click(
      canvas.getByRole("button", { name: "เหลือ 11 รายการ" }),
    );
    await expect(canvas.getByText("1–11 จาก 11 รายการ")).toBeInTheDocument();
    await userEvent.click(
      canvas.getByRole("button", { name: "เปลี่ยนหน้าจอ" }),
    );
    await expect(canvas.getByText("1–10 จาก 11 รายการ")).toBeInTheDocument();
    await expect(
      canvas.getByRole("combobox", { name: "จำนวนแถวต่อหน้า" }),
    ).toHaveAttribute("data-value", "10");
  },
};

export const ManyPages: Story = {
  args: { total: 10000 },
  play: async ({ canvas, userEvent }) => {
    const navigation = within(canvas.getByRole("navigation"));
    await expect(
      navigation.getAllByRole("button", { name: /^ไปหน้า / }),
    ).toHaveLength(3);
    await userEvent.click(
      navigation.getByRole("button", { name: "ไปหน้า 1000" }),
    );
    await expect(
      canvas.getByText("9991–10000 จาก 10000 รายการ"),
    ).toBeInTheDocument();
    await expect(
      navigation.getByRole("button", { name: "หน้าถัดไป" }),
    ).toBeDisabled();
  },
};
