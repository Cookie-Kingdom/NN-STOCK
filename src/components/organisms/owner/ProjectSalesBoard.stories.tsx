import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import {
  WithWorkspace,
  phone,
} from "@/components/organisms/workspace/storyWorkspace";
import { paragonProject, seed, shopProject } from "@/lib/store";
import { projectSalesDb } from "../../../../.storybook/fixtures";
import { ProjectSalesBoard } from "./ProjectSalesBoard";

const Board = ({ project }: { project: string }) => (
  <WithWorkspace account="owner">
    {(ws) => <ProjectSalesBoard ws={ws} project={project} />}
  </WithWorkspace>
);

const meta = {
  title: "Organisms/Owner/ProjectSalesBoard",
  component: Board,
  args: { project: paragonProject },
  argTypes: { project: { control: false } },
  parameters: { db: projectSalesDb() },
} satisfies Meta<typeof Board>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Paragon ทุกจุดขาย: ยอดขาย จำนวนที่ขาย วันที่ยังไม่ได้จด ยอดตามรายงานที่ยังไม่ได้จด ·
 *  กราฟยอดขายรายวันแยกช่องทาง · สถานะการจดยอด จุดขาย × วัน (✓ จดแล้ว – ปิด ! ยังไม่ได้จด · วันนี้) ·
 *  ยอดที่จดทุกจุดขาย */
export const Paragon: Story = {};

/** เนิร์ดเนื้อ Delivery: สองสาขา ช่องทาง LINE MAN และ Grab */
export const Delivery: Story = { args: { project: shopProject } };

/** ยังไม่มียอดขาย: ทุกตัวเลข 0 กราฟว่าง ตารางบอกว่ายังไม่มียอดขาย */
export const Empty: Story = { parameters: { db: seed } };

/** จอ 390px: ตารางอยู่ในกล่องเลื่อนข้าง หน้าไม่เลื่อนออกข้าง */
export const Phone: Story = { ...phone };
