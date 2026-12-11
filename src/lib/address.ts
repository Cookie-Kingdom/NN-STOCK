/* A Thai address typed in parts (2026-12-11): Settings' `companyAddress` and a document's
 * addresses (a quotation's `companyAddress` / `customerAddress`, a receipt's `vendorAddress`)
 * hold them as JSON `{ house, moo, … }` in the key that held one line of text before. A value
 * that is not such JSON is an address saved before, read and printed as typed. */

/** The parts in the order they print, as the form asks for them (two to a row). */
export const addressFields = [
  { key: "house", label: "บ้านเลขที่" },
  { key: "moo", label: "หมู่ที่" },
  { key: "building", label: "หมู่บ้าน / อาคาร / คอนโดมิเนียม" },
  { key: "room", label: "ชั้น / เลขที่ห้อง" },
  { key: "soi", label: "ซอย" },
  { key: "road", label: "ถนน" },
  { key: "subdistrict", label: "แขวง / ตำบล" },
  { key: "district", label: "เขต / อำเภอ" },
  { key: "province", label: "จังหวัด" },
  { key: "postcode", label: "รหัสไปรษณีย์" },
] as const;
export type AddressParts = Partial<
  Record<(typeof addressFields)[number]["key"], string>
>;

/** The parts of a stored address, or null for an address of one line (or none). */
export function addressParts(value = ""): AddressParts | null {
  if (!value.trim().startsWith("{")) return null;
  try {
    const parsed: unknown = JSON.parse(value);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed))
      return parsed as AddressParts;
  } catch {}
  return null;
}

/** Parts as saved: each trimmed, an empty one dropped; "" when none is typed. */
export function addressValue(parts: AddressParts) {
  const kept = Object.fromEntries(
    addressFields
      .map(({ key }) => [key, String(parts[key] ?? "").trim()])
      .filter(([, text]) => text),
  );
  return Object.keys(kept).length ? JSON.stringify(kept) : "";
}

const bangkok = /^(จังหวัด|จ\.)?\s*(กรุงเทพ|กทม)/;
/** `text` behind the first of `prefixes`, unless it already starts with one of them. */
const prefixed = (text: string, prefixes: string[], space = "") =>
  prefixes.some((p) => text.startsWith(p)) ? text : prefixes[0] + space + text;

/** Each part as it prints, its prefix added: หมู่ 5, ซอยX, ถนนX; in Bangkok แขวงX เขตX and the
 *  province bare, elsewhere ตำบลX อำเภอX จังหวัดX. An empty part prints nothing. */
export function addressPieces(parts: AddressParts): string[] {
  const part = (key: keyof AddressParts) => String(parts[key] ?? "").trim();
  const inBangkok = bangkok.test(part("province"));
  const province = part("province");
  return [
    part("house"),
    part("moo") && prefixed(part("moo"), ["หมู่", "ม."], " "),
    part("building"),
    part("room"),
    part("soi") && prefixed(part("soi"), ["ซอย", "ซ."]),
    part("road") && prefixed(part("road"), ["ถนน", "ถ."]),
    part("subdistrict") &&
      prefixed(
        part("subdistrict"),
        inBangkok ? ["แขวง", "ตำบล", "ต."] : ["ตำบล", "แขวง", "ต."],
      ),
    part("district") &&
      prefixed(
        part("district"),
        inBangkok ? ["เขต", "อำเภอ", "อ."] : ["อำเภอ", "เขต", "อ."],
      ),
    inBangkok
      ? province.replace(/^(จังหวัด|จ\.)\s*/, "")
      : province && prefixed(province, ["จังหวัด", "จ."]),
    part("postcode"),
  ].filter(Boolean);
}

/** A stored address as one line of text: its parts joined, or the old line as typed. */
export function addressText(value = "") {
  const parts = addressParts(value);
  return parts ? addressPieces(parts).join(" ") : value;
}
