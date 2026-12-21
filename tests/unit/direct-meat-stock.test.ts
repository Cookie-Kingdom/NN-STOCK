import { describe, expect, it } from "vitest";
import {
  branchItem,
  directMeatStock,
  centralMeatStock,
  editMeatStock,
  meatTypes,
  entries,
  ledgerRows,
  meatStock,
  mutate,
  pendingTransfers,
  seed,
  type Actor,
  type Database,
} from "@/lib/store";
import { sampleData } from "@/lib/store/demo";
import { scopeDatabase } from "@/lib/role-scope";
import { accountById } from "@/lib/accounts";
import {
  appendState,
  openLocalDb,
  readState,
  replaceState,
  saveState,
} from "@/lib/local-db.server";
import { Weight } from "@/lib/units";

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
const send = (db: Database, receive = "now") =>
  mutate(
    db,
    owner,
    "transfer",
    { meatType: "meat-cooked", qty: "20", to: branch.branch!, receive },
    "",
    day,
  );
const last = (db: Database) => db.entries.at(-1)!;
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
  it("persists owner stock and accepts the branch receipt through the existing server boundary", () => {
    const local = openLocalDb(":memory:");
    try {
      replaceState(local, fresh());
      const sent = send(add(fresh()), "confirm");
      const saved = saveState(
        local,
        accountById("owner")!,
        sent,
        readState(local).revision,
      );
      const scoped = scopeDatabase(saved.payload, [branch.branch!]);
      const receipt = mutate(
        scoped,
        branch,
        "transferReceive",
        { transferId: last(sent).id },
        "",
        day,
      );
      const persisted = appendState(
        local,
        accountById("saladaeng")!,
        [last(receipt)],
        [],
        saved.revision,
      );
      expect(
        branchItem(persisted.payload, branch.branch!, "meat-cooked", day)
          .remaining,
      ).toEqual(Weight.of(20));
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
    expect(directMeatStock(db, "meat-cooked")).toEqual(Weight.of(87.5));
    expect(db.lots).toEqual([]);
    expect(ledgerRows(db)).toEqual([]);
    expect(meatStock(db)).toEqual(meatStock(fresh()));
    expect(directMeatStock(db, "meat-cooked", "2026-09-08")).toEqual(
      Weight.of(0),
    );
    expect(directMeatStock(db, "meat-cut")).toEqual(Weight.of(0));
  });

  it("applies edits, deletes and restores through append-only history", () => {
    const db = add(fresh());
    const id = last(db).id;
    const edited = mutate(
      db,
      owner,
      "entryEdit",
      { targetId: id, values: JSON.stringify({ qty: "80" }) },
      "",
      day,
    );
    expect(directMeatStock(edited, "meat-cooked")).toEqual(Weight.of(80));
    const deleted = mutate(edited, owner, "void", { targetId: id }, "", day);
    expect(directMeatStock(deleted, "meat-cooked")).toEqual(Weight.of(0));
    const restored = mutate(
      deleted,
      owner,
      "void",
      { targetId: last(deleted).id },
      "",
      day,
    );
    expect(directMeatStock(restored, "meat-cooked")).toEqual(Weight.of(80));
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

  it("moves direct stock immediately and preserves branch scoping", () => {
    const db = send(add(fresh()));
    expect(directMeatStock(db, "meat-cooked")).toEqual(Weight.of(80));
    expect(
      branchItem(db, branch.branch!, "meat-cooked", day).remaining,
    ).toEqual(Weight.of(20));
    const scoped = scopeDatabase(db, [branch.branch!]);
    expect(entries(scoped, "meatStock")).toHaveLength(0);
    expect(entries(scoped, "transfer")[0].values.meatType).toBe("meat-cooked");
    expect(
      branchItem(scoped, branch.branch!, "meat-cooked", day).remaining,
    ).toEqual(Weight.of(20));
  });

  it("waits for confirmation and applies on the receipt date", () => {
    const db = send(add(fresh()), "confirm");
    expect(directMeatStock(db, "meat-cooked")).toEqual(Weight.of(80));
    expect(
      branchItem(db, branch.branch!, "meat-cooked", day).remaining,
    ).toEqual(Weight.of(0));
    expect(pendingTransfers(db, branch.branch!)).toHaveLength(1);
    const received = mutate(
      db,
      branch,
      "transferReceive",
      { transferId: last(db).id },
      "",
      "2026-09-10",
    );
    expect(
      branchItem(received, branch.branch!, "meat-cooked", day).remaining,
    ).toEqual(Weight.of(0));
    expect(
      branchItem(received, branch.branch!, "meat-cooked", "2026-09-10")
        .remaining,
    ).toEqual(Weight.of(20));
    expect(
      branchItem(
        scopeDatabase(received, [branch.branch!]),
        branch.branch!,
        "meat-cooked",
        "2026-09-10",
      ).remaining,
    ).toEqual(Weight.of(20));
    expect(pendingTransfers(received, branch.branch!)).toHaveLength(0);
  });

  it("keeps meat kinds separate after renaming a kind", () => {
    const configured = mutate(
      fresh(),
      owner,
      "config",
      {
        meatTypes: JSON.stringify([
          ...meatTypes(seed.config),
          { id: "meat-cut", name: "สันคอ", stage: "cooked" },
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
          { id: "meat-cut", name: "สันคอใหม่", stage: "cooked" },
        ]),
      },
      "",
      day,
    );
    expect(directMeatStock(renamed, "meat-cooked")).toEqual(Weight.of(100));
    expect(directMeatStock(renamed, "meat-cut")).toEqual(Weight.of(30));
    const sent = mutate(
      renamed,
      owner,
      "transfer",
      { meatType: "meat-cut", qty: "10", to: branch.branch!, receive: "now" },
      "",
      day,
    );
    expect(branchItem(sent, branch.branch!, "meat-cut", day).remaining).toEqual(
      Weight.of(10),
    );
    expect(
      branchItem(sent, branch.branch!, "meat-cooked", day).remaining,
    ).toEqual(Weight.of(0));
  });

  it("moves meat from a branch back to the central warehouse", () => {
    const db = mutate(
      send(add(fresh())),
      owner,
      "transfer",
      {
        meatType: "meat-cooked",
        qty: "5",
        from: branch.branch!,
        to: "central",
      },
      "",
      day,
    );
    expect(directMeatStock(db, "meat-cooked")).toEqual(Weight.of(85));
    expect(
      branchItem(db, branch.branch!, "meat-cooked", day).remaining,
    ).toEqual(Weight.of(15));
  });

  it("moves meat between branches: leaves at once, arrives on receipt", () => {
    const other = "มีนบุรี";
    const db = mutate(
      send(add(fresh())),
      owner,
      "transfer",
      {
        meatType: "meat-cooked",
        qty: "8",
        from: branch.branch!,
        to: other,
        receive: "confirm",
      },
      "",
      day,
    );
    expect(directMeatStock(db, "meat-cooked")).toEqual(Weight.of(80));
    expect(
      branchItem(db, branch.branch!, "meat-cooked", day).remaining,
    ).toEqual(Weight.of(12));
    expect(branchItem(db, other, "meat-cooked", day).remaining).toEqual(
      Weight.of(0),
    );
    const received = mutate(
      db,
      { role: "branch", branch: other },
      "transferReceive",
      { transferId: last(db).id },
      "",
      "2026-09-10",
    );
    expect(
      branchItem(received, other, "meat-cooked", "2026-09-10").remaining,
    ).toEqual(Weight.of(8));
    expect(
      branchItem(received, branch.branch!, "meat-cooked", "2026-09-10")
        .remaining,
    ).toEqual(Weight.of(12));
  });

  it("stores central as the source and reads an old Foodiva source as central", () => {
    const db = send(add(fresh()));
    expect(last(db).values.from).toBe("central");
    const legacy = structuredClone(db);
    last(legacy).values.from = "foodiva";
    expect(directMeatStock(legacy, "meat-cooked")).toEqual(Weight.of(80));
    const edited = mutate(
      legacy,
      owner,
      "entryEdit",
      { targetId: last(legacy).id, values: JSON.stringify({ qty: "10" }) },
      "",
      day,
    );
    expect(directMeatStock(edited, "meat-cooked")).toEqual(Weight.of(90));
    expect(entries(edited, "transfer")[0].values.from).toBe("central");
  });

  it("refuses the same place as source and destination", () => {
    expect(() =>
      mutate(
        send(add(fresh())),
        owner,
        "transfer",
        {
          meatType: "meat-cooked",
          qty: "5",
          from: branch.branch!,
          to: branch.branch!,
        },
        "",
        day,
      ),
    ).toThrow("ที่เดียวกัน");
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
  kg: String(centralMeatStock(db, "meat-cooked").value),
  note: "",
  previousName: meatTypes(db.config).find((type) => type.id === "meat-cooked")!
    .name,
  previousKg: String(centralMeatStock(db, "meat-cooked").value),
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
    expect(centralMeatStock(changed, "meat-cooked")).toEqual(Weight.of(120));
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
    expect(centralMeatStock(changed, "meat-cooked")).toEqual(Weight.of(80));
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
    expect(centralMeatStock(changed, "meat-cooked")).toEqual(Weight.of(0));
    expect(
      changed.entries.slice(db.entries.length).map((entry) => entry.kind),
    ).toEqual(["config", "meatStock"]);
  });

  it("adjusts the aggregate of PO and direct stock without changing PO quantities or costs", () => {
    const db = add(cookedSample(), "10");
    expect(
      centralMeatStock(db, "meat-cooked")
        .minus(directMeatStock(db, "meat-cooked"))
        .isPositive(),
    ).toBe(true);
    const before = meatStock(db);
    const changed = editMeatStock(
      db,
      owner,
      "meat-cooked",
      rowInput(db, { kg: "5", note: "ตรวจนับ" }),
      day,
    );
    expect(centralMeatStock(changed, "meat-cooked")).toEqual(Weight.of(5));
    expect(meatStock(changed)).toEqual(before);
    expect(ledgerRows(changed)).toEqual(ledgerRows(db));
  });

  it("adjusts the direct row alone while keeping the separate PO balance intact", () => {
    const db = add(cookedSample(), "10");
    const poKg = centralMeatStock(db, "meat-cooked").minus(
      directMeatStock(db, "meat-cooked"),
    );
    expect(poKg.isPositive()).toBe(true);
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
    expect(directMeatStock(changed, "meat-cooked")).toEqual(Weight.of(5));
    expect(centralMeatStock(changed, "meat-cooked")).toEqual(
      poKg.plus(Weight.of(5)),
    );
    expect(meatStock(changed)).toEqual(before);
  });

  it("renames an existing negative direct balance without requiring a quantity correction", () => {
    // Old data saved before a balance could not go below zero (balanceBlock refuses it now).
    const db = add(fresh(), "10");
    last(db).values.qty = "-10";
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
    expect(directMeatStock(changed, "meat-cooked")).toEqual(Weight.of(-10));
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
          { id: "meat-cut", name: "สันคอ", stage: "cooked" },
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
          { id: "meat-new", name: "เนื้อใหม่", stage: "cooked" },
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
    expect(centralMeatStock(changed, "meat-new")).toEqual(Weight.of(30));
    expect(
      meatTypes(changed.config).find((type) => type.id === "meat-new")?.code,
    ).toBeTruthy();
    expect(changed.lots).toEqual([]);
    expect(db.entries).toEqual([]);
  });
});
