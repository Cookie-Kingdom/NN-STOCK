import { expect, test, type Locator, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import {
  bangkokDate,
  choices,
  confirmDelete,
  createSku,
  createSupplier,
  fill,
  form,
  jot,
  jotButtons,
  nav,
  openPage,
  pick,
  popup,
  popupTitle,
  region,
  save,
  savePo,
  signInAs,
  start,
} from "./helpers";

/* Spec v2 section 4.6: the Accounting page. 「บัญชี」 is the book of the money that really moved
 * (V2-LED-01); what a PO still owes is in 「ค้างชำระ」. */

const year = bangkokDate().slice(0, 4);
const PO1 = `PO-${year}-0001`;
const PO2 = `PO-${year}-0002`;
const SO = `SO-${year}-0001`;
const ledger = (page: Page) =>
  page.getByRole("table", { name: "บัญชีรายรับรายจ่าย" });
/** The rows of the book, without its head, its filters and its totals. */
const ledgerRows = (page: Page) => ledger(page).locator("tbody tr");
/** The cells of the book's row holding `text`: วันที่, รายรับ / รายจ่าย, ประเภท, รายการ,
 *  โปรเจกต์, เงินเข้า, เงินออก, คงเหลือ, then its actions. */
const cells = (page: Page, text: string) =>
  ledgerRows(page).filter({ hasText: text }).getByRole("cell");
/** A card of this month's money, by its label. */
const card = (page: Page, label: string) =>
  region(page, "สรุปเงินของช่วงนี้")
    .locator("div")
    .filter({
      has: page.locator("small").filter({ hasText: new RegExp(`^${label}$`) }),
    })
    // The grid of the cards holds the label too: the card is the innermost.
    .last();
const thb = (x: number) =>
  `฿${x.toLocaleString("en-US", { minimumFractionDigits: 2 })}`;
/** The book's totals: no sign on what came in or went out; the net is a balance (− only). */
const totals = (count: number, moneyIn: number, out: number) => [
  `รวม ${count} รายการ`,
  `รวมเงินเข้า${thb(moneyIn)}`,
  `รวมเงินออก${thb(out)}`,
  `สุทธิ${moneyIn - out < 0 ? "−" : ""}${thb(Math.abs(moneyIn - out))}`,
  "",
];
const shown = (page: Page) => page.getByText(/^\d+ จาก \d+ รายการ$/);
/** A section of the page, by its name in the switch at the top. */
const section = (page: Page, name: string) =>
  page
    .getByRole("radiogroup", { name: "ส่วนของหน้า Accounting" })
    .getByRole("radio", { name, exact: true })
    .click();
/** The PO rows still to pay, in 「ค้างชำระ」. */
const owed = (page: Page) =>
  page.getByRole("table", { name: "รายการค้างชำระ" });
/** The cells of a PO still to pay: จ่ายให้, รายการ / เอกสาร, ประเภท, วันที่, ยอดค้าง, คงเหลือ. */
const owedCells = (page: Page, po: string) =>
  owed(page).locator("tbody tr").filter({ hasText: po }).getByRole("cell");
const closed = (page: Page) =>
  page.getByRole("table", { name: "รายการปิดยอด" });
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
/** A payment to Foodiva from Finance, of no PO: it fills the oldest PO first. */
const payFoodiva = async (page: Page, amount: string) => {
  await openPage(page, "Finance");
  await jot(page, "ชำระยอดค้าง");
  await fill(
    page,
    [/^ประเภท(?!บิล)/, "เนื้อ"],
    [/^ยอดจ่าย/, amount],
    [/^ผู้ขาย/, "Foodiva"],
  );
  await save(page);
  await openPage(page, "Accounting");
};
/** The header's 「บันทึกรายรับ」 / 「บันทึกรายจ่าย」: its form is titled by the noun alone. */
const jotLedger = async (page: Page, title: "รายรับ" | "รายจ่าย") => {
  await jotButtons(page)
    .filter({ hasText: new RegExp(`^บันทึก${title}$`) })
    .click();
  await expect(popupTitle(page)).toHaveText(title);
};
/** Jots an expense from the Accounting page: its bill type, then the pairs given. */
const expense = async (page: Page, ...pairs: [RegExp, string][]) => {
  await jotLedger(page, "รายจ่าย");
  await fill(page, [/^ประเภทบิล/, "เงินโอน"], ...pairs);
  await save(page);
};
/** Presses 「รายละเอียด」 at the end of a book row; a 「ลบ」 is in those details (UX-12) and
 *  is confirmed. */
const press = async (cellsOfRow: Locator, name: "รายละเอียด" | "ลบ") => {
  await cellsOfRow
    .last()
    .getByRole("button", { name: "รายละเอียด", exact: true })
    .click();
  if (name === "ลบ") {
    await popup(cellsOfRow.page())
      .getByRole("button", { name: "ลบ", exact: true })
      .click();
    await confirmDelete(cellsOfRow.page());
  }
};

test("Accounting: an uploaded attachment survives reload with its name and bytes, and the ledger exports Excel", async ({
  page,
}) => {
  await start(page, "seed");
  await signInAs(page, "owner");
  await openPage(page, "Accounting");
  await jotLedger(page, "รายรับ");
  await fill(
    page,
    [/^ประเภท/, "อื่นๆ"],
    [/^รายการ/, "อื่นๆ"],
    [/^ยอดรับ/, "50"],
    [/^รายรับของ/, "บริษัท"],
  );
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
  await page.reload();
  await expect(ledgerRows(page)).toHaveCount(1);
  const receipt = ledgerRows(page).getByRole("cell");
  await expect(receipt.nth(1)).toHaveText("รายรับ");
  await expect(receipt.nth(5)).toHaveText("฿50.00");
  // The row's details: the document opens from there (a CSV downloads, from local IndexedDB).
  await press(receipt, "รายละเอียด");
  const attachmentReady = page.waitForEvent("download");
  await popup(page)
    .getByRole("button", { name: "เปิดเอกสาร", exact: true })
    .click();
  const attachment = await attachmentReady;
  expect(attachment.suggestedFilename()).toBe(name);
  expect(await readFile((await attachment.path())!)).toEqual(bytes);
  await page.keyboard.press("Escape");
  await expect(popup(page)).toHaveCount(0);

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

test("V2-LED-01 V2-LED-02 V2-LED-07 a PO is owed by itself in ค้างชำระ, and what its seller is paid fills the oldest PO first, a row of the book per PO", async ({
  page,
}) => {
  await start(page, "seed");
  await signInAs(page, "owner");
  await openPage(page, "Accounting");
  await expect(page.getByText(/^ยังไม่มีรายการ PO เนื้อ/)).toBeVisible();

  await openPage(page, "Lots & Document");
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

  // No money moved: the book is still empty, and each PO is owed in full.
  await openPage(page, "Accounting");
  await expect(page.getByText(/^ยังไม่มีรายการ PO เนื้อ/)).toBeVisible();
  await expect(card(page, "เงินออก")).toContainText("฿0.00");
  await section(page, "ค้างชำระ");
  await expect(owed(page).locator("tbody tr")).toHaveCount(3);
  const first = owedCells(page, PO1);
  await expect(first.nth(0)).toHaveText("Foodiva");
  await expect(first.nth(2)).toHaveText("ใบสั่งซื้อ");
  await expect(first.nth(4)).toHaveText("฿70,000.00");
  await expect(first.nth(5)).toHaveText("฿70,000.00");
  const second = owedCells(page, PO2);
  await expect(second.nth(4)).toHaveText("฿35,000.00");
  // The PO รมควัน holds its estimate: 100 kg at the rate under 1,000 kg, ฿220.
  const smoke = owedCells(page, SO);
  await expect(smoke.nth(0)).toHaveText("Chef House");
  await expect(smoke.nth(4)).toHaveText("฿22,000.00");
  const owedTotals = owed(page).locator("tfoot").getByRole("cell");
  await expect(owedTotals).toHaveText([
    "รวม 3 รายการ",
    "รวม฿127,000.00",
    "รวม฿127,000.00",
    "",
  ]);

  // A payment names the seller, not a PO: ฿80,000.00 fills the older PO, the rest is on the next.
  await payFoodiva(page, "80000");
  await section(page, "ค้างชำระ");
  await expect(owed(page).locator("tbody tr")).toHaveCount(2);
  await expect(second.nth(5)).toHaveText("฿25,000.00");
  await expect(smoke.nth(5)).toHaveText("฿22,000.00");
  await expect(owedTotals).toHaveText([
    "รวม 2 รายการ",
    "รวม฿57,000.00",
    "รวม฿47,000.00",
    "",
  ]);
  const paidOff = closed(page)
    .locator("tbody tr")
    .filter({ hasText: PO1 })
    .getByRole("cell");
  await expect(paidOff.nth(4)).toHaveText("฿70,000.00");
  // The book: a row per PO the payment went to, each of what it took.
  await section(page, "บัญชี");
  await expect(ledger(page).getByRole("columnheader")).toHaveText([
    "วันที่",
    "รายรับ / รายจ่าย",
    "ประเภท",
    "รายการ",
    "โปรเจกต์",
    "เงินเข้า",
    "เงินออก",
    "คงเหลือ",
    "รายละเอียด / ลบ",
  ]);
  await expect(ledgerRows(page)).toHaveCount(2);
  // Newest first: what went to the second PO, then the first's; each is the PO's meat, of the
  // shop's project.
  const column = (n: number) => ledgerRows(page).locator(`td:nth-child(${n})`);
  await expect(column(2)).toHaveText(["รายจ่าย", "รายจ่าย"]);
  await expect(column(4)).toHaveText(["เนื้อ", "เนื้อ"]);
  await expect(column(5)).toHaveText([
    "Nerdnuea x LINE MAN",
    "Nerdnuea x LINE MAN",
  ]);
  await expect(column(7)).toHaveText(["฿10,000.00", "฿70,000.00"]);
  await expect(column(8)).toHaveText(["−฿80,000.00", "−฿70,000.00"]);
  await expect(card(page, "เงินออก")).toContainText("฿80,000.00");
  await expect(ledger(page).locator("tfoot").getByRole("cell")).toHaveText(
    totals(2, 0, 80000),
  );

  // Paid in full: the second PO is closed too, and only the smoking is owed.
  await payFoodiva(page, "25000");
  await section(page, "ค้างชำระ");
  await expect(owed(page).locator("tbody tr")).toHaveCount(1);
  await expect(owedTotals).toHaveText([
    "รวม 1 รายการ",
    "รวม฿22,000.00",
    "รวม฿22,000.00",
    "",
  ]);
  await expect(closed(page).locator("tbody tr")).toHaveCount(2);

  // The PO's number leads to the PO in Lots.
  await paidOff.nth(1).getByRole("button", { name: PO1 }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Lots & Document",
  );
  await expect(page.getByRole("main")).toContainText(PO1);
});

test("V2-LED-05 V2-LED-07 the Owner jots, edits and deletes an expense, and no branch receives one", async ({
  page,
}) => {
  await start(page, "seed");
  await signInAs(page, "owner");
  await createSku(page, "หมึกพิมพ์");
  await createSupplier(page, "ร้านกอไก่");
  await openPage(page, "Accounting");
  await expense(
    page,
    [/^ประเภท(?!บิล)/, "สินทรัพย์"],
    // An asset is offered by its name and the code the web issued it.
    [/^รายการ/, "หมึกพิมพ์AST-0001"],
    [/^ยอดจ่าย/, "500"],
    [/^จำนวน/, "2"],
    [/^รายจ่ายของ/, "บริษัท"],
    [/^สถานที่/, "คลังกลาง"],
    [/^ผู้ขาย/, "ร้านกอไก่"],
    [/^เลขที่อ้างอิง/, "RC-77"],
  );
  const ink = cells(page, "หมึกพิมพ์");
  await expect(ink.nth(1)).toHaveText("รายจ่าย");
  await expect(ink.nth(2)).toHaveText("สินทรัพย์");
  await expect(ink.nth(3)).toHaveText("หมึกพิมพ์");
  await expect(ink.nth(4)).toHaveText("ส่วนกลาง");
  await expect(ink.nth(5)).toHaveText("");
  await expect(ink.nth(6)).toHaveText("฿500.00");
  await expect(ink.nth(7)).toHaveText("−฿500.00");
  await expect(card(page, "เงินออก")).toContainText("฿500.00");

  // 「รายละเอียด」 opens the note locked; 「แก้ไข」 in it opens it for an edit.
  await press(ink, "รายละเอียด");
  await popup(page).getByRole("button", { name: "แก้ไข", exact: true }).click();
  await expect(popupTitle(page)).toHaveText("แก้ไข: รายจ่าย");
  await expect(form(page).getByLabel(/^รายการ/)).toHaveAttribute(
    "data-value",
    "หมึกพิมพ์",
  );
  await fill(page, [/^ยอดจ่าย/, "650"]);
  await form(page).getByRole("button", { name: "บันทึก", exact: true }).click();
  // Saved, the details come back locked, with the edit in them.
  await expect(
    popup(page).getByRole("status", { name: "ยอดจ่าย (บาท)" }),
  ).toHaveText("650");
  await page.keyboard.press("Escape");
  await expect(popup(page)).toHaveCount(0);
  await expect(ink.nth(6)).toHaveText("฿650.00");
  // The edit kept the item.
  await expect(ink.nth(3)).toHaveText("หมึกพิมพ์");
  await expect(card(page, "เงินออก")).toContainText("฿650.00");
  // A deleted one: the row and its money are gone.
  await expense(
    page,
    [/^ประเภท(?!บิล)/, "อื่นๆ"],
    [/^รายการ/, "จดผิด"],
    [/^ยอดจ่าย/, "40"],
    [/^รายจ่ายของ/, "บริษัท"],
    [/^สถานที่/, "คลังกลาง"],
  );
  await expect(card(page, "เงินออก")).toContainText("฿690.00");
  await expect(ledger(page).locator("tfoot").getByRole("cell")).toHaveText(
    totals(2, 0, 690),
  );
  await press(cells(page, "จดผิด"), "ลบ");
  await expect(ledgerRows(page)).toHaveCount(1);
  await expect(card(page, "เงินออก")).toContainText("฿650.00");
  await expect(shown(page)).toHaveText("1 จาก 1 รายการ");

  // The first row deleted too: the book is empty again.
  await press(ink, "ลบ");
  await expect(ledger(page)).toHaveCount(0);
  await expect(page.getByText(/^ยังไม่มีรายการ/)).toBeVisible();
  await expect(card(page, "เงินออก")).toContainText("฿0.00");

  // A branch has no Accounting page, and its copy holds no expense.
  await signInAs(page, "saladaeng");
  await expect(
    nav(page).getByRole("button", { name: "Accounting" }),
  ).toHaveCount(0);
  const copy = (await (await page.request.get("/api/local-db")).json()).payload;
  expect(copy.entries).toEqual([]);
  expect(JSON.stringify(copy)).not.toMatch(/หมึกพิมพ์|จดผิด/);
});

test("V2-LED-08 the search and the filters by direction, type and project narrow the book", async ({
  page,
}) => {
  await start(page, "seed");
  await signInAs(page, "owner");
  await createSku(page, "หมึกพิมพ์");
  await createSupplier(page, "ร้านกอไก่");
  // A PO paid in full: its payment is a row of the book, of the shop's project.
  await openPage(page, "Lots & Document");
  await createPo(
    page,
    "PO เนื้อ",
    [/^น้ำหนักเนื้อ(?!รอรับ|สไลด์)/, "100"],
    [/^ราคา \/ กก\./, "700"],
  );
  await payFoodiva(page, "70000");
  await expense(
    page,
    [/^ประเภท(?!บิล)/, "สินทรัพย์"],
    [/^รายการ/, "หมึกพิมพ์AST-0001"],
    [/^ยอดจ่าย/, "500"],
    [/^จำนวน/, "1"],
    [/^รายจ่ายของ/, "บริษัท"],
    [/^สถานที่/, "คลังกลาง"],
    [/^ผู้ขาย/, "ร้านกอไก่"],
    [/^เลขที่อ้างอิง/, "RC-77"],
  );
  await expense(
    page,
    [/^ประเภท(?!บิล)/, "วัสดุบรรจุภัณฑ์"],
    [/^รายการ/, "ซองข้าวเหนียวMAT-0003"],
    [/^ยอดจ่าย/, "120"],
    [/^จำนวน/, "100"],
    [/^รายจ่ายของ/, "Nerdnuea x LINE MAN"],
    [/^สถานที่/, "คลังกลาง"],
    [/^รายละเอียด/, "ขนาด 8x12"],
  );
  await jotLedger(page, "รายรับ");
  await fill(
    page,
    [/^ประเภท/, "อื่นๆ"],
    [/^รายการ/, "สาขาศาลาแดง"],
    [/^ยอดรับ/, "300"],
    [/^รายรับของ/, "Nerdnuea x LINE MAN"],
  );
  await save(page);
  await expect(shown(page)).toHaveText("4 จาก 4 รายการ");
  const search = page.getByLabel("ค้นหา", { exact: true });
  const direction = page.getByLabel("กรอง รายรับ / รายจ่าย");
  const itemType = page.getByLabel("กรอง ประเภท");
  const project = page.getByLabel("กรอง โปรเจกต์");
  /** The PO's payment: its item is the PO's meat. */
  const poRow = ledgerRows(page).filter({ hasText: "วัตถุดิบ" });

  // The search: the item, the detail, the seller, the reference and the code, in any case.
  for (const [word, found] of [
    ["หมึก", "หมึกพิมพ์"],
    ["8X12", "ซองข้าวเหนียว"],
    ["กอไก่", "หมึกพิมพ์"],
    ["foodiva", "วัตถุดิบ"],
    ["rc-77", "หมึกพิมพ์"],
    [PO1.toLowerCase(), "วัตถุดิบ"],
    ["ast-0001", "หมึกพิมพ์"],
    // A material's code, on the row that named the material.
    ["MAT-0003", "ซองข้าวเหนียว"],
  ]) {
    await search.fill(word);
    await expect(ledgerRows(page), word).toHaveCount(1);
    await expect(ledgerRows(page), word).toContainText(found);
    await expect(shown(page)).toHaveText("1 จาก 4 รายการ");
  }
  await search.fill("ไม่มีคำนี้");
  await expect(ledgerRows(page)).toHaveText(["ไม่มีรายการตามตัวกรอง"]);
  await expect(shown(page)).toHaveText("0 จาก 4 รายการ");
  // The cards read every row, whatever is filtered.
  await expect(card(page, "เงินออก")).toContainText("฿70,620.00");
  await expect(card(page, "เงินเข้า")).toContainText("฿300.00");
  await search.fill("");

  // โปรเจกต์: the names in the book, and ส่วนกลาง for a row of the company.
  expect((await choices(project)).sort()).toEqual(
    ["ทั้งหมด", "ส่วนกลาง", "Nerdnuea x LINE MAN"].sort(),
  );
  await pick(project, "ส่วนกลาง");
  await expect(ledgerRows(page)).toHaveCount(1);
  await expect(ledgerRows(page)).toContainText("หมึกพิมพ์");
  await pick(project, "Nerdnuea x LINE MAN");
  await expect(ledgerRows(page)).toHaveCount(3);
  await expect(poRow).toHaveCount(1);
  // Together with the project: the PO's raw meat alone.
  await pick(itemType, "วัตถุดิบ");
  await expect(ledgerRows(page)).toHaveCount(1);
  await expect(poRow).toContainText("฿70,000.00");
  await pick(itemType, "ทั้งหมด");
  await pick(project, "ทั้งหมด");

  // Together: money out, of a packaging material.
  await pick(direction, "รายรับ");
  await expect(ledgerRows(page)).toHaveCount(1);
  await expect(ledgerRows(page)).toContainText("สาขาศาลาแดง");
  await pick(direction, "รายจ่าย");
  await expect(ledgerRows(page)).toHaveCount(3);
  await pick(itemType, "วัสดุบรรจุภัณฑ์");
  await expect(ledgerRows(page)).toHaveCount(1);
  await expect(ledgerRows(page)).toContainText("ซองข้าวเหนียว");
  await expect(shown(page)).toHaveText("1 จาก 4 รายการ");
  // 「ล้างตัวกรอง」 clears every filter and the search.
  await page.getByRole("button", { name: "ล้างตัวกรอง", exact: true }).click();
  await expect(ledgerRows(page)).toHaveCount(4);
  await expect(direction).toHaveAttribute("data-value", "");
  await expect(itemType).toHaveAttribute("data-value", "");
});
