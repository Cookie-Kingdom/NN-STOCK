import { Money, Quantity, roundTo } from "./units";

/** Two decimals with grouping ("1,234.50", "-12.00"), never "-0.00": `Money.digits`.
 *  shortcut: takes a bare number until phase 2 moves the callers to `Money`. */
export const fmt = (x: number) => Money.of(x).digits();

/** A quantity as the v2 pages print it: two decimals at most, no trailing zeros ("104",
 *  "17.9"), never "-0" (`Quantity.digits`). Signed as it comes, since some callers print a
 *  change or a chart's axis. shortcut: takes a bare number until phase 2 moves the callers to
 *  `Quantity`, whose balances print 0 below 0. */
export const qty = (x: number) =>
  // Rounded once, to what it prints: 1.0046 is "1", not 1.005 and then "1.01".
  Quantity.of(roundTo(x, 2)).digits({ signed: true });

/** Baht to the satang: "฿24,000.00", "−฿150.50" (`Money.format`). */
export const baht = (x: number) => Money.of(x).format();

/** `YYYY-MM-DD` as a Thai date in the given shape; day and short month ("2 ต.ค.") by default. */
export const thaiDay = (
  date: string,
  options: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" },
) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("th-TH", {
    ...options,
    timeZone: "UTC",
  });

export const today = () =>
  new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" });

const thaiDate = new Intl.DateTimeFormat("th-TH", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

/** `YYYY-MM-DD` → Thai short date (e.g. "15 ก.ย. 2569"); anything else is returned as-is, empty → "—". */
export function dateLabel(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || "")) return value || "—";
  return thaiDate.format(new Date(`${value}T00:00:00`));
}

const thaiDigits = [
  "",
  "หนึ่ง",
  "สอง",
  "สาม",
  "สี่",
  "ห้า",
  "หก",
  "เจ็ด",
  "แปด",
  "เก้า",
];
const thaiPlaces = ["", "สิบ", "ร้อย", "พัน", "หมื่น", "แสน"];

/** A whole number under a million in Thai words; `after`: a higher group comes before it,
 *  so a lone 1 is still "เอ็ด" (1,000,001 is "หนึ่งล้านเอ็ด"). 0 is "". */
const thaiGroup = (n: number, after: boolean) => {
  const s = String(n);
  return [...s]
    .map((char, i) => {
      const d = Number(char);
      const place = s.length - 1 - i;
      if (!d) return "";
      if (place === 1)
        return `${d === 1 ? "" : d === 2 ? "ยี่" : thaiDigits[d]}สิบ`;
      if (place === 0 && d === 1 && (s.length > 1 || after)) return "เอ็ด";
      return thaiDigits[d] + thaiPlaces[place];
    })
    .join("");
};

const thaiNumber = (n: number): string =>
  n >= 1e6
    ? `${thaiNumber(Math.floor(n / 1e6))}ล้าน${thaiGroup(n % 1e6, true)}`
    : thaiGroup(n, false);

/** Baht in Thai words, as a receipt writes it: 1200 → "หนึ่งพันสองร้อยบาทถ้วน",
 *  101.5 → "หนึ่งร้อยเอ็ดบาทห้าสิบสตางค์". Rounded to the satang. */
export function bahtText(x: number) {
  const satang = Math.round(Math.abs(x) * 100);
  const whole = Math.floor(satang / 100);
  const part = satang % 100;
  if (!satang) return "ศูนย์บาทถ้วน";
  return (
    (x < 0 ? "ลบ" : "") +
    (whole ? `${thaiNumber(whole)}บาท` : "") +
    (part ? `${thaiNumber(part)}สตางค์` : "ถ้วน")
  );
}
