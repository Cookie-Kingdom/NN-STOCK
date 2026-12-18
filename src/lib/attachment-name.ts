/* Supabase Storage refuses object keys outside ASCII word characters and a few
 * marks (no %, no ~), so a Thai file name is percent-encoded with "=" for "%".
 * encodeURIComponent always escapes "=", so a raw "=" only comes from the code. */
export function objectName(name: string): string {
  return encodeURIComponent(name).replace(/~/g, "%7E").replace(/%/g, "=");
}

/** The file name back from an object name; older uploads kept the raw ASCII name. */
export function fileNameOf(object: string): string {
  if (!object.includes("=")) return object;
  try {
    return decodeURIComponent(object.replace(/=/g, "%"));
  } catch {
    return object;
  }
}

/** One file of a note's file field. */
export type Attachment = { name: string; storageKey?: string; data?: string };

/** The files of a note's file field `key`: several are saved as names joined by "\n" in
 *  `values[key]` and their storage keys, in the same order, in `values[key + "StorageKey"]`.
 *  An inline `Data` (saved before the bucket) is the first file's, when it has no key. */
export function attachmentsOf(
  values: Record<string, string | undefined>,
  key = "attachment",
): Attachment[] {
  const keys = (values[`${key}StorageKey`] ?? "").split("\n");
  return (values[key] ?? "")
    .split("\n")
    .map((name, i) => ({
      name,
      storageKey: keys[i] || undefined,
      data: i === 0 && !keys[0] ? values[`${key}Data`] || undefined : undefined,
    }))
    .filter((file) => file.name);
}
