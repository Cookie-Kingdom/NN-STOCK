import { useEffect } from "react";
import {
  directMeatDb,
  rawCookedDb,
  transferDb,
} from "../../../../.storybook/fixtures";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, waitFor, within } from "storybook/test";
import { Button } from "@/components/atoms/Button";
import { useEntryActions } from "@/components/organisms/shared/useEntryActions";
import { accountById, type AccountId } from "@/lib/accounts";
import { today } from "@/lib/format";
import { latestDatabase, saveDatabase } from "@/lib/persistence";
import {
  liveEntries,
  materialList,
  mutate,
  purchaseLots,
  seed,
  shipments,
  paragonProject,
  shopProject,
  type Database,
  type Entry,
  type NoteKind,
} from "@/lib/store";
import { Composer } from "./Composer";
import { WithWorkspace, dbFor, phone, sampleDb } from "./storyWorkspace";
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
 *  dispatch form's lines. With `sent`, one round of 1,000 kg that Chef House received as 980. */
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
 *  tube sold apart), มีนบุรี's stock as the sample has it, and a sale of both jotted today. */
const productsDb = (() => {
  const branch = accountById("minburi")!;
  const date = today();
  const bag = materialList(sampleDb)[0].id;
  const items = (...rows: [string, string][]) =>
    rows.map(([id, qty]) => ({ id, qty }));
  const db = mutate(
    sampleDb,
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
    },
    "",
    date,
  );
  return mutate(
    db,
    branch,
    "sale",
    {
      boxes: "24",
      "product.tube": "6",
      "qty.box.lineMan": "24",
      lineMan: "8200",
    },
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

/** บันทึกรายจ่ายจาก Finance ของ Paragon: รายจ่ายของ เริ่มที่ Nerdnuea x Paragon */
export const ParagonExpense: Story = {
  args: { open: { kind: "expense" } },
  parameters: {
    nextjs: { navigation: { pathname: "/owner/paragon/finance" } },
  },
};

/** ชำระยอดค้าง (lg) วางแบบฟอร์มรายจ่าย: ประเภทบิล · ประเภท · ยอดจ่าย · … · ผู้ขาย / ร้านค้า ·
 *  「เพิ่มเติม」 วางแบบรายจ่าย (ยอดบิลเต็ม (จ่ายบางส่วน) ในตาราง เอกสารแนบและหมายเหตุแถวละช่อง) · ช่องหลัก (ประเภท ยอดจ่าย) สีเหลืองเมื่อว่าง บันทึกได้ทั้งที่ว่าง ท้าย popup นับช่องที่ยังไม่ได้จด ·
 *  แถบขวา 「ตัวเลขสรุป」 คิดยอดค้างจ่ายผู้ขายก่อนและหลังจ่ายเมื่อใส่ผู้ขาย ·
 *  ใส่ยอดติดลบแล้วกดบันทึกเพื่อดูข้อความที่เว็บไม่รับ ·
 *  「ประเภทบิล」 ตัวเลือกเดียวกับฟอร์มบันทึกรายจ่าย เริ่มที่เงินโอน เว้นว่างได้ */
export const Pay: Story = {};

/** Repeated clicks save once, on the form's date; a fresh open uses today. No form has
 *  「บันทึกและจดต่อ」. */
export const RepeatedSaveOnce: Story = {
  args: {
    open: { kind: "pay", date: "2026-01-03", values: { amount: "123" } },
  },
  play: async ({ canvas, userEvent }) => {
    const before = latestDatabase().entries.length;
    const form = await canvas.findByRole("form", { name: "จดบันทึก" });
    await expect(
      within(form).queryByRole("button", { name: "บันทึกและจดต่อ" }),
    ).not.toBeInTheDocument();
    const save = within(form).getByRole("button", { name: "บันทึก" });
    save.click();
    save.click();
    await waitFor(async () => {
      await expect(latestDatabase().entries).toHaveLength(before + 1);
      await expect(form).not.toBeInTheDocument();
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

/** บันทึกรายรับจาก Finance ของโปรเจกต์: รายรับของ เริ่มที่โปรเจกต์นั้น (บริษัทกับโปรเจกต์อยู่ช่องเดียว
 *  แบบรายจ่ายของ) · ยอดรับอยู่กลุ่มแรก รับจาก และรายละเอียด อยู่ในกลุ่ม เพิ่มเติม */
export const FinanceIncome: Story = {
  args: {
    open: {
      kind: "income",
      date: "2026-01-03",
      values: {
        incomeType: "other",
        reference: "INV-SP-0102",
        item: "สาขาศาลาแดง",
        amount: "5000",
      },
    },
  },
  parameters: {
    nextjs: { navigation: { pathname: "/owner/delivery/finance" } },
  },
  play: async ({ canvas, userEvent, parameters }) => {
    const project = parameters.nextjs.navigation.pathname.includes("paragon")
      ? paragonProject
      : shopProject;
    const before = latestDatabase().entries.length;
    const form = await canvas.findByRole("form", { name: "จดบันทึก" });
    await userEvent.click(within(form).getByRole("button", { name: "บันทึก" }));
    await waitFor(async () => {
      await expect(latestDatabase().entries).toHaveLength(before + 1);
      await expect(form).not.toBeInTheDocument();
    });
    await expect(latestDatabase().entries.at(-1)).toMatchObject({
      kind: "income",
      date: "2026-01-03",
      values: { purpose: "project", project },
    });
  },
};
export const FinanceIncomeDark: Story = {
  ...FinanceIncome,
  globals: { theme: "dark" },
};
export const ParagonIncome: Story = {
  ...FinanceIncome,
  parameters: {
    nextjs: { navigation: { pathname: "/owner/paragon/finance" } },
  },
};
export const ParagonIncomeDark: Story = {
  ...ParagonIncome,
  globals: { theme: "dark" },
};

/** PO เนื้อ: ช่อง「ผู้ขาย」เป็นรายการให้เลือก (ค้นหาได้) จาก「รายชื่อผู้ขาย」ใน Settings:
 *  Foodiva และสยามมีท เริ่มที่ Foodiva (รายแรก) · ฟาร์มเนื้อเหนือถูกลบแล้ว จึงไม่อยู่ในรายการ */
export const PurchaseSuppliers: Story = {
  args: { open: { kind: "purchase" } },
  parameters: {
    db: mutate(
      sampleDb,
      accountById("owner")!,
      "config",
      {
        suppliers: JSON.stringify([
          { id: "foodiva", name: "Foodiva", contact: "", address: "" },
          { id: "sup-siam", name: "สยามมีท", contact: "", address: "" },
          {
            id: "sup-north",
            name: "ฟาร์มเนื้อเหนือ",
            contact: "",
            address: "",
            removed: "1",
          },
        ]),
      },
      "",
      today(),
    ),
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
          { id: "meat", name: "เนื้อ", unit: "กก." },
          { id: "meat-wagyu", name: "วากิว · ใบพาย", unit: "กก." },
          {
            id: "meat-removed",
            name: "เนื้อที่เลิกใช้",
            unit: "กก.",
            removed: "1",
          },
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

/** แก้ไขการจ่ายเงิน: 「ก่อนจ่าย」 ไม่นับการจ่ายครั้งที่กำลังแก้ ยอดหลังจ่ายจึงเท่ากับยอดค้างจ่ายในหน้า Finance */
export const PayEdit: Story = {
  args: {
    open: {
      editId: liveEntries(sampleDb).find(
        (e) => e.kind === "pay" && e.values.supplier,
      )!.id,
    },
  },
};

/** ชำระยอดค้างของ PO (ปุ่ม「ชำระยอดค้าง」ของแถวในแท็บค้างชำระของ Accounting): ข้อมูลของแถว
 *  อ่านอย่างเดียว (ยอดค้างเต็มยอดของ PO และคงเหลือ) · กรอกแค่วันที่และยอดชำระ ซึ่งเรียงตรงกัน ·
 *  เกินคงเหลือหรือไม่เกิน 0 บันทึกไม่ได้ */
export const PayPo: Story = {
  args: {
    open: {
      kind: "pay",
      values: {
        category: "meat",
        supplier: "Foodiva",
        poLotId: purchaseLots(sampleDb)[0].id,
        amount: "10000",
      },
    },
  },
  play: async ({ canvas, userEvent }) => {
    const form = within(await canvas.findByRole("form", { name: "จดบันทึก" }));
    const amount = form.getByLabelText("ยอดชำระ");
    await expect(form.getByText("ใบสั่งซื้อ")).toBeVisible();
    await expect(form.getByText("คงเหลือ")).toBeVisible();
    // The date and the amount line up: cells of one grid column, same left edge and width.
    const cell = (el: HTMLElement) => {
      let x = el;
      while (x.parentElement && !x.parentElement.classList.contains("grid"))
        x = x.parentElement;
      return x.getBoundingClientRect();
    };
    const day = cell(form.getByLabelText("วันที่"));
    const box = cell(amount);
    await expect(Math.round(box.left)).toBe(Math.round(day.left));
    await expect(Math.round(box.width)).toBe(Math.round(day.width));
    await expect(form.queryByLabelText("ประเภท")).toBeNull();
    const save = form.getByRole("button", { name: "บันทึก" });
    await expect(save).toBeEnabled();
    await userEvent.clear(amount);
    await userEvent.type(amount, "999999");
    await expect(save).toBeDisabled();
  },
};

/** แก้ไขการชำระของ PO (ปุ่ม「แก้ไข」ในตารางรายการปิดยอด): ฟอร์มเดียวกัน ยอดค้างไม่นับการจ่ายที่กำลังแก้ */
export const PayPoEdit: Story = {
  args: {
    open: {
      editId: liveEntries(sampleDb).find(
        (e) => e.kind === "pay" && e.values.poLotId,
      )!.id,
    },
  },
  play: async ({ canvas }) => {
    const form = within(await canvas.findByRole("form", { name: "จดบันทึก" }));
    await expect(form.getByLabelText("ยอดชำระ")).toBeVisible();
    // คงเหลือ leaves out the payment being edited: the whole PO again.
    const rows = within(form.getByLabelText("รายการค้างชำระ"));
    await expect(rows.getByText("คงเหลือ").nextSibling).toHaveTextContent(
      "24,000.00",
    );
  },
};

/** บันทึกสั้น (md, สองคอลัมน์ ไม่มีแถบ 「ตัวเลขสรุป」): สาขารับเนื้อเข้าสาขา ·
 *  ช่องหลักว่างเป็นสีเหลือง ท้าย popup นับว่า ยังไม่ได้จด 1 ช่อง พิมพ์แล้วเปลี่ยนเป็น จดครบแล้ว */
export const ShortNote: Story = {
  args: { account: "saladaeng", open: { kind: "receive" } },
  parameters: { db: dbFor("saladaeng") },
};

/** ย้ายเนื้อรมควัน (ปุ่ม「ย้าย」ของแถว Foodiva ในหน้า Stock ของ Owner): หัว popup บอกเลข PO รมควัน ·
 *  สาขาปลายทาง · น้ำหนัก (กก.) เริ่มที่คงเหลือที่ Foodiva · ไม่มีช่องการรับของ: สาขากด「รับของ」เมื่อของถึง ·
 *  ปุ่ม「เก็บร่าง」และ「ยืนยันย้ายของ」 */
export const MeatTransfer: Story = {
  args: {
    open: {
      kind: "transfer",
      lotId: shipments(sampleDb)[0].id,
      values: { qty: "14" },
    },
  },
};

/** The 「ตัวเลขสรุป」 of a rail form shown at this width: the rail on desktop, else the strip. */
const railOf = (form: ReturnType<typeof within>) =>
  within(
    form
      .getAllByLabelText("ตัวเลขสรุป")
      .find((panel: HTMLElement) => panel.checkVisibility())!,
  );

/** ย้ายของ ยังไม่ได้กรอก: แถบขวา 「ตัวเลขสรุป」 มีทุกแถว (จำนวนที่ย้าย · ต้นทาง · ปลายทาง)
 *  ค่าเป็น 「—」 จนกว่าจะเลือกช่องที่ต้องใช้ */
export const EmptyTransfer: Story = {
  args: { open: { kind: "transfer" } },
  play: async ({ canvas }) => {
    const form = within(await canvas.findByRole("form", { name: "จดบันทึก" }));
    const rail = railOf(form);
    await expect(rail.getByText("จำนวนที่ย้าย").nextSibling).toHaveTextContent(
      "—",
    );
    await expect(
      rail.getByText("ปลายทาง หลังย้าย").nextSibling,
    ).toHaveTextContent("—");
  },
};

/** ย้ายของ: แถบขวา 「ตัวเลขสรุป」 บอกจำนวนที่ย้าย แล้วยอดที่ต้นทางและปลายทาง มีอยู่ / หลังย้าย
 *  ยอดที่ลดเป็นสีแดง ยอดที่เพิ่มเป็นสีเขียว · ใส่จำนวนเกินที่ต้นทางมี ขึ้น 「ไม่เพียงพอ」 ทั้งในแถบและใต้ช่องจำนวน
 *  และกด「ยืนยันย้ายของ」ไม่ได้ */
export const ItemTransfer: Story = {
  args: {
    open: {
      kind: "transfer",
      values: { item: "ถุงกระดาษ", from: "central", to: "ศาลาแดง", qty: "5" },
    },
  },
  play: async ({ canvas, userEvent }) => {
    const form = within(await canvas.findByRole("form", { name: "จดบันทึก" }));
    const rail = railOf(form);
    await expect(rail.getByText("ต้นทาง มีอยู่")).toBeInTheDocument();
    await expect(rail.getByText("ปลายทาง มีอยู่")).toBeInTheDocument();
    await expect(rail.getByText("ปลายทาง หลังย้าย").nextSibling).toHaveClass(
      "text-success",
    );
    const amount = form.getByLabelText(/^จำนวน/);
    await userEvent.clear(amount);
    await userEvent.type(amount, "999999");
    await waitFor(() =>
      expect(rail.getByText("ต้นทาง หลังย้าย").nextSibling).toHaveTextContent(
        "ไม่เพียงพอ",
      ),
    );
    await expect(form.getByText(/^ไม่เพียงพอ · ต้นทางมี/)).toBeInTheDocument();
    await expect(
      form.getByRole("button", { name: "ยืนยันย้ายของ" }),
    ).toBeDisabled();
  },
};

/** ย้ายเนื้อที่เพิ่มโดยตรง (ปุ่ม「ย้าย」ใต้ เพิ่มโดยตรง ในหน้า Stock ของ Owner): รายการขึ้นชื่อเนื้อ
 *  ต้นทางเป็นคลังกลาง · แถบขวาบอกยอดที่คลังกลางและสาขาปลายทาง มีอยู่ / หลังย้าย */
export const DirectMeatTransfer: Story = {
  args: {
    open: {
      kind: "transfer",
      values: { meatType: "meat-cooked", qty: "20", to: "ศาลาแดง" },
    },
  },
  parameters: { db: directMeatDb(today()) },
  play: async ({ canvas }) => {
    const form = within(await canvas.findByRole("form", { name: "จดบันทึก" }));
    await expect(form.getByLabelText(/^รายการ/)).toHaveValue("เนื้อรมควัน");
    const rail = railOf(form);
    await expect(rail.getByText("ต้นทาง มีอยู่").nextSibling).toHaveTextContent(
      "100 กก.",
    );
    await expect(
      rail.getByText("ต้นทาง หลังย้าย").nextSibling,
    ).toHaveTextContent("80 กก.");
    await expect(
      rail.getByText("ปลายทาง หลังย้าย").nextSibling,
    ).toHaveTextContent("20 กก.");
    await expect(
      form.getByRole("button", { name: "ยืนยันย้ายของ" }),
    ).toBeEnabled();
  },
};

/** ช่องหลักว่างทุกช่อง: Invoice Foodiva ยังไม่ได้จดอะไร บันทึกได้ และนับไว้ท้าย popup */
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

/** น้ำหนักหลังรมควัน: รอบส่งตั้งต้นที่รอบล่าสุดที่ยังไม่จด · พิมพ์น้ำหนักเพื่อดู Waste กก. และ %
 *  (ฐานคือที่ Chef House รับ 980 กก.) */
export const Smoked: Story = {
  args: { open: { kind: "smoked" } },
  parameters: { db: poDb(true) },
};

/** รับเนื้อที่ Chef House: พิมพ์น้ำหนักรับเพื่อดู ตรงกับตอนส่ง หรือ ±X กก. จากที่ส่ง */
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
 *  เนื้อไม่มีตัวเลข บอกให้ชั่งแล้วกรอกน้ำหนักที่ใช้ไปเองในหน้า Stock */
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

/** สาขา: จ่ายเงินได้เฉพาะประเภทของสาขา */
export const PayBranch: Story = {
  args: { account: "saladaeng" },
  parameters: { db: dbFor("saladaeng") },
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

/** บันทึกรายจ่าย (Accounting, บันทึกยาว lg) ประเภท วัสดุบรรจุภัณฑ์: รายการเลือกจาก
 *  「รายการวัสดุบรรจุภัณฑ์」 (วัตถุดิบ / สินทรัพย์ เลือกจากรายการของตัวเองใน Product) แสดงรหัส
 *  ของรายการที่เลือก · ช่อง จำนวน/น้ำหนัก มีหน่วยของรายการชิดซ้ายในช่อง · ไม่มีกลุ่ม 「เงิน」:
 *  ยอดจ่ายอยู่กับรายละเอียด (ไม่มีสถานะ: รายจ่ายจ่ายแล้วเสมอ เงินค้างจดเป็นค้างชำระ) ผู้ขาย / ร้านค้า และ รายละเอียด / สเปก อยู่ในกลุ่ม 「เพิ่มเติม」 ·
 *  เปลี่ยนประเภทแล้วรายการว่าง · ประเภทบิลเริ่มที่ 「เงินโอน」 */
export const Expense: Story = {
  args: {
    open: {
      kind: "expense",
      values: {
        itemType: "วัสดุบรรจุภัณฑ์",
        item: "กล่องบรรจุ",
        qty: "500",
        amount: "1250",
        purpose: "company",
        warehouse: "central",
      },
    },
  },
};

/** Searching cannot create an Accounting item or issue another code. */
export const ExistingExpenseItemsOnly: Story = {
  ...Expense,
  play: async ({ canvas, userEvent }) => {
    const item = await canvas.findByRole("combobox", { name: /^รายการ/ });
    await userEvent.clear(item);
    await userEvent.type(item, "ชื่อที่ยังไม่มีใน Product");
    await expect(canvas.queryByRole("option")).not.toBeInTheDocument();
  },
};

/** ประเภท อื่นๆ: พิมพ์ชื่อรายการเอง ไม่มีรหัส · ไม่มีช่อง รายละเอียด / สเปก, จำนวน, ผู้ขาย / ร้านค้า
 *  (ค่าแรง และ ค่าใช้จ่ายรายเดือน ก็เช่นกัน รายการของสองประเภทนี้ยังว่าง) */
export const ExpenseOther: Story = {
  args: {
    open: {
      kind: "expense",
      values: { itemType: "อื่นๆ", item: "กระดาษ A4", amount: "650" },
    },
  },
};

/** ค่าใช้จ่ายของวัสดุบรรจุภัณฑ์: ชื่อตรงกับวัสดุบรรจุภัณฑ์ใน Settings ได้รหัสของวัสดุบรรจุภัณฑ์นั้น (MAT-0003 · เดิม) ไม่ขยับสต๊อก */
export const ExpenseOfMaterial: Story = {
  args: {
    open: {
      kind: "expense",
      values: { itemType: "วัสดุบรรจุภัณฑ์", item: "ถุงซีลเนื้อ", qty: "500" },
    },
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

/** จอ 390px: ฟอร์มเต็มจอ ช่องเรียงคอลัมน์เดียว แถบ 「ตัวเลขสรุป」 อยู่ใต้หัว ปุ่มบันทึกอยู่ล่างจอเสมอ */
export const Phone: Story = { ...PaySupplier, ...phone };

/** จอ 390px: บันทึกสั้นเต็มจอ แถบปุ่มอยู่ล่างจอเสมอ */
export const PhoneShortNote: Story = {
  ...ShortNote,
  ...phone,
  parameters: { ...ShortNote.parameters, ...phone.parameters },
};

/** จอ 390px: บรรทัด PO เนื้อของการส่งไปรม · แถบ 「ตัวเลขสรุป」 อยู่ใต้หัว */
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

const noteOf = (match: (e: Entry) => boolean) =>
  liveEntries(sampleDb).findLast(match)!.id;

/** รายละเอียดแบบล็อก (ปุ่มตาในตารางบัญชี, `ws.view`): ค่าใช้จ่ายที่จดเอง · ฟอร์มเดียวกับแก้ไข
 *  แต่ช่องล็อก แสดงเป็นค่าในกล่องไม่มีลูกศร · ปิดด้วย ✕ · ปุ่ม ลบ / แก้ไข · กดแก้ไขแล้วช่องปลดล็อก
 *  หัวเปลี่ยนเป็น 「แก้ไข: …」 ปุ่มเปลี่ยนเป็น ยกเลิก / บันทึก ทั้งสองปุ่มกลับมาที่รายละเอียด
 *  (บันทึกสำเร็จ toast เขียว · ไม่ได้เปลี่ยนอะไร toast น้ำเงิน · ผิดพลาด toast แดง) */
export const LockedExpense: Story = {
  args: {
    open: {
      editId: noteOf(
        (e) => e.kind === "expense" && e.values.item === "กระดาษ A4",
      ),
      locked: true,
    },
  },
};

export const LockedExpenseDark: Story = {
  ...LockedExpense,
  globals: { theme: "dark" },
};

/** รายละเอียดแบบล็อก: รายรับที่จดเอง (ฟอร์มสั้น md สองคอลัมน์) */
export const LockedIncome: Story = {
  args: { open: { editId: noteOf((e) => e.kind === "income"), locked: true } },
};

/** รายละเอียดแบบล็อก: ชำระยอดค้างให้ผู้ขาย มีแถบ 「ตัวเลขสรุป」 ใต้หัว */
export const LockedPay: Story = {
  args: {
    open: {
      editId: noteOf((e) => e.kind === "pay" && !!e.values.supplier),
      locked: true,
    },
  },
};

/** รายละเอียดแบบล็อก: แถว 「ค่าใช้จ่ายสาขา」 ในบัญชีรายรับรายจ่าย (จากยอดขายของสาขา) เปิดเป็น
 *  ฟอร์มรายจ่าย กรอกค่าจากแถว อ่านอย่างเดียว ไม่มีปุ่ม แก้ไข / ลบ / บันทึก ปิดด้วย ✕ เท่านั้น
 *  แถว 「ค่าส่งกล่องแจก」 (จากกล่องแจกของสาขา) และแถวการจ่ายเงิน (`pay`: จ่าย PO, จ่ายจาก Finance,
 *  จ่ายของสาขา; สถานที่คือสาขาของการจ่าย เอกสารแนบขึ้นเป็นชื่อไฟล์) เปิดแบบเดียวกัน */
export const LockedSaleExpense: Story = {
  args: {
    open: {
      kind: "expense",
      date: liveEntries(sampleDb).findLast((e) => e.kind === "sale")!.date,
      locked: true,
      values: {
        source: "transfer",
        itemType: "อื่นๆ",
        item: "ค่าใช้จ่ายสาขา",
        amount: "150",
        purpose: "project",
        project: shopProject,
        warehouse: "ศาลาแดง",
      },
    },
  },
  play: async ({ canvas }) => {
    const form = within(await canvas.findByRole("form", { name: "จดบันทึก" }));
    for (const name of ["แก้ไข", "ลบ", "บันทึก", "ยกเลิก"])
      await expect(
        form.queryByRole("button", { name }),
      ).not.toBeInTheDocument();
    await expect(form.getByText("ค่าใช้จ่ายสาขา")).toBeInTheDocument();
  },
};

/** รายละเอียดแบบล็อก: แถว PO เนื้อ · เอกสาร PO ล็อกตลอด ไม่มีปุ่มแก้ไขหรือบันทึก
 *  มี ปิด / เปิด PO (ไปหน้า Lots) / พิมพ์ */
export const LockedPurchase: Story = {
  args: {
    open: { editId: noteOf((e) => e.kind === "purchase"), locked: true },
  },
};

/** รายละเอียดแบบล็อก: แถว PO รมควัน (ล็อกตลอด, เปิด PO) */
export const LockedSmokeOrder: Story = {
  args: {
    open: { editId: noteOf((e) => e.kind === "smokeOrder"), locked: true },
  },
};

/** จอ 390px: รายละเอียดแบบล็อกเต็มจอ ช่องคอลัมน์เดียว ปุ่มอยู่ล่างจอ */
export const PhoneLockedExpense: Story = { ...LockedExpense, ...phone };

/** T09–T12: 100 kg of direct meat, 20 kg sent to ศาลาแดง awaiting its receipt, 10 kg received
 *  short two days ago, a draft to มีนบุรี (`transferDb`). */
const moves = transferDb(today());
const moveOf = (match: (e: Entry) => boolean) =>
  liveEntries(moves).findLast((e) => e.kind === "transfer" && match(e))!;
const awaited = moveOf((e) => e.values.qty === "20");

/** ย้ายของใหม่ (T09): ปุ่ม 「เก็บร่าง」 กับ 「ยืนยันย้ายของ」 · ช่องที่ต้องกรอกบอกไว้ใต้ช่อง
 *  (เลือกรายการ · เลือกต้นทาง · เลือกปลายทาง · กรอกจำนวน) · ยืนยันกดไม่ได้จนครบ
 *  แต่เก็บร่างได้ทั้งที่ยังไม่ครบ */
export const TransferDraft: Story = {
  args: { open: { kind: "transfer", values: { meatType: "meat-cooked" } } },
  parameters: { db: moves },
  play: async ({ canvas, userEvent }) => {
    const form = within(await canvas.findByRole("form", { name: "จดบันทึก" }));
    await expect(form.getByText("เลือกปลายทาง")).toBeInTheDocument();
    await expect(form.getByText("กรอกจำนวน")).toBeInTheDocument();
    await expect(
      form.getByRole("button", { name: "ยืนยันย้ายของ" }),
    ).toBeDisabled();
    const before = latestDatabase().entries.length;
    await userEvent.click(form.getByRole("button", { name: "เก็บร่าง" }));
    await waitFor(() =>
      expect(latestDatabase().entries).toHaveLength(before + 1),
    );
    await expect(latestDatabase().entries.at(-1)?.values.draft).toBe("1");
  },
};

/** เปิดร่างย้ายของ (จากกระดิ่ง 「ร่างย้ายของรอยืนยัน」): สรุป ย้าย / จาก → ไป ก่อนยืนยัน ·
 *  ใส่จำนวนแล้ว 「ยืนยันย้ายของ」 กดได้ เป็นการแก้ไขร่างให้ไม่เป็นร่าง */
export const TransferConfirmDraft: Story = {
  args: {
    open: { editId: moveOf((e) => e.values.draft === "1").id },
  },
  parameters: { db: moves },
  play: async ({ canvas, userEvent }) => {
    const form = within(await canvas.findByRole("form", { name: "จดบันทึก" }));
    const summary = within(form.getByLabelText("สรุปก่อนยืนยันย้ายของ"));
    await expect(summary.getByText(/สาขามีนบุรี/)).toBeInTheDocument();
    const confirm = form.getByRole("button", { name: "ยืนยันย้ายของ" });
    await expect(confirm).toBeDisabled();
    await userEvent.type(form.getByLabelText(/^จำนวน/), "5");
    await expect(confirm).toBeEnabled();
    await userEvent.click(confirm);
    await waitFor(() =>
      expect(canvas.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    await expect(latestDatabase().entries.at(-1)?.kind).toBe("entryEdit");
  },
};

/** ยืนยันรับของ (T10) ของสาขาศาลาแดง: จำนวนที่รับเริ่มที่จำนวนที่ส่ง · ผู้รับต้องกรอก ·
 *  ใต้ช่องจำนวนที่รับบอก 「ส่ง n · รับ m · ขาด k」 ก่อนบันทึก · ไม่มีช่องผลตรวจส่วนต่าง (ของ Owner) */
export const TransferReceive: Story = {
  args: {
    account: "saladaeng",
    open: { kind: "transferReceive", values: { transferId: awaited.id } },
  },
  parameters: { db: dbFor("saladaeng", moves) },
  play: async ({ canvas, userEvent }) => {
    const form = within(await canvas.findByRole("form", { name: "จดบันทึก" }));
    await expect(form.getByText("ส่ง 20 · รับ 20 · ขาด 0")).toBeInTheDocument();
    await expect(form.queryByLabelText(/^ผลตรวจส่วนต่าง/)).toBeNull();
    await expect(form.getByRole("button", { name: "บันทึก" })).toBeDisabled();
    const got = form.getByLabelText(/^จำนวนที่รับ/);
    await userEvent.clear(got);
    await userEvent.type(got, "18");
    await expect(form.getByText("ส่ง 20 · รับ 18 · ขาด 2")).toBeInTheDocument();
    await userEvent.type(form.getByLabelText(/^ผู้รับ/), "น้องฝน");
    await expect(form.getByRole("button", { name: "บันทึก" })).toBeEnabled();
  },
};

/** Owner บันทึกแทนสาขา (T12): แถบ 「บันทึกแทนสาขาศาลาแดง」 บนฟอร์ม · บันทึกเป็นของสาขา
 *  ประวัติขึ้น 「Owner · แทน ผู้ดูแลสาขา …」 */
export const OwnerForBranch: Story = {
  args: {
    open: {
      kind: "transferReceive",
      asBranch: "ศาลาแดง",
      values: { transferId: awaited.id },
    },
  },
  parameters: { db: moves },
  play: async ({ canvas }) => {
    const form = within(await canvas.findByRole("form", { name: "จดบันทึก" }));
    await expect(form.getByText("บันทึกแทนสาขาศาลาแดง")).toBeInTheDocument();
  },
};

/** แก้ไขการรับของเมื่อสองวันก่อน (Owner): เหลือแค่ หมายเหตุ กับ ผลตรวจส่วนต่าง (ปิดค้างตรวจ) ·
 *  ต้องใส่ 「เหตุผลที่แก้」 ก่อนบันทึก */
export const ReceiptCheckWithReason: Story = {
  args: {
    open: {
      editId: liveEntries(moves).find((e) => e.kind === "transferReceive")!.id,
    },
  },
  parameters: { db: moves },
  play: async ({ canvas, userEvent }) => {
    const form = within(await canvas.findByRole("form", { name: "จดบันทึก" }));
    await expect(form.queryByLabelText(/^จำนวนที่รับ/)).toBeNull();
    await userEvent.type(
      form.getByLabelText(/^ผลตรวจส่วนต่าง/),
      "ตกหล่นระหว่างทาง",
    );
    const save = form.getByRole("button", { name: "บันทึก" });
    await expect(save).toBeDisabled();
    await expect(
      form.getByText("ใส่เหตุผลที่แก้รายการของวันก่อนหน้า"),
    ).toBeInTheDocument();
    await userEvent.type(form.getByLabelText(/^เหตุผลที่แก้/), "ตรวจแล้ว");
    await expect(save).toBeEnabled();
  },
};

/** รายละเอียดการจ่ายเงินในบัญชี (UX-12): ฟอร์มรายจ่ายอ่านอย่างเดียว มีปุ่ม 「ลบ」 (`deleteId`)
 *  กดแล้วขึ้นยืนยันการลบ */
export const LockedPayDeletable: Story = {
  args: {
    open: {
      kind: "expense",
      locked: true,
      deleteId: noteOf((e) => e.kind === "pay" && e.role === "owner"),
      values: { itemType: "ค่าขนส่ง", amount: "1200" },
    },
  },
  play: async ({ canvas, userEvent }) => {
    const form = within(await canvas.findByRole("form", { name: "จดบันทึก" }));
    await userEvent.click(form.getByRole("button", { name: "ลบ" }));
    await expect(
      await canvas.findByRole("alertdialog", { name: "ลบบันทึกนี้?" }),
    ).toBeInTheDocument();
  },
};
