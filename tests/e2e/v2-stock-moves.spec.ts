import { expect, test, type Page } from "@playwright/test";
import {
  allocate,
  fill,
  form,
  jot,
  openBell,
  openPage,
  openStockSettings,
  pick,
  press,
  paragon,
  region,
  save,
  sheetCell,
  signInAs,
  start,
  toast,
} from "./helpers";

/* จัดสรร (`transfer`) of a material or a finished good from its row: there at once. */

const item = "ถุงหิ้วพลาสติกใส 12x20";
/** The item's row on the Owner's Inventory: รหัส, รายการ, คลังกลาง, ศาลาแดง, มีนบุรี,
 *  โปรเจกต์รวม, รวม, … A zero is a dash. */
const ownerRow = async (page: Page) => {
  await openPage(page, "Inventory");
  await page.getByRole("main").getByRole("searchbox").fill(item);
  return region(page, "รายการทั้งหมด").getByRole("row", {
    name: new RegExp(`^MAT-0023 ${item}`),
  });
};

test("V2-CAL-10 the Owner sends a material from the central warehouse to a branch: it is on the branch's Inventory at once", async ({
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
  const row = await ownerRow(page);
  const cells = row.getByRole("cell");
  await expect(cells.nth(2)).toHaveText("5 ห่อ");
  await allocate(row, [/^ปลายทาง/, "สาขาศาลาแดง"], [/^จำนวน/, "5"]);
  await save(page);
  await expect(cells.nth(2)).toHaveText("—");
  await expect(cells.nth(3)).toHaveText("5 ห่อ");

  // The branch has it with nothing to confirm, and its bell tells it.
  await signInAs(page, "saladaeng");
  await openPage(page, "Inventory");
  await page.getByRole("main").getByRole("searchbox").fill(item);
  await expect(sheetCell(page, "คงเหลือ", item)).toHaveText(/^5 ห่อ/);
  await expect(page.getByRole("main")).not.toContainText("ยืนยันรับ");
  await expect(await openBell(page)).toContainText(item);
});

test("stock adjustments keep same-name material and ingredient balances separate after reload", async ({
  page,
}) => {
  await start(page, "seed");
  await signInAs(page, "owner");
  await openStockSettings(page, "วัตถุดิบ");
  const list = region(page, "รายการวัตถุดิบ");
  await press(list, "เพิ่มวัตถุดิบ");
  await list.getByLabel("ชื่อวัตถุดิบ ใหม่").fill("กล่องบรรจุ");
  await list.getByLabel("หน่วยนับ ใหม่").fill("กล่อง");
  await press(list, "บันทึก");
  await expect(toast(page, "บันทึกแล้ว: รายการวัตถุดิบ")).toBeVisible();
  await expect(
    list.getByRole("row").filter({ hasText: "ING-0001" }),
  ).toContainText("กล่องบรรจุ");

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
  await expect(material.getByRole("cell").nth(3)).toHaveText(/^11 กล่อง/);

  await openPage(page, "Stock");
  const ingredient = region(page, "สินค้าคงเหลือ").getByRole("row", {
    name: /^ING-0001 กล่องบรรจุ/,
  });
  await expect(ingredient.getByRole("cell").nth(3)).toHaveText("—");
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
  await expect(ingredient.getByRole("cell").nth(2)).toHaveText("—");
  await expect(ingredient.getByRole("cell").nth(3)).toHaveText(/^7 กล่อง/);
  await expect(ingredient.getByRole("cell").nth(4)).toHaveText("—");
  await openPage(page, "Inventory");
  await page.getByRole("main").getByRole("searchbox").fill("MAT-0001");
  await expect(material.getByRole("cell").nth(2)).toHaveText("—");
  await expect(material.getByRole("cell").nth(3)).toHaveText(/^11 กล่อง/);
  await expect(material.getByRole("cell").nth(4)).toHaveText("—");
});

test("a project's Inventory lists only what it was sent", async ({ page }) => {
  await start(page, "sample");
  await signInAs(page, "owner");
  const main = page.getByRole("main");
  await openPage(page, "Inventory", paragon);
  await expect(main).toContainText("ยังไม่มีวัสดุบรรจุภัณฑ์ของโปรเจกต์นี้");
  // Sent from the company's Inventory, in the drawer of the projects' balances.
  await openPage(page, "Inventory");
  await main.getByRole("searchbox").fill("ถุงกระดาษ");
  const bag = region(page, "รายการทั้งหมด").getByRole("row", {
    name: /ถุงกระดาษ/,
  });
  await press(bag, "แก้ไข ถุงกระดาษ");
  await bag.getByLabel("ยอดคงเหลือคลังกลาง ถุงกระดาษ").fill("50");
  await press(bag, "บันทึก ถุงกระดาษ");
  await press(bag, "ยอดแยกตามโปรเจกต์ ถุงกระดาษ");
  const drawer = page.getByRole("dialog", { name: "ถุงกระดาษ" });
  await press(drawer, `จัดสรร ถุงกระดาษ ไป ${paragon}`);
  const move = page.getByRole("dialog", { name: "จัดสรร" });
  await expect(move.getByLabel(/^ต้นทาง/)).toContainText("คลังกลาง");
  await expect(move.getByLabel(/^ปลายทาง/)).toContainText(paragon);
  await move.getByLabel(/^จำนวน/).fill("5");
  await press(move, "บันทึก");
  await expect(move).toHaveCount(0);
  const line = drawer.getByRole("listitem").filter({ hasText: paragon });
  await expect(line).toContainText("5 ถุง");
  // The balance is set in the drawer too: its ✓ is the row's.
  await press(drawer, "แก้ไข ถุงกระดาษ");
  await line.getByLabel(`ยอดคงเหลือ${paragon} ถุงกระดาษ`).fill("6");
  await press(drawer, "บันทึก ถุงกระดาษ");
  await expect(line).toContainText("6 ถุง");
  await press(drawer, "ปิด");
  await expect(bag.getByRole("cell").nth(5)).toHaveText("6 ถุง");

  // On its own page the row's จัดสรร starts from it; the same place at both ends swaps them.
  await openPage(page, "Inventory", paragon);
  await allocate(
    region(page, "รายการทั้งหมด").getByRole("row", { name: /ถุงกระดาษ/ }),
    [/^ปลายทาง/, "คลังกลาง"],
  );
  await expect(form(page).getByLabel(/^ต้นทาง/)).toContainText(paragon);
  await fill(page, [/^ปลายทาง/, paragon], [/^จำนวน/, "5"]);
  await expect(form(page).getByLabel(/^ต้นทาง/)).toContainText("คลังกลาง");
  await save(page);
  await expect(main).toContainText("1 จาก 1 รายการ");
  await expect(
    region(page, "รายการทั้งหมด").getByRole("row", { name: /ถุงกระดาษ/ }),
  ).toContainText("11 ถุง");
});

test("a finished good is set in its row, sent to a project with จัดสรร, and found by the Project filter", async ({
  page,
}) => {
  const good = "น้ำพริกกล่อง";
  await start(page, "seed");
  await signInAs(page, "owner");
  const list = await openStockSettings(page, "สินค้าสำเร็จรูป");
  await press(list, "เพิ่มสินค้าสำเร็จรูป");
  await list.getByLabel("ชื่อสินค้าสำเร็จรูป ใหม่").fill(good);
  await list.getByLabel("หน่วยนับ ใหม่").fill("กล่อง");
  await press(list, "บันทึก");
  await expect(list.getByRole("row", { name: /PD-0001/ })).toContainText(good);

  await openPage(page, "Stock");
  // รหัส, รายการ, คลังกลาง, ศาลาแดง, มีนบุรี, โปรเจกต์รวม, รวม, …
  const row = region(page, "สินค้าคงเหลือ").getByRole("row", {
    name: /^PD-0001/,
  });
  const cells = row.getByRole("cell");
  await press(row, `แก้ไข ${good}`);
  await row
    .getByLabel(`ยอดคงเหลือคลังกลาง ${good}`, { exact: true })
    .fill("1000");
  await press(row, `บันทึก ${good}`);
  await expect(cells.nth(2)).toHaveText("1,000 กล่อง");

  await allocate(row, [/^ปลายทาง/, paragon], [/^จำนวน/, "2000"]);
  // More than คลังกลาง holds is refused, and says what it holds.
  await form(page).getByRole("button", { name: "บันทึก", exact: true }).click();
  await expect(form(page)).toContainText("ไม่พอ (มี 1,000 กล่อง");
  await fill(page, [/^จำนวน/, "100"]);
  await save(page);
  await expect(cells.nth(2)).toHaveText("900 กล่อง");
  await expect(cells.nth(5)).toHaveText(/^100 กล่อง/);
  await expect(cells.nth(6)).toHaveText("1,000 กล่อง");

  // Only what the project holds, its balance in a column of its own.
  await pick(page.getByRole("main").getByLabel("Project"), paragon);
  await expect(row).toBeVisible();
  const table = region(page, "สินค้าคงเหลือ");
  await expect(table.getByRole("columnheader").nth(5)).toHaveText(paragon);
  await expect(table.getByRole("row")).toHaveCount(2);
});
