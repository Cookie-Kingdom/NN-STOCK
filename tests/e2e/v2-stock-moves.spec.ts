import { expect, test, type Page } from "@playwright/test";
import {
  confirmMove,
  fill,
  form,
  jot,
  openPage,
  receiveMove,
  region,
  signInAs,
  start,
  toast,
} from "./helpers";

/* ย้ายของ (`transfer`) of a material, not meat: from the project's central warehouse to a
 * branch. It leaves the warehouse at once and is on its way (ระหว่างส่ง) until the branch
 * receives it (T10, 2026-12-12). */

const item = "ถุงหิ้วพลาสติกใส 12x20";
/** The item's row in the Owner's 「Inventory」 table (packaging): รหัส, รายการ, คลังกลาง,
 *  สาขาศาลาแดง, สาขามีนบุรี, รวม, มูลค่า, แก้ไข. */
const ownerRow = async (page: Page) => {
  await openPage(page, "คลังสินค้า");
  await page.getByLabel("ค้นหา Inventory").fill(item);
  return region(page, "Inventory").getByRole("row").filter({ hasText: item });
};

test("V2-CAL-10 the Owner sends a material from Inventory to a branch: it leaves the central warehouse at once and is at the branch once received", async ({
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
  // T11: the count asks for its reason before it saves.
  const count = page.getByRole("dialog", { name: "ยืนยันตั้งยอด" });
  await count.getByLabel("เหตุผล", { exact: true }).fill("นับจริง");
  await count.getByRole("button", { name: "ยืนยัน", exact: true }).click();
  await expect(toast(page, "บันทึกแล้ว: ตั้งยอด")).toBeVisible();
  // The page's one 「ย้ายของ」 at its head; no 「การรับของ」 to pick.
  await jot(page, "ย้ายของ");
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
    form(page).getByRole("button", { name: "ยืนยันย้ายของ", exact: true }),
  ).toBeDisabled();
  await fill(page, [/^จำนวน/, "5"]);
  await confirmMove(page);
  let cells = (await ownerRow(page)).getByRole("cell");
  // It leaves the central warehouse at once; the branch holds none of it until it receives.
  await expect(cells.nth(2)).toHaveText(/^3/);
  await expect(cells.nth(3)).toHaveText(/^0/);
  await expect(cells.nth(3)).toContainText("ระหว่างส่ง 5");

  await signInAs(page, "saladaeng");
  await receiveMove(page);
  await expect(region(page, "รอรับของ")).toHaveCount(0);

  // A branch has no Inventory page: its packaging is read on the Owner's.
  await signInAs(page, "owner");
  cells = (await ownerRow(page)).getByRole("cell");
  await expect(cells.nth(2)).toHaveText(/^3/);
  await expect(cells.nth(3)).toHaveText(/^5/);
  await expect(region(page, "Inventory")).not.toContainText("ระหว่างส่ง");
});

test("stock adjustments keep same-name material and ingredient balances separate after reload", async ({
  page,
}) => {
  await start(page, "seed");
  await signInAs(page, "owner");
  // Maintenance-only list: move when Maintenance is deleted.
  await openPage(page, "Maintenance");
  await region(page, "รายการวัตถุดิบ")
    .getByRole("button", { name: "เปิดรายการ" })
    .click();
  const list = page.getByRole("dialog", {
    name: "รายการวัตถุดิบ",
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

  await openPage(page, "คลังสินค้า");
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
  // T11: the count asks for its reason before it saves.
  const count = page.getByRole("dialog", { name: "ยืนยันตั้งยอด" });
  await count.getByLabel("เหตุผล", { exact: true }).fill("นับจริง");
  await count.getByRole("button", { name: "ยืนยัน", exact: true }).click();
  await expect(toast(page, "บันทึกแล้ว: ตั้งยอด")).toBeVisible();
  await expect(material.getByRole("cell").nth(3)).toHaveText(/^11$/);

  // The ingredient of the same name is a row of its own, in the 「Stock」 table above (Phase 2:
  // the Owner's old Stock page and its 「วัตถุดิบของสาขา」 are gone).
  const stock = region(page, "Stock");
  const ingredient = stock.getByRole("row", { name: /^ING-0001 กล่องบรรจุ/ });
  await expect(ingredient.getByRole("cell").nth(3)).toHaveText(/^0/);
  await stock.getByRole("button", { name: "แก้ไข Stock", exact: true }).click();
  await ingredient
    .getByLabel("ยอดคงเหลือสาขาศาลาแดง กล่องบรรจุ", { exact: true })
    .fill("7");
  await stock
    .getByRole("button", { name: "บันทึก Stock", exact: true })
    .click();
  await count.getByLabel("เหตุผล", { exact: true }).fill("นับจริง");
  await count.getByRole("button", { name: "ยืนยัน", exact: true }).click();
  await expect(ingredient.getByRole("cell").nth(3)).toHaveText(/^7(?!\d)/);

  await page.reload();
  await openPage(page, "คลังสินค้า");
  await expect(ingredient.getByRole("cell").nth(2)).toHaveText(/^0/);
  await expect(ingredient.getByRole("cell").nth(3)).toHaveText(/^7(?!\d)/);
  await expect(ingredient.getByRole("cell").nth(4)).toHaveText(/^0/);
  await page.getByLabel("ค้นหา Inventory").fill("MAT-0001");
  await expect(material.getByRole("cell").nth(2)).toHaveText(/^0/);
  await expect(material.getByRole("cell").nth(3)).toHaveText(/^11$/);
  await expect(material.getByRole("cell").nth(4)).toHaveText(/^0/);
});
