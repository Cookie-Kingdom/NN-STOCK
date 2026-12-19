import { expect, test } from "vitest";
import { bahtText } from "@/lib/format";
import { Money } from "@/lib/units";

test("bahtText writes baht in Thai words", () => {
  expect(bahtText(Money.of(0))).toBe("ศูนย์บาทถ้วน");
  expect(bahtText(Money.of(1))).toBe("หนึ่งบาทถ้วน");
  expect(bahtText(Money.of(10))).toBe("สิบบาทถ้วน");
  expect(bahtText(Money.of(11))).toBe("สิบเอ็ดบาทถ้วน");
  expect(bahtText(Money.of(21))).toBe("ยี่สิบเอ็ดบาทถ้วน");
  expect(bahtText(Money.of(101))).toBe("หนึ่งร้อยเอ็ดบาทถ้วน");
  expect(bahtText(Money.of(1200))).toBe("หนึ่งพันสองร้อยบาทถ้วน");
  expect(bahtText(Money.of(1_000_001))).toBe("หนึ่งล้านเอ็ดบาทถ้วน");
  expect(bahtText(Money.of(12_345_678.9))).toBe(
    "สิบสองล้านสามแสนสี่หมื่นห้าพันหกร้อยเจ็ดสิบแปดบาทเก้าสิบสตางค์",
  );
  expect(bahtText(Money.of(2_000_000_000))).toBe("สองพันล้านบาทถ้วน");
});

test("bahtText writes satang, alone or after baht", () => {
  expect(bahtText(Money.of(101.5))).toBe("หนึ่งร้อยเอ็ดบาทห้าสิบสตางค์");
  expect(bahtText(Money.of(0.25))).toBe("ยี่สิบห้าสตางค์");
  expect(bahtText(Money.of(1284.01))).toBe(
    "หนึ่งพันสองร้อยแปดสิบสี่บาทหนึ่งสตางค์",
  );
  expect(bahtText(Money.of(-5))).toBe("ลบห้าบาทถ้วน");
});
