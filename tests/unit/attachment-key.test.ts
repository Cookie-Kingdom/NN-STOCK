import { describe, expect, it } from "vitest";
import { fileNameOf, objectName } from "@/lib/attachment-name";

// Supabase Storage's allowed object key characters (ASCII \w only).
const allowedKey =
  /^([A-Za-z0-9_]|\/|!|-|\.|\*|'|\(|\)| |&|\$|@|=|;|:|\+|,|\?)*$/;

describe("attachment object names", () => {
  it.each(["ใบวางบิล เนิร์ดเนื้อ.pdf", "invoice 2026.pdf", "a~b=c%d.xlsx"])(
    "%s round-trips through a valid key",
    (name) => {
      const object = objectName(name);
      expect(`smokingInvoice/uuid/${object}`).toMatch(allowedKey);
      expect(fileNameOf(object)).toBe(name);
    },
  );

  it("keeps an older raw ASCII object name as is", () => {
    expect(fileNameOf("invoice.pdf")).toBe("invoice.pdf");
    expect(fileNameOf("bad=zz.pdf")).toBe("bad=zz.pdf");
  });
});
