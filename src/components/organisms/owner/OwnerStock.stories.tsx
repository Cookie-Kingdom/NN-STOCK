import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";
import {
  WithWorkspace,
  phone,
  wide,
  sampleDb,
} from "@/components/organisms/workspace/storyWorkspace";
import type { AccountId } from "@/lib/accounts";
import { accountById } from "@/lib/accounts";
import { today } from "@/lib/format";
import {
  adjustStock,
  branches,
  centralPlace,
  materialList,
  mutate,
  placeLabel,
  seed,
  type Database,
} from "@/lib/store";
import { Composer } from "@/components/organisms/workspace/Composer";
import { OwnerStock } from "./OwnerStock";

const emptyDb: Database = structuredClone(seed);

const Stock = ({ account }: { account: AccountId }) => (
  <WithWorkspace account={account}>
    {(ws) => (
      <>
        <OwnerStock ws={ws} />
        <Composer ws={ws} />
      </>
    )}
  </WithWorkspace>
);

const meta = {
  title: "Organisms/Owner/OwnerStock",
  component: Stock,
  args: { account: "owner" },
  argTypes: { account: { control: false } },
  parameters: { db: sampleDb },
} satisfies Meta<typeof Stock>;

export default meta;
type Story = StoryObj<typeof meta>;

// Each section is its own address; the story's router does not move, so it opens on one.
const at = (section: string) => ({
  nextjs: { navigation: { pathname: `/owner/inventory/${section}` } },
});

/** 「ภาพรวม Stock」: แถบเลือกสามแท็บ · การ์ด มูลค่า Stock รวม (สีน้ำเงิน) และ PO รอรับของ · ปุ่ม「ย้ายของ」「สร้างสินค้าใหม่」และ「รับของเข้า」 ·
 *  ตาราง「Stock」: หัวกลุ่ม เนื้อ · เนื้อปรุงสุก · วัตถุดิบ และตาราง「Inventory」: วัสดุบรรจุภัณฑ์ ·
 *  แต่ละตารางมีช่องค้นหา ตัวกรอง ประเภท (เฉพาะ Stock) · สถานะ (หมด / มีของ) · ที่เก็บ ·
 *  รหัส · ยอดแต่ละที่ (แดง「หมด」เมื่อ 0 หรือติดลบ) · รวม · มูลค่า ·
 *  ดินสอแก้ยอด (ไม่มีในแถวเนื้อ) ·
 *  ไม่มีคอลัมน์ระหว่างส่ง: ระหว่างส่งและค้างตรวจอยู่ใต้ยอดของที่นั้น */
export const Overview: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const table = within(canvas.getByRole("region", { name: "Stock" }));
    for (const column of ["รหัส", "มูลค่า"])
      await expect(
        table.getByRole("columnheader", { name: column }),
      ).toBeInTheDocument();
    await expect(
      table.queryByRole("columnheader", { name: "ระหว่างส่ง" }),
    ).toBeNull();
    await expect(
      table.getByRole("rowheader", { name: "เนื้อ" }),
    ).toBeInTheDocument();
    await expect(
      canvas.getByRole("region", { name: "Inventory" }),
    ).toBeVisible();
    const add = within(canvas.getByRole("group", { name: "จัดการสต๊อก" }));
    await expect(
      add.getByRole("button", { name: "สร้างสินค้าใหม่" }),
    ).toBeVisible();
    await expect(add.getByRole("button", { name: "รับของเข้า" })).toBeVisible();
    await expect(
      within(add.getByRole("group", { name: "จดบันทึก" })).getByRole("button", {
        name: "ย้ายของ",
      }),
    ).toBeVisible();
  },
};

/** ค้นหาแล้วไม่พบ: ช่องค้นหาของแต่ละตารางกรองเฉพาะตารางนั้น */
export const NoMatch: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText("ค้นหา Stock"), "zzz");
    await expect(canvas.getAllByText("ไม่พบรายการที่ค้นหา")).toHaveLength(1);
    await userEvent.type(canvas.getByLabelText("ค้นหา Inventory"), "zzz");
    await expect(canvas.getAllByText("ไม่พบรายการที่ค้นหา")).toHaveLength(2);
  },
};

/** 「สร้างสินค้าใหม่」เปิดฟอร์ม ชื่อรายการ และประเภท */
export const AddItem: Story = {
  tags: ["!autodocs"],
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", { name: "สร้างสินค้าใหม่" }),
    );
    const dialog = within(
      within(canvasElement.ownerDocument.body).getByRole("dialog"),
    );
    await expect(dialog.getByLabelText("ชื่อรายการ")).toBeVisible();
  },
};

/** ตัวกรองประเภท「เนื้อ」: เหลือเฉพาะแถวเนื้อ ไม่มีดินสอแก้ยอด */
export const ByType: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByLabelText("ประเภท Stock"));
    await userEvent.click(
      within(canvasElement.ownerDocument.body).getByRole("option", {
        name: "เนื้อ",
      }),
    );
    const table = within(canvas.getByRole("region", { name: "Stock" }));
    await expect(
      table.queryByRole("button", { name: /^แก้ไข / }),
    ).not.toBeInTheDocument();
    // Inventory holds packaging only: no 「ประเภท」 there.
    await expect(
      canvas.queryByLabelText("ประเภท Inventory"),
    ).not.toBeInTheDocument();
  },
};

/** 「รับของเข้า」 เปิดฟอร์มจดรายจ่าย (ซื้อเข้า) ของโปรเจกต์ร้าน สถานที่เริ่มที่คลังกลาง เลือกรายการที่มีอยู่ */
export const ReceiveGoods: Story = {
  tags: ["!autodocs"],
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", { name: "รับของเข้า" }),
    );
    await expect(
      within(canvasElement.ownerDocument.body).getByRole("dialog"),
    ).toBeVisible();
  },
};

const material = materialList(sampleDb).find((m) => m.code)!;
const owner = accountById("owner")!;
const branch = branches[0];
/** Two moves of the material to the first branch today: 10 received as 9 by สมชาย (ค้างตรวจ 1),
 *  and 4 still on its way (ระหว่างส่ง 4). */
const moving = (() => {
  const send = (db: Database, qty: string) =>
    mutate(
      db,
      owner,
      "transfer",
      { item: material.name, from: centralPlace, to: branch, qty },
      "",
      today(),
    );
  const sent = send(sampleDb, "10");
  return mutate(
    send(sent, "4"),
    { role: "branch", branch },
    "transferReceive",
    {
      transferId: sent.entries.at(-1)!.id,
      receivedQty: "9",
      receiver: "สมชาย",
      note: "ถุงขาด 1",
    },
    "",
    today(),
  );
})();

/** ย้ายของไปสาขาที่ต้องยืนยันรับ: ใต้ยอดของสาขาบอก「ระหว่างส่ง 4」(ยังไม่รับ) และ「ค้างตรวจ 1」
 *  (ส่ง 10 รับจริง 9 ยังไม่มีผลตรวจ) · ยอดของสาขาไม่รวมทั้งสองอย่าง */
export const InTransit: Story = {
  parameters: { db: moving },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(
      canvas.getByLabelText("ค้นหา Inventory"),
      material.code,
    );
    const row = within(
      within(canvas.getByRole("region", { name: "Inventory" })).getByRole(
        "row",
        { name: new RegExp(`^${material.code}`) },
      ),
    );
    await expect(row.getByText(/^ระหว่างส่ง 4/)).toBeVisible();
    await expect(row.getByText(/^ค้างตรวจ 1/)).toBeVisible();
  },
};

/** 「แก้ไข」 หัวการ์ด Inventory เปิดช่องยอดทุกแถวพร้อมกัน (อีกการ์ดกดไม่ได้) · 「บันทึก」 เปิดหน้ายืนยัน
 *  ยอดก่อน → หลัง · เหตุผล (ต้องใส่ ปุ่มยืนยันจึงกดได้) · ผู้นับ · หลักฐานการนับ · ยืนยันแล้วบันทึกครั้งเดียว */
export const AdjustBalance: Story = {
  tags: ["!autodocs"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const inventory = within(canvas.getByRole("region", { name: "Inventory" }));
    await userEvent.type(
      canvas.getByLabelText("ค้นหา Inventory"),
      material.code,
    );
    await userEvent.click(
      inventory.getByRole("button", { name: "แก้ไข Inventory" }),
    );
    await expect(
      canvas.getByRole("button", { name: "แก้ไข Stock" }),
    ).toBeDisabled();
    const field = inventory.getByRole("textbox", {
      name: `ยอดคงเหลือคลังกลาง ${material.name}`,
    });
    await userEvent.clear(field);
    await userEvent.type(field, "7");
    await userEvent.click(
      inventory.getByRole("button", { name: "บันทึก Inventory" }),
    );
    const dialog = within(
      within(canvasElement.ownerDocument.body).getByRole("dialog"),
    );
    await expect(
      dialog.getByRole("list", { name: "ยอดที่เปลี่ยน" }),
    ).toHaveTextContent(/→ 7/);
    const confirm = dialog.getByRole("button", { name: "ยืนยัน" });
    await expect(confirm).toBeDisabled();
    await userEvent.type(dialog.getByLabelText("เหตุผล"), "นับจริง");
    await userEvent.type(dialog.getByLabelText("ผู้นับ"), "สมชาย");
    await userEvent.click(confirm);
    await expect(
      await inventory.findByRole("button", { name: "แก้ไข Inventory" }),
    ).toBeEnabled();
    await expect(
      inventory.queryByRole("textbox", { name: /^ยอดคงเหลือ/ }),
    ).not.toBeInTheDocument();
    await expect(
      inventory
        .getByRole("row", { name: new RegExp(`^${material.code}`) })
        .querySelectorAll("td")[2],
    ).toHaveTextContent(/^7/);
  },
};

/** ฐานข้อมูลเปล่า: ตาราง Stock มีแค่เนื้อตั้งต้น · Inventory บอก「ยังไม่มีรายการ」 */
export const Empty: Story = { parameters: { db: emptyDb } };

/** จอ 390px: ตารางซ่อน รหัส มูลค่า · ตารางเลื่อนในกรอบของตัวเอง */
export const Phone: Story = { ...phone };

/** จอ 1920px */
export const Wide: Story = { ...wide };

/** 「ประวัติรายการ」 (เริ่มที่คลังกลาง เดือนนี้): แถบเลือก สถานที่ (เด่นกว่าตัวกรอง) · ตัวกรอง เดือน · ค้นหา ·
 *  ตาราง รายการ (หัวกลุ่ม) · ยกมา · ช่องเฉพาะที่สถานที่นั้นมี (คลังกลาง: รับเข้า · ส่งออก; สาขา: รับเข้า · ใช้ไป · Waste;
 *  การปรับยอดนับเป็นรับเข้าหรือออกตามเครื่องหมาย) ·
 *  คงเหลือ · การ์ด「มูลค่า…」ช่องละใบ · เฉพาะรายการที่มียอดยกมาหรือเคลื่อนไหวในเดือน ·
 *  ใต้แต่ละรายการแสดงทุกบรรทัดของเดือนเสมอ: วันที่ เวลาบันทึก ประเภท จำนวน (ไม่มีเครื่องหมาย เขียวเข้า แดงออก) */
export const History: Story = {
  parameters: {
    ...at("history"),
    db: adjustStock(
      sampleDb,
      accountById("owner")!,
      // Counted far above any balance: the set balance adds, so it shows under รับเข้า.
      { sku: material.code, place: branches[0], qty: "9999", note: "นับจริง" },
      today(),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const table = within(canvas.getByRole("region", { name: "ประวัติรายการ" }));
    const heads = () =>
      table.getAllByRole("columnheader").map((th) => th.textContent);
    await expect(heads()).toEqual(
      expect.arrayContaining([
        "รายการ",
        "ยกมา",
        "รับเข้า",
        "ส่งออก",
        "คงเหลือ",
      ]),
    );
    await expect(heads()).not.toContain("ใช้ไป");
    await expect(
      canvas.getByRole("region", { name: "สรุปการเคลื่อนไหว" }),
    ).toHaveTextContent("มูลค่ารับเข้า");
    await userEvent.click(
      within(canvas.getByRole("radiogroup", { name: "สถานที่" })).getByRole(
        "radio",
        { name: placeLabel(branches[0]) },
      ),
    );
    await userEvent.type(canvas.getByLabelText("ค้นหารายการ"), material.code);
    await expect(heads()).toEqual([
      "รายการ",
      "ยกมา",
      "รับเข้า",
      "ใช้ไป",
      "Waste",
      "คงเหลือ",
    ]);
    const moves = table.getByRole("list", {
      name: `การเคลื่อนไหว ${material.name} ${placeLabel(branches[0])}`,
    });
    await expect(moves).toHaveTextContent("ตั้งยอด/นับ");
    // Each line shows the time its note was saved.
    await expect(moves).toHaveTextContent(/\d{2}:\d{2}/);
  },
};

/** 「ประวัติรายการ」 ของสาขาที่รับของ: บรรทัด รับจากการย้าย 9 (นับเข้า) · รับขาด 1 พร้อมป้าย ค้างตรวจ ·
 *  ระหว่างส่ง 4 (สองบรรทัดหลังเป็นสีเทา ไม่นับเข้ายอดของที่ไหน) · แต่ละบรรทัดมีเลขใบย้าย และผู้รับเมื่อรับแล้ว ·
 *  บรรทัดระหว่างส่งมีปุ่ม「รับแทนสาขา」เปิดฟอร์มรับของของสาขานั้น */
export const HistoryTransfers: Story = {
  tags: ["!autodocs"],
  parameters: { ...at("history"), db: moving },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      within(canvas.getByRole("radiogroup", { name: "สถานที่" })).getByRole(
        "radio",
        { name: placeLabel(branch) },
      ),
    );
    await userEvent.type(canvas.getByLabelText("ค้นหารายการ"), material.code);
    const moves = canvas.getByRole("list", {
      name: `การเคลื่อนไหว ${material.name} ${placeLabel(branch)}`,
    });
    for (const text of ["ระหว่างส่ง", "รับขาด", "ค้างตรวจ", "ผู้รับ สมชาย"])
      await expect(moves).toHaveTextContent(text);
    await expect(moves).toHaveTextContent(/MV-\d{4}-\d{4}/);
    await userEvent.click(
      within(moves).getByRole("button", { name: "รับแทนสาขา" }),
    );
    await expect(
      within(canvasElement.ownerDocument.body).getByRole("dialog"),
    ).toHaveTextContent(`บันทึกแทนสาขา${branch}`);
  },
};

/** เดือนที่ไม่มีการเคลื่อนไหว: 「ไม่มีการเคลื่อนไหวในเดือนนี้」 */
export const HistoryEmpty: Story = {
  parameters: { ...at("history"), db: emptyDb },
};
