import { expect, test } from "vitest";
import { sampleData } from "@/lib/store/demo";
import { scopeDatabase } from "@/lib/role-scope";
import {
  centralPlace,
  inventoryItems,
  mutate,
  unitCosts,
  type Database,
} from "@/lib/store";
import { unitCost } from "@/lib/store/ledger";

// 2026-12-13: a branch gets each item's unit cost (config.unitCosts, stamped by the Owner's
// save), never the central purchase it comes from.
test("a branch reads the Owner's unit cost from config.unitCosts; the Owner works it out", () => {
  const db = sampleData("2026-12-07");
  const m20 = inventoryItems(db).find((i) => i.id === "m20")!;
  const bought: Database = mutate(
    db,
    { role: "owner" },
    "expense",
    {
      source: "transfer",
      itemType: "วัสดุบรรจุภัณฑ์",
      item: m20.name,
      purpose: "project",
      project: "Nerdnuea x LINE MAN",
      qty: "100",
      amount: "1000",
      warehouse: centralPlace,
    },
    "",
    "2026-11-27",
  );
  const costs = unitCosts(bought);
  expect(costs.m20).toBeCloseTo(10);
  // The stamp is always worked out from the log, never from an older stamp.
  expect(
    unitCosts({
      ...bought,
      config: { ...bought.config, unitCosts: '{"m20":99}' },
    }).m20,
  ).toBeCloseTo(10);

  // Without the stamp a branch's copy has no cost: the purchase never reaches it.
  expect(unitCost(scopeDatabase(bought, ["มีนบุรี"]), "m20")).toBeNull();
  const stamped = {
    ...bought,
    config: { ...bought.config, unitCosts: JSON.stringify(costs) },
  };
  const branch = scopeDatabase(stamped, ["มีนบุรี"]);
  expect(JSON.stringify(branch)).not.toContain('"amount":"1000"');
  expect(unitCost(branch, "m20")).toBeCloseTo(10);
  // An unreadable stamp is none.
  expect(
    unitCost(
      { ...branch, config: { ...branch.config, unitCosts: "x" } },
      "m20",
    ),
  ).toBeNull();
});
