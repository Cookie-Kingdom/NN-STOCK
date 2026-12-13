import { describe, expect, it } from "vitest";
import { sampleData } from "@/lib/store/demo";
import { stockTypes } from "@/lib/store/derived";
import { itemBalances } from "@/lib/store/ledger";
import {
  branches,
  confirmCount,
  confirmedAdjusts,
  countLines,
  countStatus,
  editBlock,
  endedLeftovers,
  entries,
  followUps,
  mutate,
  stockCard,
  todos,
  transferStatus,
  voidBlock,
  type Actor,
  type Database,
  type Values,
} from "@/lib/store";

const today = "2026-12-07";
const owner: Actor = { role: "owner" };
const [saladaeng, minburi] = branches;
const branch = (point: string): Actor => ({ role: "branch", branch: point });
const base = sampleData(today);
const last = (db: Database) => db.entries.at(-1)!;
const count = (db: Database, by: Actor, values: Values, date = today) =>
  mutate(db, by, "stockCount", values, "", date);
const held = (db: Database, item: string, place: string) =>
  itemBalances(db, item, today).at[place];

describe("stockCount", () => {
  it("stamps the system's figure, the code and the name; the point is the account's", () => {
    const d = count(base, branch(minburi), {
      item: "m2",
      qty: "100",
      reason: "สูญหาย/ไม่ทราบสาเหตุ",
    });
    expect(last(d)).toMatchObject({
      kind: "stockCount",
      role: "branch",
      branch: minburi,
    });
    expect(last(d).values).toMatchObject({
      place: minburi,
      item: "m2",
      before: String(held(base, "m2", minburi)),
      sku: expect.stringMatching(/^MAT-/),
    });
    expect(last(d).values.itemName).toBeTruthy();
    // A branch counts only its own point.
    expect(() =>
      count(base, branch(minburi), {
        place: saladaeng,
        item: "m2",
        qty: "1",
        reason: "อื่น ๆ",
        note: "x",
      }),
    ).toThrow();
  });

  it("asks a reason for a difference or a damaged unit, a note for อื่น ๆ; none when it matches", () => {
    const system = String(held(base, "m1", saladaeng));
    expect(() =>
      count(base, branch(saladaeng), { item: "m1", qty: "0" }),
    ).toThrow("ใส่เหตุผลของส่วนต่าง");
    expect(() =>
      count(base, branch(saladaeng), { item: "m1", qty: system, damaged: "1" }),
    ).toThrow("ใส่เหตุผลของส่วนต่าง");
    expect(() =>
      count(base, branch(saladaeng), {
        item: "m1",
        qty: "0",
        reason: "อื่น ๆ",
      }),
    ).toThrow("ต้องใส่รายละเอียด");
    expect(() =>
      count(base, branch(saladaeng), {
        item: "m1",
        qty: "-1",
        reason: "อื่น ๆ",
        note: "x",
      }),
    ).toThrow();
    const matched = count(base, branch(saladaeng), { item: "m1", qty: system });
    expect(countStatus(matched, last(matched))).toBe("matched");
  });

  it("the Owner's count of a point is the point's, Owner · แทน; of the centre its own", () => {
    const d = count(base, owner, {
      place: saladaeng,
      item: "m2",
      qty: "1",
      reason: "ลืมจดยอดขาย",
    });
    expect(last(d)).toMatchObject({
      role: "branch",
      branch: saladaeng,
      actor: "owner",
    });
    expect(countLines(d, { point: saladaeng })[0].who).toBe(
      "Owner · แทน สาขาศาลาแดง",
    );
    const c = count(base, owner, {
      place: "central",
      item: "m1",
      qty: "3",
      reason: "นับผิดรอบก่อน",
    });
    expect(last(c)).toMatchObject({ role: "owner", branch: "" });
  });

  it("pending until the Owner confirms: the difference is added, never written over", () => {
    const before = held(base, "m2", minburi);
    let d = count(base, branch(minburi), {
      item: "m2",
      qty: String(before - 5),
      damaged: "2",
      reason: "เสียหาย/หมดอายุ",
    });
    const id = last(d).id;
    expect(countStatus(d, last(d))).toBe("pending");
    expect(held(d, "m2", minburi)).toBe(before);
    expect(followUps(d, {}, today).pendingCounts).toBe(1);
    expect(
      todos(d, owner, today).some((t) => t.text.includes("รอยืนยัน")),
    ).toBe(true);
    // Only the Owner confirms.
    expect(() => confirmCount(d, branch(minburi), id)).toThrow();
    d = confirmCount(d, owner, id);
    expect(last(d).values).toMatchObject({
      countId: id,
      delta: "1",
      qty: "-5",
      warehouse: minburi,
    });
    expect(
      countStatus(
        d,
        entries(d, "stockCount").find((e) => e.id === id)!,
      ),
    ).toBe("confirmed");
    expect(held(d, "m2", minburi)).toBe(before - 5);
    // A move after the count still adds on top: the adjustment is a change, not a balance.
    const card = stockCard(d, "m2", minburi, today);
    expect(card.rows.at(-1)).toMatchObject({ type: stockTypes.waste, qty: -5 });
    expect(confirmedAdjusts(d, { point: minburi })[0]).toMatchObject({
      qty: -5,
      place: minburi,
    });
    // Confirmed: neither the count nor the confirmation is edited; the count goes only once the
    // confirmation is deleted, which puts it back to pending.
    const countEntry = entries(d, "stockCount").find((e) => e.id === id)!;
    expect(editBlock(d, countEntry, owner)).toBeTruthy();
    expect(voidBlock(d, countEntry, owner)).toBeTruthy();
    expect(editBlock(d, last(d), owner)).toBeTruthy();
    expect(() => confirmCount(d, owner, id)).toThrow("ไม่ได้รอยืนยัน");
    const undone = mutate(
      d,
      owner,
      "void",
      { targetId: last(d).id, reason: "ผิด" },
      "",
      today,
    );
    expect(countStatus(undone, countEntry)).toBe("pending");
    expect(held(undone, "m2", minburi)).toBe(before);
  });

  it("the Owner sends it back (recountNote); a newer count supersedes it", () => {
    let d = count(base, branch(minburi), {
      item: "m2",
      qty: "1",
      reason: "สูญหาย/ไม่ทราบสาเหตุ",
    });
    const first = last(d);
    // A branch may not send a count back, on a new count or by an edit.
    expect(() =>
      count(base, branch(minburi), {
        item: "m2",
        qty: "1",
        reason: "อื่น ๆ",
        note: "x",
        recountNote: "x",
      }),
    ).toThrow();
    const ask = (by: Actor) =>
      mutate(
        d,
        by,
        "entryEdit",
        {
          targetId: first.id,
          values: JSON.stringify({ recountNote: "นับใหม่" }),
        },
        "",
        today,
      );
    expect(() => ask(branch(minburi))).toThrow("เฉพาะ Owner");
    d = ask(owner);
    const read = () => entries(d, "stockCount").find((e) => e.id === first.id)!;
    expect(countStatus(d, read())).toBe("recount");
    expect(() => confirmCount(d, owner, first.id)).toThrow();
    expect(
      todos(d, branch(minburi), today).some((t) =>
        t.text.startsWith("ให้นับใหม่"),
      ),
    ).toBe(true);
    d = count(d, branch(minburi), {
      item: "m2",
      qty: "2",
      reason: "สูญหาย/ไม่ทราบสาเหตุ",
    });
    expect(countStatus(d, read())).toBe("superseded");
    expect(countLines(d, { point: minburi }).map((l) => l.status)).toEqual([
      "pending",
      "superseded",
    ]);
  });

  it("a confirmed count of meat at the centre moves the centre's meat", () => {
    const meat = "meat";
    const was = held(base, meat, "central");
    let d = count(base, owner, {
      place: "central",
      item: meat,
      qty: String(was + 2),
      reason: "นับผิดรอบก่อน",
    });
    d = confirmCount(d, owner, last(d).id);
    expect(held(d, meat, "central")).toBeCloseTo(was + 2);
  });
});

describe("transfers to any point (2026-12-13)", () => {
  const send = (db: Database, values: Values, date = today) =>
    mutate(
      db,
      owner,
      "transfer",
      { item: "ถุงกระดาษ", from: "central", qty: "10", ...values },
      "",
      date,
    );

  it("a booth receives too; a short receipt says why; the status follows the receipt", () => {
    let d = send(base, { to: "pt-1" });
    const sent = last(d);
    expect(sent.values).toMatchObject({
      receipt: "1",
      transferNumber: expect.stringMatching(/^MV-2026-/),
    });
    expect(transferStatus(d, sent)).toMatchObject({
      status: "wait",
      received: null,
    });
    const booth: Actor = { role: "branch", branch: "pt-1" };
    const receive = (values: Values) =>
      mutate(
        d,
        booth,
        "transferReceive",
        { transferId: sent.id, receiver: "ก้อย", ...values },
        "",
        today,
      );
    expect(() => receive({ receivedQty: "8" })).toThrow(
      "รับไม่ครบ ต้องใส่เหตุผล",
    );
    d = receive({ receivedQty: "8", note: "ถุงขาด 2" });
    expect(transferStatus(d, sent)).toMatchObject({
      status: "bad",
      received: 8,
      reason: "ถุงขาด 2",
    });
  });

  it("a point that ended takes nothing new", () => {
    expect(() => send(base, { to: "pt-2" })).toThrow("จุดขายนี้จบแล้ว");
  });

  it("an ended booth that still holds stock is listed with what it holds", () => {
    const old = sampleData("2026-11-10");
    const d = mutate(
      old,
      owner,
      "transfer",
      { item: "ถุงกระดาษ", from: "central", to: "pt-2", qty: "50" },
      "",
      "2026-10-11",
    );
    const got = mutate(
      d,
      { role: "branch", branch: "pt-2", actor: "owner" },
      "transferReceive",
      { transferId: last(d).id, receiver: "x" },
      "",
      "2026-10-11",
    );
    const left = endedLeftovers(got, today);
    expect(left.map((l) => l.point.id)).toContain("pt-2");
    expect(followUps(got, {}, today).leftovers).toContain("บูธ Central World");
  });
});

describe("review fixes (2026-12-13)", () => {
  it("a backdated count of the centre's meat stamps the balance of its own day", () => {
    const at = (db: Database) =>
      last(
        count(
          db,
          owner,
          {
            place: "central",
            item: "meat",
            qty: "0",
            reason: "อื่น ๆ",
            note: "x",
          },
          "2026-12-05",
        ),
      ).values.before;
    const later = mutate(
      base,
      owner,
      "transfer",
      { meatType: "meat", from: "central", to: saladaeng, qty: "5" },
      "",
      today,
    );
    expect(at(later)).toBe(at(base));
  });

  it("the Owner checks an older short receipt that has no reason", () => {
    let d = mutate(
      base,
      owner,
      "transfer",
      { item: "ถุงกระดาษ", from: "central", to: saladaeng, qty: "10" },
      "",
      today,
    );
    d = mutate(
      d,
      branch(saladaeng),
      "transferReceive",
      { transferId: last(d).id, receiver: "x", receivedQty: "8", note: "ขาด" },
      "",
      today,
    );
    const receipt = last(d);
    // Saved before the rule: no reason.
    receipt.values.note = "";
    const checked = mutate(
      d,
      owner,
      "entryEdit",
      {
        targetId: receipt.id,
        values: JSON.stringify({ checkNote: "ตรวจแล้ว" }),
        reason: "ตรวจ",
      },
      "",
      today,
    );
    expect(
      entries(checked, "transferReceive").find((e) => e.id === receipt.id)!
        .values.checkNote,
    ).toBe("ตรวจแล้ว");
  });

  it("only a booth that ended lists its leftovers, not a delivery point with an end day", () => {
    const d = structuredClone(base);
    const list = JSON.parse(d.config.projects);
    list[0].points[1].to = "2026-12-01";
    d.config.projects = JSON.stringify(list);
    expect(endedLeftovers(d, today).map((l) => l.point.id)).not.toContain(
      minburi,
    );
  });

  it("an edit does not turn a set balance into a count's confirmation", () => {
    let d = count(base, branch(minburi), {
      item: "m2",
      qty: "1",
      reason: "อื่น ๆ",
      note: "x",
    });
    const countId = last(d).id;
    d = mutate(
      d,
      owner,
      "stockAdjust",
      { item: "ถุงกระดาษ", warehouse: "central", qty: "5", note: "นับ" },
      "",
      today,
    );
    expect(() =>
      mutate(
        d,
        owner,
        "entryEdit",
        { targetId: last(d).id, values: JSON.stringify({ countId }) },
        "",
        today,
      ),
    ).toThrow();
  });
});
