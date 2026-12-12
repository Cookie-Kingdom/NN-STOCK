import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { Composer } from "@/components/organisms/workspace/Composer";
import {
  WithWorkspace,
  phone,
  sampleDb,
} from "@/components/organisms/workspace/storyWorkspace";
import { branches, seed } from "@/lib/store";
import { today } from "@/lib/format";
import { legacyDb } from "../../../../.storybook/fixtures";
import { OwnerSalesPage } from "./OwnerSalesPage";

const Sales = () => (
  <WithWorkspace account="owner">
    {(ws) => (
      <>
        <OwnerSalesPage ws={ws} />
        <Composer ws={ws} />
      </>
    )}
  </WithWorkspace>
);

const meta = {
  title: "Organisms/Owner/OwnerSalesPage",
  component: Sales,
  parameters: { db: sampleDb },
} satisfies Meta<typeof Sales>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Sales ของ Owner: ตามเดือน/ปีที่เลือก
 *  · 「บันทึกแทนสาขา」: เลือกสาขา แล้วกด「ยอดขาย」หรือ「กล่องแจก」เปิดฟอร์มของสาขานั้น
 *  · ยอดขายตามสาขา หลังหัก GP เรียงมากไปน้อย พร้อมจำนวนชิ้นและวันที่ขายดีสุด
 *  · กราฟยอดขายแท่งซ้อนสีละสาขา ปรับช่วงเองได้ มีตารางรายเดือนใต้กราฟ
 *  · สรุปยอดขายสาขา: สาขา × สินค้า × วันหรือเดือน กรองได้ */
export const Owner: Story = {};

/** 「บันทึกแทนสาขา」 เลือกสาขาที่สอง แล้วกด「ยอดขาย」: ฟอร์มยอดขายของสาขานั้นเปิดขึ้น บอกว่าบันทึกแทนสาขา */
export const RecordForBranch: Story = {
  tags: ["!autodocs"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const group = within(canvas.getByRole("group", { name: "บันทึกแทนสาขา" }));
    await userEvent.click(group.getByLabelText("สาขาที่บันทึกแทน"));
    await userEvent.click(body.getByRole("option", { name: branches[1] }));
    await expect(group.getByRole("button", { name: "กล่องแจก" })).toBeVisible();
    await userEvent.click(group.getByRole("button", { name: "ยอดขาย" }));
    await expect(body.getByRole("dialog")).toHaveTextContent(
      `บันทึกแทนสาขา${branches[1]}`,
    );
  },
};

/** ยังไม่มียอดขาย: กราฟว่าง ทุกสาขา ฿0 ตารางบอกว่ายังไม่มียอดขาย */
export const Empty: Story = { parameters: { db: seed } };

/** ยอดจากไฟล์เดิมที่ไม่บอกสาขา: 「ไม่ระบุสาขา」 สีเทาในกราฟ และเป็นแถวของตัวเอง */
export const LegacySales: Story = { parameters: { db: legacyDb(today()) } };

/** จอ 390px: ตารางและกราฟอยู่ในการ์ด หน้าไม่เลื่อนออกข้าง */
export const Phone: Story = { ...phone };
