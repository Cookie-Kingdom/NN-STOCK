import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Delta } from "./overviewParts";

const meta = {
  title: "Organisms/Owner/Delta",
  component: Delta,
  args: { now: 120, before: 100, versus: "จากช่วงเดียวกันของเดือนก่อน" },
} satisfies Meta<typeof Delta>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Increase: Story = {};
export const Decrease: Story = { args: { now: 80 } };
export const Unchanged: Story = { args: { now: 100 } };
export const NoPreviousIncome: Story = { args: { before: 0 } };
export const Empty: Story = { args: { now: 0, before: 0 } };
