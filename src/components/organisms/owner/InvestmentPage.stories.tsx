import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import {
  WithWorkspace,
  phone,
  sampleDb,
} from "@/components/organisms/workspace/storyWorkspace";
import { accountById } from "@/lib/accounts";
import { today } from "@/lib/format";
import { capitalOutType, mutate, seed } from "@/lib/store";
import { InvestmentPage } from "./InvestmentPage";

const owner = accountById("owner")!;
const day = today();
/** The sample with capital put in twice and taken out once, this month. */
const capitalDb = [
  {
    incomeType: "capital",
    amount: "500000",
    detail: "เงินตั้งต้นจากผู้ถือหุ้น",
  },
  { incomeType: "capital", amount: "120000", detail: "เพิ่มทุนรอบสอง" },
].reduce(
  (db, values) => mutate(db, owner, "income", values, "", day),
  mutate(
    sampleDb,
    owner,
    "expense",
    {
      source: "transfer",
      itemType: capitalOutType,
      amount: "50000",
      detail: "ถอนคืนผู้ถือหุ้น",
    },
    "",
    day,
  ),
);

const Investment = () => (
  <WithWorkspace account="owner">
    {(ws) => <InvestmentPage ws={ws} />}
  </WithWorkspace>
);

const meta = {
  title: "Organisms/Owner/InvestmentPage",
  component: Investment,
  parameters: { db: capitalDb },
} satisfies Meta<typeof Investment>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Investment ตามเดือน/ปีที่เลือก
 *  · เงินลงทุนรวม ถอนทุนรวม คงเหลือของช่วงนี้ และคงเหลือสะสม
 *  · รายการเงินลงทุนและถอนทุน (ไม่นับในกำไรขาดทุน) */
export const Owner: Story = {};

/** ยังไม่มีข้อมูล: ทุกยอด ฿0 และข้อความว่ายังไม่มีรายการ */
export const Empty: Story = { parameters: { db: seed } };

/** จอ 390px: ตัวเลขสองคอลัมน์ ตารางอยู่ในการ์ด */
export const Phone: Story = { ...phone };
