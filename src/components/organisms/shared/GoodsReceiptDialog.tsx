"use client";

import { useMemo } from "react";
import { Button } from "@/components/atoms/Button";
import { AddressFields } from "@/components/molecules/AddressFields";
import {
  DocumentPrintButton,
  receiptPaperHtml,
  type GoodsReceipt,
} from "@/components/molecules/DocumentPrintButton";
import { company } from "@/components/organisms/shared/documentRows";
import {
  DocumentDialog,
  NumberDateFields,
  ReceiptItems,
  paperPages,
  useReceiptForm,
} from "@/components/organisms/shared/documentParts";
import {
  FormFooter,
  SaveButton,
  Section,
} from "@/components/organisms/shared/formParts";
import { useEntryActions } from "@/components/organisms/shared/useEntryActions";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { useLogoSrc } from "@/lib/attachment-store";
import {
  nextNumberPreview,
  titles,
  visibleNotes,
  type Values,
} from "@/lib/store";

/**
 * A ใบรับสินค้า (`goodsReceipt` note) as a document, laid out like `PoDocumentDialog`: the form
 * on the left, the paper it makes on the right (stacked below lg), updated as the user types.
 * A document only: saving it changes no figure. The number (GR-YYYY-NNNN) is the web's: a
 * draft previews the next one, the save issues it, an edit keeps it. 「บันทึก」 saves through
 * `mutate` and closes; 「พิมพ์ / ดาวน์โหลด PDF」 works before saving. With `entryId` it opens that
 * saved receipt (view, edit, reprint, delete). The seller is the shop itself: a new receipt
 * starts with the company name, address and phone of Settings and VAT at 7%, all editable.
 * No field is marked (ถ้ามี) (2026-12-10). The form opens with 「ข้อมูลเอกสาร」: the number (read only) and the date. No
 * status in the subtitle and no 「ยกเลิก」: the dialog's X closes it (2026-12-11). Mount to open,
 * unmount to close.
 */
export function GoodsReceiptDialog({
  ws,
  entryId,
  onClose,
}: {
  ws: Workspace;
  /** A saved `goodsReceipt` note to open. */
  entryId?: string;
  onClose: () => void;
}) {
  const { db, account, today } = ws;
  const saved = useMemo(
    () =>
      entryId
        ? visibleNotes(db, account).find(
            (e) => e.id === entryId && e.kind === "goodsReceipt",
          )
        : undefined,
    [db, account, entryId],
  );
  const form = useReceiptForm(
    ws,
    "goodsReceipt",
    saved,
    (): Values =>
      saved
        ? {
            ...saved.values,
            // Saved before the rate (2026-12-10): `vat` "1" was 7%, none was no VAT.
            vatRate:
              saved.values.vatRate ?? (saved.values.vat === "1" ? "7" : "0"),
          }
        : {
            vendor: db.config.companyName ?? "",
            vendorAddress: db.config.companyAddress ?? "",
            vendorPhone: db.config.companyPhone ?? "",
            vatRate: "7",
          },
    onClose,
  );
  const { values, set, items, date, text } = form;
  const { remove } = useEntryActions(ws);
  const rows = company(db);
  const logo = useLogoSrc(rows.find(([key]) => key === "โลโก้")?.[1]);
  const number =
    saved?.values.receiptNumber ||
    nextNumberPreview(db, "goodsReceipt", date) ||
    "—";
  const receipt: GoodsReceipt = {
    number,
    date,
    vendor: values.vendor ?? "",
    vendorAddress: values.vendorAddress ?? "",
    vendorPhone: values.vendorPhone ?? "",
    poNumber: values.poNumber ?? "",
    orderNumber: values.orderNumber ?? "",
    phone: values.phone ?? "",
    items,
    vatRate: values.vatRate ?? "",
    vatMode: values.vatMode,
  };

  return (
    <DocumentDialog
      title={titles.goodsReceipt}
      number={number}
      date={date}
      saving={form.saving}
      onClose={onClose}
      onSubmit={form.save}
      previewLabel="Preview ใบรับสินค้า"
      pages={paperPages(items.length)}
      html={receiptPaperHtml({ receipt, logo })}
      footer={
        <FormFooter error={form.error}>
          {saved && (
            <Button
              tone="danger"
              variant="link"
              className="mr-auto min-h-11 px-2"
              disabled={form.saving}
              onClick={() => {
                // The composer's confirm asks first; its toast offers 「เลิกทำ」.
                remove(saved);
                onClose();
              }}
            >
              ลบ
            </Button>
          )}
          <DocumentPrintButton
            size="md"
            title={titles.goodsReceipt}
            number={number}
            rows={rows}
            receipt={receipt}
            draft={!form.clean}
            label="พิมพ์ / ดาวน์โหลด PDF"
          />
          <SaveButton saving={form.saving} disabled={form.clean} />
        </FormFooter>
      }
    >
      {/* In the paper's order: the number and date (head), the seller (left), the references (right). */}
      <Section title="ข้อมูลเอกสาร">
        <NumberDateFields
          number={number}
          date={date}
          today={today}
          onDate={form.setDate}
        />
      </Section>
      <Section title="ผู้ขาย / ผู้ให้บริการ">
        {text("ชื่อผู้ขาย / ผู้ให้บริการ", "vendor")}
        <AddressFields
          label="ที่อยู่ผู้ขาย / ผู้ให้บริการ"
          value={values.vendorAddress ?? ""}
          onChange={(next) => set({ vendorAddress: next })}
        />
        {text("โทรผู้ขาย / ผู้ให้บริการ", "vendorPhone")}
      </Section>
      <Section title="อ้างอิง">
        {text("เลขที่ใบสั่งซื้อ", "poNumber")}
        {text("เลขที่ใบสั่งของ", "orderNumber")}
        {text("โทร / Tel.", "phone")}
      </Section>
      <ReceiptItems items={items} onChange={form.setLines} />
      <Section title="ภาษี">{text("ภาษีมูลค่าเพิ่ม (%)", "vatRate")}</Section>
    </DocumentDialog>
  );
}
