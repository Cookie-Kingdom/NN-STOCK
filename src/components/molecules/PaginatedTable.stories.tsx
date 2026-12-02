import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { PaginatedTable } from "./PaginatedTable";

const meta = {
  title: "Molecules/PaginatedTable",
  component: PaginatedTable,
  args: {
    children: (
      <table>
        <thead>
          <tr>
            <th>รายการ</th>
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: 23 }, (_, i) => (
            <tr key={i}>
              <td>รายการ {i + 1}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td>รวมทั้งหมด 23 รายการ</td>
          </tr>
        </tfoot>
      </table>
    ),
  },
} satisfies Meta<typeof PaginatedTable>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole("row")).toHaveLength(12);
    await userEvent.click(canvas.getByRole("button", { name: "หน้าถัดไป" }));
    await expect(canvas.getByText("รายการ 11")).toBeVisible();
    await expect(canvas.getByText("รวมทั้งหมด 23 รายการ")).toBeVisible();
  },
};
export const Dark: Story = { globals: { theme: "dark" } };
export const Static: Story = {
  args: { paginate: false },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole("row")).toHaveLength(25);
    await expect(canvas.queryByRole("navigation")).not.toBeInTheDocument();
  },
};
export const Phone: Story = {
  globals: { viewport: { value: "phone", isRotated: false } },
};
