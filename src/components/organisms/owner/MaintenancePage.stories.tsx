import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";
import {
  WithWorkspace,
  phone,
  sampleDb,
} from "@/components/organisms/workspace/storyWorkspace";
import { seed, type Database } from "@/lib/store";
import { MaintenancePage } from "./MaintenancePage";

const Maintenance = () => (
  <WithWorkspace account="owner">
    {(ws) => <MaintenancePage ws={ws} />}
  </WithWorkspace>
);

const meta = {
  title: "Organisms/Owner/MaintenancePage",
  component: Maintenance,
  // The catalogue's dialogs are modal <dialog>s: they would stack on a Docs page.
  tags: ["!autodocs"],
  parameters: { db: sampleDb },
} satisfies Meta<typeof Maintenance>;

export default meta;
type Story = StoryObj<typeof meta>;

/** หน้าสำหรับนักพัฒนา (pnpm dev เท่านั้น): การ์ดรายการกลางของ Product · ค่าตั้งค่าเดิม (「—」เมื่อไม่มีค่า) ·
 *  ล็อตจากสมุดงานเดิม · ประวัติการบันทึกตั้งค่า ใหม่สุดก่อน */
export const Overview: Story = {
  play: async ({ canvas }) => {
    const keys = within(
      await canvas.findByRole("region", { name: "ค่าตั้งค่าเดิม" }),
    );
    await expect(keys.getByText("boxPrice")).toBeVisible();
    await expect(
      canvas.getByRole("region", { name: "ประวัติการบันทึกตั้งค่า" }),
    ).toBeVisible();
  },
};

/** ล็อตหนึ่งจากสมุดงานเดิม (`old: true`) */
export const OldLot: Story = {
  parameters: {
    db: {
      ...sampleDb,
      lots: [
        ...sampleDb.lots,
        {
          id: "old-1",
          poId: "PO-OLD-001",
          values: {},
          config: {},
          old: true,
        },
      ],
    } satisfies Database,
  },
  play: async ({ canvas }) => {
    const lots = within(
      await canvas.findByRole("region", { name: "ล็อตจากสมุดงานเดิม" }),
    );
    await expect(lots.getByText("PO-OLD-001")).toBeVisible();
  },
};

/** ฐานข้อมูลเปล่า: ไม่มีล็อตเดิม และไม่มีประวัติตั้งค่า */
export const Empty: Story = {
  parameters: { db: structuredClone(seed) as Database },
};

/** จอ 390px */
export const Phone: Story = { ...phone };
