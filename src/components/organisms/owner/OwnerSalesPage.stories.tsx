import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Composer } from "@/components/organisms/workspace/Composer";
import {
  WithWorkspace,
  phone,
} from "@/components/organisms/workspace/storyWorkspace";
import { paragonProject } from "@/lib/store";
import { projectSalesDb } from "../../../../.storybook/fixtures";
import { OwnerSalesPage } from "./OwnerSalesPage";

/** The page as the workspace hands it: the project open and the point the top bar picked. */
const Sales = ({ project, point }: { project: string; point?: string }) => (
  <WithWorkspace account="owner">
    {(ws) => (
      <>
        <OwnerSalesPage ws={ws} project={project} point={point} />
        <Composer ws={ws} />
      </>
    )}
  </WithWorkspace>
);

const meta = {
  title: "Organisms/Owner/OwnerSalesPage",
  component: Sales,
  args: { project: paragonProject },
  argTypes: { project: { control: false }, point: { control: false } },
  parameters: { db: projectSalesDb() },
} satisfies Meta<typeof Sales>;

export default meta;
type Story = StoryObj<typeof meta>;

/** ยังไม่เลือกจุดขาย: ภาพรวมทุกจุดขายของโปรเจกต์ (ProjectSalesBoard) */
export const AllPoints: Story = {};

/** เลือกจุดขายที่แถบบน: ฟอร์มจดยอดของจุดนั้น จดแทนในชื่อ Owner (SaleSheet) */
export const PointPicked: Story = {
  tags: ["!autodocs"],
  args: { point: "pt-1" },
};

/** จอ 390px: หน้าไม่เลื่อนออกข้าง */
export const Phone: Story = { ...phone };
