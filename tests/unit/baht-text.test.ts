import { expect, test } from "vitest";
import { bahtText } from "@/lib/format";

test("bahtText writes baht in Thai words", () => {
  expect(bahtText(0)).toBe("ศูนย์บาทถ้วน");
  expect(bahtText(1)).toBe("หนึ่งบาทถ้วน");
  expect(bahtText(10)).toBe("สิบบาทถ้วน");
  expect(bahtText(11)).toBe("สิบเอ็ดบาทถ้วน");
  expect(bahtText(21)).toBe("ยี่สิบเอ็ดบาทถ้วน");
  expect(bahtText(101)).toBe("หนึ่งร้อยเอ็ดบาทถ้วน");
  expect(bahtText(1200)).toBe("หนึ่งพันสองร้อยบาทถ้วน");
  expect(bahtText(1_000_001)).toBe("หนึ่งล้านเอ็ดบาทถ้วน");
  expect(bahtText(12_345_678.9)).toBe(
    "สิบสองล้านสามแสนสี่หมื่นห้าพันหกร้อยเจ็ดสิบแปดบาทเก้าสิบสตางค์",
  );
  expect(bahtText(2_000_000_000)).toBe("สองพันล้านบาทถ้วน");
});

test("bahtText writes satang, alone or after baht", () => {
  expect(bahtText(101.5)).toBe("หนึ่งร้อยเอ็ดบาทห้าสิบสตางค์");
  expect(bahtText(0.25)).toBe("ยี่สิบห้าสตางค์");
  expect(bahtText(1284.01)).toBe("หนึ่งพันสองร้อยแปดสิบสี่บาทหนึ่งสตางค์");
  expect(bahtText(-5)).toBe("ลบห้าบาทถ้วน");
});
