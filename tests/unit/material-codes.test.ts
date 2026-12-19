import { describe, expect, it } from "vitest";
import {
  adjustStock,
  materialList,
  mutate,
  seed,
  stockLines,
  type Actor,
  type Database,
} from "@/lib/store";
import { Quantity } from "@/lib/units";

/* Production's material rows hold their code under `code` (MAT-0001 up), not `sku`. */
const owner: Actor = { role: "owner" };
const day = "2026-09-09";
const prod: Database = {
  ...structuredClone(seed),
  config: {
    ...seed.config,
    materialList: JSON.stringify([
      { id: "m1", code: "MAT-0001", name: "กล่องบรรจุ", unit: "กล่อง" },
      { id: "m2", code: "MAT-0222", name: "เทป", unit: "ม้วน", removed: "1" },
    ]),
  },
};

describe("a material's MAT- code stored under `code`", () => {
  it("is read, links a stockAdjust's stock, and a new material gets the next one", () => {
    expect(materialList(prod).map((m) => m.sku)).toEqual([
      "MAT-0001",
      "MAT-0222",
    ]);
    const d = adjustStock(
      prod,
      owner,
      { sku: "MAT-0001", place: "central", qty: "5", note: "นับจริง" },
      day,
    );
    expect(d.entries.at(-1)!.values.sku).toBe("MAT-0001");
    expect(
      stockLines(d, day).find((line) => line.sku === "MAT-0001"),
    ).toMatchObject({
      materialId: "m1",
      at: { central: Quantity.of(5, "กล่อง") },
    });
    const saved = mutate(
      d,
      owner,
      "config",
      {
        materialList: JSON.stringify([
          ...materialList(d),
          { id: "m3", name: "เชือก", unit: "ม้วน" },
        ]),
      },
      "",
      day,
    );
    // One past the highest, the deleted one's included; every row stores `code`, no `sku`.
    const rows = JSON.parse(saved.config.materialList);
    expect(rows.map((row: { code: string }) => row.code)).toEqual([
      "MAT-0001",
      "MAT-0222",
      "MAT-0223",
    ]);
    expect(rows.some((row: object) => "sku" in row)).toBe(false);
  });
});
