import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect } from "storybook/test";
import {
  WithWorkspace,
  phone,
  sampleDb,
} from "@/components/organisms/workspace/storyWorkspace";
import { mutate, paragonProject, seed, shopProject } from "@/lib/store";
import { today } from "@/lib/format";
import { investmentDb, legacyDb } from "../../../../.storybook/fixtures";
import { boothInvestedDb } from "./OverviewPage.fixtures";
import { OverviewPage } from "./OverviewPage";

const Overview = ({ project, point }: { project?: string; point?: string }) => (
  <WithWorkspace>
    {(ws) => <OverviewPage ws={ws} project={project} point={point} />}
  </WithWorkspace>
);

const meta = {
  title: "Organisms/Owner/OverviewPage",
  component: Overview,
  parameters: { db: sampleDb },
} satisfies Meta<typeof Overview>;

export default meta;
type Story = StoryObj<typeof meta>;

/** ภาพรวมทั้งบริษัท (mockup 2026-12-13): เดือนนี้ถึงวันนี้ ไม่มีตัวเลือกช่วงเวลา
 *  · KPI 6 ช่องพร้อมป้าย จริง / ประมาณการ / ยังไม่ครบ: ยอดขาย (ก่อนหัก GP, ชิ้น · แจก) กำไรขั้นต้น
 *  กำไรสุทธิเดือนนี้ เงินเข้าจาก LINE MAN / Grab เงินในบัญชีบริษัท มูลค่าสต๊อก
 *  · ยอดขายรายวันแยกช่องทาง (วันที่ยังไม่จดบอกในกล่องอ่านค่า) · น้ำตก ยอดขาย → GP → ต้นทุนขาย →
 *  กำไรขั้นต้น → ค่าใช้จ่าย → กำไรสุทธิ · เมนูขายดี · ยอดขายตามจุดขาย (กำไรใต้แถบ) · เงินในบัญชีบริษัท
 *  ตั้งแต่บันทึกแรก · รายการที่ต้องตามเป็นตัวนับ (0 ก็แสดง) · ตารางรายได้ตามช่องทาง: วิธีที่เงินเข้า จำนวน
 *  ยอดขาย GP เงินเข้าร้าน สถานะเงิน */
export const Company: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText("กำไรสุทธิเดือนนี้")).toBeInTheDocument();
    await expect(
      canvas.getByText("PO รมควันที่ยังไม่มี Invoice ค่ารม"),
    ).toBeInTheDocument();
    await expect(canvas.queryByText("คืนทุนโปรเจกต์นี้")).toBeNull();
  },
};

/** ยังไม่มีบันทึก: ทุกยอดเป็น ฿0 น้ำตกและเมนูขายดีว่าง ตัวนับเป็น 0 */
export const Empty: Story = { parameters: { db: seed } };

/** ยอดขายที่นำเข้าจากไฟล์เดิม (หลัง GP แล้ว): แถว 「ยอดเดิม」 สีเทาในกราฟและตาราง ไม่หัก GP ซ้ำ */
export const LegacySales: Story = { parameters: { db: legacyDb(today()) } };

/** จอ 390px: คอลัมน์เดียว KPI สองคอลัมน์ */
export const Phone: Story = { ...phone };

/** ขายแล้วแต่ยังไม่จดเงิน: ยอดขายป้าย ยังไม่ครบ · เมนูขายดี 「ยังคำนวณกำไรไม่ได้」 */
export const SoldNoMoney: Story = {
  parameters: {
    db: mutate(
      seed,
      { role: "branch", branch: "ศาลาแดง" },
      "sale",
      { boxes: "10" },
      "",
      today(),
    ),
  },
};

/** โปรเจกต์ Delivery ทุกจุดขาย: ชุดเดียวกับทั้งบริษัท นับเฉพาะสองสาขา ไม่มีแถว PO รมควัน
 *  · ต่อท้ายด้วย 「คืนทุนโปรเจกต์นี้」 (กำไรสะสมเทียบเงินลงทุนที่ติดแท็กโปรเจกต์) และ
 *  「เทียบกับโปรเจกต์อื่น」 (แถบเข้ม = โปรเจกต์นี้) */
export const DeliveryProject: Story = {
  args: { project: shopProject },
  parameters: { db: investmentDb(today()) },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("คืนทุนโปรเจกต์นี้")).toBeInTheDocument();
    await expect(
      canvas.queryByText("PO รมควันที่ยังไม่มี Invoice ค่ารม"),
    ).toBeNull();
  },
};

/** จุดขายเดียว (สาขาศาลาแดง): ไม่มีกำไรสุทธิเดือนนี้ น้ำตกหยุดที่กำไรขั้นต้น (ระดับจุดขาย)
 *  · 「ยอดขายตามช่องทาง」 แทนยอดขายตามจุดขาย */
export const DeliveryOnePoint: Story = {
  args: { project: shopProject, point: "ศาลาแดง" },
  parameters: { db: investmentDb(today()) },
  play: async ({ canvas }) => {
    await expect(canvas.queryByText("กำไรสุทธิเดือนนี้")).toBeNull();
    await expect(canvas.getByText("ยอดขายตามช่องทาง")).toBeInTheDocument();
  },
};

/** บูธ Paragon (จุดขายเดียว): เงินสดหน้าบูธ (รอนำส่ง) และ QR (เข้าบัญชีแล้ว) ในตารางรายได้ตามช่องทาง
 *  · แถว 「บูธจบงานแล้วแต่ยังมีของค้าง」 · คืนทุนเทียบค่าตกแต่งบูธ */
export const ParagonBooth: Story = {
  args: { project: paragonProject },
  parameters: { db: boothInvestedDb() },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText("บูธจบงานแล้วแต่ยังมีของค้าง"),
    ).toBeInTheDocument();
    await expect(canvas.getByText("รอนำส่ง")).toBeInTheDocument();
  },
};

export const ParagonBoothPhone: Story = {
  ...ParagonBooth,
  ...phone,
  parameters: { ...ParagonBooth.parameters, ...phone.parameters },
};
