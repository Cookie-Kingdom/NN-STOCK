import { expect, it, vi } from "vitest";
import {
  balancesOf,
  setBalances,
  setMeatBalances,
} from "@/components/organisms/owner/StockRowEdit";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import {
  adjustStock,
  branchItem,
  seed,
  stockLines,
  type Database,
} from "@/lib/store";
import { Quantity, Weight } from "@/lib/units";

const cache = vi.hoisted(() => ({ db: null as Database | null }));
vi.mock("@/lib/persistence", () => ({ latestDatabase: () => cache.db }));

it("sets only edited warehouses when another warehouse changed while the row was open", () => {
  const today = "2026-09-09";
  const owner = { role: "owner" } as const;
  const sku = "MAT-0001";
  const ws = { db: structuredClone(seed), today, account: owner } as Workspace;
  const draft = {
    ...balancesOf(ws, sku),
    central: "5",
    date: today,
    note: "นับจริง",
  };
  cache.db = adjustStock(
    ws.db,
    owner,
    { sku, place: "ศาลาแดง", qty: "7", note: "นับจริง" },
    today,
  );
  const saved = setBalances(ws, sku, draft);
  expect(saved.entries.slice(cache.db.entries.length)).toHaveLength(1);
  expect(
    stockLines(saved, today).find((line) => line.sku === sku)?.at,
  ).toMatchObject({
    central: Quantity.of(5, "กล่อง"),
    ศาลาแดง: Quantity.of(7, "กล่อง"),
  });
});

it("sets meat branch balances without changing central stock or an untouched branch", () => {
  const today = "2026-09-09";
  const ws = {
    db: structuredClone(seed),
    today,
    account: { role: "owner" },
  } as Workspace;
  cache.db = adjustStock(
    ws.db,
    ws.account,
    { sku: "CM-0001", place: "มีนบุรี", qty: "7", note: "count" },
    today,
  );
  const draft = {
    name: "เนื้อรมควัน",
    previousName: "เนื้อรมควัน",
    kg: "0",
    previousKg: "0",
    ศาลาแดง: "12.5",
    "previous.ศาลาแดง": "0",
    มีนบุรี: "0",
    "previous.มีนบุรี": "0",
    date: today,
    note: "count",
  };
  const saved = setMeatBalances(ws, "meat-cooked", draft);
  expect(saved.entries.slice(cache.db.entries.length)).toHaveLength(1);
  expect(saved.entries.at(-1)?.kind).toBe("stockAdjust");
  expect(branchItem(saved, "ศาลาแดง", "meat-cooked", today).remaining).toEqual(
    Weight.of(12.5),
  );
  expect(branchItem(saved, "มีนบุรี", "meat-cooked", today).remaining).toEqual(
    Weight.of(7),
  );
  const backdated = adjustStock(
    saved,
    ws.account,
    { sku: "CM-0001", place: "ศาลาแดง", qty: "99", note: "earlier count" },
    "2026-09-08",
  );
  expect(
    branchItem(backdated, "ศาลาแดง", "meat-cooked", today).remaining,
  ).toEqual(Weight.of(12.5));
  expect(() =>
    setMeatBalances(ws, "meat-cooked", { ...draft, note: "" }),
  ).toThrow("ใส่เหตุผล");
});
