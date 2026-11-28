import { describe, expect, it } from "vitest";
import {
  branchItem,
  directMeatStock,
  entries,
  ledgerRows,
  meatStock,
  mutate,
  pendingTransfers,
  seed,
  type Actor,
  type Database,
} from "@/lib/store";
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
    { meatType: "meat", qty, note: "นับสต๊อกจริง" },
    "",
    date,
  );
const send = (db: Database, receive = "now") =>
  mutate(
    db,
    owner,
    "transfer",
    { meatType: "meat", qty: "20", to: branch.branch!, receive },
    "",
    day,
  );
const last = (db: Database) => db.entries.at(-1)!;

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
        branchItem(persisted.payload, branch.branch!, "meat", day).remaining,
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
    expect(directMeatStock(db, "meat")).toBe(87.5);
    expect(db.lots).toEqual([]);
    expect(ledgerRows(db)).toEqual([]);
    expect(meatStock(db)).toEqual(meatStock(fresh()));
    expect(directMeatStock(db, "meat", "2026-09-08")).toBe(0);
    expect(directMeatStock(db, "meat-cut")).toBe(0);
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
    expect(directMeatStock(edited, "meat")).toBe(80);
    const deleted = mutate(edited, owner, "void", { targetId: id }, "", day);
    expect(directMeatStock(deleted, "meat")).toBe(0);
    const restored = mutate(
      deleted,
      owner,
      "void",
      { targetId: last(deleted).id },
      "",
      day,
    );
    expect(directMeatStock(restored, "meat")).toBe(80);
    expect(restored.entries[0].values.qty).toBe("100");
  });

  it.each(["", "0", "-0", "NaN", "Infinity", "1e3", "0x10", "--1", "- 1"])(
    "rejects invalid delta %s",
    (qty) => {
      expect(() => add(fresh(), qty)).toThrow();
    },
  );

  it("requires a reason, an existing kind of meat and an owner", () => {
    const v = { meatType: "meat", qty: "10", note: "รับเข้า" };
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
    expect(directMeatStock(db, "meat")).toBe(80);
    expect(branchItem(db, branch.branch!, "meat", day).remaining).toBe(20);
    const scoped = scopeDatabase(db, [branch.branch!]);
    expect(entries(scoped, "meatStock")).toHaveLength(0);
    expect(entries(scoped, "transfer")[0].values.meatType).toBe("meat");
    expect(branchItem(scoped, branch.branch!, "meat", day).remaining).toBe(20);
  });

  it("waits for confirmation and applies on the receipt date", () => {
    const db = send(add(fresh()), "confirm");
    expect(directMeatStock(db, "meat")).toBe(80);
    expect(branchItem(db, branch.branch!, "meat", day).remaining).toBe(0);
    expect(pendingTransfers(db, branch.branch!)).toHaveLength(1);
    const received = mutate(
      db,
      branch,
      "transferReceive",
      { transferId: last(db).id },
      "",
      "2026-09-10",
    );
    expect(branchItem(received, branch.branch!, "meat", day).remaining).toBe(0);
    expect(
      branchItem(received, branch.branch!, "meat", "2026-09-10").remaining,
    ).toBe(20);
    expect(
      branchItem(
        scopeDatabase(received, [branch.branch!]),
        branch.branch!,
        "meat",
        "2026-09-10",
      ).remaining,
    ).toBe(20);
    expect(pendingTransfers(received, branch.branch!)).toHaveLength(0);
  });

  it("keeps meat kinds separate after renaming a kind", () => {
    const configured = mutate(
      fresh(),
      owner,
      "config",
      {
        meatTypes: JSON.stringify([
          { id: "meat", name: "เนื้อ" },
          { id: "meat-cut", name: "สันคอ" },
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
          { id: "meat", name: "เนื้อ" },
          { id: "meat-cut", name: "สันคอใหม่" },
        ]),
      },
      "",
      day,
    );
    expect(directMeatStock(renamed, "meat")).toBe(100);
    expect(directMeatStock(renamed, "meat-cut")).toBe(30);
    const sent = mutate(
      renamed,
      owner,
      "transfer",
      { meatType: "meat-cut", qty: "10", to: branch.branch!, receive: "now" },
      "",
      day,
    );
    expect(branchItem(sent, branch.branch!, "meat-cut", day).remaining).toBe(
      10,
    );
    expect(branchItem(sent, branch.branch!, "meat", day).remaining).toBe(0);
  });

  it("rejects direct transfers with no destination or quantity", () => {
    expect(() =>
      mutate(
        fresh(),
        owner,
        "transfer",
        { meatType: "meat", qty: "10", to: "central" },
        "",
        day,
      ),
    ).toThrow();
    expect(() =>
      mutate(
        fresh(),
        owner,
        "transfer",
        { meatType: "meat", qty: "0", to: branch.branch! },
        "",
        day,
      ),
    ).toThrow();
  });
});
