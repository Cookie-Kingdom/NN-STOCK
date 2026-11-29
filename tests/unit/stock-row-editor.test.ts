import { expect, it, vi } from "vitest";
import {
  balancesOf,
  setBalances,
} from "@/components/organisms/owner/StockRowEdit";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { adjustStock, seed, stockLines, type Database } from "@/lib/store";

const cache = vi.hoisted(() => ({ db: null as Database | null }));
vi.mock("@/lib/persistence", () => ({ latestDatabase: () => cache.db }));

it("sets only edited warehouses when another warehouse changed while the row was open", () => {
  const today = "2026-09-09";
  const owner = { role: "owner" } as const;
  const sku = "SKU-0001";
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
    central: 5,
    ศาลาแดง: 7,
  });
});
