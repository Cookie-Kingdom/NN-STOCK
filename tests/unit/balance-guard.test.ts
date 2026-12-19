import { describe, expect, it } from "vitest";
import {
  branchItem,
  adjustStock,
  capacityWarning,
  centralMeatStock,
  deleteLot,
  directMeatStock,
  editMeatStock,
  isUnlinkedDispatch,
  lotInfo,
  mutate,
  poInfo,
  prefillLineKg,
  salePreview,
  seed,
  undoGroup,
  type Actor,
  type Database,
} from "@/lib/store";
import { scopeDatabase } from "@/lib/role-scope";
import { defaults } from "@/lib/forms";
import { Weight } from "@/lib/units";

const owner: Actor = { role: "owner" };
const day = "2026-09-09";
const fresh = () => structuredClone(seed);
const last = (db: Database) => db.entries.at(-1)!;
const add = (db: Database, qty: string) =>
  mutate(
    db,
    owner,
    "meatStock",
    { meatType: "meat-cooked", qty, note: "นับสต๊อกจริง" },
    "",
    day,
  );
const move = (db: Database, qty: string, to = "ศาลาแดง", from = "central") =>
  mutate(
    db,
    owner,
    "transfer",
    { meatType: "meat-cooked", qty, from, to },
    "",
    day,
  );

describe("no weight or stock balance goes below zero", () => {
  it("refuses an allocation larger than the place holds, naming the place, the meat and what it holds", () => {
    expect(() => move(add(fresh(), "10"), "20")).toThrow(
      "คลังกลางมี เนื้อรมควัน ไม่พอ (มี 10 กก. ณ 9 ก.ย. 2569)",
    );
    // Out of a branch too: its sheet on the note's day.
    const there = move(add(fresh(), "10"), "4");
    expect(() => move(there, "5", "มีนบุรี", "ศาลาแดง")).toThrow(
      "สาขาศาลาแดงมี เนื้อรมควัน ไม่พอ (มี 4 กก. ณ 9 ก.ย. 2569)",
    );
  });

  it("saves an allocation within what the place holds, to the last gram", () => {
    const db = move(add(fresh(), "10.5"), "10.5");
    expect(centralMeatStock(db, "meat-cooked")).toEqual(Weight.of(0));
    expect(branchItem(db, "ศาลาแดง", "meat-cooked", day).remaining).toEqual(
      Weight.of(10.5),
    );
  });

  it("refuses an edit that takes more than there is, and a delete of meat later stock came from", () => {
    let db = move(add(fresh(), "100"), "20");
    const sent = last(db).id;
    expect(() =>
      mutate(
        db,
        owner,
        "entryEdit",
        { targetId: sent, values: JSON.stringify({ qty: "120" }) },
        "",
        day,
      ),
    ).toThrow("คลังกลางมี เนื้อรมควัน ไม่พอ (มี 80 กก. ณ 9 ก.ย. 2569)");
    // ศาลาแดง sends 15 of the 20 on: the 20 coming in can no longer be deleted.
    db = move(db, "15", "มีนบุรี", "ศาลาแดง");
    expect(() =>
      mutate(db, owner, "void", { targetId: sent }, "", day),
    ).toThrow("สาขาศาลาแดงมี เนื้อรมควัน ไม่พอ (มี 5 กก. ณ 9 ก.ย. 2569)");
    // Deleting what went out is fine: the balance only grows.
    const back = mutate(db, owner, "void", { targetId: last(db).id }, "", day);
    expect(branchItem(back, "ศาลาแดง", "meat-cooked", day).remaining).toEqual(
      Weight.of(20),
    );
  });

  it("refuses a dispatch of more raw meat than its PO เนื้อ holds at the seller", () => {
    let db = mutate(
      fresh(),
      owner,
      "purchase",
      { supplier: "Foodiva", orderedKg: "100", price: "500" },
      "",
      day,
    );
    const po = last(db).lotId;
    db = mutate(db, owner, "smokeOrder", { rawKg: "200" }, "", day);
    const so = last(db).lotId;
    const dispatch = (kg: number) =>
      mutate(
        db,
        owner,
        "dispatch",
        {
          dispatchKg: String(kg),
          poLines: JSON.stringify([{ poLotId: po, kg }]),
        },
        so,
        day,
      );
    expect(() => dispatch(150)).toThrow(
      /^PO เนื้อ PO-2026-0001มี .+ ไม่พอ \(มี 100 กก\.\)$/,
    );
    expect(() => dispatch(100)).not.toThrow();
  });

  it("reads an old dispatch whose lines are a few grams off what was sent as linked, and refuses 10 g", () => {
    let db = fresh();
    const buy = () => {
      db = mutate(
        db,
        owner,
        "purchase",
        { supplier: "Foodiva", orderedKg: "100", price: "500" },
        "",
        day,
      );
      return last(db).lotId;
    };
    const pos = [buy(), buy(), buy()];
    db = mutate(db, owner, "smokeOrder", { rawKg: "100" }, "", day);
    const so = last(db).lotId;
    const dispatch = (kgs: number[]) =>
      mutate(
        db,
        owner,
        "dispatch",
        {
          dispatchKg: "100",
          poLines: JSON.stringify(
            kgs.map((kg, i) => ({ poLotId: pos[i], kg })),
          ),
        },
        so,
        day,
      );
    expect(() => dispatch([33.33, 33.33, 33.33])).toThrow(
      "น้ำหนักจาก PO เนื้อรวม 99.99 กก. ไม่เท่าน้ำหนักที่ส่ง 100 กก.",
    );
    expect(() => dispatch([33.333, 33.333, 33.333])).toThrow(
      "PO เนื้อที่ใช้: ใส่ทศนิยมได้ไม่เกิน 2 ตำแหน่ง",
    );
    const saved = dispatch([33.33, 33.33, 33.34]);
    last(saved).values.poLines = JSON.stringify(
      pos.map((poLotId) => ({ poLotId, kg: "33.333" })),
    );
    // Linked: the meat it took is costed.
    expect(isUnlinkedDispatch(saved, last(saved))).toBe(false);
    expect(lotInfo(saved, so).meatCost.baht).toBeCloseTo(49999.5);
    // Text in the payload, never a Quantity.
    expect(
      JSON.parse(last(dispatch([33.33, 33.33, 33.34])).values.poLines)[0].kg,
    ).toBe("33.33");
  });

  it("lets old data already below zero stand: an unrelated note saves, and only a further drop is refused", () => {
    // Saved before the guard: คลังกลาง at −10.
    const db = add(fresh(), "10");
    last(db).values.qty = "-10";
    expect(centralMeatStock(db, "meat-cooked")).toEqual(Weight.of(-10));
    const paid = mutate(
      db,
      owner,
      "expense",
      { item: "ค่าไฟ", amount: "100", purpose: "company" },
      "",
      day,
    );
    expect(last(paid).kind).toBe("expense");
    // Up from −10 is no drop.
    expect(centralMeatStock(add(db, "5"), "meat-cooked")).toEqual(
      Weight.of(-5),
    );
    expect(() => move(db, "1")).toThrow(
      "คลังกลางมี เนื้อรมควัน ไม่พอ (มี 0 กก. ณ 9 ก.ย. 2569)",
    );
  });

  it("refuses baht typed past the satang and a weight past 2 decimals, on save", () => {
    expect(() =>
      mutate(
        fresh(),
        owner,
        "expense",
        { item: "ค่าไฟ", amount: "120.555", purpose: "company" },
        "",
        day,
      ),
    ).toThrow("ยอดจ่ายจริง: ใส่ทศนิยมได้ไม่เกิน 2 ตำแหน่ง");
    expect(() => add(fresh(), "1.234")).toThrow(
      "น้ำหนักที่เปลี่ยนแปลง: ใส่ทศนิยมได้ไม่เกิน 2 ตำแหน่ง",
    );
    // A change may be negative; a weight moved may not.
    expect(() => move(add(fresh(), "10"), "-1")).toThrow(
      "น้ำหนัก: ใส่เป็นตัวเลข 0 ขึ้นไป",
    );
  });

  it("refuses a delete that dips a branch below zero on a day between, though it ends above", () => {
    const branch: Actor = { role: "branch", branch: "ศาลาแดง" };
    let db = mutate(
      fresh(),
      owner,
      "meatStock",
      { meatType: "meat-cooked", qty: "100", note: "นับสต๊อกจริง" },
      "",
      "2026-09-01",
    );
    const to = (d: Database, qty: string, date: string) =>
      mutate(
        d,
        owner,
        "transfer",
        { meatType: "meat-cooked", qty, from: "central", to: "ศาลาแดง" },
        "",
        date,
      );
    db = to(db, "10", "2026-09-01");
    const first = last(db).id;
    db = mutate(
      db,
      branch,
      "daily",
      { sheet: "meat", "used.meat-cooked": "8" },
      "",
      "2026-09-02",
    );
    db = to(db, "20", "2026-09-03");
    expect(branchItem(db, "ศาลาแดง", "meat-cooked", day).remaining).toEqual(
      Weight.of(22),
    );
    // Without the 10 of the 1st, the 2nd ends on −8: refused though today would hold 12.
    expect(() =>
      mutate(db, owner, "void", { targetId: first }, "", day),
    ).toThrow("สาขาศาลาแดงมี เนื้อรมควัน ไม่พอ (มี 2 กก. ณ 2 ก.ย. 2569)");
  });

  it("refuses a backdated allocation out of คลังกลาง that dips it on a day between", () => {
    const at = (d: Database, qty: string, date: string) =>
      mutate(
        d,
        owner,
        "meatStock",
        { meatType: "meat-cooked", qty, note: "นับสต๊อกจริง" },
        "",
        date,
      );
    const out = (d: Database, qty: string, date: string) =>
      mutate(
        d,
        owner,
        "transfer",
        { meatType: "meat-cooked", qty, from: "central", to: "ศาลาแดง" },
        "",
        date,
      );
    const db = at(
      out(at(fresh(), "10", "2026-09-01"), "8", "2026-09-02"),
      "20",
      "2026-09-03",
    );
    expect(() => out(db, "5", "2026-09-01")).toThrow(
      "คลังกลางมี เนื้อรมควัน ไม่พอ (มี 2 กก. ณ 2 ก.ย. 2569)",
    );
    expect(() => out(db, "5", "2026-09-03")).not.toThrow();
  });

  it("still refuses deleting one wrong step of a PO รมควัน whose meat was sent on", () => {
    let db = mutate(
      fresh(),
      owner,
      "purchase",
      { supplier: "Foodiva", orderedKg: "100", price: "500" },
      "",
      day,
    );
    const po = last(db).lotId;
    db = mutate(
      db,
      owner,
      "smokeOrder",
      { rawKg: "100", outputMeatType: "meat-cooked" },
      "",
      day,
    );
    const so = last(db).lotId;
    db = mutate(
      db,
      owner,
      "dispatch",
      {
        dispatchKg: "100",
        poLines: JSON.stringify([{ poLotId: po, kg: 100 }]),
      },
      so,
      day,
    );
    db = mutate(db, owner, "smoked", { smokedKg: "60" }, so, day);
    const smoked = last(db).id;
    db = mutate(db, owner, "transfer", { to: "ศาลาแดง", qty: "50" }, so, day);
    expect(() =>
      mutate(db, owner, "void", { targetId: smoked }, "", day),
    ).toThrow(/ไม่พอ/);
  });

  it("sets a decimal balance over a decimal one exactly (10.1 over 0.2 is a change of 9.9)", () => {
    const db = add(fresh(), "0.2");
    const type = "meat-cooked";
    const name = "เนื้อรมควัน";
    const set = editMeatStock(
      db,
      owner,
      type,
      {
        name,
        previousName: name,
        kg: "10.1",
        previousKg: "0.2",
        note: "นับจริง",
      },
      day,
    );
    expect(last(set).values.qty).toBe("9.9");
    expect(centralMeatStock(set, type)).toEqual(Weight.of(10.1));
  });

  it("lets an edit keep a stored figure saved before the rules, and holds a changed one to them", () => {
    const paid = mutate(
      fresh(),
      owner,
      "expense",
      { item: "ค่าไฟ", amount: "1000", purpose: "company" },
      "",
      day,
    );
    const id = last(paid).id;
    // Old data: a third decimal of baht.
    last(paid).values.amount = "1000.005";
    const edit = (values: object) =>
      mutate(
        paid,
        owner,
        "entryEdit",
        { targetId: id, values: JSON.stringify(values) },
        "",
        day,
      );
    expect(last(edit({ note: "แก้หมายเหตุ" })).values["to.note"]).toBe(
      "แก้หมายเหตุ",
    );
    expect(() => edit({ amount: "1000.555" })).toThrow(
      "ยอดจ่ายจริง: ใส่ทศนิยมได้ไม่เกิน 2 ตำแหน่ง",
    );
  });

  it("refuses a day newly taken below zero though old data dips lower on another day", () => {
    const branch: Actor = { role: "branch", branch: "ศาลาแดง" };
    let db = mutate(
      fresh(),
      owner,
      "meatStock",
      { meatType: "meat-cooked", qty: "100", note: "นับสต๊อกจริง" },
      "",
      "2026-09-01",
    );
    const to = (
      d: Database,
      qty: string,
      date: string,
      from = "central",
      dest = "ศาลาแดง",
    ) =>
      mutate(
        d,
        owner,
        "transfer",
        { meatType: "meat-cooked", qty, from, to: dest },
        "",
        date,
      );
    db = to(db, "10", "2026-09-01");
    db = mutate(
      db,
      branch,
      "daily",
      { sheet: "meat", "used.meat-cooked": "10" },
      "",
      "2026-09-03",
    );
    // Old data: the 3rd used 15 of 10, so the branch dips to −5 that day.
    last(db).values["used.meat-cooked"] = "15";
    db = to(db, "20", "2026-09-04");
    expect(
      branchItem(db, "ศาลาแดง", "meat-cooked", "2026-09-04").remaining,
    ).toEqual(Weight.of(15));
    // The 5th goes from 15 to −2: refused, though −5 on the 3rd is still the lowest day.
    expect(() => to(db, "17", "2026-09-05", "ศาลาแดง", "มีนบุรี")).toThrow(
      "สาขาศาลาแดงมี เนื้อรมควัน ไม่พอ (มี 15 กก. ณ 5 ก.ย. 2569)",
    );
    expect(() =>
      to(db, "15", "2026-09-05", "ศาลาแดง", "มีนบุรี"),
    ).not.toThrow();
  });

  it("deleting a PO รมควัน keeps คลังกลาง the same on a day before the PO's first note", () => {
    const type = "meat-cooked";
    const on = (d: Database, date: string) =>
      centralMeatStock(d, type)
        .minus(directMeatStock(d, type))
        .plus(directMeatStock(d, type, date));
    let db = mutate(
      fresh(),
      owner,
      "meatStock",
      { meatType: type, qty: "5", note: "นับสต๊อกจริง" },
      "",
      "2026-09-01",
    );
    db = mutate(
      db,
      owner,
      "purchase",
      { supplier: "Foodiva", orderedKg: "100", price: "500" },
      "",
      day,
    );
    const po = last(db).lotId;
    db = mutate(
      db,
      owner,
      "smokeOrder",
      { rawKg: "100", outputMeatType: type },
      "",
      day,
    );
    const so = last(db).lotId;
    db = mutate(
      db,
      owner,
      "dispatch",
      {
        dispatchKg: "100",
        poLines: JSON.stringify([{ poLotId: po, kg: 100 }]),
      },
      so,
      day,
    );
    db = mutate(db, owner, "smoked", { smokedKg: "60" }, so, day);
    // Allocated on the 2nd out of what the PO holds (PO meat counts on every day).
    db = mutate(
      db,
      owner,
      "transfer",
      { meatType: type, qty: "50", from: "central", to: "ศาลาแดง" },
      "",
      "2026-09-02",
    );
    const gone = deleteLot(db, owner, so, day).db;
    for (const date of ["2026-09-01", "2026-09-02", day])
      expect(on(gone, date), date).toEqual(on(db, date));
    expect(centralMeatStock(gone, type)).toEqual(Weight.of(15));
  });

  it("refuses a typed balance past 2 decimals instead of rounding it", () => {
    const db = add(fresh(), "1");
    const name = "เนื้อรมควัน";
    expect(() =>
      editMeatStock(
        db,
        owner,
        "meat-cooked",
        {
          name,
          previousName: name,
          kg: "10.123",
          previousKg: "1",
          note: "นับจริง",
        },
        day,
      ),
    ).toThrow("ยอดคงเหลือ: ใส่ทศนิยมได้ไม่เกิน 2 ตำแหน่ง");
    expect(() =>
      adjustStock(
        db,
        owner,
        { sku: "MAT-0001", place: "central", qty: "1.234", note: "นับจริง" },
        day,
      ),
    ).toThrow("ยอดคงเหลือ: ใส่ทศนิยมได้ไม่เกิน 2 ตำแหน่ง");
  });

  it("lets an edit keep stored line figures saved before the rules: a receipt's lines, a dispatch's PO lines", () => {
    const items = JSON.stringify([
      { name: "เนื้อวัวส่วนอก", unit: "กก.", qty: "10", price: "120" },
    ]);
    let db = mutate(
      fresh(),
      owner,
      "goodsReceipt",
      { vendor: "Foodiva", items },
      "",
      day,
    );
    const receipt = last(db).id;
    // Old data: a fourth decimal of qty, a third of baht.
    last(db).values.items = JSON.stringify([
      { name: "เนื้อวัวส่วนอก", unit: "กก.", qty: "10.1234", price: "120.555" },
    ]);
    const edit = (d: Database, targetId: string, values: object) =>
      mutate(
        d,
        owner,
        "entryEdit",
        { targetId, values: JSON.stringify(values) },
        "",
        day,
      );
    expect(
      // A receipt has no note: its PO number is the text changed.
      last(edit(db, receipt, { poNumber: "PO-X" })).values["to.poNumber"],
    ).toBe("PO-X");
    expect(() =>
      edit(db, receipt, {
        items: JSON.stringify([
          {
            name: "เนื้อวัวส่วนอก",
            unit: "กก.",
            qty: "10.1234",
            price: "120.556",
          },
        ]),
      }),
    ).toThrow("ราคาต่อหน่วย: ใส่ทศนิยมได้ไม่เกิน 2 ตำแหน่ง");
    db = mutate(
      db,
      owner,
      "purchase",
      { supplier: "Foodiva", orderedKg: "100", price: "500" },
      "",
      day,
    );
    const po = last(db).lotId;
    db = mutate(db, owner, "smokeOrder", { rawKg: "100" }, "", day);
    const so = last(db).lotId;
    db = mutate(
      db,
      owner,
      "dispatch",
      { dispatchKg: "50", poLines: JSON.stringify([{ poLotId: po, kg: 50 }]) },
      so,
      day,
    );
    const dispatch = last(db).id;
    // Old data: float dust on the kg.
    last(db).values.poLines = JSON.stringify([
      { poLotId: po, kg: "50.0000001" },
    ]);
    expect(
      last(edit(db, dispatch, { note: "แก้หมายเหตุ" })).values["to.note"],
    ).toBe("แก้หมายเหตุ");
  });

  it("checks a branch's save on its own copy by its own stock only (คลังกลาง and the POs are the Owner's to guard)", () => {
    const branch: Actor = { role: "branch", branch: "ศาลาแดง" };
    let db = mutate(
      fresh(),
      owner,
      "purchase",
      { supplier: "Foodiva", orderedKg: "100", price: "500" },
      "",
      day,
    );
    const po = last(db).lotId;
    db = mutate(
      db,
      owner,
      "smokeOrder",
      { rawKg: "100", outputMeatType: "meat-cooked" },
      "",
      day,
    );
    const so = last(db).lotId;
    db = mutate(
      db,
      owner,
      "dispatch",
      {
        dispatchKg: "100",
        poLines: JSON.stringify([{ poLotId: po, kg: 100 }]),
      },
      so,
      day,
    );
    // The smoked weight is the Owner's note: the branch's copy never holds it.
    db = mutate(db, owner, "smoked", { smokedKg: "60" }, so, day);
    db = add(db, "50");
    db = mutate(
      db,
      owner,
      "transfer",
      {
        meatType: "meat-cooked",
        qty: "10",
        from: "central",
        to: "ศาลาแดง",
        receive: "confirm",
      },
      "",
      day,
    );
    const sent = last(db).id;
    // Two boxes bought into the branch; a box sold takes one.
    db = mutate(
      db,
      owner,
      "expense",
      {
        item: "กล่องบรรจุ",
        qty: "2",
        purpose: "project",
        project: "Nerdnuea x LINE MAN",
        warehouse: "ศาลาแดง",
      },
      "",
      day,
    );
    db = {
      ...db,
      config: {
        ...db.config,
        boxRecipe: JSON.stringify([{ id: "m1", qty: "1" }]),
      },
    };
    let copy = scopeDatabase(db, ["ศาลาแดง"]);
    copy = mutate(copy, branch, "receive", { kg: "20" }, so, day);
    copy = mutate(
      copy,
      branch,
      "transferReceive",
      { transferId: sent },
      "",
      day,
    );
    copy = mutate(
      copy,
      branch,
      "daily",
      { sheet: "meat", "used.meat-cooked": "25" },
      "",
      day,
    );
    expect(branchItem(copy, "ศาลาแดง", "meat-cooked", day).remaining).toEqual(
      Weight.of(5),
    );
    expect(() =>
      mutate(copy, branch, "sale", { boxes: "2" }, "", day),
    ).not.toThrow();
    expect(() => mutate(copy, branch, "sale", { boxes: "3" }, "", day)).toThrow(
      "สาขาศาลาแดงมี กล่องบรรจุ ไม่พอ (มี 2 กล่อง ณ 9 ก.ย. 2569)",
    );
  });

  it("carries a legacy PO รมควัน line (no output kind) over under the kind it was counted as", () => {
    let db = mutate(
      fresh(),
      owner,
      "purchase",
      { supplier: "Foodiva", orderedKg: "100", price: "500" },
      "",
      day,
    );
    const po = last(db).lotId;
    // Saved before the raw/cooked split: no output kind, so its meat counts as its raw kind.
    db = mutate(db, owner, "smokeOrder", { rawKg: "100" }, "", day);
    const so = last(db).lotId;
    db = mutate(
      db,
      owner,
      "dispatch",
      {
        dispatchKg: "100",
        poLines: JSON.stringify([{ poLotId: po, kg: 100 }]),
      },
      so,
      day,
    );
    db = mutate(db, owner, "smoked", { smokedKg: "60" }, so, day);
    expect(centralMeatStock(db, "meat")).toEqual(Weight.of(60));
    const gone = deleteLot(db, owner, so, day).db;
    expect(centralMeatStock(gone, "meat")).toEqual(Weight.of(60));
    // Dated on the first day there is: PO meat counted on every day.
    expect(
      gone.entries.filter((e) => e.kind === "meatStock").at(-1)?.date,
    ).toBe("2020-01-01");
  });

  it("checks a PO's meat at คลังกลาง from the first day: deleting its smoked weight dips an earlier allocation", () => {
    let db = mutate(
      fresh(),
      owner,
      "purchase",
      { supplier: "Foodiva", orderedKg: "100", price: "500" },
      "",
      "2026-09-05",
    );
    const po = last(db).lotId;
    db = mutate(
      db,
      owner,
      "smokeOrder",
      { rawKg: "100", outputMeatType: "meat-cooked" },
      "",
      "2026-09-05",
    );
    const so = last(db).lotId;
    db = mutate(
      db,
      owner,
      "dispatch",
      {
        dispatchKg: "100",
        poLines: JSON.stringify([{ poLotId: po, kg: 100 }]),
      },
      so,
      "2026-09-05",
    );
    db = mutate(db, owner, "smoked", { smokedKg: "60" }, so, day);
    const smoked = last(db).id;
    // Allocated on the 2nd out of the PO's meat, then 50 more come in on the 3rd.
    db = move(db, "30", "ศาลาแดง");
    db = mutate(
      db,
      owner,
      "entryEdit",
      { targetId: last(db).id, values: "{}", toDate: "2026-09-02" },
      "",
      day,
    );
    db = mutate(
      db,
      owner,
      "meatStock",
      { meatType: "meat-cooked", qty: "50", note: "นับสต๊อกจริง" },
      "",
      "2026-09-03",
    );
    // Today คลังกลาง would still hold 20, but the 2nd goes to −30.
    expect(() =>
      mutate(db, owner, "void", { targetId: smoked }, "", day),
    ).toThrow("คลังกลางมี เนื้อรมควัน ไม่พอ (มี 30 กก. ณ 2 ก.ย. 2569)");
  });
});

/* Old notes and recipes in grams leave thousandths a user never sees (2026-12-19). */
describe("hidden thousandths", () => {
  const type = "meat-cooked";
  const edit = (db: Database, targetId: string, values: object) =>
    mutate(
      db,
      owner,
      "entryEdit",
      { targetId, values: JSON.stringify(values) },
      "",
      day,
    );
  /** คลังกลาง holding `kg`, thousandths and all, as an old note does. */
  const holding = (kg: string) => {
    const db = add(fresh(), "1");
    last(db).values.qty = kg;
    return structuredClone(db);
  };

  it("moves all of a balance by its printed figure, and refuses 0.01 more", () => {
    for (const [kg, printed, over] of [
      ["9.688", "9.69", "9.7"],
      ["9.685", "9.69", "9.7"],
      ["9.684", "9.68", "9.69"],
    ]) {
      const db = holding(kg);
      expect(centralMeatStock(db, type).digits()).toBe(printed);
      const moved = move(db, printed);
      const left = centralMeatStock(moved, type);
      expect(left.format({ signed: true })).toBe("0 กก.");
      expect(left.isNegative()).toBe(false);
      expect(() => move(db, over)).toThrow(`ไม่พอ (มี ${printed} กก.`);
      // Nothing left means nothing more to take.
      expect(() => move(moved, "0.01")).toThrow("ไม่พอ (มี 0 กก.");
    }
  });

  it("sends all a PO holds by its printed figure, its lines filled to 2 decimals that add up", () => {
    let db = fresh();
    const buy = (orderedKg: string) => {
      db = mutate(
        db,
        owner,
        "purchase",
        { supplier: "Foodiva", orderedKg: "1", price: "500" },
        "",
        day,
      );
      last(db).values.orderedKg = orderedKg;
      return last(db).lotId;
    };
    const [a, b] = [buy("33.335"), buy("88.012")];
    db = mutate(db, owner, "smokeOrder", { rawKg: "100" }, "", day);
    const so = last(db).lotId;
    const target = Weight.of(100);
    const first = {
      poLotId: a,
      kg: String(prefillLineKg(db, a, [], target).value),
    };
    const second = {
      poLotId: b,
      kg: String(prefillLineKg(db, b, [first], target).value),
    };
    expect([first.kg, second.kg]).toEqual(["33.34", "66.66"]);
    const send = (dispatchKg: string, poLines: object[]) =>
      mutate(
        db,
        owner,
        "dispatch",
        { dispatchKg, poLines: JSON.stringify(poLines) },
        so,
        day,
      );
    const sent = send("100", [first, second]);
    expect(poInfo(sent, a).heldKg.format({ signed: true })).toBe("0 กก.");
    expect(isUnlinkedDispatch(sent, last(sent))).toBe(false);
    expect(capacityWarning(db, so, Weight.of(100))).toBe("");
    expect(() => send("33.35", [{ ...first, kg: "33.35" }])).toThrow(
      "ไม่พอ (มี 33.34 กก.)",
    );
  });

  it("warns past a PO รมควัน's room only by what prints", () => {
    const db = mutate(fresh(), owner, "smokeOrder", { rawKg: "1" }, "", day);
    last(db).values.rawKg = "9.685";
    const so = last(db).lotId;
    expect(capacityWarning(db, so, Weight.of(9.69))).toBe("");
    expect(capacityWarning(db, so, Weight.of(9.7))).toBe(
      "เกินน้ำหนักของ PO รมควัน 0.01 กก. (เหลือ 9.69 กก.) แต่ยังบันทึกได้",
    );
  });

  it("sets a balance over thousandths: it then holds the figure typed exactly", () => {
    const db = holding("9.688");
    const name = "เนื้อรมควัน";
    const set = (kg: string) =>
      editMeatStock(
        db,
        owner,
        type,
        { name, previousName: name, kg, previousKg: "9.69", note: "นับจริง" },
        day,
      );
    const next = set("5.5");
    expect(last(next).values.qty).toBe("-4.188");
    expect(centralMeatStock(next, type)).toEqual(Weight.of(5.5));
    // The web's own figure stands when only the reason is edited.
    expect(() => edit(next, last(next).id, { note: "นับใหม่" })).not.toThrow();
    // An untouched prefill is no change.
    expect(() => set("9.69")).toThrow("ไม่มีข้อมูลเปลี่ยนแปลง");
    const sku = "CM-0001";
    const branch = adjustStock(
      move(db, "9.69"),
      owner,
      { sku, place: "ศาลาแดง", qty: "3.25", note: "นับจริง" },
      day,
    );
    expect(branchItem(branch, "ศาลาแดง", type, day).remaining).toEqual(
      Weight.of(3.25),
    );
  });

  it("fills a waste receipt left empty with 2 decimals", () => {
    let db = mutate(
      fresh(),
      owner,
      "purchase",
      { supplier: "Foodiva", orderedKg: "100", wasteKg: "24", price: "500" },
      "",
      day,
    );
    last(db).values.wasteKg = "24.106";
    db = mutate(db, owner, "ownerWasteReceive", {}, last(db).lotId, day);
    expect(last(db).values.receivedKg).toBe("24.11");
  });

  it("keeps an old note's third decimal through an edit, and through a delete and its undo", () => {
    const db = holding("769.447");
    const id = last(db).id;
    const edited = edit(db, id, { note: "แก้เหตุผล", qty: "769.447" });
    expect(centralMeatStock(edited, type)).toEqual(Weight.of(769.447));
    expect(centralMeatStock(edited, type).digits()).toBe("769.45");
    expect(() => edit(db, id, { qty: "769.448" })).toThrow(
      "ใส่ทศนิยมได้ไม่เกิน 2 ตำแหน่ง",
    );
    const gone = mutate(db, owner, "void", { targetId: id }, "", day);
    expect(centralMeatStock(gone, type).isZero()).toBe(true);
    const back = mutate(
      gone,
      owner,
      "void",
      { targetId: last(gone).id },
      "",
      day,
    );
    expect(centralMeatStock(back, type)).toEqual(Weight.of(769.447));
  });

  it("edits an old dispatch of one PO, opened by the form as a line, with its weight untouched", () => {
    let db = mutate(
      fresh(),
      owner,
      "purchase",
      { supplier: "Foodiva", orderedKg: "100", price: "500" },
      "",
      day,
    );
    const po = last(db).lotId;
    db = mutate(db, owner, "smokeOrder", { rawKg: "100" }, "", day);
    const so = last(db).lotId;
    db = mutate(
      db,
      owner,
      "dispatch",
      { dispatchKg: "88", poLines: JSON.stringify([{ poLotId: po, kg: 88 }]) },
      so,
      day,
    );
    delete last(db).values.poLines;
    Object.assign(last(db).values, { poLotId: po, dispatchKg: "88.012" });
    const next = edit(db, last(db).id, {
      note: "แก้หมายเหตุ",
      poLines: JSON.stringify([{ poLotId: po, kg: 88.012 }]),
    });
    expect(poInfo(next, po).sentKg).toEqual(Weight.of(88.012));
  });

  it("deletes a PO whose meat holds thousandths with every balance as it was", () => {
    let db = mutate(
      fresh(),
      owner,
      "purchase",
      { supplier: "Foodiva", orderedKg: "100", price: "500" },
      "",
      day,
    );
    const po = last(db).lotId;
    db = mutate(
      db,
      owner,
      "smokeOrder",
      { rawKg: "100", outputMeatType: type },
      "",
      day,
    );
    const so = last(db).lotId;
    db = mutate(
      db,
      owner,
      "dispatch",
      { dispatchKg: "90", poLines: JSON.stringify([{ poLotId: po, kg: 90 }]) },
      so,
      day,
    );
    db = mutate(db, owner, "smoked", { smokedKg: "80" }, so, day);
    last(db).values.smokedKg = "80.447";
    const { db: gone, group } = deleteLot(db, owner, so, day);
    expect(centralMeatStock(gone, type)).toEqual(Weight.of(80.447));
    // A few grams in all are kept too.
    const few = structuredClone(db);
    last(few).values.smokedKg = "0.004";
    expect(centralMeatStock(few, type)).toEqual(Weight.of(0.004));
    expect(centralMeatStock(deleteLot(few, owner, so, day).db, type)).toEqual(
      Weight.of(0.004),
    );
    expect(centralMeatStock(undoGroup(gone, owner, group, day), type)).toEqual(
      Weight.of(80.447),
    );
  });

  it("counts a sale's grams exactly, day after day", () => {
    const branch: Actor = { role: "branch", branch: "ศาลาแดง" };
    let db = mutate(
      fresh(),
      owner,
      "config",
      {
        materialList: JSON.stringify([
          { id: "oil", name: "น้ำมัน", unit: "ลิตร" },
        ]),
        products: JSON.stringify([
          { id: "box", name: "กล่อง", items: [{ id: "oil", qty: "0.004" }] },
        ]),
      },
      "",
      day,
    );
    db = adjustStock(
      db,
      owner,
      {
        sku: JSON.parse(db.config.materialList)[0].code,
        place: "ศาลาแดง",
        qty: "1",
        note: "นับจริง",
      },
      "2026-09-01",
    );
    for (const on of ["2026-09-02", "2026-09-03", "2026-09-04"])
      db = mutate(db, branch, "sale", { boxes: "1" }, "", on);
    expect(branchItem(db, "ศาลาแดง", "oil", day).remaining.value).toBe(0.988);
    // The sale form lists what the save counts, even a take that prints as 0.
    const line = salePreview(db, "ศาลาแดง", { boxes: "1" }, day).find(
      (l) => l.id === "oil",
    );
    expect(line?.take.value).toBe(0.004);
    expect(line?.take.format()).toBe("0 ลิตร");
    expect(line?.left.value).toBe(0.984);
  });
});

describe("prices in Settings take 2 decimals at most", () => {
  const save = (db: Database, values: Record<string, string>) =>
    mutate(db, owner, "config", values, "", day);
  const money = (...rows: object[]) => ({ productMoney: JSON.stringify(rows) });
  const past = "ใส่ทศนิยมได้ไม่เกิน 2 ตำแหน่ง";

  it("refuses a finer price, per product, per channel and of a plain setting", () => {
    const db = fresh();
    expect(() => save(db, { boxPrice: "350.555" })).toThrow(
      `ราคากล่อง: ${past}`,
    );
    expect(() => save(db, { shippingFee: "6000.125" })).toThrow(
      `ค่าขนส่งไป-กลับต่อรอบ: ${past}`,
    );
    expect(() => save(db, money({ id: "box", price: "350.555" }))).toThrow(
      `ราคาขาย: ${past}`,
    );
    expect(() =>
      save(
        db,
        money({ id: "box", price: "350", prices: { lineMan: "399.999" } }),
      ),
    ).toThrow(`ราคาขาย LINE MAN: ${past}`);
    expect(() =>
      save(
        db,
        money({ id: "box", price: "350.55", prices: { lineMan: "399.50" } }),
      ),
    ).not.toThrow();
  });

  it("lets a rate, a cost per piece, a recipe's weight and a GP % be finer", () => {
    const db = fresh();
    expect(() =>
      save(db, {
        smokeRate: "220.125",
        smokeRate1000: "200.125",
        smokeRate1500: "180.125",
        packCost: "25.125",
        packKg: "0.104",
        products: JSON.stringify([
          {
            id: "box",
            name: "กล่อง",
            items: [{ id: "meat-cooked", qty: "104.125" }],
          },
        ]),
        ...money({ id: "box", price: "350", cost: "25.125" }),
        salesChannels: JSON.stringify([
          { key: "lineMan", name: "LINE MAN", gp: "32.125" },
        ]),
      }),
    ).not.toThrow();
  });

  it("lets an old finer price stand while another setting is saved, and holds a changed one to the rule", () => {
    const db = fresh();
    db.config.shippingFee = "6000.125";
    const row = { id: "box", price: "350.555", prices: { lineMan: "399.999" } };
    Object.assign(db.config, money(row));
    expect(() =>
      save(db, { shippingFee: "6000.125", smokeRate: "221" }),
    ).not.toThrow();
    expect(() => save(db, money({ ...row, cost: "30" }))).not.toThrow();
    expect(() => save(db, money({ ...row, price: "350.556" }))).toThrow(past);
    // A return's form starts at a fee its own field takes.
    expect(defaults("return", db.config).shippingFee).toBe("6000.13");
  });
});
