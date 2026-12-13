import { expect, test } from "@playwright/test";
import {
  bangkokDate,
  choices,
  fill,
  form,
  openPage,
  pick,
  popupTitle,
  receiveMove,
  region,
  save,
  signInAs,
  start,
  toast,
} from "./helpers";

/* รายการเนื้อ: each kind of meat (breed, cut) is bought, smoked and stocked apart. */
const year = bangkokDate().slice(0, 4);
const SO = `SO-${year}-0001`;

test("a kind of meat added to the meat list is chosen on its PO เนื้อ and PO รมควัน, sent only with its own PO เนื้อ, and stocked apart at Foodiva and the branch", async ({
  page,
}) => {
  await start(page, "seed");
  await signInAs(page, "owner");

  // A PO เนื้อ always asks its kind (a searchable choice), even of one kind.
  await openPage(page, "ล็อตรมควัน");
  await page.getByRole("button", { name: "+ สร้าง PO เนื้อ" }).click();
  await expect(form(page).getByLabel(/^ชนิดเนื้อ/)).toHaveCount(1);
  await page.keyboard.press("Escape");

  // Maintenance-only list: move when Maintenance is deleted.
  await openPage(page, "Maintenance");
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
    // A kind of meat has its unit too.
    await catalogue.getByLabel("หน่วยนับ ใหม่").fill("กก.");
    await catalogue.getByLabel("หน่วยนับ ใหม่").blur();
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
  await openPage(page, "ล็อตรมควัน");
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
  const lot = region(page, SO);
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

  // The central warehouse holds it by kind, ready to allocate: the project's สต๊อก lists
  // what each place holds (Phase 2: 「คงเหลือ」; the Owner's old Stock page is gone).
  await openPage(page, "สต๊อก");
  const held = region(page, "คงเหลือ");
  /** จุดเก็บ, รหัส, รายการ, จำนวน, ต้นทุน/หน่วย, มูลค่า. */
  const heldAt = (item: string) =>
    held.getByRole("row").filter({ hasText: item }).getByRole("cell");
  // The smoked วากิว only: the raw meat waits at Foodiva, and no เนื้อรมควัน was smoked.
  await expect(held.locator("tbody tr")).toHaveCount(1);
  await expect(heldAt("วากิว").nth(0)).toHaveText("คลังกลาง");
  await expect(heldAt("วากิว").nth(3)).toHaveText("120 กก.");
  // Its code, as Inventory shows it.
  await expect(heldAt("วากิว").nth(1)).toHaveText("CM-0002");
  const allocate = region(page, "จัดสรรสินค้าไปสาขา / บูธ");
  await allocate.getByRole("combobox", { name: "จาก", exact: true }).click();
  await page
    .getByRole("listbox")
    .getByRole("option")
    .filter({ hasText: "วากิว" })
    .click();
  await pick(
    allocate.getByRole("combobox", { name: "ไป", exact: true }),
    "สาขามีนบุรี",
  );
  await allocate.getByRole("textbox", { name: /^จำนวน/ }).fill("20");
  await allocate.getByRole("button", { name: "จัดสรร", exact: true }).click();
  await expect(toast(page, /^จัดสรรแล้ว/)).toBeVisible();
  // It leaves the warehouse at once; the branch has it once it receives it (T10).
  await expect(heldAt("คลังกลาง").nth(3)).toHaveText("100 กก.");

  // The branch holds the วากิว it received, and no เนื้อรมควัน.
  await signInAs(page, "minburi");
  await receiveMove(page);
  const own = region(page, "คงเหลือ");
  await expect(
    own.getByRole("row").filter({ hasText: "วากิว" }).getByRole("cell").nth(3),
  ).toHaveText("20 กก.");
  await expect(
    own.getByRole("row").filter({ hasText: "เนื้อรมควัน" }),
  ).toHaveCount(0);
});
