import { expect, test } from "vitest";
import { attachmentFolder } from "@/lib/forms";
import { scopeDatabase } from "@/lib/role-scope";
import {
  adjustStock,
  entries,
  ledgerRows,
  ledgerSummary,
  meatTypes,
  mutate,
  purgeBlock,
  renameLot,
  seed,
  supplierBalances,
  suppliers,
  type Actor,
} from "@/lib/store";
import { Money } from "@/lib/units";

const owner: Actor = { role: "owner" };
const day = "2026-09-09";

test("reimbursement receipts use an allowed attachment folder", () => {
  expect(attachmentFolder("reimburse", {})).toBe("pay");
});

test("branch lot config drops raw-rice settings as SQL does", () => {
  const db = mutate(seed, owner, "smokeOrder", {}, "", day);
  const scoped = scopeDatabase(
    {
      ...db,
      config: { ...db.config, rawRiceBranches: '["ศาลาแดง","มีนบุรี"]' },
      lots: db.lots.map((lot) => ({
        ...lot,
        config: { packKg: "0.2", rawRiceBranches: '["มีนบุรี"]' },
      })),
    },
    ["ศาลาแดง"],
  );
  expect(scoped.config.rawRiceBranches).toBe('["ศาลาแดง"]');
  expect(scoped.lots[0].config).toEqual({ packKg: "0.2" });
});

test("renumbered POs cannot make the next purchase reuse an existing lot id", () => {
  let db = mutate(seed, owner, "purchase", {}, "", day);
  db = renameLot(db, owner, db.lots[0].id, "PO-2026-0002", day);
  db = mutate(db, owner, "purchase", {}, "", day);
  db = renameLot(db, owner, db.lots[1].id, "CUSTOM-PO", day);
  db = mutate(db, owner, "purchase", {}, "", day);
  expect(new Set(db.lots.map((lot) => lot.id)).size).toBe(3);
  expect(db.lots.at(-1)?.id).toBe("F260909-004");
});

test("stock adjustment keeps the selected SKU when lists share an item name", () => {
  const db = mutate(
    seed,
    owner,
    "config",
    { ingredientList: '[{"id":"ing-test","name":"กล่องบรรจุ","unit":"ชิ้น"}]' },
    "",
    day,
  );
  const adjusted = adjustStock(
    db,
    owner,
    {
      sku: "ING-0001",
      place: "ศาลาแดง",
      qty: "2",
      note: "count",
    },
    day,
  );
  expect(entries(adjusted, "stockAdjust")[0].values.sku).toBe("ING-0001");
});

test("editing a cooked stock adjustment to a material releases its old meat code", () => {
  let db = adjustStock(
    seed,
    owner,
    {
      sku: meatTypes(seed.config).find((row) => row.stage === "cooked")!.code,
      place: "ศาลาแดง",
      qty: "2",
      note: "count",
    },
    day,
  );
  const target = db.entries.at(-1)!;
  db = mutate(
    db,
    owner,
    "entryEdit",
    {
      targetId: target.id,
      values: JSON.stringify({ item: "กล่องบรรจุ" }),
    },
    "",
    day,
  );
  expect(entries(db, "stockAdjust")[0].values).toMatchObject({
    item: "กล่องบรรจุ",
    sku: "MAT-0001",
  });
});

test("an expense vendor blocks purging its supplier until the expense is voided", () => {
  let db = mutate(
    seed,
    owner,
    "config",
    {
      suppliers: JSON.stringify([
        ...suppliers(seed.config),
        { id: "vendor-test", name: "Vendor test" },
      ]),
    },
    "",
    day,
  );
  db = mutate(
    db,
    owner,
    "expense",
    { item: "กล่องบรรจุ", vendor: "Vendor test", amount: "10" },
    "",
    day,
  );
  const expense = db.entries.at(-1)!;
  db = mutate(
    db,
    owner,
    "config",
    {
      suppliers: JSON.stringify(
        suppliers(db.config).map((row) =>
          row.id === "vendor-test" ? { ...row, removed: "1" } : row,
        ),
      ),
    },
    "",
    day,
  );
  expect(purgeBlock(db, "suppliers", "vendor-test")).toMatch(
    /มีบันทึก 1 รายการ/,
  );
  db = mutate(db, owner, "void", { targetId: expense.id }, "", day);
  expect(purgeBlock(db, "suppliers", "vendor-test")).toBeUndefined();
});

test.each([
  { orderedKg: "0", price: "6" },
  { orderedKg: "8", price: "0" },
])("zero invoice terms give a known zero PO amount: %j", (values) => {
  let db = mutate(
    seed,
    owner,
    "purchase",
    { orderedKg: "10", price: "5" },
    "",
    day,
  );
  db = mutate(db, owner, "meatInvoice", values, db.lots[0].id, day);
  expect(ledgerRows(db)[0].poAmount).toEqual(Money.zero);
});

test("partial invoices use invoice terms and reserved cash excludes PO payments", () => {
  let db = mutate(
    seed,
    owner,
    "purchase",
    { supplier: "Foodiva", orderedKg: "10", price: "5" },
    "",
    day,
  );
  const lotId = db.lots[0].id;
  db = mutate(
    db,
    owner,
    "meatInvoice",
    { orderedKg: "8", price: "6" },
    lotId,
    day,
  );
  db = mutate(db, owner, "pay", { supplier: "Foodiva", amount: "10" }, "", day);
  expect(supplierBalances(db)).toEqual([
    {
      supplier: "Foodiva",
      billed: Money.of(48),
      paid: Money.of(10),
      left: Money.of(38),
    },
  ]);
  expect(ledgerRows(db).find((row) => row.id === lotId)).toMatchObject({
    poAmount: Money.of(48),
    paid: Money.of(10),
  });
  expect(ledgerSummary(ledgerRows(db), "2026-09").reserved).toEqual(
    Money.of(38),
  );
  const old = {
    ...db,
    lots: db.lots.map((lot) => ({ ...lot, old: true as const })),
  };
  expect(ledgerRows(old).some((row) => row.origin === "po")).toBe(false);
});
