import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { Button } from "@/components/atoms/Button";
import { quotationsDb } from "@/components/organisms/owner/LotsPage.fixtures";
import {
  WithWorkspace,
  phone,
  sampleDb,
} from "@/components/organisms/workspace/storyWorkspace";
import { today } from "@/lib/format";
import { latestDatabase } from "@/lib/persistence";
import { liveEntries, mutate } from "@/lib/store";
import { QuotationDialog } from "./QuotationDialog";

/** Opens on load; closing leaves a button to open it again. */
const Opened = ({ entryId }: { entryId?: string }) => {
  const [open, setOpen] = useState(true);
  return (
    <WithWorkspace>
      {(ws) => (
        <>
          <Button onClick={() => setOpen(true)}>เปิดใบเสนอราคา</Button>
          {ws.toast.message && (
            <p role="status" className="mt-3 text-body-sm text-success">
              {ws.toast.message}
            </p>
          )}
          {open && (
            <QuotationDialog
              ws={ws}
              entryId={entryId}
              onClose={() => setOpen(false)}
            />
          )}
        </>
      )}
    </WithWorkspace>
  );
};

const meta = {
  title: "Organisms/Shared/QuotationDialog",
  component: Opened,
  // A modal <dialog> would stack on a Docs page.
  tags: ["!autodocs"],
  argTypes: { entryId: { control: false } },
  parameters: { db: sampleDb },
} satisfies Meta<typeof Opened>;

export default meta;
type Story = StoryObj<typeof meta>;

/** ฉบับร่างว่าง: เลขที่ QT-ปี-ถัดไป มุมซ้ายบน ติด ฉบับร่าง · ใบเสนอราคา มุมขวาบน · บริษัทเติมจาก Settings
 *  ช่องลายเซ็นว่างเป็นเส้นเปล่า */
export const Empty: Story = {};
export const EmptyDark: Story = { globals: { theme: "dark" } };

/** บริษัทเติมจาก Settings และ VAT เริ่มที่ 7% · กรอกลูกค้า สองรายการ (รายการแรกมีรายละเอียด)
 *  หมายเหตุ และผู้เสนอราคา: ยอดและตัวอักษรเปลี่ยนตาม · กดบันทึกแล้วปิด ได้ใบเสนอราคาหนึ่งใบเลข QT-ปี-0001 */
export const Filled: Story = {
  play: async () => {
    const body = within(document.body);
    const dialog = within(await body.findByRole("dialog"));
    await expect(dialog.getByLabelText("ชื่อบริษัท")).toHaveValue(
      sampleDb.config.companyName,
    );
    await expect(dialog.getByLabelText("ภาษีมูลค่าเพิ่ม (%)")).toHaveValue("7");
    await expect(dialog.getByLabelText("ชื่อผู้เสนอราคา")).toHaveValue("");
    await expect(body.getByRole("dialog").textContent).not.toContain("(ถ้ามี)");
    await userEvent.type(dialog.getByLabelText("ลูกค้า"), "บริษัท ทดสอบ");
    await userEvent.type(dialog.getByLabelText("รายการ"), "เนื้อวัวรมควัน");
    await userEvent.type(
      dialog.getByLabelText("รายละเอียด"),
      "(ราคาต่อกิโลกรัม)",
    );
    await userEvent.type(dialog.getByLabelText("หน่วยนับ"), "กก.");
    await userEvent.type(dialog.getByLabelText("จำนวน"), "10");
    await userEvent.type(dialog.getByLabelText("ราคาต่อหน่วย"), "100");
    await userEvent.click(dialog.getByRole("button", { name: "เพิ่มรายการ" }));
    await userEvent.type(dialog.getAllByLabelText("รายการ")[1], "ค่าขนส่ง");
    await userEvent.type(dialog.getAllByLabelText("จำนวน")[1], "2");
    await userEvent.type(dialog.getAllByLabelText("ราคาต่อหน่วย")[1], "100");
    await userEvent.type(dialog.getByLabelText("หมายเหตุ"), "โอนเข้าบัญชี");
    await userEvent.type(dialog.getByLabelText("ชื่อผู้เสนอราคา"), "สมชาย");
    await userEvent.type(dialog.getByLabelText("ตำแหน่ง"), "ผู้จัดการ");
    const preview = within(
      dialog.getByRole("region", { name: "Preview ใบเสนอราคา" }),
    );
    await expect(preview.getByText(/^QT-\d{4}-0001$/)).toBeVisible();
    await expect(preview.getByText("(ราคาต่อกิโลกรัม)")).toBeVisible();
    await expect(preview.getByText("1,284.00")).toBeVisible();
    await expect(
      preview.getByText("หนึ่งพันสองร้อยแปดสิบสี่บาทถ้วน"),
    ).toBeVisible();
    await expect(preview.getByText("(ผู้จัดการ)")).toBeVisible();
    await userEvent.click(dialog.getByRole("button", { name: "บันทึก" }));
    await waitFor(() =>
      expect(body.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    await expect(
      liveEntries(latestDatabase()).filter((e) => e.kind === "quotation"),
    ).toHaveLength(1);
  },
};
export const FilledDark: Story = { ...Filled, globals: { theme: "dark" } };

/** ใบที่บันทึกแล้ว: จุดเขียว บันทึกแล้ว เลขจริง · แก้ช่องใดก็เป็น ยังไม่ได้บันทึกการแก้ไข เลขที่คงเดิม
 *  มีปุ่ม「ลบ」 */
export const Saved: Story = {
  args: {
    entryId: liveEntries(quotationsDb).find((e) => e.kind === "quotation")?.id,
  },
  parameters: { db: quotationsDb },
};
export const SavedDark: Story = { ...Saved, globals: { theme: "dark" } };

/** 13 รายการ ชื่อบรรทัดเดียว + รายละเอียด: กระดาษ A4 สองแผ่น (10 + 3) แต่ละแผ่นมีหัว บริษัท ลูกค้า ยอดรวม และลายเซ็นเหมือนกัน
 *  ลำดับรายการต่อจากแผ่นก่อน และบอก หน้า n / 2 */
const longDb = mutate(
  quotationsDb,
  { role: "owner" },
  "quotation",
  {
    company: "บริษัท เนิร์ดเนื้อ จำกัด",
    customer: "บริษัท ลูกค้าตัวอย่าง จำกัด",
    // The address of the 2026-12-11 decision (two lines on the paper) on both sides.
    companyAddress: JSON.stringify({
      house: "295/87",
      moo: "5",
      soi: "รามอินทรา 119/1",
      subdistrict: "มีนบุรี",
      district: "มีนบุรี",
      province: "กรุงเทพมหานคร",
      postcode: "10510",
    }),
    customerAddress: JSON.stringify({
      house: "295/87",
      moo: "5",
      soi: "รามอินทรา 119/1",
      subdistrict: "มีนบุรี",
      district: "มีนบุรี",
      province: "กรุงเทพมหานคร",
      postcode: "10510",
    }),
    vatRate: "7",
    remark: "โอนเข้าบัญชี ธนาคารตัวอย่าง\nเลขที่ 000-0-00000-0",
    signer: "สมชาย ใจดี",
    signerPosition: "กรรมการบริษัท",
    items: JSON.stringify(
      Array.from({ length: 13 }, (_, i) => ({
        name: `เนื้อวัวรมควันสไลซ์ ล็อตที่ ${i + 1}`,
        detail: "(ราคาต่อกิโลกรัม)",
        unit: "กก.",
        qty: "10",
        price: "120",
      })),
    ),
  },
  "",
  today(),
);
export const ThirteenItems: Story = {
  args: { entryId: longDb.entries.at(-1)?.id },
  parameters: { db: longDb },
  play: async () => {
    const dialog = await within(document.body).findByRole("dialog");
    const pages = dialog.querySelectorAll(".gr-paper");
    await expect(pages).toHaveLength(2);
    await expect(pages[1].textContent).toContain("หน้า 2 / 2");
    await expect(pages[1].querySelector("tbody td")?.textContent).toBe("11");
  },
};

/** มือถือ 390px: ฟอร์มและกระดาษเรียงต่อกันในพื้นที่เลื่อนเดียว */
export const Mobile: Story = { ...phone };
