import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { Button } from "@/components/atoms/Button";
import { receiptsDb } from "@/components/organisms/owner/LotsPage.fixtures";
import {
  WithWorkspace,
  phone,
  sampleDb,
} from "@/components/organisms/workspace/storyWorkspace";
import { today } from "@/lib/format";
import { latestDatabase } from "@/lib/persistence";
import { liveEntries, mutate } from "@/lib/store";
import { GoodsReceiptDialog } from "./GoodsReceiptDialog";

/** Opens on load; closing leaves a button to open it again. */
const Opened = ({ entryId }: { entryId?: string }) => {
  const [open, setOpen] = useState(true);
  return (
    <WithWorkspace>
      {(ws) => (
        <>
          <Button onClick={() => setOpen(true)}>เปิดใบรับสินค้า</Button>
          {ws.toast.message && (
            <p role="status" className="mt-3 text-body-sm text-success">
              {ws.toast.message}
            </p>
          )}
          {open && (
            <GoodsReceiptDialog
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
  title: "Organisms/Shared/GoodsReceiptDialog",
  component: Opened,
  // A modal <dialog> would stack on a Docs page.
  tags: ["!autodocs"],
  argTypes: { entryId: { control: false } },
  parameters: { db: sampleDb },
} satisfies Meta<typeof Opened>;

export default meta;
type Story = StoryObj<typeof meta>;

/** ฉบับร่างว่าง: เลขที่ GR-ปี-ถัดไป ติด ฉบับร่าง ช่องว่างขึ้น "—" · ปุ่มท้าย ยกเลิก พิมพ์ บันทึก */
export const Empty: Story = {};
export const EmptyDark: Story = { globals: { theme: "dark" } };

/** ผู้ขายเติมจากบริษัทใน Settings และ VAT เริ่มที่ 7% · กรอกสองรายการ: จำนวนเงินรวมและตัวอักษรเปลี่ยนตาม
 *  เปลี่ยน VAT เป็น 10% แล้วกลับเป็น 7 · กดบันทึกแล้วปิด ได้ใบรับสินค้าหนึ่งใบเลข GR-ปี-0001 */
export const Filled: Story = {
  play: async () => {
    const body = within(document.body);
    const dialog = within(await body.findByRole("dialog"));
    await expect(dialog.getByLabelText("ชื่อผู้ขาย")).toHaveValue(
      sampleDb.config.companyName,
    );
    await expect(dialog.getByLabelText("ภาษีมูลค่าเพิ่ม (%)")).toHaveValue("7");
    await expect(body.getByRole("dialog").textContent).not.toContain("(ถ้ามี)");
    await userEvent.type(dialog.getByLabelText("รายการ"), "เนื้อวัวส่วนอก");
    await userEvent.type(dialog.getByLabelText("หน่วยนับ"), "กก.");
    await userEvent.type(dialog.getByLabelText("จำนวน"), "10");
    await userEvent.type(dialog.getByLabelText("ราคาต่อหน่วย"), "100");
    await userEvent.click(dialog.getByRole("button", { name: "เพิ่มรายการ" }));
    await userEvent.type(dialog.getAllByLabelText("รายการ")[1], "ถุงสุญญากาศ");
    await userEvent.type(dialog.getAllByLabelText("จำนวน")[1], "2");
    await userEvent.type(dialog.getAllByLabelText("ราคาต่อหน่วย")[1], "100");
    const preview = within(
      dialog.getByRole("region", { name: "Preview ใบรับสินค้า" }),
    );
    const rate = dialog.getByLabelText("ภาษีมูลค่าเพิ่ม (%)");
    await userEvent.clear(rate);
    await userEvent.type(rate, "10");
    await expect(preview.getByText("ภาษีมูลค่าเพิ่ม 10%")).toBeVisible();
    await expect(preview.getByText("1,320.00")).toBeVisible();
    await userEvent.clear(rate);
    await userEvent.type(rate, "7");
    await expect(preview.getByText(/^GR-\d{4}-0001$/)).toBeVisible();
    await expect(preview.getByText("1,284.00")).toBeVisible();
    await expect(
      preview.getByText("หนึ่งพันสองร้อยแปดสิบสี่บาทถ้วน"),
    ).toBeVisible();
    await userEvent.click(dialog.getByRole("button", { name: "บันทึก" }));
    await waitFor(() =>
      expect(body.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    await expect(
      liveEntries(latestDatabase()).filter((e) => e.kind === "goodsReceipt"),
    ).toHaveLength(1);
  },
};
export const FilledDark: Story = { ...Filled, globals: { theme: "dark" } };

/** ใบที่บันทึกแล้ว: จุดเขียว บันทึกแล้ว เลขจริง · แก้ช่องใดก็เป็น ยังไม่ได้บันทึกการแก้ไข เลขที่คงเดิม
 *  มีปุ่ม「ลบ」 */
export const Saved: Story = {
  args: {
    entryId: liveEntries(receiptsDb).find((e) => e.kind === "goodsReceipt")?.id,
  },
  parameters: { db: receiptsDb },
};
export const SavedDark: Story = { ...Saved, globals: { theme: "dark" } };

/** 13 รายการ: กระดาษ A4 สองแผ่น (10 + 3) แต่ละแผ่นมีหัว ผู้ขาย ยอดรวม และลายเซ็นเหมือนกัน
 *  ลำดับรายการต่อจากแผ่นก่อน (11, 12, …) และบอก หน้า n / 2 */
const longDb = mutate(
  receiptsDb,
  { role: "owner" },
  "goodsReceipt",
  {
    vendor: "บริษัท เนิร์ดเนื้อ จำกัด",
    // The address of the 2026-12-11 decision (two lines on the paper): room left is measured with it.
    vendorAddress: JSON.stringify({
      house: "295/87",
      moo: "5",
      soi: "รามอินทรา 119/1",
      subdistrict: "มีนบุรี",
      district: "มีนบุรี",
      province: "กรุงเทพมหานคร",
      postcode: "10510",
    }),
    vatRate: "7",
    items: JSON.stringify(
      Array.from({ length: 13 }, (_, i) => ({
        name: `เนื้อวัวส่วนอกรมควันแบบสไลซ์บรรจุถุงสุญญากาศ ล็อตที่ ${i + 1}`,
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
