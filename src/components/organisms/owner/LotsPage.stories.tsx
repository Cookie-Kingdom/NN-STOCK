import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import {
  WithWorkspace,
  dbFor,
  phone,
  wide,
  sampleDb,
} from "@/components/organisms/workspace/storyWorkspace";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import type { AccountId } from "@/lib/accounts";
import {
  liveEntries,
  mutate,
  purchaseLots,
  roundsOf,
  seed,
  shipments,
} from "@/lib/store";
import { latestDatabase } from "@/lib/persistence";
import {
  archivedLotDb,
  documentPageDb,
  attachedFilesDb,
  documentsDb,
  invoiceOverrideDb,
  oldLotsDb,
  overCapacityDb,
  renamedLotDb,
  meatTypesDb,
  multiLineDb,
  slicedDb,
  twoRoundsDb,
} from "./LotsPage.fixtures";
import { LotsPage } from "./LotsPage";
import { rawCookedStockDb } from "../../../../.storybook/fixtures";
import { today } from "@/lib/format";

/** The page with the composer's two openers spied on: the composer itself is the shell's. */
const Page = ({
  account,
  jot,
  edit,
}: {
  account: AccountId;
  jot: Workspace["jot"];
  edit: Workspace["edit"];
}) => (
  <WithWorkspace account={account}>
    {(ws) => <LotsPage ws={{ ...ws, jot, edit }} />}
  </WithWorkspace>
);

const meta = {
  title: "Organisms/Owner/LotsPage",
  component: Page,
  args: { account: "owner", jot: fn(), edit: fn() },
  argTypes: { account: { control: false } },
  parameters: { db: sampleDb },
} satisfies Meta<typeof Page>;

export default meta;
type Story = StoryObj<typeof meta>;

export const RawAndCooked: Story = {
  parameters: { db: rawCookedStockDb(today()) },
  play: async (context) => {
    const canvas = within(context.canvasElement);
    await pick(/SO-\d+-0001/)!(context);
    // The PO's pane fades in.
    await waitFor(() =>
      expect(canvas.getByText("เนื้อดิบที่ใช้", { exact: true })).toBeVisible(),
    );
    await expect(
      canvas.getByText("เนื้อปรุงสุกที่ได้", { exact: true }),
    ).toBeVisible();
    await expect(
      canvas.getByText("เนื้อรมควัน", { exact: true }),
    ).toBeVisible();
  },
};
export const RawAndCookedDark: Story = {
  ...RawAndCooked,
  globals: { theme: "dark" },
};

/** Presses a tab over the list, by the start of its name. */
const tab = (canvasElement: HTMLElement, name: string) =>
  userEvent.click(
    within(canvasElement).getByRole("radio", { name: new RegExp(`^${name}`) }),
  );

/** Opens the tab of a Lot or a PO (PO- numbers are PO เนื้อ), then presses its row, by its
 *  number (not its 「Archive」, named after it too): it opens on 「รายละเอียด」. */
const pick =
  (number: RegExp): Story["play"] =>
  async ({ canvasElement }) => {
    await tab(
      canvasElement,
      number.source.startsWith("PO-") ? "PO เนื้อ" : "PO รมควัน",
    );
    await userEvent.click(
      within(canvasElement).getByRole("button", {
        name: new RegExp(`^${number.source}`),
      }),
    );
    await expect(
      within(canvasElement).getByRole("radio", { name: "รายละเอียด" }),
    ).toHaveAttribute("aria-checked", "true");
  };

/** เปิดหน้ามาที่ตารางของแท็บ PO เนื้อ (2026-12-18) · แท็บทั้งห้า
 *  (PO เนื้อ / PO รมควัน / ใบเสนอราคา / ใบกำกับภาษี / ใบรับสินค้า) เหนือตาราง แสดงทีละกลุ่ม ·
 *  ปุ่มสร้าง PO สองปุ่มและเอกสารสามปุ่มอยู่บนสุดเสมอ · ตาราง: เลขที่ วันที่ ผู้ขาย เนื้อ ยอดเงิน
 *  การจ่ายเงิน สถานะ (ป้ายเหลือง = ยังไม่ได้จด) Archive · กดแถวเปิด PO */
export const Owner: Story = {
  play: async ({ canvasElement, args }) => {
    await expect(
      within(canvasElement).getByRole("radio", { name: /^PO เนื้อ/ }),
    ).toHaveAttribute("aria-checked", "true");
    await userEvent.click(
      within(canvasElement).getByRole("button", { name: "+ สร้าง PO รมควัน" }),
    );
    await expect(args.jot).toHaveBeenLastCalledWith({ kind: "smokeOrder" });
  },
};

/** PO รมควัน ที่จดครบ: รอบเดียว สามขั้นเป็นสีเขียว ✎ แก้ตัวเลขในการ์ด มีต้นทุนต่อ กก. และต่อกล่อง */
export const LotComplete: Story = { play: pick(/SO-\d+-0001/) };

/** PO รมควัน สองรอบ: รอบ 1 ครบสามขั้น รอบ 2 เพิ่งส่ง · กด「+ จดรับเนื้อที่โรงรมควัน」ของรอบ 2
 *  เปิดฟอร์มของรอบนั้น */
export const TwoRounds: Story = {
  parameters: { db: twoRoundsDb },
  play: async (context) => {
    const { canvasElement, args } = context;
    await pick(/SO-\d+-0002/)!(context);
    const lot = shipments(twoRoundsDb)[1];
    const second = roundsOf(twoRoundsDb, lot.id)[1].dispatch.id;
    const card = canvasElement.querySelector(`[data-round="${second}"]`);
    await userEvent.click(
      within(card as HTMLElement).getByRole("button", {
        name: /\+ จดรับเนื้อที่โรงรมควัน/,
      }),
    );
    await expect(args.jot).toHaveBeenLastCalledWith({
      kind: "cmReceive",
      lotId: lot.id,
      values: { dispatchId: second },
    });
  },
};

/** รอบที่ยังไม่ได้จดหลังรมควันมีแถบเหลือง「ต้องจดหลังรมควัน」เหนือสามขั้น: เนื้อรอบนั้นยังจัดสรร
 *  ไม่ได้ · กด「จดน้ำหนักหลังรมควัน」เปิดฟอร์มหลังรมควันของรอบนั้น */
export const SmokedNeeded: Story = {
  parameters: { db: twoRoundsDb },
  play: async (context) => {
    const { canvasElement, args } = context;
    await pick(/SO-\d+-0002/)!(context);
    const lot = shipments(twoRoundsDb)[1];
    const [first, second] = roundsOf(twoRoundsDb, lot.id).map(
      (round) => round.dispatch.id,
    );
    const card = (id: string) =>
      within(
        canvasElement.querySelector(`[data-round="${id}"]`) as HTMLElement,
      );
    await expect(card(first).queryByText("ต้องจดหลังรมควัน")).toBeNull();
    await userEvent.click(
      card(second).getByRole("button", { name: "จดน้ำหนักหลังรมควัน" }),
    );
    await expect(args.jot).toHaveBeenLastCalledWith({
      kind: "smoked",
      lotId: lot.id,
      values: { dispatchId: second },
    });
  },
};

/** ส่งเกินน้ำหนักที่ซื้อบริการรม: แถบเป็นสีเหลือง「เกิน 50 กก.」(เตือน ไม่ใช่ error) */
export const OverCapacity: Story = {
  parameters: { db: overCapacityDb },
  play: pick(/SO-\d+-0001/),
};

/** PO เนื้อ ที่ยังมีเนื้อรอรับ: กล่องเหลือง「เนื้อรอรับ 15 กก.」กด「รับเนื้อรอรับแล้ว」เปิดฟอร์มรับเนื้อรอรับ */
export const PurchaseOrder: Story = {
  play: async (context) => {
    const { canvasElement, args } = context;
    await pick(/PO-\d+-0002/)!(context);
    await userEvent.click(
      within(canvasElement).getByRole("button", { name: "รับเนื้อรอรับแล้ว" }),
    );
    await expect(args.jot).toHaveBeenLastCalledWith({
      kind: "ownerWasteReceive",
      lotId: purchaseLots(sampleDb)[1].id,
      values: { receivedKg: "15" },
    });
  },
};

/** PO เนื้อ ที่ Invoice ให้น้ำหนักและราคาต่างจาก PO: ตัวเลขขึ้น「(ตาม Invoice)」 */
export const InvoiceOverride: Story = {
  parameters: { db: invoiceOverrideDb },
  play: pick(/PO-\d+-0003/),
};

/** PO เนื้อ ที่ Invoice แนบไว้สองไฟล์: แถว「เอกสาร」มีปุ่มละไฟล์ ชื่อปุ่มตามชื่อไฟล์ (2026-12-18) */
export const AttachedFiles: Story = {
  parameters: { db: attachedFilesDb },
  play: async (context) => {
    const canvas = within(context.canvasElement);
    await pick(new RegExp(purchaseLots(attachedFilesDb).at(-1)!.poId))!(
      context,
    );
    // The PO's pane fades in.
    await waitFor(() =>
      expect(
        canvas.getByRole("button", { name: "invoice-1004.pdf" }),
      ).toBeVisible(),
    );
    await expect(
      canvas.getByRole("button", { name: "slip.jpg" }),
    ).toBeVisible();
  },
};

/** PO เนื้อ ที่ระบุเนื้อสไลด์: เนื้อ 1,100 · เนื้อสไลด์ 900 · เนื้อรอรับ 100 ·「Waste จากการสไลด์」100 กก. (9.09%) ·
 *  เนื้อที่ฝากไว้กับผู้ขาย 900 กก. (ส่งไปรมได้เท่าเนื้อสไลด์) */
export const SlicedMeat: Story = {
  parameters: { db: slicedDb },
  play: pick(/PO-\d+-0003/),
};

/** มีเนื้อสองชนิด (Settings「รายการเนื้อ」): ตารางบอกชนิดเนื้อ หัว PO บอกชนิด
 *  และรอบส่งของ PO รมควันวากิวเลือกได้เฉพาะ PO เนื้อวากิว */
export const MeatTypes: Story = {
  parameters: { db: meatTypesDb },
  play: pick(/SO-\d+-0004/),
};

/** PO รมควันสองรายการ (เนื้อ → เนื้อรมควัน, วากิว → วากิวรมควัน): ตารางบอกทั้งสองรายการ หัว PO
 *  มีตารางรายการ (สั่งรม ส่งแล้ว เหลือ หลังรมควัน คงเหลือที่ผู้ขาย ค่ารมส่วนของรายการ ต้นทุนต่อ กก.)
 *  แทนช่องเนื้อดิบ / เนื้อปรุงสุก แต่ละรอบบอกรายการของมัน · PO เนื้อแบบรายการเดียวยังเหมือนเดิม */
export const MultiLineSmokeOrder: Story = {
  parameters: { db: multiLineDb },
  play: async (context) => {
    await pick(/SO-\d+-0004/)!(context);
    const canvas = within(context.canvasElement);
    const table = canvas.getByRole("table", { name: "รายการใน PO รมควัน" });
    await expect(within(table).getAllByRole("row")).toHaveLength(3);
    // The pane fades in.
    await waitFor(() =>
      expect(within(table).getByText("วากิว → วากิวรมควัน")).toBeVisible(),
    );
  },
};

/** PO เนื้อสองรายการ (เนื้อ 100 กก. ฿500, วากิว 50 กก. ฿1,000): ราคาต่อ กก. อยู่ในตารางรายการ
 *  แต่ละแถวบอกที่ส่งไปรมแล้วและที่ฝากไว้กับผู้ขาย มูลค่ารวม ฿100,000 */
export const MultiLinePurchase: Story = {
  parameters: { db: multiLineDb },
  play: async (context) => {
    await pick(/PO-\d+-0003/)!(context);
    const table = within(context.canvasElement).getByRole("table", {
      name: "รายการใน PO เนื้อ",
    });
    await expect(within(table).getAllByRole("row")).toHaveLength(3);
  },
};

/** PO รมควัน ที่มีเอกสารครบ: ในแท็บ「รายละเอียด」 ปุ่ม「เปิดเอกสาร」 สลับกลับไปแท็บ「เอกสาร」ของ PO นี้ กระดาษ PO อ่านอย่างเดียว
 *  ปุ่มพิมพ์ PO รมควัน, Packing List, ใบขนส่งขาไปและขากลับ */
export const Documents: Story = {
  parameters: { db: documentsDb },
  play: async (context) => {
    await pick(/SO-\d+-0001/)!(context);
    const canvas = within(context.canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "เปิดเอกสาร" }));
    await expect(canvas.getByRole("radio", { name: "เอกสาร" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await expect(
      canvas.getByRole("button", { name: /^PO รมควัน SO-\d+-0001/ }),
    ).toBeVisible();
    await expect(
      canvas.getByRole("button", { name: /^Packing List/ }),
    ).toBeVisible();
    // 「รายละเอียด」 brings the PO back.
    await userEvent.click(canvas.getByRole("radio", { name: "รายละเอียด" }));
    // The pane fades in.
    await waitFor(() => expect(canvas.getByText(/^รอบส่ง \(/)).toBeVisible());
  },
};

/** แท็บเอกสารทั้งห้าพร้อมจำนวน · ปุ่มสร้างใบเสนอราคา ใบกำกับภาษี / ใบเสร็จ ใบรับสินค้า อยู่ข้างปุ่มสร้าง PO */
export const DocumentTabs: Story = {
  parameters: { db: documentPageDb },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    for (const name of [
      /^PO เนื้อ \(\d+\)$/,
      /^PO รมควัน \(\d+\)$/,
      /^ใบเสนอราคา \(1\)$/,
      /^ใบกำกับภาษี \(1\)$/,
      /^ใบรับสินค้า \(2\)$/,
    ])
      await expect(canvas.getByRole("radio", { name })).toBeVisible();
    for (const name of [
      "+ สร้างใบเสนอราคา",
      "+ สร้างใบกำกับภาษี / ใบเสร็จ",
      "+ สร้างใบรับสินค้า",
    ])
      await expect(canvas.getByRole("button", { name })).toBeVisible();
    // A tab lists its documents newest first.
    await tab(canvasElement, "ใบรับสินค้า");
    const list = within(
      canvas.getByRole("region", { name: "รายการใบรับสินค้า" }),
    );
    await expect(list.getAllByRole("button").map((b) => b.textContent)).toEqual(
      [
        expect.stringMatching(/^GR-\d{4}-0002$/),
        expect.stringMatching(/^GR-\d{4}-0001$/),
      ],
    );
  },
};

/** กดแถวใบเสนอราคา: แถบเครื่องมือ (VAT สามแบบ, อัตรา VAT, แสดงลายเซ็น, พิมพ์, บันทึก, ลบ) และ
 *  กระดาษ A4 ที่แก้บนกระดาษได้ ใบเก่าไม่มีรูปแบบ VAT = บวก VAT เพิ่ม */
export const OpenQuotation: Story = {
  parameters: { db: documentPageDb },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await tab(canvasElement, "ใบเสนอราคา");
    await userEvent.click(
      canvas.getByRole("button", { name: /QT-\d{4}-0001/ }),
    );
    await expect(canvas.getByText("ใบเสนอราคา (QUOTATION)")).toBeVisible();
    // 10 × 100 + 200 = 1,200 + VAT 7%.
    await expect(canvas.getByText("1,284.00")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "ลบ" })).toBeVisible();
  },
};

/** ใบกำกับภาษี / ใบเสร็จ แบบรวม VAT แล้ว: มูลค่าก่อน VAT, VAT และหมายเหตุใต้ยอด เงื่อนไขและการโอน
 *  เงินอยู่ใต้ยอด ลายเซ็นปิด */
export const TaxInvoiceIncludeVat: Story = {
  parameters: { db: documentPageDb },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await tab(canvasElement, "ใบกำกับภาษี");
    await userEvent.click(
      canvas.getByRole("button", { name: /INV-\d{4}-0001/ }),
    );
    // The grand total, beside its label (the line's own amount is also 1,070.00).
    const grand = canvas
      .getByText("จำนวนเงินรวมทั้งสิ้น (รวม VAT):")
      .closest("tr") as HTMLElement;
    await expect(within(grand).getByText("1,070.00")).toBeVisible();
    await expect(
      canvas.getByText("* ราคานี้รวมภาษีมูลค่าเพิ่ม (VAT 7%) เรียบร้อยแล้ว"),
    ).toBeVisible();
    await expect(canvas.queryByLabelText("ชื่อผู้ลงนาม")).toBeNull();
  },
};

/** 「+ สร้างใบกำกับภาษี / ใบเสร็จ」: เปิดแท็บใบกำกับภาษี เลขถัดไป บริษัทจาก Settings สลับชนิดเอกสารได้ก่อนบันทึก */
export const NewTaxInvoice: Story = {
  parameters: { db: documentPageDb },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      canvas.getByRole("button", { name: "+ สร้างใบกำกับภาษี / ใบเสร็จ" }),
    );
    await expect(
      canvas.getByRole("radio", { name: /^ใบกำกับภาษี \(/ }),
    ).toHaveAttribute("aria-checked", "true");
    // The paper's No. (the toolbar's note names it inside a sentence).
    await expect(canvas.getByText(/^INV-\d{4}-0002$/)).toBeVisible();
    await expect(
      canvas.getByRole("radiogroup", { name: "ชนิดเอกสาร" }),
    ).toBeVisible();
  },
};

/** แก้เอกสารแล้วยังไม่บันทึก: 「เปลี่ยนเอกสาร」 แท็บอื่น และปุ่มสร้างเอกสารถามก่อน ·「ยกเลิก」อยู่ที่เดิม
 *  สิ่งที่พิมพ์ยังอยู่ ·「ยืนยัน」ออกโดยไม่บันทึก */
export const UnsavedDocument: Story = {
  parameters: { db: documentPageDb },
  play: async (context) => {
    await OpenQuotation.play!(context);
    const canvas = within(context.canvasElement);
    const rate = () => canvas.getByRole("textbox", { name: "อัตรา VAT (%)" });
    await userEvent.clear(rate());
    await userEvent.type(rate(), "5");
    const ask = { name: "ยังไม่ได้บันทึกเอกสาร" };
    for (const press of [
      () => tab(context.canvasElement, "PO เนื้อ"),
      () =>
        userEvent.click(
          canvas.getByRole("button", { name: "+ สร้างใบเสนอราคา" }),
        ),
      () =>
        userEvent.click(canvas.getByRole("button", { name: "เปลี่ยนเอกสาร" })),
    ]) {
      await press();
      const dialog = within(await canvas.findByRole("dialog", ask));
      await userEvent.click(dialog.getByRole("button", { name: "ยกเลิก" }));
      await expect(rate()).toHaveValue("5");
    }
    await userEvent.click(
      canvas.getByRole("button", { name: "เปลี่ยนเอกสาร" }),
    );
    const dialog = within(await canvas.findByRole("dialog", ask));
    await userEvent.click(dialog.getByRole("button", { name: "ยืนยัน" }));
    await expect(
      canvas.getByRole("region", { name: "รายการใบเสนอราคา" }),
    ).toBeVisible();
  },
};

/** PO เนื้อ 12 ใบ: เปิดใบจากหน้า 2 ของตาราง แล้ว「เปลี่ยน PO」กลับมาที่หน้า 2 เหมือนเดิม */
export const BackToPage: Story = {
  parameters: {
    db: Array.from({ length: 12 }).reduce<typeof seed>(
      (db) =>
        mutate(
          db,
          { role: "owner" },
          "purchase",
          { supplier: "Foodiva", orderedKg: "10", price: "700" },
          "",
          today(),
        ),
      seed,
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const back = () => canvas.queryByRole("button", { name: "เปลี่ยน PO" });
    await userEvent.click(canvas.getByRole("button", { name: "ไปหน้า 2" }));
    await userEvent.click(
      canvas.getByRole("button", { name: /^PO-\d+-0001$/ }),
    );
    await expect(canvas.queryByRole("table")).toBeNull();
    await userEvent.click(back()!);
    await expect(back()).toBeNull();
    await expect(canvas.getByText("11–12 จาก 12 รายการ")).toBeVisible();
  },
};

/** ธีมมืด: กระดาษยังเป็นกระดาษขาว */
export const OpenQuotationDark: Story = {
  ...OpenQuotation,
  globals: { theme: "dark" },
};

/** จอ 390px: เลือกใบเสนอราคาแล้วเอกสารมาแทนตาราง มี「เปลี่ยนเอกสาร」 กระดาษเลื่อนด้านข้างได้ */
export const PhoneQuotation: Story = {
  ...phone,
  parameters: { ...phone.parameters, db: documentPageDb },
  play: async (context) => {
    await OpenQuotation.play!(context);
    await expect(
      within(context.canvasElement).getByRole("button", {
        name: "เปลี่ยนเอกสาร",
      }),
    ).toBeVisible();
  },
};

/** PO รมควันแรกถูก Archive: ออกจากรายการไปอยู่ใน「Archived (1)」ท้ายแท็บ PO รมควัน (แท็บ PO เนื้อ
 *  ไม่มี) กดเปิดแล้วเลือกได้เหมือน PO ปกติ มีป้าย「Archived」กับปุ่ม「Unarchive」ไม่มีปุ่มจด */
export const ArchivedPo: Story = {
  parameters: { db: archivedLotDb },
  play: async (context) => {
    const canvas = within(context.canvasElement);
    // Each tab folds only its own archived POs.
    await tab(context.canvasElement, "PO เนื้อ");
    await expect(canvas.queryByText(/^Archived/)).toBeNull();
    await tab(context.canvasElement, "PO รมควัน");
    await userEvent.click(
      canvas.getByText("Archived (1)", { selector: "summary" }),
    );
    await pick(/SO-\d+-0001/)!(context);
    // The head's 「Archived」 badge; the pane fades in.
    await waitFor(() =>
      expect(
        canvas.getByText("Archived", { selector: ".rounded-full" }),
      ).toBeVisible(),
    );
    await expect(
      canvas.getByRole("button", { name: /^Unarchive SO-/ }),
    ).toBeVisible();
  },
};

/** PO รมควันแรกถูกแก้เลขเป็น SO-RENAMED-01: ตาราง หัว PO (แท็บ「รายละเอียด」) และปุ่มพิมพ์「PO รมควัน」ในแท็บ
 *  「เอกสาร」ใช้เลขใหม่ */
export const RenamedPo: Story = {
  parameters: { db: renamedLotDb },
  play: async (context) => {
    await pick(/SO-RENAMED-01/)!(context);
    const canvas = within(context.canvasElement);
    // The PO's pane fades in.
    await waitFor(() =>
      expect(
        canvas.getByRole("heading", { name: "SO-RENAMED-01" }),
      ).toBeVisible(),
    );
    // Its print button, under 「เอกสาร」.
    await userEvent.click(canvas.getByRole("radio", { name: "เอกสาร" }));
    await expect(
      canvas.getByRole("button", { name: /^PO รมควัน SO-RENAMED-01/ }),
    ).toBeVisible();
  },
};

/** Opens the first PO รมควัน, its head's number in place, and types `to` over it. */
const retype = async (
  context: Parameters<NonNullable<Story["play"]>>[0],
  to: string,
) => {
  const canvas = within(context.canvasElement);
  await pick(/SO-\d+-0001/)!(context);
  await userEvent.click(canvas.getByRole("button", { name: /^แก้ไข เลข PO / }));
  const input = canvas.getByRole("textbox", { name: "เลข PO" });
  await userEvent.clear(input);
  await userEvent.type(input, to);
  return canvas;
};

/** ✎ ข้างเลข PO: หัว PO กลายเป็นช่องพิมพ์ ใส่เลขใหม่แล้วกด「✓ บันทึก」 หัว PO และตารางใช้เลขใหม่ */
export const RenamePo: Story = {
  play: async (context) => {
    const canvas = await retype(context, "SO-NEW-01");
    await userEvent.click(
      canvas.getByRole("button", { name: /^บันทึก เลข PO / }),
    );
    await expect(
      await canvas.findByRole("heading", { name: "SO-NEW-01" }),
    ).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "เปลี่ยน PO" }));
    await expect(
      canvas.getByRole("button", { name: /^SO-NEW-01/ }),
    ).toBeVisible();
  },
};

/** ✎ ข้างเลข PO แล้วกด「✕ ยกเลิก」: เลขเดิม ไม่บันทึกอะไร */
export const RenameCancel: Story = {
  play: async (context) => {
    const was = shipments(sampleDb)[0].poId;
    const canvas = await retype(context, "SO-DROPPED");
    await userEvent.click(
      canvas.getByRole("button", { name: /^ยกเลิก เลข PO / }),
    );
    await expect(canvas.getByRole("heading", { name: was })).toBeVisible();
    await expect(canvas.queryByText("SO-DROPPED")).toBeNull();
  },
};

/** เลข PO ซ้ำกับ PO อื่นแล้วกด「✓ บันทึก」: ข้อความแดงใต้ปุ่ม ช่องยังเปิดอยู่ */
export const RenameDuplicate: Story = {
  play: async (context) => {
    const canvas = await retype(context, purchaseLots(sampleDb)[0].poId);
    await userEvent.click(
      canvas.getByRole("button", { name: /^บันทึก เลข PO / }),
    );
    await expect(await canvas.findByText(/ซ้ำกับ PO อื่น/)).toBeVisible();
    await expect(canvas.getByRole("textbox", { name: "เลข PO" })).toBeVisible();
  },
};

/** ✎ ของขั้น「หลังรมควัน」: น้ำหนักกับจำนวนกล่องเป็นช่องพิมพ์ในการ์ด แก้แล้วกด「✓ บันทึก」 ตัวเลขใหม่ขึ้นทันที
 *  ·「ฟอร์ม」เปิดฟอร์มเต็ม (เวลา หมายเหตุ ไฟล์แนบ) */
export const EditStep: Story = {
  play: async (context) => {
    const { canvasElement } = context;
    await pick(/SO-\d+-0001/)!(context);
    const tile = () =>
      within(
        canvasElement.querySelector('[data-note="smoked"]') as HTMLElement,
      );
    await userEvent.click(
      tile().getByRole("button", { name: "แก้ไข หลังรมควัน" }),
    );
    const lot = shipments(latestDatabase()).find((item) =>
      /^SO-\d+-0001$/.test(item.poId),
    )!;
    const before = liveEntries(latestDatabase()).find(
      (entry) => entry.kind === "smoked" && entry.lotId === lot.id,
    )!;
    const kg = tile().getByRole("textbox", {
      name: "หลังรมควัน · น้ำหนักหลังรมควัน (กก.)",
    });
    await userEvent.clear(kg);
    await userEvent.type(kg, "321");
    await userEvent.click(
      tile().getByRole("button", { name: "บันทึก หลังรมควัน" }),
    );
    await waitFor(() => expect(tile().getByText(/321 กก\./)).toBeVisible());
    const after = liveEntries(latestDatabase()).find(
      (entry) => entry.id === before.id,
    )!;
    await expect(after.date).toBe(before.date);
    await expect(after.values.boxes).toBe(before.values.boxes);
  },
};

/** ✎ ของขั้น「ส่งกลับ」แล้วกด Escape: ตัวเลขเดิม ไม่บันทึก */
export const EditStepCancel: Story = {
  play: async (context) => {
    const { canvasElement } = context;
    await pick(/SO-\d+-0001/)!(context);
    const tile = within(
      canvasElement.querySelector('[data-note="return"]') as HTMLElement,
    );
    await userEvent.click(tile.getByRole("button", { name: "แก้ไข ส่งกลับ" }));
    const kg = tile.getByRole("textbox", {
      name: "ส่งกลับ · น้ำหนักส่งกลับ (กก.)",
    });
    await userEvent.clear(kg);
    await userEvent.type(kg, "9999{Escape}");
    await expect(tile.queryByRole("textbox")).toBeNull();
    await expect(tile.queryByText(/9,999/)).toBeNull();
  },
};

/** 「ลบ Lot」ถามก่อน ยืนยันแล้ว PO หายจากรายการ (ข้อความ「ลบแล้ว」กับ「เลิกทำ」อยู่ใน WorkspaceShell) */
export const DeleteLot: Story = {
  play: async (context) => {
    const { canvasElement } = context;
    const canvas = within(canvasElement);
    const { id: open, poId } = shipments(sampleDb).at(-1)!;
    await pick(new RegExp(poId))!(context);
    await userEvent.click(canvas.getByRole("button", { name: "ลบ Lot" }));
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(body.getByRole("button", { name: "ยืนยัน" }));
    await waitFor(() => expect(listed(canvasElement)).not.toContain(open));
  },
};

/** ระบบใหม่ ยังไม่มี PO: เหลือแค่ปุ่มสร้าง PO สองปุ่ม */
export const Empty: Story = { parameters: { db: structuredClone(seed) } };

/** The ids in the page's list. */
const listed = (canvasElement: HTMLElement) =>
  [...canvasElement.querySelectorAll("[data-lot]")].map((el) =>
    el.getAttribute("data-lot"),
  );
const oldIds = oldLotsDb.lots.filter((lot) => lot.old).map((lot) => lot.id);

/** Lots เมื่อมี PO จากไฟล์เดิม: PO-0001 และ SO-0001 ไม่อยู่ในรายการ */
export const WithoutOld: Story = {
  parameters: { db: oldLotsDb },
  play: async ({ canvasElement }) => {
    const ids = listed(canvasElement);
    await expect(ids.length).toBeGreaterThan(0);
    await expect(ids.filter((id) => oldIds.includes(id!))).toEqual([]);
  },
};

/** จอ 390px: เลือก PO จากตารางแล้ว PO มาแทนตาราง มี「เปลี่ยน PO」 รอบส่งเรียงลงมาทีละขั้น */
export const Phone: Story = {
  ...phone,
  parameters: { ...phone.parameters, db: twoRoundsDb },
  play: async (context) => {
    const canvas = within(context.canvasElement);
    await userEvent.click(canvas.getByRole("radio", { name: /PO รมควัน/ }));
    await pick(/SO-\d+-0002/)!(context);
    await expect(
      canvas.getByRole("button", { name: "เปลี่ยน PO" }),
    ).toBeVisible();
  },
};

/** จอ 390px: ตาราง PO เนื้อ วันที่ ผู้ขาย และชนิดเนื้ออยู่ใต้เลขที่ */
export const PhoneList: Story = {
  ...phone,
  parameters: { ...phone.parameters, db: twoRoundsDb },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("radio", { name: /PO เนื้อ/ }));
    for (const under of canvas.getAllByText(/ · Foodiva · เนื้อ$/))
      await expect(under).toBeVisible();
  },
};

/** จอ 1920px: ตารางเต็มความกว้างของหน้า (PO ที่เปิด: บันทึกอยู่ข้างตัวเลข) */
export const Wide: Story = {
  ...wide,
  parameters: { ...wide.parameters, db: twoRoundsDb },
};

/** Manager: ดูอย่างเดียว ยกเว้นจ่ายเงินของ PO ไม่มีปุ่มสร้าง จด แก้ไข ลบ Archive และไม่มีแท็บเอกสาร (ใบเสนอราคา / ใบกำกับภาษี / ใบรับสินค้า) */
export const Manager: Story = {
  args: { account: "manager" },
  parameters: { db: dbFor("manager") },
  play: async ({ canvas }) => {
    await expect(
      canvas.queryByRole("button", {
        name: /สร้าง|แก้ไข|ลบ|Archive|ฟอร์ม/,
      }),
    ).toBeNull();
    await expect(canvas.queryByRole("radio", { name: /^ใบ/ })).toBeNull();
  },
};
