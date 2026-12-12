import { filled } from "../fixtures/ledger";
import { describe, expect, it } from "vitest";
import { withSku } from "../fixtures/catalogue";
import {
  adjustStock,
  branchItem,
  deleteLot,
  entries,
  itemBalances,
  liveEntries,
  logRows,
  mutate,
  removeSku,
  renameLot,
  seed,
  shopProject,
  skuCatalogue,
  stockCard,
  stockLines,
  stockSummary,
  undoGroup,
  type Actor,
  type Database,
} from "@/lib/store";
import { fields } from "@/lib/forms";
import { scopeDatabase } from "@/lib/role-scope";
import { sampleData } from "@/lib/store/demo";
import { liveLots } from "@/lib/store/derived";
import { noteLine } from "@/components/organisms/shared/noteText";

/* 2026-11-29: the Owner manages every figure: a PO's number and the whole PO, a balance of an
 * item at one place, a SKU deleted. */
const owner: Actor = { role: "owner" };
const saladaeng: Actor = { role: "branch", branch: "ศาลาแดง" };
const day = "2026-09-09";
const last = (db: Database) => db.entries.at(-1)!;
const po = (db: Database) =>
  mutate(db, owner, "purchase", { orderedKg: "10" }, "", day);

describe("a PO's number", () => {
  it("undoes renumberings in order and refuses to restore a number another PO now holds", () => {
    let d = po(po(structuredClone(seed)));
    const [first, second] = d.lots;
    d = renameLot(d, owner, first.id, "PO-A", day);
    const earlier = last(d).id;
    d = renameLot(d, owner, first.id, "PO-B", day);
    const latest = last(d).id;
    expect(() =>
      mutate(d, owner, "void", { targetId: earlier }, "", day),
    ).toThrow("ย้อนกลับการแก้ไขเลข PO ล่าสุดก่อน");
    d = renameLot(d, owner, second.id, "PO-A", day);
    expect(() =>
      mutate(d, owner, "void", { targetId: latest }, "", day),
    ).toThrow("ซ้ำกับ PO อื่น");
    d = renameLot(d, owner, second.id, "PO-C", day);
    d = mutate(d, owner, "void", { targetId: latest }, "", day);
    expect(d.lots[0].poId).toBe("PO-A");
    d = mutate(d, owner, "void", { targetId: earlier }, "", day);
    expect(d.lots[0].poId).toBe(first.poId);
  });

  it("is changed by a lotEdit the log lists, refused when another lot has it, and put back by its undo", () => {
    let d = po(po(structuredClone(seed)));
    const [first, second] = d.lots;
    d = renameLot(d, owner, first.id, "PO-ร้าน-01", day);
    expect(d.lots[0].poId).toBe("PO-ร้าน-01");
    expect(logRows(d, owner)[0]).toMatchObject({
      action: "jot",
      label: "แก้ไขเลข PO",
    });
    expect(() => renameLot(d, owner, second.id, " po-ร้าน-01 ", day)).toThrow(
      "ซ้ำกับ PO อื่น",
    );
    expect(() => renameLot(d, saladaeng, first.id, "X", day)).toThrow();
    // The next PO skips a number a renumbered one took.
    const taken = renameLot(d, owner, second.id, "PO-2026-0003", day);
    expect(po(taken).lots[2].poId).toBe("PO-2026-0004");
    const undone = mutate(d, owner, "void", { targetId: last(d).id }, "", day);
    expect(undone.lots[0].poId).toBe(first.poId);
    expect(logRows(undone, owner)[0].label).toBe("ย้อนกลับการแก้ไขเลข PO");
  });
});

describe("a whole PO deleted", () => {
  it("keeps a deleted round's last transfer number on its receipt in the Daily Log", () => {
    let d = sampleData("2026-10-31");
    const receipt = entries(d, "cmReceive")[0];
    expect(receipt).toBeDefined();
    const dispatchId = receipt.values.dispatchId;
    d = mutate(
      d,
      owner,
      "entryEdit",
      { targetId: dispatchId, values: '{"transferNumber":"TR-CORRECTED"}' },
      "",
      day,
    );
    expect(noteLine(d, receipt)).toContain("TR-CORRECTED");
    d = deleteLot(d, owner, receipt.lotId, day).db;
    expect(entries(d, "dispatch").some((e) => e.id === dispatchId)).toBe(false);
    expect(noteLine(d, receipt)).toContain("TR-CORRECTED");
    expect(noteLine(d, receipt)).not.toContain("ที่ลบไปแล้ว");
  });

  it("voids every live entry on it in one save, undone as one", () => {
    const d = sampleData("2026-10-31");
    const lot = liveLots(d).find(
      (l) =>
        l.kind === "shipment" &&
        liveEntries(d).filter((e) => e.lotId === l.id).length > 2,
    )!;
    const on = (db: Database) =>
      liveEntries(db).filter((e) => e.lotId === lot.id).length;
    const before = on(d);
    const { db: gone, group } = deleteLot(d, owner, lot.id, day, "ผิด");
    expect(on(gone)).toBe(0);
    expect(liveLots(gone).some((l) => l.id === lot.id)).toBe(false);
    expect(
      gone.entries
        .slice(d.entries.length)
        .every((e) => e.kind === "void" && e.values.group === group),
    ).toBe(true);
    const back = undoGroup(gone, owner, group, day);
    expect(on(back)).toBe(before);
    expect(liveLots(back).some((l) => l.id === lot.id)).toBe(true);
    expect(() => undoGroup(back, owner, group, day)).toThrow(
      "ไม่พบรายการที่จะย้อนกลับ",
    );
    expect(() => deleteLot(d, saladaeng, lot.id, day)).toThrow();
  });
});

describe("a balance of an item at one place", () => {
  it("is set by a stockAdjust of the balance, counted at the central warehouse and on a branch's sheet", () => {
    let d = structuredClone(seed);
    const at = (db: Database) =>
      stockLines(db, day).find((line) => line.sku === "MAT-0001")!.at;
    d = adjustStock(
      d,
      owner,
      { sku: "MAT-0001", place: "central", qty: "5", note: "นับจริง" },
      day,
    );
    expect(at(d).central).toBe(5);
    d = adjustStock(
      d,
      owner,
      { sku: "MAT-0001", place: "central", qty: "2", note: "นับจริง" },
      day,
    );
    expect(last(d).values).toMatchObject({ qty: "2", warehouse: "central" });
    expect(at(d).central).toBe(2);
    d = adjustStock(
      d,
      owner,
      { sku: "MAT-0001", place: "ศาลาแดง", qty: "7", note: "นับจริง" },
      day,
    );
    expect(last(d)).toMatchObject({ kind: "stockAdjust", branch: "ศาลาแดง" });
    expect(branchItem(d, "ศาลาแดง", "m1", day).remaining).toBe(7);
    // The branch receives it as a stock line, on its own copy the same figure.
    const copy = scopeDatabase(d, ["ศาลาแดง"]);
    expect(copy.entries.at(-1)?.values).toEqual({
      item: "กล่องบรรจุ",
      sku: "MAT-0001",
      warehouse: "ศาลาแดง",
      qty: "7",
    });
    expect(branchItem(copy, "ศาลาแดง", "m1", day).remaining).toBe(7);
    expect(scopeDatabase(d, ["มีนบุรี"]).entries).toEqual([]);
    expect(logRows(d, owner, "branch")[0].entry.kind).toBe("stockAdjust");
    expect(() =>
      adjustStock(
        d,
        owner,
        { sku: "MAT-0001", place: "central", qty: "x", note: "x" },
        day,
      ),
    ).toThrow("ใส่ยอดคงเหลือเป็นตัวเลข");
    expect(() =>
      mutate(
        d,
        owner,
        "stockAdjust",
        { item: "กล่องบรรจุ", warehouse: "central", qty: "1" },
        "",
        day,
      ),
    ).toThrow("ใส่เหตุผลการปรับยอด");
    expect(() =>
      mutate(
        d,
        saladaeng,
        "stockAdjust",
        { item: "กล่องบรรจุ", warehouse: "ศาลาแดง", qty: "1", note: "x" },
        "",
        day,
      ),
    ).toThrow("บัญชีนี้ไม่มีสิทธิ์จดรายการนี้");
    // Edited like any note, but not into another branch's warehouse.
    expect(() =>
      mutate(
        d,
        owner,
        "entryEdit",
        {
          targetId: last(d).id,
          values: '{"warehouse":"มีนบุรี"}',
          reason: "แก้",
        },
        "",
        day,
      ),
    ).toThrow("แก้เป็นคลังของสาขาอื่นไม่ได้");
  });
});

describe("a set balance", () => {
  const sku = "MAT-0001";
  const set = (db: Database, place: string, qty: string, date: string) =>
    adjustStock(db, owner, { sku, place, qty, note: "นับจริง" }, date);
  const buy = (db: Database, qty: string, date: string) =>
    mutate(
      db,
      owner,
      "expense",
      filled("expense", {
        itemType: "วัสดุบรรจุภัณฑ์",
        item: "กล่องบรรจุ",
        qty,
        purpose: "project",
        project: shopProject,
        warehouse: "central",
        amount: "100",
      }),
      "",
      date,
    );
  const central = (db: Database) =>
    stockLines(db, "2026-09-09").find((line) => line.sku === sku)!.at.central;

  it("holds at the central warehouse when an earlier day is set later", () => {
    let d = buy(structuredClone(seed), "794", "2026-09-01");
    expect(central(d)).toBe(794);
    d = set(d, "central", "5000", "2026-09-09");
    expect(central(d)).toBe(5000);
    d = set(d, "central", "4000", "2026-09-05");
    expect(central(d)).toBe(5000);
    // What moved between the two days counts after the earlier one, before the later.
    d = buy(d, "10", "2026-09-06");
    expect(central(d)).toBe(5000);
    expect(central(set(d, "central", "3", "2026-09-09"))).toBe(3);
    // A move after the last set balance counts on it, and so does one of its day saved
    // after it (2026-12-09).
    expect(central(buy(d, "10", "2026-09-09"))).toBe(5010);
  });

  // Received whole by the branch the same day (T10).
  const send = (db: Database, qty: string, date = "2026-09-09") => {
    const sent = mutate(
      db,
      owner,
      "transfer",
      { item: "กล่องบรรจุ", from: "central", to: "ศาลาแดง", qty },
      "",
      date,
    );
    return mutate(
      sent,
      { role: "branch", branch: "ศาลาแดง", actor: "owner" },
      "transferReceive",
      { transferId: last(sent).id, receiver: "ผู้รับ" },
      "",
      date,
    );
  };
  const at = (db: Database) => itemBalances(db, "m1", "2026-09-09").at;

  it("at the central warehouse is the balance when saved: a move of its day saved after it applies on top", () => {
    const d = send(
      set(structuredClone(seed), "central", "8", "2026-09-09"),
      "5",
    );
    expect(central(d)).toBe(3);
    expect(at(d)).toMatchObject({ central: 3, ศาลาแดง: 5 });
    expect(stockCard(d, "m1", "central", "2026-09-09").balance).toBe(3);
    expect(
      stockSummary(d, "m1", "central", "2026-09", "2026-09-09").closing,
    ).toBe(3);
  });

  it("takes in a move of its day saved before it", () => {
    const d = set(
      send(structuredClone(seed), "5"),
      "central",
      "8",
      "2026-09-09",
    );
    expect(at(d)).toMatchObject({ central: 8, ศาลาแดง: 5 });
  });

  it("keeps its place in the log when edited", () => {
    let d = send(set(structuredClone(seed), "central", "8", "2026-09-09"), "5");
    const count = entries(d, "stockAdjust")[0];
    d = mutate(
      d,
      owner,
      "entryEdit",
      { targetId: count.id, values: '{"qty":"10"}', reason: "นับใหม่" },
      "",
      "2026-09-09",
    );
    expect(at(d).central).toBe(5);
  });

  it("holds on a branch's sheet, shown as its own figure", () => {
    let d = set(structuredClone(seed), "ศาลาแดง", "50", "2026-09-09");
    d = set(d, "ศาลาแดง", "40", "2026-09-05");
    const at = (date: string) => branchItem(d, "ศาลาแดง", "m1", date);
    expect(at("2026-09-05")).toMatchObject({ adjusted: 40, remaining: 40 });
    expect(at("2026-09-09")).toMatchObject({
      opening: 40,
      adjusted: 10,
      remaining: 50,
      autoReceived: 0,
    });
    const copy = scopeDatabase(d, ["ศาลาแดง"]);
    expect(branchItem(copy, "ศาลาแดง", "m1", "2026-09-09").remaining).toBe(50);
  });
});

describe("a SKU deleted", () => {
  it("is offered nowhere new, still named, and put back", () => {
    let d = mutate(
      withSku(seed, "ตู้เย็น", day),
      owner,
      "expense",
      filled("expense", {
        itemType: "สินทรัพย์",
        item: "ตู้เย็น",
        qty: "1",
        purpose: "project",
        project: shopProject,
        warehouse: "central",
        amount: "100",
      }),
      "",
      day,
    );
    const sku = entries(d, "expense")[0].values.sku;
    const offered = (db: Database) =>
      fields("expense", db, owner)
        .find((f) => f.key === "item" && f.when?.({ itemType: "สินทรัพย์" }))!
        .options!.map((o) => o.hint);
    expect(offered(d)).toContain(sku);
    d = removeSku(d, owner, sku, true, day);
    expect(skuCatalogue(d).find((i) => i.sku === sku)).toMatchObject({
      name: "ตู้เย็น",
      removed: "1",
    });
    expect(offered(d)).not.toContain(sku);
    // A material's SKU is deleted in its own list.
    const gone = removeSku(d, owner, "MAT-0001", true, day);
    expect(skuCatalogue(gone).find((i) => i.sku === "MAT-0001")?.removed).toBe(
      "1",
    );
    d = removeSku(d, owner, sku, false, day);
    expect(offered(d)).toContain(sku);
  });
});
