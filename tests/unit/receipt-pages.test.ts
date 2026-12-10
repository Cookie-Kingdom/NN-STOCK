import { describe, expect, it, vi } from "vitest";
import {
  RECEIPT_LINES_PER_PAGE,
  receiptPaperHtml,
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
        /<header class="gr-head"><h3>ใบรับสินค้า<\/h3><div class="gr-doc">.*GR-2026-0001.*<\/header>/,
      );
      // The totals are the whole receipt's on every page: 23 × 10 + 7%.
      expect(page).toContain("246.10");
    }
  });
});
