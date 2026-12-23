import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { withOldNote } from "../../../../.storybook/fixtures";
import {
  WithWorkspace,
  dbFor,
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
  materialList,
  mutate,
  seed,
  type Database,
  type Values,
} from "@/lib/store";
import { Composer } from "@/components/organisms/workspace/Composer";
import { OwnerStock } from "./OwnerStock";

const emptyDb: Database = structuredClone(seed);
/** `db` with the notes of today's Inventory sheet (`materials`) laid on it, by the real `mutate`. */
const withNotes = (db: Database, ...notes: [AccountId, "daily", Values][]) =>
  notes.reduce(
    (next, [id, kind, values]) =>
      mutate(
        next,
        accountById(id)!,
        kind,
        { sheet: "materials", ...values },
        "",
        today(),
      ),
    db,
  );
const saladaengSaved: [AccountId, "daily", Values] = [
  "saladaeng",
  "daily",
  { "used.m1": "24", "used.m2": "24", "used.m4": "10", reporter: "น้องฝน" },
];

const Stock = ({
  account,
  project,
}: {
  account: AccountId;
  project?: string;
}) => (
  <WithWorkspace account={account}>
    {(ws) => (
      <>
        <OwnerStock ws={ws} project={project} />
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

/** Owner: บนสุดคือมูลค่าและจำนวนวัสดุบรรจุภัณฑ์ที่ซื้อเข้าทั้งหมด ช่องที่สามของแถวเดียวกันคือปุ่ม
 *  「จัดสรรสินค้า」(สูงและกว้างเท่าการ์ดตัวเลข สี accent) เปิดฟอร์มจัดสรร · ถัดมาคือช่องค้นหากับตัวกรอง
 *  ประเภท · สถานะ · ที่เก็บ แล้วตารางเดียว แถวละรายการ (SKU): SKU · รายการ · รายละเอียด / สเปก ·
 *  คลังกลาง · สาขาศาลาแดง · สาขามีนบุรี · โปรเจกต์อื่นช่องละโปรเจกต์ · ระหว่างส่ง · รวม · สถานะ · ผู้ขาย · วันที่ซื้อล่าสุด · จำนวนซื้อ · แก้ไข ·
 *  หัวตารางมีป้ายสถานะของแต่ละสาขา (บันทึกวันนี้แล้ว · <ผู้บันทึก> / รอบันทึกวันนี้) ·
 *  วัสดุของรายชื่อวัสดุขึ้นก่อน: ช่องของสาขาคือคงเหลือตามใบสต๊อกรายวัน พร้อมหน่วยของวัสดุนั้น ติดลบเป็นสีแดง
 *  ใต้ตัวเลขคือ Waste วันนี้กับสาเหตุ · ยอดล่าสุดที่ยกมาไม่มีข้อความใต้ตัวเลข ป้ายหัวตารางบอกแทน ·
 *  สถานะ: หมด / พร้อมใช้ / ยังไม่ตั้งยอด (สีเทา: ยังไม่มีสาขาใดตั้งยอดและยังไม่เคยมีรับเข้าหรือใช้ไป) · วัสดุที่ซื้อผ่าน Accounting ด้วยเป็นแถวเดียว มีทั้งคงเหลือและข้อมูลการซื้อ
 *  วัสดุที่ไม่เคยซื้อ ช่องการซื้อเป็น「—」· บรรจุภัณฑ์อื่นที่ซื้อเข้า: ยอดของแต่ละที่เป็นตัวเลขธรรมดา
 *  ติดลบเป็นสีแดง สถานะเป็น「—」· รายการที่ยกเลิกไม่ขึ้น ·
 *  ท้ายตาราง: จำนวนแถวที่แสดง · ใต้ตารางคือ「Waste ย้อนหลัง 7 วัน」ของวัสดุ
 *  (ถุงกระดาษ ศาลาแดง 4 ถุง「ถุงเปียกน้ำ」) หัวกล่องบอกจำนวนใบที่บันทึกแล้วจาก 14 ใบ */
export const Owner: Story = {
  play: async ({ canvasElement }) => {
    const table = within(
      within(canvasElement).getByRole("region", { name: "รายการทั้งหมด" }),
    );
    await expect(
      table.queryByRole("columnheader", { name: /^ประเภท$/ }),
    ).not.toBeInTheDocument();
    await expect(
      table.queryByRole("columnheader", { name: /^มูลค่า$/ }),
    ).not.toBeInTheDocument();
    await expect(
      table.getByRole("columnheader", { name: /^จำนวนซื้อ$/ }),
    ).toBeVisible();
  },
};

/** ค้นหา「mat-000」เหลือ MAT-0001 ถึง MAT-0009 ตัวนับบอกจำนวนแถวที่แสดง */
export const Filtered: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText("ค้นหา"), "mat-000");
    // Without the head and the foot.
    const rows = within(canvas.getByRole("region", { name: "รายการทั้งหมด" }))
      .getAllByRole("row")
      .slice(1, -1);
    await expect(rows).toHaveLength(9);
    await expect(
      canvas.getByText(new RegExp(`^${rows.length} จาก`)),
    ).toBeVisible();
  },
};

/** ค้นหาแล้วไม่พบ: แถวเดียวบอกว่าไม่มีรายการที่ตรง */
export const NoMatch: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText("ค้นหา"), "zzz");
    await expect(canvas.getByText("ไม่พบรายการที่ค้นหา")).toBeVisible();
  },
};

/** Picks `option` in the filter list labelled `label` (the app's own Select, not a <select>). */
const choose = async (
  canvasElement: HTMLElement,
  label: string,
  option: string,
) => {
  await userEvent.click(within(canvasElement).getByLabelText(label));
  await userEvent.click(
    within(canvasElement.ownerDocument.body).getByRole("option", {
      name: option,
    }),
  );
};

/** ตัวกรองประเภท「วัสดุบรรจุภัณฑ์」: เฉพาะรายการซื้อบรรจุภัณฑ์ ไม่รวมสินทรัพย์ */
export const ByType: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByLabelText("ประเภท"));
    await userEvent.click(
      within(canvasElement.ownerDocument.body).getByRole("option", {
        name: "วัสดุบรรจุภัณฑ์",
      }),
    );
    await expect(canvas.getByText("รวม 2 รายการ")).toBeVisible();
  },
};

/** ค่าใช้จ่ายและสินทรัพย์ยังอยู่ใน Accounting แต่ไม่ขึ้นใน Inventory ทั้งสองธีม */
export const PackagingOnly: Story = {
  parameters: {
    db: mutate(
      sampleDb,
      accountById("owner")!,
      "expense",
      {
        purpose: "project",
        project: "nn-x-delivery",
        itemType: "ค่าแรง",
        item: "ค่าแรงพนักงานทดสอบ",
        amount: "215451",
      },
      "",
      today(),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const search = canvas.getByLabelText("ค้นหา");
    for (const item of [
      "ค่าแรงพนักงานทดสอบ",
      "ตู้เย็น",
      "เครื่องซีลสูญญากาศ",
    ]) {
      await userEvent.clear(search);
      await userEvent.type(search, item);
      await expect(canvas.getByText("ไม่พบรายการที่ค้นหา")).toBeVisible();
    }
    await userEvent.clear(search);
    await userEvent.type(search, "ถุงสูญญากาศ");
    await expect(
      canvas.getByText("ถุงสูญญากาศ", { selector: "td" }),
    ).toBeVisible();
  },
};

/** ตัวกรองที่เก็บ「ระหว่างส่ง」: เหลือเฉพาะถุงสูญญากาศ (300 รอศาลาแดงยืนยันรับ) */
export const ByPlace: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await choose(canvasElement, "ที่เก็บ", "ระหว่างส่ง");
    await expect(canvas.getByText("รวม 1 รายการ")).toBeVisible();
  },
};

/** ตัวกรองสถานะ「หมด」: เฉพาะวัสดุที่เคยตั้งยอดหรือเคยเคลื่อนไหว แล้วไม่เหลือเลย */
export const ByStatus: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await choose(canvasElement, "สถานะ", "หมด");
    await expect(canvas.queryByText("พร้อมใช้", { selector: "td" })).toBeNull();
    await expect(
      canvas.queryByText("ยังไม่ตั้งยอด", { selector: "td" }),
    ).toBeNull();
  },
};

/** ตัวกรองสถานะ「ยังไม่ตั้งยอด」: เฉพาะวัสดุที่ยังไม่เคยมีรับเข้า ใช้ไป
 *  หรือตัดจากยอดขาย ป้ายสีเทา ไม่ใช่สีแดง */
export const ByStatusUnset: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await choose(canvasElement, "สถานะ", "ยังไม่ตั้งยอด");
    await expect(canvas.queryByText("หมด", { selector: "td" })).toBeNull();
    await expect(
      canvas.getAllByText("ยังไม่ตั้งยอด", { selector: "td" })[0],
    ).toBeVisible();
  },
};

/** ปุ่ม「จัดสรรสินค้า」ในแถวการ์ดตัวเลข: ปุ่มเดียวของกลุ่ม「จดบันทึก」 */
export const TransferButton: Story = {
  play: async ({ canvasElement }) => {
    const group = within(canvasElement).getByRole("group", {
      name: "จดบันทึก",
    });
    await expect(
      within(group).getByRole("button", { name: "จัดสรรสินค้า" }),
    ).toBeVisible();
  },
};

/** ฐานข้อมูลเปล่า: สองสาขาป้ายเหลือง「รอบันทึกวันนี้」ช่องของสาขาทุกแถว 0 ทุกแถว「ยังไม่ตั้งยอด」·
 *  「Waste ย้อนหลัง 7 วัน」บอก「ยังไม่มี waste ที่บันทึกในช่วงนี้」และ「บันทึกแล้ว 0 จาก 14 ใบ」 */
export const Empty: Story = { parameters: { db: emptyDb } };

/** สองสาขาบันทึกวันนี้แล้ว: ป้ายเขียว「บันทึกวันนี้แล้ว · <ผู้บันทึก>」ช่องของสาขาเป็นยอดวันนี้ */
export const BothSavedToday: Story = {
  parameters: {
    db: withNotes(sampleDb, saladaengSaved, [
      "minburi",
      "daily",
      { "used.m1": "20", "used.m2": "20", reporter: "พี่เอ" },
    ]),
  },
};

/** ศาลาแดงบันทึกแล้ว มีนบุรียังไม่บันทึก: มีนบุรีป้ายเหลือง「รอบันทึกวันนี้」ช่องของมีนบุรีเป็นยอดล่าสุด
 *  ไม่มีข้อความใต้ตัวเลข */
export const OneNotSavedToday: Story = {
  parameters: { db: withNotes(sampleDb, saladaengSaved) },
};

/** สาขาใหม่: ศาลาแดงรับของเข้าวันนี้และบันทึกแล้ว · แถวที่มีของเข้า「พร้อมใช้」แถวอื่น
 *  「ยังไม่ตั้งยอด」· มีนบุรียังไม่มีอะไรเข้า ป้ายเหลือง「รอบันทึกวันนี้」ช่องของมีนบุรีทุกแถว 0 */
export const NewBranches: Story = {
  parameters: {
    db: withNotes(emptyDb, [
      "saladaeng",
      "daily",
      {
        "received.m1": "500",
        "received.m2": "900",
        "received.m4": "240",
        "used.m1": "24",
        "used.m2": "24",
        "used.m4": "10",
        reporter: "น้องฝน",
      },
    ]),
  },
};

/** Waste วันนี้พร้อมสาเหตุ: ศาลาแดง ถุงกระดาษ ใต้คงเหลือ「Waste 4 ถุง」「ถุงเปียกน้ำ」·
 *  มีนบุรี กล่องบรรจุ「Waste 3 กล่อง」ไม่ได้จดสาเหตุ ขึ้นป้ายเหลือง「ยังไม่ได้จดสาเหตุ」·
 *  สองบรรทัดนี้อยู่ใน「Waste ย้อนหลัง 7 วัน」ด้วย */
export const WasteWithReason: Story = {
  parameters: {
    db: withNotes(
      sampleDb,
      [
        "saladaeng",
        "daily",
        {
          "used.m4": "14",
          "waste.m4": "4",
          "reason.m4": "ถุงเปียกน้ำ",
          reporter: "น้องฝน",
        },
      ],
      [
        "minburi",
        "daily",
        { "used.m1": "23", "waste.m1": "3", reporter: "พี่เอ" },
      ],
    ),
  },
};

/** ข้อมูลเก่าที่ใช้ไปมากกว่าที่มี: ช่องกล่องบรรจุของมีนบุรีเป็น 0 สีแดง ตัวกรองสถานะ「ติดลบ」เหลือแถวนี้ */
export const NegativeRemaining: Story = {
  parameters: {
    // Old data: such a sheet is refused now.
    db: withOldNote(sampleDb, {
      kind: "daily",
      role: "branch",
      branch: "มีนบุรี",
      date: today(),
      values: { sheet: "materials", "used.m1": "9000", reporter: "พี่เอ" },
    }),
  },
};

/** จอ 390px: ตารางเหลือ รายการ ยอดของแต่ละที่ ระหว่างส่ง รวม และสถานะ (ไม่มี SKU ประเภท รายละเอียด
 *  และคอลัมน์การซื้อ) · ปุ่มจัดสรรเต็มความกว้างใต้การ์ดตัวเลข · ตารางเลื่อนในกรอบของตัวเอง หน้าไม่เลื่อนข้าง */
export const Phone: Story = { ...phone };

/** Inventory ของ Nerdnuea x Delivery: ช่องของสองสาขา ระหว่างส่ง และรวมของสองสาขา ไม่มีคลังกลางและ
 *  โปรเจกต์อื่น · มูลค่าที่ซื้อเข้าเป็นของโปรเจกต์นี้ */
export const Delivery: Story = {
  args: { project: "nn-x-delivery" },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("columnheader", { name: "สาขาศาลาแดง" }),
    ).toBeVisible();
    await expect(
      canvas.queryByRole("columnheader", { name: /คลังกลาง|Paragon/ }),
    ).toBeNull();
    await expect(
      canvas.getByRole("region", { name: "Waste ย้อนหลัง 7 วัน" }),
    ).toBeVisible();
  },
};

const paragonDb = mutate(
  adjustStock(
    sampleDb,
    accountById("owner")!,
    {
      sku: materialList(sampleDb).find((m) => m.sku)!.sku,
      place: "nn-x-prg",
      qty: "40",
      note: "นับจริง",
    },
    today(),
  ),
  accountById("owner")!,
  "expense",
  {
    purpose: "project",
    project: "nn-x-prg",
    itemType: "วัสดุบรรจุภัณฑ์",
    item: materialList(sampleDb).filter((m) => m.sku)[1].name,
    qty: "60",
    amount: "900",
  },
  "",
  today(),
);
/** Inventory ของโปรเจกต์ที่ไม่มีสาขา: ช่องเดียวคือที่เก็บของโปรเจกต์ ไม่มีสถานะใบสต๊อก ระหว่างส่ง และ Waste ·
 *  「จัดสรรสินค้า」เปิดฟอร์มที่ปลายทางเป็นโปรเจกต์นี้ */
export const Paragon: Story = {
  args: { project: "nn-x-prg" },
  parameters: { db: paragonDb },
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getByText("฿900.00")).toBeVisible();
    // Only what it holds or bought, not the whole list of materials.
    await expect(canvas.getByText("2 จาก 2 รายการ")).toBeVisible();
    await expect(
      canvas.queryByRole("columnheader", { name: /คลังกลาง|สาขา|ระหว่างส่ง/ }),
    ).toBeNull();
    await expect(canvas.queryByText(/^Waste/)).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "จัดสรรสินค้า" }));
    await expect(
      await within(canvasElement.ownerDocument.body).findByLabelText(
        /คลังปลายทาง/,
      ),
    ).toHaveTextContent("Nerdnuea x Paragon");
  },
};
/** โปรเจกต์ที่ยังไม่มีของ: ไม่ขึ้นรายชื่อวัสดุที่เป็น 0 บอกให้จัดสรรหรือบันทึกซื้อ */
export const ParagonEmpty: Story = {
  args: { project: "nn-x-prg" },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText(/^ยังไม่มีวัสดุบรรจุภัณฑ์ของโปรเจกต์นี้/),
    ).toBeVisible();
  },
};
export const ParagonPhone: Story = {
  ...phone,
  args: { project: "nn-x-prg" },
  parameters: { ...phone.parameters, db: paragonDb },
};

/** จอ 1920px: ตารางเต็มความกว้างของหน้า */
export const Wide: Story = { ...wide };

const material = materialList(sampleDb).find((m) => m.sku)!;
/** ดินสอท้ายแถวเปลี่ยนยอดแต่ละคลังเป็นช่องกรอก พร้อมบันทึกและยกเลิก */
export const AdjustBalance: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      canvas.getByRole("button", { name: `แก้ไข ${material.name}` }),
    );
    await expect(
      canvas.queryByLabelText(`วันที่ตั้งยอด ${material.name}`),
    ).not.toBeInTheDocument();
    await expect(
      canvas.queryByLabelText(`เหตุผล ${material.name}`),
    ).not.toBeInTheDocument();
    await expect(
      canvas.getByRole("textbox", {
        name: `ยอดคงเหลือคลังกลาง ${material.name}`,
      }),
    ).toBeVisible();
    await expect(
      canvas.getByRole("button", { name: `บันทึก ${material.name}` }),
    ).toBeVisible();
  },
};

/** ท้ายหน้า「บันทึกการจัดสรรและปรับยอด」: การตั้งยอดที่สาขา กดที่แถวแล้ว「แก้ไข」/「ลบ」 */
export const Notes: Story = {
  parameters: {
    db: adjustStock(
      sampleDb,
      accountById("owner")!,
      { sku: material.sku, place: branches[0], qty: "7", note: "นับจริง" },
      today(),
    ),
  },
  play: async ({ canvasElement }) => {
    const notes = within(
      within(canvasElement).getByRole("region", {
        name: "บันทึกการจัดสรรและปรับยอด",
      }),
    );
    await userEvent.click(notes.getAllByRole("button", { expanded: false })[0]);
    // The row's detail fades in.
    await waitFor(() =>
      expect(notes.getByRole("button", { name: "แก้ไข" })).toBeVisible(),
    );
    await expect(notes.getByRole("button", { name: "ลบ" })).toBeVisible();
  },
};

/** Manager: เหมือน Owner ตั้งยอดและจัดสรรวัสดุได้ */
export const Manager: Story = {
  args: { account: "manager" },
  parameters: { db: dbFor("manager") },
};
