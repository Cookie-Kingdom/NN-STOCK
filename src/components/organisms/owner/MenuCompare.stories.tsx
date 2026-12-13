import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect } from "storybook/test";
import {
  WithWorkspace,
  phone,
  wide,
} from "@/components/organisms/workspace/storyWorkspace";
import { today } from "@/lib/format";
import { seed, type Database } from "@/lib/store";
import { menuDb } from "../../../../.storybook/fixtures";
import { MenuCompare } from "./MenuCompare";

const Compare = () => (
  <WithWorkspace account="owner">
    {(ws) => <MenuCompare ws={ws} />}
  </WithWorkspace>
);

const meta = {
  title: "Organisms/Owner/MenuCompare",
  component: Compare,
  parameters: { db: menuDb(today()) },
} satisfies Meta<typeof Compare>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 30 วันล่าสุด: เทียบสองเมนูที่ขายได้มากสุด (ประโยคสรุป ตาราง「ดีกว่า」ช่องทาง กลุ่ม) · ราคาหนึ่งหน่วยไปไหน
 *  (เนื้อ วัตถุดิบ บรรจุภัณฑ์ ต้นทุนอื่น GP กำไร) · อันดับขายได้/กำไรรวม · เมทริกซ์เมนู · ทุกเมนูพร้อมกลุ่ม
 *  และคำแนะนำ (เนื้อแดดเดียว「ยังไม่มียอดขาย」) */
export const Overview: Story = {
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("img", {
        name: "เมทริกซ์เมนู ขายได้เทียบกำไรต่อชิ้น",
      }),
    ).toBeVisible();
    await expect(
      canvas.getByRole("table", { name: "ทุกเมนู" }),
    ).toHaveTextContent("ยังไม่มียอดขาย");
    await expect(canvas.getAllByText("ดีกว่า").length).toBeGreaterThan(0);
  },
};

/** มีเมนูเดียว (กล่องมาตรฐาน): บอกให้เพิ่มเมนูก่อน */
export const OneMenu: Story = {
  parameters: { db: structuredClone(seed) as Database },
};

/** จอ 390px */
export const Phone: Story = { ...phone };

/** จอ 1920px */
export const Wide: Story = { ...wide };
