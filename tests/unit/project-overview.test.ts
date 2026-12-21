import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { ProjectOverviewPage } from "../../src/components/organisms/owner/ProjectOverviewPage";
import type { Workspace } from "../../src/components/organisms/workspace/useWorkspace";
import { mutate, seed } from "../../src/lib/store";
import { shopProject } from "../../src/lib/store/ledger";

it("shows project cash and pending receipts without company or other project money", () => {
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
  expect(text).toContain("เงินเข้า+฿300");
  expect(text).toContain("ยังไม่ได้รับ฿40");
  expect(text).toContain("รอรับ 1 รายการ");
  expect(text).toContain("ช่วงก่อนไม่มีรายได้");
  expect(text).not.toMatch(/9,000|8,000|7,000/);
});
