/** The values a user reads are money or a quantity, never a bare number: each is an integer of
 *  its minor unit (satang; thousandths of a kg or of a stock unit), so a sum is exact, 0.1 + 0.2
 *  is 0.3 and -0 cannot exist. `of` takes a figure the web worked out (rounded to the minor
 *  unit), `parse` takes what a user typed (refused, as a Thai message, past the input rules):
 *  2 decimals at most, of money and of a quantity alike.
 *  Pure: no React, no Supabase. */

/** Rounded half away from zero, as Intl prints; 15 significant digits first, so 1.005 × 100
 *  (100.49999…) is 100.5. `+ 0` turns -0 into 0. Not a number is 0. */
const toMinor = (x: number, scale: number) => {
  if (!Number.isFinite(x)) return 0;
  const scaled = Number((x * scale).toPrecision(15));
  return Math.sign(scaled) * Math.round(Math.abs(scaled)) + 0;
};

/** `x` rounded once to `places` decimals, half away from zero, never -0. */
export const roundTo = (x: number, places: number) =>
  toMinor(x, 10 ** places) / 10 ** places;

const badNumber = "ใส่เป็นตัวเลข 0 ขึ้นไป";
/** Typed text to an integer of `places` decimals, exactly (no float on the way), or a Thai
 *  message. A plain decimal only ("12", "12.5", ".5"; not "1e3" or "0x10"); "-" only when
 *  `signed`; trailing zeros past `places` do not count ("120.500" is 120.5). */
function parseMinor(
  text: string,
  places: number,
  label: string,
  signed: boolean,
): number | string {
  const at = label ? `${label}: ` : "";
  const m = /^(-)?(\d*)(?:\.(\d*))?$/.exec(text.trim());
  if (!m || !(m[2] || m[3])) return at + (signed ? "ใส่เป็นตัวเลข" : badNumber);
  if (m[1] && !signed) return at + badNumber;
  const fraction = (m[3] ?? "").replace(/0+$/, "");
  if (fraction.length > places)
    return `${at}ใส่ทศนิยมได้ไม่เกิน ${places} ตำแหน่ง`;
  const minor =
    Number(m[2] || "0") * 10 ** places + Number(fraction.padEnd(places, "0"));
  return (m[1] ? -minor : minor) + 0;
}

export type ParseOptions = { label?: string; signed?: boolean };

/** Baht, held in satang. May be negative: a loss, a balance owed, a refund. */
export class Money {
  private constructor(readonly satang: number) {}
  static of(baht: number) {
    return new Money(toMinor(baht, 100));
  }
  /** What a user typed: at most 2 decimals (more is refused, never rounded); not below 0
   *  unless `signed`. */
  static parse(
    text: string,
    { label = "", signed = false }: ParseOptions = {},
  ) {
    const minor = parseMinor(text, 2, label, signed);
    return typeof minor === "string" ? minor : new Money(minor);
  }
  static readonly zero = new Money(0);
  static sum(list: Money[]) {
    return new Money(list.reduce((a, m) => a + m.satang, 0));
  }
  get baht() {
    return this.satang / 100;
  }
  plus(other: Money) {
    return new Money(this.satang + other.satang);
  }
  minus(other: Money) {
    return new Money(this.satang - other.satang);
  }
  /** Times a plain factor (a count, a rate), rounded to the satang. */
  times(factor: number) {
    return new Money(toMinor((this.satang * factor) / 100, 100));
  }
  isZero() {
    return this.satang === 0;
  }
  isNegative() {
    return this.satang < 0;
  }
  isPositive() {
    return this.satang > 0;
  }
  negate() {
    return new Money(-this.satang + 0);
  }
  /** −1, 0 or 1. */
  compare(other: Money) {
    return Math.sign(this.satang - other.satang);
  }
  gt(other: Money) {
    return this.satang > other.satang;
  }
  lt(other: Money) {
    return this.satang < other.satang;
  }
  /** Two decimals with grouping, signed as Intl signs it: "1,234.50", "-12.00". */
  digits() {
    return (this.satang / 100).toLocaleString("th-TH", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }
  /** "฿1,234.50", "−฿150.50". */
  format() {
    const abs = new Money(Math.abs(this.satang));
    return `${this.satang < 0 ? "−" : ""}฿${abs.digits()}`;
  }
  toString() {
    return this.format();
  }
}

type DigitOptions = { signed?: boolean; fixed?: boolean };

/** A quantity of one unit ("กก." or a stock item's own): typed and printed with 2 decimals at
 *  most, held in thousandths, because a recipe is in grams (104 g a box) and rounding each take
 *  to 10 g would drift the stock; old notes hold 3 decimals too. So that the hidden thousandths
 *  never block a user, a quantity is zero, negative or positive as it prints (`rounded`): 9.69
 *  taken from 9.688 leaves nothing, not a shortage. Sums and `compare` / `gt` / `lt` / `milli`
 *  are exact. As a balance it is never below 0. */
export class Quantity {
  private constructor(
    readonly milli: number,
    readonly unit: string,
  ) {}
  static of(value: number, unit = "") {
    return new Quantity(toMinor(value, 1000), unit);
  }
  /** What a user typed: at most 2 decimals; not below 0 unless `signed` (a change, not a
   *  balance). */
  static parse(
    text: string,
    {
      unit = "",
      label = "",
      signed = false,
    }: ParseOptions & { unit?: string } = {},
  ) {
    const minor = parseMinor(text, 2, label, signed);
    return typeof minor === "string" ? minor : new Quantity(minor * 10, unit);
  }
  static zero(unit = "") {
    return new Quantity(0, unit);
  }
  static sum(list: Quantity[], unit = list[0]?.unit ?? "") {
    return new Quantity(
      list.reduce((a, q) => a + q.milli, 0),
      unit,
    );
  }
  get value() {
    return this.milli / 1000;
  }
  plus(other: Quantity) {
    return new Quantity(this.milli + other.milli, this.unit);
  }
  minus(other: Quantity) {
    return new Quantity(this.milli - other.milli, this.unit);
  }
  /** Quantity × price per unit, rounded to the satang: 2.5 กก. × ฿120.50 = ฿301.25. */
  times(price: Money) {
    return Money.of((this.milli * price.satang) / 100_000);
  }
  /** As printed: to 2 decimals, a half up, below zero too, so what is left once a balance's
   *  printed figure is taken (9.685 − 9.69) is 0, never -0.01: on purpose a negative half goes
   *  toward zero, unlike `toMinor`. What a form is prefilled with. */
  rounded() {
    return new Quantity(Math.round(this.milli / 10) * 10 + 0, this.unit);
  }
  /** Whether it prints as 0 (`milli` says whether it is exactly 0). */
  isZero() {
    return this.rounded().milli === 0;
  }
  isNegative() {
    return this.rounded().milli < 0;
  }
  isPositive() {
    return this.rounded().milli > 0;
  }
  /** The printed figure without its sign. */
  abs() {
    return new Quantity(Math.abs(this.rounded().milli), this.unit);
  }
  compare(other: Quantity) {
    return Math.sign(this.milli - other.milli);
  }
  gt(other: Quantity) {
    return this.milli > other.milli;
  }
  lt(other: Quantity) {
    return this.milli < other.milli;
  }
  /** Two decimals at most, no trailing zeros unless `fixed` (a document),
   *  grouped ("1,234.5"). Below 0 prints 0 (old data), unless `signed`: a change, "-5". */
  digits({ signed = false, fixed = false }: DigitOptions = {}) {
    const { value } = this.rounded();
    return (signed ? value : Math.max(0, value)).toLocaleString("th-TH", {
      minimumFractionDigits: fixed ? 2 : 0,
      maximumFractionDigits: 2,
    });
  }
  /** "17.9 กก.", "3 ชิ้น"; just the digits when it has no unit. */
  format(options?: DigitOptions) {
    const digits = this.digits(options);
    return this.unit ? `${digits} ${this.unit}` : digits;
  }
  toString() {
    return this.format();
  }
}

/** A weight: a Quantity in กก. */
export const kgUnit = "กก.";
export const Weight = {
  of: (kg: number) => Quantity.of(kg, kgUnit),
  parse: (text: string, options?: ParseOptions) =>
    Quantity.parse(text, { ...options, unit: kgUnit }),
  zero: Quantity.zero(kgUnit),
};
