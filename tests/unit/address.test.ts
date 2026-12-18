import { describe, expect, it, vi } from "vitest";
import {
  addressHtml,
  poPaperHtml,
} from "@/components/molecules/DocumentPrintButton";
import { company } from "@/components/organisms/shared/documentRows";
import { addressText } from "@/lib/address";
import { mutate, seed } from "@/lib/store";

// The logo loader reaches Supabase; the markup does not need it.
vi.mock("@/lib/attachment-store", () => ({ useLogoSrc: () => undefined }));

const stored = (parts: Record<string, string>) => JSON.stringify(parts);

describe("address saved in parts", () => {
  it("Bangkok: แขวง / เขต, the province without จังหวัด", () => {
    expect(
      addressText(
        stored({
          house: "295/87",
          moo: "5",
          soi: "รามอินทรา 119/1",
          subdistrict: "มีนบุรี",
          district: "มีนบุรี",
          province: "กรุงเทพมหานคร",
          postcode: "10510",
        }),
      ),
    ).toBe(
      "295/87 หมู่ 5 ซอยรามอินทรา 119/1 แขวงมีนบุรี เขตมีนบุรี กรุงเทพมหานคร 10510",
    );
    expect(
      addressText(
        stored({
          subdistrict: "สีลม",
          district: "บางรัก",
          province: "กรุงเทพ",
        }),
      ),
    ).toBe("แขวงสีลม เขตบางรัก กรุงเทพ");
  });

  it("another province: ตำบล / อำเภอ / จังหวัด; building, room and road as typed with ถนน", () => {
    expect(
      addressText(
        stored({
          house: "12/3",
          building: "อาคารสยาม",
          room: "ชั้น 5 ห้อง 502",
          road: "บางนา-ตราด",
          subdistrict: "บางพลีใหญ่",
          district: "บางพลี",
          province: "สมุทรปราการ",
          postcode: "10540",
        }),
      ),
    ).toBe(
      "12/3 อาคารสยาม ชั้น 5 ห้อง 502 ถนนบางนา-ตราด ตำบลบางพลีใหญ่ อำเภอบางพลี จังหวัดสมุทรปราการ 10540",
    );
  });

  it("does not double a prefix already typed", () => {
    expect(
      addressText(
        stored({
          moo: "หมู่ 5",
          soi: "ซอยรามอินทรา",
          road: "ถนนสีลม",
          subdistrict: "ตำบลบางพลีใหญ่",
          district: "อำเภอบางพลี",
          province: "จังหวัดสมุทรปราการ",
        }),
      ),
    ).toBe(
      "หมู่ 5 ซอยรามอินทรา ถนนสีลม ตำบลบางพลีใหญ่ อำเภอบางพลี จังหวัดสมุทรปราการ",
    );
    expect(
      addressText(
        stored({
          subdistrict: "แขวงมีนบุรี",
          district: "เขตมีนบุรี",
          province: "จังหวัดกรุงเทพมหานคร",
        }),
      ),
    ).toBe("แขวงมีนบุรี เขตมีนบุรี กรุงเทพมหานคร");
  });

  it("empty parts print nothing", () => {
    expect(
      addressText(stored({ house: "9", soi: " ", postcode: "10500" })),
    ).toBe("9 10500");
    expect(addressText("")).toBe("");
  });

  it("an address of text reads as typed and prints its line breaks, escaped", () => {
    const old = "88 ถนนพระราม 3 กรุงเทพฯ";
    expect(addressText(old)).toBe(old);
    expect(addressHtml(old)).toBe(old);
    expect(addressHtml("")).toBe("—");
    expect(addressHtml("{not json")).toBe("{not json");
    const typed = "88 ถนนพระราม 3\r\n<กรุงเทพฯ>\n10120";
    expect(addressText(typed)).toBe(typed);
    expect(addressHtml(`  ${typed}\n`)).toBe(
      "88 ถนนพระราม 3<br>&lt;กรุงเทพฯ&gt;<br>10120",
    );
  });

  it("prints each part as one unit, escaped", () => {
    expect(
      addressHtml(
        stored({ house: "<b>1</b>", district: "มีนบุรี", province: "กรุงเทพ" }),
      ),
    ).toBe(
      '<span class="gr-addr">&lt;b&gt;1&lt;/b&gt;</span> <span class="gr-addr">เขตมีนบุรี</span> <span class="gr-addr">กรุงเทพ</span>',
    );
    expect(addressHtml(stored({ soi: " " }))).toBe("—");
  });

  it("a quotation's address is saved as typed, its ends trimmed; one in parts kept", () => {
    const owner = { role: "owner" as const };
    const parts = stored({ house: "9", province: "ชลบุรี" });
    const db = mutate(
      seed,
      owner,
      "quotation",
      {
        companyAddress: parts,
        customerAddress: "\n99 ถนนสุขุมวิท\nกรุงเทพฯ 10110  ",
      },
      "",
      "2026-12-10",
    );
    const v = db.entries.at(-1)!.values;
    expect(v.companyAddress).toBe(parts);
    expect(v.customerAddress).toBe("99 ถนนสุขุมวิท\nกรุงเทพฯ 10110");
  });
});

describe("รหัสไปรษณีย์", () => {
  it("is text: no thousands comma, a leading zero kept", () => {
    expect(addressText(stored({ postcode: "10510" }))).toBe("10510");
    expect(addressHtml(stored({ postcode: "01234" }))).toBe(
      '<span class="gr-addr">01234</span>',
    );
  });
});

describe("จ. before กรุงเทพ", () => {
  it("is Bangkok: แขวง / เขต, the province bare", () => {
    expect(
      addressText(
        stored({
          subdistrict: "สีลม",
          district: "บางรัก",
          province: "จ.กรุงเทพ",
        }),
      ),
    ).toBe("แขวงสีลม เขตบางรัก กรุงเทพ");
    expect(
      addressText(stored({ district: "บางรัก", province: "จ. กรุงเทพมหานคร" })),
    ).toBe("เขตบางรัก กรุงเทพมหานคร");
  });
});

describe("PO paper", () => {
  const paper = (address: string) =>
    poPaperHtml({
      title: "Purchase Order",
      number: "PO-2026-0001",
      rows: [
        ["ที่อยู่", address],
        ["Attention", "คุณนนท์"],
        ["ที่อยู่ผู้ให้บริการ", "88 ถนนพระราม 3 <กรุงเทพฯ>"],
      ],
    });

  it("prints the buyer's parts whole, a seller's one line as typed", () => {
    const html = paper(
      stored({ house: "99", district: "บางรัก", province: "กรุงเทพ" }),
    );
    expect(html).toContain(
      '<span class="gr-addr">99</span> <span class="gr-addr">เขตบางรัก</span> <span class="gr-addr">กรุงเทพ</span>',
    );
    expect(html).toContain(
      '<p><span class="po-label">ที่อยู่:</span> 88 ถนนพระราม 3 &lt;กรุงเทพฯ&gt;</p>',
    );
    expect(paper("99 ถนนสีลม")).toContain(
      '<p><span class="po-label">ที่อยู่:</span> 99 ถนนสีลม</p>',
    );
  });

  it("has no ผู้จัดทำ in its footer", () => {
    expect(paper("")).not.toContain("ผู้จัดทำ");
  });
});

describe("a PO's buyer address", () => {
  const settings = stored({ house: "99", province: "ชลบุรี" });
  const db = { ...seed, config: { ...seed.config, companyAddress: settings } };
  const address = (own: string) =>
    company(db, { customerAddress: own }).find(([k]) => k === "ที่อยู่")?.[1];

  it("falls back to Settings when its parts are only blanks, as the saved PO does", () => {
    expect(address(stored({ house: " " }))).toBe(settings);
    expect(address("  ")).toBe(settings);
    expect(address(stored({ house: "5" }))).toBe(stored({ house: "5" }));
    expect(address("88 ถนนพระราม 3")).toBe("88 ถนนพระราม 3");
  });
});
