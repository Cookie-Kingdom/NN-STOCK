import { directMeatDb } from "../../../../.storybook/fixtures";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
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
  ingredientList,
  mutate,
  seed,
  type Database,
  type Values,
} from "@/lib/store";
import { expect, userEvent, within } from "storybook/test";
import { OwnerMeatStock } from "./OwnerMeatStock";
import { Composer } from "@/components/organisms/workspace/Composer";

const emptyDb: Database = structuredClone(seed);
/** `db` with the notes of today's Stock sheet (`meat`) laid on it, by the real `mutate`. */
const withNotes = (db: Database, ...notes: [AccountId, "daily", Values][]) =>
  notes.reduce(
    (next, [id, kind, values]) =>
      mutate(
        next,
        accountById(id)!,
        kind,
        { sheet: "meat", ...values },
        "",
        today(),
      ),
    db,
  );
const saladaengSaved: [AccountId, "daily", Values] = [
  "saladaeng",
  "daily",
  {
    "used.meat": "3.6",
    "used.rice": "2",
    "used.chili": "4",
    reporter: "น้องฝน",
  },
];

const Stock = ({ account }: { account: AccountId }) => (
  <WithWorkspace account={account}>
    {(ws) => (
      <>
        <OwnerMeatStock ws={ws} />
        <Composer ws={ws} />
      </>
    )}
  </WithWorkspace>
);

const meta = {
  title: "Organisms/Owner/OwnerMeatStock",
  component: Stock,
  args: { account: "owner" },
  argTypes: { account: { control: false } },
  parameters: { db: sampleDb },
} satisfies Meta<typeof Stock>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Owner: สามกล่องเรียงลงมา ·「เนื้อ (กก.)」: เนื้อที่ฝากไว้กับผู้ขาย และเนื้อรมควันที่ Foodiva ของแต่ละ PO รมควัน แถวละปุ่ม「จัดสรร」(เปิดฟอร์มจัดสรรสินค้าของ PO นั้น) ·
 *  「สต๊อกของสาขา」: เนื้อ แล้ววัตถุดิบ (ข้าวเหนียวดิบ น้ำพริก) สองสาขาเคียงกัน สาขาละสองคอลัมน์ (คงเหลือ · Waste วันนี้)
 *  ตัวเลขมีหน่วยของรายการนั้น ป้ายที่หัวกล่องบอกสถานะของแต่ละสาขา ·
 *  ข้อมูลตัวอย่าง: สองสาขายังไม่บันทึกวันนี้ ป้ายเหลือง「รอบันทึกวันนี้」ช่องคงเหลือเป็นยอดล่าสุด
 *  มี「ยังไม่บันทึกวันนี้」ใต้ตัวเลข ช่อง Waste วันนี้เป็น「—」·
 *  「Waste ย้อนหลัง 7 วัน」: แต่ละรายการมียอดรวม แล้วบรรทัดละ วันที่ · สาขา · จำนวนและหน่วย · สาเหตุ
 *  (น้ำพริกของมีนบุรีไม่มีสาเหตุ ขึ้นป้ายเหลือง) หัวกล่องบอกจำนวนใบที่บันทึกแล้วจาก 14 ใบ ·
 *  ปุ่มเพิ่มเนื้อ ปรับยอด และจัดการชนิดเนื้อเปิดฟอร์มโดยตรง */
export const Owner: Story = {};

/** สองสาขาบันทึกวันนี้แล้ว: ป้ายเขียว「บันทึกวันนี้แล้ว · <ผู้บันทึก>」ช่องคงเหลือไม่มีบรรทัดเตือน
 *  ช่อง Waste วันนี้เป็น 0 พร้อมหน่วย */
export const BothSavedToday: Story = {
  parameters: {
    db: withNotes(sampleDb, saladaengSaved, [
      "minburi",
      "daily",
      { "used.meat": "2.4", "used.chili": "4", reporter: "พี่เอ" },
    ]),
  },
};

/** ศาลาแดงบันทึกแล้ว มีนบุรียังไม่บันทึก: มีนบุรีป้ายเหลือง「รอบันทึกวันนี้」ช่องคงเหลือเป็นยอดล่าสุด
 *  มี「ยังไม่บันทึกวันนี้」ช่อง Waste วันนี้เป็น「—」 */
export const OneNotSavedToday: Story = {
  parameters: { db: withNotes(sampleDb, saladaengSaved) },
};

/** Waste วันนี้พร้อมสาเหตุ: ศาลาแดง เนื้อ 0.5 กก.「เนื้อตกพื้น」ใต้ตัวเลข ·
 *  มีนบุรี น้ำพริก 2 หลอด ไม่ได้จดสาเหตุ ขึ้นป้ายเหลือง「ยังไม่ได้จดสาเหตุ」·
 *  สองบรรทัดนี้อยู่บนสุดของ「Waste ย้อนหลัง 7 วัน」ด้วย */
export const WasteWithReason: Story = {
  parameters: {
    db: withNotes(
      sampleDb,
      [
        "saladaeng",
        "daily",
        {
          "used.meat": "4.1",
          "waste.meat": "0.5",
          "reason.meat": "เนื้อตกพื้น",
          reporter: "น้องฝน",
        },
      ],
      [
        "minburi",
        "daily",
        { "used.chili": "6", "waste.chili": "2", reporter: "พี่เอ" },
      ],
    ),
  },
};

/** ใช้ไปมากกว่าที่มี: ช่องคงเหลือของเนื้อศาลาแดงติดลบ เป็นสีแดง */
export const NegativeRemaining: Story = {
  parameters: {
    db: withNotes(sampleDb, [
      "saladaeng",
      "daily",
      { "used.meat": "500", reporter: "น้องฝน" },
    ]),
  },
};

/** ฐานข้อมูลเปล่า: กล่องเนื้อไม่มีแถว · สองสาขาป้ายเหลือง「รอบันทึกวันนี้」คงเหลือ 0 ·
 *  「Waste ย้อนหลัง 7 วัน」บอก「ยังไม่มี waste ที่บันทึกในช่วงนี้」และ「บันทึกแล้ว 0 จาก 14 ใบ」 */
export const Empty: Story = { parameters: { db: emptyDb } };

/** จอ 390px: แต่ละตารางเลื่อนในกรอบของตัวเอง หน้าไม่เลื่อนข้าง */
export const Phone: Story = { ...phone };

/** จอ 1920px: กล่องเรียงลงมา เต็มความกว้างของหน้า ไม่วางเคียงกัน */
export const Wide: Story = { ...wide };

/** เนื้อที่ส่งไปรมควันแล้วแต่ยังไม่ได้จดหลังรมควัน: แถว「Chef House (รอจดหลังรมควัน)」คงเหลือเป็น
 *  「ยังไม่ได้จด」 ปุ่ม「+ จดหลังรมควัน」เปิดฟอร์มหลังรมควันของรอบนั้น · จดแล้วแถวนี้หายไป
 *  และเนื้อขึ้นเป็น Foodiva (รมควันแล้ว) ให้จัดสรรได้ */
export const WaitingForSmoked: Story = {
  parameters: {
    db: (() => {
      const owner = accountById("owner")!;
      const po = sampleDb.lots.find((lot) => !lot.kind && !lot.old)!;
      const ordered = mutate(
        sampleDb,
        owner,
        "smokeOrder",
        { rawKg: "50" },
        "",
        today(),
      );
      return mutate(
        ordered,
        owner,
        "dispatch",
        { dispatchKg: "50", poLotId: po.id },
        ordered.entries.at(-1)!.lotId,
        today(),
      );
    })(),
  },
};

/** Direct stock starts without any PO and can be allocated to a branch. */
export const DirectStock: Story = { parameters: { db: directMeatDb(today()) } };

/** Edit each meat kind from its final-column pencil; no separate top-level edit actions. */
export const DirectStockPhone: Story = {
  ...phone,
  parameters: { ...phone.parameters, db: directMeatDb(today()) },
};

const ingredient = ingredientList(sampleDb.config)[0];
export const AdjustBranchMeat: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const table = within(canvas.getByRole("region", { name: "สต๊อกของสาขา" }));
    await userEvent.click(table.getByRole("button", { name: "แก้ไข เนื้อ" }));
    await expect(
      table.queryByLabelText("วันที่ตั้งยอด เนื้อ"),
    ).not.toBeInTheDocument();
    await expect(
      table.queryByLabelText("เหตุผล เนื้อ"),
    ).not.toBeInTheDocument();
    for (const branch of ["ศาลาแดง", "มีนบุรี"])
      await expect(
        table.getByRole("textbox", { name: `ยอดคงเหลือสาขา${branch} เนื้อ` }),
      ).toBeVisible();
    const balance = table.getByRole("textbox", {
      name: "ยอดคงเหลือสาขาศาลาแดง เนื้อ",
    });
    await userEvent.clear(balance);
    await userEvent.type(balance, "12.5");
    await userEvent.click(table.getByRole("button", { name: "บันทึก เนื้อ" }));
    await expect(
      table.getByRole("button", { name: "แก้ไข เนื้อ" }),
    ).toBeVisible();
    await expect(canvas.getByText(/ปรับยอดจากตาราง/)).toBeVisible();
  },
};
/** วัตถุดิบในสต๊อกของสาขา: ดินสอท้ายแถวเปิดช่องยอดคลังกลางและสาขาในแถวเดิม ·
 *  ท้ายหน้า「บันทึกเนื้อและวัตถุดิบ」แก้ไขหรือลบได้ */
export const AdjustIngredient: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole("region", { name: "บันทึกเนื้อและวัตถุดิบ" }),
    ).toBeVisible();
    await userEvent.click(
      canvas.getByRole("button", { name: `แก้ไข ${ingredient.name}` }),
    );
    await expect(
      canvas.getByRole("textbox", {
        name: `ยอดคงเหลือคลังกลาง ${ingredient.name}`,
      }),
    ).toBeVisible();
    await expect(
      canvas.getByRole("button", { name: `บันทึก ${ingredient.name}` }),
    ).toBeVisible();
  },
};
