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
