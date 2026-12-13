import { describe, expect, it, vi } from "vitest";

// The page renders the note list, whose attachments import the Supabase client: local mode.
vi.hoisted(() => {
  process.env.NEXT_PUBLIC_LOCAL_DB = "1";
});
import { staffWages } from "@/components/organisms/owner/StaffPage";
import { sampleData } from "@/lib/store/demo";
import {
  channelSales,
  entries,
  expenseTypeOf,
  kindsFor,
  kindsForPage,
  labourType,
  monthPl,
  mutate,
  purgeBlock,
  seed,
  staffLedger,
  staffList,
  type Actor,
  type Values,
} from "@/lib/store";

const db = sampleData("2026-12-07");

describe("Staff wages", () => {
  it("shows no wages and no share without notes", () => {
    const w = staffWages(seed, "2026-12");
    expect(w).toMatchObject({ total: 0, sales: 0, share: null });
    expect(w.ids.size).toBe(0);
  });

  it("counts the ค่าแรง lines the P&L counts, split by place, against sales after GP", () => {
    const year = "2026";
    const w = staffWages(db, year);
    const pl = Object.entries(monthPl(db, year).byCategory)
      .filter(([category]) => expenseTypeOf(category) === labourType)
      .reduce((a, [, amount]) => a + amount, 0);
    expect(w.total).toBeGreaterThan(0);
    expect(w.total).toBeCloseTo(pl);
    expect(Object.values(w.byPlace).reduce((a, b) => a + b, 0)).toBeCloseTo(
      w.total,
    );
    expect(w.sales).toBeCloseTo(
      channelSales(db, year, `${year}~`).reduce((a, c) => a + c.net, 0),
    );
    expect(w.share).toBeCloseTo(w.total / w.sales);
    expect(w.ids.size).toBeGreaterThan(0);
  });

  it("waits for the sales money while pieces sold have none (T01)", () => {
    const w = staffWages(db, "2026");
    expect(w.unpriced).toBeGreaterThan(0);
    expect(staffWages(seed, "2026").unpriced).toBe(0);
  });

  it("counts an old expense typed payroll as ค่าแรง, as the P&L does", () => {
    const before = staffWages(db, "2026");
    const withOld = {
      ...db,
      entries: [
        ...db.entries,
        {
          id: "old-payroll",
          at: "2026-12-07T15:00:00.000Z",
          kind: "expense" as const,
          role: "owner" as const,
          lotId: "",
          branch: "",
          date: "2026-12-07",
          values: { itemType: "payroll", item: "พี่เอ", amount: "1000" },
        },
      ],
    };
    const w = staffWages(withOld, "2026");
    expect(w.total).toBeCloseTo(before.total + 1000);
    expect(w.ids.has("old-payroll")).toBe(true);
    const pl = Object.entries(monthPl(withOld, "2026").byCategory)
      .filter(([category]) => expenseTypeOf(category) === labourType)
      .reduce((a, [, amount]) => a + amount, 0);
    expect(w.total).toBeCloseTo(pl);
  });
});

describe("Staff roster, work days and wages (2026-12-13)", () => {
  const owner = { role: "owner" } as const;
  const branch = { role: "branch", branch: "ศาลาแดง" } as const;
  const staff = (rows: object[], db = seed, date = "2026-12-01") =>
    mutate(db, owner, "config", { staffList: JSON.stringify(rows) }, "", date);
  const base = staff([
    {
      name: "แพร",
      role: "หน้าร้าน",
      type: "daily",
      rate: "500",
      ot: "80",
      place: "ศาลาแดง",
    },
    {
      name: "ต้น",
      role: "ครัว",
      type: "monthly",
      rate: "15500",
      place: "central",
    },
  ]);
  const work = (
    db: typeof seed,
    values: Record<string, string>,
    date = "2026-12-02",
    by: Actor = owner,
  ) => mutate(db, by, "workDay", values, "", date);

  it("issues ST- codes one past the highest and stamps since", () => {
    const list = staffList(base.config);
    expect(list.map((s) => s.id)).toEqual(["ST-0001", "ST-0002"]);
    expect(list[0]).toMatchObject({
      type: "daily",
      rate: 500,
      ot: 80,
      since: "2026-12-01",
    });
    const more = staff(
      [
        ...JSON.parse(base.config.staffList),
        { name: "ใหม่", type: "daily", rate: "400", place: "central" },
      ],
      base,
    );
    expect(staffList(more.config).at(-1)!.id).toBe("ST-0003");
  });

  it("refuses a roster row with no type, no rate, an unknown place or a name taken", () => {
    const row = { name: "เอ", type: "daily", rate: "400", place: "central" };
    expect(() => staff([{ ...row, type: "weekly" }])).toThrow("เลือกประเภท");
    expect(() => staff([{ ...row, rate: "0" }])).toThrow("ค่าแรง");
    expect(() => staff([{ ...row, place: "nowhere" }])).toThrow("ที่ประจำ");
    expect(() => staff([row, { ...row }])).toThrow("มีรายการนี้อยู่แล้ว");
  });

  it("takes a daily member's day once per date and refuses the rest", () => {
    const db = work(base, {
      staff: "ST-0001",
      place: "central",
      days: "1",
      ot: "2",
    });
    expect(() =>
      work(db, { staff: "ST-0001", place: "central", days: "0.5" }),
    ).toThrow("ไว้แล้ว");
    expect(() =>
      work(base, { staff: "ST-0002", place: "central", days: "1" }),
    ).toThrow("เลือกพนักงาน");
    expect(() =>
      work(base, { staff: "ST-0001", place: "central", days: "2" }),
    ).toThrow();
    expect(() =>
      work(base, { staff: "", place: "central", days: "1" }),
    ).toThrow("เลือกพนักงาน");
    const gone = staff(
      JSON.parse(base.config.staffList).map((r: Values) => ({
        ...r,
        removed: r.id === "ST-0001" ? "1" : undefined,
      })),
      base,
    );
    expect(staffList(gone.config)[0]).toMatchObject({
      removed: "1",
      removedOn: "2026-12-01",
    });
    expect(() =>
      work(gone, { staff: "ST-0001", place: "central", days: "1" }),
    ).toThrow();
  });

  it("lets a point record its own work days only; the Owner's at a point is the point's", () => {
    const own = work(
      base,
      { staff: "ST-0001", days: "1" },
      "2026-12-02",
      branch,
    );
    expect(own.entries.at(-1)).toMatchObject({
      role: "branch",
      branch: "ศาลาแดง",
    });
    expect(own.entries.at(-1)!.values.place).toBe("ศาลาแดง");
    expect(() =>
      work(
        base,
        { staff: "ST-0001", place: "central", days: "1" },
        "2026-12-02",
        branch,
      ),
    ).toThrow();
    const forIt = work(base, { staff: "ST-0001", place: "มีนบุรี", days: "1" });
    expect(forIt.entries.at(-1)).toMatchObject({
      role: "branch",
      branch: "มีนบุรี",
      actor: "owner",
    });
    expect(kindsFor(branch)).toContain("workDay");
    expect(kindsFor(owner)).toContain("workDay");
  });

  it("accrues days and OT at the rate of the day, a salary by days passed, against wages paid", () => {
    let db = work(
      base,
      { staff: "ST-0001", place: "central", days: "1", ot: "2" },
      "2026-12-02",
    );
    db = work(
      db,
      { staff: "ST-0001", place: "central", days: "0.5" },
      "2026-12-04",
    );
    // A raise from the 5th: the days before stay at 500.
    db = mutate(
      db,
      owner,
      "config",
      {
        staffList: JSON.stringify(
          JSON.parse(db.config.staffList).map((r: Values) =>
            r.id === "ST-0001" ? { ...r, rate: "600" } : r,
          ),
        ),
        effectiveFrom: "2026-12-05",
      },
      "",
      "2026-12-05",
    );
    db = work(
      db,
      { staff: "ST-0001", place: "central", days: "1" },
      "2026-12-06",
    );
    db = mutate(
      db,
      owner,
      "expense",
      {
        source: "transfer",
        itemType: labourType,
        purpose: "company",
        warehouse: "central",
        staff: "ST-0001",
        amount: "1000",
      },
      "",
      "2026-12-06",
    );
    db = mutate(
      db,
      owner,
      "expense",
      {
        source: "transfer",
        itemType: labourType,
        purpose: "company",
        warehouse: "central",
        item: "พี่เอ",
        amount: "300",
      },
      "",
      "2026-12-06",
    );
    expect(entries(db, "expense").at(-2)!.values.item).toBe("แพร");
    const l = staffLedger(db, "2026-12", "2026-12-10");
    const prae = l.rows.find((r) => r.member.id === "ST-0001")!;
    expect(prae).toMatchObject({ days: 2.5, otHours: 2 });
    expect(prae.accrued).toBeCloseTo(500 + 160 + 250 + 600);
    expect(prae.paid).toBe(1000);
    expect(prae.owed).toBeCloseTo(510);
    const ton = l.rows.find((r) => r.member.id === "ST-0002")!;
    expect(ton.accrued).toBeCloseTo((15500 * 10) / 31);
    expect(l.unassigned).toBe(300);
    expect(l.paid).toBe(1300);
    expect(l.owed).toBeCloseTo(510 + ton.accrued);
    expect(l.shifts.map((s) => s.entry.date)).toEqual([
      "2026-12-06",
      "2026-12-04",
      "2026-12-02",
    ]);
    expect(staffWages(db, "2026-12").total).toBe(l.paid);
    // A member a note names is never deleted for good.
    expect(
      purgeBlock(
        staff(
          JSON.parse(db.config.staffList).map((r: Values) => ({
            ...r,
            removed: "1",
          })),
          db,
          "2026-12-10",
        ),
        "staffList",
        "ST-0001",
      ),
    ).toContain("ลบถาวรไม่ได้");
  });

  describe("edge cases", () => {
    const wage = (
      db: typeof seed,
      staff: string,
      amount: string,
      date = "2026-12-06",
    ) =>
      mutate(
        db,
        owner,
        "expense",
        {
          source: "transfer",
          itemType: labourType,
          purpose: "company",
          warehouse: "central",
          staff,
          amount,
        },
        "",
        date,
      );
    const rows = (db: typeof seed) =>
      JSON.parse(db.config.staffList) as Values[];
    const saveRows = (
      db: typeof seed,
      list: Values[],
      date: string,
      extra: Values = {},
    ) =>
      mutate(
        db,
        owner,
        "config",
        { staffList: JSON.stringify(list), ...extra },
        "",
        date,
      );
    const row = (db: typeof seed, id: string, today = "2026-12-10") =>
      staffLedger(db, "2026-12", today).rows.find((r) => r.member.id === id)!;

    it("still matches a renamed staff member by id", () => {
      let db = work(base, { staff: "ST-0001", place: "central", days: "1" });
      db = wage(db, "ST-0001", "500");
      db = saveRows(
        db,
        rows(db).map((r) => (r.id === "ST-0001" ? { ...r, name: "แพรวา" } : r)),
        "2026-12-07",
      );
      const r = row(db, "ST-0001");
      expect(r.member.name).toBe("แพรวา");
      expect(r).toMatchObject({ accrued: 500, paid: 500, owed: 0 });
    });

    it("stops a monthly salary on the day the member is deleted", () => {
      const db = saveRows(
        base,
        rows(base).map((r) =>
          r.id === "ST-0002" ? { ...r, removed: "1" } : r,
        ),
        "2026-12-06",
      );
      expect(row(db, "ST-0002").accrued).toBeCloseTo((15500 * 5) / 31);
    });

    it("shows a row paid past its wages as owed below 0, left out of the total owed", () => {
      let db = work(base, { staff: "ST-0001", place: "central", days: "1" });
      db = wage(db, "ST-0001", "2000");
      expect(row(db, "ST-0001").owed).toBe(-1500);
      const l = staffLedger(db, "2026-12", "2026-12-10");
      expect(l.owed).toBeCloseTo(row(db, "ST-0002").accrued);
    });

    it("counts a monthly raise from its day only", () => {
      const db = saveRows(
        base,
        rows(base).map((r) =>
          r.id === "ST-0002" ? { ...r, rate: "31000" } : r,
        ),
        "2026-12-06",
        { effectiveFrom: "2026-12-06" },
      );
      expect(row(db, "ST-0002").accrued).toBeCloseTo(
        (15500 * 5) / 31 + (31000 * 5) / 31,
      );
    });

    it("refuses an edit that makes a second day of one member", () => {
      let db = work(
        base,
        { staff: "ST-0001", place: "central", days: "1" },
        "2026-12-02",
      );
      db = work(
        db,
        { staff: "ST-0001", place: "central", days: "1" },
        "2026-12-03",
      );
      const id = db.entries.at(-1)!.id;
      expect(() =>
        mutate(
          db,
          owner,
          "entryEdit",
          {
            targetId: id,
            values: "{}",
            toDate: "2026-12-02",
            reason: "ลงผิดวัน",
          },
          "",
          "2026-12-10",
        ),
      ).toThrow("ไว้แล้ว");
    });

    it("offers a point the work day on its Stock page, not the Owner", () => {
      expect(kindsForPage(branch, "meatStock")).toContain("workDay");
      expect(kindsForPage(owner, "meatStock")).not.toContain("workDay");
    });
  });
});
