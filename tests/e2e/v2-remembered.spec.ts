import { expect, test, type Page } from "@playwright/test";
import {
  form,
  jot,
  openPage,
  popup,
  save,
  signInAs,
  start,
  toast,
} from "./helpers";

/* Names typed before, filled in as a browser does (2026-12-23): no list on a click, typing finds
 * them, a pick brings what was jotted with the name, 「✕」 forgets one (the Owner's alone). */
const options = (page: Page) => page.getByRole("listbox").getByRole("option");
const forget = (page: Page) =>
  options(page).getByRole("button", { name: /จากรายการที่จำไว้$/ });
const create = (page: Page, kind: string) =>
  page.getByRole("button", { name: `+ สร้าง${kind}` }).click();
/** A click alone offers nothing; typing `text` offers names. */
async function search(page: Page, label: RegExp, text: string) {
  const field = page
    .getByRole("combobox", { name: label })
    .filter({ visible: true });
  await field.fill("");
  await field.click();
  await expect(options(page)).toHaveCount(0);
  await field.pressSequentially(text);
  return field;
}

test("a PO's vendor is remembered with its contact, and forgotten without its notes", async ({
  page,
}) => {
  await start(page, "seed");
  await signInAs(page, "owner");
  await openPage(page, "Lots & Documents");
  await create(page, " PO เนื้อ");
  const vendor = /^ผู้ขาย \/ ผู้ให้บริการ/;
  await form(page).getByLabel(vendor).fill("ฟาร์มทดสอบ");
  await form(page).getByLabel("ผู้รับออเดอร์").fill("คุณเอ");
  await save(page);

  await create(page, " PO เนื้อ");
  await expect(form(page).getByLabel(vendor)).toHaveValue("ฟาร์มทดสอบ");
  await search(page, vendor, "ฟาร์ม");
  await expect(options(page)).toHaveText(/ฟาร์มทดสอบ\s*คุณเอ/);
  await options(page).click();
  await expect(form(page).getByLabel("ผู้รับออเดอร์")).toHaveValue("คุณเอ");
  await search(page, vendor, "ฟาร์ม");
  await forget(page).click();
  await expect(options(page)).toHaveCount(0);
  await popup(page).getByRole("button", { name: "ปิด" }).first().click();

  // The next PO passes it over; the note that names it stands.
  await expect(page.getByRole("main")).toContainText("ฟาร์มทดสอบ");
  await create(page, " PO เนื้อ");
  await expect(form(page).getByLabel(vendor)).toHaveValue("Foodiva");
  await search(page, vendor, "ฟาร์ม");
  await expect(options(page)).toHaveCount(0);
});

test("a quotation's customer and signer fill in the rest, and an income offers the same customers", async ({
  page,
}) => {
  await start(page, "seed");
  await signInAs(page, "owner");
  await openPage(page, "Lots & Documents");
  await create(page, "ใบเสนอราคา");
  const paper = page.locator(".doc-paper");
  const address = paper.getByLabel("ที่อยู่ลูกค้า");
  await paper.getByLabel("ชื่อลูกค้า / บริษัท").fill("บริษัท ลูกค้าเอ");
  await address.fill("99 ถนนสีลม");
  await paper.getByLabel("ชื่อผู้ลงนาม").fill("สมชาย");
  await paper.getByLabel("ตำแหน่ง").fill("ผู้จัดการ");
  await page.getByRole("button", { name: "บันทึก", exact: true }).click();
  await expect(toast(page, "จดแล้ว: ใบเสนอราคา")).toBeVisible();

  await create(page, "ใบเสนอราคา");
  await search(page, /^ชื่อลูกค้า/, "ลูกค้า");
  await options(page).click();
  await expect(address).toHaveValue("99 ถนนสีลม");
  await search(page, /^ชื่อผู้ลงนาม/, "สม");
  await options(page).click();
  await expect(paper.getByLabel("ตำแหน่ง")).toHaveValue("ผู้จัดการ");

  await page.reload();
  await openPage(page, "Accounting");
  await jot(page, "บันทึกรายรับ");
  await search(page, /^รับจาก/, "ลูกค้า");
  await expect(options(page)).toHaveCount(1);
});

test("a branch finds who jotted its sheet before, and cannot forget a name", async ({
  page,
}) => {
  await start(page, "sample");
  await signInAs(page, "saladaeng");
  await openPage(page, "Stock");
  const edit = page.getByRole("button", { name: "แก้ไขบันทึก" });
  if (await edit.count()) await edit.click();
  await search(page, /^ผู้บันทึก/, "น้อง");
  await expect(options(page).first()).toBeVisible();
  await expect(forget(page)).toHaveCount(0);
});
