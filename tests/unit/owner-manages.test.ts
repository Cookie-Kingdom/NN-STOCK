import { describe, expect, it, vi } from "vitest";
import {
  adjustStock,
  branchItem,
  branches,
  centralMeatStock,
  meatTypes,
  deleteLot,
  entries,
  listedDay,
  liveEntries,
  logRows,
  lotInfo,
  lotMeatType,
  materialList,
  meatTypeName,
  mutate,
  renameLot,
  seed,
  skuCatalogue,
  stockLines,
  undoGroup,
  visibleNotes,
  type Actor,
  type Database,
} from "@/lib/store";
import { fields } from "@/lib/forms";
import { scopeDatabase } from "@/lib/role-scope";
import { sampleData } from "@/lib/store/demo";
import { liveLots } from "@/lib/store/derived";
import { noteLine } from "@/components/organisms/shared/noteText";
import { Quantity } from "@/lib/units";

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
  /** Every kind of meat at คลังกลาง and at each branch, on a few days and today. */
  const stock = (db: Database) =>
    meatTypes(db.config).flatMap((type) => [
      centralMeatStock(db, type.id).milli,
      ...branches.flatMap((branch) =>
        ["2026-10-08", "2026-10-15", "2026-10-31"].map(
          (date) => branchItem(db, branch, type.id, date).remaining.milli,
        ),
      ),
    ]);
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

  it("lists the meat it left under the day it was deleted, counted from the first day", () => {
    const d = sampleData("2026-10-31");
    const lot = liveLots(d).find(
      (l) => l.kind === "shipment" && lotInfo(d, l.id).centralKg.isPositive(),
    )!;
    const smoked = entries(d, "smoked", lot.id)[0];
    expect(noteLine(d, smoked)).toContain(
      meatTypeName(d.config, lotMeatType(d, lot.id)),
    );
    const { db: gone } = deleteLot(d, owner, lot.id, day);
    const carried = entries(gone, "meatStock").find(
      (e) => e.date === "2020-01-01",
    )!;
    const saved = new Date(carried.at).toLocaleDateString("en-CA", {
      timeZone: "Asia/Bangkok",
    });
    expect(listedDay(carried)).toBe(saved);
    const days = visibleNotes(gone, owner).map(listedDay);
    expect(days).toEqual(days.toSorted().toReversed());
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
    // A PO is only a document (2026-12-18): the meat it brought stays, carried over on no PO.
    expect(stock(gone)).toEqual(stock(d));
    expect(liveLots(gone).some((l) => l.id === lot.id)).toBe(false);
    // One group: the voids, and the notes that carried the meat over.
    const added = gone.entries.slice(d.entries.length);
    expect(added.every((e) => e.values.group === group)).toBe(true);
    const carried = added.filter((e) => e.kind !== "void");
    expect(carried.length).toBeGreaterThan(0);
    expect(
      carried.every(
        (e) =>
          ["meatStock", "transfer"].includes(e.kind) &&
          !e.lotId &&
          e.values.note === `ยกยอดจาก PO ${lot.poId} ที่ถูกลบ`,
      ),
    ).toBe(true);
    const back = undoGroup(gone, owner, group, day);
    expect(on(back)).toBe(before);
    expect(stock(back)).toEqual(stock(d));
    expect(
      liveEntries(back).some(
        (e) => e.values.group === group && e.kind !== "void",
      ),
    ).toBe(false);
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
    expect(at(d).central).toEqual(Quantity.of(5, "กล่อง"));
    d = adjustStock(
      d,
      owner,
      { sku: "MAT-0001", place: "central", qty: "2", note: "นับจริง" },
      day,
    );
    expect(last(d).values).toMatchObject({ qty: "2", warehouse: "central" });
    expect(at(d).central).toEqual(Quantity.of(2, "กล่อง"));
    d = adjustStock(
      d,
      owner,
      { sku: "MAT-0001", place: "ศาลาแดง", qty: "7", note: "นับจริง" },
      day,
    );
    expect(last(d)).toMatchObject({ kind: "stockAdjust", branch: "ศาลาแดง" });
    expect(branchItem(d, "ศาลาแดง", "m1", day).remaining).toEqual(
      Quantity.of(7, "กล่อง"),
    );
    // The branch receives it as a stock line, on its own copy the same figure.
    const copy = scopeDatabase(d, ["ศาลาแดง"]);
    expect(copy.entries.at(-1)?.values).toEqual({
      item: "กล่องบรรจุ",
      sku: "MAT-0001",
      warehouse: "ศาลาแดง",
      qty: "7",
    });
    expect(branchItem(copy, "ศาลาแดง", "m1", day).remaining).toEqual(
      Quantity.of(7, "กล่อง"),
    );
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
        { targetId: last(d).id, values: '{"warehouse":"มีนบุรี"}' },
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
      {
        itemType: "วัสดุบรรจุภัณฑ์",
        item: "กล่องบรรจุ",
        qty,
        purpose: "company",
        warehouse: "central",
        amount: "100",
      },
      "",
      date,
    );
  const central = (db: Database) =>
    stockLines(db, "2026-09-09").find((line) => line.sku === sku)!.at.central;

  it("holds at the central warehouse when an earlier day is set later", () => {
    let d = buy(structuredClone(seed), "794", "2026-09-01");
    expect(central(d)).toEqual(Quantity.of(794, "กล่อง"));
    d = set(d, "central", "5000", "2026-09-09");
    expect(central(d)).toEqual(Quantity.of(5000, "กล่อง"));
    d = set(d, "central", "4000", "2026-09-05");
    expect(central(d)).toEqual(Quantity.of(5000, "กล่อง"));
    // What moved between the two days counts after the earlier one, before the later.
    d = buy(d, "10", "2026-09-06");
    expect(central(d)).toEqual(Quantity.of(5000, "กล่อง"));
    expect(central(set(d, "central", "3", "2026-09-09"))).toEqual(
      Quantity.of(3, "กล่อง"),
    );
    // A move typed after the last set balance counts on it, on its day too.
    expect(central(buy(d, "10", "2026-09-09"))).toEqual(
      Quantity.of(5010, "กล่อง"),
    );
  });

  it("gives what is sent the same day, and no more than it holds", () => {
    vi.useFakeTimers({ now: new Date("2026-09-09T03:00:00Z") });
    try {
      const later = () => vi.advanceTimersByTime(60_000);
      const send = (db: Database, from: string, to: string, qty: string) =>
        mutate(
          db,
          owner,
          "transfer",
          { item: "กล่องบรรจุ", from, to, qty, receive: "now" },
          "",
          "2026-09-09",
        );
      let d = set(structuredClone(seed), "central", "1000", "2026-09-09");
      later();
      expect(() => send(d, "central", "nn-x-prg", "2000")).toThrow(
        "ไม่พอ (มี 1,000 กล่อง)",
      );
      d = send(d, "central", "nn-x-prg", "100");
      const at = () =>
        stockLines(d, "2026-09-09").find((line) => line.sku === sku)!.at;
      expect(at().central).toEqual(Quantity.of(900, "กล่อง"));
      expect(at()["nn-x-prg"]).toEqual(Quantity.of(100, "กล่อง"));
      // A place read by its items' sheet (a branch, a project) goes the same way.
      later();
      d = set(d, "ศาลาแดง", "50", "2026-09-09");
      later();
      d = send(d, "ศาลาแดง", "central", "20");
      expect(branchItem(d, "ศาลาแดง", "m1", "2026-09-09").remaining).toEqual(
        Quantity.of(30, "กล่อง"),
      );
      expect(at().central).toEqual(Quantity.of(920, "กล่อง"));
    } finally {
      vi.useRealTimers();
    }
  });

  it("holds on a branch's sheet, shown as its own figure", () => {
    let d = set(structuredClone(seed), "ศาลาแดง", "50", "2026-09-09");
    d = set(d, "ศาลาแดง", "40", "2026-09-05");
    const at = (date: string) => branchItem(d, "ศาลาแดง", "m1", date);
    expect(at("2026-09-05")).toMatchObject({
      adjusted: Quantity.of(40, "กล่อง"),
      remaining: Quantity.of(40, "กล่อง"),
    });
    expect(at("2026-09-09")).toMatchObject({
      opening: Quantity.of(40, "กล่อง"),
      adjusted: Quantity.of(10, "กล่อง"),
      remaining: Quantity.of(50, "กล่อง"),
      autoReceived: Quantity.of(0, "กล่อง"),
    });
    const copy = scopeDatabase(d, ["ศาลาแดง"]);
    expect(branchItem(copy, "ศาลาแดง", "m1", "2026-09-09").remaining).toEqual(
      Quantity.of(50, "กล่อง"),
    );
  });
});

describe("a ledger item", () => {
  it("saves no code, is offered by name, and leaves the MAT- sequence alone", () => {
    let d = mutate(
      structuredClone(seed),
      owner,
      "expense",
      { itemType: "อุปกรณ์", item: "ตู้เย็น", qty: "1", amount: "100" },
      "",
      day,
    );
    expect(entries(d, "expense")[0].values.sku).toBe("");
    expect(skuCatalogue(d).some((i) => i.name === "ตู้เย็น")).toBe(false);
    const offered = fields("expense", d, owner)
      .find((f) => f.key === "item")!
      .options!.find((o) => o.value === "ตู้เย็น");
    expect(offered).toMatchObject({ value: "ตู้เย็น", label: "ตู้เย็น" });
    // A new material still gets the next MAT- code.
    const rows = materialList(d);
    const high = Math.max(...rows.map((m) => Number(m.sku.slice(4))));
    d = mutate(
      d,
      owner,
      "config",
      { materialList: JSON.stringify([...rows, { id: "new", name: "เชือก" }]) },
      "",
      day,
    );
    expect(skuCatalogue(d).find((i) => i.name === "เชือก")?.sku).toBe(
      `MAT-${String(high + 1).padStart(4, "0")}`,
    );
  });
});
