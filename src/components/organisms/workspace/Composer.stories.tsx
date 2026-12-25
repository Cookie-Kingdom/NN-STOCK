import { useEffect } from "react";
import { rawCookedDb, rawCookedStockDb } from "../../../../.storybook/fixtures";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, waitFor, userEvent, within } from "storybook/test";
import { Button } from "@/components/atoms/Button";
import { useEntryActions } from "@/components/organisms/shared/useEntryActions";
import { accountById, type AccountId } from "@/lib/accounts";
import { today } from "@/lib/format";
import { latestDatabase, saveDatabase } from "@/lib/persistence";
import {
  finishedPrefix,
  ingredientList,
  liveEntries,
  materialList,
  forgetName,
  mutate,
  purchaseLots,
  seed,
  shipments,
  shopProject,
  type Database,
  type NoteKind,
} from "@/lib/store";
import { multiLineDb } from "@/components/organisms/owner/LotsPage.fixtures";
import { Composer } from "./Composer";
import {
  WithWorkspace,
  dbFor,
  phone,
  sampleDb,
  stockedSample,
} from "./storyWorkspace";
import type { Draft, Workspace } from "./useWorkspace";

/** A row's 「ลบ」 on the first live note of `kind` the account jotted, pressed once on load. */
function DeleteButton({ ws, kind }: { ws: Workspace; kind: NoteKind }) {
  const { remove } = useEntryActions(ws);
  const entry = liveEntries(ws.db).find(
    (e) => e.kind === kind && e.role === ws.account.role,
  );
  useEffect(() => {
    if (entry) remove(entry);
    // Once, on mount: the story opens on the confirm.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <Button variant="danger" onClick={() => entry && remove(entry)}>
      ลบ
    </Button>
  );
}

const Opened = ({
  account,
  open,
  remove,
}: {
  account: AccountId;
  open?: Draft;
  /** Opens on the delete confirm of a note of this kind instead of a form. */
  remove?: NoteKind;
}) => (
  <WithWorkspace account={account} open={open}>
    {(ws) => (
      <>
        {open && !ws.draft && (
          <Button onClick={() => ws.jot({ kind: open.kind })}>จดใหม่</Button>
        )}
        {remove && <DeleteButton ws={ws} kind={remove} />}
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

/** Two POs เนื้อ (500 and 600 kg) and a PO รมควัน of 1,000 kg, nothing sent yet: the
 *  dispatch form's lines. With `sent`, one round of 1,000 kg that the smoker received as 980. */
function poDb(sent = false): Database {
  const owner = accountById("owner")!;
  const date = today();
  let db = structuredClone(seed);
  for (const kg of ["500", "600"])
    db = mutate(
      db,
      owner,
      "purchase",
      { supplier: "Foodiva", orderedKg: kg, price: "300" },
      "",
      date,
    );
  db = mutate(db, owner, "smokeOrder", { rawKg: "1000" }, "", date);
  if (!sent) return db;
  const [po1, po2] = purchaseLots(db);
  const lot = shipments(db)[0].id;
  db = mutate(
    db,
    owner,
    "dispatch",
    {
      dispatchKg: "1000",
      poLines: JSON.stringify([
        { poLotId: po1.id, kg: "500" },
        { poLotId: po2.id, kg: "500" },
      ]),
    },
    lot,
    date,
  );
  return mutate(db, owner, "cmReceive", { receivedKg: "980" }, lot, date);
}
/** The dispatch form on `poDb()`: 1,000 kg to send, the two POs เนื้อ as its lines. */
const dispatchOf = (kg1: string, kg2: string): Draft => {
  const [po1, po2] = purchaseLots(poDb());
  return {
    kind: "dispatch",
    values: {
      dispatchKg: "1000",
      poLines: JSON.stringify([
        { poLotId: po1.id, kg: kg1 },
        { poLotId: po2.id, kg: kg2 },
      ]),
    },
  };
};

/** The sample with 「รายการสินค้า」 of two products (a box of meat, a tube and two bags; a
 *  tube sold apart) and two finished goods, มีนบุรี's stock as the sample has it, and a sale of both jotted today. */
const productsDb = (() => {
  const branch = accountById("minburi")!;
  const date = today();
  const bag = materialList(sampleDb)[0].id;
  const items = (...rows: [string, string][]) =>
    rows.map(([id, qty]) => ({ id, qty }));
  const db = mutate(
    stockedSample("minburi", { [`received.${bag}`]: "2500" }),
    accountById("owner")!,
    "config",
    {
      products: JSON.stringify([
        {
          id: "box",
          name: "กล่องมาตรฐาน",
          items: items(["meat", "120"], ["ing-chili", "1"], [bag, "2"]),
        },
        { id: "tube", name: "น้ำพริกหลอด", items: items(["ing-chili", "1"]) },
      ]),
      ingredientList: JSON.stringify([
        ...JSON.parse(sampleDb.config.ingredientList),
        { id: finishedPrefix + "a", name: "น้ำพริกกล่อง", unit: "กล่อง" },
        { id: finishedPrefix + "b", name: "น้ำพริกขวด", unit: "ขวด" },
      ]),
    },
    "",
    date,
  );
  return mutate(
    db,
    branch,
    "sale",
    { boxes: "24", "product.tube": "6", lineMan: "8200" },
    "",
    date,
  );
})();
const productsStory = { db: dbFor("minburi", productsDb) };

const meta = {
  title: "Organisms/Workspace/Composer",
  component: Opened,
  tags: ["!autodocs"],
  args: { account: "owner", open: { kind: "pay" } },
  argTypes: {
    account: { control: false },
    open: { control: false },
    remove: { control: false },
  },
  parameters: { db: sampleDb },
} satisfies Meta<typeof Opened>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Both selectors remain visible with only one raw and one cooked option. */
export const SmokeOrderSingleInputOutput: Story = {
  args: { open: { kind: "smokeOrder" } },
  parameters: { db: seed },
};

export const SmokeOrderRawCooked: Story = {
  args: { open: { kind: "smokeOrder" } },
  parameters: { db: rawCookedDb(today()) },
};

/** Editing the quantity of a legacy order must not fill its cooked output. */
export const LegacySmokeOrder: Story = (() => {
  const db = mutate(
    rawCookedDb(today()),
    accountById("owner")!,
    "smokeOrder",
    {
      meatType: "meat",
      rawKg: "100",
    },
    "",
    today(),
  );
  const entry = liveEntries(db).find((e) => e.kind === "smokeOrder")!;
  return {
    args: { open: { kind: "smokeOrder", editId: entry.id } },
    parameters: { db },
  };
})();

/** An expense opened on Paragon's Finance starts on the Paragon project. */
export const ParagonExpense: Story = {
  args: { open: { kind: "expense" } },
  parameters: {
    nextjs: { navigation: { pathname: "/owner/nn-x-prg/finance" } },
  },
};

/** An Accounting expense may name the person who paid before reimbursement. */
export const AdvancedExpense: Story = {
  args: {
    open: { kind: "expense", values: { source: "advance", payer: "พี่หญิง" } },
  },
};

/** จ่ายเงิน (lg): ช่องหลัก (หมวด ยอด) สีเหลืองเมื่อว่าง บันทึกได้ทั้งที่ว่าง ท้าย popup นับช่องที่ยังไม่ได้จด ·
 *  แถบขวา 「ตัวเลขสรุป」 คิดยอดค้างจ่ายผู้ขายก่อนและหลังจ่ายเมื่อใส่ผู้ขาย ·
 *  ใส่ยอดติดลบแล้วกดบันทึกเพื่อดูข้อความที่เว็บไม่รับ ·
 *  「ที่มา / ประเภทบิล」 ต่อจากผู้จ่าย ตัวเลือกเดียวกับฟอร์มบันทึกค่าใช้จ่าย เริ่มที่เงินโอน เว้นว่างได้ */
export const Pay: Story = {};

/** Repeated clicks save once and close the form; a fresh open uses today. */
export const RepeatedSaveOnce: Story = {
  args: {
    open: { kind: "pay", date: "2026-01-03", values: { amount: "123" } },
  },
  play: async ({ canvas, userEvent }) => {
    const before = latestDatabase().entries.length;
    await canvas.findByRole("form", { name: "จดบันทึก" });
    const save = await canvas.findByRole("button", { name: "บันทึก" });
    save.click();
    save.click();
    await waitFor(async () => {
      await expect(latestDatabase().entries).toHaveLength(before + 1);
      await expect(canvas.queryByRole("dialog")).not.toBeInTheDocument();
    });
    await expect(latestDatabase().entries.at(-1)?.date).toBe("2026-01-03");
    await userEvent.click(
      await canvas.findByRole("button", { name: "จดใหม่" }),
    );
    const reopened = within(
      await canvas.findByRole("form", { name: "จดบันทึก" }),
    );
    await expect(reopened.getByLabelText("วันที่")).toHaveAttribute(
      "data-value",
      today(),
    );
  },
};
export const RepeatedSaveOnceDark: Story = {
  ...RepeatedSaveOnce,
  globals: { theme: "dark" },
};

/** Two synchronous submit events must append exactly one note. */
export const SingleNoteSubmission: Story = {
  play: async ({ canvas }) => {
    const form = await canvas.findByRole("form", { name: "จดบันทึก" });
    const before = latestDatabase().entries.length;
    form.dispatchEvent(
      new Event("submit", { bubbles: true, cancelable: true }),
    );
    form.dispatchEvent(
      new Event("submit", { bubbles: true, cancelable: true }),
    );
    await waitFor(async () =>
      expect(canvas.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    await expect(latestDatabase().entries).toHaveLength(before + 1);
  },
};
export const SingleNoteSubmissionDark: Story = {
  ...SingleNoteSubmission,
  globals: { theme: "dark" },
};

/** A project's income keeps its project preset on the backdated save and on the reopened form. */
export const FinanceIncomeReopen: Story = {
  args: { open: { kind: "income", date: "2026-01-03" } },
  parameters: {
    nextjs: { navigation: { pathname: "/owner/nn-x-delivery/finance" } },
  },
  play: async ({ canvas, userEvent, parameters }) => {
    const project = parameters.nextjs.navigation.pathname.includes("nn-x-prg")
      ? "nn-x-prg"
      : shopProject;
    const before = latestDatabase().entries.length;
    for (const [count, date] of [
      [1, "2026-01-03"],
      [2, today()],
    ] as const) {
      if (count > 1)
        await userEvent.click(
          await canvas.findByRole("button", { name: "จดใหม่" }),
        );
      await canvas.findByRole("form", { name: "จดบันทึก" });
      await userEvent.click(
        await canvas.findByRole("button", { name: "บันทึก" }),
      );
      await waitFor(async () => {
        await expect(latestDatabase().entries).toHaveLength(before + count);
        await expect(canvas.queryByRole("dialog")).not.toBeInTheDocument();
      });
      await expect(latestDatabase().entries.at(-1)).toMatchObject({
        kind: "income",
        date,
        values: { purpose: "project", project },
      });
    }
  },
};
export const FinanceIncomeReopenDark: Story = {
  ...FinanceIncomeReopen,
  globals: { theme: "dark" },
};
export const ParagonIncomeReopen: Story = {
  ...FinanceIncomeReopen,
  parameters: {
    nextjs: { navigation: { pathname: "/owner/nn-x-prg/finance" } },
  },
};
export const ParagonIncomeReopenDark: Story = {
  ...ParagonIncomeReopen,
  globals: { theme: "dark" },
};

/** PO เนื้อ:「ผู้ขาย / ผู้ให้บริการ」เริ่มที่ของใบล่าสุด · พิมพ์แล้วค้นชื่อที่เคยบันทึก เลือกแล้วเติมผู้รับออเดอร์ให้ ·
 *  ฟาร์มเนื้อเหนือถูกลบจากรายการที่จำไว้ จึงไม่ขึ้น */
export const PurchaseVendors: Story = {
  args: { open: { kind: "purchase" } },
  parameters: {
    db: forgetName(
      ["ฟาร์มเนื้อเหนือ", "ฟาร์มเนื้อสยาม"].reduce(
        (db, supplier) =>
          mutate(
            db,
            accountById("owner")!,
            "purchase",
            { supplier, supplierContact: "คุณวิภา" },
            "",
            today(),
          ),
        sampleDb,
      ),
      accountById("owner")!,
      "vendor",
      "ฟาร์มเนื้อเหนือ",
      today(),
    ),
  },
  play: async ({ canvas, userEvent }) => {
    const vendor = await canvas.findByRole("combobox", {
      name: /^ผู้ขาย \/ ผู้ให้บริการ/,
    });
    await expect(vendor).toHaveValue("ฟาร์มเนื้อสยาม");
    await userEvent.clear(vendor);
    await userEvent.type(vendor, "ฟาร์ม");
    await expect(canvas.getAllByRole("option")).toHaveLength(1);
    await userEvent.click(canvas.getByRole("option"));
    await expect(canvas.getByLabelText("ผู้รับออเดอร์")).toHaveValue("คุณวิภา");
  },
};

/** PO รมควัน:「ผู้ขาย / ผู้ให้บริการ」ค้นจากชื่อชุดเดียวกัน เริ่มที่โรงรมของ PO รมควันใบล่าสุด (สยามสโมค)
 *  ไม่ใช่ Chef House */
export const SmokeOrderVendor: Story = {
  args: { open: { kind: "smokeOrder" } },
  parameters: {
    db: mutate(
      sampleDb,
      accountById("owner")!,
      "smokeOrder",
      { smoker: "สยามสโมค", rawKg: "10" },
      "",
      today(),
    ),
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByLabelText(/^ผู้ขาย \/ ผู้ให้บริการ/),
    ).toHaveValue("สยามสโมค");
  },
};

/** PO เนื้อ always offers its meat, including a single configured kind. */
export const PurchaseSingleMeat: Story = {
  args: { open: { kind: "purchase" } },
  parameters: { db: seed },
};

/** Search and pick a configured meat; removed kinds are not offered on a new PO. */
export const PurchaseMeatChoices: Story = {
  args: { open: { kind: "purchase" } },
  parameters: {
    db: mutate(
      sampleDb,
      accountById("owner")!,
      "config",
      {
        meatTypes: JSON.stringify([
          { id: "meat", name: "เนื้อ" },
          { id: "meat-wagyu", name: "วากิว · ใบพาย" },
          { id: "meat-removed", name: "เนื้อที่เลิกใช้", removed: "1" },
        ]),
      },
      "",
      today(),
    ),
  },
};

/** จ่ายเงินที่ใส่ผู้ขายและยอดแล้ว: แถบขวาบอกค้างจ่าย Foodiva ก่อนจ่ายและหลังจ่าย */
export const PaySupplier: Story = {
  args: {
    open: { kind: "pay", values: { supplier: "Foodiva", amount: "50000" } },
  },
};

/** แก้ไขการจ่ายเงิน: 「ก่อนจ่าย」 ไม่นับการจ่ายครั้งที่กำลังแก้ ยอดหลังจ่ายจึงเท่ากับยอดค้างจ่ายในหน้า Accounting */
export const PayEdit: Story = {
  args: {
    open: {
      editId: liveEntries(sampleDb).find(
        (e) => e.kind === "pay" && e.values.supplier,
      )!.id,
    },
  },
};

/** บันทึกสั้น (md, คอลัมน์เดียว ไม่มีแถบ 「ตัวเลขสรุป」): สาขารับเนื้อเข้าสาขา ·
 *  ช่องหลักว่างเป็นสีเหลือง ท้าย popup นับว่า ยังไม่ได้จด 1 ช่อง พิมพ์แล้วเปลี่ยนเป็น จดครบแล้ว */
export const ShortNote: Story = {
  args: { account: "saladaeng", open: { kind: "receive" } },
  parameters: { db: dbFor("saladaeng") },
};

/** จัดสรรเนื้อรมควัน (ปุ่ม「จัดสรร」ของแถว Foodiva ในหน้า Stock ของ Owner): หัว popup บอกเลข PO รมควัน ·
 *  ปลายทาง (สาขาหรือโปรเจกต์) · น้ำหนัก (กก.) เริ่มที่คงเหลือที่ Foodiva · การรับของ (เข้าสต๊อกสาขาทันที / รอสาขายืนยันรับ) */
export const MeatTransfer: Story = {
  args: {
    open: {
      kind: "transfer",
      lotId: shipments(sampleDb)[0].id,
      values: { qty: "14" },
    },
  },
};

/** จัดสรรเนื้อ (「จัดสรร」ในหน้า Stock ของ Owner): รายการ · ต้นทาง · ปลายทาง · น้ำหนัก ·
 *  แถบขวาบอกคงเหลือตอนนี้และหลังจัดสรรของต้นทางและปลายทาง (ติดลบเป็นสีเหลือง) */
export const PooledMeatTransfer: Story = {
  args: {
    open: {
      kind: "transfer",
      values: {
        meatType: "meat-cooked",
        item: "เนื้อรมควัน",
        from: "central",
        to: "ศาลาแดง",
        qty: "10",
      },
    },
  },
  parameters: { db: rawCookedStockDb(today()) },
};

/** จัดสรร กรองด้วยประเภท: เลือก「เนื้อ」แล้วช่องรายการเหลือแต่เนื้อ เปลี่ยนประเภทแล้วรายการที่เลือกไว้ถูกล้าง */
export const TransferByType: Story = {
  args: {
    open: {
      kind: "transfer",
      values: { meatType: "meat-cooked", item: "เนื้อรมควัน" },
    },
  },
  parameters: { db: rawCookedStockDb(today()) },
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await body.findByLabelText(/^ประเภท/));
    await userEvent.click(
      await body.findByRole("option", { name: "วัสดุบรรจุภัณฑ์" }),
    );
    await expect(body.getByLabelText(/^รายการ/)).toHaveValue("");
    await expect(body.getByLabelText(/^จำนวน/)).toBeVisible();
  },
};

/** ช่องหลักว่างทุกช่อง: Invoice เนื้อ ยังไม่ได้จดอะไร บันทึกได้ และนับไว้ท้าย popup */
export const AllCoreEmpty: Story = { args: { open: { kind: "meatInvoice" } } };

/** ส่งไปรม: น้ำหนักที่ส่งตั้งต้นเท่าที่ PO รมควันเหลือ (1,000 กก.) · กด 「เพิ่ม PO เนื้อ」
 *  เลือก PO แรก → 500 · เพิ่มอีก PO → 500 · บันทึกได้เมื่อรวมครบ (แถบขวาและท้าย popup บอกว่าขาดเท่าไร)
 *  ใส่น้ำหนักที่ส่งเกิน 1,000 เพื่อดูคำเตือนสีเหลืองในแถบขวา (ยังบันทึกได้) */
export const Dispatch: Story = {
  args: { open: { kind: "dispatch" } },
  parameters: { db: poDb() },
};

/** ส่งไปรม บรรทัด PO เนื้อรวมครบ 1,000 กก.: แถบขวาขึ้น ครบ สีเขียว บันทึกได้ */
export const DispatchBalanced: Story = {
  args: { open: dispatchOf("500", "500") },
  parameters: { db: poDb() },
};

/** ส่งไปรม บรรทัดรวมได้ 900 จาก 1,000 กก.: แถบขวาขึ้น ขาด 100 กก.
 *  ปุ่มบันทึกปิด และท้าย popup บอกเหตุผล */
export const DispatchShort: Story = {
  args: { open: dispatchOf("500", "400") },
  parameters: { db: poDb() },
};

/** ส่งไปรมจาก PO รมควันสองรายการ (เนื้อ → เนื้อรมควัน 80 กก. ส่งแล้ว 60, วากิว → วากิวรมควัน
 *  40 กก. ส่งครบ): 「รายการเนื้อใน PO รมควัน」 ตั้งต้นที่รายการแรกที่ยังเหลือ (1. เนื้อ → เนื้อรมควัน)
 *  น้ำหนักที่ส่งตั้งต้น 20 กก. · กด 「เพิ่ม PO เนื้อ」 แล้วเลือกได้ทีละรายการของ PO เนื้อ เฉพาะเนื้อดิบ
 *  ชนิดเดียวกับรายการที่ส่ง (ไม่มีวากิว) */
export const DispatchMultiLine: Story = {
  args: {
    open: { kind: "dispatch", lotId: shipments(multiLineDb).at(-1)!.id },
  },
  parameters: { db: multiLineDb },
  play: async ({ canvas, userEvent }) => {
    const form = within(await canvas.findByRole("form", { name: "จดบันทึก" }));
    await expect(
      form.getByLabelText(/รายการเนื้อใน PO รมควัน/),
    ).toHaveTextContent("1. เนื้อ → เนื้อรมควัน");
    await expect(form.getByLabelText(/^น้ำหนักที่ส่ง/)).toHaveValue("20");
    await userEvent.click(form.getByRole("button", { name: "เพิ่ม PO เนื้อ" }));
    await userEvent.click(form.getByLabelText("PO เนื้อ บรรทัด 1"));
    const options = await canvas.findAllByRole("option");
    await expect(
      options.some((o) =>
        /PO-\d+-0003 · เนื้อ · 30 กก\./.test(o.textContent ?? ""),
      ),
    ).toBe(true);
    await expect(options.some((o) => o.textContent?.includes("วากิว"))).toBe(
      false,
    );
  },
};

/** น้ำหนักหลังรมควัน: รอบส่งตั้งต้นที่รอบล่าสุดที่ยังไม่จด · พิมพ์น้ำหนักเพื่อดู Waste กก. และ %
 *  (ฐานคือที่ Chef House รับ 980 กก.) */
export const Smoked: Story = {
  args: { open: { kind: "smoked" } },
  parameters: { db: poDb(true) },
};

/** รับเนื้อที่โรงรมควัน: พิมพ์น้ำหนักรับเพื่อดู ตรงกับตอนส่ง หรือ ±X กก. จากที่ส่ง */
export const CmReceive: Story = {
  args: { open: { kind: "cmReceive" } },
  parameters: { db: poDb(true) },
};

/** สาขาจดยอดขายของตัวเอง (จากปุ่มบนหน้า Sales): ไม่มีช่องสาขา สาขาคือบัญชีที่เข้าใช้ */
export const SaleBranch: Story = {
  args: { account: "minburi", open: { kind: "sale" } },
  parameters: { db: dbFor("minburi") },
};

/** ยอดขายเมื่อ「รายการสินค้า」มีหลายสินค้า: เริ่มที่บรรทัดเดียว เลือกสินค้าแรกไว้ให้ ·
 *  「เพิ่มรายการ」เพิ่มบรรทัด (หายไปเมื่อทุกสินค้ามีบรรทัดแล้ว) สินค้าหนึ่งอยู่ได้บรรทัดเดียว ·
 *  บรรทัดเดียวลบไม่ได้ · พิมพ์จำนวนแล้วกล่อง「สต๊อกหลังบันทึก」ขึ้นใต้บรรทัด · มีช่อง「หลักฐานยอดขาย」 */
export const SaleProducts: Story = {
  args: { account: "minburi", open: { kind: "sale" } },
  parameters: productsStory,
};

/** ยอดขายหลายสินค้า: สองบรรทัด กล่อง「สต๊อกหลังบันทึก」บอกว่าตัดและเหลือเท่าไรต่อรายการ ณ วันที่ของฟอร์ม ·
 *  เนื้อไม่มีตัวเลข ขึ้นว่า「ไม่ตัดอัตโนมัติ」 */
export const SaleSeveral: Story = {
  args: {
    account: "minburi",
    open: {
      kind: "sale",
      values: { boxes: "20", "product.tube": "5", lineMan: "7100" },
    },
  },
  parameters: productsStory,
};

/** A catalogue refresh removes an open row without dereferencing a missing field. */
export const SaleProductRemoved: Story = {
  ...SaleSeveral,
  play: async ({ canvas }) => {
    await canvas.findByRole("combobox", { name: "สินค้า บรรทัด 2" });
    const db = latestDatabase();
    await saveDatabase(
      mutate(
        db,
        accountById("owner")!,
        "config",
        {
          products: JSON.stringify(
            JSON.parse(db.config.products).map((row: { id: string }) =>
              row.id === "tube" ? { ...row, removed: true } : row,
            ),
          ),
        },
        "",
        today(),
      ),
    );
    await waitFor(async () => {
      await expect(
        canvas.queryByRole("combobox", { name: "สินค้า บรรทัด 2" }),
      ).not.toBeInTheDocument();
      await expect(
        canvas.getByRole("combobox", { name: "สินค้า บรรทัด 1" }),
      ).toBeVisible();
    });
  },
};
export const SaleProductRemovedDark: Story = {
  ...SaleProductRemoved,
  globals: { theme: "dark" },
};

/** แก้ไขยอดขายที่จดไว้: เปิดมาบรรทัดละสินค้าที่บันทึกมีจำนวน · 「เหลือ」ไม่นับยอดขายนี้ซ้ำ
 *  (ยังไม่แก้อะไร ตัวเลขเหลือเท่ากับในหน้า Stock) */
export const SaleEdit: Story = {
  args: {
    account: "minburi",
    open: {
      editId: liveEntries(productsDb).findLast((e) => e.kind === "sale")!.id,
    },
  },
  parameters: productsStory,
};

/** ขายเกินสต๊อก: 「เหลือ」ติดลบเป็นสีแดง บันทึกได้ตามปกติ ไม่มีคำเตือน (V2-RUL-05) */
export const SaleBelowZero: Story = {
  args: {
    account: "minburi",
    open: { kind: "sale", values: { boxes: "1000", "product.tube": "400" } },
  },
  parameters: productsStory,
};

/** สาขา: จ่ายเงินได้เฉพาะหมวดของสาขา */
export const PayBranch: Story = {
  args: { account: "saladaeng" },
  parameters: { db: dbFor("saladaeng") },
};

/** กล่องแจกเมื่อขายหลายอย่าง: จำนวนของแต่ละสินค้าและสินค้าสำเร็จรูปอยู่ใต้ชื่อ */
export const GiftProducts: Story = {
  args: { account: "minburi", open: { kind: "influencerBox" } },
  parameters: productsStory,
};

/** กล่องแจก: จดได้หลายคนในฟอร์มเดียว แถวละคน ปุ่ม「เพิ่มอีกคน」เพิ่มแถว แถวที่ว่างทั้งแถวไม่ถูก
 *  บันทึก · บันทึกแล้วได้บันทึกแยกคนละรายการ (การแก้ไขยังเป็นฟอร์มของคนเดียว) */
export const GiftBoxes: Story = {
  args: { account: "saladaeng", open: { kind: "influencerBox" } },
  parameters: { db: dbFor("saladaeng") },
  play: async ({ canvas, userEvent }) => {
    const people = [
      ["@kinkubnong", "2", "60"],
      ["@eatwithme", "1", ""],
      ["@foodie.bkk", "1", "45"],
    ];
    for (const [index, [name, boxes, fee]] of people.entries()) {
      if (index)
        await userEvent.click(
          canvas.getByRole("button", { name: "เพิ่มอีกคน" }),
        );
      await userEvent.type(
        canvas.getAllByLabelText(/^ชื่ออินฟลูเอนเซอร์/)[index],
        name,
      );
      await userEvent.type(
        canvas.getAllByLabelText(/^กล่องมาตรฐาน/)[index],
        boxes,
      );
      if (fee)
        await userEvent.type(canvas.getAllByLabelText(/^ค่าส่ง/)[index], fee);
    }
  },
};

/** แก้ไขการส่งไปรม: ฟอร์มเดิมพร้อมค่าที่จดไว้ บรรทัดใต้ชื่อบอกว่าแก้บันทึกของวันไหน
 *  (PO เนื้อ / PO รมควัน เปิดเป็นเอกสาร PO ดู PoDocumentDialog) */
export const Edit: Story = {
  args: {
    open: {
      editId: liveEntries(sampleDb).find((e) => e.kind === "dispatch")!.id,
    },
  },
};

/** บันทึกค่าใช้จ่าย (Accounting, บันทึกยาว lg): ประเภทสินค้า รายการ ผู้ขาย Project พิมพ์ใหม่หรือเลือกจากที่เคยจด ·
 *  ช่องรายการเลือกได้จากวัสดุ (มีรหัส MAT-) และชื่อที่เคยจด (ไม่มีรหัส) · พิมพ์ชื่อวัสดุเห็นรหัสของวัสดุนั้น
 *  ทั้งใต้ช่องและในแถบขวา พิมพ์ 「กระดาษ A4」 หรือชื่อใหม่ไม่มีรหัส ·
 *  เลือก โปรเจกต์ แล้วช่อง Project ขึ้นมา (บริษัทส่วนกลาง ไม่มีช่องนี้) ·
 *  คลัง: บริษัทส่วนกลางเป็นคลังกลาง โปรเจกต์ของร้านเลือกสาขา โปรเจกต์อื่นไม่มีช่องนี้ ·
 *  ที่มาเริ่มที่ 「เงินโอน」 ไม่มี 「เงินสดย่อย」 */
export const Expense: Story = {
  args: {
    open: {
      kind: "expense",
      values: {
        itemType: "วัสดุบรรจุภัณฑ์",
        item: "กระดาษ A4",
        qty: "5",
        amount: "1250",
        status: "pending",
      },
    },
  },
};

/** ค่าใช้จ่ายของวัสดุ: ชื่อตรงกับวัสดุใน Settings ได้รหัสของวัสดุนั้น (MAT- · เดิม) เข้าคลังกลาง */
export const ExpenseOfMaterial: Story = {
  args: {
    open: {
      kind: "expense",
      values: { itemType: "วัสดุบรรจุภัณฑ์", item: "ถุงซีลเนื้อ", qty: "500" },
    },
  },
};

/** เลือกประเภทสินค้าแล้ว ช่องรายการเหลือแค่ของประเภทนั้น: 「วัตถุดิบ」 เห็นข้าวเหนียวดิบ ไม่เห็นกล่องบรรจุ
 *  (วัสดุบรรจุภัณฑ์) · ชื่อที่เคยจดขึ้นตามประเภทที่จดไว้ · ยังพิมพ์ชื่อนอกรายการได้ */
export const ExpenseItemsOfType: Story = {
  args: { open: { kind: "expense", values: { itemType: "วัตถุดิบ" } } },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole("combobox", { name: /^รายการ/ }),
    );
    await expect(
      canvas.getByRole("option", { name: /ข้าวเหนียวดิบ/ }),
    ).toBeInTheDocument();
    await expect(
      canvas.queryByRole("option", { name: /กล่องบรรจุ/ }),
    ).toBeNull();
  },
};

/** บันทึกไม่ผ่าน: ยอดที่ไม่ใช่ตัวเลข กดบันทึกแล้วข้อความที่เว็บไม่รับอยู่เหนือแถบปุ่ม เห็นเสมอไม่ต้องเลื่อนหา */
export const SaveError: Story = {
  args: {
    open: {
      kind: "expense",
      values: { ...Expense.args?.open?.values, amount: "1,250 บาท" },
    },
  },
  play: async ({ canvas, userEvent }) =>
    userEvent.click(await canvas.findByRole("button", { name: "บันทึก" })),
};

/** กด 「ลบ」: ถามก่อนลบ บอกว่ากำลังลบบันทึกไหน ผลที่ตามมา และเริ่มที่ปุ่ม ยกเลิก ·
 *  ยืนยันแล้วจึงลบ (toast มี 「เลิกทำ」 เหมือนเดิม) */
export const ConfirmDelete: Story = {
  args: { open: undefined, remove: "pay" },
};

/** ลบการส่งไปรม: บันทึกที่ไม่มียอดเงิน สรุปเหลือ 3 บรรทัด */
export const ConfirmDeleteDispatch: Story = {
  args: { open: undefined, remove: "dispatch" },
};

/** จอ 390px: ฟอร์มเต็มจอ ช่องเรียงคอลัมน์เดียว 「ตัวเลขสรุป」 เป็นกล่องท้ายฟอร์ม ปุ่มบันทึกอยู่ล่างจอเสมอ */
export const Phone: Story = { ...PaySupplier, ...phone };

/** จอ 390px: บันทึกสั้นเต็มจอ แถบปุ่มอยู่ล่างจอเสมอ */
export const PhoneShortNote: Story = {
  ...ShortNote,
  ...phone,
  parameters: { ...ShortNote.parameters, ...phone.parameters },
};

/** จอ 390px: บรรทัด PO เนื้อของการส่งไปรม · 「ตัวเลขสรุป」 เป็นกล่องท้ายฟอร์มเหนือแถบปุ่ม */
export const PhoneDispatch: Story = {
  ...DispatchShort,
  ...phone,
  parameters: { ...DispatchShort.parameters, ...phone.parameters },
};

/** จอ 390px: บรรทัดสินค้าของยอดขายและกล่อง「สต๊อกหลังบันทึก」 ไม่มีการเลื่อนแนวนอน */
export const PhoneSale: Story = {
  ...SaleBelowZero,
  ...phone,
  parameters: { ...SaleBelowZero.parameters, ...phone.parameters },
};

/** จอ 390px: ถามก่อนลบเป็น bottom sheet ชิดล่างจอ ไม่เต็มจอ ปุ่มกว้างเท่ากัน */
export const PhoneConfirmDelete: Story = { ...ConfirmDelete, ...phone };

/** 「+ เพิ่มสินค้า」 ท้ายรายการของค่าใช้จ่าย: ฟอร์มเพิ่มเปิดซ้อน ชื่อมาจากที่พิมพ์ ประเภทจากประเภทสินค้า ·
 *  บันทึกแล้วกลับมาที่ค่าใช้จ่าย เลือกรายการใหม่ให้ ค่าที่พิมพ์ไว้อยู่ครบ */
export const ExpenseAddItem: Story = {
  args: {
    open: {
      kind: "expense",
      values: { itemType: "วัตถุดิบ", item: "ใบโหระพา", amount: "120" },
    },
  },
  play: async ({ canvas, userEvent }) => {
    const item = await canvas.findByRole("combobox", { name: /^รายการ/ });
    await userEvent.click(item);
    await userEvent.click(
      canvas.getByRole("option", { name: "+ เพิ่มสินค้า" }),
    );
    const form = within(
      await canvas.findByRole("dialog", { name: "เพิ่มสินค้า" }),
    );
    await expect(form.getByLabelText("ชื่อ")).toHaveValue("ใบโหระพา");
    await userEvent.type(form.getByLabelText("หน่วย"), "ถุง");
    await userEvent.click(form.getByRole("button", { name: "บันทึก" }));
    await waitFor(() =>
      expect(canvas.queryByRole("dialog", { name: "เพิ่มสินค้า" })).toBeNull(),
    );
    await expect(item).toHaveValue("ใบโหระพา");
    await expect(item).toHaveFocus();
    await expect(
      ingredientList(latestDatabase().config).find(
        (row) => row.name === "ใบโหระพา",
      ),
    ).toMatchObject({ unit: "ถุง" });
  },
};
export const ExpenseAddItemManager: Story = {
  ...ExpenseAddItem,
  args: { ...ExpenseAddItem.args, account: "manager" },
  parameters: { db: dbFor("manager") },
};

/** ฟอร์มเพิ่มที่เปิดค้างไว้ บนมือถือ */
export const ExpenseAddItemPhone: Story = {
  ...phone,
  args: ExpenseAddItem.args,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole("combobox", { name: /^รายการ/ }),
    );
    await userEvent.click(
      canvas.getByRole("option", { name: "+ เพิ่มสินค้า" }),
    );
  },
};

/** Manager จัดสรร: ไม่มีเนื้อให้เลือก */
export const TransferManager: Story = {
  args: { account: "manager", open: { kind: "transfer" } },
  parameters: { db: dbFor("manager") },
};
