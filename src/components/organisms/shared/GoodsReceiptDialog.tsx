"use client";

import { Plus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/atoms/Button";
import { DatePicker } from "@/components/atoms/DatePicker";
import { IconButton } from "@/components/atoms/IconButton";
import { Input } from "@/components/atoms/Input";
import { Caption } from "@/components/atoms/Text";
import { AddressFields } from "@/components/molecules/AddressFields";
import { Dialog } from "@/components/molecules/Dialog";
import {
  DocumentPrintButton,
  RECEIPT_LINES_PER_PAGE,
  receiptPaperHtml,
  type GoodsReceipt,
} from "@/components/molecules/DocumentPrintButton";
import { FormField } from "@/components/molecules/FormField";
import { FormGrid } from "@/components/molecules/FormGrid";
import { company } from "@/components/organisms/shared/documentRows";
import {
  FormFooter,
  SaveButton,
  fullDay,
} from "@/components/organisms/shared/formParts";
import { RECEIPT_CSS } from "@/components/organisms/shared/printDocumentCss";
import { useEntryActions } from "@/components/organisms/shared/useEntryActions";
import { useSaveMutation } from "@/components/organisms/shared/useSaveMutation";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { useLogoSrc } from "@/lib/attachment-store";
import { latestDatabase } from "@/lib/persistence";
import {
  mutate,
  nextNumberPreview,
  receiptLines,
  titles,
  visibleNotes,
  type ReceiptLine,
  type Values,
} from "@/lib/store";
import { cn } from "@/lib/utils";

const blankItem: ReceiptLine = { name: "", unit: "", qty: "", price: "" };
/** The paper in CSS px (A4, 210 × 297mm at 96 per inch, / 1.26: the PO's units) and the gap between
 *  pages, as RECEIPT_CSS lays them. */
const A4 = {
  width: (210 * 96) / 25.4 / 1.26,
  height: (297 * 96) / 25.4 / 1.26,
  gap: 24,
};

/**
 * A ใบรับสินค้า (`goodsReceipt` note) as a document, laid out like `PoDocumentDialog`: the form
 * on the left, the paper it makes on the right (stacked below lg), updated as the user types.
 * A document only: saving it changes no figure. The number (GR-YYYY-NNNN) is the web's: a
 * draft previews the next one, the save issues it, an edit keeps it. 「บันทึก」 saves through
 * `mutate` and closes; 「พิมพ์ / ดาวน์โหลด PDF」 works before saving. With `entryId` it opens that
 * saved receipt (view, edit, reprint, delete). The seller is the shop itself: a new receipt
 * starts with the company name, address and phone of Settings and VAT at 7%, all editable.
 * No field is marked (ถ้ามี) (2026-12-10). Mount to open, unmount to close.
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
  const saved = entryId
    ? visibleNotes(db, account).find(
        (e) => e.id === entryId && e.kind === "goodsReceipt",
      )
    : undefined;
  const [values, setValues] = useState<Values>((): Values =>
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
  );
  const [items, setItems] = useState<ReceiptLine[]>(() => {
    const lines = receiptLines(saved?.values.items);
    return lines.length ? lines : [blankItem];
  });
  const [date, setDate] = useState(saved?.date ?? today);
  // Changed since it opened on a saved receipt (or since it opened at all).
  const [dirty, setDirty] = useState(false);
  const { error, setError, run, saving } = useSaveMutation("บันทึกไม่สำเร็จ");
  const { remove } = useEntryActions(ws);
  // The preview shows the pages 1:1, as the PO's, and scales them down only to fit a narrower column.
  const frame = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  useEffect(() => {
    const box = frame.current;
    if (!box) return;
    const fit = () => setScale(Math.min(1, box.clientWidth / A4.width));
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(box);
    return () => watch.disconnect();
  }, []);

  const set = (change: Values) => {
    setValues((last) => ({ ...last, ...change }));
    setDirty(true);
    setError("");
  };
  const setLines = (next: ReceiptLine[]) => {
    setItems(next);
    setDirty(true);
    setError("");
  };
  const setItem = (at: number, change: Partial<ReceiptLine>) =>
    setLines(
      items.map((item, i) => (i === at ? { ...item, ...change } : item)),
    );
  const rows = company(db);
  const logo = useLogoSrc(rows.find(([key]) => key === "โลโก้")?.[1]);
  const clean = !!saved && !dirty;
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
  };
  const pages = Math.max(1, Math.ceil(items.length / RECEIPT_LINES_PER_PAGE));
  const [dot, status] = clean
    ? ["bg-success", "บันทึกแล้ว"]
    : saved
      ? ["bg-warning", "ยังไม่ได้บันทึกการแก้ไข"]
      : ["bg-border-strong", "ฉบับร่าง"];

  const save = async () => {
    setError("");
    const input = { ...values, items: JSON.stringify(items) };
    const next = await run(() =>
      saved
        ? mutate(
            latestDatabase(),
            account,
            "entryEdit",
            { targetId: saved.id, values: JSON.stringify(input), toDate: date },
            "",
            today,
          )
        : mutate(latestDatabase(), account, "goodsReceipt", input, "", date),
    );
    if (!next) return;
    ws.setToast(`${saved ? "แก้แล้ว" : "จดแล้ว"}: ${titles.goodsReceipt}`);
    onClose();
  };

  const text = (
    label: string,
    key:
      | "vendor"
      | "vendorPhone"
      | "poNumber"
      | "orderNumber"
      | "phone"
      | "vatRate",
    wide?: boolean,
  ) => (
    <FormField label={label} wide={wide}>
      <Input
        inputMode={key === "vatRate" ? "decimal" : undefined}
        value={values[key] ?? ""}
        onChange={(event) => set({ [key]: event.target.value })}
      />
    </FormField>
  );

  return (
    <Dialog
      size="xl"
      // Not while saving: the save closes the document itself when it lands.
      onClose={saving ? () => {} : onClose}
      title={titles.goodsReceipt}
      subtitle={
        <>
          {number}
          {date && ` · ${fullDay(date)}`} ·{" "}
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden className={cn("size-2 rounded-full", dot)} />
            {status}
          </span>
        </>
      }
    >
      <form
        noValidate
        aria-label={titles.goodsReceipt}
        className="flex min-h-0 flex-auto flex-col"
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        {/* xl: the preview column holds the 630px paper, its 26px padding and a scrollbar, so it shows 1:1 like the PO's. */}
        <div className="min-h-0 flex-auto overflow-auto lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(440px,0.95fr)] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden xl:grid-cols-[minmax(0,1fr)_minmax(700px,0.95fr)]">
          <div className="flex flex-col gap-5 border-b border-border p-6.5 max-md:p-4 lg:overflow-auto lg:border-r lg:border-b-0">
            <FormGrid className="my-0">
              <FormField label="วันที่เอกสาร">
                <DatePicker
                  title="วันที่เอกสาร"
                  max={today}
                  value={date}
                  onChange={(next) => {
                    setDate(next);
                    setDirty(true);
                  }}
                />
              </FormField>
              {text("ชื่อผู้ขาย", "vendor")}
              <AddressFields
                label="ที่อยู่ผู้ขาย"
                value={values.vendorAddress ?? ""}
                onChange={(next) => set({ vendorAddress: next })}
              />
              {text("โทรผู้ขาย", "vendorPhone")}
              {text("เลขที่ใบสั่งซื้อ", "poNumber")}
              {text("เลขที่ใบสั่งของ", "orderNumber")}
              {text("โทร / Tel.", "phone")}
            </FormGrid>
            <section aria-label="รายการสินค้า" className="flex flex-col gap-3">
              <h3 className="m-0 text-label text-text-secondary">
                รายการสินค้า
              </h3>
              {items.map((item, i) => (
                <div
                  // Lines have no id and are never reordered: the index is their key.
                  key={i}
                  className="flex items-start gap-2 rounded-lg border border-border p-3"
                >
                  <span className="mt-9 w-5 shrink-0 text-body-sm text-text-secondary tabular-nums">
                    {i + 1}
                  </span>
                  <div className="grid min-w-0 flex-1 grid-cols-3 gap-x-3 gap-y-2">
                    <FormField label="รายการ" className="col-span-3">
                      <Input
                        value={item.name}
                        onChange={(event) =>
                          setItem(i, { name: event.target.value })
                        }
                      />
                    </FormField>
                    <FormField label="หน่วยนับ">
                      <Input
                        value={item.unit}
                        onChange={(event) =>
                          setItem(i, { unit: event.target.value })
                        }
                      />
                    </FormField>
                    <FormField label="จำนวน">
                      <Input
                        inputMode="decimal"
                        value={item.qty}
                        onChange={(event) =>
                          setItem(i, { qty: event.target.value })
                        }
                      />
                    </FormField>
                    <FormField label="ราคาต่อหน่วย">
                      <Input
                        inputMode="decimal"
                        value={item.price}
                        onChange={(event) =>
                          setItem(i, { price: event.target.value })
                        }
                      />
                    </FormField>
                  </div>
                  <IconButton
                    tone="danger"
                    label={`ลบรายการที่ ${i + 1}`}
                    icon={<Trash2 size={16} />}
                    className="mt-7"
                    disabled={items.length === 1}
                    onClick={() => setLines(items.filter((_, at) => at !== i))}
                  />
                </div>
              ))}
              <Button
                className="self-start"
                icon={<Plus aria-hidden />}
                onClick={() => setLines([...items, blankItem])}
              >
                เพิ่มรายการ
              </Button>
            </section>
            <FormGrid className="my-0">
              {text("ภาษีมูลค่าเพิ่ม (%)", "vatRate")}
            </FormGrid>
          </div>
          <section
            aria-label="Preview ใบรับสินค้า"
            className="flex flex-col gap-3 bg-bg p-6.5 max-md:p-3 lg:overflow-auto"
          >
            <div>
              <h3 className="m-0 text-label text-text-secondary">Preview</h3>
              <Caption className="block">
                {clean
                  ? "เอกสารตามข้อมูลที่บันทึกแล้ว"
                  : saved
                    ? "ตัวอย่างเปลี่ยนตามข้อมูลที่กรอก เลขที่เอกสารคงเดิมเมื่อบันทึกการแก้ไข"
                    : "ตัวอย่างเปลี่ยนตามข้อมูลที่กรอก พิมพ์ก่อนบันทึกได้ แต่เลขที่เอกสารอาจเปลี่ยนเมื่อบันทึก"}
              </Caption>
            </div>
            <style>{RECEIPT_CSS}</style>
            <div
              ref={frame}
              className="shrink-0 overflow-hidden"
              style={{
                height: (pages * (A4.height + A4.gap) - A4.gap) * scale,
              }}
            >
              <div
                className="mx-auto origin-top-left"
                style={{ width: A4.width, transform: `scale(${scale})` }}
                // Escaped by receiptPaperHtml: the same markup the print popup writes.
                dangerouslySetInnerHTML={{
                  __html: receiptPaperHtml({
                    receipt,
                    logo,
                  }),
                }}
              />
            </div>
          </section>
        </div>
        <FormFooter error={error}>
          {saved && (
            <Button
              tone="danger"
              variant="link"
              className="mr-auto min-h-11 px-2"
              disabled={saving}
              onClick={() => {
                // The composer's confirm asks first; its toast offers 「เลิกทำ」.
                remove(saved);
                onClose();
              }}
            >
              ลบ
            </Button>
          )}
          <Button
            tone="danger"
            variant="link"
            className="min-h-11 px-2"
            disabled={saving}
            onClick={onClose}
          >
            {clean ? "ปิด" : "ยกเลิก"}
          </Button>
          <DocumentPrintButton
            size="md"
            title={titles.goodsReceipt}
            number={number}
            rows={rows}
            receipt={receipt}
            draft={!clean}
            label="พิมพ์ / ดาวน์โหลด PDF"
          />
          <SaveButton saving={saving} disabled={clean} />
        </FormFooter>
      </form>
    </Dialog>
  );
}
