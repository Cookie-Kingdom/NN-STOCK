import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect } from "storybook/test";
import {
  WithWorkspace,
  phone,
  wide,
  sampleDb,
} from "@/components/organisms/workspace/storyWorkspace";
import { paragonProject, seed, shopProject } from "@/lib/store";
import { boothInvestedDb } from "./OverviewPage.fixtures";
import { FinancePage } from "./FinancePage";

const Finance = ({ project, point }: { project?: string; point?: string }) => (
  <WithWorkspace>
    {(ws) => <FinancePage ws={ws} project={project} point={point} />}
  </WithWorkspace>
);

const meta = {
  title: "Organisms/Owner/FinancePage",
  component: Finance,
  args: { project: shopProject },
  parameters: { db: sampleDb },
} satisfies Meta<typeof Finance>;

export default meta;
type Story = StoryObj<typeof meta>;

/** การเงินของโปรเจกต์ Delivery (mockup 2026-12-13) เดือนนี้ถึงวันนี้: KPI เงินเข้าจาก LINE MAN / Grab
 *  (หลังหัก GP ตามวันเงินเข้า) และค้างจ่าย (ทั้งบริษัท) · กราฟเงินเข้าจากแอปรายวันแยกช่องทาง ·
 *  ค้างจ่ายเรียงตามวันที่ · ข้อความว่าแอปโอนเองไม่ต้องจดรับเงิน · ตารางค้างจ่าย · ไม่มีสะพานกำไร → เงินสด
 *  งบดุล หรือรายการเงินเข้า–ออกแล้ว */
export const Delivery: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText("เงินเข้าจากแอปรายวัน")).toBeInTheDocument();
    await expect(canvas.queryByText("เงินสดหน้าบูธรอนำส่ง")).toBeNull();
    await expect(canvas.queryByRole("radio", { name: "งบดุล" })).toBeNull();
  },
};

/** บูธ Paragon: KPI เงินสดหน้าบูธรอนำส่ง · แถบเงินสดที่ขายได้ (ไม่มีแอป) · ตารางเงินสดหน้าบูธพร้อมปุ่ม
 *  「บันทึกรับเงินสด」 (เปิดฟอร์มรายรับยอดขาย ช่องทางเงินสด จุดขายบูธ ยอดที่รอนำส่ง) */
export const ParagonBooth: Story = {
  args: { project: paragonProject },
  parameters: { db: boothInvestedDb() },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("เงินสดหน้าบูธรอนำส่ง")).toBeInTheDocument();
    await expect(
      canvas.getByRole("button", { name: /^บันทึกรับเงินสด/ }),
    ).toBeInTheDocument();
  },
};

export const ParagonBoothPhone: Story = {
  ...ParagonBooth,
  ...phone,
  parameters: { ...ParagonBooth.parameters, ...phone.parameters },
};

/** ยังไม่มีบันทึก: ค้างจ่าย ฿0 กราฟว่าง 「ไม่มีค้างจ่าย」 */
export const Empty: Story = { parameters: { db: seed } };

/** จอ 390px */
export const Phone: Story = { ...phone };

/** จอ 1920px: กราฟและค้างจ่ายเรียงตามวันที่อยู่ข้างกัน */
export const Wide: Story = { ...wide };
