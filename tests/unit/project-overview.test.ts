import { filled } from "../fixtures/ledger";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { ProjectOverviewPage } from "../../src/components/organisms/owner/ProjectOverviewPage";
import type { Workspace } from "../../src/components/organisms/workspace/useWorkspace";
import { mutate, seed } from "../../src/lib/store";
import { shopProject } from "../../src/lib/store/ledger";

it("shows project cash without company or other project money", () => {
  let db = seed;
  // Money in has no สถานะ: each is in hand once jotted.
  for (const [purpose, project, amount] of [
    ["project", shopProject, "300"],
    ["project", shopProject, "40"],
    ["company", "", "9000"],
    ["project", "Nerdnuea x Paragon", "7000"],
  ]) {
    db = mutate(
      db,
      { role: "owner" },
      "income",
      filled("income", {
        purpose,
        project,
        amount,
        incomeType: "other",
        item: "อื่นๆ",
      }),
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
  expect(text).toContain("เงินเข้า฿340");
  expect(text).not.toContain("+฿");
  expect(text).toContain("ยังไม่ได้รับ฿0");
  expect(text).toContain("ช่วงก่อนไม่มีรายได้");
  expect(text).not.toMatch(/9,000|7,000/);
});
