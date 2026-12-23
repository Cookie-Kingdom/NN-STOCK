import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  bangkokDate,
  choices,
  confirmDelete,
  fill,
  form,
  jot,
  openBell,
  delivery,
  openPage,
  pick,
  popup,
  popupTitle,
  region,
  rows,
  save,
  savePo,
  signInAs,
  start,
  toast,
} from "./helpers";

/* Spec v2 section 11, items 5–7 and 9: PO เนื้อ, PO รมควัน and what is still owed a seller. */

const year = bangkokDate().slice(0, 4);
const SO = `SO-${year}-0001`;
const PO = `PO-${year}-0001`;
/** A PO รมควัน or a PO เนื้อ in the table of its tab (hidden, not gone, while a PO is open). */
const listed = (page: Page, number: string) =>
  page.locator("[data-lot]").filter({ hasText: number });
/** Shows one group: its tab over the table, which closes the PO that is open. */
const show = (page: Page, group: "PO เนื้อ" | "PO รมควัน") =>
  page.getByRole("radio", { name: new RegExp(`^${group}`) }).click();
/** Opens a PO from its row of the table in view. */
const openPo = (page: Page, number: string) =>
  listed(page, number)
    .getByRole("button", { name: number, exact: true })
    .click();
/** The badge on a PO รมควัน in the table: what it still lacks. */
const lacks = (page: Page, number: string) =>
  listed(page, number).getByText(/^ยังไม่ได้จด \d+ อย่าง$/);
/** A figure of the PO in view, by its label. */
const fact = (detail: Locator, label: string) =>
  detail
    .locator("dt")
    .filter({ hasText: new RegExp(`^${label}$`) })
    .locator("xpath=following-sibling::dd");
/** A tile of the PO รมควัน in view: a button while it is yellow. */
const tile = (detail: Locator, label: RegExp) =>
  detail.getByRole("button", { name: label });
/** Opens a PO's document from the top of Lots. */
const create = async (page: Page, kind: "PO เนื้อ" | "PO รมควัน") => {
  await page.getByRole("button", { name: `+ สร้าง ${kind}` }).click();
  await expect(popupTitle(page)).toHaveText(kind);
};
const purchase = async (page: Page, kg: string, price: string) => {
  await create(page, "PO เนื้อ");
  await fill(
    page,
    [/^น้ำหนักเนื้อ(?!รอรับ|สไลด์)/, kg],
    [/^ราคา \/ กก\./, price],
  );
};
const smokeOrder = async (page: Page, kg: string) => {
  await create(page, "PO รมควัน");
  await fill(page, [/^น้ำหนักที่สั่งรมควัน/, kg]);
};
/** Opens a new round of the PO รมควัน in view. */
const dispatch = async (page: Page, lot: Locator) => {
  await lot.getByRole("button", { name: "+ ส่งไปรมควัน (รอบใหม่)" }).click();
  await expect(popupTitle(page)).toHaveText("ส่งไปรมควัน");
};
/** The first PO เนื้อ line of the dispatch form. */
const line = (page: Page) => form(page).getByLabel("PO เนื้อ บรรทัด 1");
/** The round's three steps and the smoking invoice, from the PO รมควัน's own buttons. */
const finish = async (
  page: Page,
  lot: Locator,
  v: { received: string; smoked: string; boxes: string; fee: string },
) => {
  await tile(lot, /^รับที่ Chef House/).click();
  await fill(page, [/^น้ำหนักรับจริง/, v.received]);
  await save(page);
  await tile(lot, /^หลังรมควัน/).click();
  await fill(
    page,
    [/^น้ำหนักหลังรมควัน/, v.smoked],
    [/^จำนวนกล่องรมควัน/, v.boxes],
  );
  await save(page);
  await tile(lot, /^ส่งกลับ/).click();
  await fill(page, [/^น้ำหนักส่งกลับ/, v.smoked], [/^ค่าขนส่งไป-กลับ/, "3000"]);
  await save(page);
  await lot.getByRole("button", { name: "+ บันทึก Invoice ค่ารมควัน" }).click();
  await fill(page, [/^ยอดค่ารม/, v.fee], [/^เลข Invoice/, "CH-001"]);
  await save(page);
};

test("5 · V2-PO-02 V2-LOT-04 a PO รมควัน is jotted before any PO เนื้อ, and a PO เนื้อ with no PO รมควัน", async ({
  page,
}) => {
  await start(page, "seed");
  await signInAs(page, "owner");
  await openPage(page, "Lots & Documents");
  await expect(page.getByText(/ยังไม่มี PO รมควันและ PO เนื้อ/)).toBeVisible();

  // No PO เนื้อ exists yet: the PO รมควัน is its own document, with the number it will get.
  await smokeOrder(page, "100");
  await expect(popup(page).getByLabel("เลขที่", { exact: true })).toHaveValue(
    SO,
  );
  await savePo(page);
  await expect(toast(page, "จดแล้ว: PO รมควัน")).toBeVisible();
  await expect(page.locator("[data-lot]")).toHaveCount(1);
  await expect(lacks(page, SO)).toHaveText("ยังไม่ได้จด 5 อย่าง");
  await openPo(page, SO);
  await expect(rows(page, "smokeOrder")).toContainText("100 กก.");

  // The PO เนื้อ asks for no PO รมควัน (and no payment): the web gives it its number (V2-PO-01).
  await purchase(page, "150", "700");
  await expect(form(page).getByLabel(/^ผู้ขาย/)).toHaveValue("Foodiva");
  await expect(form(page).getByLabel(/^PO รมควัน/)).toHaveCount(0);
  await savePo(page);
  await expect(toast(page, "จดแล้ว: PO เนื้อ")).toBeVisible();
  // The PO รมควัน stays open on its tab; the PO เนื้อ is on its own tab.
  await expect(page.locator("[data-lot]")).toHaveCount(1);
  await show(page, "PO เนื้อ");
  await expect(listed(page, PO)).toContainText("ฝากไว้ 150 กก.");
  await openPo(page, PO);
  const po = region(page, PO);
  await expect(fact(po, "มูลค่า")).toHaveText("฿105,000.00");
  await expect(fact(po, "น้ำหนักที่ส่งไปรมแล้ว")).toHaveText("0 กก.");
  await expect(fact(po, "PO รมควันที่ใช้เนื้อนี้")).toHaveText("ยังไม่มี");
  // The PO รมควัน is as it was: the PO เนื้อ did not join it by itself.
  await show(page, "PO รมควัน");
  await expect(lacks(page, SO)).toHaveText("ยังไม่ได้จด 5 อย่าง");
  await openPage(page, "Finance", delivery);
  await expect(region(page, "รายการเงินเข้า–ออกล่าสุด")).toContainText(
    "ยังไม่มีรายการเงินเข้า–ออก",
  );
});

test("6 · V2-LOT-03 a round is not saved without its PO เนื้อ; a PO รมควัน whose PO เนื้อ is gone is yellow with no cost per box; linked, the yellow goes and the cost shows", async ({
  page,
}) => {
  await start(page, "seed");
  await signInAs(page, "owner");
  await openPage(page, "Lots & Documents");
  await purchase(page, "100", "500");
  await savePo(page);
  await smokeOrder(page, "60");
  await savePo(page);
  // The page opens on PO เนื้อ (2026-12-18).
  await show(page, "PO รมควัน");
  await openPo(page, SO);
  const lot = region(page, SO);

  // The round starts at what the PO รมควัน has left, and names no PO เนื้อ: it cannot be saved.
  await dispatch(page, lot);
  await expect(form(page).getByLabel(/^น้ำหนักที่ส่ง/)).toHaveValue("60");
  await expect(form(page).locator("footer")).toContainText(
    "บันทึกไม่ได้ เพราะยังไม่ได้เลือก PO เนื้อ",
  );
  const saveButton = form(page).getByRole("button", {
    name: "บันทึก",
    exact: true,
  });
  await expect(saveButton).toBeDisabled();
  await form(page).getByRole("button", { name: "เพิ่ม PO เนื้อ" }).click();
  // The empty line asks for its PO เนื้อ in the box; the list holds only the PO เนื้อ to pick.
  await expect(line(page)).toHaveAttribute("placeholder", "เลือก PO เนื้อ");
  expect(await choices(line(page))).toEqual([`${PO} · 100 กก.`]);
  await pick(line(page), 0);
  await expect(form(page).getByLabel("กก. บรรทัด 1")).toHaveValue("60");
  await expect(saveButton).toBeEnabled();
  await save(page);
  await finish(page, lot, {
    received: "60",
    smoked: "30",
    boxes: "10",
    fee: "6000",
  });

  await expect(listed(page, SO)).toHaveAttribute("data-tone", "ok");
  await expect(lot.getByText("จดครบแล้ว", { exact: true })).toBeVisible();
  await expect(fact(lot, "Yield")).toHaveText("50%");
  await expect(fact(lot, "ค่าเนื้อ")).toHaveText("฿30,000.00");
  // (30,000 + 6,000 + 3,000 of the round trip) ÷ 30 กก., × 0.12 กก. per box + ฿25.00 of packaging.
  await expect(fact(lot, "ต้นทุนต่อ กก.")).toHaveText("฿1,300.00");
  await expect(fact(lot, "ต้นทุนต่อกล่อง")).toContainText("฿181.00");
  await show(page, "PO เนื้อ");
  await expect(listed(page, PO)).toContainText("ฝากไว้ 40 กก.");

  // Its PO เนื้อ deleted, the round is linked to nothing.
  await openPo(page, PO);
  const bought = rows(page, "purchase");
  await bought.getByRole("button").first().click();
  await bought.getByRole("button", { name: "ลบ", exact: true }).click();
  await confirmDelete(page);
  await expect(listed(page, PO)).toHaveCount(0);
  await show(page, "PO รมควัน");
  await expect(listed(page, SO)).toHaveAttribute("data-tone", "warning");
  await expect(lacks(page, SO)).toHaveText("ยังไม่ได้จด 1 อย่าง");
  await openPo(page, SO);
  await expect(lot).toContainText("ยังไม่ได้จด 1 อย่าง");
  await expect(fact(lot, "Yield")).toHaveText("50%");
  for (const label of ["ค่าเนื้อ", "ต้นทุนต่อ กก.", "ต้นทุนต่อกล่อง"])
    await expect(fact(lot, label)).toHaveText("ยังคิดไม่ได้");
  await expect(rows(page, "dispatch")).toHaveAttribute("data-tone", "warning");
  await expect(rows(page, "dispatch")).toContainText("ยังไม่ได้เลือก PO เนื้อ");

  // Linking is an edit of that round.
  const PO2 = `PO-${year}-0002`;
  await purchase(page, "100", "400");
  await savePo(page);
  const link = tile(lot, /^PO เนื้อที่ใช้/);
  await expect(link).toContainText("ยังไม่ได้เลือก PO เนื้อ");
  await link.click();
  await expect(popupTitle(page)).toHaveText("แก้ไข: ส่งไปรมควัน");
  await pick(line(page), `${PO2} · 100 กก.`);
  await save(page);
  await expect(toast(page, "แก้แล้ว: ส่งไปรมควัน")).toBeVisible();

  await expect(listed(page, SO)).toHaveAttribute("data-tone", "ok");
  await expect(lacks(page, SO)).toHaveCount(0);
  await expect(lot.getByText("จดครบแล้ว", { exact: true })).toBeVisible();
  await expect(lot.locator('[data-tone="warning"]')).toHaveCount(0);
  await expect(fact(lot, "ค่าเนื้อ")).toHaveText("฿24,000.00");
  // (24,000 + 6,000 + 3,000) ÷ 30 กก. × 0.12 กก. per box, then + ฿25.00 of packaging.
  await expect(fact(lot, "ต้นทุนต่อกล่อง")).toContainText("฿157.00");
  await show(page, "PO เนื้อ");
  await expect(listed(page, PO2)).toContainText("ฝากไว้ 40 กก.");
});

test("7 · V2-LOT-01 V2-LOT-02 a PO รมควัน with its round's steps and its invoice has no yellow", async ({
  page,
}) => {
  await start(page, "seed");
  await signInAs(page, "owner");
  await openPage(page, "Lots & Documents");
  await purchase(page, "200", "700");
  await savePo(page);

  // Each step takes one off the count; the yellow tiles name what the round still lacks.
  const lot = region(page, SO);
  const left = async (count: number, ...tiles: string[]) => {
    await expect(listed(page, SO)).toHaveAttribute("data-tone", "warning");
    await expect(lacks(page, SO)).toHaveText(`ยังไม่ได้จด ${count} อย่าง`);
    await expect(lot).toContainText(`ยังไม่ได้จด ${count} อย่าง`);
    await expect(lot.locator('button[data-tone="warning"] strong')).toHaveText(
      tiles,
    );
  };
  await smokeOrder(page, "200");
  await savePo(page);
  await show(page, "PO รมควัน");
  await openPo(page, SO);
  await left(5);
  await dispatch(page, lot);
  await expect(form(page).getByLabel(/^PO รมควัน/)).toHaveValue(SO);
  await expect(form(page).getByLabel(/^น้ำหนักที่ส่ง/)).toHaveValue("200");
  await form(page).getByRole("button", { name: "เพิ่ม PO เนื้อ" }).click();
  await pick(line(page), 0);
  await save(page);
  await left(4, "รับที่ Chef House", "หลังรมควัน", "ส่งกลับ");
  // The round has no after-smoking weight yet: a banner above its steps asks for it.
  const banner = lot.getByText("ต้องจดหลังรมควัน", { exact: true });
  await expect(banner).toBeVisible();
  await tile(lot, /^รับที่ Chef House/).click();
  await fill(page, [/^น้ำหนักรับจริง/, "200"]);
  await save(page);
  await left(3, "หลังรมควัน", "ส่งกลับ");
  await lot
    .getByRole("button", { name: "จดน้ำหนักหลังรมควัน", exact: true })
    .click();
  await expect(popupTitle(page)).toHaveText("น้ำหนักหลังรมควัน");
  await fill(page, [/^น้ำหนักหลังรมควัน/, "104"], [/^จำนวนกล่องรมควัน/, "18"]);
  await save(page);
  await expect(banner).toHaveCount(0);
  await left(2, "ส่งกลับ");
  await tile(lot, /^ส่งกลับ/).click();
  await fill(page, [/^น้ำหนักส่งกลับ/, "104"]);
  await save(page);
  await left(1);
  await lot.getByRole("button", { name: "+ บันทึก Invoice ค่ารมควัน" }).click();
  await fill(page, [/^ยอดค่ารม/, "24000"], [/^เลข Invoice/, "INV-CH-031"]);
  await save(page);

  await expect(listed(page, SO)).toHaveAttribute("data-tone", "ok");
  await expect(lacks(page, SO)).toHaveCount(0);
  await expect(lot.getByText("จดครบแล้ว", { exact: true })).toBeVisible();
  await expect(lot.locator('[data-tone="warning"]')).toHaveCount(0);
  await expect(fact(lot, "Yield")).toHaveText("52%");
  // Only the PO รมควัน, its round's four notes and its invoice are on it.
  const core = [
    "smokeOrder",
    "dispatch",
    "cmReceive",
    "smoked",
    "return",
    "smokingInvoice",
  ];
  await expect(lot.locator("[data-entry]")).toHaveCount(core.length);
  for (const kind of core)
    await expect(lot.locator(`[data-kind="${kind}"]`)).toHaveCount(1);
  await expect(await openBell(page)).not.toContainText("SO-");
});

test("9 · V2-CAL-13 a part payment to the meat seller takes that much off what is owed", async ({
  page,
}) => {
  await start(page, "seed");
  await signInAs(page, "owner");
  // The meat is the company's: what is owed for it is on Accounting.
  await openPage(page, "Accounting");
  const balances = region(page, "ยอดค้างจ่ายแยกผู้ขาย / ผู้ให้บริการ");
  // Nothing jotted at all: the empty page, with no balance.
  await expect(page.getByText(/^ยังไม่มีรายการ PO เนื้อ/)).toBeVisible();
  await expect(balances).toHaveCount(0);
  const foodiva = balances.getByRole("row", { name: /^Foodiva/ });

  // The bill is the PO เนื้อ's Invoice, a note of its own on the PO.
  await openPage(page, "Lots & Documents");
  await purchase(page, "100", "500");
  await savePo(page);
  await openPo(page, PO);
  await region(page, PO)
    .getByRole("button", { name: "+ บันทึก Invoice เนื้อ" })
    .click();
  await fill(page, [/^เลข Invoice/, "INV-F-0912"], [/^ยอด Invoice/, "50000"]);
  await save(page);
  await openPage(page, "Accounting");
  await expect(foodiva.getByRole("cell")).toHaveText(
    ["Foodiva", "฿50,000.00", "฿0.00", "฿50,000.00"],
    { useInnerText: true },
  );
  await expect(foodiva.getByRole("cell").last()).toHaveAttribute(
    "data-tone",
    "warning",
  );

  // V2-PAY-02: a payment names the seller and the amount, never an Invoice.
  const pay = async (amount: string) => {
    await jot(page, "จ่ายเงิน");
    await fill(
      page,
      [/^หมวด/, "เนื้อ"],
      [/^ยอดค้างชำระ \(บาท\)/, amount],
      [/^ผู้ขาย/, "Foodiva"],
    );
    await expect(form(page).getByLabel(/Invoice/)).toHaveCount(0);
    await save(page);
  };
  await pay("20000");
  await expect(foodiva.getByRole("cell")).toHaveText(
    ["Foodiva", "฿50,000.00", "฿20,000.00", "฿30,000.00"],
    { useInnerText: true },
  );
  await expect(foodiva.getByRole("cell").last()).toHaveAttribute(
    "data-tone",
    "warning",
  );
  // The rest from the PO itself: its 「จ่ายเงิน」 opens the same form with the seller and what
  // is left, and its badge follows what was paid.
  await openPage(page, "Lots & Documents");
  await openPo(page, PO);
  const po = region(page, PO);
  await expect(po).toContainText("จ่ายแล้ว ฿20,000.00 ค้างจ่าย ฿30,000.00");
  await po.getByRole("button", { name: "จ่ายเงิน", exact: true }).click();
  await expect(popupTitle(page)).toHaveText("จ่ายเงิน");
  await expect(form(page).getByLabel(/^หมวด/)).toHaveValue("เนื้อ");
  await expect(form(page).getByLabel(/^ยอดค้างชำระ \(บาท\)/)).toHaveValue(
    "30,000",
  );
  await expect(form(page).getByLabel(/^ผู้ขาย/)).toHaveValue("Foodiva");
  await save(page);
  await expect(po).toContainText("จ่ายเงินแล้ว");
  await expect(
    po.getByRole("button", { name: "จ่ายเงิน", exact: true }),
  ).toHaveCount(0);
  await openPage(page, "Accounting");
  await expect(foodiva.getByRole("cell")).toHaveText(
    ["Foodiva", "฿50,000.00", "฿50,000.00", "จ่ายครบแล้ว"],
    { useInnerText: true },
  );
  await expect(foodiva.getByRole("cell").last()).toHaveAttribute(
    "data-tone",
    "ok",
  );
  // Neither payment is the project's: both are in the log, none on its Finance.
  await openPage(page, "Daily Log");
  await expect(rows(page, "pay")).toHaveCount(2);
  await openPage(page, "Finance", delivery);
  await expect(balances).toContainText("ยังไม่มีใบจากผู้ขาย / ผู้ให้บริการ");
  await expect(rows(page, "pay")).toHaveCount(0);
});

test("PO เนื้อ: เนื้อสไลด์ is what there is to smoke, what slicing lost is its Waste, and the meat waiting stays on the bell until the Owner receives it", async ({
  page,
}) => {
  await start(page, "seed");
  await signInAs(page, "owner");
  await openPage(page, "Lots & Documents");
  // 1100 bought, 900 sliced, 100 waiting for the Owner → 100 lost to the saw.
  await purchase(page, "1100", "500");
  await fill(
    page,
    [/^น้ำหนักเนื้อสไลด์/, "900"],
    [/^น้ำหนักเนื้อรอรับ/, "100"],
  );
  await savePo(page);
  await openPo(page, PO);
  const detail = page.getByRole("main");
  await expect(fact(detail, "เนื้อสไลด์")).toHaveText("900 กก.");
  await expect(fact(detail, "เนื้อรอรับ")).toHaveText(/^100 กก\./);
  await expect(fact(detail, "Waste จากการสไลด์")).toHaveText(
    /^100 กก\.\s*\(9\.09%\)/,
  );
  await expect(
    fact(detail, "เนื้อที่ฝากไว้กับผู้ขาย / ผู้ให้บริการ"),
  ).toHaveText("900 กก.");

  // The meat waiting is on the bell and above the PO until the Owner says it was received.
  await expect(await openBell(page)).toContainText(`เนื้อรอรับ ${PO} 100 กก.`);
  await page.keyboard.press("Escape");
  await detail
    .getByRole("button", { name: "รับเนื้อรอรับแล้ว", exact: true })
    .click();
  await expect(popupTitle(page)).toHaveText("รับเนื้อรอรับ");
  await expect(form(page).getByLabel(/^น้ำหนักเนื้อรอรับที่รับ/)).toHaveValue(
    "100",
  );
  await fill(page, [/^น้ำหนักเนื้อรอรับที่รับ/, "95"]);
  await save(page);
  await expect(toast(page, "จดแล้ว: รับเนื้อรอรับ")).toBeVisible();
  await expect(
    detail.getByRole("button", { name: "รับเนื้อรอรับแล้ว", exact: true }),
  ).toHaveCount(0);
  await expect(detail).toContainText("รับเนื้อรอรับแล้ว 95 กก.");
  await expect(await openBell(page)).not.toContainText(`เนื้อรอรับ ${PO}`);
});

test("PO เนื้อ: a price above 1,000 ฿/kg asks once more; ยกเลิก keeps the form, ยืนยัน saves it", async ({
  page,
}) => {
  await start(page, "seed");
  await signInAs(page, "owner");
  await openPage(page, "Lots & Documents");
  await purchase(page, "100", "1500");
  const submit = form(page).getByRole("button", {
    name: "บันทึก",
    exact: true,
  });
  const check = page.getByRole("alertdialog", {
    name: "ราคา / กก. เกิน 1,000 บาท",
  });
  await submit.click();
  await expect(check).toContainText("1,500");
  await check.getByRole("button", { name: "ยกเลิก" }).click();
  await expect(check).toHaveCount(0);
  await expect(form(page).getByLabel(/^ราคา \/ กก\./)).toHaveValue("1,500");
  await fill(page, [/^ราคา \/ กก\./, "1200"]);
  await submit.click();
  await check.getByRole("button", { name: "ยืนยัน", exact: true }).click();
  await expect(form(page)).toHaveCount(0);
  await expect(toast(page, "จดแล้ว: PO เนื้อ")).toBeVisible();
  await openPo(page, PO);
  await expect(fact(region(page, PO), "มูลค่า")).toHaveText("฿120,000.00");
});
