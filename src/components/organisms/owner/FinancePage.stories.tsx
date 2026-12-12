import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect } from "storybook/test";
import {
  WithWorkspace,
  phone,
  wide,
  sampleDb,
} from "@/components/organisms/workspace/storyWorkspace";
import type { AccountId } from "@/lib/accounts";
import { seed } from "@/lib/store";
import { dateLabel, today } from "@/lib/format";
import {
  cashOpeningDb,
  paragonFinanceDb,
} from "../../../../.storybook/fixtures";
import { FinancePage } from "./FinancePage";

const Finance = ({
  account,
  project,
}: {
  account: AccountId;
  project?: string;
}) => (
  <WithWorkspace account={account}>
    {(ws) => <FinancePage ws={ws} project={project} />}
  </WithWorkspace>
);

const meta = {
  title: "Organisms/Owner/FinancePage",
  component: Finance,
  args: { account: "owner" },
  argTypes: { account: { control: false } },
  parameters: { db: sampleDb },
} satisfies Meta<typeof Finance>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Owner: เงินที่เข้าและออกจริงของโปรเจกต์ สลับดูรายเดือน / รายปี · การ์ดเงินชุดเดียวกับหน้า Accounting
 *  (`MoneySummary`: ยอดยกมา เงินเข้า เงินออก เงินคงเหลือ แล้วยังไม่ได้รับ / ยังไม่ได้จ่าย ณ วันนี้) · กราฟเงินเข้า–ออก
 *  เลือกช่วงวันที่จากปฏิทินสองช่อง เริ่มที่หกเดือนถึงเดือนที่เลือก (รายปี: สิบสองเดือน; เลือกรายวัน รายเดือน หรือรายปีได้ 「ค่าเริ่มต้น」 กลับไปค่าเดิม) · ตารางใต้กราฟเป็นรายเดือนเสมอ · ยอดจ่ายแยกหมวด ยอดค้างรับแยกช่องทางขาย (ปุ่ม
 *  "รับเงิน") ยอดค้างจ่ายแยกผู้ขาย (เหลือง = ยังไม่ครบ เขียว = ครบแล้ว) · รายการเงินเข้า–ออกล่าสุด 12 รายการ กรองได้ ทั้งหมด / รายรับ / รายจ่าย
 *  (วันที่ รายรับ / รายจ่าย หมวด รายการ คู่รายการ ที่มา / ประเภทบิล จำนวนเงิน เอกสารแนบ และปุ่ม
 *  แก้ไข / ลบท้ายแถว) · Revenue อยู่ที่หน้า Overview ของโปรเจกต์ */
export const Owner: Story = {};

/** Current month and year stop at today instead of drawing future zeroes. */
export const ChartThroughToday: Story = {
  play: async ({ canvas, userEvent }) => {
    await expect(
      canvas.getByRole("heading", { name: /^เงินเข้า–ออก/ }),
    ).toHaveTextContent(dateLabel(today()));
    await userEvent.click(canvas.getByRole("radio", { name: "ปี" }));
    await expect(
      canvas.getByRole("heading", { name: /^เงินเข้า–ออก/ }),
    ).toHaveTextContent(dateLabel(today()));
  },
};
export const ChartThroughTodayDark: Story = {
  ...ChartThroughToday,
  globals: { theme: "dark" },
};

export const OpeningCash: Story = {
  parameters: { db: cashOpeningDb(today()) },
};

/** Paragon shows only its Accounting income and expenses, with other project data present. */
export const Paragon: Story = {
  args: { project: "Nerdnuea x Paragon" },
  parameters: { db: paragonFinanceDb(today()) },
};

export const ParagonPhone: Story = {
  ...Paragon,
  ...phone,
  parameters: { ...Paragon.parameters, ...phone.parameters },
};

/** ยังไม่ได้จดรายรับเลย: เงินเข้าเป็นศูนย์ เงินคงเหลือติดลบสีแดง ยังไม่ได้รับและ
 *  แถว LINE MAN เป็น "ยังไม่ได้จด" (ไม่เดาตัวเลข) มีปุ่ม "รับเงิน" · ตัวกรอง "รายรับ" ว่าง */
export const NoIncome: Story = {
  parameters: {
    db: {
      ...sampleDb,
      entries: sampleDb.entries.filter((e) => e.kind !== "income"),
    },
  },
};

/** ยังไม่มีบันทึก: ตัวเลขเป็นศูนย์ กราฟเป็น "ยังไม่มีเงินเข้า–ออกในช่วงนี้" ค่าเช่า/น้ำไฟของเดือน
 *  เป็นสีเหลือง รายการล่าสุดเป็น "ยังไม่มีรายการเงินเข้า–ออก" */
export const Empty: Story = { parameters: { db: seed } };

/** จอ 390px: คอลัมน์เดียว การ์ดเงินสองใบต่อแถว
 *  ตารางรายการล่าสุดเลื่อนซ้ายขวาในการ์ด */
export const Phone: Story = { ...phone };

/** จอ 1920px: การ์ดเงินสี่ใบแล้วสองใบในแถวเดียว ตารางยอดจ่ายแยกหมวดอยู่ข้างการ์ดค้างรับ / ค้างจ่าย */
export const Wide: Story = { ...wide };

/** แท็บ 「กำไร → เงินสด」 (เงินสดทั้งบริษัท): เงินสดต้นงวด + กำไรขาดทุนตามเงินรับจ่าย − ซื้ออุปกรณ์
 *  + เงินลงทุน − ถอนทุน + ยอดเงินยกมาที่ตั้งในช่วงนี้ = เงินสดปลายงวดตามสูตร แล้วส่วนต่างกับเงินสดจริง
 *  พร้อมปุ่ม「ตรวจที่มาของยอด」 · แต่ละแถวมีแท่งน้ำตก (ซ่อนบนมือถือ) · ตามช่วงเวลาเดียวกับภาพรวม */
export const ProfitToCashTab: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("radio", { name: "กำไร → เงินสด" }));
    await expect(
      canvas.getByRole("table", { name: "กำไร → เงินสด" }),
    ).toHaveTextContent(/ยอดเงินจริง.+ที่คำนวณ/);
  },
};
export const ProfitToCashTabPhone: Story = { ...ProfitToCashTab, ...phone };

/** แท็บ 「งบดุล」: สินทรัพย์ (เงินสด Stock เงินค้างรับ อุปกรณ์หลังหักค่าเสื่อม) = หนี้สิน (ค้างผู้ขาย)
 *  + ทุน (ทุนยกมา + เงินลงทุนสะสม − ถอนทุนสะสม + กำไรสะสม) ป้ายเขียว 「กระทบยอดผ่าน」 หรือแดง
 *  「งบยังไม่สมดุล ต่างกัน …」 พร้อมปุ่มไปตรวจยอดเงินยกมา ค้างผู้ขาย และทุน */
export const BalanceSheetTab: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("radio", { name: "งบดุล" }));
    await expect(
      canvas.getByRole("table", { name: "งบดุล" }),
    ).toHaveTextContent(/รวมหนี้สิน.*รวมทุน/);
  },
};

/** ไม่มีข้อมูล: งบดุลเป็นศูนย์ทั้งสองฝั่ง ป้ายเขียว */
export const BalanceSheetEmpty: Story = {
  parameters: { db: seed },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("radio", { name: "งบดุล" }));
    await expect(canvas.getByText("กระทบยอดผ่าน")).toBeInTheDocument();
  },
};

/** Paragon has no profit → cash or balance sheet tab. */
export const ParagonNoTabs: Story = {
  ...Paragon,
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("radio", { name: "งบดุล" })).toBeNull();
  },
};
