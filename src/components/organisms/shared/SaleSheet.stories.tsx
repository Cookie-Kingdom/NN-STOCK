import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fireEvent, userEvent, waitFor, within } from "storybook/test";
import { Composer } from "@/components/organisms/workspace/Composer";
import {
  WithWorkspace,
  dbFor,
  phone,
} from "@/components/organisms/workspace/storyWorkspace";
import type { AccountId } from "@/lib/accounts";
import { projectSalesDb } from "../../../../.storybook/fixtures";
import { SaleSheet } from "./SaleSheet";

/** The sheet of one point and the composer (a recent row's 「แก้ไข」 / 「ลบ」 open it). */
const Sheet = ({ account, point }: { account: AccountId; point: string }) => (
  <WithWorkspace account={account}>
    {(ws) => (
      <>
        <SaleSheet ws={ws} point={point} />
        <Composer ws={ws} />
      </>
    )}
  </WithWorkspace>
);

const meta = {
  title: "Organisms/Shared/SaleSheet",
  component: Sheet,
  // A form with confirm dialogs: one per story would stack on a Docs page.
  tags: ["!autodocs"],
  args: { account: "owner", point: "pt-1" },
  argTypes: { account: { control: false }, point: { control: false } },
  parameters: { db: projectSalesDb() },
} satisfies Meta<typeof Sheet>;

export default meta;
type Story = StoryObj<typeof meta>;

type Canvas = ReturnType<typeof within>;
/** The sheet takes typing once the database is loaded (its buttons turn on). */
const loaded = (canvas: Canvas) =>
  waitFor(() =>
    expect(canvas.getByRole("button", { name: "บันทึกยอดขาย" })).toBeEnabled(),
  );
/** shortcut: userEvent.type leaves this figure field's state behind (its value shows, onChange
 *  never runs); a change event sets it as typing does. */
const typeCash = (canvas: Canvas, value: string) =>
  fireEvent.change(canvas.getAllByLabelText(/ · เงินสดหน้าบูธ$/)[0], {
    target: { value },
  });

/** Owner เลือกบูธ Paragon: จดแทนในชื่อ「Owner · แทน บูธ Paragon Food Hall」· ตารางเมนู × ช่องทาง
 *  (ราคาใต้ช่อง) กล่องแจก ยอดตามรายงานต่อช่องทาง ข้อเตือน ของที่จะตัดจากสต๊อก · ยอดที่จดล่าสุด 6 รายการ
 *  (ข้อมูลตัวอย่างกล่องไม่มีสูตร จึงไม่มีของที่ต้องตัด) */
export const OwnerForPoint: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await loaded(canvas);
    typeCash(canvas, "3");
    await expect(
      await canvas.findByRole("table", { name: "ยอดเงินตามรายงานช่องทาง" }),
    ).toHaveTextContent("฿1,050.00");
    await expect(
      await canvas.findByText(/ยังไม่ได้จดยอดตามรายงานช่องทาง/),
    ).toBeVisible();
  },
};

/** บัญชีสาขาศาลาแดง: ผู้จดคือบัญชีสาขา ช่องทาง LINE MAN และ Grab เห็นต้นทุนของที่จะตัด */
export const Branch: Story = {
  args: { account: "saladaeng", point: "ศาลาแดง" },
  parameters: { db: dbFor("saladaeng", projectSalesDb()) },
};

/** บูธที่จบงานแล้ว (Central World): วันที่ที่จดอยู่นอกช่วงขาย ขึ้นข้อเตือนสีเหลือง บันทึกได้หลังยืนยัน */
export const BoothOutsideDates: Story = {
  args: { point: "pt-2" },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText(/ขายช่วง .* แต่วันที่ที่จดคือ/),
    ).toBeVisible();
  },
};

/** 「วันนี้บูธไม่เปิด」: ถามยืนยัน แล้วจดว่าวันนี้ไม่มีขาย ขึ้นในยอดที่จดล่าสุด */
export const ClosedDay: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    await loaded(canvas);
    await userEvent.click(
      canvas.getByRole("button", { name: "วันนี้บูธไม่เปิด" }),
    );
    const dialog = body.getByRole("dialog");
    await expect(dialog).toHaveTextContent("บันทึกว่าบูธไม่เปิด");
    await expect(dialog).not.toHaveTextContent("จะไม่ถูกบันทึก");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "ยืนยัน" }),
    );
    await waitFor(() => expect(body.queryByRole("dialog")).toBeNull());
  },
};

/** มีจำนวนขายที่ใส่ไว้แล้วกด「วันนี้บูธไม่เปิด」: กล่องยืนยันบอกว่าที่ใส่ไว้จะไม่ถูกบันทึกและถูกล้าง */
export const ClosedDayDiscards: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    await loaded(canvas);
    typeCash(canvas, "2");
    await userEvent.click(
      canvas.getByRole("button", { name: "วันนี้บูธไม่เปิด" }),
    );
    await expect(body.getByRole("dialog")).toHaveTextContent(
      "จะไม่ถูกบันทึกและถูกล้าง",
    );
  },
};

/** จอ 390px: ตารางอยู่ในกล่องเลื่อนข้าง หน้าไม่เลื่อนออกข้าง */
export const Phone: Story = { ...phone };
