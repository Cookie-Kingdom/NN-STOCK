import {
  directMeatDb,
  rawCookedStockDb,
  rawCookedDb,
  withOldNote,
} from "../../../../.storybook/fixtures";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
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
  cookedMeatTypes,
  ingredientList,
  purchaseLots,
  shipments,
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
        <OwnerMeatStock ws={ws} project={project} />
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

/** Owner: สามกล่องเรียงลงมา ·「เนื้อ (กก.)」: เนื้อที่ฝากไว้กับผู้ขาย และเนื้อรมควันที่ Foodiva ของแต่ละ PO รมควัน แถวละปุ่ม「จัดสรร」(เปิดฟอร์มจัดสรรของ PO นั้น) ·
 *  「สต๊อกของสาขา」: เนื้อ แล้ววัตถุดิบ (ข้าวเหนียวดิบ น้ำพริก) สองสาขาเคียงกัน สาขาละสองคอลัมน์ (คงเหลือ · Waste วันนี้)
 *  ตัวเลขมีหน่วยของรายการนั้น ป้ายที่หัวกล่องบอกสถานะของแต่ละสาขา ·
 *  ข้อมูลตัวอย่าง: สองสาขายังไม่บันทึกวันนี้ ป้ายเหลือง「รอบันทึกวันนี้」ช่องคงเหลือเป็นยอดล่าสุด
 *  ไม่มีข้อความใต้ตัวเลข ช่อง Waste วันนี้เป็น「—」·
 *  「Waste ย้อนหลัง 7 วัน」: แต่ละรายการมียอดรวม แล้วบรรทัดละ วันที่ · สาขา · จำนวนและหน่วย · สาเหตุ
 *  (น้ำพริกของมีนบุรีไม่มีสาเหตุ ขึ้นป้ายเหลือง) หัวกล่องบอกจำนวนใบที่บันทึกแล้วจาก 14 ใบ ·
 *  บนสุดมีปุ่ม「จัดสรร」ปุ่มเดียว ใช้ได้ทั้งเนื้อและสินค้า */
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
 *  ไม่มีข้อความใต้ตัวเลข ช่อง Waste วันนี้เป็น「—」 */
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

/** ข้อมูลเก่าที่ใช้ไปมากกว่าที่มี: ช่องคงเหลือของเนื้อศาลาแดงเป็น 0 สีแดง */
export const NegativeRemaining: Story = {
  parameters: {
    // Old data: such a sheet is refused now.
    db: withOldNote(sampleDb, {
      kind: "daily",
      role: "branch",
      branch: "ศาลาแดง",
      date: today(),
      values: { sheet: "meat", "used.meat": "500", reporter: "น้องฝน" },
    }),
  },
};

/** ฐานข้อมูลเปล่า: กล่องเนื้อไม่มีแถว · สองสาขาป้ายเหลือง「รอบันทึกวันนี้」คงเหลือ 0 ·
 *  「Waste ย้อนหลัง 7 วัน」บอก「ยังไม่มี waste ที่บันทึกในช่วงนี้」และ「บันทึกแล้ว 0 จาก 14 ใบ」 */
export const Empty: Story = { parameters: { db: emptyDb } };

/** จอ 390px: แต่ละตารางเลื่อนในกรอบของตัวเอง หน้าไม่เลื่อนข้าง */
export const Phone: Story = { ...phone };

/** จอ 1920px: กล่องเรียงลงมา เต็มความกว้างของหน้า ไม่วางเคียงกัน */
export const Wide: Story = { ...wide };

/** ตัวกรอง Project: เหลือเฉพาะรายการที่มีของที่โปรเจกต์นั้น ตารางเนื้อดิบซ่อน เพราะฝากอยู่กับผู้ขาย */
export const ByProject: Story = {
  play: async ({ canvas, canvasElement }) => {
    await userEvent.click(canvas.getByLabelText("Project"));
    await userEvent.click(
      await within(canvasElement.ownerDocument.body).findByRole("option", {
        name: "Nerdnuea x Paragon",
      }),
    );
    await expect(
      canvas.queryByRole("region", { name: "เนื้อดิบ (กก.)" }),
    ).toBeNull();
    await expect(
      canvas.getAllByText("ไม่พบรายการที่กรอง").length,
    ).toBeGreaterThan(0);
  },
};

/** Stock ของ Nerdnuea x Delivery: ยอดของสองสาขา ไม่มีเนื้อดิบ PO และคลังกลาง */
export const Delivery: Story = {
  args: { project: "nn-x-delivery" },
  play: async ({ canvas }) => {
    await expect(
      canvas.queryByRole("region", { name: "เนื้อดิบ (กก.)" }),
    ).toBeNull();
    await expect(
      canvas.queryByRole("columnheader", { name: /คลังกลาง|Paragon/ }),
    ).toBeNull();
    await expect(
      canvas.getByRole("region", { name: "Waste ย้อนหลัง 7 วัน" }),
    ).toBeVisible();
  },
};

const paragonDb = mutate(
  rawCookedStockDb(today()),
  { role: "owner" },
  "transfer",
  {
    meatType: cookedMeatTypes(rawCookedStockDb(today()).config)[0].id,
    from: "central",
    to: "nn-x-prg",
    qty: "10",
  },
  "",
  today(),
);
/** Stock ของโปรเจกต์ที่ไม่มีสาขา: เนื้อ 10 กก. ที่โอนมา ไม่มีสถานะใบสต๊อก ระหว่างส่ง และ Waste ·
 *  ดินสอเปิดช่องยอดของโปรเจกต์ช่องเดียว */
export const Paragon: Story = {
  args: { project: "nn-x-prg" },
  parameters: { db: paragonDb },
  play: async ({ canvas }) => {
    const cooked = within(
      canvas.getByRole("region", { name: "เนื้อปรุงสุก (กก.)" }),
    );
    await expect(cooked.getByRole("cell", { name: "10 กก." })).toBeVisible();
    await expect(canvas.queryByText(/^Waste|รอบันทึกวันนี้/)).toBeNull();
    await userEvent.click(
      cooked.getByRole("button", { name: "แก้ไข เนื้อรมควัน" }),
    );
    await expect(cooked.getAllByRole("textbox")).toHaveLength(1);
  },
};
export const ParagonPhone: Story = {
  ...phone,
  args: { project: "nn-x-prg" },
  parameters: { ...phone.parameters, db: paragonDb },
};

/** Two SOs share one cooked code; direct cooked stock is included once. */
export const RawAndCooked: Story = {
  parameters: { db: rawCookedStockDb(today()) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole("region", { name: "เนื้อดิบ (กก.)" }),
    ).toBeVisible();
    const cooked = within(
      canvas.getByRole("region", { name: "เนื้อปรุงสุก (กก.)" }),
    );
    const codes = cooked.getAllByText("CM-0001", { selector: "td" });
    await expect(codes).toHaveLength(1);
    const row = within(codes[0].closest("tr")!);
    const cells = row.getAllByRole("cell", { hidden: true });
    // 70 kg + 80 kg from two SOs + 25 kg direct, counted once.
    await expect(cells[2]).toHaveTextContent(/^175 กก\.$/);
    await expect(cells[7]).toHaveTextContent(/^175 กก\.$/);
    const raw = within(canvas.getByRole("region", { name: "เนื้อดิบ (กก.)" }));
    await expect(raw.getByText("100 กก.", { exact: true })).toBeVisible();
  },
};

export const RawAndCookedDark: Story = {
  ...RawAndCooked,
  globals: { theme: "dark" },
};
export const RawAndCookedPhone: Story = {
  ...RawAndCooked,
  ...phone,
  parameters: { ...phone.parameters, db: rawCookedStockDb(today()) },
};

export const RawAndCookedPendingTransfer: Story = {
  parameters: {
    db: (() => {
      const db = rawCookedStockDb(today());
      return mutate(
        db,
        { role: "owner" },
        "transfer",
        {
          to: "ศาลาแดง",
          qty: "10",
          receive: "confirm",
        },
        shipments(db)[0].id,
        today(),
      );
    })(),
  },
  play: async ({ canvasElement }) => {
    const cooked = within(
      within(canvasElement).getByRole("region", { name: "เนื้อปรุงสุก (กก.)" }),
    );
    const row = within(
      cooked.getByText("CM-0001", { selector: "td" }).closest("tr")!,
    );
    const cells = row.getAllByRole("cell", { hidden: true });
    await expect(cells[2]).toHaveTextContent(/^165 กก\.$/);
    await expect(cells[6]).toHaveTextContent(/^10$/);
    await expect(cells[7]).toHaveTextContent(/^175 กก\.$/);
  },
};

export const NegativeRawStock: Story = {
  parameters: {
    db: (() => {
      const db = rawCookedStockDb(today());
      // Old data: 120 kg sent of a PO holding 100 is refused now.
      return withOldNote(db, {
        kind: "dispatch",
        role: "owner",
        lotId: shipments(db)[0].id,
        date: today(),
        values: {
          dispatchKg: "120",
          poLines: JSON.stringify([
            { poLotId: purchaseLots(db)[0].id, kg: "120" },
          ]),
        },
      });
    })(),
  },
  play: async ({ canvasElement }) => {
    const raw = within(
      within(canvasElement).getByRole("region", { name: "เนื้อดิบ (กก.)" }),
    );
    // 20 kg short: a balance below zero prints 0, in red.
    const red = raw
      .getAllByRole("cell", { name: /^0 กก\.$/ })
      .filter((cell) => cell.dataset.tone === "danger");
    await expect(red).toHaveLength(1);
  },
};

/** เนื้อที่ส่งไปรมควันแล้วแต่ยังไม่ได้จดหลังรมควัน: ใน「รายละเอียด PO และรอบรมควัน」มีบรรทัดของรอบ
 *  บอกโรงรมควันของ PO นั้น ปุ่ม「+ จดหลังรมควัน」เปิดฟอร์มหลังรมควันของรอบนั้น · จดแล้วบรรทัดนี้หายไป
 *  และเนื้อเข้าคลังกลางให้จัดสรรได้ */
export const WaitingForSmoked: Story = {
  parameters: {
    db: (() => {
      const owner = accountById("owner")!;
      const bought = mutate(
        sampleDb,
        owner,
        "purchase",
        { supplier: "Foodiva", orderedKg: "50", price: "700" },
        "",
        today(),
      );
      const ordered = mutate(
        bought,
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
        { dispatchKg: "50", poLotId: bought.entries.at(-1)!.lotId },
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
  parameters: { db: rawCookedStockDb(today()) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const table = within(
      canvas.getByRole("region", { name: "เนื้อปรุงสุก (กก.)" }),
    );
    await userEvent.click(
      table.getByRole("button", { name: "แก้ไข เนื้อรมควัน" }),
    );
    await expect(
      table.queryByLabelText("วันที่ตั้งยอด เนื้อรมควัน"),
    ).not.toBeInTheDocument();
    await expect(
      table.queryByLabelText("เหตุผล เนื้อรมควัน"),
    ).not.toBeInTheDocument();
    for (const branch of ["ศาลาแดง", "มีนบุรี"])
      await expect(
        table.getByRole("textbox", {
          name: `ยอดคงเหลือสาขา${branch} เนื้อรมควัน`,
        }),
      ).toBeVisible();
    const balance = table.getByRole("textbox", {
      name: "ยอดคงเหลือสาขาศาลาแดง เนื้อรมควัน",
    });
    await userEvent.clear(balance);
    await userEvent.type(balance, "12.5");
    await userEvent.click(
      table.getByRole("button", { name: "บันทึก เนื้อรมควัน" }),
    );
    await expect(
      table.getByRole("button", { name: "แก้ไข เนื้อรมควัน" }),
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

/** Empty detail cells are plain dashes, with no expandable control. */
export const NoDetails: Story = {
  parameters: { db: rawCookedDb(today()) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const raw = within(canvas.getByRole("region", { name: "เนื้อดิบ (กก.)" }));
    await expect(
      raw.queryByText("รายละเอียด PO และรอบรมควัน"),
    ).not.toBeInTheDocument();
    for (const row of raw.getAllByRole("row").slice(1))
      await expect(within(row).getAllByRole("cell").at(-1)!).toHaveTextContent(
        /^-$/,
      );
    const cooked = within(
      canvas.getByRole("region", { name: "เนื้อปรุงสุก (กก.)" }),
    );
    await expect(
      cooked.queryByText("รายละเอียด Lot และจัดสรร"),
    ).not.toBeInTheDocument();
    // Nothing on its way to a branch.
    await expect(cooked.getByText("—", { exact: true })).toBeVisible();
  },
};
export const NoDetailsDark: Story = {
  ...NoDetails,
  globals: { theme: "dark" },
};

/** Manager: แถวเนื้อดูได้อย่างเดียว (Owner จัดสรร) แถววัตถุดิบตั้งยอดได้ และย้ายได้จาก 「จัดสรร」 */
export const Manager: Story = {
  args: { account: "manager" },
  parameters: { db: dbFor("manager") },
  play: async ({ canvas, canvasElement }) => {
    await userEvent.click(canvas.getByRole("button", { name: "จัดสรร" }));
    const item = await within(canvasElement.ownerDocument.body).findByLabelText(
      /^รายการ/,
    );
    await userEvent.type(item, "CM-");
    await expect(
      within(canvasElement.ownerDocument.body).queryByRole("option"),
    ).toBeNull();
  },
};

export const ManagerPhone: Story = {
  ...phone,
  args: { account: "manager" },
  parameters: { ...phone.parameters, db: dbFor("manager") },
};
