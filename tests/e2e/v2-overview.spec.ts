import { expect, test, type Page } from "@playwright/test";
import {
  bangkokDate,
  fill,
  jot,
  jotButtons,
  openPage,
  popupTitle,
  region,
  save,
  signInAs,
  start,
} from "./helpers";

/* The shop's Overview and the project's own Overview (a page of its own). The project's revenue
 * is the sales receipts (รับเงินค่าขาย), already after the channels' GP; the shop's dashboard
 * (decision 005) reads its sales from the branches' sale notes after GP, and its net profit
 * from the receipts less the expenses. */

const today = bangkokDate();
const thai = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("th-TH", {
    ...options,
    timeZone: "UTC",
  });
const monthName = thai(today, { month: "long", year: "numeric" });
const yearName = `ปี ${+today.slice(0, 4) + 543}`;

/** The cash-in card of the project's Overview (「สรุปเงิน」). */
const received = (page: Page) =>
  region(page, "สรุปเงิน")
    .locator("div")
    .filter({ has: page.locator("small", { hasText: /^เงินเข้า$/ }) })
    .locator("strong");
/** A headline figure of the shop's Overview (「ตัวเลขหลัก」), by its label. */
const headline = (page: Page, label: string) =>
  region(page, "ตัวเลขหลัก")
    .getByLabel(label, { exact: true })
    .locator("strong");

/** Finance: LINE MAN's sales receipt, the project's, dated today, from its 「รับเงิน」. */
async function receipt(page: Page, amount: string) {
  await openPage(page, "การเงิน");
  await page.getByRole("button", { name: "รับเงิน LINE MAN" }).click();
  await fill(page, [/^รายการ/, "อื่นๆ"], [/^ยอดรับ/, amount]);
  await save(page);
}

/** A branch jots a sale of 10 boxes, `amount` of it on LINE MAN. */
async function sale(
  page: Page,
  branch: "saladaeng" | "minburi",
  amount: string,
) {
  await signInAs(page, branch);
  await openPage(page, "ยอดขาย");
  await jot(page, "ยอดขาย");
  await fill(page, [/^กล่องมาตรฐาน/, "10"], [/^ยอดขาย LINE MAN/, amount]);
  await save(page);
}

// Skipped (Phase 2): the shop and project ภาพรวม follow the mockup: the 「ตัวเลขหลัก」,
// the monthly cash P&L and 「ยอดขายแยกช่องทางขาย」 it reads are gone.
test.skip("Overview: the shop's sales are the branches' after GP and its profit the receipts; the project's revenue is the receipts, by month and year, by channel", async ({
  page,
}) => {
  await start(page, "seed");
  await signInAs(page, "owner");
  const shop = region(page, "ยอดขาย");
  const channels = region(page, "รายได้ตามช่องทาง");
  const revenue = region(page, "รายได้รวม");
  await expect(headline(page, "ยอดขาย")).toHaveText("฿0.00");
  await expect(headline(page, "กำไรสุทธิ")).toHaveText("฿0.00");
  await expect(channels).toContainText("ยังไม่มียอดขายในช่วงนี้");
  // Nothing is jotted before this month: there is no month to step back to, nor one ahead.
  for (const name of ["เดือนก่อนหน้า", "เดือนถัดไป"])
    await expect(page.getByRole("button", { name })).toBeDisabled();
  // One project's detail is not on the shop's page: no P&L, no channels, no figure cards.
  const detail = [
    "กำไรขาดทุนตามเงินรับจ่าย รายเดือน",
    "ยอดขายแยกช่องทางขาย",
    "ตัวเลขของเดือน",
    "สรุปเงิน",
  ];
  for (const name of detail) await expect(region(page, name)).toHaveCount(0);

  await openPage(page, "ภาพรวม", true);
  await expect(received(page)).toHaveText("฿0.00");
  const figures = region(page, "ตัวเลขของเดือน");
  await expect(figures).toContainText("เฉลี่ยกล่องละ — · ขายเฉลี่ยวันละ ฿0.00");
  const pl = region(page, "กำไรขาดทุนตามเงินรับจ่าย รายเดือน");
  /** A P&L line's cells after its name: the period, its share of the revenue, the one before. */
  const line = (name: RegExp, table = pl) =>
    table.getByRole("row", { name }).locator("td:not(:first-child)");
  await expect(line(/^ยอดขาย/)).toHaveText(["—", "—", "—"]);
  await expect(line(/^กำไรจากการดำเนินงาน/)).toHaveText(["—", "—", "—"]);

  // A branch's sale is the shop's sales after GP at once; it is no money until LINE MAN pays.
  await sale(page, "saladaeng", "3500");
  await signInAs(page, "owner");
  await expect(headline(page, "ยอดขาย")).toHaveText("฿3,150.00");
  await expect(headline(page, "กำไรสุทธิ")).toHaveText("฿0.00");
  const lineMan = channels
    .getByRole("row", { name: /^LINE MAN/ })
    .getByRole("cell");
  await expect(lineMan.nth(1)).toHaveText("฿3,500.00");
  await expect(lineMan.nth(3)).toHaveText("฿3,150.00");
  await expect(lineMan.nth(4)).toHaveText("ค้างรับ ฿3,150.00");
  await openPage(page, "ภาพรวม", true);
  await expect(received(page)).toHaveText("฿0.00");

  // LINE MAN pays the ฿3,500.00 less its 10% GP.
  await receipt(page, "3150");
  await openPage(page, "ภาพรวม");
  await expect(headline(page, "ยอดขาย")).toHaveText("฿3,150.00");
  await expect(headline(page, "กำไรสุทธิ")).toHaveText("฿3,150.00");
  await expect(lineMan.nth(4)).toHaveText("รับครบ");
  await expect(
    page.getByRole("status").filter({ hasText: monthName }),
  ).toBeVisible();
  // The table under the chart is by month: this month's row holds today's sale.
  const todayRow = {
    name: thai(today, { month: "long", year: "numeric" }),
  };
  await shop.getByText("ดูเป็นตาราง").click();
  await expect(shop.getByRole("row", todayRow)).toContainText("฿3,150.00");
  // The arrow keys read a bar: the last day reached first.
  await shop.getByRole("group", { name: /^กราฟแท่ง/ }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(shop.getByRole("status")).toContainText("฿3,150.00");
  for (const name of detail) await expect(region(page, name)).toHaveCount(0);
  // The year: the same sale and the same receipt.
  await page.getByRole("radio", { name: "ปี", exact: true }).click();
  await expect(
    page.getByRole("status").filter({ hasText: yearName }),
  ).toBeVisible();
  await expect(headline(page, "ยอดขาย")).toHaveText("฿3,150.00");
  await expect(headline(page, "กำไรสุทธิ")).toHaveText("฿3,150.00");
  await expect(region(page, "กำไรขาดทุนตามเงินรับจ่าย รายปี")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "ปีถัดไป" })).toBeDisabled();

  // The project's own Overview: the same ฿3,150. It opens on the month.
  await openPage(page, "ภาพรวม", true);
  await expect(page).toHaveURL(/\/owner\/delivery\/overview$/);
  await expect(revenue.getByRole("heading")).toHaveCount(0);
  await expect(received(page)).toHaveText("฿3,150.00");
  await revenue.getByText("ดูเป็นตาราง").click();
  await expect(revenue.getByRole("row", todayRow)).toContainText("฿3,150.00");
  await expect(region(page, "ตัวเลขหลัก")).toHaveCount(0);
  // The receipt is already after GP: no GP is taken off it again, nor printed.
  await expect(figures).toContainText("กำไรจากการดำเนินงาน฿3,150.00");
  await expect(figures).not.toContainText("GP ฿");
  await expect(figures).toContainText("10 กล่อง");
  // ฿3,150.00 over its 10 boxes, and over the days of the month gone by.
  const perDay = (3150 / +today.slice(8)).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  await expect(figures).toContainText(
    `เฉลี่ยกล่องละ ฿315.00 · ขายเฉลี่ยวันละ ฿${perDay}`,
  );
  await expect(pl).toContainText(
    "ยอดตามเดือนที่จ่ายเงิน เป็นตัวเลขประมาณสำหรับบริหาร ไม่ใช่งบสำหรับยื่นภาษี",
  );
  await expect(line(/^ยอดขาย/)).toHaveText(["฿3,150.00", "100%", "—"]);
  await expect(pl.getByRole("row", { name: /^GP / })).toHaveCount(0);
  await expect(line(/^กำไรจากการดำเนินงาน/)).toHaveText([
    "฿3,150.00",
    "100%",
    "—",
  ]);
  // The channel card sums the receipts by channel.
  const byChannel = region(page, "ยอดขายแยกช่องทางขาย");
  await expect(byChannel).toContainText("ยอดรับเงินค่าขาย ช่องทางหัก GP แล้ว");
  await expect(byChannel).toContainText(/LINE MAN\s*฿3,150.00 100%/);
  await expect(byChannel).toContainText("หัก GP 10% แล้ว");
  await expect(region(page, "จากรายได้ถึงกำไร")).not.toContainText(
    "หัก GP ช่องทางขาย",
  );

  // The year: the same receipt, and the P&L of the year.
  await page.getByRole("radio", { name: "ปี", exact: true }).click();
  await expect(
    page.getByRole("status").filter({ hasText: yearName }),
  ).toBeVisible();
  await expect(received(page)).toHaveText("฿3,150.00");
  await expect(region(page, "ตัวเลขของปี")).toContainText("฿3,150.00");
  const yearPl = region(page, "กำไรขาดทุนตามเงินรับจ่าย รายปี");
  await expect(yearPl).toContainText(
    "ยอดตามปีที่จ่ายเงิน เป็นตัวเลขประมาณสำหรับบริหาร ไม่ใช่งบสำหรับยื่นภาษี",
  );
  await expect(line(/^กำไรจากการดำเนินงาน/, yearPl)).toHaveText([
    "฿3,150.00",
    "100%",
    "—",
  ]);
  await expect(page.getByRole("button", { name: "ปีถัดไป" })).toBeDisabled();
});

// Skipped (Phase 2): the same: the ภาพรวม figures it reads are gone (mockup).
test.skip("Overview: the branches' share is what they jotted, after GP on the shop's and before it on the project's, and the company's other income is the shop's alone", async ({
  page,
}) => {
  await start(page, "seed");
  // ศาลาแดง sells ฿3,000.00, มีนบุรี ฿1,000.00, all on LINE MAN (10% GP).
  await sale(page, "saladaeng", "3000");
  await sale(page, "minburi", "1000");
  // LINE MAN pays ฿3,600.00; ฿900.00 paid out: the profit is ฿2,700.00, three quarters of it.
  await signInAs(page, "owner");
  await receipt(page, "3600");
  await jot(page, "ชำระยอดค้าง");
  await fill(page, [/^ประเภท(?!บิล)/, "ขนส่ง"], [/^ยอดจ่าย/, "900"]);
  await save(page);

  const shopBranches = region(page, "ยอดขายตามจุดขาย");
  const byBranch = region(page, "ยอดขายแยกสาขา");
  const shopProfit = headline(page, "กำไรสุทธิ");
  const figures = region(page, "ตัวเลขของเดือน");
  const line = (name: RegExp) =>
    region(page, "กำไรขาดทุนตามเงินรับจ่าย รายเดือน")
      .getByRole("row", { name })
      .locator("td:not(:first-child)");
  /** The shop's page holds nothing of one project's detail. */
  const shopOnly = async () => {
    for (const name of [
      "ตัวเลขของเดือน",
      "กำไรขาดทุนตามเงินรับจ่าย รายเดือน",
      "ยอดขายแยกช่องทางขาย",
      "ยอดขายแยกสาขา",
    ])
      await expect(region(page, name)).toHaveCount(0);
  };

  // The shop's Overview: the profit is the receipt less the payment; the branches are their
  // sales after GP.
  await openPage(page, "ภาพรวม");
  await expect(headline(page, "ยอดขาย")).toHaveText("฿3,600.00");
  await expect(shopProfit).toHaveText("฿2,700.00");
  await expect(shopBranches).toContainText(/ศาลาแดง\s*฿2,700.00 75%/);
  await expect(shopBranches).toContainText(/มีนบุรี\s*฿900.00 25%/);
  await expect(region(page, "รายได้อื่นแยกรายการ")).toHaveCount(0);
  await shopOnly();

  // The project's own Overview: the same revenue; the branches before the GP.
  await openPage(page, "ภาพรวม", true);
  await expect(received(page)).toHaveText("฿3,600.00");
  await expect(figures.locator("div > small:first-child")).toHaveText([
    "กำไรจากการดำเนินงาน",
    "กล่องที่ขาย",
    "กล่องแจกเดือนนี้",
  ]);
  await expect(figures).toContainText("20 กล่อง");
  await expect(line(/^กำไรจากการดำเนินงาน/)).toHaveText([
    "฿2,700.00",
    "75%",
    "—",
  ]);
  await expect(byBranch).toContainText("ตามที่สาขาจด");
  await expect(byBranch).not.toContainText("หลังหัก GP");
  await expect(byBranch).toContainText(/ศาลาแดง\s*฿3,000.00 75%/);
  await expect(byBranch).toContainText(/มีนบุรี\s*฿1,000.00 25%/);

  // ฿600.00 of other income that is the company's, not the project's: Accounting's.
  await openPage(page, "บัญชี");
  await jotButtons(page)
    .filter({ hasText: /^บันทึกรายรับ$/ })
    .click();
  await expect(popupTitle(page)).toHaveText("รายรับ");
  await fill(
    page,
    [/^ประเภท/, "อื่นๆ"],
    [/^รายการ/, "อื่นๆ"],
    [/^ยอดรับ/, "600"],
    [/^รายรับของ/, "บริษัท"],
  );
  await save(page);

  // The shop's Overview: its profit takes the ฿600.00 in; the branches are the sales alone.
  await openPage(page, "ภาพรวม");
  await expect(shopProfit).toHaveText("฿3,300.00");
  await expect(headline(page, "ยอดขาย")).toHaveText("฿3,600.00");
  await expect(shopBranches).toContainText(/ศาลาแดง\s*฿2,700.00 75%/);
  await expect(region(page, "รายได้อื่นแยกรายการ")).toContainText(
    /อื่นๆ\s*฿600.00 100%/,
  );
  await shopOnly();

  // The project's has none of it.
  await openPage(page, "ภาพรวม", true);
  await expect(received(page)).toHaveText("฿3,600.00");
  await expect(line(/^กำไรจากการดำเนินงาน/)).toHaveText([
    "฿2,700.00",
    "75%",
    "—",
  ]);
  await expect(region(page, "รายได้อื่นแยกรายการ")).toHaveCount(0);
});
