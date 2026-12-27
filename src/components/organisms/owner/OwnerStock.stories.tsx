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

/** Owner: การ์ดนับรายการที่พร้อมใช้และหมด · ช่องค้นหากับตัวกรอง · ตารางเดียว แถวละรายการ: รหัส · รายการ · คลังกลาง ·
 *  ศาลาแดง · มีนบุรี · โปรเจกต์รวม · รวม · สถานะ · แก้ไข · จัดสรร (「—」= ยอดเป็นศูนย์) · ป้ายสถานะใบสต๊อกของแต่ละสาขา ·
 *  ใต้ตารางคือ「Waste ย้อนหลัง 7 วัน」ของวัสดุ */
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
      table.queryByRole("columnheader", { name: /ซื้อ|ผู้ขาย/ }),
    ).not.toBeInTheDocument();
  },
};

/** ค้นหา「mat-000」เหลือ MAT-0001 ถึง MAT-0009 ตัวนับบอกจำนวนแถวที่แสดง */
export const Filtered: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText("ค้นหา"), "mat-000");
    // Without the head.
    const rows = within(canvas.getByRole("region", { name: "รายการทั้งหมด" }))
      .getAllByRole("row")
      .slice(1);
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
      canvas.getByText("ถุงสูญญากาศ", { selector: "td *, td" }),
    ).toBeVisible();
  },
};

/** ตัวกรองสถานะ「หมด」: เฉพาะวัสดุที่เคยตั้งยอดหรือเคยเคลื่อนไหว แล้วไม่เหลือเลย */
export const ByStatus: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await choose(canvasElement, "สถานะ", "หมด");
    await expect(
      canvas.queryByText("พร้อมใช้", { selector: "td *" }),
    ).toBeNull();
    await expect(
      canvas.queryByText("ยังไม่ตั้งยอด", { selector: "td *" }),
    ).toBeNull();
  },
};

/** ตัวกรองสถานะ「ยังไม่ตั้งยอด」: เฉพาะวัสดุที่ยังไม่เคยมีรับเข้าหรือใช้ไป
 *  ป้ายสีเทา ไม่ใช่สีแดง */
export const ByStatusUnset: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await choose(canvasElement, "สถานะ", "ยังไม่ตั้งยอด");
    await expect(canvas.queryByText("หมด", { selector: "td *" })).toBeNull();
    await expect(
      canvas.getAllByText("ยังไม่ตั้งยอด", { selector: "td *" })[0],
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

/** ข้อมูลเก่าที่ใช้ไปมากกว่าที่มี: ช่องกล่องบรรจุของมีนบุรีเป็น 0 สีแดง */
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

/** จอ 390px: ตารางเหลือ รายการ ยอดของแต่ละที่ รวม และสถานะ รหัสอยู่ใต้ชื่อ · ตารางเลื่อนในกรอบของตัวเอง หน้าไม่เลื่อนข้าง */
export const Phone: Story = { ...phone };

/** Inventory ของ Nerdnuea x Delivery: ช่องของสองสาขาและรวมของสองสาขา ไม่มีคลังกลางและ
 *  โปรเจกต์อื่น */
export const Delivery: Story = {
  args: { project: "nn-x-delivery" },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("columnheader", { name: "ศาลาแดง" }),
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
/** Inventory ของโปรเจกต์ที่ไม่มีสาขา: ช่องเดียวคือที่เก็บของโปรเจกต์ ไม่มีสถานะใบสต๊อกและ Waste */
export const Paragon: Story = {
  args: { project: "nn-x-prg" },
  parameters: { db: paragonDb },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("region", { name: "สถานะของในคลัง" }),
    ).toHaveTextContent(/^พร้อมใช้\d+ รายการหมด0 รายการ$/);
    // Only what it holds or bought, not the whole list of materials.
    await expect(canvas.getByText("2 จาก 2 รายการ")).toBeVisible();
    await expect(
      canvas.queryByRole("columnheader", {
        name: /คลังกลาง|ศาลาแดง|มีนบุรี|รวม/,
      }),
    ).toBeNull();
    await expect(canvas.queryByText(/^Waste/)).toBeNull();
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

/** แก้ยอดของโปรเจกต์ในแผงด้านขวา: ช่องกรอกของทุกโปรเจกต์ บันทึกด้วย ✓ ของแถว */
export const EditInDrawer: Story = {
  parameters: { db: paragonDb },
  play: async ({ canvas, canvasElement }) => {
    const { name } = materialList(sampleDb).find((m) => m.sku)!;
    await userEvent.click(
      canvas.getByRole("button", { name: `แก้ไข ${name}` }),
    );
    await userEvent.click(
      canvas.getByRole("button", { name: `ยอดแยกตามโปรเจกต์ ${name}` }),
    );
    await expect(
      await within(canvasElement.ownerDocument.body).findByRole("textbox", {
        name: `ยอดคงเหลือNerdnuea x Paragon ${name}`,
      }),
    ).toHaveValue("40");
  },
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
