"use client";

import { useMemo } from "react";
import { Button } from "@/components/atoms/Button";
import { Textarea } from "@/components/atoms/Textarea";
import { AddressFields } from "@/components/molecules/AddressFields";
import {
  DocumentPrintButton,
  quotationPaperHtml,
  type Quotation,
} from "@/components/molecules/DocumentPrintButton";
import { FormField } from "@/components/molecules/FormField";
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
 * A ใบเสนอราคา (`quotation` note) as a document, copied from `GoodsReceiptDialog` (2026-12-10):
 * the form on the left, the paper it makes on the right (stacked below lg), updated as the user
 * types. A document only: saving it changes no figure. The number (QT-YYYY-NNNN) is the web's: a
 * draft previews the next one, the save issues it, an edit keeps it. With `entryId` it opens
 * that saved quotation (view, edit, reprint, delete). Our company (the seller) starts from the
 * name, address, phone and Tax ID of Settings and VAT at 7%, all editable; the customer, each
 * line's detail, หมายเหตุ and the signer are typed. No field is marked (ถ้ามี). The form opens with
 * 「ข้อมูลเอกสาร」: the number (read only) and the date. No status in the subtitle and no
 * 「ยกเลิก」: the dialog's X closes it (2026-12-11). Mount to open, unmount to close.
 */
export function QuotationDialog({
  ws,
  entryId,
  onClose,
}: {
  ws: Workspace;
  /** A saved `quotation` note to open. */
  entryId?: string;
  onClose: () => void;
}) {
  const { db, account, today } = ws;
  const saved = useMemo(
    () =>
      entryId
        ? visibleNotes(db, account).find(
            (e) => e.id === entryId && e.kind === "quotation",
          )
        : undefined,
    [db, account, entryId],
  );
  const form = useReceiptForm(
    ws,
    "quotation",
    saved,
    (): Values =>
      saved
        ? saved.values
        : {
            company: db.config.companyName ?? "",
            companyAddress: db.config.companyAddress ?? "",
            companyContact: db.config.companyPhone ?? "",
            companyTaxId: db.config.taxId ?? "",
            vatRate: "7",
          },
    onClose,
  );
  const { values, set, items, date, text } = form;
  const { remove } = useEntryActions(ws);
  const rows = company(db);
  const logo = useLogoSrc(rows.find(([key]) => key === "โลโก้")?.[1]);
  const number =
    saved?.values.quotationNumber ||
    nextNumberPreview(db, "quotation", date) ||
    "—";
  const quotation: Quotation = {
    number,
    date,
    company: values.company ?? "",
    companyAddress: values.companyAddress ?? "",
    companyContact: values.companyContact ?? "",
    companyTaxId: values.companyTaxId ?? "",
    customer: values.customer ?? "",
    customerAddress: values.customerAddress ?? "",
    customerTaxId: values.customerTaxId ?? "",
    items,
    vatRate: values.vatRate ?? "",
    vatMode: values.vatMode,
    remark: values.remark ?? "",
    signer: values.signer ?? "",
    signerPosition: values.signerPosition ?? "",
  };

  return (
    <DocumentDialog
      title={titles.quotation}
      number={number}
      date={date}
      saving={form.saving}
      onClose={onClose}
      onSubmit={form.save}
      previewLabel="Preview ใบเสนอราคา"
      pages={paperPages(items.length)}
      html={quotationPaperHtml({ quotation, logo })}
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
            title={titles.quotation}
            number={number}
            rows={rows}
            quotation={quotation}
            draft={!form.clean}
            label="พิมพ์ / ดาวน์โหลด PDF"
          />
          <SaveButton saving={form.saving} disabled={form.clean} />
        </FormFooter>
      }
    >
      <Section title="ข้อมูลเอกสาร">
        <NumberDateFields
          number={number}
          date={date}
          today={today}
          onDate={form.setDate}
        />
      </Section>
      <Section title="ผู้เสนอราคา">
        {text("ชื่อบริษัท", "company")}
        <AddressFields
          label="ที่อยู่บริษัท"
          value={values.companyAddress ?? ""}
          onChange={(next) => set({ companyAddress: next })}
        />
        {text("โทร / อีเมล", "companyContact")}
        {text("เลขผู้เสียภาษีบริษัท", "companyTaxId")}
      </Section>
      <Section title="ลูกค้า">
        {text("ชื่อลูกค้า", "customer", false, "customer")}
        <AddressFields
          label="ที่อยู่ลูกค้า"
          value={values.customerAddress ?? ""}
          onChange={(next) => set({ customerAddress: next })}
        />
        {text("เลขผู้เสียภาษีลูกค้า", "customerTaxId")}
      </Section>
      <ReceiptItems items={items} onChange={form.setLines} detail />
      {/* In the paper's order: หมายเหตุ (left), the totals' VAT (right), then the signature. */}
      <Section title="ท้ายเอกสาร">
        <FormField label="หมายเหตุ" wide>
          <Textarea
            placeholder="เช่น เลขบัญชีสำหรับโอนเงิน"
            value={values.remark ?? ""}
            onChange={(event) => set({ remark: event.target.value })}
          />
        </FormField>
        {/* Full width, so the signer and the position share a row. */}
        {text("ภาษีมูลค่าเพิ่ม (%)", "vatRate", true)}
        {/* No placeholder (2026-12-11): an empty name prints a blank signature line. */}
        {text("ชื่อผู้เสนอราคา", "signer", false, "person")}
        {text("ตำแหน่ง", "signerPosition")}
      </Section>
    </DocumentDialog>
  );
}
