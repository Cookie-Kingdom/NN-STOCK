import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Button } from "@/components/atoms/Button";
import {
  WithWorkspace,
  phone,
  sampleDb,
} from "@/components/organisms/workspace/storyWorkspace";
import { today } from "@/lib/format";
import { removeSku, skuCatalogue } from "@/lib/store";
import { SkuDialog } from "./SkuDialog";

/** Opens on load; closing leaves a button to open it again. */
const Opened = () => {
  const [open, setOpen] = useState(true);
  return (
    <WithWorkspace account="owner">
      {(ws) => (
        <>
          <Button onClick={() => setOpen(true)}>เปิดรายการ</Button>
          {ws.toast.message && (
            <p role="status" className="mt-3 text-body-sm text-success">
              {ws.toast.message}
            </p>
          )}
          {open && <SkuDialog ws={ws} onClose={() => setOpen(false)} />}
        </>
      )}
    </WithWorkspace>
  );
};

const meta = {
  title: "Organisms/Owner/SkuDialog",
  component: Opened,
  tags: ["!autodocs"],
  parameters: { db: sampleDb },
} satisfies Meta<typeof Opened>;

export default meta;
type Story = StoryObj<typeof meta>;

/** ทุก SKU กับชื่อ แสดงทีละ 10 แถว กด「ดูเพิ่มเติม」เพื่อดูต่อ · วัสดุอ่านอย่างเดียว
 *  รายการจากหน้า Accounting กดไอคอน「แก้ไข」ท้ายแถว ชื่อกลายเป็นช่องพิมพ์ในแถว แล้ว
 *  「✓ บันทึก」(หรือ Enter) /「✕ ยกเลิก」(หรือ Esc) · ชื่อซ้ำหรือชื่อว่าง เว็บไม่รับ
 *  ข้อความสีแดงขึ้นใต้ปุ่มของแถว */
export const Default: Story = {};

const ledgerItem = skuCatalogue(sampleDb).find(
  (item) => !item.material && !item.ingredient && !item.removed,
);
/** ค้นหารายการแรกจากหน้า Accounting แล้วกด「แก้ไข」: ช่องชื่อในแถว พร้อม ✓ / ✕ */
export const EditRow: Story = {
  play: async ({ canvas, userEvent }) => {
    if (!ledgerItem) return;
    await userEvent.type(await canvas.findByRole("searchbox"), ledgerItem.sku);
    await userEvent.click(
      await canvas.findByRole("button", { name: `แก้ไข ${ledgerItem.name}` }),
    );
  },
};

/** พิมพ์ในช่องค้นหา: เหลือเฉพาะแถวที่ SKU หรือชื่อตรง */
export const Search: Story = {
  play: async ({ canvas, userEvent }) =>
    userEvent.type(await canvas.findByRole("searchbox"), "ถุง"),
};

/** จอ 390px: เต็มจอ */
export const Phone: Story = { ...phone };

const deleted = skuCatalogue(sampleDb).find(
  (item) => !item.material && !item.ingredient,
);
/** ทุกแถวมีปุ่ม「ลบ」ท้ายแถว (ลบทันที) · รายการแรกจากหน้า Accounting ถูกลบแล้ว: ไม่อยู่ในตาราง
 *  กด「แสดงรายการที่ลบ (1)」แล้วกลับมาพร้อมป้าย「ลบแล้ว」และ「กู้คืน」 · แก้ชื่อรายการอื่นแล้ว
 *  ✓ บันทึก รายการที่ลบยังลบอยู่ */
export const RemovedSku: Story = {
  parameters: {
    db: deleted
      ? removeSku(sampleDb, { role: "owner" }, deleted.sku, true, today())
      : sampleDb,
  },
  play: async ({ canvas, userEvent }) =>
    userEvent.click(
      await canvas.findByRole("button", { name: /แสดงรายการที่ลบ/ }),
    ),
};
