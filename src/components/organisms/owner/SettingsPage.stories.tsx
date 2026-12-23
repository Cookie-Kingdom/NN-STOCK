import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { denseSettingsDb, rawCookedDb } from "../../../../.storybook/fixtures";
import { expect, within } from "storybook/test";
import { Caption } from "@/components/atoms/Text";
import {
  WithWorkspace,
  dbFor,
  phone,
  wide,
  sampleDb,
} from "@/components/organisms/workspace/storyWorkspace";
import { accountById, type AccountId } from "@/lib/accounts";
import { fields } from "@/lib/forms";
import { today } from "@/lib/format";
import { mutate } from "@/lib/store";
import { SettingsPage } from "./SettingsPage";

/** The page, and under it what the sale form now asks for: a channel added above shows here. */
const Settings = ({
  project = false,
  account = "owner",
}: {
  project?: boolean;
  account?: AccountId;
}) => (
  <WithWorkspace account={account}>
    {(ws) => (
      <div className="flex flex-col gap-4">
        <SettingsPage ws={ws} project={project} />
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
  args: { project: true },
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

/** หน้า Settings ของร้าน (/owner/settings): ช่องทางขาย หมวดจ่ายเงิน และ
 *  ข้อมูลเอกสาร · ส่วนของโปรเจกต์อยู่ที่ story「Project」
 *  ตาราง (ช่องทางขาย หมวดจ่ายเงิน ผู้ขาย ยอดเงินยกมา) แก้ในแถว: กดไอคอน「แก้ไข」ท้ายแถว
 *  ข้อความในแถวกลายเป็นช่องพิมพ์ แล้ว「✓ บันทึก」(หรือ Enter) /「✕ ยกเลิก」(หรือ Esc)
 *  แก้ได้ทีละแถว ค่าที่เว็บไม่รับ เช่น ชื่อว่างหรือ GP ติดลบ ขึ้นข้อความสีแดงใต้ปุ่มของแถวนั้น ·
 *  ข้อมูลเอกสาร (มีโลโก้) ยังแก้ทั้งส่วนด้วยปุ่ม「แก้ไข」บนหัวส่วน
 *  เพิ่มช่องทางขายแล้วบรรทัดล่างสุดมีช่องยอดขายของช่องทางนั้นเพิ่ม ·
 *  「รายชื่อวัสดุ」(หน้า Settings ของโปรเจกต์): จำนวนวัสดุ กด「เปิดรายการ」เพื่อดูและแก้ใน popup
 *  (MaterialsDialog) */
export const Default: Story = {};

/** หน้า Settings ของโปรเจกต์ (/owner/nn-x-delivery/settings): ตัวเลขสำหรับคำนวณ
 *  รายการเนื้อ (คอลัมน์รหัส RM-0001) รายการสินค้า รายชื่อวัตถุดิบ (2 รายการ) และรายชื่อวัสดุ ·
 *  「รายการสินค้า」: แถวละสินค้า ชื่อ ส่วนประกอบในบรรทัดเดียวใต้ชื่อ ราคา และต้นทุนอื่น ·
 *  ไอคอน「แก้ไข」ท้ายแถวเปิด popup (ชื่อ หน่วยนับ ราคาแยกช่องทาง ส่วนประกอบ และหยุดขาย) · ยังไม่เคยตั้งจะมี「กล่องมาตรฐาน」รายการเดียว「ยังไม่ตั้งส่วนประกอบ」
 *  ราคาและต้นทุนอื่นมาจากค่าเดิม (350 / 25 บาท) · บรรทัดล่างสุดคือช่องของฟอร์มยอดขาย:
 *  สินค้าละช่อง */
export const Project: Story = { args: { project: true } };

/** 「รายการเนื้อ」มีสองชนิด: เนื้อ (RM-0001) และวากิว · ใบพาย (RM-0002) · ฟอร์ม PO เนื้อ, PO รมควัน
 *  และรับเนื้อเข้าสาขามีช่อง「ชนิดเนื้อ」 ใบสต๊อกหน้า Stock ของสาขามีแถวละชนิด และส่วนประกอบของ
 *  สินค้าเลือกเนื้อแต่ละชนิดเป็นกรัมได้ */
export const MeatTypes: Story = {
  args: { project: true },
  parameters: {
    db: mutate(
      sampleDb,
      accountById("owner")!,
      "config",
      {
        meatTypes: JSON.stringify([
          { id: "meat", name: "เนื้อ" },
          { id: "meat-wagyu", name: "วากิว · ใบพาย" },
        ]),
      },
      "",
      today(),
    ),
  },
};

/** สาขาเพิ่มรายการในใบสต๊อกของตัวเอง (ถุงซิปล็อก · ห่อ): นับรวมใน「รายชื่อวัสดุ」และอยู่ใน
 *  popup พร้อม SKU และหน่วยนับ */
export const BranchAddedMaterial: Story = {
  args: { project: true },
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

/** กด「เปิดรายการ」ของ「รายชื่อวัสดุ」: popup มีช่องค้นหา ปุ่ม「เพิ่มวัสดุ」แถวละช่องชื่อและช่อง
 *  「หน่วยนับ」แสดงทีละ 10 แถว */
export const EditMaterials: Story = {
  args: { project: true },
  play: async ({ canvas, userEvent }) =>
    userEvent.click(
      within(
        await canvas.findByRole("region", { name: "รายชื่อวัสดุ" }),
      ).getByRole("button", { name: "เปิดรายการ" }),
    ),
};

/** กด「เปิดรายการ」ของ「รายชื่อวัตถุดิบ」: popup แบบเดียวกับรายชื่อวัสดุ คอลัมน์「รหัส」
 *  (ING-0001 ข้าวเหนียวดิบ · กก., ING-0002 น้ำพริก · หลอด) ปุ่ม「เพิ่มวัตถุดิบ」 */
export const EditIngredients: Story = {
  args: { project: true },
  play: async ({ canvas, userEvent }) =>
    userEvent.click(
      within(
        await canvas.findByRole("region", { name: "รายชื่อวัตถุดิบ" }),
      ).getByRole("button", { name: "เปิดรายการ" }),
    ),
};

/** Settings ของโปรเจกต์ มีสินค้าสองรายการ: กล่องมาตรฐาน (เนื้อ 120 กรัม · น้ำพริก 1 หลอด ·
 *  กล่องบรรจุ 1 · ซองเนื้อ 2) และน้ำพริกหลอด (หน่วยนับ「หลอด」 น้ำพริก 1 หลอด ราคา 30
 *  ต้นทุนอื่น 12 ต่อหลอด) ·
 *  ฟอร์มยอดขายมีช่อง「น้ำพริกหลอด」เพิ่ม */
export const Products: Story = {
  args: { project: true },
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

/** 「ผู้ขาย / ผู้ให้บริการ」มีสี่ราย: Foodiva, สยามมีท (ที่อยู่สองบรรทัด),
 *  Chef House (รายการที่บันทึกก่อนมีรายนี้ ขึ้นให้เอง) และ ฟาร์มเนื้อเหนือ (ยังไม่ใส่ผู้รับออเดอร์และที่อยู่: ขึ้น「—」) · ฟอร์ม PO เนื้อและ PO รมควันเลือกจากรายชื่อนี้ */
export const Suppliers: Story = {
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
    await openList(canvas, userEvent, "ผู้ขาย / ผู้ให้บริการ");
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
    await openList(canvas, userEvent, "ผู้ขาย / ผู้ให้บริการ");
    await userEvent.click(
      await canvas.findByRole("button", { name: "แก้ไข สยามมีท" }),
    );
    await userEvent.clear(
      await canvas.findByRole("textbox", { name: "ชื่อ สยามมีท" }),
    );
    await userEvent.click(
      await canvas.findByRole("button", { name: "บันทึก สยามมีท" }),
    );
  },
};

/** กด「เพิ่มผู้ขาย / ผู้ให้บริการ」: แถวว่างใหม่ท้ายตาราง พร้อม「✓ บันทึก」/「✕ ยกเลิก」 ยังไม่บันทึกจนกด ✓ */
export const AddSupplier: Story = {
  ...Suppliers,
  play: async ({ canvas, userEvent }) => {
    await openList(canvas, userEvent, "ผู้ขาย / ผู้ให้บริการ");
    await userEvent.click(
      await canvas.findByRole("button", { name: "เพิ่มผู้ขาย / ผู้ให้บริการ" }),
    );
  },
};

const channelKey = "sales.grab";
/** Products แล้วเพิ่มช่องทางขาย Grab · กล่องมาตรฐานตั้งราคา Grab 380 (ราคาขาย 350) ·
 *  น้ำพริกหลอด「หยุดขาย」: มีป้ายข้างชื่อ และไม่มีช่องในฟอร์มยอดขาย (บรรทัดล่างสุด) ·
 *  รหัสสินค้า PRD-0001 / PRD-0002 อยู่ข้างชื่อ · คอลัมน์ราคาบอกเฉพาะช่องทางที่ราคาต่างจากราคาขาย */
export const StoppedAndChannelPrices: Story = {
  args: { project: true },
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

/** popup ของสินค้าที่มีรหัส: บรรทัด「รหัสสินค้า PRD-0001」(แก้ไม่ได้) และ「ราคาขายแยกตามช่องทางขาย」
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
  args: { project: true },
  parameters: {
    db: mutate(
      mutate(
        MeatTypes.parameters!.db,
        accountById("owner")!,
        "config",
        {
          meatTypes: JSON.stringify([
            { id: "meat", name: "เนื้อ" },
            { id: "meat-wagyu", name: "วากิว · ใบพาย", removed: "1" },
            { id: "meat-kobe", name: "โกเบ · สันใน" },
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
  args: { project: true },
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
 *  และแถว Nerdnuea x Delivery ที่ยังไม่ตั้ง (「—」) */
export const CashOpening: Story = { parameters: opening };

/** กด「แก้ไข」ของแถว Nerdnuea x Delivery: ช่องวันที่ ยอดเงิน และหมายเหตุในแถว ·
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

/** จอ 390px */
export const Phone: Story = { ...phone };

/** จอ 1920px: ส่วนต่าง ๆ เรียงสองคอลัมน์ */
export const Wide: Story = { ...wide };

/** More than three rows in every list; long names stay inside their preview. */
export const DenseCompany: Story = {
  parameters: { db: denseSettingsDb(today()) },
};
export const DenseProject: Story = {
  ...DenseCompany,
  args: { project: true },
};
export const PhoneDenseProject: Story = {
  ...DenseProject,
  globals: phone.globals,
  parameters: { ...phone.parameters, ...DenseProject.parameters },
};
export const DarkDenseProject: Story = {
  ...DenseProject,
  globals: { theme: "dark" },
};
export const DarkDenseCompany: Story = {
  ...DenseCompany,
  globals: { theme: "dark" },
};

/** Preview stays at three rows; the modal holds all rows and discards an unsaved edit. */
export const BoundedPreview: Story = {
  ...DenseCompany,
  play: async ({ canvas, userEvent }) => {
    const card = within(
      await canvas.findByRole("region", { name: "ผู้ขาย / ผู้ให้บริการ" }),
    );
    await expect(card.getAllByRole("listitem")).toHaveLength(3);
    await expect(
      getComputedStyle(card.getAllByRole("listitem")[0]).webkitLineClamp,
    ).toBe("2");
    await expect(card.getByText(/ทั้งหมด 8 รายการ/)).toBeVisible();
    await expect(card.getByText(/อีก 5 รายการ/)).toBeVisible();
    await expect(
      card.queryByText("ผู้ขายรายการทดสอบ 6"),
    ).not.toBeInTheDocument();
    await openList(canvas, userEvent, "ผู้ขาย / ผู้ให้บริการ");
    let dialog = within(
      await canvas.findByRole("dialog", { name: "ผู้ขาย / ผู้ให้บริการ" }),
    );
    await expect(dialog.getAllByRole("row")).toHaveLength(9);
    await expect(
      dialog.getByText("ผู้ขายรายการทดสอบ 6", { exact: true }),
    ).toBeVisible();
    await userEvent.click(
      dialog.getByRole("button", { name: "แก้ไข Foodiva" }),
    );
    await userEvent.clear(
      dialog.getByRole("textbox", { name: "ชื่อ Foodiva" }),
    );
    await userEvent.type(
      dialog.getByRole("textbox", { name: "ชื่อ Foodiva" }),
      "ยังไม่บันทึก",
    );
    await userEvent.click(dialog.getByRole("button", { name: /^ปิด$/ }));
    await expect(canvas.queryByRole("dialog")).not.toBeInTheDocument();
    await openList(canvas, userEvent, "ผู้ขาย / ผู้ให้บริการ");
    dialog = within(
      await canvas.findByRole("dialog", { name: "ผู้ขาย / ผู้ให้บริการ" }),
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

/** 「ข้อมูลเอกสาร」 with an address saved in parts (2026-12-11 to 12-16): the card reads it as
 *  one line with its prefixes (แขวง / เขต in Bangkok); 「แก้ไข」 opens it as that line in one box. */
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
    const line =
      "295/87 หมู่ 5 ซอยรามอินทรา 119/1 แขวงมีนบุรี เขตมีนบุรี กรุงเทพมหานคร 10510";
    const card = await canvas.findByRole("region", { name: "ข้อมูลเอกสาร" });
    await expect(card.textContent).toContain(line);
    await userEvent.click(within(card).getByRole("button", { name: "แก้ไข" }));
    await expect(
      within(card).getByRole("textbox", { name: "ที่อยู่" }),
    ).toHaveValue(line);
  },
};

/** Manager: เฉพาะรายชื่อวัตถุดิบและรายชื่อวัสดุ เปิดดูและเพิ่มได้ รายการเดิมไม่มีปุ่ม */
export const Manager: Story = {
  args: { project: true, account: "manager" },
  parameters: { db: dbFor("manager") },
  play: async ({ canvas, userEvent }) => {
    const open = canvas.getAllByRole("button", { name: "เปิดรายการ" });
    await expect(open).toHaveLength(2);
    await userEvent.click(open[1]);
    await canvas.findByRole("button", { name: "เพิ่มวัสดุ" });
    await expect(
      canvas.queryByRole("button", { name: /แก้ไข|ลบ|เลื่อน/ }),
    ).toBeNull();
  },
};
