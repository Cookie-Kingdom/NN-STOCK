import { describe, expect, it, vi } from "vitest";
import {
  RECEIPT_LINES_PER_PAGE,
  quotationPaperHtml,
  receiptPaperHtml,
  type Quotation,
} from "@/components/molecules/DocumentPrintButton";

// The logo loader reaches Supabase; the markup does not need it.
vi.mock("@/lib/attachment-store", () => ({ useLogoSrc: () => undefined }));

const html = (count: number) =>
  receiptPaperHtml({
    receipt: {
      number: "GR-2026-0001",
      date: "2026-12-10",
      vendor: "<b>ร้าน</b>",
      vendorAddress: "",
      vendorPhone: "",
      poNumber: "",
      orderNumber: "",
      phone: "",
      items: Array.from({ length: count }, (_, i) => ({
        name: `รายการ ${i + 1}`,
        unit: "กก.",
        qty: "1",
        price: "10",
      })),
      vatRate: "7",
    },
  });
const pages = (text: string) =>
  text.split('<article class="gr-paper">').slice(1);
/** The row numbers on each page. */
const numbers = (text: string) =>
  pages(text).map((page) =>
    [...page.matchAll(/<tr><td>(\d+)<\/td>/g)].map((m) => Number(m[1])),
  );

describe("ใบรับสินค้า pages", () => {
  it("puts 10 lines on a page, every page a full copy, numbers running on", () => {
    expect(RECEIPT_LINES_PER_PAGE).toBe(10);
    expect(pages(html(0))).toHaveLength(1);
    expect(numbers(html(10))).toEqual([[1, 2, 3, 4, 5, 6, 7, 8, 9, 10]]);
    expect(html(10)).not.toContain("หน้า");
    expect(numbers(html(11))).toEqual([[1, 2, 3, 4, 5, 6, 7, 8, 9, 10], [11]]);
    const many = html(23);
    expect(numbers(many)).toEqual([
      [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
      [11, 12, 13, 14, 15, 16, 17, 18, 19, 20],
      [21, 22, 23],
    ]);
    for (const [at, page] of pages(many).entries()) {
      expect(page).toContain(`หน้า ${at + 1} / 3`);
      expect(page).toContain("GR-2026-0001");
      expect(page).toContain("&lt;b&gt;ร้าน&lt;/b&gt;");
      expect(page).toContain("ผู้รับสินค้า");
      // The head is the title and, top right, the number: no company block.
      expect(page).toMatch(
        /<header class="gr-head"><div class="qt-title"><h3>ใบรับสินค้า<\/h3><p>GOODS RECEIPT<\/p><\/div><div class="gr-doc">.*GR-2026-0001.*<\/header>/,
      );
      // The totals are the whole receipt's on every page: 23 × 10 + 7%.
      expect(page).toContain("246.10");
    }
  });
});

describe("ใบเสนอราคา pages", () => {
  const quote = (count: number, extra: Partial<Quotation> = {}) =>
    quotationPaperHtml({
      quotation: {
        number: "QT-2026-0001",
        date: "2026-12-10",
        company: "บริษัท เรา",
        companyAddress: "",
        companyContact: "",
        companyTaxId: "",
        customer: "<i>ลูกค้า</i>",
        customerAddress: "",
        customerTaxId: "",
        items: Array.from({ length: count }, (_, i) => ({
          name: `รายการ ${i + 1}`,
          detail: i === 0 ? "(ราคาต่อกิโลกรัม)" : undefined,
          unit: "กก.",
          qty: "1",
          price: "10",
        })),
        vatRate: "7",
        remark: "",
        signer: "",
        signerPosition: "",
        ...extra,
      },
    });

  it("pages as the receipt does: number top left, title top right, detail under the name", () => {
    expect(numbers(quote(10))).toEqual([[1, 2, 3, 4, 5, 6, 7, 8, 9, 10]]);
    const many = quote(23);
    expect(numbers(many)).toHaveLength(3);
    for (const [at, page] of pages(many).entries()) {
      expect(page).toContain(`หน้า ${at + 1} / 3`);
      expect(page).toContain("&lt;i&gt;ลูกค้า&lt;/i&gt;");
      expect(page).toMatch(
        /<header class="gr-head"><div class="qt-title"><h3>ใบเสนอราคา<\/h3><p>QUOTATION<\/p><\/div><div class="gr-doc">.*QT-2026-0001.*<\/header>/,
      );
      expect(page).toContain("246.10");
      expect(page).toContain("ผู้ยืนยันสั่งซื้อ / อนุมัติ");
    }
    expect(many).toContain(
      'รายการ 1<span class="qt-detail">(ราคาต่อกิโลกรัม)</span>',
    );
  });

  it("prints the signer only when typed: an empty name is a blank line", () => {
    expect(quote(1)).not.toContain("qt-signer");
    expect(quote(1)).not.toContain("()");
    const signed = quote(1, { signer: "สมชาย", signerPosition: "กรรมการ" });
    expect(signed).toContain('<p class="qt-signer">สมชาย</p><p>(กรรมการ)</p>');
  });
});
