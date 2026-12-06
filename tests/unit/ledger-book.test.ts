import { describe, expect, it } from "vitest";
import {
  assetType,
  ledgerAssets,
  ledgerBook,
  ledgerPayables,
  ledgerRows,
  mutate,
  type Actor,
  type LedgerRow,
} from "@/lib/store";
import { sampleData } from "@/lib/store/demo";

const row = (r: Partial<LedgerRow>) =>
  ({
    id: "x",
    date: "2026-11-01",
    direction: "out",
    origin: "manual",
    status: "paid",
    poAmount: null,
    paid: null,
    itemType: "",
    ...r,
  }) as LedgerRow;

describe("ledgerBook", () => {
  it("shows real money once moved, planned until then, and runs oldest first", () => {
    // Newest first, as ledgerRows gives them.
    const rows = [
      row({ id: "cancel", status: "cancelled", paid: 999 }),
      row({ id: "manual", status: "pending", paid: 200 }),
      row({
        id: "part",
        origin: "po",
        status: "pending",
        poAmount: 1000,
        paid: 400,
      }),
      row({ id: "po", origin: "po", status: "paid", poAmount: 500, paid: 500 }),
      row({
        id: "unknown",
        origin: "po",
        status: "pending",
        poAmount: null,
        paid: 0,
      }),
      row({ id: "in", direction: "in", paid: 3000 }),
    ];
    const book = ledgerBook(rows, 100);
    expect(
      book.map((b) => [b.row.id, b.amountIn, b.amountOut, b.balance]),
    ).toEqual([
      ["cancel", null, null, 1400],
      ["manual", null, 200, 1400],
      ["part", null, 1000, 1600],
      ["po", null, 500, 2600],
      ["unknown", null, null, 3100],
      ["in", 3000, null, 3100],
    ]);
  });
});

describe("ledgerPayables", () => {
  it("lists what is still owed: a PO's remainder and a pending expense", () => {
    const rows = [
      row({
        id: "part",
        origin: "po",
        status: "pending",
        poAmount: 1000,
        paid: 400,
        vendor: "Foodiva",
        lotId: "part",
      }),
      row({
        id: "full",
        origin: "po",
        status: "pending",
        poAmount: 300,
        paid: 300,
      }),
      row({
        id: "exp",
        status: "pending",
        paid: 250,
        vendor: "ร้าน",
        item: "โต๊ะ",
      }),
      row({ id: "paid", status: "paid", paid: 50 }),
    ];
    expect(ledgerPayables(rows)).toMatchObject([
      { kind: "po", id: "part", amount: 600, to: "Foodiva", lotId: "part" },
      { kind: "expense", id: "exp", amount: 250, label: "โต๊ะ" },
    ]);
  });
});

describe("asset location", () => {
  const db = sampleData("2026-09-09");
  const owner: Actor = { role: "owner" };
  const asset = {
    itemType: assetType,
    item: "ตู้เย็น",
    vendor: "โฮมโปร",
    amount: "100",
    status: "paid",
  };
  it("is saved on an asset, read into the row and the assets list", () => {
    const d = mutate(
      db,
      owner,
      "expense",
      { ...asset, location: "มีนบุรี" },
      "",
      "2026-09-09",
    );
    const e = d.entries.at(-1)!;
    expect(e.values.location).toBe("มีนบุรี");
    // Not the warehouse: no branch is stamped on it.
    expect(e.branch).toBeFalsy();
    const found = ledgerRows(d).find((r) => r.id === e.id)!;
    expect(found.location).toBe("มีนบุรี");
    expect(ledgerAssets(ledgerRows(d)).some((r) => r.id === e.id)).toBe(true);
  });
  it("refuses a place that does not exist, and is dropped on another type", () => {
    expect(() =>
      mutate(
        db,
        owner,
        "expense",
        { ...asset, location: "ดาวอังคาร" },
        "",
        "2026-09-09",
      ),
    ).toThrow("เลือกสถานที่");
    const d = mutate(
      db,
      owner,
      "expense",
      { ...asset, itemType: "อื่นๆ", item: "กระดาษ a4", location: "มีนบุรี" },
      "",
      "2026-09-09",
    );
    expect(d.entries.at(-1)!.values.location).toBeUndefined();
  });
});
