"use client";

import { FileText } from "lucide-react";
import { Button } from "@/components/atoms/Button";
import {
  RECEIPT_PAGE_CSS,
  SHEET_CSS,
} from "@/components/organisms/shared/printDocumentCss";
import {
  paperLinesKey,
  type PaperLine,
} from "@/components/organisms/shared/documentRows";
import { addressParts, addressPieces } from "@/lib/address";
import { useLogoSrc } from "@/lib/attachment-store";
import { bahtText, dateLabel } from "@/lib/format";
import { receiptTotals, type ReceiptLine } from "@/lib/store";
import { Money, Quantity } from "@/lib/units";

const escape = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        char
      ] || char,
  );

/** A line's จำนวน on a paper; its unit has a column of its own. */
const quantity = (x: number) => Quantity.of(x).digits({ signed: true });

/** A stored address on a paper: its text as typed, each line break kept (`<br>`); one saved
 *  in parts, each part (with its prefix) one unit (`.gr-addr`) the line breaks only between, so
 *  "เขตมีนบุรี" stays whole; "—" when empty. */
export function addressHtml(value: string) {
  const parts = addressParts(value);
  if (!parts) return escape(value.trim() || "—").replace(/\r?\n/g, "<br>");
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
// A labelled line of a parties block: a small grey label, then its value in black.
const labelled = (label: string, value: string) =>
  `<p><span class="po-label">${label}:</span> ${value}</p>`;

/** The PO paper (PO เนื้อ or PO รมควัน) on the ใบรับสินค้า's A4 paper (`RECEIPT_CSS`), as
 *  `quotationPaperHtml` lays it: the head (logo, Thai title over the English one, number and date
 *  top right), the buyer left and the supplier (or smoker) with the PO's dates and references
 *  right, one table row per line (`paperLinesKey`; rows without it: one line of the single
 *  rows), then หมายเหตุ beside the estimated total (and the total kg, past one line) and the
 *  status. Past `RECEIPT_LINES_PER_PAGE` lines it runs onto more pages, each the whole paper
 *  with "หน้า n / N", as a ใบรับสินค้า. Shared by the print popup and the preview of
 *  `PoDocumentDialog`. `draft`: not saved yet, so no status. */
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
  let lines: PaperLine[] = [];
  try {
    lines = JSON.parse(field(paperLinesKey));
  } catch {}
  if (!Array.isArray(lines) || !lines.length)
    lines = [
      {
        name: field("สินค้า"),
        details: isSmoke
          ? [
              ["เนื้อที่ส่งไปรมควัน", field("เนื้อที่ส่งไปรมควัน")],
              ["เนื้อที่จะได้รับกลับ", field("เนื้อที่จะได้รับกลับ")],
            ]
          : [],
        pack: field("ขนาดบรรจุ"),
        qty: field("จำนวน"),
        price: field("ราคา / กก."),
        amount: field("ยอดรวมก่อน VAT"),
      },
    ];
  // A grey label over its value in the line's รายละเอียด, as a QT line's detail.
  const rowsHtml = lines.map(
    (line, i) =>
      `<tr><td>${i + 1}</td><td>${escape(line.name || "—")}</td><td>${line.details.map(([label, value]) => `<span class="qt-detail">${escape(label)}</span>${escape(value || "—")}`).join("")}${line.details.length ? "<br>" : ""}${escape(line.pack)}</td><td>${escape(line.qty || "—")}</td><td>${escape(line.price || "—")}</td><td>${escape(line.amount || "—")}</td></tr>`,
  );
  const pages = Math.max(1, Math.ceil(lines.length / RECEIPT_LINES_PER_PAGE));
  const page = (at: number) =>
    `<article class="gr-paper"><header class="gr-head">${logo ? `<img class="gr-logo" src="${escape(logo)}" alt="โลโก้">` : ""}<div class="qt-title"><h3>${isSmoke ? "ใบสั่งซื้อบริการรมควัน" : "ใบสั่งซื้อ"}</h3><p>${isSmoke ? "SMOKING SERVICE PO" : "PURCHASE ORDER"}</p></div><div class="gr-doc"><p><span>เลขที่ / No. :</span> <strong>${escape(number)}</strong></p><p><span>วันที่ / Date :</span> <strong>${escape(dateLabel(field("วันที่ PO")))}</strong></p>${pages > 1 ? `<p class="gr-page">หน้า ${at + 1} / ${pages}</p>` : ""}</div></header>` +
    `<div class="po-party-grid"><section><span>ผู้ซื้อ / Buyer</span><strong>${f("ลูกค้า")}</strong>${labelled("ที่อยู่", addressHtml(field("ที่อยู่")))}${labelled("ชื่อผู้ติดต่อ", f("Attention"))}${labelled("โทร", f("โทร."))}${labelled("Tax ID", f("Tax ID"))}</section>` +
    `<section><span>${isSmoke ? "ผู้ให้บริการ / Service provider" : "ผู้ขาย / Supplier"}</span><strong>${f("Supplier")}</strong>${labelled("ผู้รับออเดอร์", f("ผู้รับออเดอร์"))}${labelled("ที่อยู่", addressHtml(field("ที่อยู่ผู้ให้บริการ")))}${labelled("วันที่ออก PO", escape(dateLabel(field("วันที่ PO"))))}${
      isSmoke
        ? `${labelled("กำหนดเสร็จ", escape(dateLabel(field("กำหนดเสร็จ"))))}${labelled("เลขที่การส่ง", f("เลขที่การส่ง"))}${labelled("อ้างอิง Packing List", f("Packing List"))}`
        : `${labelled("กำหนดชำระ", "ตามข้อตกลง")}${labelled("เลขอ้างอิงผู้ขาย", f("อ้างอิงผู้ขาย"))}`
    }</section></div>` +
    `<table class="gr-table"><thead><tr><th>#</th><th>รายการ</th><th>รายละเอียด</th><th>จำนวน</th><th>ราคา / กก.</th><th>จำนวนเงิน</th></tr></thead><tbody>${rowsHtml.slice(at * RECEIPT_LINES_PER_PAGE, (at + 1) * RECEIPT_LINES_PER_PAGE).join("")}</tbody></table>` +
    `<footer class="gr-foot"><div class="gr-totals"><div class="qt-remark"><span>หมายเหตุ</span><p>${f("หมายเหตุ")}</p></div><dl>${lines.length > 1 ? `<div><dt>น้ำหนักรวม</dt><dd>${f("จำนวน")}</dd></div>` : ""}<div class="gr-grand"><dt>ยอดรวมประมาณการ</dt><dd>${f("ยอดรวมก่อน VAT")}</dd></div></dl></div>${draft ? "" : `<p class="po-status">${status(draft)}</p>`}</footer></article>`;
  return Array.from({ length: pages }, (_, at) => page(at)).join("");
}

/** A paper's totals rows by VAT mode (2026-12-16): before VAT and the VAT (none: neither), the
 *  grand total, and under it the "included" note. */
const totalsRows = (
  mode: string | undefined,
  rate: number,
  sum: string,
  vat: string,
  total: string,
  labels: [string, string],
) =>
  (mode === "none"
    ? ""
    : `<div><dt>${mode === "include" ? "มูลค่าก่อน VAT" : labels[0]}</dt><dd>${sum}</dd></div><div><dt>ภาษีมูลค่าเพิ่ม ${rate}%</dt><dd>${vat}</dd></div>`) +
  `<div class="gr-grand"><dt>${mode === "include" ? "จำนวนเงินรวมทั้งสิ้น (รวม VAT)" : labels[1]}</dt><dd>${total}</dd></div>` +
  (mode === "include"
    ? `<div><dt>* ราคานี้รวมภาษีมูลค่าเพิ่ม (VAT ${rate}%) เรียบร้อยแล้ว</dt><dd></dd></div>`
    : "");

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
  /** How VAT is counted (`VatMode`); none: added on top, as before 2026-12-16. */
  vatMode?: string;
};

/** A typed figure, or NaN when it is empty or not a number. */
const figure = (text: string) => (text.trim() ? Number(text) : NaN);
const unitPrice = (x: number) => Money.of(x).digits();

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
    vatMode: r.vatMode,
  });
  const money = (x: Money) => (priced ? x.digits() : "—");
  const number = (text: string, show: (x: number) => string) => {
    const x = figure(text);
    return Number.isFinite(x) ? show(x) : e(text);
  };
  const lines = r.items.map(
    (item, i) =>
      `<tr><td>${i + 1}</td><td>${e(item.name)}</td><td>${e(item.unit)}</td><td>${number(item.qty, quantity)}</td><td>${number(item.price, unitPrice)}</td><td>${amounts[i]?.digits() ?? "—"}</td></tr>`,
  );
  const pages = Math.max(1, Math.ceil(lines.length / RECEIPT_LINES_PER_PAGE));
  const sign = (who: string) =>
    `<div><span class="gr-line"></span><p>${who}</p><p>วันที่ ..../..../....</p></div>`;
  const page = (at: number) =>
    `<article class="gr-paper"><header class="gr-head">${logo ? `<img class="gr-logo" src="${escape(logo)}" alt="โลโก้">` : ""}<div class="qt-title"><h3>ใบรับสินค้า</h3><p>GOODS RECEIPT</p></div><div class="gr-doc"><p><span>เลขที่ / No. :</span> <strong>${e(r.number)}</strong></p><p><span>วันที่ / Date :</span> <strong>${escape(dateLabel(r.date))}</strong></p>${pages > 1 ? `<p class="gr-page">หน้า ${at + 1} / ${pages}</p>` : ""}</div></header>` +
    `<div class="po-party-grid"><section><span>ผู้ขาย / Supplier</span><strong>${e(r.vendor)}</strong>${labelled("ที่อยู่", addressHtml(r.vendorAddress))}${labelled("โทร", e(r.vendorPhone))}</section><section><span>อ้างอิง / Reference</span>${labelled("เลขที่ใบสั่งซื้อ", e(r.poNumber))}${labelled("เลขที่ใบสั่งของ", e(r.orderNumber))}${labelled("โทร", e(r.phone))}</section></div>` +
    `<table class="gr-table"><thead><tr><th>#</th><th>รายการ</th><th>หน่วยนับ</th><th>จำนวน</th><th>ราคาต่อหน่วย</th><th>จำนวนเงิน</th></tr></thead><tbody>${lines.slice(at * RECEIPT_LINES_PER_PAGE, (at + 1) * RECEIPT_LINES_PER_PAGE).join("")}</tbody></table>` +
    `<footer class="gr-foot"><div class="gr-totals"><div class="gr-words"><span>จำนวนเงิน (ตัวอักษร)</span><strong>${priced ? bahtText(total) : "—"}</strong></div><dl>${totalsRows(r.vatMode, rate, money(sum), money(vat), money(total), ["รวมราคาสินค้า", "จำนวนเงินรวม"])}</dl></div>` +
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
  /** How VAT is counted (`VatMode`); none: added on top, as before 2026-12-16. */
  vatMode?: string;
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
    vatMode: q.vatMode,
  });
  const money = (x: Money) => (priced ? x.digits() : "—");
  const number = (text: string, show: (x: number) => string) => {
    const x = figure(text);
    return Number.isFinite(x) ? show(x) : e(text);
  };
  const lines = q.items.map(
    (item, i) =>
      `<tr><td>${i + 1}</td><td>${e(item.name)}${item.detail?.trim() ? `<span class="qt-detail">${escape(item.detail.trim())}</span>` : ""}</td><td>${e(item.unit)}</td><td>${number(item.qty, quantity)}</td><td>${number(item.price, unitPrice)}</td><td>${amounts[i]?.digits() ?? "—"}</td></tr>`,
  );
  const pages = Math.max(1, Math.ceil(lines.length / RECEIPT_LINES_PER_PAGE));
  const signer = q.signer.trim();
  const position = q.signerPosition.trim();
  const page = (at: number) =>
    `<article class="gr-paper"><header class="gr-head">${logo ? `<img class="gr-logo" src="${escape(logo)}" alt="โลโก้">` : ""}<div class="qt-title"><h3>ใบเสนอราคา</h3><p>QUOTATION</p></div><div class="gr-doc"><p><span>เลขที่ / No. :</span> <strong>${e(q.number)}</strong></p><p><span>วันที่ / Date :</span> <strong>${escape(dateLabel(q.date))}</strong></p>${pages > 1 ? `<p class="gr-page">หน้า ${at + 1} / ${pages}</p>` : ""}</div></header>` +
    `<div class="po-party-grid"><section><span>บริษัท / Company</span><strong>${e(q.company)}</strong>${labelled("ที่อยู่", addressHtml(q.companyAddress))}${labelled("โทร / อีเมล", e(q.companyContact))}${labelled("Tax ID", e(q.companyTaxId))}</section><section><span>ลูกค้า / Customer</span><strong>${e(q.customer)}</strong>${labelled("ที่อยู่", addressHtml(q.customerAddress))}${labelled("Tax ID", e(q.customerTaxId))}</section></div>` +
    `<table class="gr-table"><thead><tr><th>#</th><th>รายการ</th><th>หน่วยนับ</th><th>จำนวน</th><th>ราคาต่อหน่วย</th><th>จำนวนเงิน</th></tr></thead><tbody>${lines.slice(at * RECEIPT_LINES_PER_PAGE, (at + 1) * RECEIPT_LINES_PER_PAGE).join("")}</tbody></table>` +
    `<footer class="gr-foot"><div class="gr-totals"><div class="qt-left"><div class="qt-remark"><span>หมายเหตุ</span><p>${e(q.remark)}</p></div><div class="gr-words"><span>จำนวนเงิน (ตัวอักษร)</span><strong>${priced ? bahtText(total) : "—"}</strong></div></div><dl>${totalsRows(q.vatMode, rate, money(sum), money(vat), money(total), ["รวมเงิน", "ยอดเงินสุทธิ"])}</dl></div>` +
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
    // A ใบรับสินค้า, a ใบเสนอราคา or a PO paper: A4 pages on RECEIPT_PAGE_CSS.
    const pagesHtml = receipt
      ? receiptPaperHtml({ receipt, logo })
      : quotation
        ? quotationPaperHtml({ quotation, logo })
        : poTitles.includes(title) &&
          poPaperHtml({ title, number, rows, logo, draft });
    const f = (label: string) =>
      escape(rows.find(([key]) => key === label)?.[1] || "—");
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
      `<!doctype html><html lang="th"><head><meta charset="utf-8"><title>${escape(number)}</title><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+Thai+Looped:wght@400..600&display=swap"><style>${faces}${pagesHtml ? RECEIPT_PAGE_CSS : SHEET_CSS}body{font-family:${family},'Noto Sans Thai Looped',Arial,sans-serif}</style></head><body>${pagesHtml ? `<div class="gr-pages">${pagesHtml}</div>` : sheetHtml}<button type="button" class="print-button">พิมพ์ / ดาวน์โหลด PDF</button></body></html>`,
    );
    popup.document.close();
    popup.document
      .querySelector(".print-button")
      ?.addEventListener("click", () => popup.print());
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
