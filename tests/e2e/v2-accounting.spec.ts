import { expect, test, type Locator, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import {
  bangkokDate,
  choices,
  confirmDelete,
  fill,
  form,
  jot,
  nav,
  openPage,
  pick,
  popupTitle,
  region,
  save,
  savePo,
  signInAs,
  start,
} from "./helpers";

/* Spec v2 section 4.6: the Accounting page, the shop's purchase ledger (V2-LED-01…08). */

const year = bangkokDate().slice(0, 4);
const PO1 = `PO-${year}-0001`;
const PO2 = `PO-${year}-0002`;
const SO = `SO-${year}-0001`;
const ledger = (page: Page) =>
  page.getByRole("table", { name: "บัญชีรายรับรายจ่าย" });
/** The rows of the ledger, without its head and its totals. */
const ledgerRows = (page: Page) => ledger(page).locator("tbody tr");
/** The cells of the ledger row holding `text`. */
const cells = (page: Page, text: string) =>
  ledgerRows(page).filter({ hasText: text }).getByRole("cell");
/** A card above the ledger, by its label: its figure, then its note. */
const card = (page: Page, label: string) =>
  region(page, /^(สรุปเงินของช่วงนี้|ยอดที่ยังค้าง)$/)
    .locator("div")
    .filter({
      has: page.locator("small").filter({ hasText: new RegExp(`^${label}$`) }),
    })
    // The grid of the cards holds the label too: the card is the innermost.
    .last();
/** The ledger's money total with no money in: what was received, what was paid, the net. */
const money = (out: number) =>
  `รวมรับ฿0.00รวมจ่าย฿${out.toLocaleString("en-US", { minimumFractionDigits: 2 })}สุทธิ${out ? "−" : ""}฿${out.toLocaleString("en-US", { minimumFractionDigits: 2 })}`;
const shown = (page: Page) => page.getByText(/^\d+ จาก \d+ รายการ$/);
const createPo = async (
  page: Page,
  kind: "PO เนื้อ" | "PO รมควัน",
  ...pairs: [RegExp, string][]
) => {
  await page.getByRole("button", { name: `+ สร้าง ${kind}` }).click();
  await expect(popupTitle(page)).toHaveText(kind);
  await fill(page, ...pairs);
  await savePo(page);
};
const payFoodiva = async (page: Page, amount: string) => {
  await jot(page, "จ่ายเงิน");
  await fill(
    page,
    [/^หมวด/, "เนื้อ"],
    [/^ยอดค้างชำระ \(บาท\)/, amount],
    [/^ผู้ขาย/, "Foodiva"],
  );
  await save(page);
};
/** Jots an expense from the Accounting page. */
const expense = async (page: Page, ...pairs: [RegExp, string][]) => {
  await jot(page, "บันทึกค่าใช้จ่าย");
  await fill(page, ...pairs);
  await save(page);
};
/** Presses 「แก้ไข」 or 「ลบ」 at the end of a ledger row; a 「ลบ」 is confirmed. */
const press = async (cellsOfRow: Locator, name: "แก้ไข" | "ลบ") => {
  await cellsOfRow.last().getByRole("button", { name, exact: true }).click();
  if (name === "ลบ") await confirmDelete(cellsOfRow.page());
};

test("Accounting: an uploaded attachment survives reload with its name and bytes, and the ledger exports Excel", async ({
  page,
}) => {
  await start(page, "seed");
  await signInAs(page, "owner");
  await openPage(page, "Accounting");
  await jot(page, "บันทึกรายรับ");
  await fill(page, [/^รายการ/, "Attachment regression"], [/^ยอดรับจริง/, "50"]);
  const name = "receipt-e2e.csv";
  const bytes = Buffer.from("reference,amount\r\nE2E-RECEIPT,50.00\r\n");
  await form(page)
    .getByLabel(/^เอกสารแนบ/)
    .setInputFiles({
      name,
      mimeType: "text/csv",
      buffer: bytes,
    });
  await save(page);
  // The page switches before its URL does: a reload must not land on the page before it.
  await expect(page).toHaveURL(/\/accounting$/);
  await page.reload();
  const receipt = cells(page, "Attachment regression");
  await expect(receipt.nth(12)).toHaveText("+฿50.00");
  // CSV uses the real view button's download fallback, backed by local IndexedDB.
  const attachmentReady = page.waitForEvent("download");
  await receipt.getByRole("button", { name: "ดูเอกสาร", exact: true }).click();
  const attachment = await attachmentReady;
  expect(attachment.suggestedFilename()).toBe(name);
  expect(await readFile((await attachment.path())!)).toEqual(bytes);

  const exportReady = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Download Excel", exact: true })
    .click();
  const exported = await exportReady;
  expect(exported.suggestedFilename()).toBe(`accounting-${bangkokDate()}.xlsx`);
  const excel = await readFile((await exported.path())!);
  expect(excel.length).toBeGreaterThan(0);
  expect(excel.subarray(0, 2).toString()).toBe("PK");
});

test("V2-LED-01 V2-LED-02 V2-LED-07 a PO is a row by itself, and what its seller is paid fills the oldest PO first", async ({
  page,
}) => {
  await start(page, "seed");
  await signInAs(page, "owner");
  await openPage(page, "Accounting");
  await expect(page.getByText(/^ยังไม่มีรายการ PO เนื้อ/)).toBeVisible();

  await openPage(page, "Lots & Documents");
  await createPo(
    page,
    "PO เนื้อ",
    [/^น้ำหนักเนื้อ(?!รอรับ|สไลด์)/, "100"],
    [/^ราคา \/ กก\./, "700"],
  );
  await createPo(
    page,
    "PO เนื้อ",
    [/^น้ำหนักเนื้อ(?!รอรับ|สไลด์)/, "50"],
    [/^ราคา \/ กก\./, "700"],
  );
  await createPo(page, "PO รมควัน", [/^น้ำหนักที่สั่งรมควัน/, "100"]);

  await openPage(page, "Accounting");
  await expect(ledger(page).getByRole("columnheader")).toHaveText([
    "วันที่",
    "รายรับ / รายจ่าย",
    "ที่มา / ประเภทบิล",
    "เลขที่อ้างอิง (PO / ใบเสร็จ)",
    "ประเภทสินค้า",
    "รายการ",
    "รายละเอียด / สเปก",
    "ผู้ขาย / ผู้ให้บริการ",
    "รายการของ",
    "Project",
    "จำนวนซื้อ",
    "ยอดตาม PO (งบที่กันไว้)",
    "ยอดรับ / จ่ายจริง",
    "สถานะ",
    "เอกสาร",
    "เอกสารแนบ",
    "แก้ไข / ลบ",
  ]);
  // Nobody jotted these rows: each is worked out from its PO, and has nothing to edit.
  await expect(ledgerRows(page)).toHaveCount(3);
  const first = cells(page, PO1);
  await expect(first.nth(1)).toHaveText("รายจ่าย");
  await expect(first.nth(2)).toHaveText("PO เนื้อ");
  await expect(first.nth(3)).toHaveText(PO1);
  await expect(first.nth(4)).toHaveText("วัตถุดิบ");
  await expect(first.nth(7)).toHaveText("Foodiva");
  // The meat is the company's cost, not a project's.
  await expect(first.nth(8)).toHaveText("บริษัทส่วนกลาง");
  await expect(first.nth(9)).toHaveText("ส่วนกลาง");
  await expect(first.nth(10)).toHaveText("100 กก.");
  await expect(first.nth(11)).toHaveText("฿70,000.00");
  await expect(first.nth(12)).toHaveText("฿0.00");
  await expect(first.nth(13)).toHaveText("รอจ่าย", { useInnerText: true });
  await expect(first.nth(15)).toHaveText("เปิด PO");
  await expect(first.nth(16).getByRole("button")).toHaveCount(0);
  const second = cells(page, PO2);
  await expect(second.nth(11)).toHaveText("฿35,000.00");
  // The PO รมควัน holds its estimate: 100 kg at the rate under 1,000 kg, ฿220.
  const smoke = cells(page, SO);
  await expect(smoke.nth(2)).toHaveText("PO รมควัน");
  await expect(smoke.nth(5)).toHaveText("ค่ารมควัน", { useInnerText: true });
  await expect(smoke.nth(7)).toHaveText("Chef House");
  await expect(smoke.nth(10)).toHaveText("100 กก.");
  await expect(smoke.nth(11)).toHaveText("฿22,000.00");
  await expect(smoke.nth(13)).toHaveText("รอจ่าย", { useInnerText: true });
  // The cards: every PO still to pay, at its whole amount; nothing paid this month.
  await expect(card(page, "ยังไม่ได้จ่าย")).toContainText("฿127,000.00");
  await expect(card(page, "ยังไม่ได้จ่าย")).toContainText("รอจ่าย 3 รายการ");
  await expect(card(page, "เงินออก")).toContainText("฿0.00");
  // Nothing this month nor the one before: no comparison pill.
  await expect(card(page, "เงินออก")).not.toContainText("เดือนก่อน");
  await expect(
    page.getByRole("button", { name: "PO รอจ่าย (3)" }),
  ).toBeVisible();
  const totals = ledger(page).locator("tfoot").getByRole("cell");
  await expect(totals).toHaveText([
    "รวม 3 รายการ",
    "฿127,000.00",
    money(0),
    "",
  ]);

  // A payment names the seller, not a PO: ฿80,000.00 fills the older PO, the rest is on the next.
  await payFoodiva(page, "80000");
  await expect(first.nth(12)).toHaveText("฿70,000.00");
  await expect(first.nth(13)).toHaveText("จ่ายแล้ว", { useInnerText: true });
  await expect(second.nth(12)).toHaveText("฿10,000.00");
  await expect(second.nth(13)).toHaveText("รอจ่าย", { useInnerText: true });
  await expect(smoke.nth(12)).toHaveText("฿0.00");
  // Only the unpaid ฿25,000 of the second PO plus ฿22,000 for smoking stays reserved.
  await expect(card(page, "ยังไม่ได้จ่าย")).toContainText("฿47,000.00");
  await expect(card(page, "ยังไม่ได้จ่าย")).toContainText("รอจ่าย 2 รายการ");
  await expect(card(page, "เงินออก")).toContainText("฿80,000.00");
  await expect(totals).toHaveText([
    "รวม 3 รายการ",
    "฿127,000.00",
    money(80000),
    "",
  ]);
  // Paid in full: the second PO is จ่ายแล้ว too.
  await payFoodiva(page, "25000");
  await expect(second.nth(12)).toHaveText("฿35,000.00");
  await expect(second.nth(13)).toHaveText("จ่ายแล้ว", { useInnerText: true });
  await expect(card(page, "ยังไม่ได้จ่าย")).toContainText("฿22,000.00");
  await expect(
    page.getByRole("button", { name: "PO รอจ่าย (1)" }),
  ).toBeVisible();

  // The PO's number leads to the PO in Lots & Documents, open.
  await first.nth(3).getByRole("button", { name: PO1 }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Lots & Documents",
  );
  await expect(region(page, PO1)).toBeVisible();
});

test("V2-LED-05 V2-LED-07 the Owner jots, edits and deletes an expense, and no branch receives one", async ({
  page,
}) => {
  await start(page, "seed");
  await signInAs(page, "owner");
  await openPage(page, "Accounting");
  await expense(
    page,
    [/^เลขที่อ้างอิง/, "RC-77"],
    [/^ประเภทสินค้า/, "สินทรัพย์"],
    [/^รายการ/, "หมึกพิมพ์"],
    [/^ผู้ขาย/, "ร้านกอไก่"],
    [/^จำนวนซื้อ/, "2"],
    [/^ยอดจ่ายจริง/, "500"],
  );
  const ink = cells(page, "หมึกพิมพ์");
  // With no status picked, a row with an amount is paid.
  await expect(ink.nth(2)).toHaveText("เงินโอน");
  await expect(ink.nth(3)).toHaveText("RC-77");
  await expect(ink.nth(4)).toHaveText("สินทรัพย์");
  // A typed item outside the catalogue has no code (Accounting 2026-12-08).
  await expect(ink.nth(5)).toHaveText("หมึกพิมพ์", { useInnerText: true });
  await expect(ink.nth(7)).toHaveText("ร้านกอไก่");
  await expect(ink.nth(8)).toHaveText("บริษัทส่วนกลาง");
  await expect(ink.nth(9)).toHaveText("ส่วนกลาง");
  await expect(ink.nth(10)).toHaveText("2");
  await expect(ink.nth(11)).toHaveText("—");
  await expect(ink.nth(12)).toHaveText("฿500.00");
  await expect(ink.nth(13)).toHaveText("จ่ายแล้ว", { useInnerText: true });
  await expect(card(page, "เงินออก")).toContainText("฿500.00");
  // A hand-jotted row holds no PO budget.
  await expect(card(page, "ยังไม่ได้จ่าย")).toContainText("฿0.00");
  await expect(card(page, "ยังไม่ได้จ่าย")).not.toContainText("รอจ่าย");

  await press(ink, "แก้ไข");
  await expect(popupTitle(page)).toHaveText("แก้ไข: บันทึกค่าใช้จ่าย");
  await expect(form(page).getByLabel(/^รายการ/)).toHaveValue("หมึกพิมพ์");
  await fill(page, [/^ยอดจ่ายจริง/, "650"]);
  await save(page);
  await expect(ink.nth(12)).toHaveText("฿650.00");
  await expect(ink.nth(5)).toHaveText("หมึกพิมพ์", { useInnerText: true });
  await expect(card(page, "เงินออก")).toContainText("฿650.00");
  // A deleted one: the row and its money are gone.
  await expense(
    page,
    [/^ประเภทสินค้า/, "อื่นๆ"],
    [/^รายการ/, "จดผิด"],
    [/^ยอดจ่ายจริง/, "40"],
  );
  await expect(card(page, "เงินออก")).toContainText("฿690.00");
  await press(cells(page, "จดผิด"), "ลบ");
  await expect(ledgerRows(page)).toHaveCount(1);
  await expect(card(page, "เงินออก")).toContainText("฿650.00");

  // One still to pay (no amount), one cancelled, which holds no money.
  await expense(
    page,
    [/^ประเภทสินค้า/, "อื่นๆ"],
    [/^รายการ/, "ค่าโดเมน"],
    [/^ค่าใช้จ่ายของ/, "โปรเจกต์"],
    [/^Project/, "Nerdnuea x Paragon"],
  );
  await expense(
    page,
    [/^ประเภทสินค้า/, "อื่นๆ"],
    [/^รายการ/, "ป้ายไวนิล"],
    [/^ยอดจ่ายจริง/, "900"],
    [/^สถานะ/, "ยกเลิก"],
  );
  await expect(cells(page, "ค่าโดเมน").nth(9)).toHaveText("Nerdnuea x Paragon");
  await expect(cells(page, "ค่าโดเมน").nth(12)).toHaveText("—");
  await expect(cells(page, "ค่าโดเมน").nth(13)).toHaveText("รอจ่าย", {
    useInnerText: true,
  });
  await expect(cells(page, "ป้ายไวนิล").nth(13)).toHaveText("ยกเลิก", {
    useInnerText: true,
  });
  await expect(card(page, "เงินออก")).toContainText("฿650.00");
  await expect(ledger(page).locator("tfoot").getByRole("cell")).toHaveText([
    "รวม 2 รายการ",
    "฿0.00",
    money(650),
    "",
  ]);
  // Only a PO waits for the PO shortcut.
  await expect(
    page.getByRole("button", { name: "PO รอจ่าย (0)" }),
  ).toBeVisible();

  // The first row, edited again and deleted.
  await press(ink, "แก้ไข");
  await fill(page, [/^สถานะ/, "รอจ่าย"]);
  await save(page);
  await expect(ink.nth(13)).toHaveText("รอจ่าย", { useInnerText: true });
  await press(ink, "ลบ");
  await expect(ledgerRows(page)).toHaveCount(2);
  await expect(ledger(page)).not.toContainText("หมึกพิมพ์");
  await expect(card(page, "เงินออก")).toContainText("฿0.00");
  await expect(shown(page)).toHaveText("2 จาก 2 รายการ");

  // A branch has no Accounting page, and its copy holds no expense.
  await signInAs(page, "saladaeng");
  await expect(
    nav(page).getByRole("button", { name: "Accounting" }),
  ).toHaveCount(0);
  const copy = (await (await page.request.get("/api/local-db")).json()).payload;
  expect(copy.entries).toEqual([]);
  expect(JSON.stringify(copy)).not.toMatch(
    /ค่าโดเมน|ป้ายไวนิล|หมึกพิมพ์|จดผิด/,
  );
});

test("the document of an expense is marked in its row, taken back by เลิกทำ, and a sales receipt keeps its VAT and GP", async ({
  page,
}) => {
  await start(page, "seed");
  await signInAs(page, "owner");
  await openPage(page, "Accounting");
  await expense(
    page,
    [/^ประเภทสินค้า/, "อื่นๆ"],
    [/^รายการ/, "หมึกพิมพ์"],
    [/^ยอดจ่ายจริง/, "500"],
  );
  const document = cells(page, "หมึกพิมพ์").nth(14);
  const lacking = page.getByRole("button", { name: /^ยังไม่ได้เอกสาร \(/ });
  await expect(lacking).toHaveText("ยังไม่ได้เอกสาร (1)");
  await document.getByRole("button", { name: "ยังไม่ได้เอกสาร" }).click();
  await expect(document).toHaveText("ได้เอกสาร");
  await expect(lacking).toHaveText("ยังไม่ได้เอกสาร (0)");
  await page.getByRole("button", { name: "เลิกทำ" }).click();
  await expect(document).toHaveText("ยังไม่ได้เอกสาร");

  await jot(page, "บันทึกรายรับ");
  await expect(form(page).getByLabel(/^ยอดก่อน VAT/)).toHaveCount(0);
  await fill(
    page,
    [/^ประเภทรายรับ/, "รับเงินค่าขาย"],
    [/^รายการ/, "ยอดโอนสัปดาห์แรก"],
    [/^ยอดก่อน VAT/, "10000"],
    [/^ยอด VAT/, "700"],
    [/^ค่า GP/, "1070"],
    [/^ยอดรับจริง/, "9555.10"],
  );
  await save(page);
  const money = cells(page, "ยอดโอนสัปดาห์แรก").nth(12);
  await expect(money).toContainText("+฿9,555.10");
  await expect(money).toContainText("ยอดก่อน VAT ฿10,000.00");
  await expect(money).toContainText("ยอด VAT ฿700.00");
  await expect(money).toContainText("ค่า GP ฿1,070.00");
});

test("V2-LED-08 the search and the filters by Project, status and source narrow the ledger, and PO รอจ่าย sets two of them", async ({
  page,
}) => {
  await start(page, "seed");
  await signInAs(page, "owner");
  await openPage(page, "Lots & Documents");
  await createPo(
    page,
    "PO เนื้อ",
    [/^น้ำหนักเนื้อ(?!รอรับ|สไลด์)/, "100"],
    [/^ราคา \/ กก\./, "700"],
  );
  await openPage(page, "Accounting");
  await expense(
    page,
    [/^เลขที่อ้างอิง/, "RC-77"],
    [/^ประเภทสินค้า/, "สินทรัพย์"],
    [/^รายการ/, "หมึกพิมพ์"],
    [/^ผู้ขาย/, "ร้านกอไก่"],
    [/^ยอดจ่ายจริง/, "500"],
  );
  await expense(
    page,
    [/^ประเภทสินค้า/, "วัสดุบรรจุภัณฑ์"],
    [/^รายการ/, "ซองข้าวเหนียว"],
    [/^รายละเอียด/, "ขนาด 8x12"],
    [/^ค่าใช้จ่ายของ/, "โปรเจกต์"],
    [/^Project/, "Nerdnuea x Paragon"],
  );
  await expect(shown(page)).toHaveText("3 จาก 3 รายการ");
  const search = page.getByLabel("ค้นหา");
  const project = page.getByLabel("กรอง Project");
  const status = page.getByLabel("กรอง สถานะ");
  const source = page.getByLabel("กรอง ที่มา / ประเภทบิล");
  const itemType = page.getByLabel("กรอง ประเภทสินค้า");

  // The search: the item, the detail, the seller, the reference and the code, in any case.
  for (const [word, found] of [
    ["หมึก", "หมึกพิมพ์"],
    ["8X12", "ซองข้าวเหนียว"],
    ["กอไก่", "หมึกพิมพ์"],
    ["foodiva", PO1],
    ["rc-77", "หมึกพิมพ์"],
    [PO1.toLowerCase(), PO1],
    // A material's code (MAT-, Product 2026-12-08), on the row that named the material; a
    // typed item such as หมึกพิมพ์ has none (Accounting 2026-12-08).
    ["mat-0003", "ซองข้าวเหนียว"],
  ]) {
    await search.fill(word);
    await expect(ledgerRows(page), word).toHaveCount(1);
    await expect(ledgerRows(page), word).toContainText(found);
    await expect(shown(page)).toHaveText("1 จาก 3 รายการ");
  }
  await search.fill("ไม่มีคำนี้");
  await expect(ledgerRows(page)).toHaveText(["ไม่มีรายการตามตัวกรอง"]);
  await expect(shown(page)).toHaveText("0 จาก 3 รายการ");
  // The cards read every row, whatever is filtered.
  await expect(card(page, "ยังไม่ได้จ่าย")).toContainText("฿70,000.00");
  await expect(card(page, "เงินออก")).toContainText("฿500.00");
  await search.fill("");

  // Project: the names in the ledger, newest row first, and ส่วนกลาง for a row with none.
  expect(await choices(project)).toEqual([
    "ทั้งหมด",
    "Nerdnuea x Paragon",
    "ส่วนกลาง",
  ]);
  await pick(project, "Nerdnuea x Paragon");
  await expect(ledgerRows(page)).toHaveCount(1);
  await expect(ledgerRows(page)).toContainText("ซองข้าวเหนียว");
  await pick(project, "ส่วนกลาง");
  // The PO is the company's too.
  await expect(ledgerRows(page)).toContainText(["หมึกพิมพ์", PO1]);
  await pick(project, "ทั้งหมด");

  await pick(status, "จ่ายแล้ว");
  await expect(ledgerRows(page)).toContainText(["หมึกพิมพ์"]);
  await pick(status, "รอจ่าย");
  await expect(ledgerRows(page)).toHaveCount(2);
  // Together: still to pay, and a packaging material.
  await pick(itemType, "วัสดุบรรจุภัณฑ์");
  await expect(ledgerRows(page)).toContainText(["ซองข้าวเหนียว"]);
  await pick(status, "ทั้งหมด");
  await expect(ledgerRows(page)).toHaveCount(1);
  await pick(itemType, "ทั้งหมด");
  await pick(source, "PO เนื้อ / รมควัน");
  await expect(ledgerRows(page)).toContainText([PO1]);
  await pick(source, "ทั้งหมด");
  await expect(ledgerRows(page)).toHaveCount(3);

  // PO รอจ่าย: the count of the card, and both filters in one press; a second press clears them.
  const waiting = page.getByRole("button", { name: "PO รอจ่าย (1)" });
  await expect(card(page, "ยังไม่ได้จ่าย")).toContainText("รอจ่าย 1 รายการ");
  await expect(waiting).toHaveAttribute("aria-pressed", "false");
  await waiting.click();
  await expect(waiting).toHaveAttribute("aria-pressed", "true");
  await expect(source).toHaveAttribute("data-value", "PO เนื้อ / รมควัน");
  await expect(status).toHaveAttribute("data-value", "รอจ่าย");
  await expect(ledgerRows(page)).toContainText([PO1]);
  await expect(shown(page)).toHaveText("1 จาก 3 รายการ");
  await waiting.click();
  await expect(waiting).toHaveAttribute("aria-pressed", "false");
  await expect(source).toHaveAttribute("data-value", "");
  await expect(status).toHaveAttribute("data-value", "");
  await expect(ledgerRows(page)).toHaveCount(3);
});
