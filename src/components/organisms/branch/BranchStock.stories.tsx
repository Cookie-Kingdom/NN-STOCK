import { directMeatDb, transferDb } from "../../../../.storybook/fixtures";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { Composer } from "@/components/organisms/workspace/Composer";
import {
  WithWorkspace,
  dbFor,
  phone,
  sampleDb,
} from "@/components/organisms/workspace/storyWorkspace";
import { accountById, type AccountId } from "@/lib/accounts";
import { today } from "@/lib/format";
import {
  adjustStock,
  materialList,
  mutate,
  seed,
  type Values,
} from "@/lib/store";
import { BranchMeatStock, BranchStock } from "./BranchStock";

/** The page and the composer, as the shell has them, and the toast a save sets. */
const Stock = ({
  account,
  page = "inventory",
}: {
  account: AccountId;
  /** Stock (เนื้อ ข้าวเหนียว น้ำพริก) or Inventory (วัสดุบรรจุภัณฑ์). */
  page?: "stock" | "inventory";
}) => (
  <WithWorkspace account={account}>
    {(ws) => (
      <>
        {page === "stock" ? (
          <BranchMeatStock ws={ws} />
        ) : (
          <BranchStock ws={ws} />
        )}
        <Composer ws={ws} />
        {ws.toast.message && (
          <p role="status" className="mt-3 text-body-sm text-success">
            {ws.toast.message}
          </p>
        )}
      </>
    )}
  </WithWorkspace>
);

/** The sample (stock sent in ten days ago, a sheet a day until yesterday) as ศาลาแดง receives
 *  it, after it saved today's two sheets with `meat` and `materials`. */
const savedDb = (meat: Values, materials: Values) =>
  dbFor(
    "saladaeng",
    Object.entries({ meat, materials }).reduce(
      (db, [sheet, values]) =>
        mutate(
          db,
          accountById("saladaeng")!,
          "daily",
          { sheet, ...values },
          "",
          today(),
        ),
      sampleDb,
    ),
  );
const saladaeng = { account: "saladaeng" } as const;
/** Today saved, each sheet with a waste and its reason. */
const saved = {
  args: saladaeng,
  parameters: {
    db: savedDb(
      {
        "used.meat": "3.3",
        "waste.meat": "0.3",
        "reason.meat": "เนื้อตกพื้น",
        "used.rice": "2",
        "used.chili": "4",
        reporter: "น้องฝน",
        note: "ปิดร้านเร็ว",
      },
      {
        "used.m1": "24",
        "used.m4": "14",
        "waste.m4": "4",
        "reason.m4": "ถุงเปียกน้ำ",
        "received.m6": "50",
        reporter: "น้องฝน",
      },
    ),
  },
};
/** Today saved with more used than the branch held. */
const negative = {
  args: saladaeng,
  parameters: {
    db: savedDb(
      { "used.meat": "999", reporter: "น้องฝน" },
      { "used.m1": "99999", reporter: "น้องฝน" },
    ),
  },
};
/** Today saved with no reporter, and a waste with no reason. */
const unsigned = {
  args: saladaeng,
  parameters: {
    db: savedDb(
      { "used.meat": "3", "used.chili": "6", "waste.chili": "2" },
      { "used.m1": "24", "waste.m1": "3" },
    ),
  },
};
/** The sample with two products (the box: เนื้อ 120 กรัม · น้ำพริก 1 หลอด · กล่องบรรจุ 1 ·
 *  ซองเนื้อ 2; น้ำพริกหลอด: 1 tube), as ศาลาแดง receives it, and a sale of 10 boxes and 3 tubes
 *  jotted today (the sample gives 2 boxes away today as well). */
const soldDb = dbFor(
  "saladaeng",
  mutate(
    mutate(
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
            items: [{ id: "ing-chili", qty: "1" }],
          },
        ]),
      },
      "",
      today(),
    ),
    accountById("saladaeng")!,
    "sale",
    { boxes: "10", "product.p1": "3", lineMan: "3500" },
    "",
    today(),
  ),
);
const sheetOf = async (canvasElement: HTMLElement) =>
  within(
    await within(canvasElement).findByRole("region", { name: "ใบสต๊อกรายวัน" }),
  );
const stock = { page: "stock" } as const;
/** Today saved, at 390px. */
const phoneSaved = {
  ...saved,
  ...phone,
  parameters: { ...saved.parameters, ...phone.parameters },
};
const unlock = async ({ canvasElement }: { canvasElement: HTMLElement }) =>
  userEvent.click(
    await within(canvasElement).findByRole("button", { name: "แก้ไขบันทึก" }),
  );

const meta = {
  title: "Organisms/Branch/BranchStock",
  component: Stock,
  // Composer dialogs opened by the stories must not stack on a Docs page.
  tags: ["!autodocs"],
  args: { account: "minburi" },
  argTypes: { account: { control: false }, page: { control: false } },
  parameters: { db: dbFor("minburi") },
} satisfies Meta<typeof Stock>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Inventory ของมีนบุรี วันนี้ยังไม่บันทึก: ป้าย「ยังไม่บันทึกวันนี้」·
 *  รายการสินค้าเป็นตาราง มีเส้นแบ่งคอลัมน์และเส้นแบ่งแถว หัวตาราง สินค้า · คงเหลือ (คิดให้ทันที)
 *  · ตัดจากยอดขาย (เว็บคิดให้) · รับเพิ่ม · ใช้ไป · Waste / ทิ้ง · ไม่มีบรรทัด「ยกมา」ใต้ชื่อ ·
 *  ปุ่ม「บันทึกการใช้วันนี้」อยู่หัวการ์ด · ช่องเปิดให้พิมพ์ ไม่มีปุ่ม「แก้ไขบันทึก」·
 *  พิมพ์แล้วป้ายเป็น「ยังไม่บันทึก」· กด「บันทึกการใช้วันนี้」บันทึกได้แม้เว้นว่าง ·
 *  ช่องค้นหาซ่อนแถว แต่บันทึกครบทุกรายการ */
export const TodayNotSaved: Story = {};

/** สาขาใหม่ ยังไม่มีอะไรเข้า: ใบสต๊อกรายวันขึ้นเลย ทุกแถวคงเหลือ 0 (ไม่มีการตั้งสต๊อกเริ่มต้น) */
export const NewBranch: Story = {
  parameters: { db: dbFor("minburi", seed) },
};

/** Inventory ของศาลาแดง บันทึกวันนี้แล้ว จึงเปิดมาล็อก: ป้าย「บันทึกวันนี้แล้ว」ตัวเลข ผู้บันทึก
 *  และหมายเหตุเป็นข้อความ พิมพ์ไม่ได้ · ปุ่มที่หัวการ์ดเป็น「แก้ไขบันทึก」·
 *  ถุงกระดาษมี Waste 4 พร้อมสาเหตุ (ถุงเปียกน้ำ) ในช่อง Waste · ถุงซีลรับเพิ่มเอง 50 ·
 *  เปลี่ยนวันที่เป็นวันที่ยังไม่บันทึก ช่องเปิดให้พิมพ์ · รายการจัดการจาก Product เท่านั้น ·
 *  ด้านล่างมี「สินทรัพย์อื่นของสาขา」 */
export const TodaySaved: Story = { ...saved };

/** กด「แก้ไขบันทึก」: ช่องกลับมาพิมพ์ได้ พร้อมค่าที่บันทึกไว้ · ปุ่มที่หัวการ์ดเป็น「ยกเลิก」
 *  (กลับไปล็อกด้วยค่าที่บันทึกไว้) กับ「บันทึกการใช้วันนี้」(แก้ไขบันทึกเดิม ไม่ตัดสต๊อกซ้ำ แล้วล็อกอีกครั้ง) */
export const UnlockedForEdit: Story = { ...saved, play: unlock };

/** พิมพ์แล้วกด「บันทึกการใช้วันนี้」: บันทึกสำเร็จแล้วล็อกทันที ตัวเลขเป็นข้อความ
 *  ปุ่มที่หัวการ์ดเป็น「แก้ไขบันทึก」 */
export const LockedAfterSave: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const used = (await canvas.findAllByLabelText(/^ใช้ไป/))[0];
    await userEvent.type(used, "2");
    await userEvent.click(
      canvas.getByRole("button", { name: "บันทึกการใช้วันนี้" }),
    );
    await expect(
      await canvas.findByRole("button", { name: "แก้ไขบันทึก" }),
    ).toBeEnabled();
    await expect(canvas.queryAllByLabelText(/^ใช้ไป/)).toHaveLength(0);
  },
};

/** พิมพ์ Waste มากกว่า 0: ช่อง「สาเหตุ waste」ขึ้นมาในช่อง Waste ของแถวนั้น ยังไม่พิมพ์สาเหตุเป็น
 *  「ยังไม่ได้จด」(บันทึกได้) · คงเหลือไม่ถูกหักด้วย Waste ซ้ำ */
export const WasteReason: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // The sheet's first row under its head.
    const sheet = await canvas.findByRole("region", { name: "ใบสต๊อกรายวัน" });
    const row = within(within(sheet).getAllByRole("row")[1]);
    const left = row.getByLabelText(/^คงเหลือ/).textContent;
    await userEvent.type(row.getByLabelText(/^Waste/), "2");
    await expect(row.getByLabelText(/^สาเหตุ waste/)).toBeVisible();
    await expect(row.getByText("ยังไม่ได้จด")).toBeVisible();
    await expect(row.getByLabelText(/^คงเหลือ/)).toHaveTextContent(left!);
    await expect(canvas.getByText("ยังไม่บันทึก")).toBeVisible();
  },
};

/** ใช้ไปมากกว่าที่มี: ไม่มีการห้ามหรือเตือน คงเหลือติดลบเป็นสีแดง */
export const NegativeRemaining: Story = { ...negative };

/** บันทึกโดยไม่ใส่ผู้บันทึก และมี Waste ที่ไม่มีสาเหตุ: ทั้งสองช่องขึ้น「ยังไม่ได้จด」 */
export const MissingReporter: Story = { ...unsigned };

/** ตั้งส่วนประกอบของสินค้าแล้ว และวันนี้มียอดขายกับกล่องที่แจก: คอลัมน์「ตัดจากยอดขาย」ถัดจาก「ใช้ไป」
 *  บอกจำนวนของกล่องบรรจุและซองเนื้อ (พิมพ์ไม่ได้ เว็บคิดให้ แยกจากใช้ไปที่พิมพ์เอง) และคงเหลือถูกหักแล้ว ·
 *  รายการที่ไม่เป็นส่วนประกอบของสินค้าใดเป็น「—」 */
export const SoldFromSales: Story = {
  args: saladaeng,
  parameters: { db: soldDb },
  play: async ({ canvasElement }) => {
    const sheet = await sheetOf(canvasElement);
    // 10 boxes sold + 2 given away today, a box and two meat bags each.
    await expect(
      sheet.getByLabelText("ตัดจากยอดขาย กล่องบรรจุ"),
    ).toHaveTextContent("12");
    await expect(
      sheet.getByLabelText("ตัดจากยอดขาย ซองเนื้อ"),
    ).toHaveTextContent("24");
    await expect(
      sheet.getByLabelText("ตัดจากยอดขาย ถุงกระดาษ"),
    ).toHaveTextContent("—");
  },
};

/** Stock: เนื้อไม่ถูกตัดจากยอดขาย ใต้ช่องใช้ไปบอกให้ชั่งแล้วกรอกน้ำหนักเอง · น้ำพริกตัดตามกล่องและสินค้า
 *  「น้ำพริกหลอด」(12 + 3 = 15 หลอด) */
export const StockSoldFromSales: Story = {
  args: { ...saladaeng, ...stock },
  parameters: { db: soldDb },
  play: async ({ canvasElement }) => {
    const sheet = await sheetOf(canvasElement);
    await expect(sheet.getByLabelText("ตัดจากยอดขาย เนื้อ")).toHaveTextContent(
      "มียอดขาย · ชั่งแล้วกรอกน้ำหนักที่ใช้ไปเอง",
    );
    await expect(
      sheet.getByLabelText("ตัดจากยอดขาย น้ำพริก"),
    ).toHaveTextContent("ตัดจากยอดขาย 15");
  },
};

/** จอ 390px มีคอลัมน์「ตัดจากยอดขาย」: ตารางเลื่อนซ้ายขวาในการ์ด หน้าไม่เลื่อนตาม */
export const PhoneSoldFromSales: Story = {
  ...phone,
  args: saladaeng,
  parameters: { ...phone.parameters, db: soldDb },
};

/** Inventory ของศาลาแดง: ตู้เย็นที่ Owner ส่งมาเข้ายอดของสาขาในวันที่ส่งเลย ไม่มีกล่องรอยืนยันรับ ·
 *  ใต้ใบสต๊อกคือ「สินทรัพย์อื่นของสาขา」ดูได้อย่างเดียว: ของที่ไม่ใช่วัสดุบรรจุภัณฑ์ในรายการและ
 *  สาขามียอดไม่เป็น 0 (ตู้เย็น 1 · เครื่องซีลสูญญากาศ 1) */
export const SentToBranch: Story = {
  args: saladaeng,
  parameters: { db: dbFor("saladaeng") },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const others = within(
      await canvas.findByRole("region", { name: "สินทรัพย์อื่นของสาขา" }),
    );
    await expect(
      others.getByRole("row", { name: /ตู้เย็น/ }),
    ).toHaveTextContent(/1$/);
    await expect(canvas.queryByText("รอยืนยันรับสินค้า")).toBeNull();
  },
};

/** Branch sheets use the catalogue maintained in Product, without catalogue editing. */
export const ProductCatalogueOnly: Story = {
  play: async ({ canvas }) => {
    await expect(
      canvas.queryByRole("button", { name: "เพิ่มสินค้า" }),
    ).not.toBeInTheDocument();
    await expect(
      canvas.queryByRole("button", { name: /^แก้ชื่อ \/ หน่วย/ }),
    ).not.toBeInTheDocument();
    await expect(
      await canvas.findByRole("button", { name: "บันทึกการใช้วันนี้" }),
    ).toBeVisible();
  },
};
export const ProductCatalogueOnlyDark: Story = {
  ...ProductCatalogueOnly,
  globals: { theme: "dark" },
};

/** Stock ของมีนบุรี วันนี้ยังไม่บันทึก: เนื้อ แล้ววัตถุดิบของ「รายการวัตถุดิบ」(ข้าวเหนียวดิบ · กก.,
 *  น้ำพริก · หลอด) ·
 *  รายการคงที่ ไม่มี「เพิ่มสินค้า」และ「แก้ชื่อ / หน่วย」 */
export const StockTodayNotSaved: Story = { args: stock };

/** Stock ของสาขาใหม่ ที่ Owner ย้ายเนื้อรมควัน 5 กก. มาวันนี้: แถวเนื้อมี「รับเข้าอัตโนมัติ 5」
 *  คงเหลือ 5 */
export const StockSentToNewBranch: Story = {
  args: stock,
  parameters: {
    db: dbFor(
      "minburi",
      mutate(
        {
          ...seed,
          lots: sampleDb.lots.filter((lot) => lot.kind === "shipment"),
        },
        accountById("owner")!,
        "transfer",
        { to: "มีนบุรี", qty: "5" },
        sampleDb.lots.find((lot) => lot.kind === "shipment")!.id,
        today(),
      ),
    ),
  },
  play: async ({ canvasElement }) =>
    expect(
      await within(canvasElement).findByText(/รับเข้าอัตโนมัติ 5/),
    ).toBeVisible(),
};

const adjusted = materialList(sampleDb).find((m) => m.code)!;
/** Inventory ของมีนบุรี ที่ Owner ตั้งยอดวัสดุบรรจุภัณฑ์แถวแรกวันนี้เป็น 3: คงเหลือ 3 และใต้ตัวเลขมี
 *  「ปรับยอดโดย Owner」กับส่วนต่างที่ปรับ (มีเครื่องหมาย) แยกจาก「รับเข้าอัตโนมัติ」 */
export const AdjustedByOwner: Story = {
  parameters: {
    db: dbFor(
      "minburi",
      adjustStock(
        sampleDb,
        accountById("owner")!,
        { sku: adjusted.code, place: "มีนบุรี", qty: "3", note: "นับจริง" },
        today(),
      ),
    ),
  },
  play: async ({ canvasElement }) =>
    expect(
      await within(canvasElement).findByText(/ปรับยอดโดย Owner/),
    ).toBeVisible(),
};

/** Stock ของศาลาแดง บันทึกวันนี้แล้ว: แถวเนื้อ ข้าวเหนียวดิบ และน้ำพริก ·
 *  เนื้อมี Waste 0.3 กก. พร้อมสาเหตุ (เนื้อตกพื้น) */
export const StockTodaySaved: Story = {
  ...saved,
  args: { ...saladaeng, ...stock },
};

/** Stock: ใช้เนื้อมากกว่าที่มี คงเหลือติดลบเป็นสีแดง */
export const StockNegativeRemaining: Story = {
  ...negative,
  args: { ...saladaeng, ...stock },
};

/** Stock: ไม่มีผู้บันทึก และน้ำพริกมี Waste ที่ไม่มีสาเหตุ ทั้งสองช่องขึ้น「ยังไม่ได้จด」 */
export const StockMissingReporter: Story = {
  ...unsigned,
  args: { ...saladaeng, ...stock },
};

/** จอ 390px ยังไม่บันทึก: ตารางเดิม เลื่อนซ้ายขวาในการ์ดเพื่อดูคอลัมน์ที่เหลือ (หน้าไม่เลื่อน) ·
 *  ปุ่มบันทึกอยู่หัวการ์ด ขึ้นบรรทัดใหม่ใต้ชื่อการ์ดเมื่อไม่พอ */
export const Phone: Story = { ...phone };

/** จอ 390px กด「แก้ไขบันทึก」แล้ว: 「ยกเลิก」กับ「บันทึกการใช้วันนี้」อยู่แถวเดียวกัน */
export const PhoneUnlockedForEdit: Story = { ...phoneSaved, play: unlock };

/** จอ 390px ของศาลาแดง บันทึกวันนี้แล้ว (ล็อก): ตารางเป็นข้อความ แถวที่มี Waste มีสาเหตุใต้ตัวเลข · ปุ่ม「แก้ไขบันทึก」ที่หัวการ์ด */
export const PhoneTodaySaved: Story = { ...phoneSaved };

/** จอ 390px หน้า Stock */
export const StockPhone: Story = { ...phone, args: stock };

/** A direct meat transfer to the branch waits in 「รอรับของ」 on its Stock (T10), away from the
 *  materials Inventory. */
export const DirectMeatSent: Story = {
  args: { account: "saladaeng", page: "stock" },
  parameters: { db: dbFor("saladaeng", directMeatDb(today(), true)) },
};

/** หน้า Stock ของศาลาแดง มีของรอรับ (T10): การ์ด 「รอรับของ」 บนสุด บอกเลขที่ MV · รายการ · จำนวน ·
 *  วันที่ส่ง · ปุ่ม 「รับของ」 เปิดฟอร์มยืนยันรับของของรายการนั้น จำนวนที่รับเริ่มที่จำนวนที่ส่ง */
export const PendingTransfers: Story = {
  args: { account: "saladaeng", page: "stock" },
  parameters: { db: dbFor("saladaeng", transferDb(today())) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const card = within(
      await canvas.findByRole("region", { name: "รอรับของ" }),
    );
    await expect(card.getByText(/^MV-/)).toBeInTheDocument();
    await userEvent.click(card.getByRole("button", { name: "รับของ" }));
    const form = within(await canvas.findByRole("form", { name: "จดบันทึก" }));
    await expect(form.getByLabelText(/^จำนวนที่รับ/)).toHaveValue("20");
  },
};

/** หัวคอลัมน์ 「ใช้ไป (นอกจากที่ตัดจากยอดขาย)」: ที่พิมพ์คือส่วนที่เกินจากที่เว็บตัดจากยอดขายให้แล้ว
 *  (บันทึกวันก่อนซ้ำ มีช่อง 「เหตุผลที่แก้」 ใต้หมายเหตุ) */
export const UsedColumn: Story = {
  ...saved,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getAllByRole("columnheader", {
        name: "ใช้ไป (นอกจากที่ตัดจากยอดขาย)",
      }).length,
    ).toBeGreaterThan(0);
  },
};
