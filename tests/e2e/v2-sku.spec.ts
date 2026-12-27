import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  fill,
  form,
  jot,
  openPage,
  openStockSettings,
  press,
  popup,
  region,
  save,
  saveSheet,
  sheetCell,
  signInAs,
  start,
  toast,
} from "./helpers";

/* Spec v2 V2-LED-03 and V2-LED-04: the code the web issues (a material's MAT-, an
 * ingredient's ING-, from the Settings lists and the expense form). A ledger item typed on
 * Accounting has no code since 2026-12-08 (vault Product.md 「เอา 「รายการสินค้า (SKU)」 ออก」):
 * the 「รายการสินค้า (SKU)」 list is gone. */

/** The ledger rows of the Accounting page. */
const ledgerRows = (page: Page) =>
  page.getByRole("table", { name: "บัญชีรายรับรายจ่าย" }).locator("tbody tr");
/** Opens the expense form from the Accounting page and types the item's name. */
const typeItem = async (page: Page, name: string) => {
  await jot(page, "บันทึกค่าใช้จ่าย");
  await fill(page, [/^ประเภทสินค้า/, "อื่นๆ"], [/^รายการ/, name]);
};
/** The expense form's side panel: its 「SKU」 row only when the item has a code. */
const summary = (page: Page) =>
  popup(page).getByRole("complementary", { name: "ตัวเลขสรุป" });
/** A row of a stock table, by the item it starts with. */
const stockRow = (card: Locator, item: string) =>
  card
    .getByRole("row", { name: new RegExp(`^((MAT|RM|ING)-\\d+ )?${item}`) })
    .getByRole("cell");

for (const [kind, title, name, code] of [
  ["material", "รายการวัสดุบรรจุภัณฑ์", "กล่องบรรจุ", "MAT-0001"],
  ["ingredient", "รายการวัตถุดิบ", "ข้าวเหนียวดิบ", "ING-0001"],
] as const) {
  test(`${title}: cancelling deletion keeps the row; confirming hides it after reload without purging its code`, async ({
    page,
  }) => {
    await start(page, "seed");
    await signInAs(page, "owner");
    if (kind === "ingredient") {
      await openPage(page, "Accounting");
      await jot(page, "บันทึกค่าใช้จ่าย");
      await fill(page, [/^ประเภทสินค้า/, "วัตถุดิบ"], [/^รายการ/, name]);
      await save(page);
      await expect(ledgerRows(page)).toContainText([`${name}${code}`]);
    }

    const list = region(page, title);
    const row = list
      .getByRole("row")
      .filter({ has: page.getByRole("cell", { name: code, exact: true }) });
    const openList = async () => {
      await openStockSettings(
        page,
        kind === "material" ? "วัสดุบรรจุภัณฑ์" : "วัตถุดิบ",
      );
      // A short list has no search.
      if (kind === "material") await list.getByRole("searchbox").fill(code);
    };
    await openList();
    await press(list, "แก้ไข");
    await press(row, `ลบ ${name}`);
    await expect(row).toContainText("ลบเมื่อบันทึก");
    await press(list, "ยกเลิก");
    await expect(row).toContainText(name);
    await page.reload();
    await openList();
    await expect(row).toContainText(name);
    await press(list, "แก้ไข");
    await press(row, `ลบ ${name}`);
    await press(list, "บันทึก");
    await expect(toast(page, `บันทึกแล้ว: ${title}`)).toBeVisible();
    await expect(row).toHaveCount(0);
    await page.reload();
    await openList();
    await expect(row).toHaveCount(0);
    await list.getByRole("button", { name: /^แสดงรายการที่ลบ/ }).click();
    await expect(row).toContainText("ลบแล้ว");
    await expect(
      row.getByRole("button", { name: `กู้คืน ${name}`, exact: true }),
    ).toBeVisible();
    if (kind === "ingredient") {
      await openPage(page, "Accounting");
      await expect(ledgerRows(page)).toContainText([`${name}${code}`]);
    }
  });
}

test("V2-LED-03 an expense's item: a ledger item gets no code, a material its own", async ({
  page,
}) => {
  await start(page, "seed");
  await signInAs(page, "owner");
  await openPage(page, "Accounting");

  // A name no list holds: no code, none issued.
  await typeItem(page, "หมึกพิมพ์");
  await expect(summary(page)).toBeVisible();
  await expect(summary(page)).not.toContainText("SKU");
  await expect(popup(page)).not.toContainText("ใหม่: ");
  await save(page);
  const ink = ledgerRows(page).filter({ hasText: "หมึกพิมพ์" });
  await expect(ink).toHaveCount(1);
  await expect(ink).not.toContainText(/(SKU|ITM|MAT)-\d/);

  // A material's name, whatever the spaces around it: the material's code, and not a new one.
  await typeItem(page, "  ซองเนื้อ ");
  await expect(summary(page)).toContainText("MAT-0002");
  await expect(popup(page)).not.toContainText("ใหม่: ");
  await save(page);
  await expect(ledgerRows(page).first()).toContainText("ซองเนื้อMAT-0002");
});

test("V2-LED-03 V2-LED-04 a material renamed in Settings keeps its code, and its old row goes by the new name", async ({
  page,
}) => {
  await start(page, "seed");
  await signInAs(page, "owner");
  await openPage(page, "Accounting");
  await typeItem(page, "กล่องบรรจุ");
  await save(page);
  await expect(ledgerRows(page)).toContainText(["กล่องบรรจุMAT-0001"]);

  await openStockSettings(page, "วัสดุบรรจุภัณฑ์");
  const list = region(page, "รายการวัสดุบรรจุภัณฑ์");
  await list.getByRole("searchbox").fill("mat-0001");
  await press(list, "แก้ไข");
  const name = list.getByLabel("ชื่อวัสดุ กล่องบรรจุ", { exact: true });
  // A name another material goes by is refused.
  await name.fill("ซองเนื้อ");
  await press(list, "บันทึก");
  await expect(list).toContainText("มีรายการนี้อยู่แล้ว");
  await name.fill("กล่องพิมพ์ลายใหม่");
  await press(list, "บันทึก");
  await expect(toast(page, "บันทึกแล้ว: รายการวัสดุบรรจุภัณฑ์")).toBeVisible();

  // The row jotted under the old name, and the form: the new name, the same code.
  await openPage(page, "Accounting");
  await expect(ledgerRows(page)).toContainText(["กล่องพิมพ์ลายใหม่MAT-0001"]);
  await typeItem(page, "กล่องพิมพ์ลายใหม่");
  await expect(summary(page)).toContainText("MAT-0001");
  // The old name is no material now: no code.
  await fill(page, [/^รายการ/, "กล่องบรรจุ"]);
  await expect(summary(page)).toBeVisible();
  await expect(summary(page)).not.toContainText("MAT-0001");
});

test("V2-LED-03 a material added in Settings gets the next code when the list is saved", async ({
  page,
}) => {
  await start(page, "seed");
  await signInAs(page, "owner");
  await openStockSettings(page, "วัสดุบรรจุภัณฑ์");
  // Searched, ten rows a page (and the head).
  const list = region(page, "รายการวัสดุบรรจุภัณฑ์");
  const search = list.getByRole("searchbox");
  await expect(list.getByRole("row")).toHaveCount(11);
  await search.fill("mat-0023");
  await expect(list.getByRole("row")).toHaveCount(2);
  await expect(
    list.getByRole("row", { name: /^MAT-0023 ถุงหิ้วพลาสติกใส 12x20/ }),
  ).toContainText("ห่อ");
  // No number until the save, and none to type: the new row is the last, on the last page.
  await press(list, "เพิ่มวัสดุ");
  await list.getByLabel("ชื่อวัสดุ ใหม่").fill("เทปปิดกล่อง");
  await list.getByLabel("หน่วยนับ ใหม่").fill("ม้วน");
  await press(list, "บันทึก");
  await expect(
    list.getByRole("row", { name: /^MAT-0024 เทปปิดกล่อง/ }),
  ).toContainText("ม้วน");
  // A rename keeps the code.
  await search.fill("mat-0001");
  await press(list, "แก้ไข");
  await list
    .getByLabel("ชื่อวัสดุ กล่องบรรจุ", { exact: true })
    .fill("กล่องพิมพ์ลายใหม่");
  await press(list, "บันทึก");
  await expect(
    list.getByRole("row", { name: /^MAT-0001 กล่องพิมพ์ลายใหม่/ }),
  ).toBeVisible();

  // Inventory lists it under its code, and an expense naming it takes that code.
  await openPage(page, "Inventory");
  const stock = region(page, "รายการทั้งหมด");
  // The table draws its first rows: the search brings these two up.
  const find = page.getByRole("main").getByRole("searchbox");
  await find.fill("เทปปิดกล่อง");
  await expect(
    stock.getByRole("row", { name: /^MAT-0024 เทปปิดกล่อง/ }),
  ).toBeVisible();
  await find.fill("กล่องพิมพ์ลายใหม่");
  await expect(
    stock.getByRole("row", { name: /^MAT-0001 กล่องพิมพ์ลายใหม่/ }),
  ).toBeVisible();
  await openPage(page, "Accounting");
  await typeItem(page, "เทปปิดกล่อง");
  await expect(summary(page)).toContainText("MAT-0024");
  await expect(popup(page)).not.toContainText("ใหม่: ");
  await expect(form(page)).toBeVisible();
});

test("V2-LED-03 an expense of type วัตถุดิบ adds the item to 「รายการวัตถุดิบ」 under the next ING code, and it is a row of the branches' Stock sheet", async ({
  page,
}) => {
  await start(page, "seed");
  await signInAs(page, "owner");
  await openPage(page, "Accounting");
  await jot(page, "บันทึกค่าใช้จ่าย");
  await fill(page, [/^ประเภทสินค้า/, "วัตถุดิบ"], [/^รายการ/, "ข้าวเหนียวดิบ"]);
  await expect(popup(page).getByText("ใหม่: ING-0001")).toBeVisible();
  await save(page);
  await expect(ledgerRows(page)).toContainText(["ข้าวเหนียวดิบING-0001"]);
  // The ING sequence is its own: a new item of another type gets no code.
  await typeItem(page, "หมึกพิมพ์");
  await expect(summary(page)).toBeVisible();
  await expect(popup(page)).not.toContainText("ING-0002");
  await expect(popup(page)).not.toContainText("ใหม่: ");
  await save(page);

  // Settings lists it, apart from the materials.
  await openStockSettings(page, "วัตถุดิบ");
  await expect(
    region(page, "รายการวัตถุดิบ").getByRole("row", { name: /^ING-0001/ }),
  ).toContainText("ข้าวเหนียวดิบ");

  // A branch's Stock sheet has its row after the meat, and takes some in.
  await signInAs(page, "minburi");
  await openPage(page, "Stock");
  await saveSheet(page, "พี่เอ", ["รับเพิ่ม", "ข้าวเหนียวดิบ", "7.5"]);
  await expect(sheetCell(page, "คงเหลือ", "ข้าวเหนียวดิบ")).toHaveText(
    "7.5 ชิ้น",
  );

  // The Owner's Stock reads it under มีนบุรี.
  await signInAs(page, "owner");
  await openPage(page, "Stock");
  const row = stockRow(region(page, "สินค้าคงเหลือ"), "ข้าวเหนียวดิบ");
  await expect(row.nth(0)).toHaveText("ING-0001");
  await expect(row.nth(4)).toContainText("7.5 ชิ้น");
  // Its row is on Stock, not Inventory.
  await openPage(page, "Inventory");
  await expect(page.getByRole("main")).not.toContainText("ข้าวเหนียวดิบ");
});
