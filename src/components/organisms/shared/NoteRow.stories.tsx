import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { Panel } from "@/components/atoms/Panel";
import {
  WithWorkspace,
  dbFor,
  phone,
  sampleDb,
} from "@/components/organisms/workspace/storyWorkspace";
import type { AccountId } from "@/lib/accounts";
import { legacySale, visibleNotes } from "@/lib/store";
import { today } from "@/lib/format";
import { legacyDb, longLogDb } from "../../../../.storybook/fixtures";
import { NoteRow } from "./NoteRow";

/** The newest note of each kind the account sees, plus every yellow one. */
function Rows({ account, dated }: { account: AccountId; dated?: boolean }) {
  return (
    <WithWorkspace account={account}>
      {(ws) => {
        const seen = new Set<string>();
        return (
          <Panel flush className="max-w-170 overflow-hidden">
            {visibleNotes(ws.db, ws.account)
              .filter((e) => {
                const first = !seen.has(e.kind);
                seen.add(e.kind);
                return first || !!e.values.missing;
              })
              .map((e) => (
                <NoteRow key={e.id} entry={e} ws={ws} dated={dated} />
              ))}
          </Panel>
        );
      }}
    </WithWorkspace>
  );
}

const meta = {
  title: "Organisms/Shared/NoteRow",
  component: Rows,
  args: { account: "owner" },
  argTypes: { account: { control: false } },
  parameters: { db: sampleDb },
} satisfies Meta<typeof Rows>;

export default meta;
type Story = StoryObj<typeof meta>;

/** บันทึกล่าสุดของทุกชนิดที่ Owner เห็น กดที่แถวเพื่อดูทุกช่อง:
 *  - ยอดขาย สีเขียวมีเครื่องหมาย + · จ่ายเงิน สีแดงมีเครื่องหมาย −
 *  - แถวขอบเหลือง: ยอดขายที่ยังไม่ได้จดยอด LINE MAN และ ส่งไปรม ที่ยังไม่ได้เลือก PO เนื้อ
 *  - 「ลบ」 แล้วแถวหายไป (ข้อความแจ้งพร้อม 「เลิกทำ」 อยู่ใน Templates/WorkspaceShell)
 *  - แถวของสาขา (ยอดขาย นับเนื้อ ฯลฯ) ไม่มีปุ่ม 「แก้ไข」 「ลบ」: สาขาเป็นคนแก้ */
export const Owner: Story = {};

/** สาขา: เห็นเฉพาะบันทึกของสาขาตัวเอง บรรทัดรองไม่บอกชื่อสาขา */
export const Branch: Story = {
  args: { account: "saladaeng" },
  parameters: { db: dbFor("saladaeng") },
};

/** `dated`: รายการที่รวมบันทึกหลายวัน (Lots, จ่ายเงินล่าสุด) บอกวันที่เหนือเวลา */
export const Dated: Story = { args: { dated: true } };

/** จอ 390px: ยอดอยู่ขวา ข้อความตัดบรรทัดได้ */
export const Phone: Story = { ...phone };

/** Two-line summaries open to the complete note, including very long detail. */
export const LongContent: Story = {
  parameters: { db: longLogDb(today()) },
  play: async ({ canvasElement }) => {
    const row = canvasElement.querySelector<HTMLElement>("[data-entry]")!;
    const summary = row.querySelector<HTMLElement>(".line-clamp-2")!;
    await expect(getComputedStyle(summary).webkitLineClamp).toBe("2");
    await userEvent.click(within(row).getAllByRole("button")[0]);
    // The row's detail fades in.
    await waitFor(() =>
      expect(within(row).getByRole("button", { name: "แก้ไข" })).toBeVisible(),
    );
  },
};
export const DarkLongContent: Story = {
  ...LongContent,
  globals: { theme: "dark" },
};

/** ยอดขายที่นำเข้าจากไฟล์เดิม: ยอดอยู่ใต้ 「ยอดเดิม (หลัง GP แล้ว)」 ไม่ขึ้นว่ายังไม่ได้จดยอด
 *  LINE MAN · แถวที่ไฟล์เดิมไม่บอกสาขา บรรทัดรองเขียน 「ไม่ระบุสาขา」 */
export const LegacySale: Story = {
  parameters: { db: legacyDb(today()) },
  render: () => (
    <WithWorkspace account="owner">
      {(ws) => (
        <Panel flush className="max-w-170 overflow-hidden">
          {visibleNotes(ws.db, ws.account)
            .filter((e) => e.values[legacySale.key])
            .map((e) => (
              <NoteRow key={e.id} entry={e} ws={ws} />
            ))}
        </Panel>
      )}
    </WithWorkspace>
  ),
};

/** The newest จ่ายเงิน opened and its 「แก้ไข」 pressed: its values become fields in place. */
const editPay = async (canvasElement: HTMLElement) => {
  const row = canvasElement.querySelector<HTMLElement>('[data-kind="pay"]')!;
  await userEvent.click(within(row).getAllByRole("button")[0]);
  await userEvent.click(within(row).getByRole("button", { name: "แก้ไข" }));
  return within(row);
};

/** กดแถวจ่ายเงินแล้ว 「แก้ไข」: ทุกค่าเป็นช่องกรอกในที่เดิม (วันที่ หมวด ยอด รายละเอียด …)
 *  พร้อมปุ่ม 「แก้ในฟอร์ม」 「ยกเลิก」 「บันทึก」 ทางขวา (ไฟล์ใบเสร็จอยู่ในฟอร์ม) · พิมพ์รายละเอียดแล้ว
 *  บันทึก: ค่าใหม่ขึ้นในแถว */
export const EditInPlace: Story = {
  play: async ({ canvasElement }) => {
    const row = await editPay(canvasElement);
    const detail = row.getByRole("textbox", { name: "รายละเอียด" });
    await userEvent.clear(detail);
    await userEvent.type(detail, "ค่ารถรอบเช้า");
    await userEvent.click(row.getByRole("button", { name: "บันทึก จ่ายเงิน" }));
    await expect(await row.findByText("ค่ารถรอบเช้า")).toBeVisible();
  },
};

/** พิมพ์แล้ว 「ยกเลิก」: กลับเป็นค่าเดิม ไม่บันทึก */
export const CancelEdit: Story = {
  play: async ({ canvasElement }) => {
    const row = await editPay(canvasElement);
    const detail = row.getByRole("textbox", { name: "รายละเอียด" });
    await userEvent.clear(detail);
    await userEvent.type(detail, "ค่ารถรอบเช้า");
    await userEvent.click(row.getByRole("button", { name: "ยกเลิก จ่ายเงิน" }));
    await expect(row.queryByText("ค่ารถรอบเช้า")).toBeNull();
    await expect(row.getByRole("button", { name: "แก้ไข" })).toBeVisible();
  },
};

/** ยอดที่ไม่ใช่ตัวเลขแล้วบันทึก: กล่องข้อความสีแดงขึ้นเหนือปุ่ม ช่องยังเปิดอยู่ */
export const RefusedEdit: Story = {
  play: async ({ canvasElement }) => {
    const row = await editPay(canvasElement);
    const amount = row.getByRole("textbox", { name: "ยอดค้างชำระ" });
    await userEvent.clear(amount);
    await userEvent.type(amount, "สามพัน");
    await userEvent.click(row.getByRole("button", { name: "บันทึก จ่ายเงิน" }));
    await expect(
      row.getByRole("button", { name: "บันทึก จ่ายเงิน" }),
    ).toBeVisible();
  },
};
