import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { denseSettingsDb, rawCookedDb } from "../../../../.storybook/fixtures";
import { expect, within } from "storybook/test";
import { Caption } from "@/components/atoms/Text";
import {
  WithWorkspace,
  phone,
  wide,
  sampleDb,
} from "@/components/organisms/workspace/storyWorkspace";
import { accountById } from "@/lib/accounts";
import { fields } from "@/lib/forms";
import { today } from "@/lib/format";
import { mutate, seed, type Database, type Values } from "@/lib/store";
import { productDrafts, productInput } from "./ProductDialog";
import { SettingsPage } from "./SettingsPage";

/** The page, and under it what the sale form now asks for: a channel added above shows here. */
const Settings = ({ catalogue = false }: { catalogue?: boolean }) => (
  <WithWorkspace account="owner">
    {(ws) => (
      <div className="flex flex-col gap-4">
        <SettingsPage ws={ws} catalogue={catalogue} />
        <Caption data-testid="sale-fields">
          ช่องของฟอร์มยอดขายตอนนี้:{" "}
          {fields("sale", ws.db, ws.account)
            .map((f) => f.label)
            .join(" · ")}
        </Caption>
      </div>
    )}
  </WithWorkspace>
);

const meta = {
  title: "Organisms/Owner/SettingsPage",
  component: Settings,
  tags: ["!autodocs"],
  parameters: { db: sampleDb },
} satisfies Meta<typeof Settings>;

export default meta;
type Story = StoryObj<typeof meta>;
type PlayContext = Parameters<NonNullable<Story["play"]>>[0];
const openList = async (
  canvas: PlayContext["canvas"],
  userEvent: PlayContext["userEvent"],
  name: string,
) =>
  userEvent.click(
    within(await canvas.findByRole("region", { name })).getByRole("button", {
      name: "เปิดรายการ",
    }),
  );

/** Stable RM/CM codes and explicit stages; new product components offer cooked meat. */
export const RawCookedMeats: Story = {
  args: { catalogue: true },
  parameters: { db: rawCookedDb(today()) },
};
export const AddCookedMeat: Story = {
  ...RawCookedMeats,
  play: async ({ canvas, canvasElement, userEvent }) => {
    await openList(canvas, userEvent, "รายการเนื้อ");
    await userEvent.click(
      await canvas.findByRole("button", { name: "เพิ่มชนิดเนื้อ" }),
    );
    await userEvent.type(
      await canvas.findByRole("textbox", { name: "ชนิดเนื้อ ใหม่" }),
      "เนื้อปรุงสุกใหม่",
    );
    await userEvent.click(
      await canvas.findByRole("combobox", { name: "ประเภทเนื้อใหม่" }),
    );
    await userEvent.click(
      await canvas.findByRole("option", { name: "เนื้อปรุงสุก (CM)" }),
    );
    // A new kind of meat names its unit.
    await userEvent.type(
      await canvas.findByRole("combobox", { name: "หน่วยนับ ใหม่" }),
      "กก.",
    );
    await userEvent.click(
      await canvas.findByRole("button", { name: "บันทึก เนื้อปรุงสุกใหม่" }),
    );
    // The stage is fixed once saved: a popup asks first.
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await body.findByRole("button", { name: "ยืนยัน" }));
    await expect(
      await canvas.findByText("CM-0002", { exact: true }),
    ).toBeVisible();
  },
};

export const AddCookedProduct: Story = {
  ...RawCookedMeats,
  play: async ({ canvas, userEvent }) => {
    await openList(canvas, userEvent, "รายการสินค้า");
    await userEvent.click(
      await canvas.findByRole("button", { name: "เพิ่มสินค้า" }),
    );
  },
};

/** หน้า Settings ของร้าน (/owner/settings): ตัวเลขคำนวณ ช่องทางขาย (ชื่อและ GP %) ยอดเงินยกมา ข้อมูลเอกสาร
 *  หมวดจ่ายเงิน และรายชื่อผู้ขาย (UX-21: เจ้าของแก้ได้ที่นี่ ไม่ต้องเข้า Maintenance)
 *  ส่วนรายการกลางอื่นอยู่ที่ story「Product」
 *  ตาราง (ช่องทางขาย หมวดจ่ายเงิน ผู้ขาย ยอดเงินยกมา) แก้ในแถว: กดไอคอน「แก้ไข」ท้ายแถว
 *  ข้อความในแถวกลายเป็นช่องพิมพ์ แล้ว「✓ บันทึก」(หรือ Enter) /「✕ ยกเลิก」(หรือ Esc)
 *  แก้ได้ทีละแถว ค่าที่เว็บไม่รับ เช่น ชื่อว่างหรือ GP ติดลบ ขึ้นข้อความสีแดงใต้ปุ่มของแถวนั้น ·
 *  ข้อมูลเอกสาร (มีโลโก้) ยังแก้ทั้งส่วนด้วยปุ่ม「แก้ไข」บนหัวส่วน
 *  เพิ่มช่องทางขายแล้วบรรทัดล่างสุดมีช่องยอดขายของช่องทางนั้นเพิ่ม ·
 *  「รายการวัสดุบรรจุภัณฑ์」(หน้า Product): จำนวนวัสดุบรรจุภัณฑ์ กด「เปิดรายการ」เพื่อดูและแก้ใน popup
 *  (MaterialsDialog) ·
 *  「รายการสินทรัพย์」(หน้า Product): จำนวนสินทรัพย์ กด「เปิดรายการ」เพื่อดูและแก้ชื่อใน popup (SkuDialog) */
export const Default: Story = {
  play: async ({ canvas }) => {
    for (const name of [
      "น้ำหนัก ค่าขนส่ง และค่ารมใช้คำนวณต้นทุน",
      "ช่องทางขาย",
      "ยอดเงินยกมา",
      "ข้อมูลเอกสาร",
      "หมวดจ่ายเงิน",
      "รายชื่อผู้ขาย",
    ]) {
      await expect(await canvas.findByRole("region", { name })).toBeVisible();
    }
    await expect(
      canvas.queryByRole("region", { name: "รายการสินค้า" }),
    ).not.toBeInTheDocument();
  },
};

/** หน้า Product (/owner/product): รายการกลางของทั้งแอป
 *  รายการเนื้อ (คอลัมน์รหัส RM-0001) รายการสินค้า รายการวัตถุดิบ (2 รายการ) และรายการวัสดุบรรจุภัณฑ์ ·
 *  「รายการสินค้า」: แถวละสินค้า ชื่อ ส่วนประกอบในบรรทัดเดียวใต้ชื่อ ราคา และต้นทุนอื่น ·
 *  ไอคอน「แก้ไข」ท้ายแถวเปิด popup (ชื่อ หน่วยนับ ราคาแยกช่องทาง ส่วนประกอบ และหยุดขาย) · ยังไม่เคยตั้งจะมี「กล่องมาตรฐาน」รายการเดียว「ยังไม่ตั้งส่วนประกอบ」
 *  ราคาและต้นทุนอื่นมาจากค่าเดิม (350 / 25 บาท) · บรรทัดล่างสุดคือช่องของฟอร์มยอดขาย:
 *  สินค้าละช่อง */
export const Product: Story = {
  args: { catalogue: true },
  play: async ({ canvas }) => {
    for (const name of [
      "รายการเนื้อ",
      "รายการสินค้า",
      "รายการวัตถุดิบ",
      "รายการวัสดุบรรจุภัณฑ์",
      "รายการสินทรัพย์",
      "รายชื่อผู้ขาย",
      "หมวดจ่ายเงิน",
    ]) {
      await expect(await canvas.findByRole("region", { name })).toBeVisible();
    }
    for (const name of [
      "น้ำหนัก ค่าขนส่ง และค่ารมใช้คำนวณต้นทุน",
      "ช่องทางขาย",
    ])
      await expect(
        canvas.queryByRole("region", { name }),
      ).not.toBeInTheDocument();
    await expect(
      canvas.queryByRole("region", { name: "ข้อมูลเอกสาร" }),
    ).not.toBeInTheDocument();
  },
};
export const ProductDark: Story = { ...Product, globals: { theme: "dark" } };
export const ProductPhone: Story = { ...Product, ...phone };

/** 「รายการเนื้อ」มีสองชนิด: เนื้อ (RM-0001) และวากิว · ใบพาย (RM-0002) · ฟอร์ม PO เนื้อ, PO รมควัน
 *  และรับเนื้อเข้าสาขามีช่อง「ชนิดเนื้อ」 ใบสต๊อกหน้า Stock ของสาขามีแถวละชนิด และส่วนประกอบของ
 *  สินค้าเลือกเนื้อแต่ละชนิดเป็นกรัมได้ */
export const MeatTypes: Story = {
  args: { catalogue: true },
  parameters: {
    db: mutate(
      sampleDb,
      accountById("owner")!,
      "config",
      {
        meatTypes: JSON.stringify([
          { id: "meat", name: "เนื้อ", unit: "กก." },
          { id: "meat-wagyu", name: "วากิว · ใบพาย", unit: "กก." },
        ]),
      },
      "",
      today(),
    ),
  },
};

/** สาขาเพิ่มรายการในใบสต๊อกของตัวเอง (ถุงซิปล็อก · ห่อ): นับรวมใน「รายการวัสดุบรรจุภัณฑ์」และอยู่ใน
 *  popup พร้อมรหัสและหน่วยนับ */
export const BranchAddedMaterial: Story = {
  args: { catalogue: true },
  parameters: {
    db: mutate(
      sampleDb,
      accountById("saladaeng")!,
      "stockItem",
      { id: "", name: "ถุงซิปล็อก", unit: "ห่อ" },
      "",
      today(),
    ),
  },
};

/** กด「เปิดรายการ」ของ「รายการวัสดุบรรจุภัณฑ์」: popup มีช่องค้นหา ปุ่ม「เพิ่มวัสดุบรรจุภัณฑ์」แถวละช่องชื่อและช่อง
 *  「หน่วยนับ」แสดงทีละ 10 แถว */
export const EditMaterials: Story = {
  args: { catalogue: true },
  play: async ({ canvas, userEvent }) =>
    userEvent.click(
      within(
        await canvas.findByRole("region", { name: "รายการวัสดุบรรจุภัณฑ์" }),
      ).getByRole("button", { name: "เปิดรายการ" }),
    ),
};

/** กด「เปิดรายการ」ของ「รายการวัตถุดิบ」: popup แบบเดียวกับรายการวัสดุบรรจุภัณฑ์ คอลัมน์「รหัส」
 *  (ING-0001 ข้าวเหนียวดิบ · กก., ING-0002 น้ำพริก · หลอด) ปุ่ม「เพิ่มวัตถุดิบ」 */
export const EditIngredients: Story = {
  args: { catalogue: true },
  play: async ({ canvas, userEvent }) =>
    userEvent.click(
      within(
        await canvas.findByRole("region", { name: "รายการวัตถุดิบ" }),
      ).getByRole("button", { name: "เปิดรายการ" }),
    ),
};

/** Settings ของโปรเจกต์ มีสินค้าสองรายการ: กล่องมาตรฐาน (เนื้อ 120 กรัม · น้ำพริก 1 หลอด ·
 *  กล่องบรรจุ 1 · ซองเนื้อ 2) และน้ำพริกหลอด (หน่วยนับ「หลอด」 น้ำพริก 1 หลอด ราคา 30
 *  ต้นทุนอื่น 12 ต่อหลอด) ·
 *  ฟอร์มยอดขายมีช่อง「น้ำพริกหลอด」เพิ่ม */
export const Products: Story = {
  args: { catalogue: true },
  parameters: {
    db: mutate(
      sampleDb,
      accountById("owner")!,
      "config",
      {
        products: JSON.stringify([
          {
            id: "box",
            name: "กล่องมาตรฐาน",
            items: [
              { id: "meat", qty: "120" },
              { id: "ing-chili", qty: "1" },
              { id: "m1", qty: "1" },
              { id: "m2", qty: "2" },
            ],
          },
          {
            id: "p1",
            name: "น้ำพริกหลอด",
            unit: "หลอด",
            items: [{ id: "ing-chili", qty: "1" }],
          },
        ]),
        productMoney: JSON.stringify([
          { id: "box", price: "350", cost: "25" },
          { id: "p1", price: "30", cost: "12" },
        ]),
      },
      "",
      today(),
    ),
  },
};

/** 「รายชื่อผู้ขาย」มีสามราย: Foodiva, สยามมีท (ที่อยู่สองบรรทัด) และ
 *  ฟาร์มเนื้อเหนือ (ยังไม่ใส่ผู้รับออเดอร์และที่อยู่: ขึ้น「—」) · ฟอร์ม PO เนื้อเลือกผู้ขายจากรายชื่อนี้ */
export const Suppliers: Story = {
  args: { catalogue: true },
  parameters: {
    db: mutate(
      sampleDb,
      accountById("owner")!,
      "config",
      {
        suppliers: JSON.stringify([
          {
            id: "foodiva",
            name: "Foodiva",
            contact: "คุณสมชาย",
            address: "88 ถนนพระราม 3 กรุงเทพฯ",
          },
          {
            id: "sup-siam",
            name: "สยามมีท",
            contact: "คุณวิภา",
            address: "12/3 หมู่ 4 ถนนบางนา-ตราด\nบางพลี สมุทรปราการ 10540",
          },
          {
            id: "sup-north",
            name: "ฟาร์มเนื้อเหนือ",
            contact: "",
            address: "",
          },
        ]),
      },
      "",
      today(),
    ),
  },
};

/** กด「แก้ไข สยามมีท」: แถวนั้นมีช่องชื่อ ผู้รับออเดอร์ และที่อยู่ (หลายบรรทัด) และปุ่ม
 *  「✓ บันทึก」/「✕ ยกเลิก」 แทนปุ่มเลื่อนและ「ลบ」 · ปุ่มของแถวอื่นกดไม่ได้จนกว่าจะบันทึกหรือยกเลิก */
export const EditSuppliers: Story = {
  ...Suppliers,
  play: async ({ canvas, userEvent }) => {
    await openList(canvas, userEvent, "รายชื่อผู้ขาย");
    await userEvent.click(
      await canvas.findByRole("button", { name: "แก้ไข สยามมีท" }),
    );
  },
};

/** แก้ชื่อผู้ขายเป็นช่องว่างแล้ว「✓ บันทึก」: ข้อความสีแดงของเว็บขึ้นใต้ปุ่มของแถวนั้น
 *  แถวยังเปิดอยู่ ค่าที่พิมพ์ยังอยู่ */
export const RefusedSupplier: Story = {
  ...Suppliers,
  play: async ({ canvas, userEvent }) => {
    await openList(canvas, userEvent, "รายชื่อผู้ขาย");
    await userEvent.click(
      await canvas.findByRole("button", { name: "แก้ไข สยามมีท" }),
    );
    await userEvent.clear(
      await canvas.findByRole("textbox", { name: "ผู้ขาย สยามมีท" }),
    );
    await userEvent.click(
      await canvas.findByRole("button", { name: "บันทึก สยามมีท" }),
    );
  },
};

/** กด「เพิ่มผู้ขาย」: แถวว่างใหม่ท้ายตาราง พร้อม「✓ บันทึก」/「✕ ยกเลิก」 ยังไม่บันทึกจนกด ✓ */
export const AddSupplier: Story = {
  ...Suppliers,
  play: async ({ canvas, userEvent }) => {
    await openList(canvas, userEvent, "รายชื่อผู้ขาย");
    await userEvent.click(
      await canvas.findByRole("button", { name: "เพิ่มผู้ขาย" }),
    );
  },
};

/** 「ค่าใช้จ่ายคงที่ต่อเดือน」มีสามรายการ: ค่าเช่าของแต่ละสาขา และเงินเดือนส่วนกลาง
 *  (ไม่แบ่งให้สาขา) · ยอดขึ้นเป็นเงินบาท ไม่มีเครื่องหมาย + */
export const FixedCosts: Story = {
  parameters: {
    db: mutate(
      sampleDb,
      accountById("owner")!,
      "config",
      {
        fixedCosts: JSON.stringify([
          {
            id: "fc-1",
            name: "ค่าเช่าศาลาแดง",
            amount: "25000",
            branch: "ศาลาแดง",
          },
          {
            id: "fc-2",
            name: "ค่าเช่ามีนบุรี",
            amount: "18000",
            branch: "มีนบุรี",
          },
          { id: "fc-3", name: "เงินเดือนออฟฟิศ", amount: "45000", branch: "" },
        ]),
      },
      "",
      today(),
    ),
  },
  play: async ({ canvas, userEvent }) => {
    await openList(canvas, userEvent, "ค่าใช้จ่ายคงที่ต่อเดือน");
    await expect(await canvas.findByText("45,000.00")).toBeInTheDocument();
  },
};

/** กด「เพิ่มรายการ」: แถวว่างใหม่ เลือกได้ว่าเป็นของสาขาไหนหรือส่วนกลาง (ตั้งต้นเป็นส่วนกลาง) */
export const AddFixedCost: Story = {
  ...FixedCosts,
  play: async ({ canvas, userEvent }) => {
    await openList(canvas, userEvent, "ค่าใช้จ่ายคงที่ต่อเดือน");
    await userEvent.click(
      await canvas.findByRole("button", { name: "เพิ่มรายการ" }),
    );
  },
};

const channelKey = "sales.grab";
/** Products แล้วเพิ่มช่องทางขาย Grab · กล่องมาตรฐานตั้งราคา Grab 380 (ราคาขาย 350) ·
 *  น้ำพริกหลอด「หยุดขาย」: มีป้ายข้างชื่อ และไม่มีช่องในฟอร์มยอดขาย (บรรทัดล่างสุด) ·
 *  SKU-0001 / SKU-0002 อยู่ข้างชื่อ · คอลัมน์ราคาบอกเฉพาะช่องทางที่ราคาต่างจากราคาขาย */
export const StoppedAndChannelPrices: Story = {
  args: { catalogue: true },
  parameters: {
    db: mutate(
      Products.parameters!.db,
      accountById("owner")!,
      "config",
      {
        salesChannels: JSON.stringify([
          { key: "lineMan", name: "LINE MAN", gp: "10" },
          { key: channelKey, name: "Grab", gp: "30" },
        ]),
        products: JSON.stringify([
          {
            id: "box",
            name: "กล่องมาตรฐาน",
            items: [
              { id: "meat", qty: "120" },
              { id: "ing-chili", qty: "1" },
            ],
          },
          {
            id: "p1",
            name: "น้ำพริกหลอด",
            unit: "หลอด",
            off: true,
            items: [{ id: "ing-chili", qty: "1" }],
          },
        ]),
        productMoney: JSON.stringify([
          {
            id: "box",
            price: "350",
            cost: "25",
            prices: { lineMan: "350", [channelKey]: "380" },
          },
          { id: "p1", price: "30", cost: "12" },
        ]),
      },
      "",
      today(),
    ),
  },
};

/** popup ของสินค้าที่มีรหัส: บรรทัด「SKU-0001」(แก้ไม่ได้) และ「ราคาขายแยกตามช่องทางขาย」
 *  ช่องละช่องทาง ช่องที่เว้นว่างขึ้นราคาขายเป็นตัวจาง */
export const EditChannelPrices: Story = {
  ...StoppedAndChannelPrices,
  play: async ({ canvas, userEvent }) => {
    await openList(canvas, userEvent, "รายการสินค้า");
    await userEvent.click(
      await canvas.findByRole("button", { name: "แก้ไข กล่องมาตรฐาน" }),
    );
  },
};

/** popup ของสินค้าที่หยุดขาย:「หยุดขาย」ติ๊กอยู่ เอาออกแล้วบันทึกเพื่อกลับมาขาย ·
 *  กด「ลบสินค้า」ข้อความยืนยันบอกว่าสินค้าจะหายจากรายการและฟอร์มใหม่ แต่ยอดที่เคยจดยังนับ */
export const EditStoppedProduct: Story = {
  ...StoppedAndChannelPrices,
  play: async ({ canvas, userEvent }) => {
    await openList(canvas, userEvent, "รายการสินค้า");
    await userEvent.click(
      await canvas.findByRole("button", { name: "แก้ไข น้ำพริกหลอด" }),
    );
  },
};

/** ทุกแถวที่ลบได้มีปุ่ม「แก้ไข」ปุ่มเลื่อนขึ้น / ลง และ「ลบ」ท้ายแถว ·
 *  วากิว · ใบพาย และน้ำพริกหลอดถูกลบแล้ว: ไม่อยู่ในรายการ และไม่มีช่องในฟอร์มยอดขาย
 *  (บรรทัดล่างสุด) แต่ยังอยู่ใน config จึงนับยอดที่เคยจดตามเดิม */
export const RemovedRows: Story = {
  args: { catalogue: true },
  parameters: {
    db: mutate(
      mutate(
        MeatTypes.parameters!.db,
        accountById("owner")!,
        "config",
        {
          meatTypes: JSON.stringify([
            { id: "meat", name: "เนื้อ", unit: "กก." },
            {
              id: "meat-wagyu",
              name: "วากิว · ใบพาย",
              unit: "กก.",
              removed: "1",
            },
            { id: "meat-kobe", name: "โกเบ · สันใน", unit: "กก." },
          ]),
        },
        "",
        today(),
      ),
      accountById("owner")!,
      "config",
      {
        products: JSON.stringify([
          ...JSON.parse(Products.parameters!.db.config.products).slice(0, 1),
          {
            ...JSON.parse(Products.parameters!.db.config.products)[1],
            removed: true,
          },
          { id: "p2", name: "ข้าวเหนียวกล่อง", items: [] },
        ]),
      },
      "",
      today(),
    ),
  },
};

/** กด「ลบ」ของสินค้า: popup กลางจอถามก่อนหนึ่งครั้ง「ลบ「ข้าวเหนียวกล่อง」? จะหายจากรายการและ
 *  ฟอร์มใหม่ ส่วนยอดที่เคยจดยังนับตามเดิม」พร้อม「ยกเลิก」/「ยืนยัน」 (`ConfirmDialog`) */
export const ConfirmRemove: Story = {
  ...RemovedRows,
  play: async ({ canvas, userEvent }) => {
    await openList(canvas, userEvent, "รายการสินค้า");
    await userEvent.click(
      await canvas.findByRole("button", { name: "ลบ ข้าวเหนียวกล่อง" }),
    );
  },
};

/** 「รายการเนื้อ」กด「แสดงรายการที่ลบ (1)」: วากิว · ใบพาย กลับมาพร้อมป้าย「ลบแล้ว」
 *  「กู้คืน」และ「ลบถาวร」 · แถวที่ยังมีบันทึกใช้อยู่ (เช่นสินค้าที่มียอดขาย) ปุ่ม「ลบถาวร」กดไม่ได้
 *  ชี้ค้างดูเหตุผล */
export const ShowRemovedRows: Story = {
  ...RemovedRows,
  play: async ({ canvas, userEvent }) => {
    await openList(canvas, userEvent, "รายการเนื้อ");
    await userEvent.click(
      await canvas.findByRole("button", { name: /แสดงรายการที่ลบ/ }),
    );
  },
};

/** กด「ลบถาวร」ของวากิว · ใบพาย: popup ถามยืนยัน「รายการนี้จะหายจากรายการไปเลย กู้คืนไม่ได้อีก」
 *  พร้อม「ยกเลิก」/「ยืนยัน」 · ยืนยันแล้วแถวหาย รหัสของแถวว่างให้ชนิดถัดไปใช้ */
export const ConfirmPurge: Story = {
  ...RemovedRows,
  play: async (context) => {
    await ShowRemovedRows.play!(context);
    await context.userEvent.click(
      await context.canvas.findByRole("button", {
        name: "ลบถาวร วากิว · ใบพาย",
      }),
    );
  },
};

/** แก้ชื่อ โกเบ · สันใน เป็น「วากิว · ใบพาย」(ชื่อของแถวที่ลบไว้): ใต้ปุ่มของแถวขึ้น
 *  「มีรายการนี้อยู่แล้ว (ลบไว้ กู้คืนได้)」ทันที ✓ ไม่บันทึก · ชื่อของแถวที่ยังอยู่:
 *  「มีรายการนี้อยู่แล้ว」 */
export const DuplicateName: Story = {
  ...RemovedRows,
  play: async ({ canvas, userEvent }) => {
    await openList(canvas, userEvent, "รายการเนื้อ");
    await userEvent.click(
      await canvas.findByRole("button", { name: "แก้ไข โกเบ · สันใน" }),
    );
    const input = await canvas.findByDisplayValue("โกเบ · สันใน");
    await userEvent.clear(input);
    await userEvent.type(input, "วากิว · ใบพาย");
  },
};

/** จอ 390px: popup ราคาแยกช่องทาง */
export const PhoneEditChannelPrices: Story = {
  ...EditChannelPrices,
  globals: phone.globals,
  parameters: {
    ...phone.parameters,
    ...StoppedAndChannelPrices.parameters,
  },
};

/** กดดินสอท้ายแถวสินค้า: popup แก้ชื่อ ราคา ต้นทุนอื่น และส่วนประกอบ (แถวละรายการ จำนวนพร้อมหน่วย ปุ่ม「ลบ」)
 *  dropdown「เพิ่มส่วนประกอบ」มีเฉพาะรายการที่ยังไม่อยู่ในสินค้า · พิมพ์ตัวอักษรหรือเลขติดลบแล้วกด
 *  「บันทึก」ขึ้นข้อความสีแดงเหนือปุ่ม */
export const EditProduct: Story = {
  ...Products,
  play: async ({ canvas, userEvent }) => {
    await openList(canvas, userEvent, "รายการสินค้า");
    await userEvent.click(
      await canvas.findByRole("button", { name: "แก้ไข กล่องมาตรฐาน" }),
    );
  },
};

/** กดชื่อสินค้าที่เพิ่มเอง: มีปุ่ม「ลบสินค้า」 · หน่วยนับที่พิมพ์ไว้「หลอด」อยู่ในช่อง และป้าย
 *  「ราคาขายต่อหลอด」「ต้นทุนอื่นต่อหลอด」「ส่วนประกอบต่อ 1 หลอด」ใช้หน่วยนั้น */
export const EditAddedProduct: Story = {
  ...Products,
  play: async ({ canvas, userEvent }) => {
    await openList(canvas, userEvent, "รายการสินค้า");
    await userEvent.click(
      await canvas.findByRole("button", { name: "แก้ไข น้ำพริกหลอด" }),
    );
  },
};

/** กด「เพิ่มสินค้า」: popup ว่าง ยังไม่มีส่วนประกอบ */
export const AddProduct: Story = {
  args: { catalogue: true },
  play: async ({ canvas, userEvent }) => {
    await openList(canvas, userEvent, "รายการสินค้า");
    await userEvent.click(
      await canvas.findByRole("button", { name: "เพิ่มสินค้า" }),
    );
  },
};

/** จอ 390px มีสินค้าสองรายการ */
export const PhoneProducts: Story = {
  ...Products,
  parameters: { ...phone.parameters, ...Products.parameters },
};

/** เปิดรายการเนื้อแล้วแสดงแถวที่ลบไว้ พร้อมปุ่มกู้คืนและลบถาวร */
export const ShowRemoved: Story = { ...ShowRemovedRows };
const opening = {
  db: mutate(
    sampleDb,
    accountById("owner")!,
    "config",
    {
      cashOpeningBalances: JSON.stringify([
        {
          id: "opening-company",
          date: `${today().slice(0, 7)}-01`,
          amount: "250000",
          purpose: "company",
          project: "",
          note: "เงินในบัญชีบริษัทก่อนเริ่มจด",
        },
      ]),
    },
    "",
    today(),
  ),
};
/** 「ยอดเงินยกมา」(หน้า Settings ของร้าน): แถวบริษัท 250,000.00 บาท วันที่ 1 ของเดือนนี้
 *  และแถว Nerdnuea x LINE MAN ที่ยังไม่ตั้ง (「—」) */
export const CashOpening: Story = { parameters: opening };

/** กด「แก้ไข」ของแถว Nerdnuea x LINE MAN: ช่องวันที่ ยอดเงิน และหมายเหตุในแถว ·
 *  ใส่ยอดเงินแต่ไม่ใส่วันที่แล้ว「✓ บันทึก」ขึ้นข้อความสีแดง「ยอดเงินยกมา: ใส่ทั้งวันที่และยอดเงิน」
 *  ใต้ปุ่ม · ล้างทั้งแถวแล้วบันทึกเพื่อไม่ตั้งยอด */
export const EditCashOpening: Story = {
  parameters: opening,
  play: async ({ canvas, userEvent }) => {
    const rows = within(
      await canvas.findByRole("region", { name: "ยอดเงินยกมา" }),
    ).getAllByRole("button", { name: /^แก้ไข/ });
    await userEvent.click(rows[rows.length - 1]);
  },
};

/** กด「แก้ไข」ของสินค้า: ชื่อ ราคา และต้นทุนอื่นเป็นช่องพิมพ์ในแถว */
export const EditProductRow: Story = {
  ...Products,
  play: async ({ canvas, userEvent }) => {
    await openList(canvas, userEvent, "รายการสินค้า");
    await userEvent.click(
      await canvas.findByRole("button", { name: "แก้ไข กล่องมาตรฐาน" }),
    );
  },
};

/** กด「เปิดรายการ」ของ「รายการสินทรัพย์」: popup ค้นหาและแก้ชื่อ */
export const OpenSkus: Story = {
  args: { catalogue: true },
  play: async ({ canvas, userEvent }) =>
    userEvent.click(
      within(
        await canvas.findByRole("region", { name: "รายการสินทรัพย์" }),
      ).getByRole("button", { name: "เปิดรายการ" }),
    ),
};

/** จอ 390px */
export const Phone: Story = { ...phone };

/** จอ 1920px: ส่วนต่าง ๆ เรียงสองคอลัมน์ */
export const Wide: Story = { ...wide };

/** More than three rows in every list; long names stay inside their preview. */
export const DenseCompany: Story = {
  parameters: { db: denseSettingsDb(today()) },
};
export const DenseProduct: Story = {
  ...DenseCompany,
  args: { catalogue: true },
};
export const PhoneDenseProduct: Story = {
  ...DenseProduct,
  globals: phone.globals,
  parameters: { ...phone.parameters, ...DenseProduct.parameters },
};
export const DarkDenseProduct: Story = {
  ...DenseProduct,
  globals: { theme: "dark" },
};
export const DarkDenseCompany: Story = {
  ...DenseCompany,
  globals: { theme: "dark" },
};

/** Preview stays at three rows; the modal holds all rows and discards an unsaved edit. */
export const BoundedPreview: Story = {
  ...DenseProduct,
  play: async ({ canvas, userEvent }) => {
    const card = within(
      await canvas.findByRole("region", { name: "รายชื่อผู้ขาย" }),
    );
    await expect(card.getAllByRole("listitem")).toHaveLength(3);
    await expect(
      getComputedStyle(card.getAllByRole("listitem")[0]).webkitLineClamp,
    ).toBe("2");
    await expect(card.getByText(/ทั้งหมด 7 รายการ/)).toBeVisible();
    await expect(card.getByText(/อีก 4 รายการ/)).toBeVisible();
    await expect(
      card.queryByText("ผู้ขายรายการทดสอบ 6"),
    ).not.toBeInTheDocument();
    await openList(canvas, userEvent, "รายชื่อผู้ขาย");
    let dialog = within(
      await canvas.findByRole("dialog", { name: "รายชื่อผู้ขาย" }),
    );
    await expect(dialog.getAllByRole("row")).toHaveLength(8);
    await expect(
      dialog.getByText("ผู้ขายรายการทดสอบ 6", { exact: true }),
    ).toBeVisible();
    await userEvent.click(
      dialog.getByRole("button", { name: "แก้ไข Foodiva" }),
    );
    await userEvent.clear(
      dialog.getByRole("textbox", { name: "ผู้ขาย Foodiva" }),
    );
    await userEvent.type(
      dialog.getByRole("textbox", { name: "ผู้ขาย Foodiva" }),
      "ยังไม่บันทึก",
    );
    await userEvent.click(dialog.getByRole("button", { name: /^ปิด$/ }));
    await expect(canvas.queryByRole("dialog")).not.toBeInTheDocument();
    await openList(canvas, userEvent, "รายชื่อผู้ขาย");
    dialog = within(
      await canvas.findByRole("dialog", { name: "รายชื่อผู้ขาย" }),
    );
    await expect(dialog.queryByRole("textbox")).not.toBeInTheDocument();
    await expect(dialog.getByText("Foodiva", { exact: true })).toBeVisible();
  },
};
export const PhoneBoundedPreview: Story = {
  ...BoundedPreview,
  globals: phone.globals,
  parameters: { ...phone.parameters, ...BoundedPreview.parameters },
};

/** 「ข้อมูลเอกสาร」 with the address in parts (2026-12-11): the card reads it as one line with
 *  its prefixes (แขวง / เขต in Bangkok); 「แก้ไข」 opens a field per part. */
export const EditDocumentInfo: Story = {
  parameters: {
    db: mutate(
      sampleDb,
      { role: "owner" },
      "config",
      {
        companyAddress: JSON.stringify({
          house: "295/87",
          moo: "5",
          soi: "รามอินทรา 119/1",
          subdistrict: "มีนบุรี",
          district: "มีนบุรี",
          province: "กรุงเทพมหานคร",
          postcode: "10510",
        }),
      },
      "",
      today(),
    ),
  },
  play: async ({ canvas, userEvent }) => {
    const card = await canvas.findByRole("region", { name: "ข้อมูลเอกสาร" });
    await expect(card.textContent).toContain(
      "295/87 หมู่ 5 ซอยรามอินทรา 119/1 แขวงมีนบุรี เขตมีนบุรี กรุงเทพมหานคร 10510",
    );
    await userEvent.click(within(card).getByRole("button", { name: "แก้ไข" }));
    await expect(within(card).getByLabelText("แขวง / ตำบล")).toHaveValue(
      "มีนบุรี",
    );
  },
};

/** T15: the seed, then LINE MAN's GP 10% → 30% from 11 days ago → 25% from tomorrow, and the
 *  standard box's recipe (กล่องบรรจุ 1 → 2) and other cost (20 → 25 บาท) the same way. */
const dayFrom = (days: number) =>
  new Date(Date.parse(today()) + days * 86400000).toISOString().slice(0, 10);
const saveConfig = (db: Database, input: Values) =>
  mutate(db, accountById("owner")!, "config", input, "", today());
const lineMan = (gp: string) =>
  JSON.stringify([{ key: "lineMan", name: "LINE MAN", gp }]);
const boxWith = (db: Database, qty: string, cost: string) =>
  productInput(db, {
    ...productDrafts(db).find((p) => p.id === "box")!,
    price: "350",
    cost,
    items: [{ id: "m1", qty }],
  });
const versionedDb = [
  (db: Database) =>
    saveConfig(db, {
      salesChannels: lineMan("30"),
      effectiveFrom: dayFrom(-11),
    }),
  (db: Database) =>
    saveConfig(db, { salesChannels: lineMan("25"), effectiveFrom: dayFrom(1) }),
  (db: Database) =>
    saveConfig(db, { ...boxWith(db, "1", "20"), effectiveFrom: dayFrom(-11) }),
  (db: Database) =>
    saveConfig(db, { ...boxWith(db, "2", "25"), effectiveFrom: dayFrom(1) }),
].reduce((db, step) => step(db), structuredClone(seed) as Database);

/** T15: 「ช่องทางขาย」 ใต้ชื่อ LINE MAN บอก GP ตามวันที่: 「GP 10% ตั้งแต่แรก · 30% ตั้งแต่ <11 วันก่อน> ·
 *  25% ตั้งแต่ <พรุ่งนี้> (ตั้งไว้ล่วงหน้า)」 · ช่อง GP % ของแถวคือค่าที่มีผลวันนี้ (30) */
export const GpVersions: Story = {
  parameters: { db: versionedDb },
  play: async ({ canvas, userEvent }) => {
    await openList(canvas, userEvent, "ช่องทางขาย");
    await expect(await canvas.findByText(/ตั้งไว้ล่วงหน้า/)).toBeVisible();
  },
};

/** T15 / UX-20: แก้ GP ของ LINE MAN เป็น 20: ใต้ตารางขึ้น「มีผลตั้งแต่」 (ตั้งต้นวันนี้ เลือกวันหลังได้) ·
 *  เลือกเมื่อวาน: คำเตือน「รายการขายตั้งแต่วันนั้นจะคิด GP ใหม่」 · ✓ บันทึก: popup บอกวันที่มีผล
 *  และหน้าที่ได้รับผลก่อนยืนยัน */
export const ChangeGp: Story = {
  ...GpVersions,
  play: async ({ canvas, canvasElement, userEvent }) => {
    await openList(canvas, userEvent, "ช่องทางขาย");
    await userEvent.click(
      await canvas.findByRole("button", { name: "แก้ไข LINE MAN" }),
    );
    const gp = await canvas.findByRole("textbox", { name: "GP % LINE MAN" });
    await userEvent.clear(gp);
    await userEvent.type(gp, "20");
    await userEvent.click(
      await canvas.findByRole("button", { name: /^มีผลตั้งแต่/ }),
    );
    const body = within(canvasElement.ownerDocument.body);
    // Yesterday (on the 1st it is in the month before, off the calendar shown).
    await userEvent.click(
      await body.findByRole("button", {
        name: new Intl.DateTimeFormat("th-TH", { dateStyle: "full" }).format(
          new Date(`${dayFrom(-1)}T00:00:00`),
        ),
      }),
    );
    await expect(
      await canvas.findByText("รายการขายตั้งแต่วันนั้นจะคิด GP ใหม่"),
    ).toBeVisible();
    await userEvent.click(
      canvas.getByRole("button", { name: "บันทึก LINE MAN" }),
    );
    await expect(
      await body.findByRole("dialog", { name: "เปลี่ยน GP" }),
    ).toBeVisible();
  },
};

/** T15: 「รายการสินค้า」 แก้ไข กล่องมาตรฐาน: ใต้หัวส่วนประกอบบอกสูตรตามวันที่ ใต้ราคาบอกต้นทุนอื่นตามวันที่
 *  (25 บาท ตั้งไว้ล่วงหน้า) · popup แสดงค่าที่มีผลวันนี้ (กล่องบรรจุ 1, ต้นทุนอื่น 20) ·
 *  แก้จำนวนกล่องบรรจุเป็น 3: ขึ้น「มีผลตั้งแต่」 · 「บันทึก」 ถามยืนยันวันที่มีผลก่อน */
export const ProductVersions: Story = {
  args: { catalogue: true },
  parameters: { db: versionedDb },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await openList(canvas, userEvent, "รายการสินค้า");
    await userEvent.click(
      await canvas.findByRole("button", { name: "แก้ไข กล่องมาตรฐาน" }),
    );
    const qty = await canvas.findByRole("textbox", {
      name: "จำนวน กล่องบรรจุ",
    });
    await expect(qty).toHaveValue("1");
    await userEvent.clear(qty);
    await userEvent.type(qty, "3");
    await expect(
      await canvas.findByRole("button", { name: /^มีผลตั้งแต่/ }),
    ).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "บันทึก" }));
    await expect(
      await within(canvasElement.ownerDocument.body).findByRole("dialog", {
        name: "ยืนยันวันที่มีผล",
      }),
    ).toBeVisible();
  },
};
