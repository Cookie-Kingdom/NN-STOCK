import { describe, expect, it } from "vitest";
import {
  adjustStock,
  boxCost,
  branchItem,
  centralMeatStock,
  cookedMeatTypes,
  entries,
  lotInfo,
  meatTypeOf,
  meatTypes,
  mutate,
  productCosts,
  products,
  rawMeatTypeOf,
  rawMeatTypes,
  seed,
  sheetItems,
  type Actor,
  type Database,
  type Values,
} from "@/lib/store";
import { scopeDatabase } from "@/lib/role-scope";
import { lastCode, productMeatKg } from "@/lib/store/model";

const owner: Actor = { role: "owner" };
const branch: Actor = { role: "branch", branch: "ศาลาแดง" };
const day = "2026-09-09";
const cooked = "meat-cooked";
const save = (db: Database, rows: object[]) =>
  mutate(db, owner, "config", { meatTypes: JSON.stringify(rows) }, "", day);
const jot = (db: Database, kind: "purchase" | "smokeOrder", values: Values) =>
  mutate(db, owner, kind, values, "", day);
const pipeline = (
  db: Database,
  raw = "meat",
  output: string | undefined = cooked,
) => {
  let d = jot(db, "purchase", { meatType: raw, orderedKg: "100", price: "10" });
  const po = d.entries.at(-1)!.lotId;
  d = jot(d, "smokeOrder", {
    meatType: raw,
    rawKg: "100",
    ...(output ? { outputMeatType: output } : {}),
  });
  const so = d.entries.at(-1)!.lotId;
  d = mutate(
    d,
    owner,
    "dispatch",
    {
      poLines: JSON.stringify([{ poLotId: po, kg: "100" }]),
      dispatchKg: "100",
    },
    so,
    day,
  );
  const dispatchId = d.entries.at(-1)!.id;
  d = mutate(d, owner, "smoked", { dispatchId, smokedKg: "60" }, so, day);
  d = mutate(d, owner, "smokingInvoice", { netPayable: "200" }, so, day);
  return { db: d, po, so };
};

it("a newer SO whose output is absent from the box does not replace its box cost", () => {
  const first = pipeline(seed);
  const withOther = save(first.db, [
    ...meatTypes(first.db.config),
    {
      id: "meat-other-cooked",
      name: "Other cooked",
      unit: "กก.",
      stage: "cooked",
    },
  ]);
  const second = pipeline(withOther, "meat", "meat-other-cooked");
  expect(lotInfo(second.db, second.so).meatPerBox).toBeNull();
  expect(boxCost(second.db)).toEqual(boxCost(first.db));
});

describe("raw and cooked meat", () => {
  it("infers legacy stages without inserting cooked rows and keeps the new seed recipe cooked", () => {
    const legacy = {
      meatTypes:
        '[{"id":"meat","code":"RM-0001","name":"เนื้อ"},{"id":"meat-prod","code":"CM-0001","name":"รมควัน"}]',
    };
    expect(rawMeatTypes(legacy).map((row) => row.id)).toEqual(["meat"]);
    expect(cookedMeatTypes(legacy).map((row) => row.id)).toEqual(["meat-prod"]);
    expect(cookedMeatTypes({})).toEqual([]);
    expect(productMeatKg({ packKg: "0.12" }, products({})[0], "meat")).toBe(
      0.12,
    );
    expect(productMeatKg(seed.config, products(seed.config)[0], cooked)).toBe(
      0.12,
    );
    expect(productMeatKg(seed.config, products(seed.config)[0], "meat")).toBe(
      0,
    );
    expect(meatTypeOf({ kind: "shipment", values: { meatType: "meat" } })).toBe(
      "meat",
    );
    expect(sheetItems(seed, "meat").map((row) => row.id)).toEqual([cooked]);
  });

  it("issues RM and CM independently, reserves stamped codes and refuses code/stage changes", () => {
    const stamped: Database = {
      ...seed,
      entries: [
        {
          id: "old",
          kind: "meatStock",
          role: "owner",
          date: day,
          at: day,
          branch: "",
          lotId: "",
          values: { sku: "CM-0009" },
        },
      ],
    };
    const d = save(stamped, [
      ...meatTypes(seed.config),
      { id: "meat-r", name: "raw 2", unit: "กก.", stage: "raw" },
      { id: "meat-c", name: "cooked 2", unit: "กก.", stage: "cooked" },
    ]);
    expect(meatTypes(d.config).map((row) => row.code)).toEqual([
      "RM-0001",
      "CM-0001",
      "RM-0002",
      "CM-0010",
    ]);
    expect(lastCode(d, "meatTypes", "RM")).toBe(2);
    expect(lastCode(d, "meatTypes", "CM")).toBe(10);
    for (const change of [
      { stage: "cooked" },
      { code: "RM-0099" },
      { stage: "wrong" },
    ])
      expect(() =>
        save(
          seed,
          meatTypes(seed.config).map((row) =>
            row.id === "meat" ? { ...row, ...change } : row,
          ),
        ),
      ).toThrow();
    expect(() =>
      save(seed, [
        ...meatTypes(seed.config),
        {
          id: "meat-dup",
          name: "duplicate",
          unit: "กก.",
          code: "CM-0001",
          stage: "cooked",
        },
      ]),
    ).toThrow("รหัสเนื้อซ้ำกัน");
    expect(() =>
      save(seed, [
        ...meatTypes(seed.config),
        {
          id: "meat-bad",
          name: "bad",
          unit: "กก.",
          code: "CM-no",
          stage: "cooked",
        },
      ]),
    ).toThrow("รหัสเนื้อไม่ถูกต้อง");
  });

  it("aggregates different raw inputs into one cooked code, retaining lots and output costs", () => {
    const configured = save(seed, [
      ...meatTypes(seed.config),
      { id: "meat-other", name: "raw 2", unit: "กก.", stage: "raw" },
    ]);
    const first = pipeline(configured);
    const second = pipeline(first.db, "meat-other");
    let d = mutate(
      second.db,
      owner,
      "transfer",
      { to: branch.branch!, qty: "10", receive: "now" },
      first.so,
      day,
    );
    // Received whole by the branch the same day (T10).
    d = mutate(
      d,
      branch,
      "transferReceive",
      { transferId: d.entries.at(-1)!.id, receiver: "ผู้รับ" },
      "",
      day,
    );
    d = mutate(d, branch, "receive", { kg: "5" }, second.so, day);
    expect(centralMeatStock(d, cooked)).toBe(105);
    expect(centralMeatStock(d, "meat")).toBe(0);
    expect(branchItem(d, branch.branch!, cooked, day).remaining).toBe(15);
    expect(rawMeatTypeOf(d.lots.find((lot) => lot.id === second.so))).toBe(
      "meat-other",
    );
    expect(meatTypeOf(d.lots.find((lot) => lot.id === second.so))).toBe(cooked);
    expect(lotInfo(d, first.so).costPerKg).toBe(20);
    expect(productCosts(d)[0].meat).toBeCloseTo(2.4);
    const scoped = scopeDatabase(d, [branch.branch!]);
    expect(
      scoped.lots.find((lot) => lot.id === second.so)?.values.outputMeatType,
    ).toBe(cooked);
    expect(branchItem(scoped, branch.branch!, cooked, day).remaining).toBe(15);
  });

  it("rejects new raw manual stock and cooked PO input, but keeps legacy balances and edits", () => {
    expect(() => jot(seed, "purchase", { meatType: cooked })).toThrow();
    expect(() =>
      jot(seed, "smokeOrder", { meatType: "meat", outputMeatType: "meat" }),
    ).toThrow();
    expect(() =>
      mutate(
        seed,
        owner,
        "meatStock",
        { meatType: "meat", qty: "1", note: "count" },
        "",
        day,
      ),
    ).toThrow();
    expect(() =>
      mutate(seed, branch, "receive", { meatType: "meat", kg: "1" }, "", day),
    ).toThrow();
    expect(() =>
      adjustStock(
        seed,
        owner,
        { sku: "RM-0001", place: branch.branch!, qty: "1", note: "count" },
        day,
      ),
    ).toThrow();
    const old = pipeline(seed, "meat", "");
    const d = mutate(old.db, branch, "receive", { kg: "7" }, old.so, day);
    const order = entries(d, "smokeOrder", old.so)[0];
    const edited = mutate(
      d,
      owner,
      "entryEdit",
      { targetId: order.id, values: '{"note":"changed"}' },
      "",
      day,
    );
    expect(
      edited.lots.find((lot) => lot.id === old.so)?.values.outputMeatType,
    ).toBeUndefined();
    expect(branchItem(edited, branch.branch!, "meat", day).remaining).toBe(7);
    expect(sheetItems(edited, "meat").map((row) => row.id)).toContain("meat");
  });

  it("rebuilds output caches after edit/undo and includes cooked manual central stock", () => {
    const original = pipeline(seed);
    const order = entries(original.db, "smokeOrder", original.so)[0];
    const changed = mutate(
      original.db,
      owner,
      "entryEdit",
      { targetId: order.id, values: '{"outputMeatType":""}' },
      "",
      day,
    );
    expect(meatTypeOf(changed.lots.find((lot) => lot.id === original.so))).toBe(
      "meat",
    );
    const undone = mutate(
      changed,
      owner,
      "void",
      { targetId: changed.entries.at(-1)!.id },
      "",
      day,
    );
    expect(meatTypeOf(undone.lots.find((lot) => lot.id === original.so))).toBe(
      cooked,
    );
    const adjusted = mutate(
      undone,
      owner,
      "meatStock",
      { meatType: cooked, qty: "5", note: "delivery" },
      "",
      "2026-09-10",
    );
    expect(centralMeatStock(adjusted, cooked)).toBe(65);
  });
});
