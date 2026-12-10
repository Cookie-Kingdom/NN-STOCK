import { expect, test, type Page } from "@playwright/test";
import {
  fill,
  form,
  jot,
  openPage,
  region,
  save,
  sheetCell,
  signInAs,
  start,
  toast,
} from "./helpers";

/* จัดสรรสินค้า (`transfer`) of a material, not meat: from the project's central warehouse to a
 * branch, where it is at once (nothing waits for the branch to confirm). */

const item = "ถุงหิ้วพลาสติกใส 12x20";
/** The item's row in the Owner's 「Inventory」 table (packaging): รหัส, รายการ, คลังกลาง,
 *  สาขาศาลาแดง, สาขามีนบุรี, รวม, มูลค่า, แก้ไข. */
const ownerRow = async (page: Page) => {
  await openPage(page, "Inventory");
  await page.getByLabel("ค้นหา Inventory").fill(item);
  return region(page, "Inventory").getByRole("row").filter({ hasText: item });
};

test("V2-CAL-10 the Owner sends a material from Inventory to a branch: it leaves the central warehouse and is at the branch at once", async ({
  page,
}) => {
  await start(page, "seed");
  await signInAs(page, "owner");
  // The central warehouse is counted at 8 on the table: a move may not take more, and one
  // saved after the count applies on top of it.
  const row = await ownerRow(page);
  const inventory = region(page, "Inventory");
  await inventory
    .getByRole("button", { name: "แก้ไข Inventory", exact: true })
    .click();
  await row.getByLabel(`ยอดคงเหลือคลังกลาง ${item}`, { exact: true }).fill("8");
  await inventory
    .getByRole("button", { name: "บันทึก Inventory", exact: true })
    .click();
  await expect(toast(page, "บันทึกแล้ว: ตั้งยอด")).toBeVisible();
  // The page's one 「จัดสรรสินค้า」 at its head; no 「การรับของ」 to pick.
  await jot(page, "จัดสรรสินค้า");
  await expect(form(page).getByLabel(/^การรับของ/)).toHaveCount(0);
  await fill(
    page,
    [/^รายการ/, item],
    [/^ปลายทาง/, "สาขาศาลาแดง"],
    [/^จำนวน/, "9"],
  );
  // More than the source holds: 「ไม่เพียงพอ」 under the field, and no save.
  await expect(form(page)).toContainText("ไม่เพียงพอ · ต้นทางมี 8");
  await expect(
    form(page).getByRole("button", { name: "บันทึก", exact: true }),
  ).toBeDisabled();
  await fill(page, [/^จำนวน/, "5"]);
  await save(page);
  let cells = (await ownerRow(page)).getByRole("cell");
  // It leaves the central warehouse and is at the branch at once.
  await expect(cells.nth(2)).toHaveText(/^3/);
  await expect(cells.nth(3)).toHaveText(/^5/);
  await expect(region(page, "Inventory")).not.toContainText("ระหว่างส่ง");

  await signInAs(page, "saladaeng");
  await openPage(page, "Inventory");
  await expect(region(page, "รอยืนยันรับสินค้า")).toHaveCount(0);
  // The sheet is paged: the item, last on the list, is found by the search.
  await page.getByRole("main").getByRole("searchbox").fill(item);
  await expect(sheetCell(page, "คงเหลือ", item)).toHaveText(/^5 ห่อ/);
  await expect(page.getByRole("main")).toContainText("รับเข้าอัตโนมัติ 5");

  await signInAs(page, "owner");
  cells = (await ownerRow(page)).getByRole("cell");
  await expect(cells.nth(2)).toHaveText(/^3/);
  await expect(cells.nth(3)).toHaveText(/^5/);
});

test("stock adjustments keep same-name material and ingredient balances separate after reload", async ({
  page,
}) => {
  await start(page, "seed");
  await signInAs(page, "owner");
  await openPage(page, "Product");
  await region(page, "รายชื่อวัตถุดิบ")
    .getByRole("button", { name: "เปิดรายการ" })
    .click();
  const list = page.getByRole("dialog", {
    name: "รายชื่อวัตถุดิบ",
    exact: true,
  });
  await list
    .getByRole("button", { name: "เพิ่มวัตถุดิบ", exact: true })
    .click();
  await list
    .getByRole("textbox", { name: "ชื่อวัตถุดิบ ใหม่", exact: true })
    .fill("กล่องบรรจุ");
  await list.getByLabel("หน่วยนับ วัตถุดิบใหม่", { exact: true }).fill("กล่อง");
  await list
    .getByRole("button", { name: "บันทึก กล่องบรรจุ", exact: true })
    .click();
  await expect(toast(page, "บันทึกแล้ว: กล่องบรรจุ")).toBeVisible();
  await expect(
    list.getByRole("row").filter({ hasText: "ING-0001" }),
  ).toContainText("กล่องบรรจุ");
  await list.getByRole("button", { name: "ปิด", exact: true }).last().click();

  await openPage(page, "Inventory");
  await page.getByLabel("ค้นหา Inventory").fill("MAT-0001");
  const inventory = region(page, "Inventory");
  const material = inventory.getByRole("row", {
    name: /^MAT-0001 กล่องบรรจุ/,
  });
  await inventory
    .getByRole("button", { name: "แก้ไข Inventory", exact: true })
    .click();
  await material
    .getByLabel("ยอดคงเหลือสาขาศาลาแดง กล่องบรรจุ", { exact: true })
    .fill("11");
  await inventory
    .getByRole("button", { name: "บันทึก Inventory", exact: true })
    .click();
  await expect(toast(page, "บันทึกแล้ว: ตั้งยอด")).toBeVisible();
  await expect(material.getByRole("cell").nth(3)).toHaveText(/^11 กล่อง/);

  await openPage(page, "Stock");
  const ingredient = region(page, "วัตถุดิบของสาขา").getByRole("row", {
    name: /^ING-0001 กล่องบรรจุ/,
  });
  await expect(ingredient.getByRole("cell").nth(3)).toHaveText(/^0 กล่อง/);
  await ingredient
    .getByRole("button", { name: "แก้ไข กล่องบรรจุ", exact: true })
    .click();
  await ingredient
    .getByLabel("ยอดคงเหลือสาขาศาลาแดง กล่องบรรจุ", { exact: true })
    .fill("7");
  await ingredient
    .getByRole("button", { name: "บันทึก กล่องบรรจุ", exact: true })
    .click();
  await expect(toast(page, /^บันทึกแล้ว$/)).toBeVisible();
  await expect(ingredient.getByRole("cell").nth(3)).toHaveText(/^7 กล่อง/);

  await page.reload();
  await expect(ingredient.getByRole("cell").nth(2)).toHaveText("0 กล่อง");
  await expect(ingredient.getByRole("cell").nth(3)).toHaveText(/^7 กล่อง/);
  await expect(ingredient.getByRole("cell").nth(4)).toHaveText(/^0 กล่อง/);
  await openPage(page, "Inventory");
  await page.getByLabel("ค้นหา Inventory").fill("MAT-0001");
  await expect(material.getByRole("cell").nth(2)).toHaveText(/^0/);
  await expect(material.getByRole("cell").nth(3)).toHaveText(/^11 กล่อง/);
  await expect(material.getByRole("cell").nth(4)).toHaveText(/^0 กล่อง/);
});
