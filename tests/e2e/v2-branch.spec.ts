import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  bangkokDate,
  bell,
  confirmDelete,
  fill,
  form,
  jot,
  jotButtons,
  logRows,
  openBell,
  delivery,
  openPage,
  openProjectSettings,
  press as pressIn,
  openRow,
  pageButtons,
  pageTo,
  pickDay,
  popup,
  popupTitle,
  region,
  rows,
  save,
  saveSheet,
  sheetCell,
  signInAs,
  start,
  theDate,
  toast,
} from "./helpers";

/* Spec v2 section 11, items 8, 10–13 and 20: a branch's day, its daily stock sheets, and changing notes. */

const today = bangkokDate();
const year = today.slice(0, 4);
/** Daily Log: the row of a note as it was jotted, by its kind and the day the note is about
 *  (the cell of วันที่รายการ), `offset` days from today. */
const jotted = (page: Page, kind: string, offset = 0) =>
  rows(page, kind).filter({
    has: page.getByRole("cell", {
      name: new Date(`${bangkokDate(offset)}T00:00:00`).toLocaleDateString(
        "th-TH",
        { day: "numeric", month: "short", year: "numeric" },
      ),
      exact: true,
    }),
  });
/** A row of a stock table, by the item it starts with (behind its SKU, in a table with one). */
const stockRow = (card: Locator, item: string) =>
  card
    .getByRole("row", { name: new RegExp(`^((SKU|RM|CM|ING)-\\d+ )?${item}`) })
    .getByRole("cell");
/** The lines of the bell's list (open) that start with `text`. */
const todoLines = (page: Page, text: string) =>
  region(page, "การแจ้งเตือน")
    .locator("strong")
    .filter({ hasText: new RegExp(`^${text}`) });
/** Opens the sale form from the branch's Sales, as a branch does, on the day `offset`
 *  days from today: an earlier day is typed in the form's date. */
const jotSaleOf = async (page: Page, offset = 0) => {
  await openPage(page, "Sales");
  await jot(page, "ยอดขาย");
  if (offset) await fill(page, [theDate, bangkokDate(offset)]);
  await expect(form(page).getByLabel(theDate)).toHaveAttribute(
    "data-value",

    bangkokDate(offset),
  );
};
/** Opens a note's row and presses one of its buttons; a 「ลบ」 is confirmed. */
const press = async (row: Locator, name: "แก้ไข" | "ลบ") => {
  const head = row.getByRole("button").first();
  if ((await head.getAttribute("aria-expanded")) !== "true") await head.click();
  await row.getByRole("button", { name, exact: true }).click();
  if (name === "ลบ") await confirmDelete(row.page());
};
/** The same on a row of the Daily Log: its buttons are in the row that opens under it. */
const pressLog = async (row: Locator, name: "แก้ไข" | "ลบ") => {
  await (await openRow(row)).getByRole("button", { name, exact: true }).click();
  if (name === "ลบ") await confirmDelete(row.page());
};

test("8 · V2-PAY-05 a packaging payment with a quantity is in the branch's stock at once, jotted by the Owner or by the branch", async ({
  page,
}) => {
  await start(page, "seed");
  await signInAs(page, "owner");
  // Stock: the branches' meat and ingredients, as their daily sheets read, with row editing.
  await openPage(page, "Stock");
  const shelves = region(page, "เนื้อปรุงสุก (กก.)");
  // A branch starts empty: 0, not a sheet to set up first.
  // A row per item as on Inventory: where it is, each place a column. A branch holds the
  // cooked meat (CM-), never the raw.
  await expect(stockRow(shelves, "เนื้อรมควัน")).toHaveText([
    "CM-0001",
    // The code again under the name, which only a phone shows.
    "เนื้อรมควันCM-0001",
    "0 กก.",
    "0 กก.",
    "0 กก.",
    "0 กก.",
    "—",
    "0 กก.",
    "ยังไม่ตั้งยอด",
    "",
  ]);
  // Its head offers one button, for meat and goods alike; no input.
  await expect(jotButtons(page)).toHaveText(["จัดสรร"]);
  await expect(page.getByRole("main").getByRole("textbox")).toHaveCount(0);
  // Inventory: one table, a row per item and a column per place.
  await openPage(page, "Inventory");
  const table = region(page, "รายการทั้งหมด");
  await expect(table.getByRole("columnheader")).toHaveText([
    "SKU",
    "รายการ",
    "รายละเอียด / สเปก",
    "คลังกลาง",
    "สาขาศาลาแดง",
    "สาขามีนบุรี",
    "Nerdnuea x Paragon",
    "ระหว่างส่ง",
    "รวม",
    "สถานะ",
    "ผู้ขาย / ผู้ให้บริการ",
    "วันที่ซื้อล่าสุด",
    "จำนวนซื้อ",
    "แก้ไข",
  ]);
  const boxes = table
    .getByRole("row", { name: /^MAT-0001 กล่องบรรจุ/ })
    .getByRole("cell");
  // Nothing was bought into the central warehouse, and nothing is on its way.
  await expect(boxes.nth(3)).toHaveText("0");
  await expect(boxes.nth(5)).toHaveText("0 กล่อง");
  await expect(boxes.nth(6)).toHaveText("0");
  await expect(boxes.nth(7)).toHaveText("—");
  await expect(boxes.nth(8)).toHaveText("0");
  // No branch set it and nothing moved it: not "หมด".
  await expect(boxes.nth(9)).toHaveText("ยังไม่ตั้งยอด");
  await openPage(page, "Finance", delivery);
  await jot(page, "จ่ายเงิน");
  await fill(
    page,
    [/^หมวด/, "แพ็กเกจ/วัสดุ"],
    [/^ยอดค้างชำระ \(บาท\)/, "500"],
    [/^รายการที่ซื้อ/, "กล่องบรรจุ"],
    [/^จำนวน/, "50"],
    [/^สาขา/, "มีนบุรี"],
  );
  await save(page);
  await openPage(page, "Inventory");
  await expect(boxes.nth(8)).toHaveText("50");
  // The search takes the code the web issued (a material's own id is never shown).
  await page.getByLabel("ค้นหา").fill("mat-0001");
  await expect(table).toContainText("1 จาก 23 รายการ");
  await expect(
    table.getByRole("button", { name: "แก้ไข กล่องบรรจุ", exact: true }),
  ).toBeVisible();
  await expect(table.getByRole("textbox")).toHaveCount(0);

  // The branch has it at once, and never sees what it cost.
  await signInAs(page, "minburi");
  await expect(rows(page, "pay")).toHaveCount(0);
  const sent = await (await page.request.get("/api/local-db")).json();
  expect(sent.payload.entries.map((e: { values: object }) => e.values)).toEqual(
    [{ category: "packaging", item: "m1", qty: "50", branch: "มีนบุรี" }],
  );
  // Its Stock: the cooked meat, not the raw. The seed has no ingredient yet
  // (「รายชื่อวัตถุดิบ」), so no other row: no raw rice or chili row of its own any more.
  await openPage(page, "Stock");
  await expect(sheetCell(page, "คงเหลือ", "เนื้อรมควัน")).toBeVisible();
  await expect(sheetCell(page, "คงเหลือ", "เนื้อ")).toHaveCount(0);
  await expect(sheetCell(page, "คงเหลือ", "น้ำพริก")).toHaveCount(0);
  await expect(sheetCell(page, "คงเหลือ", "ข้าวเหนียวดิบ")).toHaveCount(0);
  // Its Inventory: the payment is the day's receipt, and all the branch holds.
  await openPage(page, "Inventory");
  await expect(sheetCell(page, "คงเหลือ", "กล่องบรรจุ")).toHaveText("50 กล่อง");
  // Its own payment, jotted from its Inventory, adds to the same shelf.
  await jot(page, "จ่ายเงิน");
  await fill(
    page,
    [/^หมวด/, "แพ็กเกจ/วัสดุ"],
    [/^ยอดค้างชำระ \(บาท\)/, "100"],
    [/^รายการที่ซื้อ/, "กล่องบรรจุ"],
    [/^จำนวน/, "20"],
  );
  await save(page);
  await expect(sheetCell(page, "คงเหลือ", "กล่องบรรจุ")).toHaveText("70 กล่อง");

  // The other branch has none of it.
  await signInAs(page, "saladaeng");
  await openPage(page, "Inventory");
  await expect(sheetCell(page, "คงเหลือ", "กล่องบรรจุ")).toHaveText("0 กล่อง");
});

test("10 · V2-PAY-06 a sale's branch expense and a gift box's shipping fee are in Finance once, under อื่น ๆ and การตลาด", async ({
  page,
}) => {
  await start(page, "seed");
  await signInAs(page, "saladaeng");
  await jotSaleOf(page);
  await expect(form(page).getByLabel(/^ค่าใช้จ่ายสาขา/)).toBeVisible();
  await expect(form(page)).toContainText(
    "นับเป็นรายการจ่ายเงินแล้ว ไม่ต้องจดจ่ายเงินซ้ำ",
  );
  await fill(
    page,
    [/^กล่องมาตรฐาน/, "10"],
    [/^ยอดขาย LINE MAN/, "3500"],
    [/^ค่าใช้จ่ายสาขา/, "150"],
    [/^ผู้จ่าย/, "น้องฝน"],
  );
  await save(page);
  await openPage(page, "Sales");
  await jot(page, "กล่องแจก");
  await fill(
    page,
    [/^ชื่ออินฟลูเอนเซอร์/, "@kinkubnong"],
    [/^กล่องมาตรฐาน/, "2"],
    [/^ค่าส่ง/, "80"],
  );
  await save(page);
  // Neither made a payment note.
  await openPage(page, "Daily Log");
  await expect(rows(page, "sale")).toContainText("ค่าใช้จ่ายสาขา ฿150.00");
  await expect(rows(page, "pay")).toHaveCount(0);

  await signInAs(page, "owner");
  await openPage(page, "Overview", delivery);
  const pl = region(page, "P&L รายเดือน");
  const line = (name: RegExp) =>
    pl.getByRole("row", { name }).getByRole("cell").nth(1);
  await expect(line(/^อื่น ๆ/)).toHaveText("−฿150.00");
  await expect(line(/^การตลาด/)).toHaveText("−฿80.00");
  for (const name of [/^เนื้อ/, /^แพ็กเกจ/, /^วัตถุดิบ/, /^ขนส่ง/, /^ค่าแรง/])
    await expect(line(name)).toHaveText("—");
  // ฿230.00 out in all: each counted once. A sale note is no P&L money (only sales receipts are).
  await expect(region(page, "ตัวเลขของเดือน")).toContainText("−฿230.00");
  await expect(line(/^กำไรจากการดำเนินงาน/)).toHaveText("−฿230.00");
  // Finance: ฿230.00 paid in all, ฿150.00 of it out of น้องฝน's pocket and still owed to her.
  await openPage(page, "Finance", delivery);
  await expect(region(page, "เงินของเดือน")).toContainText("−฿230.00");
  await expect(
    region(page, "เงินที่พนักงานสำรองจ่าย")
      .getByRole("row", { name: /^น้องฝน/ })
      .getByRole("cell"),
  ).toHaveText(["น้องฝน", "฿150.00", "฿0.00", "฿150.00", "คืนเงิน"], {
    useInnerText: true,
  });
  await expect(region(page, "รายการเงินเข้า–ออกล่าสุด")).toContainText(
    "ยังไม่มีรายการเงินเข้า–ออก",
  );
});

test("11 · V2-PG-01 a day the branch jotted something on with no sale is in the bell, and out of it once the sale is jotted; a day with no note asks for nothing", async ({
  page,
}) => {
  await start(page, "seed");
  await signInAs(page, "saladaeng");
  const nothingDue = () =>
    expect(bell(page)).toHaveAccessibleName(
      "การแจ้งเตือนที่ยังไม่ได้อ่าน 0 รายการ",
    );
  await openPage(page, "Daily Log");
  // Nothing jotted (the shop was closed): the log is empty and nothing is to do.
  await nothingDue();
  await expect(page.locator("[data-entry]")).toHaveCount(0);
  // A note of today that is no sale: the branch was open, so today's sale is due.
  await openPage(page, "Sales");
  await jot(page, "กล่องแจก");
  await fill(
    page,
    [/^ชื่ออินฟลูเอนเซอร์/, "@kinkubnong"],
    [/^กล่องมาตรฐาน/, "2"],
  );
  await save(page);
  await openPage(page, "Daily Log");
  // Daily Log is for looking: the note is a row of it, and the reminder is in the bell alone:
  // today's sale, and no earlier day's.
  await expect(rows(page, "influencerBox")).toHaveCount(1);
  await expect(page.getByRole("main")).not.toContainText("ยังไม่ได้จด");
  await openBell(page);
  await expect(todoLines(page, "ยอดขาย")).toHaveText(["ยอดขาย วันนี้"]);
  await page.keyboard.press("Escape");

  await jotSaleOf(page);
  await fill(page, [/^กล่องมาตรฐาน/, "24"], [/^ยอดขาย LINE MAN/, "8200"]);
  await save(page);
  await openPage(page, "Daily Log");
  await expect(jotted(page, "sale")).toContainText("+฿8,200.00");
  await nothingDue();

  // V2-RUL-04, V2-PG-02: an earlier day is jotted the same way; nothing is closed.
  await jotSaleOf(page, -1);
  await fill(page, [/^กล่องมาตรฐาน/, "20"], [/^ยอดขาย LINE MAN/, "6900"]);
  await save(page);
  await openPage(page, "Daily Log");
  await expect(jotted(page, "sale", -1)).toContainText("+฿6,900.00");
  await nothingDue();
});

test("11 · V2-PG-01 a sale is due only for a day of the last 7 the branch itself jotted on: an older day, a closed day and a note the Owner jots for the branch raise none, and no daily sheet is asked for", async ({
  page,
}) => {
  await start(page, "seed");
  await signInAs(page, "saladaeng");
  /** A day as a line of the bell names it, `offset` days from today. */
  const short = (offset: number) =>
    new Date(`${bangkokDate(offset)}T00:00:00Z`).toLocaleDateString("th-TH", {
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    });
  const giftBoxOf = async (offset: number) => {
    await openPage(page, "Sales");
    await jot(page, "กล่องแจก");
    await fill(
      page,
      [theDate, bangkokDate(offset)],
      [/^ชื่ออินฟลูเอนเซอร์/, "@kinkubnong"],
      [/^กล่องมาตรฐาน/, "2"],
    );
    await save(page);
  };
  /** The bell's list (open) asks for no daily sheet, whatever is saved. */
  const noSheetAsked = async () => {
    await expect(todoLines(page, "ใบสต๊อกรายวัน")).toHaveCount(0);
    await expect(region(page, "การแจ้งเตือน")).not.toContainText(
      "ยังไม่ได้บันทึก",
    );
  };
  // The branch was open three days ago and eight days ago, and jotted no sale on either.
  await giftBoxOf(-3);
  await giftBoxOf(-8);
  // Three days ago is due. Eight days ago is past the 7 days, and every other day (today
  // too) has no note of the branch: closed, nothing to ask.
  await openBell(page);
  const due = `ยอดขาย ${short(-3)}`;
  await expect(todoLines(page, "ยอดขาย")).toHaveText([due]);
  await noSheetAsked();
  await page.keyboard.press("Escape");

  // The Owner reads the same line, led by the branch's name: a status that opens nothing.
  await signInAs(page, "owner");
  const anySale = "(ศาลาแดง|มีนบุรี): ยอดขาย";
  await openBell(page);
  await expect(todoLines(page, anySale)).toHaveText([`ศาลาแดง: ${due}`]);
  await expect(
    region(page, "การแจ้งเตือน").getByRole("button", { name: /ยอดขาย/ }),
  ).toHaveCount(0);
  await todoLines(page, anySale).click();
  await expect(popup(page)).toHaveCount(0);
  await noSheetAsked();
  await page.keyboard.press("Escape");
  // A payment the Owner jots for the other branch today is not that branch being open.
  await openPage(page, "Finance", delivery);
  await jot(page, "จ่ายเงิน");
  await fill(
    page,
    [/^หมวด/, "แพ็กเกจ/วัสดุ"],
    [/^ยอดค้างชำระ \(บาท\)/, "500"],
    [/^รายการที่ซื้อ/, "กล่องบรรจุ"],
    [/^จำนวน/, "50"],
    [/^สาขา/, "มีนบุรี"],
  );
  await save(page);
  await openBell(page);
  await expect(todoLines(page, anySale)).toHaveText([`ศาลาแดง: ${due}`]);
  await page.keyboard.press("Escape");
  // Nor to the branch itself: มีนบุรี has nothing to do.
  await signInAs(page, "minburi");
  await expect(bell(page)).toHaveAccessibleName(
    "การแจ้งเตือนที่ยังไม่ได้อ่าน 0 รายการ",
  );

  // The branch's line opens the sale form on that day; saved, the line is gone.
  await signInAs(page, "saladaeng");
  await openBell(page);
  await region(page, "การแจ้งเตือน").getByRole("button", { name: due }).click();
  await expect(popupTitle(page)).toHaveText("ยอดขาย");
  await expect(form(page).getByLabel(theDate)).toHaveAttribute(
    "data-value",
    bangkokDate(-3),
  );
  await fill(page, [/^กล่องมาตรฐาน/, "20"], [/^ยอดขาย LINE MAN/, "6900"]);
  await save(page);
  await expect(bell(page)).toHaveAccessibleName(
    "การแจ้งเตือนที่ยังไม่ได้อ่าน 0 รายการ",
  );

  // Today's sheet is there to save, and is not saved.
  await openPage(page, "Inventory");
  await expect(page.getByRole("main")).toContainText("ยังไม่บันทึกวันนี้");
  // The bell asks neither account for the sheet, and for no sale.
  await openBell(page);
  await expect(todoLines(page, "ยอดขาย")).toHaveCount(0);
  await noSheetAsked();
  await page.keyboard.press("Escape");
  await signInAs(page, "owner");
  await openBell(page);
  await expect(todoLines(page, anySale)).toHaveCount(0);
  await noSheetAsked();
});

test("12 · V2-BR-09 a branch starts empty, takes meat in and saves the day's sheet: it locks, a save of the same day again does not deduct twice, and with no component set a sale takes no stock", async ({
  page,
}) => {
  await start(page, "seed");
  await signInAs(page, "saladaeng");
  await openPage(page, "Stock");
  const main = page.getByRole("main");
  const left = sheetCell(page, "คงเหลือ", "เนื้อรมควัน");
  const editSheet = main.getByRole("button", { name: "แก้ไขบันทึก" });
  // A branch starts empty: its sheet is there at once, at 0, until meat comes in.
  await expect(left).toHaveText("0 กก.");
  await jot(page, "รับเนื้อเข้าสาขา");
  await fill(page, [/^น้ำหนักรับเข้าสาขา/, "20"]);
  await save(page);
  await expect(left).toHaveText("20 กก.");
  await expect(main).toContainText("ยังไม่บันทึกวันนี้");
  await expect(editSheet).toHaveCount(0);

  // Waste is part of ใช้ไป: 20 − 5, not 20 − 5 − 0.5.
  await saveSheet(
    page,
    "น้องฝน",
    ["ใช้ไป", "เนื้อรมควัน", "5"],
    ["Waste / ทิ้ง", "เนื้อรมควัน", "0.5"],
    ["สาเหตุ waste", "เนื้อรมควัน", "ขอบไหม้"],
  );
  await expect(left).toHaveText("15 กก.");
  // Saved: the figures are text, and 「แก้ไขบันทึก」 opens them again.
  await expect(main).toContainText("บันทึกวันนี้แล้ว");
  await expect(sheetCell(page, "ใช้ไป", "เนื้อรมควัน")).toHaveCount(0);
  await expect(main.getByRole("spinbutton")).toHaveCount(0);
  await expect(editSheet).toBeVisible();
  await editSheet.click();
  await expect(sheetCell(page, "ใช้ไป", "เนื้อรมควัน")).toHaveValue("5");
  await main.getByRole("button", { name: "ยกเลิก", exact: true }).click();
  await expect(sheetCell(page, "ใช้ไป", "เนื้อรมควัน")).toHaveCount(0);
  // The same day again is an edit: 20 − 6.
  await saveSheet(page, "น้องฝน", ["ใช้ไป", "เนื้อรมควัน", "6"]);
  await expect(left).toHaveText("14 กก.");
  await expect(editSheet).toBeVisible();
  // Locked on the way back in.
  await openPage(page, "Daily Log");
  await expect(rows(page, "daily")).toHaveCount(1);
  await openPage(page, "Stock");
  await expect(editSheet).toBeVisible();
  await expect(left).toHaveText("14 กก.");

  // A sale is jotted from Sales and has no meat to type; the standard box's only component
  // in the seed is the meat, which a sale never takes (the branch weighs it), so its boxes
  // take no stock.
  await expect(jotButtons(page)).toHaveText(["รับเนื้อเข้าสาขา", "จ่ายเงิน"]);
  await jotSaleOf(page);
  await expect(form(page).getByLabel(/^เนื้อที่/)).toHaveCount(0);
  await fill(page, [/^กล่องมาตรฐาน/, "10"], [/^ยอดขาย LINE MAN/, "3500"]);
  await save(page);
  await expect(rows(page, "sale")).toContainText("+฿3,500.00");
  await openPage(page, "Stock");
  await expect(left).toHaveText("14 กก.");

  // The other branch is told nothing of it.
  await signInAs(page, "minburi");
  await openPage(page, "Stock");
  await expect(left).toHaveText("0 กก.");
  const copy = (await (await page.request.get("/api/local-db")).json()).payload;
  expect(copy.entries).toEqual([]);

  // The Owner reads it: what is left, the day's waste and its reason, and the 7 days' waste.
  await signInAs(page, "owner");
  await openPage(page, "Stock");
  const meat = stockRow(region(page, "เนื้อปรุงสุก (กก.)"), "เนื้อรมควัน");
  await expect(meat.nth(3)).toHaveText("14 กก.Waste 0.5 กก.ขอบไหม้");
  await expect(meat.nth(4)).toHaveText("0 กก.");
  await expect(region(page, "Waste ย้อนหลัง 7 วัน")).toContainText("ขอบไหม้");
  await expect(page.getByRole("main").getByRole("textbox")).toHaveCount(0);
  await expect(page.getByRole("main").getByRole("spinbutton")).toHaveCount(0);
});

test("12b · V2-CAL-10 a product the Owner adds in Settings is a count field of the sale form, and a sale takes the branch's stock by each product's components", async ({
  page,
}) => {
  await start(page, "seed");
  await signInAs(page, "owner");
  await openProjectSettings(page, "สต๊อก");
  // The chili first: an ingredient of 「รายการวัตถุดิบ」, counted in tubes, issued ING-0001.
  const ingredients = region(page, "รายการวัตถุดิบ");
  await pressIn(ingredients, "เพิ่มวัตถุดิบ");
  await ingredients.getByLabel("ชื่อวัตถุดิบ ใหม่").fill("น้ำพริก");
  await ingredients.getByLabel("หน่วยนับ ใหม่").fill("หลอด");
  await pressIn(ingredients, "บันทึก");
  await expect(toast(page, "บันทึกแล้ว: รายการวัตถุดิบ")).toBeVisible();
  await expect(
    ingredients.getByRole("row", { name: /^ING-0001/ }),
  ).toBeVisible();
  // The products are a table; one opens as a page in its place.
  await openProjectSettings(page, "ขาย");
  const list = region(page, "รายการสินค้า");
  const product = list;
  /** Adds a component to the product in the form, with what a piece takes of it. */
  const component = async (item: string, qty: string) => {
    await product.getByRole("combobox", { name: "เพิ่มส่วนประกอบ" }).fill(item);
    // The stock items come before the materials named after them.
    await page
      .getByRole("option", { name: new RegExp(`^${item}`) })
      .first()
      .click();
    await product.getByLabel(`จำนวน ${item}`).fill(qty);
  };
  const saveProduct = async () => {
    await pressIn(product, "บันทึก");
    await expect(product.getByLabel("ชื่อสินค้า")).toHaveCount(0);
  };
  // The standard box is there from the start, made of the cooked meat alone (the seed); its
  // details open as a page.
  await expect(list.getByRole("row")).toHaveCount(2);
  await expect(list).toContainText("เนื้อรมควัน 120");
  await list.getByRole("button", { name: "รายละเอียด กล่องมาตรฐาน" }).click();
  await expect(product.getByRole("button", { name: "ลบสินค้า" })).toBeVisible();
  await expect(product.getByLabel("จำนวน เนื้อรมควัน")).toHaveValue("120");
  await component("น้ำพริก", "1");
  await saveProduct();
  await expect(list).toContainText(/เนื้อรมควัน 120 \S+ · น้ำพริก 1 หลอด/);
  // A second product, of two tubes, with nothing set yet.
  await list.getByRole("button", { name: "เพิ่มสินค้า" }).click();
  await expect(product).toContainText("ยังไม่ตั้งส่วนประกอบ");
  await product.getByLabel("ชื่อสินค้า").fill("น้ำพริกแพ็กคู่");
  await product.getByLabel(/^ราคาขายต่อชิ้น/).fill("55");
  await component("น้ำพริก", "2");
  // A quantity that is no number is refused, in words.
  await product.getByLabel("จำนวน น้ำพริก").fill("สอง");
  await product.getByRole("button", { name: "บันทึก", exact: true }).click();
  await expect(product.getByRole("alert")).toHaveText(
    "รายการสินค้า: จำนวนส่วนประกอบของ「น้ำพริกแพ็กคู่」ใส่เป็นตัวเลข 0 ขึ้นไป",
  );
  await product.getByLabel("จำนวน น้ำพริก").fill("2");
  await saveProduct();
  await expect(list.getByRole("row")).toHaveCount(3);
  await expect(list).toContainText("น้ำพริก 2 หลอด");
  await expect(list).toContainText("55.00");

  // The branch's sale form asks for both, and the tubes sold apart have no field of their own.
  await signInAs(page, "saladaeng");
  await openPage(page, "Stock");
  await saveSheet(
    page,
    "น้องฝน",
    ["รับเพิ่ม", "เนื้อรมควัน", "20"],
    ["รับเพิ่ม", "น้ำพริก", "50"],
  );
  await jotSaleOf(page);
  await expect(form(page).getByLabel(/^น้ำพริกหลอดที่ขายแยก/)).toHaveCount(0);
  // A row per product: the form opens on the box, and the second row takes the pack.
  await form(page).getByRole("button", { name: "เพิ่มรายการ" }).click();
  await fill(
    page,
    [/^กล่องมาตรฐาน/, "10"],
    [/^น้ำพริกแพ็กคู่/, "3"],
    [/^ยอดขาย LINE MAN/, "3665"],
  );
  await save(page);
  await expect(rows(page, "sale")).toContainText("กล่องมาตรฐาน 10");
  await expect(rows(page, "sale")).toContainText("น้ำพริกแพ็กคู่ 3");
  // The meat is not taken, the branch weighs it; a tube a box and two a pack.
  await openPage(page, "Stock");
  const main = page.getByRole("main");
  await expect(main.getByLabel("ตัดจากยอดขาย เนื้อรมควัน")).toHaveText(
    "มียอดขาย · ชั่งแล้วกรอกน้ำหนักที่ใช้ไปเอง",
  );
  await expect(main.getByLabel("ตัดจากยอดขาย น้ำพริก")).toHaveText(
    "ตัดจากยอดขาย 16",
  );
  await expect(sheetCell(page, "คงเหลือ", "เนื้อรมควัน")).toHaveText("20 กก.");
  await expect(sheetCell(page, "คงเหลือ", "น้ำพริก")).toHaveText("34 หลอด");
});

test("13 · V2-CAL-10 V2-BR-11 a day opens on what the day before left, and an item a branch adds is on both branches' sheets", async ({
  page,
}) => {
  await start(page, "seed");
  await signInAs(page, "saladaeng");
  await openPage(page, "Inventory");
  const main = page.getByRole("main");
  const left = sheetCell(page, "คงเหลือ", "กล่องบรรจุ");
  // Yesterday's sheet: 100 in, 30 used.
  await pickDay(main.getByLabel(/^วันที่บันทึก/), bangkokDate(-1));
  await saveSheet(
    page,
    "น้องฝน",
    ["รับเพิ่ม", "กล่องบรรจุ", "100"],
    ["ใช้ไป", "กล่องบรรจุ", "30"],
  );
  await expect(left).toHaveText("70 กล่อง");
  // Today opens on it, not yet saved.
  await pickDay(main.getByLabel(/^วันที่บันทึก/), today);
  await expect(main).toContainText("ยังไม่บันทึกวันนี้");
  await expect(left).toHaveText("70 กล่อง");
  // What was carried forward feeds คงเหลือ and is not shown.
  await expect(
    main.getByRole("row", { name: /^(MAT-0001 )?กล่องบรรจุ/ }),
  ).not.toContainText("ยกมา");
  // The search takes a name or a SKU, as the Owner's does.
  await page.getByLabel("ค้นหา").fill("mat-0001");
  await expect(left).toBeVisible();
  await expect(sheetCell(page, "คงเหลือ", "ซองเนื้อ")).toHaveCount(0);
  await page.getByLabel("ค้นหา").fill("");

  // A new item, with its own unit.
  await main.getByRole("button", { name: "เพิ่มสินค้า" }).click();
  const dialog = page.getByRole("dialog", { name: "เพิ่มรายการสินค้า" });
  await dialog.getByLabel(/^ชื่อสินค้า/).fill("ช้อนไม้");
  await dialog.getByLabel(/^หน่วยนับ/).fill("แพ็ก");
  await dialog.getByRole("button", { name: "บันทึก", exact: true }).click();
  await expect(toast(page, "จดแล้ว: รายการสินค้า · ช้อนไม้")).toBeVisible();
  // The sheet is paged: the new row, last, is found by the search.
  await page.getByLabel("ค้นหา").fill("ช้อนไม้");
  await expect(sheetCell(page, "คงเหลือ", "ช้อนไม้")).toHaveText("0 แพ็ก");
  // A name the list has is refused.
  await main.getByRole("button", { name: "เพิ่มสินค้า" }).click();
  await dialog.getByLabel(/^ชื่อสินค้า/).fill("ช้อนไม้");
  await dialog.getByRole("button", { name: "บันทึก", exact: true }).click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await dialog.getByRole("button", { name: "ยกเลิก" }).click();

  // The other branch has the item, and none of this branch's figures.
  await signInAs(page, "minburi");
  await openPage(page, "Inventory");
  await page.getByLabel("ค้นหา").fill("ช้อนไม้");
  await expect(sheetCell(page, "คงเหลือ", "ช้อนไม้")).toHaveText("0 แพ็ก");
  const copy = (await (await page.request.get("/api/local-db")).json()).payload;
  expect(copy.entries.map((e: { kind: string }) => e.kind)).toEqual([
    "stockItem",
  ]);
  // The Owner's Settings lists it with its unit.
  await signInAs(page, "owner");
  await openProjectSettings(page, "สต๊อก");
  const materials = region(page, "รายการวัสดุ");
  await materials.getByRole("searchbox").fill("ช้อนไม้");
  await expect(
    materials.getByRole("row", { name: /^MAT-0024 ช้อนไม้/ }),
  ).toContainText("แพ็ก");
});

test("20 · V2-PG-03 a note of an earlier day is edited, deleted and put back by 「เลิกทำ」: a sale, a receipt, a Lot's notes, a payment", async ({
  page,
}) => {
  await start(page, "sample");
  await signInAs(page, "saladaeng");
  // A change is a row of the log, beside the notes jotted: none yet.
  const changes = page.locator('tr[data-entry]:not([data-action="jot"])');
  // A branch signs in to its Stock page.
  await openPage(page, "Daily Log");
  await expect(logRows(page, "jot").first()).toBeVisible();
  await expect(changes).toHaveCount(0);

  // The sale of three days ago has no money typed, which is no longer asked for: edit it
  // anyway. The latest edit can be undone from its log row.
  // The log is paged: each row is looked for on its page.
  const sale = jotted(page, "sale", -3);
  await expect(await openRow(await pageTo(sale))).not.toContainText(
    "ยังไม่ได้จด",
  );
  await pressLog(sale, "แก้ไข");
  await page
    .getByRole("main")
    .getByLabel(/^ยอดขาย LINE MAN/)
    .fill("7000");
  await page
    .getByRole("button", { name: "บันทึก ยอดขาย", exact: true })
    .click();
  await expect(toast(page, "แก้แล้ว: ยอดขาย")).toBeVisible();
  // The edit is a row of its own, with the note as the edit left it; the row of the note
  // keeps what was first jotted.
  const edit = await pageTo(logRows(page, "edit"));
  await expect(edit).toContainText("ยอดขาย");
  await expect(edit).toContainText("– → 7,000.00 บาท");
  await expect(edit).toContainText("+฿7,000.00");
  await pageTo(sale);
  await expect(sale).toContainText("แก้ไขภายหลัง");
  await expect(sale).not.toContainText("฿7,000.00");
  await pageTo(edit);
  await expect(
    (await openRow(edit)).getByRole("button", { name: "เลิกทำ", exact: true }),
  ).toBeVisible();
  await expect(changes).toHaveCount(1);

  // The receipt of five days ago: delete it, then 「เลิกทำ」 on the toast.
  const receipt = await pageTo(jotted(page, "receive", -5));
  await expect(receipt).toContainText("20 กก.");
  await pressLog(receipt, "ลบ");
  // Its row stays, as what was jotted, and says the note is gone.
  await expect(receipt).toContainText("ลบแล้ว");
  await expect(await pageTo(logRows(page, "void"))).toContainText(
    "รับเนื้อเข้าสาขา",
  );
  await toast(page, "ลบแล้ว: รับเนื้อเข้าสาขา")
    .getByRole("button", { name: "เลิกทำ" })
    .click();
  await expect(toast(page, "กู้คืนแล้ว: รับเนื้อเข้าสาขา")).toBeVisible();
  await pageTo(receipt);
  await expect(receipt).toContainText("20 กก.");
  await expect(receipt).not.toContainText("ลบแล้ว");
  await expect(await pageTo(logRows(page, "void"))).toContainText(
    "ย้อนกลับแล้ว",
  );

  // The Owner: two notes of a PO รมควัน's round, of weeks ago.
  await signInAs(page, "owner");
  await openPage(page, "Lots & Documents");
  // The page opens on PO เนื้อ (2026-12-18).
  await page.getByRole("radio", { name: /^PO รมควัน/ }).click();
  await page
    .locator("[data-lot]")
    .filter({ hasText: `SO-${year}-0001` })
    .click();
  const lot = region(page, `SO-${year}-0001`);
  const yieldOf = lot
    .locator("dt")
    .filter({ hasText: /^Yield$/ })
    .locator("xpath=following-sibling::dd");
  await expect(yieldOf).toHaveText("52%");
  await press(lot.locator('[data-kind="smoked"]'), "แก้ไข");
  await expect(lot.getByLabel("วันที่", { exact: true })).toHaveAttribute(
    "data-value",
    bangkokDate(-16),
  );
  await lot.getByLabel(/^น้ำหนักหลังรมควัน/).fill("100");
  await lot
    .getByRole("button", { name: "บันทึก น้ำหนักหลังรมควัน", exact: true })
    .click();
  await expect(yieldOf).toHaveText("50%");
  const weighed = lot.locator('[data-kind="cmReceive"]');
  await press(weighed, "ลบ");
  await expect(weighed).toHaveCount(0);
  await toast(page, "ลบแล้ว: รับเนื้อที่โรงรมควัน")
    .getByRole("button", { name: "เลิกทำ" })
    .click();
  await expect(weighed).toContainText("199.2 กก.");

  // A payment of 20 days ago: edit it and delete it. Its log row offers an undo.
  // What is paid for meat is the company's: the balance is on Accounting.
  await openPage(page, "Accounting");
  const foodiva = region(page, "ยอดค้างจ่ายแยกผู้ขาย / ผู้ให้บริการ")
    .getByRole("row", { name: /^Foodiva/ })
    .getByRole("cell");
  await expect(foodiva.nth(2)).toHaveText("฿70,000.00");
  // The deposit is part of its PO's row there: it is changed from Daily Log.
  await openPage(page, "Daily Log");
  const deposit = logRows(page, "jot")
    .and(rows(page, "pay"))
    .filter({ hasText: "มัดจำค่าเนื้อ" });
  await (
    await openRow(await pageTo(deposit))
  )
    .getByRole("button", { name: "แก้ไข", exact: true })
    .click();
  await page
    .getByRole("main")
    .getByLabel("ยอดค้างชำระ", { exact: true })
    .fill("60000");
  await page
    .getByRole("button", { name: "บันทึก จ่ายเงิน", exact: true })
    .click();
  await openPage(page, "Accounting");
  await expect(foodiva.nth(2)).toHaveText("฿60,000.00");
  await openPage(page, "Daily Log");
  await (
    await openRow(await pageTo(deposit))
  )
    .getByRole("button", { name: "ลบ", exact: true })
    .click();
  await confirmDelete(page);
  await openPage(page, "Accounting");
  await expect(foodiva.nth(2)).toHaveText("฿0.00");
  await openPage(page, "Daily Log");
  // By its text, not its place: the restore becomes the newest row of the log.
  const removal = logRows(page, "void").filter({
    has: page.getByRole("cell", { name: /^จ่ายเงิน/ }),
  });
  await expect(await pageTo(removal)).toHaveCount(1);
  await expect(
    (await openRow(removal)).getByRole("button", {
      name: "เลิกทำ",
      exact: true,
    }),
  ).toBeVisible();
});

test.describe("phone, 390px wide", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("11 · 12 · 13 on a phone: the branch jots its sale, saves its Stock and Inventory sheets, and no page scrolls sideways", async ({
    page,
  }) => {
    await start(page, "seed");
    await signInAs(page, "minburi");
    // In `next dev` the dev-tools badge covers the first bottom tab.
    await page.addStyleTag({ content: "nextjs-portal{display:none}" });
    const fits = async () =>
      expect(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        ),
      ).toBeLessThanOrEqual(0);
    await expect(pageButtons(page)).toHaveText([
      "Sales",
      "Stock",
      "Inventory",
      "Daily Log",
    ]);
    await fits();

    await jotSaleOf(page);
    await fits();
    await fill(page, [/^กล่องมาตรฐาน/, "18"], [/^ยอดขาย LINE MAN/, "6100"]);
    await save(page);
    await fits();
    await openPage(page, "Daily Log");
    await fits();
    await expect(rows(page, "sale")).toContainText("+฿6,100.00");

    await openPage(page, "Stock");
    await fits();
    await saveSheet(
      page,
      "Stella",
      ["รับเพิ่ม", "เนื้อรมควัน", "9.4"],
      ["ใช้ไป", "เนื้อรมควัน", "1"],
    );
    await expect(sheetCell(page, "คงเหลือ", "เนื้อรมควัน")).toHaveText(
      "8.4 กก.",
    );
    await fits();

    await openPage(page, "Inventory");
    await fits();
    await saveSheet(page, "Stella", ["รับเพิ่ม", "กล่องบรรจุ", "380"]);
    await expect(sheetCell(page, "คงเหลือ", "กล่องบรรจุ")).toHaveText(
      "380 กล่อง",
    );
    await fits();
  });
});

test("Stock: the Owner allocates smoked meat from the central warehouse to a branch, which confirms it on its Stock page", async ({
  page,
}) => {
  await start(page, "seed");
  await signInAs(page, "owner");
  await openPage(page, "Stock");
  // Cooked meat is held at คลังกลาง by its kind and allocated from there, no longer by SO
  // (Stock 2026-12-18): 10 kg of it there first, set in its row.
  const smoked = region(page, "เนื้อปรุงสุก (กก.)")
    .getByRole("row")
    .filter({ hasText: "CM-0001" })
    .getByRole("cell");
  const cooked = region(page, "เนื้อปรุงสุก (กก.)");
  await cooked
    .getByRole("button", { name: "แก้ไข เนื้อรมควัน", exact: true })
    .click();
  await cooked
    .getByLabel("ยอดคงเหลือ (กก.) เนื้อรมควัน", { exact: true })
    .fill("10");
  await cooked
    .getByRole("button", { name: "บันทึก เนื้อรมควัน", exact: true })
    .click();
  await expect(smoked.nth(2)).toHaveText("10 กก.");
  await jot(page, "จัดสรร");
  await fill(
    page,
    [/^รายการ/, "เนื้อรมควัน"],
    [/^ปลายทาง/, "สาขามีนบุรี"],
    [/^น้ำหนัก/, "4"],
    [/^การรับของ/, "รอสาขายืนยันรับ"],
  );
  await save(page);
  // It leaves คลังกลาง at once.
  await expect(smoked.nth(2)).toHaveText("6 กก.");

  await signInAs(page, "minburi");
  await openPage(page, "Stock");
  const waiting = region(page, "รอยืนยันรับสินค้า");
  await expect(waiting).toContainText("4 กก.");
  await waiting.getByRole("button", { name: /^ยืนยันรับ เนื้อรมควัน/ }).click();
  await expect(toast(page, "ยืนยันรับสินค้า")).toBeVisible();
  await expect(waiting).toHaveCount(0);
  // Meat is not on the branch's Inventory.
  await openPage(page, "Inventory");
  await expect(region(page, "รอยืนยันรับสินค้า")).toHaveCount(0);
});

test("the composer: its calendar offers no future day, a save closes the form, and reopening it starts a fresh form of the same kind", async ({
  page,
}) => {
  await start(page, "seed");
  await signInAs(page, "saladaeng");
  await openPage(page, "Sales");
  await jot(page, "ยอดขาย");
  // A future day cannot be picked (mutate would refuse it: "วันที่อยู่ในอนาคต …").
  const date = form(page).getByLabel(theDate);
  const tomorrow = bangkokDate(1);
  await date.click();
  const cell = page.locator(`button[data-date="${tomorrow}"]`);
  if (!(await cell.count()))
    await page.getByRole("button", { name: "เดือนถัดไป" }).click();
  await expect(cell).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(date).toHaveAttribute("data-value", today);

  await fill(page, [/^กล่องมาตรฐาน/, "3"], [/^ยอดขาย LINE MAN/, "900"]);
  // No form offers 「บันทึกและจดต่อ」: a save closes it.
  await expect(
    form(page).getByRole("button", { name: "บันทึกและจดต่อ" }),
  ).toHaveCount(0);
  await save(page);
  await expect(toast(page, /^จดแล้ว: ยอดขาย/)).toBeVisible();
  await jot(page, "ยอดขาย");
  await expect(form(page).getByLabel(/^กล่องมาตรฐาน/)).toHaveValue("");
  await fill(page, [/^กล่องมาตรฐาน/, "2"], [/^ยอดขาย LINE MAN/, "600"]);
  await save(page);
  await openPage(page, "Daily Log");
  await expect(rows(page, "sale")).toHaveCount(2);
  // Nor does an edit.
  await (
    await openRow(rows(page, "sale").first())
  )
    .getByRole("button", { name: "แก้ไข" })
    .click();
  await page.getByRole("button", { name: "แก้ในฟอร์ม", exact: true }).click();
  await expect(popupTitle(page)).toHaveText(/^แก้ไข: /);
  await expect(
    form(page).getByRole("button", { name: "บันทึกและจดต่อ" }),
  ).toHaveCount(0);
});

test("a finished good added in Settings has a PD code and a price, and is a count of the sale and gift forms", async ({
  page,
}) => {
  await start(page, "seed");
  await signInAs(page, "owner");
  await openProjectSettings(page, "ขาย");
  const list = region(page, "รายการสินค้าสำเร็จรูป");
  await pressIn(list, "เพิ่มสินค้าสำเร็จรูป");
  await list.getByLabel("ชื่อสินค้าสำเร็จรูป ใหม่").fill("น้ำพริกกล่อง");
  await list.getByLabel("หน่วยนับ ใหม่").fill("กล่อง");
  await list.getByLabel("ราคาขาย ใหม่").fill("59");
  await pressIn(list, "บันทึก");
  await expect(
    list.getByRole("row", { name: /^PD-0001 น้ำพริกกล่อง/ }),
  ).toContainText("59.00");
  // Leaving the group with something typed asks first.
  await pressIn(list, "แก้ไข");
  await list.getByLabel("ราคาขาย น้ำพริกกล่อง").fill("65");
  await page
    .getByRole("navigation", { name: "หมวดการตั้งค่า" })
    .getByRole("button", { name: "สต๊อก", exact: true })
    .click();
  await expect(popup(page)).toContainText("「รายการสินค้าสำเร็จรูป」");
  await popup(page).getByRole("button", { name: "ยกเลิก" }).click();
  await pressIn(list, "บันทึก");
  await expect(list.getByRole("row", { name: /^PD-0001/ })).toContainText(
    "65.00",
  );

  await signInAs(page, "saladaeng");
  await jotSaleOf(page);
  await form(page).getByRole("button", { name: "เพิ่มรายการ" }).click();
  await fill(
    page,
    [/^กล่องมาตรฐาน/, "2"],
    [/^น้ำพริกกล่อง/, "3"],
    [/^ยอดขาย LINE MAN/, "877"],
  );
  await save(page);
  await expect(rows(page, "sale")).toContainText("น้ำพริกกล่อง 3");
  await jot(page, "กล่องแจก");
  await fill(page, [/^ชื่ออินฟลูเอนเซอร์/, "@a"], [/^น้ำพริกกล่อง/, "1"]);
  await save(page);
  await expect(rows(page, "influencerBox")).toContainText("น้ำพริกกล่อง 1");
});
