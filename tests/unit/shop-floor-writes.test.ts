/** P1-B (T09–T12) and T15: the write rules of `mutate` for drafts, receipts, counts, edit
 *  reasons, the Owner jotting for a branch and dated recipes and GP. The readers are tested
 *  apart. */
import { describe, expect, it } from "vitest";
import { filled } from "../fixtures/ledger";
import {
  adjustStock,
  branchItem,
  entries,
  entryBy,
  mutate,
  productMoney,
  products,
  salesChannels,
  seed,
  shopProject,
  type Actor,
  type Database,
  type Values,
} from "@/lib/store";
import { channelGpVersions } from "@/lib/store/model";
import { skuCatalogue } from "@/lib/store/ledger";
import { fields, mustFill } from "@/lib/forms";
import { today } from "@/lib/format";

const owner: Actor = { role: "owner" };
const saladaeng: Actor = { role: "branch", branch: "ศาลาแดง" };
const minburi: Actor = { role: "branch", branch: "มีนบุรี" };
const forSaladaeng: Actor = { ...saladaeng, actor: "owner" };
const day = "2026-09-09";
const last = (db: Database) => db.entries.at(-1)!;
const buy = (db: Database, qty: string, date = "2026-09-01") =>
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
    }),
    "",
    date,
  );
const stocked = () => buy(structuredClone(seed), "100");
const send = (db: Database, values: Values = {}, date = day) =>
  mutate(
    db,
    owner,
    "transfer",
    {
      item: "กล่องบรรจุ",
      from: "central",
      to: "ศาลาแดง",
      qty: "10",
      ...values,
    },
    "",
    date,
  );
const receive = (db: Database, by: Actor, values: Values, date = day) =>
  mutate(db, by, "transferReceive", values, "", date);
const edit = (db: Database, by: Actor, targetId: string, values: Values) =>
  mutate(
    db,
    by,
    "entryEdit",
    { targetId, values: JSON.stringify(values), reason: "แก้" },
    "",
    day,
  );
/** A move or a receipt as it reads now, its edits laid over. */
const live = (db: Database, id: string) =>
  [...entries(db, "transfer"), ...entries(db, "transferReceive")].find(
    (e) => e.id === id,
  )!;

describe("T09: receiving an existing item, and a move kept as a draft", () => {
  it("5 more of an existing item take its code: no new one", () => {
    const d = stocked();
    const codes = skuCatalogue(d).length;
    const more = buy(d, "5", day);
    expect(last(more).values.sku).toBe("MAT-0001");
    expect(skuCatalogue(more)).toHaveLength(codes);
  });

  it("a draft saves with anything left empty, and is never numbered or waits for a receipt", () => {
    const d = stocked();
    expect(() => send(d, { to: "", qty: "" })).toThrow("เลือกปลายทาง");
    const draft = send(d, { to: "", qty: "", draft: "1" });
    expect(last(draft).values).toMatchObject({ draft: "1", to: "", qty: "" });
    expect(last(draft).values.receipt).toBeUndefined();
    expect(last(draft).values.transferNumber).toBeUndefined();
    // A whole one too: still a draft, so nothing to receive.
    const whole = send(d, { draft: "1" });
    expect(last(whole).values).toMatchObject({ draft: "1", qty: "10" });
    expect(last(whole).values.receipt).toBeUndefined();
    expect(() =>
      receive(whole, saladaeng, { transferId: last(whole).id }),
    ).toThrow("ไม่พบรายการย้ายที่รอสาขานี้ยืนยันรับ");
  });

  it("the form's must-fill rule skips a draft", () => {
    const qty = fields("transfer", seed, owner).find((f) => f.key === "qty")!;
    expect(mustFill("transfer", qty)).toBe(true);
    expect(mustFill("transfer", qty, { draft: "1" })).toBe(false);
  });

  it("an edit keeps a draft a draft; confirming clears it and stamps the receipt", () => {
    let d = send(stocked(), { qty: "", draft: "1" });
    const id = last(d).id;
    d = edit(d, owner, id, { qty: "4" });
    expect(live(d, id).values).toMatchObject({ draft: "1", qty: "4" });
    // Confirmed whole only.
    expect(() => edit(d, owner, id, { qty: "", draft: "" })).toThrow(
      "กรอกจำนวน",
    );
    d = edit(d, owner, id, { draft: "" });
    expect(last(d).values).toMatchObject({ "to.draft": "", "to.receipt": "1" });
    expect(live(d, id).values).toMatchObject({
      draft: "",
      receipt: "1",
      transferNumber: "MV-2026-0001",
    });
    // Confirmed, it is not kept as a draft again.
    expect(() => edit(d, owner, id, { draft: "1" })).toThrow(
      "ย้ายของที่ยืนยันแล้วเก็บเป็นร่างไม่ได้",
    );
  });
});

describe("T10: sent 10, received 9", () => {
  it("a move to a branch is numbered and waits for its receipt; one into the central warehouse does not", () => {
    let d = send(stocked());
    expect(last(d).values).toMatchObject({
      receipt: "1",
      transferNumber: "MV-2026-0001",
    });
    d = send(d);
    expect(last(d).values.transferNumber).toBe("MV-2026-0002");
    // Numbered by its own year.
    expect(last(send(d, {}, "2025-12-31")).values.transferNumber).toBe(
      "MV-2025-0001",
    );
    // Into the central warehouse: numbered too, but it waits for no receipt.
    const back = send(d, { from: "ศาลาแดง", to: "central", qty: "1" });
    expect(last(back).values.receipt).toBeUndefined();
    expect(last(back).values.transferNumber).toBe("MV-2026-0003");
    // An edit keeps both.
    const id = entries(d, "transfer")[0].id;
    const edited = edit(d, owner, id, { qty: "8" });
    expect(live(edited, id).values).toMatchObject({
      qty: "8",
      receipt: "1",
      transferNumber: "MV-2026-0001",
    });
  });

  it("the branch receives what arrived, with who took it; empty is all of it", () => {
    const d = send(stocked());
    const transferId = last(d).id;
    const got = receive(d, saladaeng, {
      transferId,
      receivedQty: "9",
      receiver: "สมชาย",
      note: "กล่องบุบ 1",
    });
    expect(last(got)).toMatchObject({
      kind: "transferReceive",
      role: "branch",
      branch: "ศาลาแดง",
      values: { transferId, receivedQty: "9", receiver: "สมชาย" },
    });
    expect(last(got).values.missing).toBeUndefined();
    const whole = receive(d, saladaeng, { transferId, receiver: "สมชาย" });
    expect(last(whole).values.receivedQty).toBe("10");
    // Nothing arrived is a receipt too.
    expect(
      last(
        receive(d, saladaeng, {
          transferId,
          receivedQty: "0",
          note: "ของหาย",
        }),
      ).values.receivedQty,
    ).toBe("0");
  });

  it("refuses more than was sent, a second receipt, another branch's move and the Owner's check", () => {
    const d = send(stocked());
    const transferId = last(d).id;
    expect(() =>
      receive(d, saladaeng, { transferId, receivedQty: "11" }),
    ).toThrow("จำนวนที่รับมากกว่าจำนวนที่ส่งไม่ได้");
    expect(() =>
      receive(d, saladaeng, { transferId, receivedQty: "-1" }),
    ).toThrow("ใส่เป็นตัวเลข 0 ขึ้นไป");
    const got = receive(d, saladaeng, { transferId });
    expect(() => receive(got, saladaeng, { transferId })).toThrow(
      "รายการนี้ยืนยันรับแล้ว",
    );
    expect(() => receive(d, minburi, { transferId })).toThrow(
      "ไม่พบรายการย้ายที่รอสาขานี้ยืนยันรับ",
    );
    expect(() =>
      receive(d, saladaeng, { transferId, checkNote: "ครบ" }),
    ).toThrow("ผลตรวจส่วนต่างให้ Owner ใส่โดยแก้ไขรายการรับ");
    // The Owner's own account jots none: it receives for a branch (T12).
    expect(() => receive(d, owner, { transferId })).toThrow(
      "บัญชีนี้ไม่มีสิทธิ์จดรายการนี้",
    );
    // A deleted move takes none.
    const gone = mutate(
      d,
      owner,
      "void",
      { targetId: transferId, reason: "ส่งผิด" },
      "",
      day,
    );
    expect(() => receive(gone, saladaeng, { transferId })).toThrow(
      "ไม่พบรายการย้ายที่รอสาขานี้ยืนยันรับ",
    );
  });

  it("a received move keeps what its receipt counts on; one not yet received follows its destination", () => {
    const d = send(stocked());
    const id = last(d).id;
    const got = receive(d, saladaeng, {
      transferId: id,
      receivedQty: "9",
      note: "กล่องบุบ 1",
    });
    for (const values of <Values[]>[
      { qty: "8" },
      { to: "มีนบุรี" },
      { from: "มีนบุรี", to: "central" },
      { from: "มีนบุรี" },
    ])
      expect(
        () => edit(got, owner, id, values),
        JSON.stringify(values),
      ).toThrow("ลบการรับก่อนแก้");
    expect(live(edit(got, owner, id, { note: "x" }), id).values.note).toBe("x");
    // Not received yet: to another branch it still waits, to the central one it arrives at once.
    const other = edit(d, owner, id, { to: "มีนบุรี" });
    expect(live(other, id).values).toMatchObject({
      to: "มีนบุรี",
      receipt: "1",
      transferNumber: "MV-2026-0001",
    });
    const central = edit(d, owner, id, { from: "ศาลาแดง", to: "central" });
    expect(live(central, id).values.receipt).toBe("");
    expect(() => receive(central, saladaeng, { transferId: id })).toThrow(
      "ไม่พบรายการย้ายที่รอสาขานี้ยืนยันรับ",
    );
  });

  it("a move into the central warehouse edited to a branch waits for its receipt; an old one does not", () => {
    const d = send(stocked(), { from: "ศาลาแดง", to: "central", qty: "1" });
    const id = last(d).id;
    const moved = edit(d, owner, id, { to: "มีนบุรี" });
    expect(live(moved, id).values).toMatchObject({
      to: "มีนบุรี",
      receipt: "1",
      transferNumber: "MV-2026-0001",
    });
    expect(
      last(receive(moved, minburi, { transferId: id })).values.transferId,
    ).toBe(id);
    // Saved before T10 (no number): edited to a branch it still arrives at once.
    const old: Database = {
      ...d,
      entries: d.entries.map((e) => {
        if (e.id !== id) return e;
        const values = { ...e.values };
        delete values.transferNumber;
        return { ...e, values };
      }),
    };
    const oldMoved = edit(old, owner, id, { to: "มีนบุรี" });
    expect(live(oldMoved, id).values.receipt ?? "").toBe("");
    expect(live(oldMoved, id).values.transferNumber ?? "").toBe("");
    expect(() => receive(oldMoved, minburi, { transferId: id })).toThrow(
      "ไม่พบรายการย้ายที่รอสาขานี้ยืนยันรับ",
    );
  });

  it("a receipt is never dated before its move", () => {
    const d = send(stocked());
    const transferId = last(d).id;
    expect(() => receive(d, saladaeng, { transferId }, "2026-09-08")).toThrow(
      "วันที่รับต้องไม่ก่อนวันที่ส่ง",
    );
    const got = receive(d, saladaeng, { transferId }, "2026-09-10");
    const moveDate = (db: Database, targetId: string, toDate: string) =>
      mutate(
        db,
        owner,
        "entryEdit",
        { targetId, values: "{}", toDate, reason: "แก้วันที่" },
        "",
        day,
      );
    expect(() => moveDate(got, last(got).id, "2026-09-08")).toThrow(
      "วันที่รับต้องไม่ก่อนวันที่ส่ง",
    );
    expect(live(moveDate(got, last(got).id, day), last(got).id).date).toBe(day);
    // Nor is the move dated after its receipt.
    expect(() => moveDate(got, transferId, "2026-09-11")).toThrow(
      "วันที่รับต้องไม่ก่อนวันที่ส่ง",
    );
  });

  it("a move saved before 2026-12-12 (no receipt) takes none", () => {
    const d = send(stocked());
    const old: Database = {
      ...d,
      entries: d.entries.map((e) =>
        e === last(d) ? { ...e, values: { ...e.values, receipt: "" } } : e,
      ),
    };
    expect(() => receive(old, saladaeng, { transferId: last(old).id })).toThrow(
      "ไม่พบรายการย้ายที่รอสาขานี้ยืนยันรับ",
    );
  });

  it("of a receipt the Owner changes only its note and check (and its date)", () => {
    const d = send(stocked());
    const got = receive(d, saladaeng, {
      transferId: last(d).id,
      receivedQty: "9",
      receiver: "สมชาย",
      note: "กล่องบุบ 1",
    });
    const id = last(got).id;
    const checked = edit(got, owner, id, { checkNote: "ขาด 1 ตามจริง" });
    expect(live(checked, id).values.checkNote).toBe("ขาด 1 ตามจริง");
    expect(() => edit(got, owner, id, { receivedQty: "10" })).toThrow(
      "แก้ได้เฉพาะวันที่ หมายเหตุ และผลตรวจส่วนต่างของการรับ",
    );
  });
});

describe("T11: counts and changes of a past day", () => {
  it("a count keeps the balance before it, who counted and its evidence", () => {
    const d = adjustStock(
      stocked(),
      owner,
      {
        sku: "MAT-0001",
        place: "central",
        qty: "95",
        note: "นับจริง",
        before: "100",
        countedBy: "ฝน",
        attachmentStorageKey: "stockAdjust/x.jpg",
      },
      day,
    );
    expect(last(d).values).toMatchObject({
      qty: "95",
      note: "นับจริง",
      before: "100",
      countedBy: "ฝน",
      attachmentStorageKey: "stockAdjust/x.jpg",
    });
    expect(
      fields("stockAdjust", d, owner).find((f) => f.key === "before")?.hidden,
    ).toBe(true);
  });

  it("an edit or a delete of a past day's count, sheet, move, receipt or meat names its reason", () => {
    let d = send(stocked());
    const moved = last(d).id;
    d = adjustStock(
      d,
      owner,
      { sku: "MAT-0001", place: "central", qty: "80", note: "นับ" },
      day,
    );
    const counted = last(d).id;
    for (const targetId of [moved, counted]) {
      expect(() =>
        mutate(
          d,
          owner,
          "entryEdit",
          { targetId, values: '{"note":"x"}' },
          "",
          day,
        ),
      ).toThrow("ใส่เหตุผลที่แก้รายการของวันก่อนหน้า");
      expect(() => mutate(d, owner, "void", { targetId }, "", day)).toThrow(
        "ใส่เหตุผลที่ลบรายการของวันก่อนหน้า",
      );
      expect(
        last(mutate(d, owner, "void", { targetId, reason: "จดซ้ำ" }, "", day))
          .values.reason,
      ).toBe("จดซ้ำ");
    }
    // Undoing a change asks none; a past sale asks none either.
    const gone = mutate(
      d,
      owner,
      "void",
      { targetId: moved, reason: "จดซ้ำ" },
      "",
      day,
    );
    expect(() =>
      mutate(gone, owner, "void", { targetId: last(gone).id }, "", day),
    ).not.toThrow();
    const sold = mutate(d, saladaeng, "sale", { boxes: "1" }, "", day);
    expect(() =>
      mutate(
        sold,
        saladaeng,
        "entryEdit",
        { targetId: last(sold).id, values: '{"boxes":"2"}' },
        "",
        day,
      ),
    ).not.toThrow();
    // One of today's moved into the past names its reason too.
    const moving = send(stocked(), {}, today());
    expect(() =>
      mutate(
        moving,
        owner,
        "entryEdit",
        { targetId: last(moving).id, values: "{}", toDate: day },
        "",
        today(),
      ),
    ).toThrow("ใส่เหตุผลที่แก้รายการของวันก่อนหน้า");
    // One of today's asks none.
    const now = send(stocked(), {}, today());
    expect(() =>
      mutate(
        now,
        owner,
        "entryEdit",
        { targetId: last(now).id, values: '{"qty":"9"}' },
        "",
        today(),
      ),
    ).not.toThrow();
  });

  it("a count at a branch sets its day's end: a sale that day or before is not taken twice", () => {
    let d = mutate(
      stocked(),
      owner,
      "config",
      {
        products: JSON.stringify([
          { id: "box", name: "กล่องมาตรฐาน", items: [{ id: "m1", qty: "1" }] },
        ]),
        effectiveFrom: "2026-01-01",
      },
      "",
      "2026-09-01",
    );
    d = adjustStock(
      d,
      owner,
      { sku: "MAT-0001", place: "ศาลาแดง", qty: "10", note: "นับ" },
      day,
    );
    const left = (x: Database) => branchItem(x, "ศาลาแดง", "m1", day).remaining;
    expect(left(d)).toBe(10);
    expect(left(mutate(d, saladaeng, "sale", { boxes: "2" }, "", day))).toBe(
      10,
    );
    expect(
      left(mutate(d, saladaeng, "sale", { boxes: "2" }, "", "2026-09-08")),
    ).toBe(10);
  });
});

describe("T12: the Owner jots for a branch", () => {
  it("the entry is the branch's, stamped with who wrote it", () => {
    const d = mutate(seed, forSaladaeng, "sale", { boxes: "2" }, "", day);
    expect(last(d)).toMatchObject({
      role: "branch",
      branch: "ศาลาแดง",
      actor: "owner",
    });
    expect(entryBy(last(d))).toBe("Owner · แทน ผู้ดูแลสาขา");
    // A branch's own note is not stamped; the Owner's account jots no branch kind itself.
    expect(
      mutate(seed, saladaeng, "sale", { boxes: "2" }, "", day).entries.at(-1)!
        .actor,
    ).toBeUndefined();
    expect(() => mutate(seed, owner, "sale", { boxes: "2" }, "", day)).toThrow(
      "บัญชีนี้ไม่มีสิทธิ์จดรายการนี้",
    );
    expect(() =>
      mutate(
        seed,
        { role: "branch", actor: "owner" },
        "sale",
        { boxes: "2" },
        "",
        day,
      ),
    ).toThrow("บัญชีนี้ยังไม่ได้ผูกกับสาขา");
  });

  it("edited by the branch form, by the branch or the Owner; a receipt for a branch too", () => {
    const qty = "qty.box.lineMan";
    const d = mutate(seed, forSaladaeng, "sale", { [qty]: "2" }, "", day);
    const id = last(d).id;
    for (const by of [saladaeng, owner])
      expect(
        entries(edit(d, by, id, { [qty]: "3" }), "sale").find(
          (e) => e.id === id,
        )?.values[qty],
      ).toBe("3");
    const sent = send(stocked());
    const got = receive(sent, forSaladaeng, {
      transferId: last(sent).id,
      receiver: "Owner",
    });
    expect(last(got)).toMatchObject({
      kind: "transferReceive",
      role: "branch",
      branch: "ศาลาแดง",
      actor: "owner",
    });
  });
});

describe("T15: a GP, a recipe or a cost from a day on", () => {
  const channels = (gp: string, effectiveFrom?: string, db = seed) =>
    mutate(
      db,
      owner,
      "config",
      {
        salesChannels: JSON.stringify([
          { key: "lineMan", name: "LINE MAN", gp },
        ]),
        ...(effectiveFrom !== undefined && { effectiveFrom }),
      },
      "",
      day,
    );
  const gp = (db: Database, on?: string) => salesChannels(db.config, on)[0].gp;

  it("a GP changed from a day: before it the old one, from it the new; today's without a day", () => {
    const d = channels("15", "2026-09-10");
    expect(gp(d, "2026-09-09")).toBe(10);
    expect(gp(d, "2026-09-10")).toBe(15);
    expect(gp(d)).toBe(15);
    expect(channelGpVersions(d.config, "lineMan")).toEqual([
      { from: "", gp: 10 },
      { from: "2026-09-10", gp: 15 },
    ]);
    // The day is kept in the log, not in the settings.
    expect(last(d).values.effectiveFrom).toBe("2026-09-10");
    expect(d.config.effectiveFrom).toBeUndefined();
    // Saved again unchanged, the versions stay, whatever is sent for them.
    const again = mutate(
      d,
      owner,
      "config",
      {
        salesChannels: JSON.stringify([
          { key: "lineMan", name: "LINE MAN ใหม่", gp: "15", gpFrom: [] },
        ]),
      },
      "",
      day,
    );
    expect(channelGpVersions(again.config, "lineMan")).toEqual(
      channelGpVersions(d.config, "lineMan"),
    );
    // A change from an earlier day goes in date order; the later version stays.
    const earlier = channels("12", "2026-09-05", d);
    expect(channelGpVersions(earlier.config, "lineMan")).toEqual([
      { from: "", gp: 10 },
      { from: "2026-09-05", gp: 12 },
      { from: "2026-09-10", gp: 15 },
    ]);
    expect(gp(earlier, "2026-09-07")).toBe(12);
    expect(gp(earlier, "2026-09-10")).toBe(15);
  });

  it("inserts a version between two and replaces only one of the same day", () => {
    // "":10, 12-10:30, then 20 from 12-05.
    let d = channels("30", "2026-12-10");
    d = channels("20", "2026-12-05", d);
    expect(channelGpVersions(d.config, "lineMan")).toEqual([
      { from: "", gp: 10 },
      { from: "2026-12-05", gp: 20 },
      { from: "2026-12-10", gp: 30 },
    ]);
    // The row's own value is the last version's.
    expect(JSON.parse(d.config.salesChannels)[0].gp).toBe("30");
    d = channels("25", "2026-12-05", d);
    expect(channelGpVersions(d.config, "lineMan")).toEqual([
      { from: "", gp: 10 },
      { from: "2026-12-05", gp: 25 },
      { from: "2026-12-10", gp: 30 },
    ]);
  });

  it("a value equal to an older version from a new day is a change", () => {
    // "":10, 12-01:20; 10 from 12-05 is added (it is neither today's 20 nor the newest).
    let d = channels("20", "2026-12-01");
    d = channels("10", "2026-12-05", d);
    expect(channelGpVersions(d.config, "lineMan")).toEqual([
      { from: "", gp: 10 },
      { from: "2026-12-01", gp: 20 },
      { from: "2026-12-05", gp: 10 },
    ]);
    expect(gp(d, "2026-12-03")).toBe(20);
    expect(gp(d, "2026-12-05")).toBe(10);
  });

  const tomorrow = new Date(Date.parse(today()) + 86400000)
    .toISOString()
    .slice(0, 10);

  it("a version dated tomorrow does not show today and does show tomorrow", () => {
    const d = channels("20", tomorrow);
    expect(gp(d)).toBe(10);
    expect(gp(d, today())).toBe(10);
    expect(gp(d, tomorrow)).toBe(20);
    // Saved back as read today (Settings), the scheduled version stays.
    const resaved = channels("10", undefined, d);
    expect(channelGpVersions(resaved.config, "lineMan")).toEqual([
      { from: "", gp: 10 },
      { from: tomorrow, gp: 20 },
    ]);
    expect(gp(resaved, tomorrow)).toBe(20);
    // A recipe and a cost the same way.
    const save = (db: Database, qty: string, cost: string, from: string) =>
      mutate(
        db,
        owner,
        "config",
        {
          products: JSON.stringify([
            { id: "box", name: "กล่องมาตรฐาน", items: [{ id: "m1", qty }] },
          ]),
          productMoney: JSON.stringify([{ id: "box", price: "350", cost }]),
          effectiveFrom: from,
        },
        "",
        day,
      );
    const p = save(save(seed, "1", "25", "2026-01-01"), "2", "30", tomorrow);
    expect(products(p.config)[0].items.get("m1")).toBe(1);
    expect(products(p.config, tomorrow)[0].items.get("m1")).toBe(2);
    expect(productMoney(p.config, "box").cost).toBe(25);
    expect(productMoney(p.config, "box", tomorrow).cost).toBe(30);
  });

  it("with no day a change is from today; a day must be real", () => {
    expect(channelGpVersions(channels("20").config, "lineMan")).toEqual([
      { from: "", gp: 10 },
      { from: today(), gp: 20 },
    ]);
    expect(() => channels("20", "2026-02-31")).toThrow("เลือกวันที่มีผล");
  });

  it("a recipe and a cost from a day on", () => {
    const save = (db: Database, qty: string, cost: string, from: string) =>
      mutate(
        db,
        owner,
        "config",
        {
          products: JSON.stringify([
            { id: "box", name: "กล่องมาตรฐาน", items: [{ id: "m1", qty }] },
          ]),
          productMoney: JSON.stringify([{ id: "box", price: "350", cost }]),
          effectiveFrom: from,
        },
        "",
        day,
      );
    let d = save(seed, "1", "25", "2026-01-01");
    d = save(d, "2", "30", "2026-09-10");
    const recipe = (on?: string) => products(d.config, on)[0].items.get("m1");
    expect(recipe("2026-09-09")).toBe(1);
    expect(recipe("2026-09-10")).toBe(2);
    expect(recipe()).toBe(2);
    expect(productMoney(d.config, "box", "2026-09-09").cost).toBe(25);
    expect(productMoney(d.config, "box", "2026-09-10").cost).toBe(30);
    expect(productMoney(d.config, "box").cost).toBe(30);
    // Before the first save: the seed's box (no recipe, the old packCost).
    expect(recipe("2025-12-31")).toBeUndefined();
    expect(productMoney(d.config, "box", "2025-12-31").cost).toBe(25);
    // A price change alone is no new cost version.
    const priced = mutate(
      d,
      owner,
      "config",
      {
        productMoney: JSON.stringify([{ id: "box", price: "390", cost: "30" }]),
      },
      "",
      day,
    );
    expect(productMoney(priced.config, "box").costFrom).toEqual(
      productMoney(d.config, "box").costFrom,
    );
  });
});
