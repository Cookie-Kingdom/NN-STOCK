import { describe, expect, it } from "vitest";
import { Money, Quantity, Weight } from "@/lib/units";
import { plainNumber } from "@/lib/format";

describe("Money", () => {
  it("adds exactly: 0.1 + 0.2 is 0.3, and -0 cannot occur", () => {
    const sum = Money.of(0.1).plus(Money.of(0.2));
    expect(sum.satang).toBe(30);
    expect(sum.baht).toBe(0.3);
    expect(Money.sum([Money.of(0.1), Money.of(0.2)]).baht).toBe(0.3);
    // Ten satang ten thousand times over: floats give 1000.0000000001588.
    const many = Array.from({ length: 10000 }, () => Money.of(0.1));
    expect(Money.sum(many).baht).toBe(1000);
    expect(Object.is(Money.zero.negate().satang, 0)).toBe(true);
    expect(Object.is(Money.of(-0.0000001).satang, 0)).toBe(true);
    expect(Object.is(Money.of(0.3).minus(Money.of(0.3)).satang, 0)).toBe(true);
    expect(Money.of(-0.004).format()).toBe("฿0.00");
  });

  it("rounds a worked-out figure to the satang, half away from zero", () => {
    expect(Money.of(1.005).satang).toBe(101);
    expect(Money.of(-1.005).satang).toBe(-101);
    expect(Weight.of(2.5).times(Money.of(120.5)).baht).toBe(301.25);
    expect(Money.of(10).times(1 / 3).baht).toBe(3.33);
  });

  it("parses what a user typed: more than 2 decimals or a minus is refused, never rounded", () => {
    expect(Money.parse("120.555", { label: "ยอด" })).toBe(
      "ยอด: ใส่ทศนิยมได้ไม่เกิน 2 ตำแหน่ง",
    );
    expect(Money.parse("-5", { label: "ยอด" })).toBe(
      "ยอด: ใส่เป็นตัวเลข 0 ขึ้นไป",
    );
    expect(Money.parse("1e3")).toBe("ใส่เป็นตัวเลข 0 ขึ้นไป");
    expect((Money.parse("120.50") as Money).satang).toBe(12050);
    // Trailing zeros are no decimal places.
    expect((Money.parse("120.500") as Money).baht).toBe(120.5);
    expect((Money.parse("-5", { signed: true }) as Money).baht).toBe(-5);
  });

  it("prints as the pages do", () => {
    expect(Money.of(1234.5).format()).toBe("฿1,234.50");
    expect(Money.of(-150.5).format()).toBe("−฿150.50");
    expect(String(Money.zero)).toBe("฿0.00");
    expect(Money.of(-12).digits()).toBe("-12.00");
    expect(Money.of(5).gt(Money.of(4))).toBe(true);
    expect(Money.of(-1).isNegative()).toBe(true);
    expect(Money.of(3).compare(Money.of(3))).toBe(0);
  });
});

describe("Quantity", () => {
  it("adds exactly and never holds -0", () => {
    expect(Weight.of(0.1).plus(Weight.of(0.2)).value).toBe(0.3);
    const residue = Weight.of(17.9).minus(Weight.of(17.9000001));
    expect(Object.is(residue.milli, 0)).toBe(true);
    expect(residue.isZero()).toBe(true);
    expect(residue.format()).toBe("0 กก.");
  });

  it("parses what a user typed: a negative weight and more than 2 decimals are refused", () => {
    expect(Weight.parse("-1", { label: "น้ำหนัก" })).toBe(
      "น้ำหนัก: ใส่เป็นตัวเลข 0 ขึ้นไป",
    );
    expect(Weight.parse("1.234", { label: "น้ำหนัก" })).toBe(
      "น้ำหนัก: ใส่ทศนิยมได้ไม่เกิน 2 ตำแหน่ง",
    );
    expect(Weight.parse("abc", { label: "น้ำหนัก", signed: true })).toBe(
      "น้ำหนัก: ใส่เป็นตัวเลข",
    );
    expect((Weight.parse("1.23") as Quantity).milli).toBe(1230);
    expect((Weight.parse("1.230") as Quantity).milli).toBe(1230);
    // A change may be negative.
    expect((Weight.parse("-2.5", { signed: true }) as Quantity).value).toBe(
      -2.5,
    );
  });

  it("prints two decimals at most with its unit, and a balance below zero as 0", () => {
    expect(Weight.of(1234.5).format()).toBe("1,234.5 กก.");
    expect(Weight.of(1.005).format()).toBe("1.01 กก.");
    expect(Quantity.of(3, "ชิ้น").format()).toBe("3 ชิ้น");
    expect(Weight.of(-3).format()).toBe("0 กก.");
    expect(Weight.of(-3).format({ signed: true })).toBe("-3 กก.");
    expect(Quantity.sum([Weight.of(1), Weight.of(2)]).format()).toBe("3 กก.");
  });

  it("is zero, negative or positive as it prints, and sums to the gram", () => {
    // What is left once the printed figure of a balance is taken.
    for (const [held, typed] of [
      [9.688, 9.69],
      [9.685, 9.69],
      [9.684, 9.68],
    ]) {
      expect(Weight.of(held).rounded().value).toBe(typed);
      const left = Weight.of(held).minus(Weight.of(typed));
      expect(left.isZero(), String(held)).toBe(true);
      expect(left.isNegative()).toBe(false);
      expect(left.isPositive()).toBe(false);
      expect(left.format({ signed: true })).toBe("0 กก.");
      const over = left.minus(Weight.of(0.01));
      expect(over.isNegative(), String(held)).toBe(true);
      expect(over.format({ signed: true })).toBe("-0.01 กก.");
      expect(over.abs().format()).toBe("0.01 กก.");
    }
    expect(Object.is(Weight.of(-0.004).rounded().milli, 0)).toBe(true);
    // The grams stay: ten boxes of 104 g are 1.04 kg, not 1.
    expect(
      Quantity.sum(Array.from({ length: 10 }, () => Weight.of(0.104))).value,
    ).toBe(1.04);
  });

  it("prints with its trailing zeros when asked", () => {
    expect(Weight.of(100).format({ fixed: true })).toBe("100.00 กก.");
    expect(Weight.zero.isPositive()).toBe(false);
  });
});

describe("printed figures", () => {
  it("never prints -0 from float residue", () => {
    expect(plainNumber(-0.0000001)).toBe("0");
    expect(plainNumber(17.9)).toBe("17.9");
    // Rounded once, to the hundredth it prints.
    expect(plainNumber(1.0046)).toBe("1");
    // Signed as it comes: a change, a chart's axis.
    expect(plainNumber(-5)).toBe("-5");
    expect(Money.of(-0.001).digits()).toBe("0.00");
    expect(Money.of(-0.004).format()).toBe("฿0.00");
    expect(Money.of(24000).format()).toBe("฿24,000.00");
    expect(Money.of(-150.5).format()).toBe("−฿150.50");
  });
});
