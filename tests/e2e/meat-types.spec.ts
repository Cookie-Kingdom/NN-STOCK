import { expect, test } from "@playwright/test";
import {
  bangkokDate,
  choices,
  fill,
  form,
  jot,
  openPage,
  openProjectSettings,
  pick,
  popupTitle,
  region,
  save,
  sheetCell,
  signInAs,
  start,
  toast,
} from "./helpers";

/* รายการเนื้อ: each kind of meat (breed, cut) is bought, smoked and stocked apart. */
const year = bangkokDate().slice(0, 4);
const SO = `SO-${year}-0001`;

test("a kind of meat added in the project's Settings is chosen on its PO เนื้อ and PO รมควัน, sent only with its own PO เนื้อ, and stocked apart at the central warehouse and the branch", async ({
  page,
}) => {
  await start(page, "seed");
  await signInAs(page, "owner");

  // A PO เนื้อ always asks its kind (a searchable choice), even of one kind.
  await openPage(page, "Lots & Documents");
  await page.getByRole("button", { name: "+ สร้าง PO เนื้อ" }).click();
  await expect(form(page).getByLabel(/^ชนิดเนื้อ/)).toHaveCount(1);
  await page.keyboard.press("Escape");

  // รายการเนื้อ is on the project's Settings.
  await openProjectSettings(page);
  const meats = region(page, "รายการเนื้อ");
  await meats.getByRole("button", { name: "เปิดรายการ" }).click();
  const catalogue = page.getByRole("dialog", {
    name: "รายการเนื้อ",
    exact: true,
  });
  await expect(
    catalogue.getByRole("button", { name: "ลบ เนื้อ", exact: true }),
  ).toBeVisible();
  for (const stage of ["เนื้อดิบ (RM)", "เนื้อปรุงสุก (CM)"]) {
    await catalogue
      .getByRole("button", { name: "เพิ่มชนิดเนื้อ", exact: true })
      .click();
    await expect(catalogue.getByRole("textbox")).toHaveCount(1);
    await catalogue.getByRole("textbox").fill("วากิว");
    await pick(catalogue.getByLabel("ประเภทเนื้อใหม่"), stage);
    await catalogue
      .getByRole("button", { name: "บันทึก วากิว", exact: true })
      .click();
    await page
      .getByRole("dialog", { name: "เพิ่มชนิดเนื้อ", exact: true })
      .getByRole("button", { name: "ยืนยัน", exact: true })
      .click();
    await expect(catalogue.getByRole("textbox")).toHaveCount(0);
    await expect(toast(page, "บันทึกแล้ว: รายการเนื้อ")).toBeVisible();
  }
  await expect(
    catalogue.getByRole("row").filter({ hasText: "RM-0002" }),
  ).toContainText("วากิว");
  await expect(
    catalogue.getByRole("row").filter({ hasText: "CM-0002" }),
  ).toContainText("วากิว");
  await page.keyboard.press("Escape");
  await expect(catalogue).toHaveCount(0);

  // A PO เนื้อ of each kind; the first kind is the default.
  await openPage(page, "Lots & Documents");
  const po = async (kind: string | null, kg: string) => {
    await page.getByRole("button", { name: "+ สร้าง PO เนื้อ" }).click();
    await expect(popupTitle(page)).toHaveText("PO เนื้อ");
    expect(await choices(form(page).getByLabel(/^ชนิดเนื้อ/))).toEqual([
      "RM-0001 · เนื้อ",
      "RM-0002 · วากิว",
    ]);
    if (kind) await fill(page, [/^ชนิดเนื้อ/, kind]);
    await fill(
      page,
      [/^น้ำหนักเนื้อ(?!รอรับ|สไลด์)/, kg],
      [/^ราคา \/ กก\./, "700"],
    );
    await save(page);
  };
  await po("RM-0002 · วากิว", "200");
  await po(null, "100");
  await page.getByRole("button", { name: "+ สร้าง PO รมควัน" }).click();
  expect(await choices(form(page).getByLabel(/^เนื้อที่ส่งไปรมควัน/))).toEqual([
    "RM-0001 · เนื้อ",
    "RM-0002 · วากิว",
  ]);
  expect(await choices(form(page).getByLabel(/^เนื้อที่จะได้รับกลับ/))).toEqual(
    ["CM-0001 · เนื้อรมควัน", "CM-0002 · วากิว"],
  );
  await fill(
    page,
    [/^เนื้อที่ส่งไปรมควัน/, "RM-0002 · วากิว"],
    [/^เนื้อที่จะได้รับกลับ/, "CM-0002 · วากิว"],
    [/^น้ำหนักที่สั่งรมควัน/, "200"],
  );
  await save(page);
  // The page stays on the PO เนื้อ tab it was on (Lots 2026-12-18).
  await page.getByRole("radio", { name: /^PO รมควัน/ }).click();
  const lot = region(page, SO);
  await page.getByRole("button", { name: SO, exact: true }).click();
  await expect(lot).toContainText("PO รมควัน · Chef House · วากิว");

  // The round offers only the PO เนื้อ of the Lot's kind.
  await lot.getByRole("button", { name: "+ ส่งไปรมควัน (รอบใหม่)" }).click();
  await form(page).getByRole("button", { name: "เพิ่ม PO เนื้อ" }).click();
  const line = form(page).getByLabel("PO เนื้อ บรรทัด 1");
  const offered = await choices(line);
  expect(offered).toEqual([`PO-${year}-0001 · 200 กก.`]);
  await pick(line, `PO-${year}-0001 · 200 กก.`);
  await save(page);
  await lot.getByRole("button", { name: /^หลังรมควัน/ }).click();
  await fill(page, [/^น้ำหนักหลังรมควัน/, "120"]);
  await save(page);

  // The central warehouse holds it by kind, ready to allocate.
  await openPage(page, "Stock");
  const raw = region(page, "เนื้อดิบ (กก.)");
  await expect(
    raw
      .getByRole("row")
      .filter({ hasText: "RM-0001" })
      .getByRole("cell")
      .nth(2),
  ).toHaveText("100 กก.");
  await expect(
    raw
      .getByRole("row")
      .filter({ hasText: "RM-0002" })
      .getByRole("cell")
      .nth(2),
  ).toHaveText("0 กก.");
  const cooked = region(page, "เนื้อปรุงสุก (กก.)");
  const smoked = cooked.getByRole("row").filter({ hasText: "CM-0002" });
  await expect(
    cooked
      .getByRole("row")
      .filter({ hasText: "CM-0001" })
      .getByRole("cell")
      .nth(2),
  ).toHaveText("0 กก.");
  await expect(smoked.getByRole("cell").nth(2)).toHaveText("120 กก.");
  // Cooked meat is allocated by its kind from the central warehouse, not by Lot
  // (Stock 2026-12-18): 「จัดสรรเนื้อ」 opens from คลังกลาง.
  await jot(page, "จัดสรรเนื้อ");
  await fill(
    page,
    [/^ชนิดเนื้อ/, "CM-0002 · วากิว"],
    [/^ปลายทาง/, "สาขามีนบุรี"],
    [/^น้ำหนัก/, "20"],
  );
  await save(page);
  await expect(smoked.getByRole("cell").nth(2)).toHaveText("100 กก.");
  await expect(smoked.getByRole("cell").nth(3)).toContainText("0 กก.");
  await expect(smoked.getByRole("cell").nth(4)).toContainText("20 กก.");
  // Nothing at Nerdnuea x Paragon, nothing on its way.
  await expect(smoked.getByRole("cell").nth(5)).toContainText("0 กก.");
  await expect(smoked.getByRole("cell").nth(6)).toHaveText("—");
  await expect(smoked.getByRole("cell").nth(7)).toHaveText("120 กก.");

  // The branch's sheet has a row per kind: the วากิว came in, the เนื้อ did not. Sent with
  // 「เข้าสต๊อกสาขาทันที」 (the default), it is in by itself: nothing to confirm.
  await signInAs(page, "minburi");
  await openPage(page, "Stock");
  await expect(region(page, "รอยืนยันรับสินค้า")).toHaveCount(0);
  await expect(sheetCell(page, "คงเหลือ", "วากิว")).toHaveText(/^20 /);
  await expect(page.getByRole("main")).toContainText("รับเข้าอัตโนมัติ 20");
  await expect(sheetCell(page, "คงเหลือ", "เนื้อรมควัน")).toHaveText(/^0 /);
  await expect(sheetCell(page, "คงเหลือ", "เนื้อ")).toHaveCount(0);
});
