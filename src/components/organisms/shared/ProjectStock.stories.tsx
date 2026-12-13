import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fireEvent, userEvent, waitFor, within } from "storybook/test";
import { Composer } from "@/components/organisms/workspace/Composer";
import {
  WithWorkspace,
  dbFor,
  phone,
  sampleDb,
} from "@/components/organisms/workspace/storyWorkspace";
import type { AccountId } from "@/lib/accounts";
import { today } from "@/lib/format";
import { shopProject } from "@/lib/store";
import { stockCountDb } from "../../../../.storybook/fixtures";
import { endedBoothDb } from "./ProjectStock.fixtures";
import { ProjectStock } from "./ProjectStock";

/** The page and the composer (「ยืนยันรับ」 opens the receipt there). */
const Page = ({
  account,
  project,
  point,
  tab,
}: {
  account: AccountId;
  project?: string;
  point?: string;
  tab?: "move" | "count";
}) => (
  <WithWorkspace account={account}>
    {(ws) => (
      <>
        <ProjectStock ws={ws} project={project} point={point} tab={tab} />
        <Composer ws={ws} />
      </>
    )}
  </WithWorkspace>
);

const meta = {
  title: "Organisms/Shared/ProjectStock",
  component: Page,
  // Forms and a confirm dialog: one per story would stack on a Docs page.
  tags: ["!autodocs"],
  args: { account: "owner", project: shopProject },
  argTypes: {
    account: { control: false },
    project: { control: false },
    point: { control: false },
    tab: { control: false },
  },
  parameters: { db: sampleDb },
} satisfies Meta<typeof Page>;

export default meta;
type Story = StoryObj<typeof meta>;

const countDb = stockCountDb(today());

/** Owner ทุกจุดขายของโปรเจกต์ แท็บ「จัดสรรและรับสินค้า」: ฟอร์มจัดสรรจากคลังกลางไปจุดขายที่เปิดอยู่
 *  · ของที่ส่งมา เลข MV- พร้อมสถานะ ระหว่างทาง (ปุ่ม「ยืนยันรับ」) / รับครบ / รับไม่ครบ (เหตุผลใต้ป้าย)
 *  · คงเหลือของคลังกลางและทุกจุดขาย พร้อมต้นทุน/หน่วยและมูลค่า */
export const OwnerAllPoints: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const moves = within(
      await canvas.findByRole("region", { name: "ของที่ส่งมา" }),
    );
    await expect(moves.getAllByText("รับครบ").length).toBeGreaterThan(0);
    await expect(moves.getAllByText("รับไม่ครบ").length).toBeGreaterThan(0);
    await expect(moves.getAllByText("ระหว่างทาง").length).toBeGreaterThan(0);
    await expect(moves.getAllByText(/^MV-\d{4}-\d{4}$/).length).toBeGreaterThan(
      0,
    );
  },
};
export const OwnerAllPointsDark: Story = {
  ...OwnerAllPoints,
  globals: { theme: "dark" },
};

/** Owner เลือกจุดขายเดียว (ศาลาแดง): ของที่ส่งมาและคงเหลือเฉพาะคลังกลางกับจุดนั้น */
export const OwnerOnePoint: Story = { args: { point: "ศาลาแดง" } };

/** 「จัดสรร」 โดยยังไม่เลือก: ข้อความสีแดงบอกให้เลือกต้นทางและปลายทาง ไม่บันทึก */
export const AllocateEmpty: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const button = await canvas.findByRole("button", { name: "จัดสรร" });
    await waitFor(() => expect(button).toBeEnabled());
    await userEvent.click(button);
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "เลือกต้นทางและปลายทาง",
    );
  },
};

/** 「ยืนยันรับ」 ของรายการระหว่างทาง: เปิดใบรับของของจุดขายนั้น (Owner รับแทน) */
export const ReceiveOpensForm: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const button = (
      await canvas.findAllByRole("button", { name: "ยืนยันรับ" })
    )[0];
    await waitFor(() => expect(button).toBeEnabled());
    await userEvent.click(button);
    const dialog = await within(document.body).findByRole("dialog");
    await expect(dialog).toBeInTheDocument();
  },
};

/** สาขา: ไม่มีฟอร์มจัดสรร · ของที่ส่งมาและคงเหลือของสาขาตัวเอง (เห็นต้นทุน) */
export const Branch: Story = {
  args: { account: "saladaeng", point: "ศาลาแดง" },
  parameters: { db: dbFor("saladaeng") },
};

/** บูธจบแล้วแต่ยังมีของ: กล่องเตือนบนตารางคงเหลือ และป้าย「บูธจบแล้ว」ข้างชื่อจุดเก็บ ·
 *  ไม่มีจุดขายที่ส่งของไปได้ */
export const EndedBooth: Story = {
  args: { project: "central-world" },
  parameters: { db: endedBoothDb },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(async () =>
      expect(
        await canvas.findByText(/บูธจบแล้วแต่ยังมีของเหลือ/),
      ).toBeVisible(),
    );
    await expect(canvas.getAllByText("บูธจบแล้ว").length).toBeGreaterThan(0);
  },
};

/** แท็บ「นับสต๊อก」 Owner: เลือกจุดเก็บที่นับ (คลังกลางหรือจุดขาย, ผู้นับ「Owner · แทน …」) ·
 *  ส่วนต่างที่รอตรวจ: รอ Owner ยืนยัน (ปุ่ม「ให้นับใหม่」「ยืนยันปรับ」) และ ให้นับใหม่ ·
 *  ผลนับที่ตรงระบบไม่ขึ้นในรายการรอตรวจ · รายการปรับยอดที่ยืนยันแล้ว */
export const CountOwner: Story = {
  args: { tab: "count" },
  parameters: { db: countDb },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const waiting = within(
      await canvas.findByRole("region", { name: "ส่วนต่างที่รอตรวจ" }),
    );
    await expect(waiting.getByText("รอ Owner ยืนยัน")).toBeVisible();
    await expect(waiting.getAllByText("ให้นับใหม่").length).toBeGreaterThan(0);
    const done = within(
      canvas.getByRole("region", { name: "รายการปรับยอดที่ยืนยันแล้ว" }),
    );
    await expect(done.getAllByRole("row").length).toBe(2);
  },
};
export const CountOwnerDark: Story = {
  ...CountOwner,
  globals: { theme: "dark" },
};

/** พิมพ์ยอดนับ: ส่วนต่างและสรุปขึ้นทันที · มีส่วนต่างแต่ไม่เลือกเหตุผลแล้วบันทึก: ข้อความสีแดงจากเว็บ */
export const CountLiveSum: Story = {
  args: { tab: "count", point: "ศาลาแดง" },
  parameters: { db: countDb },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const save = await canvas.findByRole("button", { name: "บันทึกผลนับ" });
    // Typed once the database is in (the save turns on).
    await waitFor(() => expect(save).toBeEnabled());
    const input = canvas.getAllByRole("textbox", { name: /^นับได้ / })[0];
    // userEvent.type leaves a figure field's state behind (as SaleSheet.stories says).
    fireEvent.change(input, { target: { value: "1" } });
    await expect(
      await canvas.findByText(/นับแล้ว 1 รายการ/),
    ).toBeInTheDocument();
    await userEvent.click(save);
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      /ใส่เหตุผลของส่วนต่าง/,
    );
  },
};

/** 「ยืนยันปรับ」: ผลนับย้ายไปรายการปรับยอดที่ยืนยันแล้ว */
export const CountConfirm: Story = {
  args: { tab: "count" },
  parameters: { db: countDb },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const button = await canvas.findByRole("button", { name: "ยืนยันปรับ" });
    await waitFor(() => expect(button).toBeEnabled());
    await userEvent.click(button);
    const done = within(
      canvas.getByRole("region", { name: "รายการปรับยอดที่ยืนยันแล้ว" }),
    );
    await waitFor(() => expect(done.getAllByRole("row").length).toBe(3));
  },
};

/** 「ให้นับใหม่」: ถามเหตุผลก่อนส่งกลับ */
export const CountRecountDialog: Story = {
  args: { tab: "count" },
  parameters: { db: countDb },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const button = (
      await canvas.findAllByRole("button", { name: "ให้นับใหม่" })
    )[0];
    await waitFor(() => expect(button).toBeEnabled());
    await userEvent.click(button);
    const dialog = await within(document.body).findByRole("dialog", {
      name: "ให้นับใหม่",
    });
    await expect(within(dialog).getByRole("textbox")).toBeInTheDocument();
  },
};

/** สาขา แท็บนับสต๊อก: นับได้เฉพาะจุดของตัวเอง ปุ่ม「ส่งผลนับให้ Owner ตรวจ」 · รายการที่ Owner
 *  ให้นับใหม่มีป้ายในตารางนับ และเหตุผลของ Owner ในรายการรอตรวจ */
export const CountBranch: Story = {
  args: { account: "saladaeng", point: "ศาลาแดง", tab: "count" },
  // shortcut: the branch's server scope takes in counts and cost only with Phase 2 chunk 11
  // (dbFor would drop them); the page itself keeps the branch's own point.
  parameters: { db: countDb },
};

/** จอ 390px (สาขา) */
export const PhoneBranch: Story = {
  ...phone,
  args: { account: "saladaeng", point: "ศาลาแดง" },
  parameters: { ...phone.parameters, db: dbFor("saladaeng") },
};
