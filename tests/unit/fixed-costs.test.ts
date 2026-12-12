import { describe, expect, it } from "vitest";
import { accountById } from "@/lib/accounts";
import {
  fixedCosts,
  mutate,
  purgeBlock,
  purgeConfigRow,
  restoreConfigRow,
  seed,
} from "@/lib/store";

const owner = accountById("owner")!;
const day = "2026-12-01";
const save = (rows: object[], db = seed) =>
  mutate(db, owner, "config", { fixedCosts: JSON.stringify(rows) }, "", day);
const rent = {
  id: "fc-1",
  name: "ค่าเช่า",
  amount: "25000",
  branch: "ศาลาแดง",
};
const office = { id: "fc-2", name: "เงินเดือน", amount: "45000.5", branch: "" };

describe("fixed costs", () => {
  it("reads none by default and the saved rows as numbers, central as ''", () => {
    expect(fixedCosts(seed.config)).toEqual([]);
    expect(fixedCosts(save([rent, office]).config)).toEqual([
      { id: "fc-1", name: "ค่าเช่า", amount: 25000, branch: "ศาลาแดง" },
      { id: "fc-2", name: "เงินเดือน", amount: 45000.5, branch: "" },
    ]);
  });

  it("refuses a missing or bad amount, an unknown branch and a taken name", () => {
    expect(() => save([{ ...rent, amount: "" }])).toThrow(
      "ค่าใช้จ่ายคงที่ต่อเดือน: ยังไม่ได้ใส่ยอดเงินของ「ค่าเช่า」",
    );
    expect(() => save([{ ...rent, amount: "-5" }])).toThrow(
      "ยอดเงินของ「ค่าเช่า」ใส่เป็นตัวเลข 0 ขึ้นไป",
    );
    expect(() => save([{ ...rent, branch: "บางนา" }])).toThrow(
      "เลือกสาขาหรือส่วนกลางของ「ค่าเช่า」",
    );
    expect(() => save([{ ...rent, name: "" }])).toThrow("ยังไม่ได้ใส่ชื่อ");
    expect(() => save([rent, { ...office, name: " ค่าเช่า " }])).toThrow(
      "มีรายการนี้อยู่แล้ว",
    );
  });

  it("deletes, restores and purges a row", () => {
    const saved = save([rent, office]);
    const removed = save([{ ...rent, removed: "1" }, office], saved);
    expect(fixedCosts(removed.config)[0].removed).toBeTruthy();
    expect(
      fixedCosts(
        restoreConfigRow(removed, owner, "fixedCosts", "fc-1", day).config,
      )[0].removed,
    ).toBeFalsy();
    expect(purgeBlock(removed, "fixedCosts", "fc-1")).toBeUndefined();
    expect(
      fixedCosts(
        purgeConfigRow(removed, owner, "fixedCosts", "fc-1", day).config,
      ),
    ).toEqual([office].map((o) => ({ ...o, amount: 45000.5 })));
  });
});
