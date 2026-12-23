"use client";

import { useRef, useState, type ReactNode } from "react";
import { controlVariants } from "@/components/atoms/Input";
import { addressHtml } from "@/components/molecules/DocumentPrintButton";
import { sizeText } from "@/components/molecules/FileUploadField";
import { RememberedField } from "@/components/organisms/shared/RememberedField";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { addressText } from "@/lib/address";
import { dateLabel } from "@/lib/format";
import {
  documentTotals,
  lineAmount,
  type ReceiptLine,
  type Remembered,
  type Values,
} from "@/lib/store";
import { cn } from "@/lib/utils";

/** The documents Lots edits on their paper. */
export type PaperKind = "quotation" | "taxInvoice" | "goodsReceipt";
const MAX_SIGNATURE_BYTES = 500 * 1024;
/** Bytes of a base64 `data:` URL's file. */
const dataUrlBytes = (url: string) =>
  Math.floor((url.length - url.indexOf(",") - 1) * 0.75);

/** The signature picture: kept on this device only (localStorage), never in the database. */
export type Signature = { image: string; height: number };

export const blankLine: ReceiptLine = {
  name: "",
  unit: "",
  qty: "1",
  price: "",
};

/** A borderless field on the paper. */
const field = controlVariants({ variant: "paper" });
/** A cell's field: no line at all. */
const cell =
  "w-full min-w-0 border-0 bg-transparent px-0 py-0.5 text-inherit outline-none placeholder:text-slate-400 print:placeholder:text-transparent";
/** A text box on the paper (หมายเหตุ, เงื่อนไข, การโอนเงิน): grows with its text; in print its
 *  mirror (the text as a block) stands in, since a textarea prints cut off. */
const box =
  "block min-h-19 w-full resize-y rounded-md border border-slate-300 bg-transparent p-2 text-[12px] leading-normal text-inherit outline-none [field-sizing:content] placeholder:text-slate-400 focus:border-indigo-600 print:hidden";
const mirror =
  "hidden rounded-md border border-slate-200 bg-slate-50 p-2 text-[12px] leading-normal break-words whitespace-pre-wrap print:block";
const label = "font-bold text-slate-700";
const subTh = "block text-[10px] font-normal text-slate-500";

const titles: Record<Exclude<PaperKind, "taxInvoice">, string> = {
  quotation: "ใบเสนอราคา (QUOTATION)",
  goodsReceipt: "ใบรับสินค้า (GOODS RECEIPT)",
};

/** An address on the paper: a borderless box that grows with its lines and its print mirror,
 *  as the sample's; one saved in parts shows as its one line until edited. Without `onChange`
 *  (our company's, from Settings) it is text (`addressHtml`). */
function AddressSpot({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange?: (value: string) => void;
  placeholder?: string;
}) {
  if (!onChange)
    return (
      <p
        className="[&_.gr-addr]:inline-block [&_.gr-addr]:max-w-full"
        // Escaped by addressHtml: the papers' own markup of an address.
        dangerouslySetInnerHTML={{ __html: addressHtml(value) }}
      />
    );
  const text = addressText(value);
  return (
    <div className="min-w-0">
      <textarea
        aria-label={placeholder}
        rows={2}
        placeholder={placeholder}
        className={cn(
          field,
          "block [field-sizing:content] min-h-[calc(2lh+0.25rem+1px)] resize-none print:hidden",
        )}
        value={text}
        onChange={(event) => onChange(event.target.value)}
      />
      <div className="hidden py-0.5 break-words whitespace-pre-wrap print:block">
        {text}
      </div>
    </div>
  );
}

/** A text box and its print mirror; the whole block is left out of print when empty. */
function NoteBox({
  title,
  value,
  onChange,
  placeholder,
  className,
}: {
  title: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "break-inside-avoid text-[12px]",
        !value.trim() && "print:hidden",
        className,
      )}
    >
      <p className={cn("m-0 mb-1 text-[12px]", label)}>{title}</p>
      <textarea
        aria-label={title}
        className={box}
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      <div className={mirror}>{value}</div>
    </div>
  );
}

/**
 * One document as an A4 paper edited on the paper itself (2026-12-16, after the sample
 * `NerdNuea_Docs_Offline_copy.html`): borderless fields that print as text, our company's
 * block and logo at the head, the number and date top right, the customer (a ใบรับสินค้า: the
 * seller), the lines with Thai over English headings (the heading repeats on each printed
 * page), หมายเหตุ beside the totals by VAT mode, เงื่อนไข and การโอนเงิน, and the signatures.
 * Every control that is not the document (add / remove a line, the signature's buttons) is
 * left out of print. Figures come from `documentTotals`.
 */
export function DocumentPaper({
  ws,
  kind,
  number,
  date,
  today,
  onDate,
  values,
  set,
  items,
  setItems,
  company,
  logo,
  signature,
  setSignature,
  signatureError,
}: {
  ws: Workspace;
  kind: PaperKind;
  number: string;
  date: string;
  today: string;
  onDate: (date: string) => void;
  values: Values;
  set: (change: Values) => void;
  items: ReceiptLine[];
  setItems: (items: ReceiptLine[]) => void;
  /** Our company as Settings holds it: the head of a ใบรับสินค้า (read only). A ใบเสนอราคา or
   *  ใบกำกับภาษี prints its own copy, prefilled from Settings. */
  company: { name: string; address: string; contact: string; taxId: string };
  logo?: string;
  signature: Signature;
  setSignature: (next: Signature) => void;
  /** Why the picture could not be kept on this device, if it could not. */
  signatureError?: string;
}) {
  const receipt = kind === "goodsReceipt";
  const mode = values.vatMode || "exclude";
  // A negative or unreadable rate counts as none, as receiptTotals reads it.
  const rate = Math.max(0, Number(values.vatRate) || 0);
  const totals = documentTotals(items, mode, rate);
  const picker = useRef<HTMLInputElement>(null);
  const [pickError, setPickError] = useState("");
  const v = (key: string) => values[key] ?? "";
  const input = (key: string, placeholder: string, className?: string) => (
    <input
      aria-label={placeholder}
      className={cn(field, className)}
      placeholder={placeholder}
      value={v(key)}
      onChange={(event) => set({ [key]: event.target.value })}
    />
  );
  /** `input` of a name remembered: what goes with it is filled in by `set`. */
  const nameInput = (
    group: Remembered,
    key: string,
    placeholder: string,
    className: string,
  ) => (
    <RememberedField
      ws={ws}
      group={group}
      variant="paper"
      aria-label={placeholder}
      className={className}
      placeholder={placeholder}
      value={v(key)}
      onChange={(next) => set({ [key]: next })}
    />
  );
  const setItem = (at: number, change: Partial<ReceiptLine>) =>
    setItems(
      items.map((item, i) => (i === at ? { ...item, ...change } : item)),
    );
  const showSign = receipt || v("showSignature") !== "0";
  const party: [string, ReactNode][] = receipt
    ? [
        ["ผู้ขาย (Supplier):", input("vendor", "ชื่อผู้ขาย", "font-bold")],
        [
          "ที่อยู่ (Address):",
          <AddressSpot
            key="address"
            placeholder="ที่อยู่ผู้ขาย"
            value={v("vendorAddress")}
            onChange={(next) => set({ vendorAddress: next })}
          />,
        ],
        ["โทร (Tel.):", input("vendorPhone", "เบอร์โทรผู้ขาย")],
      ]
    : [
        [
          "ลูกค้า (Customer):",
          nameInput("customer", "customer", "ชื่อลูกค้า / บริษัท", "font-bold"),
        ],
        [
          "ที่อยู่ (Address):",
          <AddressSpot
            key="address"
            placeholder="ที่อยู่ลูกค้า"
            value={v("customerAddress")}
            onChange={(next) => set({ customerAddress: next })}
          />,
        ],
        ["Tax ID:", input("customerTaxId", "เลขประจำตัวผู้เสียภาษี (ถ้ามี)")],
      ];
  const meta: [string, ReactNode][] = [
    [
      "No.:",
      <span key="no" className="py-0.5 font-semibold">
        {number}
      </span>,
    ],
    [
      "Date:",
      <span key="date">
        <input
          type="date"
          aria-label="วันที่"
          max={today}
          className={cn(field, "[color-scheme:light] print:hidden")}
          value={date}
          onChange={(event) => event.target.value && onDate(event.target.value)}
        />
        <span className="hidden print:inline">{dateLabel(date)}</span>
      </span>,
    ],
    ...(kind === "taxInvoice"
      ? ([["REF:", input("ref", "เลขอ้างอิง (ถ้ามี)")]] as [
          string,
          ReactNode,
        ][])
      : []),
    ...(receipt
      ? ([
          ["เลขที่ใบสั่งซื้อ:", input("poNumber", "PO No.")],
          ["เลขที่ใบสั่งของ:", input("orderNumber", "Order No.")],
          ["โทร (Tel.):", input("phone", "เบอร์โทร")],
        ] as [string, ReactNode][])
      : []),
  ];

  return (
    <article
      aria-label="กระดาษเอกสาร"
      className="doc-paper mx-auto min-h-[297mm] w-[210mm] shrink-0 border border-slate-200 bg-white p-[15mm] text-[14px] leading-normal text-slate-800 [color-scheme:light] shadow-[0_4px_16px_rgba(15,23,42,0.08)]"
    >
      <header className="mb-5 flex items-start justify-between gap-5 border-b-2 border-slate-800 pb-4">
        <div className="flex min-w-0 flex-1 items-start gap-4">
          {logo && (
            // A blob or data URL, so Next image optimization cannot process it.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={logo}
              alt="โลโก้"
              className="max-h-16 max-w-24 object-contain"
            />
          )}
          <div className="min-w-0 flex-1 text-[12px] text-slate-600 [&_p]:my-0.75">
            {receipt ? (
              <>
                <h2 className="m-0 mb-1.5 text-[26px] font-bold text-slate-900">
                  {company.name || "—"}
                </h2>
                <AddressSpot value={company.address} />
                <p>Tel: {company.contact || "—"}</p>
                <p>เลขประจำตัวผู้เสียภาษี (Tax ID): {company.taxId || "—"}</p>
              </>
            ) : (
              <>
                {input(
                  "company",
                  "ชื่อบริษัท",
                  "mb-1.5 text-[26px] font-bold text-slate-900",
                )}
                <AddressSpot
                  placeholder="ที่อยู่บริษัท"
                  value={v("companyAddress")}
                  onChange={(next) => set({ companyAddress: next })}
                />
                <p className="flex items-baseline gap-1">
                  <span className="shrink-0">Tel / Email:</span>
                  {input("companyContact", "เบอร์โทร / อีเมล")}
                </p>
                <p className="flex items-baseline gap-1">
                  <span className="shrink-0">
                    เลขประจำตัวผู้เสียภาษี (Tax ID):
                  </span>
                  {input("companyTaxId", "เลขผู้เสียภาษีบริษัท")}
                </p>
              </>
            )}
          </div>
        </div>
        <div className="w-[44%] min-w-[230px] shrink-0 text-right">
          <h3 className="m-0 text-[20px] font-bold text-balance text-slate-900">
            {kind === "taxInvoice" ? v("title") : titles[kind]}
          </h3>
          <div className="mt-3 grid grid-cols-[auto_1fr] items-center gap-x-2 gap-y-1.5 text-left text-[12px]">
            {meta.map(([name, control]) => (
              <div key={name} className="contents">
                <span className={label}>{name}</span>
                {control}
              </div>
            ))}
          </div>
        </div>
      </header>

      <div className="mb-5.5 grid grid-cols-[115px_1fr] items-start gap-x-2.5 gap-y-2 text-[13px]">
        {party.map(([name, control]) => (
          <div key={name} className="contents">
            <span className={cn(label, "pt-0.5")}>{name}</span>
            {control}
          </div>
        ))}
      </div>

      <table className="mb-3 w-full border-collapse">
        <thead>
          <tr className="border-y-2 border-slate-800 bg-slate-50 text-[13px] text-slate-900 [&>th]:px-2 [&>th]:py-2 [&>th]:font-bold">
            <th className="w-12 text-center">
              ลำดับ<span className={subTh}>No.</span>
            </th>
            <th className="text-left">
              รายการ<span className={subTh}>Description</span>
            </th>
            <th className="w-17.5 text-center">
              จำนวน<span className={subTh}>Qty</span>
            </th>
            <th className="w-17.5 text-center">
              หน่วย<span className={subTh}>Unit</span>
            </th>
            <th className="w-31 text-right">
              {mode === "include" ? "ราคา/หน่วย (รวม VAT)" : "ราคา/หน่วย"}
              <span className={subTh}>
                {mode === "include" ? "Unit Price (Inc. VAT)" : "Unit Price"}
              </span>
            </th>
            <th className="w-30 text-right">
              จำนวนเงิน<span className={subTh}>Amount</span>
            </th>
            <th className="w-9 print:hidden" aria-label="ลบรายการ" />
          </tr>
        </thead>
        <tbody>
          {items.map((item, i) => (
            // Lines have no id and are never reordered: the index is their key.
            <tr
              key={i}
              className="break-inside-avoid border-b border-slate-200 align-top text-[13px] [&>td]:px-1.5 [&>td]:py-2"
            >
              <td className="pt-2.75! text-center">{i + 1}</td>
              <td>
                <textarea
                  aria-label={`รายการที่ ${i + 1}`}
                  rows={2}
                  placeholder="รายละเอียดสินค้า / บริการ"
                  className={cn(
                    cell,
                    "block [field-sizing:content] min-h-[calc(2lh+0.25rem)] resize-none print:hidden",
                  )}
                  value={item.name}
                  onChange={(event) => setItem(i, { name: event.target.value })}
                />
                <div className="hidden break-words whitespace-pre-wrap print:block">
                  {item.name}
                </div>
                <input
                  aria-label={`รายละเอียดรายการที่ ${i + 1}`}
                  placeholder="รายละเอียดเพิ่ม (ถ้ามี)"
                  className={cn(
                    cell,
                    "text-[11px] text-slate-500",
                    !item.detail?.trim() && "print:hidden",
                  )}
                  value={item.detail ?? ""}
                  onChange={(event) =>
                    setItem(i, { detail: event.target.value })
                  }
                />
              </td>
              <td>
                <input
                  aria-label={`จำนวนรายการที่ ${i + 1}`}
                  inputMode="decimal"
                  className={cn(cell, "text-center")}
                  value={item.qty}
                  onChange={(event) => setItem(i, { qty: event.target.value })}
                />
              </td>
              <td>
                <input
                  aria-label={`หน่วยรายการที่ ${i + 1}`}
                  placeholder="หน่วย"
                  className={cn(cell, "text-center")}
                  value={item.unit}
                  onChange={(event) => setItem(i, { unit: event.target.value })}
                />
              </td>
              <td>
                <input
                  aria-label={`ราคาต่อหน่วยรายการที่ ${i + 1}`}
                  inputMode="decimal"
                  placeholder="0.00"
                  className={cn(cell, "text-right")}
                  value={item.price}
                  onChange={(event) =>
                    setItem(i, { price: event.target.value })
                  }
                />
              </td>
              <td className="pt-2.75! text-right font-semibold tabular-nums">
                {lineAmount(item).digits()}
              </td>
              <td className="text-center print:hidden">
                {items.length > 1 && (
                  <button
                    type="button"
                    aria-label={`ลบรายการที่ ${i + 1}`}
                    onClick={() => setItems(items.filter((_, at) => at !== i))}
                    className="cursor-pointer rounded px-1.5 py-0.5 text-red-400 hover:bg-red-50 hover:text-red-600"
                  >
                    ✕
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <button
        type="button"
        onClick={() => setItems([...items, blankLine])}
        className="mb-6 cursor-pointer py-1 text-[12px] font-semibold text-indigo-600 hover:underline print:hidden"
      >
        + เพิ่มรายการ
      </button>

      <div className="mt-3 flex break-inside-avoid items-start justify-between gap-6">
        <NoteBox
          className="w-[48%]"
          title="หมายเหตุ (Remarks):"
          placeholder="พิมพ์หมายเหตุเพิ่มเติม..."
          value={v("remark")}
          onChange={(next) => set({ remark: next })}
        />
        <div className="ml-auto w-[52%]">
          <table className="w-full border-collapse text-[13px] tabular-nums [&_td]:py-1.5">
            <tbody>
              {mode !== "none" && (
                <>
                  <tr>
                    <td className={cn(label, "pr-3.5 text-right")}>
                      {mode === "include"
                        ? "มูลค่าสินค้า/บริการ (ก่อน VAT):"
                        : "รวมเงิน (Subtotal):"}
                    </td>
                    <td className="w-32.5 border-b border-slate-300 text-right font-bold">
                      {totals.subtotal.digits()}
                    </td>
                  </tr>
                  <tr>
                    <td className={cn(label, "pr-3.5 text-right")}>
                      ภาษีมูลค่าเพิ่ม (VAT {rate}%):
                    </td>
                    <td className="w-32.5 border-b border-slate-300 text-right font-bold">
                      {totals.vat.digits()}
                    </td>
                  </tr>
                </>
              )}
              <tr>
                <td className="pt-2! pr-3.5 text-right text-[15px] font-bold text-slate-900">
                  {mode === "include"
                    ? "จำนวนเงินรวมทั้งสิ้น (รวม VAT):"
                    : "ยอดเงินสุทธิ (Grand Total):"}
                </td>
                <td className="w-32.5 border-b-4 border-double border-slate-800 pt-2! text-right text-[15px] font-bold text-slate-900">
                  {totals.grand.digits()}
                </td>
              </tr>
            </tbody>
          </table>
          {mode === "include" && (
            <p className="m-0 mt-1.5 text-right text-[11px] font-medium text-slate-600">
              * ราคานี้รวมภาษีมูลค่าเพิ่ม (VAT {rate}%) เรียบร้อยแล้ว
            </p>
          )}
        </div>
      </div>

      {!receipt && (
        <div className="mt-4 grid grid-cols-2 gap-4">
          <NoteBox
            title="เงื่อนไข (Terms & Conditions):"
            placeholder="พิมพ์เงื่อนไข เช่น ยืนยันราคาภายใน 15 วัน, มัดจำ 50% ก่อนเริ่มงาน..."
            value={v("terms")}
            onChange={(next) => set({ terms: next })}
          />
          <NoteBox
            title="รายละเอียดการโอนเงิน (Payment / Bank Transfer):"
            placeholder="พิมพ์ชื่อธนาคาร เลขที่บัญชี ชื่อบัญชี..."
            value={v("bank")}
            onChange={(next) => set({ bank: next })}
          />
        </div>
      )}

      {showSign && (
        <div className="mt-15 flex break-inside-avoid justify-between px-8 text-center text-[12px] [&_p]:my-0.5">
          <div className="w-46">
            <div className="mb-2 h-13.5 border-b border-slate-400" />
            <p>{receipt ? "ผู้ส่งของ" : "ผู้ยืนยันสั่งซื้อ / อนุมัติ"}</p>
            <p className="text-[11px] text-slate-500">
              วันที่ ...................................
            </p>
          </div>
          {receipt ? (
            <div className="w-46">
              <div className="mb-2 h-13.5 border-b border-slate-400" />
              <p>ผู้รับสินค้า</p>
              <p className="text-[11px] text-slate-500">
                วันที่ ...................................
              </p>
            </div>
          ) : (
            <div className="w-52.5">
              <div className="mb-2 flex h-13.5 items-end justify-center border-b border-slate-400">
                {signature.image && (
                  // A data URL from this device, so Next image optimization cannot process it.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={signature.image}
                    alt="ลายเซ็น"
                    style={{ height: signature.height }}
                    className="pointer-events-none -mb-1 block max-w-45 object-contain"
                  />
                )}
              </div>
              {nameInput(
                "person",
                "signer",
                "ชื่อผู้ลงนาม",
                "text-center font-bold",
              )}
              <div
                className={cn(
                  "flex items-baseline justify-center text-[11px] text-slate-500",
                  !v("signerPosition").trim() && "print:invisible",
                )}
              >
                (
                <input
                  aria-label="ตำแหน่ง"
                  placeholder="ตำแหน่ง"
                  className={cn(
                    field,
                    "[field-sizing:content] w-auto text-center",
                  )}
                  value={v("signerPosition")}
                  onChange={(event) =>
                    set({ signerPosition: event.target.value })
                  }
                />
                )
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5 print:hidden [&>button]:cursor-pointer [&>button]:rounded-md [&>button]:border [&>button]:border-slate-300 [&>button]:bg-slate-50 [&>button]:px-2 [&>button]:py-0.75 [&>button]:text-[11px] [&>button:hover]:border-indigo-600 [&>button:hover]:text-indigo-600">
                <input
                  ref={picker}
                  type="file"
                  accept="image/png,image/*"
                  className="hidden"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (!file) return;
                    // Too big: refused, and the signature already there stays.
                    if (file.size > MAX_SIGNATURE_BYTES)
                      return setPickError(
                        `รูป ${file.name} (${sizeText(file.size)}) ใหญ่เกิน ${sizeText(MAX_SIGNATURE_BYTES)} กรุณาเลือกรูปที่เล็กกว่านี้`,
                      );
                    setPickError("");
                    const reader = new FileReader();
                    reader.onload = () =>
                      setSignature({
                        ...signature,
                        image: String(reader.result),
                      });
                    reader.readAsDataURL(file);
                  }}
                />
                <button type="button" onClick={() => picker.current?.click()}>
                  {signature.image ? "เปลี่ยนรูป" : "+ ใส่รูปลายเซ็น (PNG)"}
                </button>
                {signature.image && (
                  <>
                    <button
                      type="button"
                      aria-label="ย่อขนาดลายเซ็น"
                      onClick={() =>
                        setSignature({
                          ...signature,
                          height: Math.max(28, signature.height - 6),
                        })
                      }
                    >
                      A-
                    </button>
                    <button
                      type="button"
                      aria-label="ขยายขนาดลายเซ็น"
                      onClick={() =>
                        setSignature({
                          ...signature,
                          height: Math.min(120, signature.height + 6),
                        })
                      }
                    >
                      A+
                    </button>
                    <button
                      type="button"
                      aria-label="ลบลายเซ็น"
                      className="hover:border-red-500! hover:text-red-500!"
                      onClick={() => {
                        setPickError("");
                        setSignature({ ...signature, image: "" });
                      }}
                    >
                      ✕ ลบ
                    </button>
                  </>
                )}
              </div>
              <p className="m-0 mt-1 text-[11px] text-slate-500 print:hidden">
                PNG ไม่เกิน {sizeText(MAX_SIGNATURE_BYTES)}
                {signature.image &&
                  ` · รูปนี้ ${sizeText(dataUrlBytes(signature.image))}`}
              </p>
              {(pickError || signatureError) && (
                <p
                  role="alert"
                  className="m-0 mt-1 text-[11px] text-red-600 print:hidden"
                >
                  {pickError || signatureError}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </article>
  );
}
