import { describe, expect, it } from "vitest";
import {
  branches,
  centralPlace,
  foodivaPlace,
  itemBalances,
  stockCard,
  branchItem,
  directMeatStock,
  centralMeatStock,
  editMeatStock,
  meatTypes,
  entries,
  ledgerRows,
  meatStock,
  mutate,
  seed,
  type Actor,
  type Database,
} from "@/lib/store";
import { sampleData } from "@/lib/store/demo";
import { unitCost } from "@/lib/store/ledger";
import { noteLine } from "@/components/organisms/shared/noteText";
import { scopeDatabase } from "@/lib/role-scope";
import { accountById } from "@/lib/accounts";
import {
  appendState,
  openLocalDb,
  readState,
  replaceState,
  saveState,
} from "@/lib/local-db.server";

const owner: Actor = { role: "owner" };
const branch: Actor = { role: "branch", branch: "ศาลาแดง" };
const day = "2026-09-09";
const fresh = () => structuredClone(seed);
const add = (db: Database, qty = "100", date = day) =>
  mutate(
    db,
    owner,
    "meatStock",
    { meatType: "meat-cooked", qty, note: "นับสต๊อกจริง" },
    "",
    date,
  );
const send = (db: Database) =>
  mutate(
    db,
    owner,
    "transfer",
    { meatType: "meat-cooked", qty: "20", to: branch.branch! },
    "",
    day,
  );
const last = (db: Database) => db.entries.at(-1)!;
/** T10: every move still waiting for a branch's receipt, received whole on its own date (the
 *  Owner for the branch). */
const receiveAll = (db: Database): Database =>
  entries(db, "transfer")
    .filter(
      (e) =>
        e.values.receipt === "1" &&
        !entries(db, "transferReceive").some(
          (r) => r.values.transferId === e.id,
        ),
    )
    .reduce(
      (d, e) =>
        mutate(
          d,
          { role: "branch", branch: e.values.to, actor: "owner" },
          "transferReceive",
          { transferId: e.id, receiver: "ผู้รับ" },
          "",
          e.date,
        ),
      db,
    );
/** The last entry as saved before 2026-12-12 (no `receipt`, T10), with `values` laid on. */
const asOld = (db: Database, values: Database["config"] = {}): Database => ({
  ...db,
  entries: db.entries.map((e) => {
    if (e !== last(db)) return e;
    const kept = { ...e.values, ...values };
    delete kept.receipt;
    delete kept.transferNumber;
    return { ...e, values: kept };
  }),
});
// Explicitly select the cooked output; historical sample SOs have no output mapping.
const cookedSample = () => {
  let db = sampleData(day);
  db = mutate(
    db,
    owner,
    "config",
    {
      meatTypes: JSON.stringify([
        ...meatTypes(db.config),
        ...meatTypes(seed.config).filter((type) => type.stage === "cooked"),
      ]),
    },
    "",
    day,
  );
  for (const order of entries(db, "smokeOrder"))
    db = mutate(
      db,
      owner,
      "entryEdit",
      {
        targetId: order.id,
        values: JSON.stringify({ outputMeatType: "meat-cooked" }),
      },
      "",
      day,
    );
  return db;
};

describe("direct meat stock", () => {
  it("persists owner stock and the transfer reaches the branch through the existing server boundary", () => {
    const local = openLocalDb(":memory:");
    try {
      replaceState(local, fresh());
      const sent = receiveAll(send(add(fresh())));
      const persisted = saveState(
        local,
        accountById("owner")!,
        sent,
        readState(local).revision,
      );
      expect(
        branchItem(
          scopeDatabase(persisted.payload, [branch.branch!]),
          branch.branch!,
          "meat-cooked",
          day,
        ).remaining,
      ).toBe(20);
      expect(() =>
        appendState(
          local,
          accountById("saladaeng")!,
          [{ ...last(add(fresh())), role: "branch", branch: branch.branch! }],
          [],
          persisted.revision,
        ),
      ).toThrow("Entry kind");
    } finally {
      local.close();
    }
  });

  it("adds and reduces stock without a PO, money or changes to PO stock", () => {
    const db = add(add(fresh()), "-12.5");
    expect(directMeatStock(db, "meat-cooked")).toBe(87.5);
    expect(db.lots).toEqual([]);
    expect(ledgerRows(db)).toEqual([]);
    expect(meatStock(db)).toEqual(meatStock(fresh()));
    expect(directMeatStock(db, "meat-cooked", "2026-09-08")).toBe(0);
    expect(directMeatStock(db, "meat-cut")).toBe(0);
  });

  it("applies edits, deletes and restores through append-only history", () => {
    const db = add(fresh());
    const id = last(db).id;
    const edited = mutate(
      db,
      owner,
      "entryEdit",
      {
        targetId: id,
        values: JSON.stringify({ qty: "80" }),
        reason: "นับใหม่",
      },
      "",
      day,
    );
    expect(directMeatStock(edited, "meat-cooked")).toBe(80);
    const deleted = mutate(
      edited,
      owner,
      "void",
      { targetId: id, reason: "จดซ้ำ" },
      "",
      day,
    );
    expect(directMeatStock(deleted, "meat-cooked")).toBe(0);
    const restored = mutate(
      deleted,
      owner,
      "void",
      { targetId: last(deleted).id },
      "",
      day,
    );
    expect(directMeatStock(restored, "meat-cooked")).toBe(80);
    expect(restored.entries[0].values.qty).toBe("100");
  });

  it.each(["", "0", "-0", "NaN", "Infinity", "1e3", "0x10", "--1", "- 1"])(
    "rejects invalid delta %s",
    (qty) => {
      expect(() => add(fresh(), qty)).toThrow();
    },
  );

  it("requires a reason, an existing kind of meat and an owner", () => {
    const v = { meatType: "meat-cooked", qty: "10", note: "รับเข้า" };
    expect(() => mutate(fresh(), branch, "meatStock", v, "", day)).toThrow();
    expect(() =>
      mutate(
        fresh(),
        owner,
        "meatStock",
        { ...v, meatType: "unknown" },
        "",
        day,
      ),
    ).toThrow();
    expect(() =>
      mutate(fresh(), owner, "meatStock", { ...v, meatType: "" }, "", day),
    ).toThrow();
    expect(() =>
      mutate(fresh(), owner, "meatStock", { ...v, note: " " }, "", day),
    ).toThrow();
  });

  it("a meat sent from the Stock page leaves no item or source unjotted", () => {
    expect(last(send(add(fresh()))).values.missing).toBeUndefined();
  });

  it("an old meat transfer keeps its meat on an edit, though the form no longer has the field", () => {
    const sent = send(add(fresh()));
    const old = entries(sent, "transfer")[0];
    const edited = mutate(
      sent,
      owner,
      "entryEdit",
      {
        targetId: old.id,
        values: JSON.stringify({ qty: "15" }),
        reason: "ส่งไม่ครบ",
      },
      "",
      day,
    );
    expect(entries(edited, "transfer")[0].values).toMatchObject({
      meatType: "meat-cooked",
      qty: "15",
    });
    expect(directMeatStock(edited, "meat-cooked")).toBe(85);
    expect(
      branchItem(receiveAll(edited), branch.branch!, "meat-cooked", day)
        .remaining,
    ).toBe(15);
  });

  it("moves direct stock immediately and preserves branch scoping", () => {
    const db = receiveAll(send(add(fresh())));
    expect(directMeatStock(db, "meat-cooked")).toBe(80);
    expect(branchItem(db, branch.branch!, "meat-cooked", day).remaining).toBe(
      20,
    );
    const scoped = scopeDatabase(db, [branch.branch!]);
    expect(entries(scoped, "meatStock")).toHaveLength(0);
    expect(entries(scoped, "transfer")[0].values.meatType).toBe("meat-cooked");
    expect(
      branchItem(scoped, branch.branch!, "meat-cooked", day).remaining,
    ).toBe(20);
  });

  it("counts an old transfer sent with confirm on its own date and takes no new receipt", () => {
    const sent = send(add(fresh()));
    // As saved before 2026-12-08 with 「รอสาขายืนยันรับ」.
    const db = asOld(sent, { receive: "confirm" });
    expect(directMeatStock(db, "meat-cooked")).toBe(80);
    expect(branchItem(db, branch.branch!, "meat-cooked", day).remaining).toBe(
      20,
    );
    expect(() =>
      mutate(
        db,
        branch,
        "transferReceive",
        { transferId: last(db).id },
        "",
        "2026-09-10",
      ),
    ).toThrow();
  });

  it("keeps meat kinds separate after renaming a kind", () => {
    const configured = mutate(
      fresh(),
      owner,
      "config",
      {
        meatTypes: JSON.stringify([
          ...meatTypes(seed.config),
          { id: "meat-cut", name: "สันคอ", unit: "กก.", stage: "cooked" },
        ]),
      },
      "",
      day,
    );
    const db = mutate(
      add(configured),
      owner,
      "meatStock",
      { meatType: "meat-cut", qty: "30", note: "รับเข้า" },
      "",
      day,
    );
    const renamed = mutate(
      db,
      owner,
      "config",
      {
        meatTypes: JSON.stringify([
          ...meatTypes(seed.config),
          { id: "meat-cut", name: "สันคอใหม่", unit: "กก.", stage: "cooked" },
        ]),
      },
      "",
      day,
    );
    expect(directMeatStock(renamed, "meat-cooked")).toBe(100);
    expect(directMeatStock(renamed, "meat-cut")).toBe(30);
    const sent = receiveAll(
      mutate(
        renamed,
        owner,
        "transfer",
        { meatType: "meat-cut", qty: "10", to: branch.branch!, receive: "now" },
        "",
        day,
      ),
    );
    expect(branchItem(sent, branch.branch!, "meat-cut", day).remaining).toBe(
      10,
    );
    expect(branchItem(sent, branch.branch!, "meat-cooked", day).remaining).toBe(
      0,
    );
  });

  it("rejects direct transfers with no destination or quantity", () => {
    expect(() =>
      mutate(
        fresh(),
        owner,
        "transfer",
        { meatType: "meat-cooked", qty: "10", to: "central" },
        "",
        day,
      ),
    ).toThrow();
    expect(() =>
      mutate(
        fresh(),
        owner,
        "transfer",
        { meatType: "meat-cooked", qty: "0", to: branch.branch! },
        "",
        day,
      ),
    ).toThrow();
  });
});

const rowInput = (
  db: Database,
  changes: Partial<Parameters<typeof editMeatStock>[3]> = {},
) => ({
  name: meatTypes(db.config).find((type) => type.id === "meat-cooked")!.name,
  kg: String(centralMeatStock(db, "meat-cooked")),
  note: "",
  previousName: meatTypes(db.config).find((type) => type.id === "meat-cooked")!
    .name,
  previousKg: String(centralMeatStock(db, "meat-cooked")),
  ...changes,
});

describe("edit a meat stock row", () => {
  it("renames only, preserving stock received while the editor was open", () => {
    const opened = add(fresh());
    const input = rowInput(opened, { name: "เนื้อชื่อใหม่" });
    const latest = add(opened, "20");
    const changed = editMeatStock(latest, owner, "meat-cooked", input, day);
    expect(
      meatTypes(changed.config).find((type) => type.id === "meat-cooked")!.name,
    ).toBe("เนื้อชื่อใหม่");
    expect(centralMeatStock(changed, "meat-cooked")).toBe(120);
    expect(
      changed.entries.slice(latest.entries.length).map((entry) => entry.kind),
    ).toEqual(["config"]);
  });

  it("adjusts only, computing a delta against the latest stock without writing config", () => {
    const opened = add(fresh());
    const latest = add(opened, "20");
    const changed = editMeatStock(
      latest,
      owner,
      "meat-cooked",
      rowInput(opened, { kg: "80", note: "นับจริง" }),
      day,
    );
    expect(centralMeatStock(changed, "meat-cooked")).toBe(80);
    expect(changed.config).toEqual(latest.config);
    expect(
      changed.entries.slice(latest.entries.length).map((entry) => entry.kind),
    ).toEqual(["meatStock"]);
    expect(last(changed).values.qty).toBe("-40");
  });

  it("returns both name and quantity changes in one result without changing the input database", () => {
    const db = add(fresh());
    const before = structuredClone(db);
    const changed = editMeatStock(
      db,
      owner,
      "meat-cooked",
      rowInput(db, { name: "ชื่อใหม่", kg: "0", note: "ปรับตามชั่ง" }),
      day,
    );
    expect(db).toEqual(before);
    expect(
      meatTypes(changed.config).find((type) => type.id === "meat-cooked")!.name,
    ).toBe("ชื่อใหม่");
    expect(centralMeatStock(changed, "meat-cooked")).toBe(0);
    expect(
      changed.entries.slice(db.entries.length).map((entry) => entry.kind),
    ).toEqual(["config", "meatStock"]);
  });

  it("adjusts the aggregate of PO and direct stock without changing PO quantities or costs", () => {
    const db = add(cookedSample(), "10");
    expect(
      centralMeatStock(db, "meat-cooked") - directMeatStock(db, "meat-cooked"),
    ).toBeGreaterThan(0);
    const before = meatStock(db);
    const changed = editMeatStock(
      db,
      owner,
      "meat-cooked",
      rowInput(db, { kg: "5", note: "ตรวจนับ" }),
      day,
    );
    expect(centralMeatStock(changed, "meat-cooked")).toBeCloseTo(5);
    expect(meatStock(changed)).toEqual(before);
    expect(ledgerRows(changed)).toEqual(ledgerRows(db));
  });

  it("adjusts the direct row alone while keeping the separate PO balance intact", () => {
    const db = add(cookedSample(), "10");
    const poKg =
      centralMeatStock(db, "meat-cooked") - directMeatStock(db, "meat-cooked");
    expect(poKg).toBeGreaterThan(0);
    const before = meatStock(db);
    const changed = editMeatStock(
      db,
      owner,
      "meat-cooked",
      rowInput(db, {
        kg: "5",
        previousKg: "10",
        note: "นับเฉพาะที่เพิ่มตรง",
        scope: "direct",
      }),
      day,
    );
    expect(directMeatStock(changed, "meat-cooked")).toBe(5);
    expect(centralMeatStock(changed, "meat-cooked")).toBeCloseTo(poKg + 5);
    expect(meatStock(changed)).toEqual(before);
  });

  it("renames an existing negative direct balance without requiring a quantity correction", () => {
    const db = add(fresh(), "-10");
    const changed = editMeatStock(
      db,
      owner,
      "meat-cooked",
      rowInput(db, {
        name: "ชื่อใหม่",
        scope: "direct",
      }),
      day,
    );
    expect(directMeatStock(changed, "meat-cooked")).toBe(-10);
    expect(
      changed.entries.slice(db.entries.length).map((entry) => entry.kind),
    ).toEqual(["config"]);
  });

  it("preserves a different type added concurrently and rejects duplicate names atomically", () => {
    const opened = add(fresh());
    const latest = mutate(
      opened,
      owner,
      "config",
      {
        meatTypes: JSON.stringify([
          ...meatTypes(opened.config),
          { id: "meat-cut", name: "สันคอ", unit: "กก.", stage: "cooked" },
        ]),
      },
      "",
      day,
    );
    const changed = editMeatStock(
      latest,
      owner,
      "meat-cooked",
      rowInput(opened, { name: "ชื่อใหม่" }),
      day,
    );
    expect(
      meatTypes(changed.config).find((type) => type.id === "meat-cut")?.name,
    ).toBe("สันคอ");
    const before = structuredClone(latest);
    expect(() =>
      editMeatStock(
        latest,
        owner,
        "meat-cooked",
        rowInput(opened, { name: "สันคอ", kg: "80", note: "นับใหม่" }),
        day,
      ),
    ).toThrow("รายการเนื้อ: 「สันคอ」มีรายการนี้อยู่แล้ว");
    expect(latest).toEqual(before);
  });

  it("rejects a stale selected name instead of overwriting it", () => {
    const opened = add(fresh());
    const latest = editMeatStock(
      opened,
      owner,
      "meat-cooked",
      rowInput(opened, { name: "ชื่อจากเครื่องอื่น" }),
      day,
    );
    expect(() =>
      editMeatStock(
        latest,
        owner,
        "meat-cooked",
        rowInput(opened, { name: "ชื่อของฉัน" }),
        day,
      ),
    ).toThrow("ถูกแก้ไขแล้ว");
  });

  it.each(["", "-1", "1e3", "0x10", "Infinity", "NaN", "- 1"])(
    "rejects invalid target %s",
    (kg) => {
      const db = add(fresh());
      expect(() =>
        editMeatStock(
          db,
          owner,
          "meat-cooked",
          rowInput(db, { kg, note: "นับจริง" }),
          day,
        ),
      ).toThrow();
    },
  );

  it("requires a reason for changed stock, rejects unchanged rows and branch accounts", () => {
    const db = add(fresh());
    expect(() =>
      editMeatStock(db, owner, "meat-cooked", rowInput(db, { kg: "80" }), day),
    ).toThrow("เหตุผล");
    expect(() =>
      editMeatStock(db, owner, "meat-cooked", rowInput(db), day),
    ).toThrow("ไม่มีข้อมูลเปลี่ยนแปลง");
    expect(() =>
      editMeatStock(
        db,
        branch,
        "meat-cooked",
        rowInput(db, { name: "ชื่อใหม่" }),
        day,
      ),
    ).toThrow("สิทธิ์");
  });

  it("can add a new kind and its first quantity together without creating a PO", () => {
    const db = fresh();
    const configured = mutate(
      db,
      owner,
      "config",
      {
        meatTypes: JSON.stringify([
          ...meatTypes(db.config),
          { id: "meat-new", name: "เนื้อใหม่", unit: "กก.", stage: "cooked" },
        ]),
      },
      "",
      day,
    );
    const changed = mutate(
      configured,
      owner,
      "meatStock",
      { meatType: "meat-new", qty: "30", note: "รับเข้า" },
      "",
      day,
    );
    expect(centralMeatStock(changed, "meat-new")).toBe(30);
    expect(
      meatTypes(changed.config).find((type) => type.id === "meat-new")?.code,
    ).toBeTruthy();
    expect(changed.lots).toEqual([]);
    expect(db.entries).toEqual([]);
  });
});

describe("meat moved between places with no PO (2026-12-09)", () => {
  const [saladaeng, minburi] = branches;
  const move = (
    db: Database,
    item: string,
    from: string,
    to: string,
    qty: string,
  ) => mutate(db, owner, "transfer", { item, from, to, qty }, "", day);
  const at = (db: Database, meat = "meat-cooked") =>
    itemBalances(db, meat, day).at;

  it("picked by name in 「รายการ」: one pooled meat, each place's balance follows it", () => {
    let db = add(fresh());
    db = move(db, "เนื้อรมควัน", centralPlace, saladaeng, "30");
    expect(last(db).values).toMatchObject({
      meatType: "meat-cooked",
      item: "เนื้อรมควัน",
      from: centralPlace,
      sku: "",
    });
    // Its line in the Daily Log goes by kg.
    expect(noteLine(db, last(db))).toContain("30 กก.");
    db = receiveAll(db);
    expect(at(db)).toEqual({
      [centralPlace]: 70,
      [saladaeng]: 30,
      [minburi]: 0,
      "pt-1": 0, // the seed's Paragon booth
    });
    db = receiveAll(move(db, "เนื้อรมควัน", saladaeng, minburi, "10"));
    expect(at(db)).toEqual({
      [centralPlace]: 70,
      [saladaeng]: 20,
      [minburi]: 10,
      "pt-1": 0, // the seed's Paragon booth
    });
    db = move(db, "เนื้อรมควัน", minburi, centralPlace, "4");
    expect(at(db)).toEqual({
      [centralPlace]: 74,
      [saladaeng]: 20,
      [minburi]: 6,
      "pt-1": 0, // the seed's Paragon booth
    });
    // The shop as a whole holds the same; each place's card ends on its balance.
    expect(stockCard(db, "meat-cooked", "all", day).balance).toBe(100);
    expect(stockCard(db, "meat-cooked", "all", day).rows).toHaveLength(1);
    expect(
      stockCard(db, "meat-cooked", centralPlace, day).rows.map((r) => r.qty),
    ).toEqual([100, -30, 4]);
    expect(stockCard(db, "meat-cooked", saladaeng, day).balance).toBe(20);
    expect(stockCard(db, "meat-cooked", minburi, day).balance).toBe(6);
    // A branch's own copy holds the moves out of and into it.
    expect(
      branchItem(scopeDatabase(db, [saladaeng]), saladaeng, "meat-cooked", day)
        .remaining,
    ).toBe(20);
  });

  it("moves raw meat too and leaves its moving average cost as it was", () => {
    const db = cookedSample();
    const before = itemBalances(db, "meat-cooked", day).at[centralPlace];
    const cost = unitCost(db, "meat-cooked");
    expect(cost).toBeGreaterThan(0);
    const moved = move(db, "เนื้อรมควัน", centralPlace, saladaeng, "1");
    expect(
      itemBalances(moved, "meat-cooked", day).at[centralPlace],
    ).toBeCloseTo(before - 1);
    expect(unitCost(moved, "meat-cooked")).toBe(cost);
    const raw = move(sampleData(day), "เนื้อ", centralPlace, saladaeng, "1");
    expect(last(raw).values.meatType).toBe("meat");
  });

  it("an old note from Foodiva still leaves the central warehouse", () => {
    const db = asOld(send(add(fresh())), { from: foodivaPlace });
    expect(at(db)).toEqual({
      [centralPlace]: 80,
      [saladaeng]: 20,
      [minburi]: 0,
      "pt-1": 0, // the seed's Paragon booth
    });
    expect(() =>
      mutate(
        db,
        owner,
        "entryEdit",
        {
          targetId: last(db).id,
          values: JSON.stringify({ to: centralPlace }),
          reason: "แก้",
        },
        "",
        day,
      ),
    ).toThrow("ที่เดียวกัน");
  });

  it("refuses a meat moved to where it is", () => {
    expect(() =>
      move(add(fresh()), "เนื้อรมควัน", saladaeng, saladaeng, "1"),
    ).toThrow("ที่เดียวกัน");
  });
});
