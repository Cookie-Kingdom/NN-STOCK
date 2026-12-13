import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  confirmDelete,
  createSku as addSku,
  fill,
  form,
  jot,
  openPage,
  popup,
  region,
  save,
  saveSheet,
  sheetCell,
  signInAs,
  start,
  toast,
} from "./helpers";

/* The catalogue lists (Maintenance, the old Product page) own creation; Accounting only selects
 * a registered item. Phase 2: 「รายการสินค้า (SKU)」 is gone (assets, ITM-, are Accounting's
 * 「รายการสินทรัพย์」), materials are MAT- and the branch's daily sheet is gone. */
const ledgerRows = (page: Page) =>
  page.getByRole("table", { name: "บัญชีรายรับรายจ่าย" }).locator("tbody tr");
const closeList = (page: Page) =>
  popup(page).getByRole("button", { name: "ปิด", exact: true }).last().click();
/** The skipped tests' old list: 「รายการสินค้า (SKU)」 is gone. */
const openSkus = async (page: Page) => {
  await openPage(page, "Maintenance");
  await region(page, "รายการสินค้า (SKU)")
    .getByRole("button", { name: "เปิดรายการ" })
    .click();
};
/** A row of a stock table, by the item it starts with (the skipped test's old Stock). */
const stockRow = (card: Locator, item: string) =>
  card
    .getByRole("row", { name: new RegExp(`^((SKU|RM|ING)-\\d+ )?${item}`) })
    .getByRole("cell");
/** An expense of `name`, picked from the list of its ประเภท. */
const selectItem = async (page: Page, name: string, type = "อื่นๆ") => {
  await openPage(page, "บัญชี");
  await jot(page, "บันทึกรายจ่าย");
  await fill(page, [/^ประเภท(?!บิล)/, type], [/^ยอดจ่าย/, "100"]);
  // A row of the list reads its name, then its code.
  await form(page)
    .getByLabel(/^รายการ/)
    .click();
  await page
    .getByRole("listbox")
    .getByRole("option", { name: new RegExp(`^${name} `) })
    .click();
  // What was bought is counted.
  await fill(page, [/^จำนวน/, "1"]);
};
const addIngredient = async (page: Page, name: string) => {
  await openPage(page, "Maintenance");
  await region(page, "รายการวัตถุดิบ")
    .getByRole("button", { name: "เปิดรายการ" })
    .click();
  await popup(page).getByRole("button", { name: "เพิ่มวัตถุดิบ" }).click();
  await popup(page)
    .getByRole("textbox", { name: "ชื่อวัตถุดิบ ใหม่" })
    .fill(name);
  await popup(page)
    .getByLabel("หน่วยนับ วัตถุดิบใหม่", { exact: true })
    .fill("กก.");
  await popup(page)
    .getByRole("button", { name: `บันทึก ${name}`, exact: true })
    .click();
  await expect(toast(page, `บันทึกแล้ว: ${name}`)).toBeVisible();
  await closeList(page);
};
const assertUnknownItemUnavailable = async (page: Page, name: string) => {
  const item = form(page).getByRole("combobox", { name: /^รายการ/ });
  await item.fill(name);
  await expect(page.getByRole("listbox").getByRole("option")).toHaveCount(0);
  await item.blur();
  await expect(item).not.toHaveValue(name);
};

for (const [kind, title, name, code, confirmTitle] of [
  ["asset", "รายการสินทรัพย์", "หมึกพิมพ์", "AST-0001", "ลบรายการ"],
  [
    "material",
    "รายการวัสดุบรรจุภัณฑ์",
    "กล่องบรรจุ",
    "MAT-0001",
    "ลบวัสดุบรรจุภัณฑ์",
  ],
  ["ingredient", "รายการวัตถุดิบ", "ข้าวเหนียวดิบ", "ING-0001", "ลบวัตถุดิบ"],
] as const) {
  test(`${title}: cancelling deletion keeps the row; confirming hides it after reload without purging its code`, async ({
    page,
  }) => {
    await start(page, "seed");
    await signInAs(page, "owner");
    if (kind !== "material") {
      // Product creates the row; an expense names it, so its code is on a ledger row.
      if (kind === "asset") await addSku(page, name);
      else await addIngredient(page, name);
      await selectItem(page, name, kind === "asset" ? "สินทรัพย์" : "วัตถุดิบ");
      await save(page);
      // The book names the item; its code is the catalogue's (Phase 2: no code on the row).
      await expect(ledgerRows(page).filter({ hasText: name })).toHaveCount(1);
    }

    const list = page.getByRole("dialog", { name: title, exact: true });
    const row = list
      .getByRole("row")
      .filter({ has: page.getByRole("cell", { name: code, exact: true }) });
    const openList = async () => {
      await openPage(page, "Maintenance");
      await region(page, title)
        .getByRole("button", { name: "เปิดรายการ", exact: true })
        .click();
      await list.getByRole("searchbox").fill(code);
    };
    await openList();
    await row.getByRole("button", { name: `ลบ ${name}`, exact: true }).click();
    const confirm = page.getByRole("dialog", {
      name: confirmTitle,
      exact: true,
    });
    await expect(confirm).toContainText(name);
    await confirm.getByRole("button", { name: "ยกเลิก", exact: true }).click();
    await expect(confirm).toHaveCount(0);
    await expect(row).toContainText(name);
    await page.reload();
    await openList();
    await expect(row).toContainText(name);
    await row.getByRole("button", { name: `ลบ ${name}`, exact: true }).click();
    await confirm.getByRole("button", { name: "ยืนยัน", exact: true }).click();
    await expect(toast(page, `ลบแล้ว: ${name}`)).toBeVisible();
    await expect(row).toHaveCount(0);
    await page.reload();
    await openList();
    await expect(row).toHaveCount(0);
    await list.getByRole("button", { name: /^แสดงรายการที่ลบ/ }).click();
    await expect(row).toContainText("ลบแล้ว");
    await expect(
      row.getByRole("button", { name: `กู้คืน ${name}`, exact: true }),
    ).toBeVisible();
    if (kind !== "material") {
      await list
        .getByRole("button", { name: "ปิด", exact: true })
        .last()
        .click();
      await openPage(page, "บัญชี");
      await expect(ledgerRows(page).filter({ hasText: name })).toHaveCount(1);
    }
  });
}

// Skipped (Phase 2): 「รายการสินค้า (SKU)」 is gone and the expense form types no new item.
test.skip("Product issues SKU; Accounting reuses it and cannot create a new item", async ({
  page,
}) => {
  await start(page, "seed");
  await signInAs(page, "owner");
  await addSku(page, "หมึกพิมพ์");
  await selectItem(page, "หมึกพิมพ์");
  await expect(popup(page).getByText("SKU-0024").first()).toBeVisible();
  await save(page);
  await expect(ledgerRows(page).first()).toContainText("หมึกพิมพ์SKU-0024");
  await selectItem(page, "หมึกพิมพ์");
  await assertUnknownItemUnavailable(page, "ชื่อที่ไม่ได้สร้างใน Product");
  await expect(popup(page)).not.toContainText("ใหม่: ");
  await save(page);
  await expect(ledgerRows(page)).toContainText([
    "หมึกพิมพ์SKU-0024",
    "หมึกพิมพ์SKU-0024",
  ]);

  await selectItem(page, "ซองเนื้อ");
  await expect(popup(page).getByText("SKU-0002").first()).toBeVisible();
  await save(page);
  await addSku(page, "เครื่องซีล");
  await selectItem(page, "เครื่องซีล");
  await save(page);
  const sealer = ledgerRows(page).filter({ hasText: "เครื่องซีล" });
  await expect(sealer).toContainText("SKU-0025");
  await sealer.getByRole("button", { name: "ลบ", exact: true }).click();
  await confirmDelete(page);
  await selectItem(page, "เครื่องซีล");
  await expect(popup(page).getByText("SKU-0025").first()).toBeVisible();
  await save(page);
  await addSku(page, "เครื่องพิมพ์");
  await selectItem(page, "เครื่องพิมพ์");
  await expect(popup(page).getByText("SKU-0026").first()).toBeVisible();
});

// Skipped (Phase 2): 「รายการสินค้า (SKU)」 is gone and the expense form types no new item.
test.skip("Product rename keeps the SKU and names old Accounting rows without recreating the old name", async ({
  page,
}) => {
  await start(page, "seed");
  await signInAs(page, "owner");
  await openPage(page, "Maintenance");
  const skus = region(page, "รายการสินค้า (SKU)");
  const list = popup(page);
  // Before any item: the 23 materials, the popup's first ten rows and the rest behind ดูเพิ่มเติม.
  await expect(skus).toContainText("ทั้งหมด 23 รายการ");
  await openSkus(page);
  await expect(list.getByRole("row")).toHaveCount(11);
  await expect(
    list.getByRole("button", { name: /^ดูเพิ่มเติม/ }),
  ).toBeVisible();
  await closeList(page);
  await addSku(page, "หมึกพิมพ์");
  await selectItem(page, "หมึกพิมพ์");
  await save(page);
  await openSkus(page);
  await expect(skus).toContainText("ทั้งหมด 24 รายการ");
  await expect(list.getByRole("row")).toHaveCount(11);
  await list.getByRole("searchbox").fill("sku-0024");
  await list
    .getByRole("button", { name: "แก้ไข หมึกพิมพ์", exact: true })
    .click();
  const name = list.getByRole("textbox", { name: "ชื่อรายการ SKU-0024" });
  await name.fill("กล่องบรรจุ");
  await list
    .getByRole("button", { name: "บันทึก หมึกพิมพ์", exact: true })
    .click();
  await expect(list).toContainText("มีรายการนี้อยู่แล้ว");
  await name.fill("หมึกพิมพ์ดำ");
  await list
    .getByRole("button", { name: "บันทึก หมึกพิมพ์", exact: true })
    .click();
  await expect(toast(page, "บันทึกแล้ว: หมึกพิมพ์ดำ")).toBeVisible();
  await closeList(page);
  await selectItem(page, "หมึกพิมพ์ดำ");
  await expect(popup(page).getByText("SKU-0024").first()).toBeVisible();
  // The old name is a prefix of the new one: the search offers only the renamed row.
  const item = form(page).getByRole("combobox", { name: /^รายการ/ });
  await item.fill("หมึกพิมพ์");
  await expect(page.getByRole("listbox").getByRole("option")).toHaveText([
    /^หมึกพิมพ์ดำ\s*SKU-0024/,
  ]);
  await item.blur();
  await expect(item).not.toHaveValue("หมึกพิมพ์");
  await expect(popup(page)).not.toContainText("ใหม่: ");
});

test("Maintenance adds materials with a stable MAT- code, used by Inventory and Accounting", async ({
  page,
}) => {
  await start(page, "seed");
  await signInAs(page, "owner");
  await openPage(page, "Maintenance");
  const materials = region(page, "รายการวัสดุบรรจุภัณฑ์");
  await expect(materials).toContainText("ทั้งหมด 23 รายการ");
  await materials.getByRole("button", { name: "เปิดรายการ" }).click();
  const list = popup(page);
  await list.getByRole("button", { name: "เพิ่มวัสดุ" }).click();
  await list
    .getByRole("textbox", { name: "ชื่อวัสดุบรรจุภัณฑ์ ใหม่" })
    .fill("เทปปิดกล่อง");
  await list
    .getByLabel("หน่วยนับ วัสดุบรรจุภัณฑ์ใหม่", { exact: true })
    .fill("ม้วน");
  await list
    .getByRole("button", { name: "บันทึก เทปปิดกล่อง", exact: true })
    .click();
  await expect(toast(page, "บันทึกแล้ว: เทปปิดกล่อง")).toBeVisible();
  await list.getByRole("searchbox").fill("mat-0024");
  await expect(list.getByRole("row", { name: /^MAT-0024/ })).toContainText(
    "เทปปิดกล่อง",
  );
  await closeList(page);
  await openPage(page, "คลังสินค้า");
  await page.getByLabel("ค้นหา Inventory").fill("เทปปิดกล่อง");
  await expect(
    region(page, "Inventory").getByRole("row", {
      name: /^MAT-0024 เทปปิดกล่อง/,
    }),
  ).toBeVisible();
  await selectItem(page, "เทปปิดกล่อง", "วัสดุบรรจุภัณฑ์");
  // The form shows the code of the item picked.
  await expect(
    popup(page)
      .getByText("MAT-0024", { exact: true })
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
});

// Skipped (Phase 2): the branch's daily stock sheet it saves is gone.
test.skip("Product creates ING ingredients; Accounting selects them and branch Stock uses their rows", async ({
  page,
}) => {
  await start(page, "seed");
  await signInAs(page, "owner");
  await addIngredient(page, "ข้าวเหนียวดิบ");
  await selectItem(page, "ข้าวเหนียวดิบ", "วัตถุดิบ");
  await expect(popup(page).getByText("ING-0001").first()).toBeVisible();
  await save(page);
  await expect(ledgerRows(page)).toContainText(["ข้าวเหนียวดิบING-0001"]);
  await addSku(page, "หมึกพิมพ์");
  await selectItem(page, "หมึกพิมพ์");
  await expect(popup(page).getByText("SKU-0024").first()).toBeVisible();
  await popup(page)
    .getByRole("button", { name: "ยกเลิก", exact: true })
    .click();
  await signInAs(page, "minburi");
  await openPage(page, "สต๊อก");
  await saveSheet(page, "พี่เอ", ["รับเพิ่ม", "ข้าวเหนียวดิบ", "7.5"]);
  await expect(sheetCell(page, "คงเหลือ", "ข้าวเหนียวดิบ")).toHaveText(
    "7.5 ชิ้น",
  );
  await expect(
    page.getByRole("button", { name: "เพิ่มสินค้า", exact: true }),
  ).toHaveCount(0);
  await signInAs(page, "owner");
  await openPage(page, "สต๊อก");
  const row = stockRow(region(page, "วัตถุดิบของสาขา"), "ข้าวเหนียวดิบ");
  await expect(row.nth(0)).toHaveText("ING-0001");
  await expect(row.nth(4)).toContainText("7.5 ชิ้น");
  // Its row is on Stock, not Inventory.
  await openPage(page, "คลังสินค้า");
  await expect(page.getByRole("main")).not.toContainText("ข้าวเหนียวดิบ");
});
