import { expect, test, type Page } from "@playwright/test";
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

/* Product owns catalogue creation. Accounting only selects a registered item. */
const ledgerRows = (page: Page) =>
  page.getByRole("table", { name: "บัญชีรายรับรายจ่าย" }).locator("tbody tr");
const closeList = (page: Page) =>
  popup(page).getByRole("button", { name: "ปิด", exact: true }).last().click();
const openSkus = async (page: Page) => {
  await openPage(page, "Product");
  await region(page, "รายการสินค้า (SKU)")
    .getByRole("button", { name: "เปิดรายการ" })
    .click();
};
const selectItem = async (page: Page, name: string, type = "อื่นๆ") => {
  await openPage(page, "Accounting");
  await jot(page, "บันทึกค่าใช้จ่าย");
  await fill(page, [/^ประเภทสินค้า/, type], [/^รายการ/, name]);
};
const assertUnknownItemUnavailable = async (page: Page, name: string) => {
  const item = form(page).getByRole("combobox", { name: /^รายการ/ });
  await item.fill(name);
  await expect(page.getByRole("listbox").getByRole("option")).toHaveCount(0);
  await item.blur();
  await expect(item).not.toHaveValue(name);
};

test("Product issues SKU; Accounting reuses it and cannot create a new item", async ({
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

test("Product rename keeps the SKU and names old Accounting rows without recreating the old name", async ({
  page,
}) => {
  await start(page, "seed");
  await signInAs(page, "owner");
  await addSku(page, "หมึกพิมพ์");
  await selectItem(page, "หมึกพิมพ์");
  await save(page);
  await openSkus(page);
  const list = popup(page);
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
  await assertUnknownItemUnavailable(page, "หมึกพิมพ์");
});

test("Product adds materials with stable SKU, used by Inventory and Accounting", async ({
  page,
}) => {
  await start(page, "seed");
  await signInAs(page, "owner");
  await openPage(page, "Product");
  const materials = region(page, "รายชื่อวัสดุ");
  await materials.getByRole("button", { name: "เปิดรายการ" }).click();
  const list = popup(page);
  await list.getByRole("button", { name: "เพิ่มวัสดุ" }).click();
  await list
    .getByRole("textbox", { name: "ชื่อวัสดุ ใหม่" })
    .fill("เทปปิดกล่อง");
  await list
    .getByRole("button", { name: "บันทึก เทปปิดกล่อง", exact: true })
    .click();
  await expect(toast(page, "บันทึกแล้ว: เทปปิดกล่อง")).toBeVisible();
  await list.getByRole("searchbox").fill("sku-0024");
  await expect(list.getByRole("row", { name: /^SKU-0024/ })).toContainText(
    "เทปปิดกล่อง",
  );
  await closeList(page);
  await openPage(page, "Inventory");
  await page.getByRole("main").getByRole("searchbox").fill("เทปปิดกล่อง");
  await expect(
    region(page, "รายการทั้งหมด").getByRole("row", {
      name: /^SKU-0024 เทปปิดกล่อง/,
    }),
  ).toBeVisible();
  await selectItem(page, "เทปปิดกล่อง", "วัสดุบรรจุภัณฑ์");
  await expect(popup(page).getByText("SKU-0024").first()).toBeVisible();
  await assertUnknownItemUnavailable(page, "วัสดุที่ไม่ได้สร้างใน Product");
});

test("Product creates ING ingredients; Accounting selects them and branch Stock uses their rows", async ({
  page,
}) => {
  await start(page, "seed");
  await signInAs(page, "owner");
  await openPage(page, "Product");
  await region(page, "รายชื่อวัตถุดิบ")
    .getByRole("button", { name: "เปิดรายการ" })
    .click();
  await popup(page).getByRole("button", { name: "เพิ่มวัตถุดิบ" }).click();
  await popup(page)
    .getByRole("textbox", { name: "ชื่อวัตถุดิบ ใหม่" })
    .fill("ข้าวเหนียวดิบ");
  await popup(page)
    .getByRole("button", { name: "บันทึก ข้าวเหนียวดิบ", exact: true })
    .click();
  await expect(toast(page, "บันทึกแล้ว: ข้าวเหนียวดิบ")).toBeVisible();
  await closeList(page);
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
  await openPage(page, "Stock");
  await saveSheet(page, "พี่เอ", ["รับเพิ่ม", "ข้าวเหนียวดิบ", "7.5"]);
  await expect(sheetCell(page, "คงเหลือ", "ข้าวเหนียวดิบ")).toHaveText(
    "7.5 ชิ้น",
  );
  await expect(
    page.getByRole("button", { name: "เพิ่มสินค้า", exact: true }),
  ).toHaveCount(0);
  await signInAs(page, "owner");
  await openPage(page, "Stock");
  await expect(
    region(page, "สต๊อกของสาขา").getByRole("row", { name: /ข้าวเหนียวดิบ/ }),
  ).toContainText("ING-0001");
  await openPage(page, "Inventory");
  await expect(page.getByRole("main")).not.toContainText("ข้าวเหนียวดิบ");
});
