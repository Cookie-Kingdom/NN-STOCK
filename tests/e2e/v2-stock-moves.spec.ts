import { expect, test, type Page } from "@playwright/test";
import {
  fill,
  jot,
  openPage,
  openProjectSettings,
  paragon,
  region,
  save,
  sheetCell,
  signInAs,
  start,
  toast,
} from "./helpers";

/* จัดสรรสินค้า (`transfer`) of a material, not meat: from the central warehouse to a
 * branch that must confirm it (`transferReceive`); on its way it is in neither place. */

const item = "ถุงหิ้วพลาสติกใส 12x20";
/** The item's cells on the Owner's Inventory: รหัส, รายการ, รายละเอียด, คลังกลาง,
 *  สาขาศาลาแดง, สาขามีนบุรี, Nerdnuea x Paragon, ระหว่างส่ง, … */
const ownerRow = async (page: Page) => {
  await openPage(page, "Inventory");
  await page.getByRole("main").getByRole("searchbox").fill(item);
  return region(page, "รายการทั้งหมด")
    .getByRole("row", { name: new RegExp(`^MAT-0023 ${item}`) })
    .getByRole("cell");
};

test("V2-CAL-10 the Owner sends a material from the central warehouse to a branch to confirm: it is on its way until the branch confirms it on its Inventory", async ({
  page,
}) => {
  await start(page, "seed");
  await signInAs(page, "owner");
  // No stock may go below zero (Stock 2026-12-19): the central warehouse buys 5 first. (A set
  // balance would not do: it counts after the day's other moves.) What goes into it is the
  // company's, as the form starts.
  await openPage(page, "Accounting");
  await jot(page, "บันทึกค่าใช้จ่าย");
  await fill(
    page,
    [/^ประเภทสินค้า/, "วัสดุบรรจุภัณฑ์"],
    [/^รายการ/, item],
    [/^จำนวนซื้อ/, "5"],
    [/^ยอดจ่ายจริง/, "100"],
  );
  await save(page);
  await expect((await ownerRow(page)).nth(3)).toHaveText("5");
  await jot(page, "จัดสรรสินค้า");
  await fill(
    page,
    [/^รายการ/, item],
    [/^คลังปลายทาง/, "สาขาศาลาแดง"],
    [/^จำนวน/, "5"],
    [/^การรับของ/, "รอสาขายืนยันรับ"],
  );
  await save(page);
  let cells = await ownerRow(page);
  // It leaves the central warehouse at once.
  await expect(cells.nth(3)).toHaveText("0");
  await expect(cells.nth(4)).toHaveText(/^0 ห่อ/);
  await expect(cells.nth(7)).toHaveText("5");

  await signInAs(page, "saladaeng");
  await openPage(page, "Inventory");
  const waiting = region(page, "รอยืนยันรับสินค้า");
  await expect(waiting).toContainText(item);
  // The sheet is paged: the item, last on the list, is found by the search.
  await page.getByRole("main").getByRole("searchbox").fill(item);
  await expect(sheetCell(page, "คงเหลือ", item)).toHaveText(/^0 ห่อ/);
  await waiting.getByRole("button", { name: `ยืนยันรับ ${item}` }).click();
  await expect(toast(page, `ยืนยันรับสินค้า · ${item} 5`)).toBeVisible();
  await expect(waiting).toHaveCount(0);
  await expect(sheetCell(page, "คงเหลือ", item)).toHaveText(/^5 ห่อ/);
  await expect(page.getByRole("main")).toContainText("รับเข้าอัตโนมัติ 5");

  await signInAs(page, "owner");
  cells = await ownerRow(page);
  await expect(cells.nth(3)).toHaveText("0");
  await expect(cells.nth(4)).toHaveText(/^5 ห่อ/);
  await expect(cells.nth(7)).toHaveText("—");
});

test("stock adjustments keep same-name material and ingredient balances separate after reload", async ({
  page,
}) => {
  await start(page, "seed");
  await signInAs(page, "owner");
  // The ingredients are listed on a project's Settings: the shop's Settings, then Nerdnuea x
  // Delivery's.
  await openProjectSettings(page);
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
  await page.getByRole("main").getByRole("searchbox").fill("MAT-0001");
  const material = region(page, "รายการทั้งหมด").getByRole("row", {
    name: /^MAT-0001 กล่องบรรจุ/,
  });
  await material
    .getByRole("button", { name: "แก้ไข กล่องบรรจุ", exact: true })
    .click();
  await material
    .getByLabel("ยอดคงเหลือสาขาศาลาแดง กล่องบรรจุ", { exact: true })
    .fill("11");
  await material
    .getByRole("button", { name: "บันทึก กล่องบรรจุ", exact: true })
    .click();
  await expect(toast(page, "บันทึกแล้ว: ตั้งยอด")).toBeVisible();
  await expect(material.getByRole("cell").nth(4)).toHaveText(/^11 กล่อง/);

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
  await page.getByRole("main").getByRole("searchbox").fill("MAT-0001");
  await expect(material.getByRole("cell").nth(3)).toHaveText(/^0/);
  await expect(material.getByRole("cell").nth(4)).toHaveText(/^11 กล่อง/);
  await expect(material.getByRole("cell").nth(5)).toHaveText(/^0 กล่อง/);
});

test("a project's Inventory lists only what it was sent, and no meat is allocated before a cooked kind exists", async ({
  page,
}) => {
  await start(page, "sample");
  await signInAs(page, "owner");
  const main = page.getByRole("main");
  await openPage(page, "Inventory", paragon);
  await expect(main).toContainText("ยังไม่มีวัสดุบรรจุภัณฑ์ของโปรเจกต์นี้");
  // It opens on this project as the destination.
  await jot(page, "จัดสรรสินค้า");
  await fill(page, [/^รายการ/, "ถุงกระดาษ"], [/^จำนวน/, "5"]);
  await save(page);
  await expect(main).toContainText("1 จาก 1 รายการ");
  await expect(
    region(page, "รายการทั้งหมด").getByRole("row", { name: /ถุงกระดาษ/ }),
  ).toContainText("5 ถุง");

  // The sample data has no cooked meat: the button says so instead of opening the materials.
  await openPage(page, "Stock");
  await main.getByRole("button", { name: "จัดสรรเนื้อ", exact: true }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: /^ยังไม่มีเนื้อปรุงสุก \(CM\)/ }),
  ).toBeVisible();
  await expect(page.locator("dialog[open]")).toHaveCount(0);
});
