/* An address is one box of text, saved as typed with its line breaks (2026-12-16): Settings'
 * `companyAddress` and a document's addresses (a quotation's `companyAddress` /
 * `customerAddress`, a receipt's `vendorAddress`). One saved while it was typed in parts
 * (2026-12-11 to 12-16) holds JSON `{ house, moo, … }`: read here, it prints as one line with
 * its prefixes until it is edited, which saves it as text. */

export type AddressParts = Partial<
  Record<
    | "house"
    | "moo"
    | "building"
    | "room"
    | "soi"
    | "road"
    | "subdistrict"
    | "district"
    | "province"
    | "postcode",
    string
  >
>;

/** The parts of an address saved in parts, or null for an address of text (or none). */
export function addressParts(value = ""): AddressParts | null {
  if (!value.trim().startsWith("{")) return null;
  try {
    const parsed: unknown = JSON.parse(value);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed))
      return parsed as AddressParts;
  } catch {}
  return null;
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

/** A stored address as text: its parts joined on one line, or the text as typed. */
export function addressText(value = "") {
  const parts = addressParts(value);
  return parts ? addressPieces(parts).join(" ") : value;
}
