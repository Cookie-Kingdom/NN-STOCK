import { expect, test, type Page } from "@playwright/test";
import {
  fill,
  form,
  jot,
  openPage,
  popup,
  rows,
  save,
  signInAs,
  start,
  toast,
} from "./helpers";

type StoredEntry = {
  id: string;
  kind: string;
  values: Record<string, string>;
};
type StoredRow = { payload: { entries: StoredEntry[] }; revision: number };

async function readStored(page: Page): Promise<StoredRow> {
  const response = await page.request.get("/api/local-db");
  expect(response.ok()).toBe(true);
  return response.json();
}

test("Persistence: an offline write and failed recovery read keep the draft editable; reconnect and retry persist it once", async ({
  page,
}) => {
  await start(page, "seed");
  await signInAs(page, "saladaeng");
  // A branch's payment, jotted on its สต๊อก through the composer (its sale is a sheet).
  await openPage(page, "สต๊อก");
  const before = await readStored(page);
  expect(before.payload.entries).toEqual([]);
  await jot(page, "ชำระยอดค้าง");
  await fill(
    page,
    [/^ประเภท(?!บิล)/, "ขนส่ง"],
    [/^ยอดจ่าย/, "80"],
    [/^รายละเอียด/, "@offline-retry"],
  );

  let offline = true;
  let writes = 0;
  let failedReads = 0;
  let failedIds: string[] = [];
  let retryIds: string[] = [];
  // Fail both the write and its recovery read: a successful GET would exercise a
  // different path from the offline optimistic rollback.
  await page.route("**/api/local-db", async (route) => {
    const request = route.request();
    if (request.method() === "POST") {
      writes++;
      const body: { delta: { entries: StoredEntry[] } } =
        request.postDataJSON();
      const ids = body.delta.entries.map((entry) => entry.id);
      if (offline) failedIds = ids;
      else retryIds = ids;
    }
    if (offline) {
      if (request.method() === "GET") failedReads++;
      await route.abort("internetdisconnected");
    } else await route.continue();
  });

  const submit = form(page).getByRole("button", {
    name: "บันทึก",
    exact: true,
  });
  await submit.click();
  // The refusal shows in the popup, over its form.
  await expect(popup(page)).toContainText(
    "บันทึกไม่สำเร็จ ยังไม่ได้บันทึกรายการนี้",
  );
  await expect(submit).toBeEnabled();
  await expect(toast(page, /^จดแล้ว:/)).toHaveCount(0);
  expect(writes).toBe(1);
  expect(failedReads).toBeGreaterThanOrEqual(1);
  expect(failedIds).toHaveLength(1);

  // Edit the same draft after failure; retry must rebuild from the rolled-back
  // database, without carrying the failed optimistic entry along with it.
  await expect(form(page).getByLabel(/^รายละเอียด/)).toHaveValue(
    "@offline-retry",
  );
  await fill(page, [/^ยอดจ่าย/, "90"]);
  offline = false;
  expect(await readStored(page)).toEqual(before);
  await save(page);
  await expect(toast(page, /^จดแล้ว: ชำระยอดค้าง/)).toBeVisible();
  expect(writes).toBe(2);
  expect(retryIds).toHaveLength(1);
  expect(retryIds[0]).not.toBe(failedIds[0]);

  await page.reload();
  await openPage(page, "ประวัติรายการ");
  const saved = rows(page, "pay");
  await expect(saved).toHaveCount(1);
  await expect(saved).toHaveAttribute("data-entry", retryIds[0]);
  await expect(saved).toContainText("@offline-retry");
  const stored = await readStored(page);
  expect(stored.revision).toBe(before.revision + 1);
  expect(stored.payload.entries.map((entry) => entry.id)).toEqual(retryIds);
  expect(stored.payload.entries[0]).toMatchObject({
    kind: "pay",
    values: { detail: "@offline-retry", amount: "90" },
  });
  expect(writes).toBe(2);
});

test("Persistence: a committed write with a dropped response is confirmed by recovery load and never retried", async ({
  page,
}) => {
  await start(page, "seed");
  await signInAs(page, "owner");
  await openPage(page, "การเงิน");
  const before = await readStored(page);
  expect(before.payload.entries).toEqual([]);
  await jot(page, "ชำระยอดค้าง");
  await fill(
    page,
    [/^ประเภท(?!บิล)/, "ขนส่ง"],
    [/^ยอดจ่าย/, "123"],
    [/^รายละเอียด/, "committed-response-dropped"],
  );

  let writes = 0;
  let committed = false;
  let sentIds: string[] = [];
  const recoveryIds: string[][] = [];
  await page.route("**/api/local-db", async (route) => {
    if (route.request().method() === "POST") {
      writes++;
      const body: { payload: { entries: StoredEntry[] } } = route
        .request()
        .postDataJSON();
      sentIds = body.payload.entries.map((entry) => entry.id);
      // Execute the real SQLite write, then lose only the response to the browser.
      const response = await route.fetch();
      expect(response.ok()).toBe(true);
      committed = true;
      await route.abort("connectionreset");
    } else if (route.request().method() === "GET" && committed) {
      const response = await route.fetch();
      expect(response.ok()).toBe(true);
      const row: StoredRow = await response.json();
      recoveryIds.push(row.payload.entries.map((entry) => entry.id));
      await route.fulfill({ response });
    } else await route.continue();
  });

  await save(page);
  await expect(toast(page, /^จดแล้ว: ชำระยอดค้าง/)).toBeVisible();
  await expect(
    page.getByRole("alert").filter({
      hasText: /บันทึกไม่สำเร็จ|โหลดข้อมูลไม่สำเร็จ/,
    }),
  ).toHaveCount(0);
  expect(writes).toBe(1);
  expect(sentIds).toHaveLength(1);
  expect(recoveryIds).toContainEqual(sentIds);

  await page.reload();
  await openPage(page, "ประวัติรายการ");
  const saved = rows(page, "pay");
  await expect(saved).toHaveCount(1);
  await expect(saved).toHaveAttribute("data-entry", sentIds[0]);
  await expect(saved).toContainText("committed-response-dropped");
  await expect(saved).toContainText("123.00");
  const stored = await readStored(page);
  expect(stored.revision).toBe(before.revision + 1);
  expect(stored.payload.entries.map((entry) => entry.id)).toEqual(sentIds);
  expect(stored.payload.entries[0]).toMatchObject({
    kind: "pay",
    values: { amount: "123", detail: "committed-response-dropped" },
  });
  expect(writes).toBe(1);
});
