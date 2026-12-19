import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Money } from "@/lib/units";
import { Delta } from "./overviewParts";

const meta = {
  title: "Organisms/Owner/Delta",
  component: Delta,
  args: {
    now: Money.of(120),
    before: Money.of(100),
    versus: "จากช่วงเดียวกันของเดือนก่อน",
  },
} satisfies Meta<typeof Delta>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Increase: Story = {};
export const Decrease: Story = { args: { now: Money.of(80) } };
export const Unchanged: Story = { args: { now: Money.of(100) } };
export const NoPreviousIncome: Story = { args: { before: Money.zero } };
export const Empty: Story = { args: { now: Money.zero, before: Money.zero } };
