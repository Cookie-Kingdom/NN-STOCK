import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  allRows,
  choices,
  fill,
  form,
  jot,
  jotButtons,
  nav,
  delivery,
  openPage,
  paragon,
  openProjectSettings,
  openRow,
  pageButtons,
  region,
  rows,
  save,
  signInAs,
  start,
} from "./helpers";

/* Spec v2 section 11, items 1–4 and 19: who sees which page, and what each account may jot. */

/** The headings of an account's pages, in menu order: a project's page has the project's name
 *  after its own (`nameOf`, what the menu says). */
const pagesOf = {
  owner: [
    "Overview",
    "Lots & Documents",
    "Stock",
    "Inventory",
    "Daily Log",
    "Accounting",
    "Settings",
    ...[delivery, paragon].flatMap((project) =>
      ["Overview", "Finance", "Stock", "Inventory", "Settings"].map(
        (name) => `${name} · ${project}`,
      ),
    ),
  ],
  saladaeng: ["Sales", "Stock", "Inventory", "Daily Log"],
  minburi: ["Sales", "Stock", "Inventory", "Daily Log"],
};
const nameOf = (heading: string) => heading.split(" · ")[0];
const accounts = Object.keys(pagesOf) as (keyof typeof pagesOf)[];
const h1 = (page: Page) => page.getByRole("heading", { level: 1 });
const optionsOf = (page: Page, label: RegExp) =>
  choices(form(page).getByLabel(label));
/** 「ยืนยันรับ」 on a branch's Inventory: one per transfer sent to it, not yet confirmed. */
const confirmButtons = (page: Page) =>
  page.getByRole("main").getByRole("button", { name: /^ยืนยันรับ / });
const serverCopy = async (page: Page) =>
  (await (await page.request.get("/api/local-db")).json()).payload;

test("1 · V2-ACC-09 Owner has 17 pages, Branch 4, all named in English", async ({
  page,
}) => {
  await start(page, "sample");
  for (const account of accounts) {
    await signInAs(page, account);
    await expect(pageButtons(page)).toHaveText(pagesOf[account].map(nameOf), {
      useInnerText: true,
    });
    // The home page: Overview for the Owner, Stock for a branch.
    await expect(h1(page)).toHaveText(
      account === "owner" ? "Overview" : "Stock",
    );
    for (const [index, heading] of pagesOf[account].entries()) {
      // By its place: the company's pages and the projects' share names.
      await pageButtons(page).nth(index).click();
      await expect(h1(page)).toHaveText(heading);
      await expect(pageButtons(page).nth(index)).toHaveAttribute(
        "aria-current",
        "page",
      );
    }
  }
  await signInAs(page, "owner");
  await openPage(page, "Overview", delivery);
  await expect(page).toHaveURL(/\/owner\/nn-x-delivery\/overview$/);
  // The catalogue lists such as the sales channels are on the shop's Settings, outside every
  // project; the numbers on Nerdnuea x Delivery's Settings (`ProjectSettingsPage`).
  await openPage(page, "Settings");
  await expect(page).toHaveURL(/\/owner\/settings$/);
  await expect(region(page, "ช่องทางขาย")).toBeVisible();
  await expect(region(page, "ตัวเลขสำหรับคำนวณ")).toHaveCount(0);
  await openProjectSettings(page);
  await expect(region(page, "ตัวเลขสำหรับคำนวณ")).toBeVisible();
  await expect(region(page, "ช่องทางขาย")).toHaveCount(0);
  // A page the account does not have is not reachable by its address either.
  await signInAs(page, "minburi");
  for (const tab of ["lots", "finance", "overview", "product", "settings"]) {
    await page.goto(`/branch/${tab}`);
    await expect(page.getByText("This page could not be found")).toBeVisible();
    await expect(nav(page)).toHaveCount(0);
  }
  await page.goto("/owner/nn-x-delivery/finance");
  await expect(page).not.toHaveURL(/\/owner/);
  await expect(h1(page)).not.toContainText("Finance");
});

test("4 · V2-ACC-07 Branch pays in 4 categories and sees nothing of the other branch", async ({
  page,
}) => {
  await start(page, "sample");
  await signInAs(page, "saladaeng");
  // Daily Log is for looking: a branch jots from its Stock and its Inventory, a payment
  // from either (it has no Finance), and its sale and gift boxes from its Sales.
  await openPage(page, "Daily Log");
  await expect(jotButtons(page)).toHaveCount(0);
  await openPage(page, "Sales");
  await expect(jotButtons(page)).toHaveText(["ยอดขาย", "กล่องแจก"]);
  await openPage(page, "Stock");
  await expect(jotButtons(page)).toHaveText(["รับเนื้อเข้าสาขา", "จ่ายเงิน"]);
  await openPage(page, "Inventory");
  await expect(jotButtons(page)).toHaveText(["จ่ายเงิน"]);
  await expect(confirmButtons(page).first()).toBeVisible();
  await jot(page, "จ่ายเงิน");
  await expect(form(page).getByLabel(/^หมวด/)).toHaveAttribute(
    "placeholder",
    "เลือกหมวด",
  );
  expect(await optionsOf(page, /^หมวด/)).toEqual([
    "แพ็กเกจ/วัสดุ",
    "วัตถุดิบ",
    "ขนส่ง",
    "อื่น ๆ",
  ]);
  // A stock category asks what and how many, never which branch: it is the account's own.
  await fill(page, [/^หมวด/, "วัตถุดิบ"]);
  await expect(form(page).getByLabel(/^จำนวน/)).toBeVisible();
  await expect(form(page).getByLabel(/^สาขา/)).toHaveCount(0);
  await fill(
    page,
    [/^หมวด/, "ขนส่ง"],
    [/^ยอดค้างชำระ \(บาท\)/, "80"],
    [/^รายละเอียด/, "วินส่งของทดสอบ"],
  );
  await save(page);
  await openPage(page, "Daily Log");
  await expect(rows(page, "pay").first()).toContainText(
    "ขนส่ง · วินส่งของทดสอบ",
  );
  // Its own log holds its two payments, not the ones the centre made.
  await allRows(page);
  await expect(rows(page, "pay")).toHaveCount(2);

  await signInAs(page, "minburi");
  for (const name of pagesOf.minburi) {
    await openPage(page, name);
    if (name === "Daily Log") await allRows(page);
    await expect(page.locator("[data-entry], td").first()).toBeVisible();
    expect(await page.locator("body").innerText(), name).not.toMatch(
      /ศาลาแดง|วินส่งของทดสอบ|Foodiva|กำไร|P&L|GP/,
    );
  }
  await openPage(page, "Daily Log");
  await expect(rows(page, "pay")).toHaveCount(0);
  // The Owner's transfers to ศาลาแดง wait on ศาลาแดง's Inventory alone.
  await openPage(page, "Inventory");
  await expect(confirmButtons(page)).toHaveCount(0);
  const copy = await serverCopy(page);
  expect(JSON.stringify(copy)).not.toMatch(/ศาลาแดง|วินส่งของทดสอบ/);
  // Of the branches that count raw rice it is told its own alone: here, that it does not.
  expect(copy.config.rawRiceBranches).toBe("[]");
  expect(
    copy.entries.filter(
      (e: { role: string; branch: string }) =>
        e.role === "branch" && e.branch !== "มีนบุรี",
    ),
  ).toEqual([]);

  // The Owner sees it, under the branch that paid.
  await signInAs(page, "owner");
  await openPage(page, "Finance", delivery);
  const paid = rows(page, "pay").filter({ hasText: "วินส่งของทดสอบ" });
  await expect(paid).toContainText("สาขาศาลาแดง");
  await expect(paid).toContainText("−฿80.00");
  // The Owner edits and deletes any note, a branch's included (editBlock, voidBlock).
  await expect(paid.getByRole("button", { name: /^(แก้ไข|ลบ)$/ })).toHaveCount(
    2,
  );
});

/** Presses the Owner in a saved-accounts list: unlike any other account it asks for its
 * password, under the list, its email filled in and fixed. */
async function openOwner(page: Page, list: Locator) {
  await list.getByRole("button", { name: /^Owner/ }).click();
  const password = page.getByLabel("รหัสผ่านของ Owner");
  await expect(password).toBeFocused();
  const step = page.locator("form").filter({ has: password });
  await expect(step.getByLabel("อีเมล")).toHaveValue("owner@local.test");
  await expect(step.getByLabel("อีเมล")).not.toBeEditable();
  await password.fill("local-test");
  await step.getByRole("button", { name: "เข้าสู่ระบบ", exact: true }).click();
}

test("V2-ACC sign in the Owner, add a branch through เพิ่มบัญชี, switch to it with no password and back to the Owner with its password", async ({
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
  await expect(h1(page)).toHaveText("Stock");

  // Back to the Owner asks for its password; to the branch, never.
  await openPanel();
  await openOwner(page, panel);
  await expect(page).toHaveURL(/\/owner/);
  await expect(h1(page)).toHaveText("Overview");
  await expect(page.getByLabel("รหัสผ่าน")).toHaveCount(0);
  await openPanel();
  await panel.getByRole("button", { name: /^สาขาศาลาแดง/ }).click();
  await expect(page).toHaveURL(/\/branch/);
  await expect(h1(page)).toHaveText("Stock");
  await expect(page.getByLabel("รหัสผ่าน")).toHaveCount(0);
  await openPanel();
  await expect(panel.locator('[aria-current="true"]')).toContainText(
    "สาขาศาลาแดง",
  );
  await page.keyboard.press("Escape");

  // Signing out forgets that account alone: the Owner is still listed, behind its password.
  await page.getByRole("button", { name: "ออกจากระบบ" }).click();
  await page.getByRole("alertdialog").getByRole("button").last().click();
  await expect(
    page.getByRole("heading", { name: "เข้าสู่ระบบ" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: /^สาขาศาลาแดง/ })).toHaveCount(
    0,
  );
  await openOwner(page, page.getByRole("list"));
  await expect(h1(page)).toHaveText("Overview");
});

test("V2-ACC a delayed Owner load cannot replace the branch cache after switching back", async ({
  page,
}) => {
  await start(page, "sample");
  await signInAs(page, "owner");
  const panel = region(page, "สลับบัญชี");
  const switchTo = async (name: string) => {
    await page.getByRole("button", { name: "สลับบัญชี", exact: true }).click();
    if (name === "Owner") await openOwner(page, panel);
    else
      await panel.getByRole("button", { name: new RegExp(`^${name}`) }).click();
  };
  await page.getByRole("button", { name: "สลับบัญชี", exact: true }).click();
  await panel.getByRole("button", { name: "เพิ่มบัญชี" }).click();
  await page.getByLabel("อีเมล").fill("saladaeng@local.test");
  await page.getByLabel("รหัสผ่าน").fill("local-test");
  await page.getByRole("button", { name: "เข้าสู่ระบบ", exact: true }).click();
  await expect(h1(page)).toHaveText("Stock");
  await openPage(page, "Daily Log");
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
    await openPage(page, "Daily Log");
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
    await expect(pageButtons(page)).toHaveText(pagesOf.saladaeng);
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
  // 「ยืนยันรับ」 alone is back since the central warehouse: a branch confirms a transfer sent
  // to it (`transferReceive`). The retired accepts stay out.
  const retired =
    /ปิดวัน|ปิดยอด|ปลดล็อก|ล็อก|ปิด Lot|ยืนยันรับ PO|ยืนยันรับที่|ยืนยันรับวัสดุ|ยืนยันปิด|ตรวจยอด|จับคู่|อนุมัติ/;
  for (const account of accounts) {
    await signInAs(page, account);
    for (const [index, name] of pagesOf[account].entries()) {
      await pageButtons(page).nth(index).click();
      await expect(h1(page)).toHaveText(name);
      const where = `${account} ${name}`;
      const clean = async () =>
        expect(await page.locator("body").innerText(), where).not.toMatch(
          retired,
        );
      await clean();
      // Every Lot and every PO เนื้อ (each on its own tab), with its tiles and notes, then its
      // documents.
      for (const group of name === "Lots & Documents"
        ? ["PO เนื้อ", "PO รมควัน"]
        : []) {
        await show(page, group);
        await clean();
        const lots = page.locator("[data-lot]").filter({ visible: true });
        expect(await lots.count(), group).toBeGreaterThan(0);
        for (let i = 0; i < (await lots.count()); i++) {
          await lots.nth(i).click();
          await clean();
          await page
            .getByRole("main")
            .getByRole("radio", { name: "เอกสาร", exact: true })
            .click();
          await clean();
          await page.getByRole("button", { name: "เปลี่ยน PO" }).click();
        }
      }
      if (nameOf(name) === "Settings") continue;
      // An open note offers 「แก้ไข」 and 「ลบ」 only, to the Owner too.
      if (name === "Daily Log") {
        const branchNote = page
          .locator(
            '[data-entry]:is([data-kind="sale"], [data-kind="receive"], [data-kind="influencerBox"], [data-kind="daily"])',
          )
          .first();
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
