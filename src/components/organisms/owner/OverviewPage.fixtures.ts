// Samples for the Overview and Finance stories of a project, built by the real `mutate`: the
// Paragon booth's days (`projectSalesDb`) with capital put in and the booth's fit-out spent
// (its payback card), in December 2026 as that fixture is.
import { mutate, type Database } from "@/lib/store";
import { projectSalesDb } from "../../../../.storybook/fixtures";

/** `projectSalesDb` (to 2026-12-05), plus ฿200,000 capital and ฿48,000 of the booth's fit-out tagged
 *  to Paragon (`investCategory`), so 「คืนทุนโปรเจกต์นี้」 has an investment to set against. */
export function boothInvestedDb(): Database {
  const on = "2026-12-05";
  const owner = { role: "owner" as const };
  let db = projectSalesDb(on);
  db = mutate(
    db,
    owner,
    "income",
    { incomeType: "capital", amount: "200000", detail: "ผู้ถือหุ้น" },
    "",
    on,
  );
  return mutate(
    db,
    owner,
    "expense",
    {
      source: "transfer",
      itemType: "อื่นๆ",
      item: "โครงบูธ Paragon + ป้าย",
      amount: "48000",
      investCategory: "fitout",
      purpose: "Nerdnuea x Paragon",
      warehouse: "central",
    },
    "",
    "2026-12-01",
  );
}
