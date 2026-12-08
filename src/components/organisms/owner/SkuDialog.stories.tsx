import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";
import { Button } from "@/components/atoms/Button";
import {
  WithWorkspace,
  phone,
  sampleDb,
} from "@/components/organisms/workspace/storyWorkspace";
import { today } from "@/lib/format";
import { latestDatabase } from "@/lib/persistence";
import { removeSku, skuCatalogue, skuPurgeBlock } from "@/lib/store";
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

/** 「รายการสินทรัพย์」: ทุกสินทรัพย์กับรหัส ITM- แสดงทีละ 10 แถว กด「ดูเพิ่มเติม」เพื่อดูต่อ
 *  กดไอคอน「แก้ไข」ท้ายแถว ชื่อกลายเป็นช่องพิมพ์ในแถว แล้ว
 *  「✓ บันทึก」(หรือ Enter) /「✕ ยกเลิก」(หรือ Esc) · ชื่อซ้ำหรือชื่อว่าง เว็บไม่รับ
 *  ข้อความสีแดงขึ้นใต้ปุ่มของแถว */
export const Default: Story = {};

/** 「เพิ่มสินทรัพย์」: the asset gets the next ITM- code. */
export const AddSku: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: "เพิ่มสินทรัพย์" }),
    );
    await userEvent.type(
      await canvas.findByRole("textbox", { name: "ชื่อรายการใหม่" }),
      "ตู้ทดสอบ",
    );
    await userEvent.click(
      await canvas.findByRole("button", { name: "บันทึก ตู้ทดสอบ" }),
    );
    await userEvent.type(await canvas.findByRole("searchbox"), "ตู้ทดสอบ");
    await expect(
      await canvas.findByText("ตู้ทดสอบ", { exact: true }),
    ).toBeVisible();
  },
};
export const AddSkuDark: Story = { ...AddSku, globals: { theme: "dark" } };

const asset = skuCatalogue(sampleDb).find(
  (item) => !item.material && !item.ingredient && !item.removed,
);
/** Opening and cancelling leave the catalogue untouched; only confirmation deletes. */
export const DeleteConfirm: Story = {
  play: async ({ canvas, userEvent }) => {
    const item = asset!;
    await userEvent.type(await canvas.findByRole("searchbox"), item.sku);
    await userEvent.click(
      await canvas.findByRole("button", { name: `ลบ ${item.name}` }),
    );
    await expect(
      await canvas.findByRole("dialog", { name: "ลบรายการ" }),
    ).toBeVisible();
    await expect(latestDatabase()).toEqual(sampleDb);
  },
};
export const DeleteConfirmDark: Story = {
  ...DeleteConfirm,
  globals: { theme: "dark" },
};
export const CancelThenDelete: Story = {
  play: async (context) => {
    const { canvas, userEvent } = context;
    const item = asset!;
    await DeleteConfirm.play!(context);
    await userEvent.click(
      within(canvas.getByRole("dialog", { name: "ลบรายการ" })).getByRole(
        "button",
        { name: "ยกเลิก" },
      ),
    );
    await expect(latestDatabase()).toEqual(sampleDb);
    await userEvent.click(
      canvas.getByRole("button", { name: `ลบ ${item.name}` }),
    );
    await userEvent.click(
      within(await canvas.findByRole("dialog", { name: "ลบรายการ" })).getByRole(
        "button",
        { name: "ยืนยัน" },
      ),
    );
    await expect(await canvas.findByRole("status")).toHaveTextContent(
      `ลบแล้ว: ${item.name}`,
    );
    await expect(
      skuCatalogue(latestDatabase()).find((row) => row.sku === item.sku)
        ?.removed,
    ).toBeTruthy();
    await userEvent.click(
      canvas.getByRole("button", { name: /แสดงรายการที่ลบ/ }),
    );
    await expect(
      await canvas.findByRole("button", { name: `กู้คืน ${item.name}` }),
    ).toBeVisible();
  },
};
/** ค้นหาสินทรัพย์แรกแล้วกด「แก้ไข」: ช่องชื่อในแถว พร้อม ✓ / ✕ */
export const EditRow: Story = {
  play: async ({ canvas, userEvent }) => {
    if (!asset) return;
    await userEvent.type(await canvas.findByRole("searchbox"), asset.sku);
    await userEvent.click(
      await canvas.findByRole("button", { name: `แก้ไข ${asset.name}` }),
    );
  },
};

/** พิมพ์ในช่องค้นหา: เหลือเฉพาะแถวที่รหัสหรือชื่อตรง */
export const Search: Story = {
  play: async ({ canvas, userEvent }) =>
    userEvent.type(await canvas.findByRole("searchbox"), "ตู้"),
};

/** จอ 390px: เต็มจอ */
export const Phone: Story = { ...phone };

const deleted = skuCatalogue(sampleDb).find(
  (item) => !item.material && !item.ingredient,
);
/** ทุกแถวมีปุ่ม「ลบ」ท้ายแถว (ถามยืนยันก่อน) · สินทรัพย์แรกถูกลบแล้ว: ไม่อยู่ในตาราง
 *  กด「แสดงรายการที่ลบ (1)」แล้วกลับมาพร้อมป้าย「ลบแล้ว」「กู้คืน」และ「ลบถาวร」ที่กดไม่ได้
 *  (ชี้ค้างดูเหตุผล: ยังมีบันทึกที่ใช้รายการนี้) · แก้ชื่อรายการอื่นแล้ว ✓ บันทึก
 *  รายการที่ลบยังลบอยู่ */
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

const owner = { role: "owner" } as const;
/** An asset no note names: deleted, it may be deleted for good. */
const unused = skuCatalogue(sampleDb)
  .filter((item) => !item.material && !item.ingredient)
  .map((item) => ({
    item,
    db: removeSku(sampleDb, owner, item.sku, true, today()),
  }))
  .find(({ item, db }) => !skuPurgeBlock(db, item.sku));
/** สินทรัพย์ที่ลบแล้วและไม่มีบันทึกใช้: 「แสดงรายการที่ลบ」แล้วกด「ลบถาวร」: popup ถามยืนยัน
 *  บอกว่ากู้คืนไม่ได้ · 「ยืนยัน」แถวหายจากรายการ รหัสว่างให้รายการถัดไปใช้ */
export const PurgeConfirm: Story = {
  parameters: { db: unused?.db ?? sampleDb },
  play: async ({ canvas, userEvent }) => {
    if (!unused) return;
    await userEvent.click(
      await canvas.findByRole("button", { name: /แสดงรายการที่ลบ/ }),
    );
    await userEvent.type(await canvas.findByRole("searchbox"), unused.item.sku);
    await userEvent.click(
      await canvas.findByRole("button", {
        name: `ลบถาวร ${unused.item.name}`,
      }),
    );
  },
};

const other = skuCatalogue(sampleDb).find(
  (item) => !item.ingredient && item.sku !== asset?.sku,
);
/** แก้ชื่อสินทรัพย์เป็นชื่อที่มีอยู่แล้ว (สินทรัพย์อื่นหรือวัสดุบรรจุภัณฑ์): 「มีรายการนี้อยู่แล้ว」สีแดงใต้ปุ่มของแถวทันที ✓ ไม่บันทึก
 *  (ชื่อของรายการที่ลบไว้: 「มีรายการนี้อยู่แล้ว (ลบไว้ กู้คืนได้)」) */
export const DuplicateName: Story = {
  play: async ({ canvas, userEvent }) => {
    if (!asset || !other) return;
    await userEvent.type(await canvas.findByRole("searchbox"), asset.sku);
    await userEvent.click(
      await canvas.findByRole("button", { name: `แก้ไข ${asset.name}` }),
    );
    const input = await canvas.findByRole("textbox", {
      name: `ชื่อรายการ ${asset.sku}`,
    });
    await userEvent.clear(input);
    await userEvent.type(input, other.name);
  },
};
