import { expect, test, type Page } from "@playwright/test";
import {
  allRows,
  choices,
  fill,
  form,
  jot,
  jotButtons,
  nav,
  openPage,
  openRow,
  pageButtons,
  region,
  rows,
  save,
  signInAs,
  start,
  unfold,
} from "./helpers";

/* Spec v2 section 11, items 1–4 and 19: who sees which page, and what each account may jot. */

const pagesOf = {
  owner: [
    "ภาพรวม",
    // งานประจำวัน.
    "คลังสินค้า",
    "ล็อตรมควัน",
    "เมนูและสูตร",
    "พนักงาน",
    "ประวัติรายการ",
    // การเงิน.
    "บัญชี",
    "วิเคราะห์ต้นทุน",
    "เงินลงทุน",
    "จุดคุ้มทุนและคืนทุน",
    // ระบบ: Maintenance shows on local dev (`devTools`), where e2e runs.
    "ตั้งค่า",
    "Maintenance",
    // The sample's projects: เนิร์ดเนื้อ Delivery, Nerdnuea x Paragon, Nerdnuea x Central World.
    ...[1, 2, 3].flatMap(() => [
      "ภาพรวม",
      "ยอดขาย",
      "สต๊อก",
      "ประวัติรายการ",
      "การเงิน",
    ]),
  ],
  saladaeng: ["ยอดขาย", "สต๊อก", "ประวัติรายการ"],
  minburi: ["ยอดขาย", "สต๊อก", "ประวัติรายการ"],
} as const;
const accounts = Object.keys(pagesOf) as (keyof typeof pagesOf)[];
const h1 = (page: Page) => page.getByRole("heading", { level: 1 });
const optionsOf = (page: Page, label: RegExp) =>
  choices(form(page).getByLabel(label));
/** The old 「ยืนยันรับ …」 of a transfer stays out: a branch receives a transfer with
 *  「รับของ」 on its Stock page's 「รอรับของ」 (T10, 2026-12-12). */
const confirmButtons = (page: Page) =>
  page.getByRole("main").getByRole("button", { name: /^ยืนยันรับ / });
const serverCopy = async (page: Page) =>
  (await (await page.request.get("/api/local-db")).json()).payload;

test("1 · V2-ACC-09 Owner has 27 pages, Branch 3, all named in Thai", async ({
  page,
}) => {
  await start(page, "sample");
  for (const account of accounts) {
    await signInAs(page, account);
    await unfold(page);
    await expect(pageButtons(page)).toHaveText([...pagesOf[account]]);
    // The home page: ภาพรวม for the Owner, ยอดขาย for a branch.
    await expect(h1(page)).toHaveText(
      account === "owner" ? "ภาพรวม" : "ยอดขาย",
    );
    for (const [index, name] of pagesOf[account].entries()) {
      // By its place: the shop's and each project's pages share names.
      await pageButtons(page).nth(index).click();
      await expect(h1(page)).toHaveText(name);
      await expect(pageButtons(page).nth(index)).toHaveAttribute(
        "aria-current",
        "page",
      );
    }
  }
  await signInAs(page, "owner");
  // เนิร์ดเนื้อ Delivery's ภาพรวม: the second of three.
  await unfold(page);
  await nav(page)
    .getByRole("button", { name: "ภาพรวม", exact: true })
    .nth(1)
    .click();
  await expect(page).toHaveURL(/\/owner\/delivery\/overview$/);
  // The numbers are on Settings, outside every project.
  await openPage(page, "ตั้งค่า");
  await expect(page).toHaveURL(/\/owner\/settings$/);
  await expect(
    region(page, "น้ำหนัก ค่าขนส่ง และค่ารมใช้คำนวณต้นทุน"),
  ).toBeVisible();
  await expect(region(page, "ช่องทางขาย")).toBeVisible();
  // A page the account does not have is not reachable by its address either.
  await signInAs(page, "minburi");
  for (const tab of ["lots", "finance", "overview", "product", "settings"]) {
    await page.goto(`/branch/${tab}`);
    await expect(page.getByText("This page could not be found")).toBeVisible();
    await expect(nav(page)).toHaveCount(0);
  }
  await page.goto("/owner/finance");
  await expect(page).not.toHaveURL(/\/owner/);
  await expect(h1(page)).not.toHaveText("การเงิน");
});

test("4 · V2-ACC-07 Branch pays in 4 categories and sees nothing of the other branch", async ({
  page,
}) => {
  await start(page, "sample");
  await signInAs(page, "saladaeng");
  // Daily Log is for looking: a branch jots from its Stock, a payment there too (it has no
  // Finance), and its sale and gift boxes from its Sales.
  await openPage(page, "ประวัติรายการ");
  await expect(jotButtons(page)).toHaveCount(0);
  await openPage(page, "ยอดขาย");
  await expect(jotButtons(page)).toHaveText(["ยอดขาย"]);
  await openPage(page, "สต๊อก");
  await expect(jotButtons(page)).toHaveText([
    "รับเนื้อเข้าสาขา",
    "ชำระยอดค้าง",
    "ลงวันทำงาน",
  ]);
  await expect(confirmButtons(page)).toHaveCount(0);
  await jot(page, "ชำระยอดค้าง");
  // Its ประเภท, not its ประเภทบิล.
  const category = /^ประเภท(?!บิล)/;
  await expect(form(page).getByLabel(category)).toHaveAttribute(
    "placeholder",
    "เลือกประเภท",
  );
  expect(await optionsOf(page, category)).toEqual([
    "แพ็กเกจ/วัสดุ",
    "วัตถุดิบ",
    "ขนส่ง",
    "อื่น ๆ",
  ]);
  // A stock category asks what and how many, never which branch: it is the account's own.
  await fill(page, [category, "วัตถุดิบ"]);
  await expect(form(page).getByLabel(/^จำนวน/)).toBeVisible();
  await expect(form(page).getByLabel(/^สาขา/)).toHaveCount(0);
  await fill(
    page,
    [category, "ขนส่ง"],
    [/^ยอดจ่าย/, "80"],
    [/^รายละเอียด/, "วินส่งของทดสอบ"],
  );
  await save(page);
  await openPage(page, "ประวัติรายการ");
  await expect(rows(page, "pay").first()).toContainText(
    "ขนส่ง · วินส่งของทดสอบ",
  );
  // Its own log holds its two payments, not the ones the centre made.
  await allRows(page);
  await expect(rows(page, "pay")).toHaveCount(2);

  await signInAs(page, "minburi");
  for (const name of pagesOf.minburi) {
    await openPage(page, name);
    if (name === "ประวัติรายการ") await allRows(page);
    await expect(page.locator("[data-entry], td").first()).toBeVisible();
    expect(await page.locator("body").innerText(), name).not.toMatch(
      // The sale sheet shows each channel's GP (Phase 2 mockup): GP is no secret to a branch.
      /ศาลาแดง|วินส่งของทดสอบ|Foodiva|กำไร|P&L/,
    );
  }
  await openPage(page, "ประวัติรายการ");
  await expect(rows(page, "pay")).toHaveCount(0);
  // Nothing waits on its Stock either.
  await openPage(page, "สต๊อก");
  await expect(confirmButtons(page)).toHaveCount(0);
  const copy = await serverCopy(page);
  // Its notes only: `config.projects` names every point of its project (scope_config, Phase 2).
  expect(JSON.stringify(copy.entries)).not.toMatch(/ศาลาแดง|วินส่งของทดสอบ/);
  // Of the branches that count raw rice it is told its own alone: here, that it does not.
  expect(copy.config.rawRiceBranches).toBe("[]");
  expect(
    copy.entries.filter(
      (e: { role: string; branch: string }) =>
        e.role === "branch" && e.branch !== "มีนบุรี",
    ),
  ).toEqual([]);

  // The Owner sees it, under the branch that paid (Phase 2: the log, as project การเงิน
  // lists no notes).
  await signInAs(page, "owner");
  await openPage(page, "ประวัติรายการ");
  const paid = rows(page, "pay").filter({ hasText: "วินส่งของทดสอบ" });
  await expect(paid).toContainText("สาขาศาลาแดง");
  await expect(paid).toContainText("฿80.00");
  // The Owner edits and deletes any note, a branch's included (editBlock, voidBlock).
  await expect(
    (await openRow(paid)).getByRole("button", { name: /^(แก้ไข|ลบ)$/ }),
  ).toHaveCount(2);
});

test("V2-ACC sign in the Owner, add a branch through เพิ่มบัญชี, and switch between them with no password", async ({
  page,
}) => {
  await start(page, "seed");
  await signInAs(page, "owner");
  const panel = region(page, "สลับบัญชี");
  const openPanel = () =>
    page.getByRole("button", { name: "สลับบัญชี", exact: true }).click();
  await openPanel();
  await expect(panel.locator('[aria-current="true"]')).toContainText("Owner");
  await panel.getByRole("button", { name: "เพิ่มบัญชี" }).click();
  // `/?add` stays on the sign-in page over the open account, which is listed as saved.
  await expect(page).toHaveURL(/\/\?add$/);
  await expect(
    page.getByRole("heading", { name: "เข้าสู่ระบบ" }),
  ).toBeVisible();
  await expect(page.getByText("บัญชีที่บันทึกไว้")).toBeVisible();
  await page.getByLabel("อีเมล").fill("saladaeng@local.test");
  await page.getByLabel("รหัสผ่าน").fill("local-test");
  await page.getByRole("button", { name: "เข้าสู่ระบบ", exact: true }).click();
  await expect(page).toHaveURL(/\/branch/);
  await expect(h1(page)).toHaveText("ยอดขาย");

  // Back and forth, never asked for a password.
  for (const [name, path, home] of [
    ["Owner", /\/owner/, "ภาพรวม"],
    ["สาขาศาลาแดง", /\/branch/, "ยอดขาย"],
  ] as const) {
    await openPanel();
    await panel.getByRole("button", { name: new RegExp(`^${name}`) }).click();
    await expect(page).toHaveURL(path);
    await expect(h1(page)).toHaveText(home);
    await expect(page.getByLabel("รหัสผ่าน")).toHaveCount(0);
  }
  await openPanel();
  await expect(panel.locator('[aria-current="true"]')).toContainText(
    "สาขาศาลาแดง",
  );
  await page.keyboard.press("Escape");

  // Signing out forgets that account alone: the Owner is still one press away.
  await page.getByRole("button", { name: "ออกจากระบบ" }).click();
  await page.getByRole("alertdialog").getByRole("button").last().click();
  await expect(
    page.getByRole("heading", { name: "เข้าสู่ระบบ" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: /^สาขาศาลาแดง/ })).toHaveCount(
    0,
  );
  await page.getByRole("button", { name: /^Owner/ }).click();
  await expect(h1(page)).toHaveText("ภาพรวม");
});

test("V2-ACC a delayed Owner load cannot replace the branch cache after switching back", async ({
  page,
}) => {
  await start(page, "sample");
  await signInAs(page, "owner");
  const panel = region(page, "สลับบัญชี");
  const switchTo = async (name: string) => {
    await page.getByRole("button", { name: "สลับบัญชี", exact: true }).click();
    await panel.getByRole("button", { name: new RegExp(`^${name}`) }).click();
  };
  await page.getByRole("button", { name: "สลับบัญชี", exact: true }).click();
  await panel.getByRole("button", { name: "เพิ่มบัญชี" }).click();
  await page.getByLabel("อีเมล").fill("saladaeng@local.test");
  await page.getByLabel("รหัสผ่าน").fill("local-test");
  await page.getByRole("button", { name: "เข้าสู่ระบบ", exact: true }).click();
  await expect(h1(page)).toHaveText("ยอดขาย");
  await openPage(page, "ประวัติรายการ");
  await allRows(page);
  const entries = page.locator("tr[data-entry]");
  await expect(entries.first()).toBeVisible();
  const branchIds = await entries.evaluateAll((list) =>
    list.map((row) => row.getAttribute("data-entry")),
  );

  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let captured!: () => void;
  const ownerRead = new Promise<void>((resolve) => {
    captured = resolve;
  });
  await page.route("**/api/local-db", async (route) => {
    if (
      route.request().method() !== "GET" ||
      !route.request().headers().cookie?.includes("local-account=owner")
    ) {
      await route.continue();
      return;
    }
    const response = await route.fetch();
    expect(response.ok()).toBe(true);
    const copy = await response.json();
    expect(
      copy.payload.entries.some(
        (entry: { branch: string }) => entry.branch === "มีนบุรี",
      ),
    ).toBe(true);
    captured();
    await held;
    await route.fulfill({ response });
  });
  try {
    await switchTo("Owner");
    await ownerRead;
    await expect(page.locator('main [aria-busy="true"]')).toBeVisible();
    await switchTo("สาขาศาลาแดง");
    await openPage(page, "ประวัติรายการ");
    await allRows(page);
    await expect(entries).toHaveCount(branchIds.length);
    const completed = page.waitForResponse(
      (response) =>
        response.url().endsWith("/api/local-db") &&
        response.request().headers().cookie?.includes("local-account=owner") ===
          true,
    );
    release();
    await (await completed).finished();
    // Flush fetch continuations and React's render before checking the cache's consumers.
    await page.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
    await expect
      .poll(() =>
        entries.evaluateAll((list) =>
          list.map((row) => row.getAttribute("data-entry")),
        ),
      )
      .toEqual(branchIds);
    await expect(page.getByRole("main")).not.toContainText("มีนบุรี");
    await expect(pageButtons(page)).toHaveText([...pagesOf.saladaeng]);
  } finally {
    release();
    await page.unrouteAll({ behavior: "wait" });
  }
});

/** Shows one group of the Lots list: its tab over the list. */
const show = (page: Page, group: string) =>
  page.getByRole("radio", { name: new RegExp(`^${group}`) }).click();

test("19 · V2-LOT-05 V2-PG-02 no close-day, unlock-day, close-Lot, accept-PO or review-invoice control on any page", async ({
  page,
}) => {
  await start(page, "sample");
  // The retired accepts stay out (a transfer is received with 「รับของ」 since 2026-12-12, T10,
  // not an old 「ยืนยันรับ…」). Feasibility's hint 「ตรวจยอดขาย…」 (handoff UX-19, decided
  // 2026-12-12) asks the Owner to check the sales figures: it is no review control.
  const retired =
    /ปิดวัน|ปิดยอด|ปลดล็อก|ล็อก|ปิด Lot|ยืนยันรับ PO|ยืนยันรับที่|ยืนยันรับวัสดุ|ยืนยันปิด|ตรวจยอด(?!ขาย)|จับคู่|อนุมัติ/;
  for (const account of accounts) {
    await signInAs(page, account);
    await unfold(page);
    for (const [index, name] of pagesOf[account].entries()) {
      // By its place: the shop's and each project's pages share names.
      await pageButtons(page).nth(index).click();
      await expect(h1(page)).toHaveText(name);
      const where = `${account} ${name}`;
      // Every Lot and every PO เนื้อ (each on its own tab), with its tiles, documents and notes.
      for (const group of name === "ล็อตรมควัน"
        ? [undefined, "PO เนื้อ"]
        : [undefined]) {
        if (group) await show(page, group);
        const lots =
          name === "ล็อตรมควัน" ? await page.locator("[data-lot]").all() : [];
        for (const lot of [undefined, ...lots]) {
          await lot?.click();
          expect(await page.locator("body").innerText(), where).not.toMatch(
            retired,
          );
        }
      }
      // Settings, and a page not built yet, offer no note.
      if (
        name === "ตั้งค่า" ||
        (await page.getByRole("heading", { name: "Under Maintenance" }).count())
      )
        continue;
      // An open note offers 「แก้ไข」 and 「ลบ」 only, to the Owner too (a project with no
      // branch note yet, Paragon in the sample, has none to open).
      if (name === "ประวัติรายการ") {
        const branchNote = page
          .locator(
            '[data-entry]:is([data-kind="sale"], [data-kind="receive"], [data-kind="influencerBox"], [data-kind="transferReceive"], [data-kind="daily"], [data-kind="stockCount"], [data-kind="workDay"])',
          )
          .first();
        if (await branchNote.count())
          await expect(
            (await openRow(branchNote)).getByRole("button"),
          ).toHaveText(["แก้ไข", "ลบ"]);
        await expect(jotButtons(page)).toHaveCount(0);
      }
      // The page's buttons are the v2 kinds, and nothing that closes, locks or confirms.
      expect(
        (await jotButtons(page).allInnerTexts()).join(" "),
        where,
      ).not.toMatch(retired);
    }
  }
});
