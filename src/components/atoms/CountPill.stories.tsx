import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Bell } from "lucide-react";
import { CountPill } from "./CountPill";

const meta = {
  title: "Atoms/CountPill",
  component: CountPill,
  args: { children: 3 },
} satisfies Meta<typeof CountPill>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A count of things not recorded yet: a red pill (the `destructive` tokens, contrast
 *  ≥ 4.5:1 in both themes) so it stands out, and the number carries the meaning. It sits on
 *  the corner of an icon button (the bell). */
export const Default: Story = {
  argTypes: { children: { control: "text" } },
  render: (args) => (
    <span className="relative grid size-11 place-items-center rounded-md border border-border">
      <Bell size={19} />
      <CountPill {...args} />
    </span>
  ),
};
