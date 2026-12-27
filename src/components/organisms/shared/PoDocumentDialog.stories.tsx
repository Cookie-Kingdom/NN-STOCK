import { useState } from "react";
import { rawCookedDb } from "../../../../.storybook/fixtures";
import { today } from "@/lib/format";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { latestDatabase } from "@/lib/persistence";
import { Button } from "@/components/atoms/Button";
import {
  WithWorkspace,
  phone,
  sampleDb,
} from "@/components/organisms/workspace/storyWorkspace";
import { liveEntries, type Values } from "@/lib/store";
import { PoDocumentDialog } from "./PoDocumentDialog";

/** Opens on load; closing leaves a button to open it again. */
const Opened = ({
  kind,
  entryId,
  values,
}: {
  kind: "purchase" | "smokeOrder";
  entryId?: string;
  values?: Values;
}) => {
  const [open, setOpen] = useState(true);
  return (
    <WithWorkspace>
      {(ws) => (
        <>
          <Button onClick={() => setOpen(true)}>เปิด PO</Button>
          {ws.toast.message && (
            <p role="status" className="mt-3 text-body-sm text-success">
              {ws.toast.message}
            </p>
          )}
          {open && (
            <PoDocumentDialog
              ws={ws}
              kind={kind}
              entryId={entryId}
              values={values}
              onClose={() => setOpen(false)}
            />
          )}
        </>
      )}
    </WithWorkspace>
  );
};

const meta = {
  title: "Organisms/Shared/PoDocumentDialog",
  component: Opened,
  // A modal <dialog> would stack on a Docs page.
  tags: ["!autodocs"],
  args: { kind: "purchase" },
  argTypes: { kind: { control: false }, entryId: { control: false } },
  parameters: { db: sampleDb },
} satisfies Meta<typeof Opened>;

export default meta;
type Story = StoryObj<typeof meta>;

/** PO เนื้อ ฉบับร่าง: ฟอร์มแบ่งหมวดทางซ้าย กระดาษ PO ทางขวาเปลี่ยนตามทันที · พิมพ์ได้ก่อนบันทึก (เลขที่ถัดไป) ·
 *  สถานะเอกสารเป็นจุดและคำในบรรทัดใต้ชื่อ ไม่ใช่ป้าย */
export const PurchaseDraft: Story = {
  args: {
    values: {
      supplier: "Foodiva",
      orderedKg: "1200",
      wasteKg: "35",
      price: "310",
      productName: "เนื้อวัวส่วนอก",
    },
  },
};

/** PO รมควัน ฉบับร่าง: ราคาค่ารมเว้นว่าง 「ตัวเลขสรุป」 บอกราคาตามขั้นน้ำหนักใน Settings และยอดรวม
 *  (1,200 กก. ใช้ราคาขั้น 1,000 กก.) */
export const SmokeOrderDraft: Story = {
  args: { kind: "smokeOrder", values: { rawKg: "1200" } },
};

/** Two synchronous submit events must append exactly one purchase. */
export const SinglePurchaseSubmission: Story = {
  ...PurchaseDraft,
  play: async ({ canvas }) => {
    const dialog = await canvas.findByRole("dialog");
    const form = within(dialog).getByRole("form");
    const before = latestDatabase().entries.length;
    form.dispatchEvent(
      new Event("submit", { bubbles: true, cancelable: true }),
    );
    form.dispatchEvent(
      new Event("submit", { bubbles: true, cancelable: true }),
    );
    await waitFor(async () =>
      expect(canvas.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    await expect(latestDatabase().entries).toHaveLength(before + 1);
  },
};
export const SinglePurchaseSubmissionDark: Story = {
  ...SinglePurchaseSubmission,
  globals: { theme: "dark" },
};

export const RawCookedSmokeOrder: Story = {
  args: { kind: "smokeOrder", values: { rawKg: "1200" } },
  parameters: { db: rawCookedDb(today()) },
  play: async () => {
    const preview = within(
      await within(document.body).findByRole("region", {
        name: "Preview เอกสาร PO",
      }),
    );
    const cell = preview.getByRole("cell", { name: /RM-0001 · เนื้อ/ });
    await waitFor(() => expect(cell).toBeVisible());
    await expect(cell).toHaveTextContent("CM-0001 · เนื้อรมควัน");
  },
};
export const RawCookedSmokeOrderDark: Story = {
  ...RawCookedSmokeOrder,
  globals: { theme: "dark" },
};

/** PO เนื้อที่บันทึกแล้ว: เลข PO จริง · แก้แล้วบันทึกเป็นการแก้ไข */
export const SavedPurchase: Story = {
  args: {
    entryId: liveEntries(sampleDb).find((e) => e.kind === "purchase")?.id,
  },
};

/** ราคา / กก. เกิน 1,000 บาท (น่าจะพิมพ์เกิน): กดบันทึกแล้วถามยืนยันก่อน โฟกัสที่ 「ยกเลิก」
 *  ใช้กับราคาค่ารม / กก. ของ PO รมควันด้วย */
export const PriceCheck: Story = {
  args: {
    values: { supplier: "Foodiva", orderedKg: "1000", price: "70000" },
  },
  play: async () => {
    const body = within(document.body);
    await userEvent.click(await body.findByRole("button", { name: "บันทึก" }));
    const ask = await body.findByRole("alertdialog", {
      name: /เกิน 1,000 บาท/,
    });
    // It fades in.
    await waitFor(() => expect(ask).toBeVisible());
  },
};

/** PO เนื้อหลายรายการ: แต่ละรายการมีชนิดเนื้อ น้ำหนัก และราคาของตัวเอง เพิ่ม/ลบรายการได้ (ลบได้จนเหลือหนึ่ง)
 *  กระดาษ PO หนึ่งแถวต่อรายการ ยอดรวมและน้ำหนักรวมอยู่ใต้ตาราง */
export const PurchaseLines: Story = {
  args: {
    values: {
      supplier: "Foodiva",
      items: JSON.stringify([
        { meatType: "meat", orderedKg: "800", price: "310" },
        { meatType: "meat-wagyu", orderedKg: "120", price: "950" },
      ]),
    },
  },
  parameters: { db: rawCookedDb(today()) },
  play: async () => {
    const body = within(document.body);
    const dialog = await body.findByRole("dialog");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "เพิ่มรายการ" }),
    );
    await expect(
      within(dialog).getByRole("button", { name: "ลบรายการที่ 3" }),
    ).toBeEnabled();
    const preview = within(
      body.getByRole("region", { name: "Preview เอกสาร PO" }),
    );
    await waitFor(() => expect(preview.getByText("น้ำหนักรวม")).toBeVisible());
  },
};
export const PurchaseLinesDark: Story = {
  ...PurchaseLines,
  globals: { theme: "dark" },
};

/** เกิน 10 รายการ: กระดาษ PO ต่อหน้าใหม่ แต่ละหน้าบอก "หน้า n / N" แบบใบรับสินค้า */
export const PurchaseManyLines: Story = {
  args: {
    values: {
      supplier: "Foodiva",
      items: JSON.stringify(
        Array.from({ length: 12 }, (_, i) => ({
          meatType: "meat",
          productName: `เนื้อส่วนที่ ${i + 1}`,
          orderedKg: "50",
          price: "300",
        })),
      ),
    },
  },
};

/** PO รมควันหลายรายการ: แต่ละรายการบอกเนื้อที่ส่งไปรมและเนื้อที่ได้รับกลับ ราคาค่ารมตามขั้นของน้ำหนักรวม */
export const SmokeOrderLines: Story = {
  args: {
    kind: "smokeOrder",
    values: {
      items: JSON.stringify([
        { meatType: "meat", outputMeatType: "meat-cooked", rawKg: "600" },
        { meatType: "meat-wagyu", outputMeatType: "meat-cooked", rawKg: "500" },
      ]),
    },
  },
  parameters: { db: rawCookedDb(today()) },
};

/** มือถือ 390px: เต็มจอ ฟอร์มและกระดาษเรียงต่อกันในพื้นที่เลื่อนเดียว */
export const Mobile: Story = { ...PurchaseDraft, ...phone };
