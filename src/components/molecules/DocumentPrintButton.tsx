"use client";

import { FileText } from "lucide-react";
import { Button } from "@/components/atoms/Button";
import {
  PO_PAGE_CSS,
  RECEIPT_PAGE_CSS,
  SHEET_CSS,
} from "@/components/organisms/shared/printDocumentCss";
import { addressParts, addressPieces } from "@/lib/address";
import { useLogoSrc } from "@/lib/attachment-store";
import { bahtText, dateLabel, fmt, qty } from "@/lib/format";
import { receiptTotals, type ReceiptLine } from "@/lib/store";

const escape = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        char
      ] || char,
  );

/** A stored address on a ใบรับสินค้า or ใบเสนอราคา: each part (with its prefix) one unit
 *  (`.gr-addr`) the line breaks only between, so "เขตมีนบุรี" stays whole; an address of one
 *  line (saved before the parts) as typed; "—" when empty. */
export function addressHtml(value: string) {
  const parts = addressParts(value);
  if (!parts) return escape(value.trim() || "—");
  const pieces = addressPieces(parts);
  return pieces.length
    ? pieces.map((p) => `<span class="gr-addr">${escape(p)}</span>`).join(" ")
    : "—";
}

/** The rows that make a document's head (the company block from Settings), not its table. */
const headKeys = ["ลูกค้า", "ที่อยู่", "Attention", "โทร.", "Tax ID", "โลโก้"];

/** The two titles laid out as a PO paper; any other is a label and value sheet. */
const poTitles = ["Purchase Order", "Smoke Service Purchase Order"];

const status = (draft?: boolean) => (draft ? "" : "สถานะ: บันทึกแล้ว");

/** The PO paper's markup (`PO_CSS` styles it), shared by the print popup and the on-screen
 *  preview of `PoDocumentDialog`. `draft`: not saved yet, so the footer shows no status. */
export function poPaperHtml({
  title,
  number,
  rows,
  logo,
  draft,
}: {
  title: string;
  number: string;
  rows: [string, string][];
  logo?: string;
  draft?: boolean;
}) {
  const field = (label: string) =>
    rows.find(([key]) => key === label)?.[1] || "—";
  const f = (label: string) => escape(field(label));
  const isSmoke = title === "Smoke Service Purchase Order";
  return (
    `<article class="po-paper"><div class="po-paper-heading"><div class="po-brand-block">${logo ? `<img class="po-logo" src="${escape(logo)}" alt="โลโก้">` : ""}<div><h3>${isSmoke ? "SMOKING SERVICE PO" : "PURCHASE ORDER"}</h3></div></div><div class="po-number"><p><span>เลขที่ / No. :</span> <strong>${escape(number)}</strong></p><p><span>วันที่ / Date :</span> <strong>${escape(dateLabel(field("วันที่ PO")))}</strong></p></div></div>` +
    `<div class="po-party-grid"><section><span>ผู้ซื้อ / Buyer</span><strong>${f("ลูกค้า")}</strong><p>${addressHtml(field("ที่อยู่"))}</p><p>Attention: ${f("Attention")}</p><p>โทร. ${f("โทร.")}</p><p>Tax ID: ${f("Tax ID")}</p></section><section><span>${isSmoke ? "ผู้ให้บริการ / Service provider" : "ผู้ขาย / Supplier"}</span><strong>${f("Supplier")}</strong><p>ผู้รับออเดอร์: ${f("ผู้รับออเดอร์")}</p><p>ที่อยู่: ${addressHtml(field("ที่อยู่ผู้ให้บริการ"))}</p>${isSmoke ? `<p>บริการรมควันเนื้อตามคำสั่งซื้อ</p><p>อ้างอิง Packing List: ${f("Packing List")}</p>` : ""}</section></div>` +
    `<div class="po-meta-grid"><div><span>วันที่ออก PO</span><strong>${escape(dateLabel(field("วันที่ PO")))}</strong></div><div><span>${isSmoke ? "กำหนดเสร็จ" : "กำหนดชำระ"}</span><strong>${isSmoke ? escape(dateLabel(field("กำหนดเสร็จ"))) : "ตามข้อตกลง"}</strong></div><div><span>${isSmoke ? "เลขที่การส่ง" : "อ้างอิงผู้ขาย"}</span><strong>${f(isSmoke ? "เลขที่การส่ง" : "อ้างอิงผู้ขาย")}</strong></div></div>` +
    `<table class="po-item-table"><thead><tr><th>รายการ</th><th>รายละเอียด</th><th>จำนวน</th><th>ราคา / กก.</th><th>รวม</th></tr></thead><tbody><tr><td>${f("สินค้า")}</td><td>${isSmoke ? `เนื้อที่ส่งไปรมควัน<br><strong>${f("เนื้อที่ส่งไปรมควัน")}</strong><br>เนื้อที่จะได้รับกลับ<br><strong>${f("เนื้อที่จะได้รับกลับ")}</strong><br>` : ""}${f("ขนาดบรรจุ")}</td><td>${f("จำนวน")}</td><td>${f("ราคา / กก.")}</td><td>${f("ยอดรวมก่อน VAT")}</td></tr>` +
    `</tbody></table><div class="po-foot"><div class="po-total"><span>ยอดรวมประมาณการ</span><strong>${f("ยอดรวมก่อน VAT")}</strong></div>` +
    `<div class="po-note"><strong>หมายเหตุ</strong><p>${f("หมายเหตุ")}</p></div><div class="po-paper-footer"><span>${status(draft)}</span></div></div></article>`
  );
}

/** What a ใบรับสินค้า (goods receipt) prints: a `goodsReceipt` note, saved or a draft. Every
 *  field may be empty; figures are the bare text typed ("1200", "35.5"). */
export type GoodsReceipt = {
  number: string;
  date: string;
  vendor: string;
  vendorAddress: string;
  vendorPhone: string;
  poNumber: string;
  orderNumber: string;
  phone: string;
  items: ReceiptLine[];
  /** The VAT rate in %, as typed ("7"); empty or 0 is no VAT. */
  vatRate: string;
};

/** A typed figure, or NaN when it is empty or not a number. */
const figure = (text: string) => (text.trim() ? Number(text) : NaN);

/** Item lines on one A4 ใบรับสินค้า; past it the receipt runs onto another page. */
export const RECEIPT_LINES_PER_PAGE = 10;

/** The ใบรับสินค้า's A4 pages (`RECEIPT_CSS` styles them), for the dialog's preview and its
 *  print popup. `RECEIPT_LINES_PER_PAGE` item lines a page, numbered on from the page before;
 *  every page repeats the rest of the paper (head, parties, and the footer: totals and signatures at the bottom) and says
 *  "หน้า n / N" when there is more than one. The head is the logo and the title, with the number,
 *  date and page in its top-right corner; the seller (us) is in the parties block.
 *  จำนวนเงิน of a line is จำนวน × ราคาต่อหน่วย; VAT is `vatRate`% of the sum. */
export function receiptPaperHtml({
  receipt: r,
  logo,
}: {
  receipt: GoodsReceipt;
  logo?: string;
}) {
  const e = (value: string) => escape(value.trim() || "—");
  // Each line rounded to the satang, so the sum equals the printed lines.
  const { amounts, priced, sum, rate, vat, total } = receiptTotals(r.items, {
    vatRate: r.vatRate,
  });
  const money = (x: number) => (priced ? fmt(x) : "—");
  const number = (text: string, show: (x: number) => string) => {
    const x = figure(text);
    return Number.isFinite(x) ? show(x) : e(text);
  };
  const lines = r.items.map(
    (item, i) =>
      `<tr><td>${i + 1}</td><td>${e(item.name)}</td><td>${e(item.unit)}</td><td>${number(item.qty, qty)}</td><td>${number(item.price, fmt)}</td><td>${amounts[i] === null ? "—" : fmt(amounts[i])}</td></tr>`,
  );
  const pages = Math.max(1, Math.ceil(lines.length / RECEIPT_LINES_PER_PAGE));
  const sign = (who: string) =>
    `<div><span class="gr-line"></span><p>${who}</p><p>วันที่ ..../..../....</p></div>`;
  const page = (at: number) =>
    `<article class="gr-paper"><header class="gr-head">${logo ? `<img class="gr-logo" src="${escape(logo)}" alt="โลโก้">` : ""}<h3>ใบรับสินค้า</h3><div class="gr-doc"><p><span>เลขที่ / No. :</span> <strong>${e(r.number)}</strong></p><p><span>วันที่ / Date :</span> <strong>${escape(dateLabel(r.date))}</strong></p>${pages > 1 ? `<p class="gr-page">หน้า ${at + 1} / ${pages}</p>` : ""}</div></header>` +
    `<div class="gr-parties"><div><p><span>ชื่อผู้ขาย :</span> ${e(r.vendor)}</p><p><span>ที่อยู่ :</span> ${addressHtml(r.vendorAddress)}</p><p><span>โทร / Tel. :</span> ${e(r.vendorPhone)}</p></div><div><p><span>เลขที่ใบสั่งซื้อ :</span> ${e(r.poNumber)}</p><p><span>เลขที่ใบสั่งของ :</span> ${e(r.orderNumber)}</p><p><span>โทร / Tel. :</span> ${e(r.phone)}</p></div></div>` +
    `<table class="gr-table"><thead><tr><th>#</th><th>รายการ</th><th>หน่วยนับ</th><th>จำนวน</th><th>ราคาต่อหน่วย</th><th>จำนวนเงิน</th></tr></thead><tbody>${lines.slice(at * RECEIPT_LINES_PER_PAGE, (at + 1) * RECEIPT_LINES_PER_PAGE).join("")}</tbody></table>` +
    `<footer class="gr-foot"><div class="gr-totals"><div class="gr-words"><span>จำนวนเงิน (ตัวอักษร)</span><strong>${priced ? bahtText(total) : "—"}</strong></div><dl><div><dt>รวมราคาสินค้า</dt><dd>${money(sum)}</dd></div><div><dt>ภาษีมูลค่าเพิ่ม ${rate}%</dt><dd>${money(vat)}</dd></div><div class="gr-grand"><dt>จำนวนเงินรวม</dt><dd>${money(total)}</dd></div></dl></div>` +
    `<div class="gr-signs">${sign("ผู้ส่งของ")}${sign("ผู้รับสินค้า")}</div></footer></article>`;
  return Array.from({ length: pages }, (_, at) => page(at)).join("");
}

/** What a ใบเสนอราคา (quotation) prints: a `quotation` note, saved or a draft. Every field may be
 *  empty; figures are the bare text typed. The company is ours (the seller), the customer typed. */
export type Quotation = {
  number: string;
  date: string;
  company: string;
  companyAddress: string;
  companyContact: string;
  companyTaxId: string;
  customer: string;
  customerAddress: string;
  customerTaxId: string;
  items: ReceiptLine[];
  /** The VAT rate in %, as typed ("7"); empty or 0 is no VAT. */
  vatRate: string;
  remark: string;
  /** Who signs it and their position; empty prints a blank signature line. */
  signer: string;
  signerPosition: string;
};

/** The ใบเสนอราคา's A4 pages, on the ใบรับสินค้า's paper (`RECEIPT_CSS`, its `qt-` rules): the
 *  same table, paging (`RECEIPT_LINES_PER_PAGE`), section lines and type. The head mirrors the
 *  receipt's: the title top left, the number, date and page top right. Our company
 *  sits left, the customer right; a line's `detail` is a small grey line under its name. The
 *  footer: หมายเหตุ and the amount in words left, the totals right, and under each column a
 *  signature line. */
export function quotationPaperHtml({
  quotation: q,
  logo,
}: {
  quotation: Quotation;
  logo?: string;
}) {
  const e = (value: string) => escape(value.trim() || "—");
  const { amounts, priced, sum, rate, vat, total } = receiptTotals(q.items, {
    vatRate: q.vatRate,
  });
  const money = (x: number) => (priced ? fmt(x) : "—");
  const number = (text: string, show: (x: number) => string) => {
    const x = figure(text);
    return Number.isFinite(x) ? show(x) : e(text);
  };
  const lines = q.items.map(
    (item, i) =>
      `<tr><td>${i + 1}</td><td>${e(item.name)}${item.detail?.trim() ? `<span class="qt-detail">${escape(item.detail.trim())}</span>` : ""}</td><td>${e(item.unit)}</td><td>${number(item.qty, qty)}</td><td>${number(item.price, fmt)}</td><td>${amounts[i] === null ? "—" : fmt(amounts[i])}</td></tr>`,
  );
  const pages = Math.max(1, Math.ceil(lines.length / RECEIPT_LINES_PER_PAGE));
  const signer = q.signer.trim();
  const position = q.signerPosition.trim();
  const page = (at: number) =>
    `<article class="gr-paper"><header class="gr-head">${logo ? `<img class="gr-logo" src="${escape(logo)}" alt="โลโก้">` : ""}<div class="qt-title"><h3>ใบเสนอราคา</h3><p>QUOTATION</p></div><div class="gr-doc"><p><span>เลขที่ / No. :</span> <strong>${e(q.number)}</strong></p><p><span>วันที่ / Date :</span> <strong>${escape(dateLabel(q.date))}</strong></p>${pages > 1 ? `<p class="gr-page">หน้า ${at + 1} / ${pages}</p>` : ""}</div></header>` +
    `<div class="gr-parties"><div><p><span>บริษัท :</span> ${e(q.company)}</p><p><span>ที่อยู่ :</span> ${addressHtml(q.companyAddress)}</p><p><span>โทร / อีเมล :</span> ${e(q.companyContact)}</p><p><span>Tax ID :</span> ${e(q.companyTaxId)}</p></div><div><p><span>ลูกค้า / Customer :</span> ${e(q.customer)}</p><p><span>ที่อยู่ / Address :</span> ${addressHtml(q.customerAddress)}</p><p><span>Tax ID :</span> ${e(q.customerTaxId)}</p></div></div>` +
    `<table class="gr-table"><thead><tr><th>#</th><th>รายการ</th><th>หน่วยนับ</th><th>จำนวน</th><th>ราคาต่อหน่วย</th><th>จำนวนเงิน</th></tr></thead><tbody>${lines.slice(at * RECEIPT_LINES_PER_PAGE, (at + 1) * RECEIPT_LINES_PER_PAGE).join("")}</tbody></table>` +
    `<footer class="gr-foot"><div class="gr-totals"><div class="qt-left"><div class="qt-remark"><span>หมายเหตุ</span><p>${e(q.remark)}</p></div><div class="gr-words"><span>จำนวนเงิน (ตัวอักษร)</span><strong>${priced ? bahtText(total) : "—"}</strong></div></div><dl><div><dt>รวมเงิน</dt><dd>${money(sum)}</dd></div><div><dt>ภาษีมูลค่าเพิ่ม ${rate}%</dt><dd>${money(vat)}</dd></div><div class="gr-grand"><dt>ยอดเงินสุทธิ</dt><dd>${money(total)}</dd></div></dl></div>` +
    `<div class="gr-signs qt-signs"><div><span class="gr-line"></span><p>ผู้ยืนยันสั่งซื้อ / อนุมัติ</p><p>วันที่ ........................</p></div><div><span class="gr-line"></span>${signer ? `<p class="qt-signer">${escape(signer)}</p>` : ""}${position ? `<p>(${escape(position)})</p>` : ""}</div></div></footer></article>`;
  return Array.from({ length: pages }, (_, at) => page(at)).join("");
}

/** Opens one document in a new window, ready to print or save as PDF. `rows` come from
 *  `documentRows.ts`. A `title` of "Purchase Order" or "Smoke Service Purchase Order" is laid
 *  out as a PO paper; any other title is a sheet of label and value rows under that title.
 *  `draft`: rows of values not saved yet (a preview number); the paper shows no saved status. */
export function DocumentPrintButton({
  title,
  number,
  rows,
  label,
  draft,
  receipt,
  quotation,
  size = "sm",
}: {
  title: string;
  number: string;
  rows: [string, string][];
  label: string;
  draft?: boolean;
  /** Prints this ใบรับสินค้า (`receiptPaperHtml`) instead. */
  receipt?: GoodsReceipt;
  /** Prints this ใบเสนอราคา (`quotationPaperHtml`) instead. */
  quotation?: Quotation;
  size?: "sm" | "md";
}) {
  // Loaded on mount, so it is ready by the click: the popup must open inside the click.
  const logo = useLogoSrc(rows.find(([key]) => key === "โลโก้")?.[1]);
  const open = () => {
    // A ใบรับสินค้า or a ใบเสนอราคา: A4 pages on RECEIPT_PAGE_CSS.
    const pagesHtml = receipt
      ? receiptPaperHtml({ receipt, logo })
      : quotation && quotationPaperHtml({ quotation, logo });
    const f = (label: string) =>
      escape(rows.find(([key]) => key === label)?.[1] || "—");
    const isPurchaseOrder = poTitles.includes(title);
    const sheetHtml =
      `<main class="sheet"><header class="head"><div>${logo ? `<img class="logo" src="${escape(logo)}" alt="โลโก้">` : ""}<h1>${escape(title.toUpperCase())}</h1><p class="company"><strong>${f("ลูกค้า")}</strong>${addressHtml(rows.find(([key]) => key === "ที่อยู่")?.[1] || "")}<br>โทร. ${f("โทร.")} · Tax ID: ${f("Tax ID")}</p></div><div class="number"><p><span>เลขที่ / No. :</span> <strong>${escape(number)}</strong></p><p><span>วันที่ / Date :</span> <strong>${f("วันที่") === "—" ? f("วันที่รถรับ").split(" · ")[0] : f("วันที่")}</strong></p></div></header>` +
      `<table class="details"><tbody>${rows
        .filter(([label]) => !headKeys.includes(label))
        .map(
          ([label, value]) =>
            `<tr><th>${escape(label)}</th><td>${escape(value || "—")}</td></tr>`,
        )
        .join(
          "",
        )}</tbody></table><footer class="footer"><span>เอกสารจาก NerdNuea Stock</span><span>${status(draft)}</span></footer></main>`;
    const popup = window.open("", "_blank", "width=880,height=720");
    if (!popup) {
      window.alert(
        `เบราว์เซอร์บล็อกหน้าต่างพิมพ์ กรุณาอนุญาต Pop-up สำหรับ ${window.location.host} แล้วลองอีกครั้ง`,
      );
      return;
    }
    // The app's own font faces (app/font.ts), read off the page, so the paper prints as its preview:
    // Google's copy of the font has other metrics and widths. Its URLs made absolute, as the popup is
    // about:blank. Google's, weights 400–600 like the app's (700 renders at 600), stays as a fallback.
    const family = getComputedStyle(document.body).fontFamily;
    const faces = [...document.styleSheets]
      .flatMap((sheet) => {
        try {
          return [...sheet.cssRules].map((rule) => ({ rule, sheet }));
        } catch {
          return [];
        }
      })
      .filter(
        ({ rule }) =>
          rule instanceof CSSFontFaceRule &&
          family
            .replace(/["']/g, "")
            .includes(
              rule.style.getPropertyValue("font-family").replace(/["']/g, ""),
            ),
      )
      .map(({ rule, sheet }) =>
        rule.cssText.replace(
          /url\("([^"]+)"\)/g,
          (_, url) => `url("${new URL(url, sheet.href ?? location.href)}")`,
        ),
      )
      .join("");
    popup.document.open();
    popup.document.write(
      `<!doctype html><html lang="th"><head><meta charset="utf-8"><title>${escape(number)}</title><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+Thai+Looped:wght@400..600&display=swap"><style>${faces}${pagesHtml ? RECEIPT_PAGE_CSS : isPurchaseOrder ? PO_PAGE_CSS : SHEET_CSS}body{font-family:${family},'Noto Sans Thai Looped',Arial,sans-serif}</style></head><body>${pagesHtml ? `<div class="gr-pages">${pagesHtml}</div>` : isPurchaseOrder ? `<div class="po-page">${poPaperHtml({ title, number, rows, logo, draft })}</div>` : sheetHtml}<button type="button" class="print-button">พิมพ์ / ดาวน์โหลด PDF</button></body></html>`,
    );
    popup.document.close();
    // A PO paper whose content runs past its locked 760px is shrunk to fit (PO_PAGE_CSS); only its
    // bottom padding past 760px is cut, as before. Measured once the font is in (reading the height
    // first starts the loading fonts.ready waits for), and again on a print before that.
    const paper = popup.document.querySelector<HTMLElement>(".po-paper");
    const fit = () => {
      if (!paper) return;
      const height = paper.scrollHeight;
      const padding = parseFloat(popup.getComputedStyle(paper).paddingBottom);
      if (height - padding <= 760) return;
      paper.style.setProperty("--po-h", `${height}px`);
      paper.style.setProperty("--po-fit", String(760 / height));
    };
    if (paper?.scrollHeight)
      popup.document.fonts.ready.then(fit).catch(() => {}); // the popup was closed first
    popup.document
      .querySelector(".print-button")
      ?.addEventListener("click", () => {
        fit();
        popup.print();
      });
    popup.focus();
  };
  return (
    <Button
      size={size}
      className="max-md:min-h-11"
      icon={<FileText aria-hidden />}
      onClick={open}
    >
      {label}
    </Button>
  );
}
