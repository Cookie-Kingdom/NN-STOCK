import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { ProjectOverviewPage } from "../../src/components/organisms/owner/ProjectOverviewPage";
import type { Workspace } from "../../src/components/organisms/workspace/useWorkspace";
import { giftBoxes, monthPl, mutate, seed } from "../../src/lib/store";
import { sampleData } from "../../src/lib/store/demo";
import { shopProject } from "../../src/lib/store/ledger";

it("shows project cash without company or other project money", () => {
  let db = seed;
  for (const [purpose, project, amount, status] of [
    ["project", shopProject, "300", "paid"],
    ["project", shopProject, "40", "pending"],
    ["company", "", "9000", "paid"],
    ["company", "", "8000", "pending"],
    ["project", "nn-x-prg", "7000", "pending"],
  ]) {
    db = mutate(
      db,
      { role: "owner" },
      "income",
      {
        purpose,
        project,
        amount,
        status,
        incomeType: "other",
        item: "Receipt",
      },
      "",
      "2026-10-02",
    );
  }
  const html = renderToStaticMarkup(
    createElement(ProjectOverviewPage, {
      ws: { db, today: "2026-10-02" } as Workspace,
    }),
  );
  const summary = html
    .split('aria-label="สรุปเงิน"')[1]
    .split('aria-label="รายได้รวม"')[0];
  const text = summary.replace(/<[^>]*>/g, "");
  expect(text).toContain("เงินเข้า฿300");
  expect(text).toContain("ช่วงก่อนไม่มีรายได้");
  expect(text).not.toMatch(/9,000|8,000|7,000/);
});

it("shows another project its own money and nothing of the branches", () => {
  const today = "2026-10-20";
  const sample = sampleData(today);
  const month = today.slice(0, 7);
  const shop = monthPl(sample, month, shopProject);
  // The sample has what must stay off the page.
  expect(shop.sales.isZero()).toBe(false);
  expect(shop.boxes.isZero()).toBe(false);
  expect(giftBoxes(sample, month).boxes.isZero()).toBe(false);
  const db = mutate(
    sample,
    { role: "owner" },
    "income",
    {
      purpose: "project",
      project: "nn-x-prg",
      amount: "31000",
      status: "paid",
      incomeType: "sales",
    },
    "",
    today,
  );
  const textOf = (project: string) =>
    renderToStaticMarkup(
      createElement(ProjectOverviewPage, {
        ws: { db, today } as Workspace,
        project,
      }),
    ).replace(/<[^>]*>/g, " ");
  const branchOnly = [/ที่ขาย/, /แจก/, /สาขา/, /ศาลาแดง/, /มีนบุรี/];
  const own = textOf("nn-x-prg");
  expect(own).toContain("฿31,000");
  // 31,000 over the 20 days so far.
  expect(own).toMatch(/ขายเฉลี่ยวันละ\s+฿1,550/);
  expect(own).not.toContain(shop.sales.format());
  for (const word of branchOnly) expect(own).not.toMatch(word);
  const delivery = textOf(shopProject);
  expect(delivery).toContain(shop.sales.format());
  expect(delivery).not.toContain("฿31,000");
  for (const word of branchOnly) expect(delivery).toMatch(word);
});
