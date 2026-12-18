import { describe, expect, it } from "vitest";
import { attachmentsOf, fileNameOf, objectName } from "@/lib/attachment-name";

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

describe("attachmentsOf", () => {
  it("reads one file, several files, and none", () => {
    expect(
      attachmentsOf({ attachment: "a.pdf", attachmentStorageKey: "k/a" }),
    ).toEqual([{ name: "a.pdf", storageKey: "k/a", data: undefined }]);
    expect(
      attachmentsOf({
        attachment: "a.pdf\nb.png",
        attachmentStorageKey: "k/a\nk/b",
      }).map((f) => f.storageKey),
    ).toEqual(["k/a", "k/b"]);
    expect(attachmentsOf({})).toEqual([]);
  });

  it("gives inline data only to a first file with no storage key", () => {
    const old = { attachment: "old.pdf\nnew.pdf", attachmentData: "data:x" };
    expect(
      attachmentsOf({ ...old, attachmentStorageKey: "\nk/new" }).map(
        (f) => f.data,
      ),
    ).toEqual(["data:x", undefined]);
    expect(
      attachmentsOf({
        attachment: "new.pdf",
        attachmentStorageKey: "k/new",
        attachmentData: "data:x",
      })[0].data,
    ).toBeUndefined();
  });
});
