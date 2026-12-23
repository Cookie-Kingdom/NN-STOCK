import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";
import {
  WithWorkspace,
  changedDb,
  dbFor,
  phone,
  sampleDb,
} from "@/components/organisms/workspace/storyWorkspace";
import type { AccountId } from "@/lib/accounts";
import { seed } from "@/lib/store";
import { today } from "@/lib/format";
import { longLogDb, paragonFinanceDb } from "../../../../.storybook/fixtures";
import { DailyLog } from "./DailyLog";

const Log = ({ account }: { account: AccountId }) => (
  <WithWorkspace account={account}>
    {(ws) => <DailyLog ws={ws} />}
  </WithWorkspace>
);

const meta = {
  title: "Organisms/Shared/DailyLog",
  component: Log,
  args: { account: "owner" },
  argTypes: { account: { control: false } },
  parameters: { db: sampleDb },
} satisfies Meta<typeof Log>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Owner: ตารางเดียว ใหม่สุดอยู่บน เรียงตามเวลาที่บันทึกจริง แถวคั่นบอกวันที่บันทึก
 *  · คอลัมน์「วันที่รายการ」คือวันที่ของบันทึกเอง · กดแถวเพื่อเปิดทุกค่าของบันทึก พร้อม「แก้ไข」「ลบ」
 *  (รวมแถวของสาขา: Owner แก้และลบบันทึกของสาขาได้ ยกเว้นรายการสต็อกรายวัน) · ตัวกรอง ทั้งหมด / Lot / เงิน / สาขา โปรเจกต์ (ทั้งหมด / ส่วนกลาง / แต่ละโปรเจกต์) และช่วงวันที่บันทึก
 *  · หน้าละ 10 แถว เลือก 10–50 แถวและเปลี่ยนหน้าได้ · หน้านี้ไม่มีป้ายเตือนหรือกล่อง「ยังไม่ได้จด」(อยู่ที่กระดิ่ง) */
export const Owner: Story = {};

/** ตัวกรอง「โปรเจกต์」เลือก Nerdnuea x Paragon: เหลือเฉพาะบันทึกของโปรเจกต์นั้น */
export const ByProject: Story = {
  parameters: { db: paragonFinanceDb(today()) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("combobox", { name: /โปรเจกต์/ }));
    await userEvent.click(
      canvas.getByRole("option", { name: "Nerdnuea x Paragon" }),
    );
    await expect(
      [...canvasElement.querySelectorAll("tr[data-entry]")].map((row) =>
        row.getAttribute("data-kind"),
      ),
    ).toEqual(["income", "expense"]);
  },
};

/** สาขา: เฉพาะบันทึกของสาขาตัวเอง ไม่มีคอลัมน์สาขา ไม่มีตัวกรองกลุ่ม */
export const Branch: Story = {
  args: { account: "saladaeng" },
  parameters: { db: dbFor("saladaeng") },
};

/** จดย้อนหลัง แก้ไข และลบ: บันทึกที่จดวันนี้ของ 5 วันก่อนอยู่บนสุด (วันที่รายการไม่ตรงกับวันที่บันทึก)
 *  · แถว「แก้ไข」บอกค่าก่อน → หลัง · แถว「ลบ」และ「กู้คืนรายการ」(จาก「เลิกทำ」หลังลบ) เป็นแถวของตัวเอง
 *  · กดแถวลบ แถวแก้ไข (เฉพาะการแก้ไขล่าสุดของบันทึกนั้น) หรือแถวแก้ไขเลข PO: มีปุ่ม「เลิกทำ」
 *  กดแล้วย้อนกลับทันที ขึ้น toast「เลิกทำแล้ว」(ลบทั้ง PO กู้คืนทั้งชุดพร้อมกัน) · แถวกู้คืนไม่มีปุ่ม
 *  ·「แก้ไข」「ลบ」มีเฉพาะแถว「จด」ของบันทึกที่ยังอยู่
 *  · แถวที่ถูกย้อนกลับ ลบ หรือแก้ไขภายหลัง บอกไว้ด้วยตัวอักษรสีเทา */
export const WithChanges: Story = { parameters: { db: changedDb } };

/** จอ 390px (สาขา): แถวละสองบรรทัด เวลา · การกระทำ · รายการ และจำนวนเงินชิดขวา แล้วรายละเอียด
 *  ไม่มีการเลื่อนแนวนอน */
export const Phone: Story = {
  ...phone,
  args: { account: "saladaeng" },
  parameters: { ...phone.parameters, db: dbFor("saladaeng") },
};

/** จอ 390px (Owner) มีการแก้ไขและลบ: บรรทัดที่สองบอก PO และสาขาด้วย */
export const PhoneWithChanges: Story = {
  ...phone,
  parameters: { ...phone.parameters, db: changedDb },
};

/** ยังไม่มีบันทึกเลย */
export const Empty: Story = { parameters: { db: seed } };

/** The newest jotted expense opened and its 「แก้ไข」 pressed. */
const editExpense = async (canvasElement: HTMLElement) => {
  const canvas = within(canvasElement);
  let row = canvasElement.querySelector<HTMLElement>('tr[data-kind="expense"]');
  while (!row) {
    const next = canvas.getByRole("button", { name: "หน้าถัดไป" });
    await expect(next).toBeEnabled();
    await userEvent.click(next);
    row = canvasElement.querySelector<HTMLElement>('tr[data-kind="expense"]');
  }
  await userEvent.click(row);
  await userEvent.click(canvas.getByRole("button", { name: "แก้ไข" }));
  return canvas;
};

/** กดแถวค่าใช้จ่ายแล้ว 「แก้ไข」: ค่าของบันทึกใต้แถวเป็นช่องกรอกในที่เดิม พร้อม 「✓ บันทึก」
 *  「✕ ยกเลิก」 「แก้ในฟอร์ม」 · พิมพ์รายละเอียดแล้วบันทึก: แถว 「แก้ไข」 ใหม่ขึ้นบนสุด */
export const EditInPlace: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await editExpense(canvasElement);
    await userEvent.type(
      canvas.getByRole("textbox", { name: "รายละเอียด / สเปก" }),
      "บดหยาบ",
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "บันทึก บันทึกค่าใช้จ่าย" }),
    );
    const previous = canvas.queryByRole("button", { name: "หน้าก่อนหน้า" });
    while (previous && !previous.hasAttribute("disabled"))
      await userEvent.click(previous);
    await expect(
      canvasElement.querySelector('tr[data-action="edit"]'),
    ).not.toBeNull();
  },
};

/** พิมพ์แล้ว 「✕ ยกเลิก」: กลับเป็นค่าเดิม ไม่มีแถวแก้ไขใหม่ */
export const CancelEdit: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await editExpense(canvasElement);
    await userEvent.type(
      canvas.getByRole("textbox", { name: "รายละเอียด / สเปก" }),
      "บดหยาบ",
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "ยกเลิก บันทึกค่าใช้จ่าย" }),
    );
    await expect(canvas.getByRole("button", { name: "แก้ไข" })).toBeVisible();
    await expect(canvas.queryByText(/บดหยาบ/)).toBeNull();
  },
};

/** จำนวนซื้อที่ไม่ใช่ตัวเลขแล้วบันทึก: ข้อความสีแดงของเว็บขึ้นใต้ปุ่ม ช่องยังเปิดอยู่ */
export const RefusedEdit: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await editExpense(canvasElement);
    const count = canvas.getByRole("textbox", { name: "จำนวนซื้อ" });
    await userEvent.clear(count);
    await userEvent.type(count, "ห้า");
    await userEvent.click(
      canvas.getByRole("button", { name: "บันทึก บันทึกค่าใช้จ่าย" }),
    );
    await expect(
      canvas.getByRole("button", { name: "บันทึก บันทึกค่าใช้จ่าย" }),
    ).toBeVisible();
  },
};

/** Pagination shows continuous notes without date separator rows. */
export const Pagination: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const rows = () => canvasElement.querySelectorAll("tr[data-entry]");
    await expect(rows().length).toBe(10);
    await expect(canvasElement.querySelectorAll("tbody th").length).toBe(0);
    const first = rows()[0].getAttribute("data-entry");
    await userEvent.click(canvas.getByRole("button", { name: "หน้าถัดไป" }));
    await expect(rows()[0].getAttribute("data-entry")).not.toBe(first);
    await userEvent.click(canvas.getByRole("button", { name: "หน้าก่อนหน้า" }));
    await expect(rows()[0].getAttribute("data-entry")).toBe(first);
  },
};

/** Long content keeps the table and columns steady; expanded details stay complete. */
export const StableColumns: Story = {
  parameters: { db: longLogDb(today()) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const table = canvas.getByRole("table");
    const widths = () =>
      [...table.querySelectorAll("thead th")].map(
        (cell) => cell.getBoundingClientRect().width,
      );
    const before = widths();
    const width = table.getBoundingClientRect().width;
    const heights = () =>
      [...table.querySelectorAll("tr[data-entry]")].map(
        (row) => row.getBoundingClientRect().height,
      );
    const beforeHeights = heights();
    await userEvent.click(canvas.getByRole("button", { name: "หน้าถัดไป" }));
    await expect(widths()).toEqual(before);
    await expect(table.getBoundingClientRect().width).toBe(width);
    await expect(heights()).toEqual(beforeHeights);
    const summary = table.querySelector<HTMLElement>("[data-summary]")!;
    await expect(getComputedStyle(summary).webkitLineClamp).toBe("2");
    await userEvent.click(table.querySelector<HTMLElement>("tr[data-entry]")!);
    await expect(table.querySelectorAll("tbody tr").length).toBe(11);
    await expect(widths()).toEqual(before);
  },
};
export const DarkStableColumns: Story = {
  ...StableColumns,
  globals: { theme: "dark" },
};
export const PhoneLongContent: Story = {
  ...phone,
  parameters: { ...phone.parameters, db: longLogDb(today()) },
};

/** Manager: ทุกบันทึกยกเว้นรายรับ แถวยอดขายบอกจำนวนกล่อง ไม่มียอดเงิน · แก้และลบได้เฉพาะที่ Manager จดเอง */
export const Manager: Story = {
  args: { account: "manager" },
  parameters: { db: dbFor("manager") },
};
