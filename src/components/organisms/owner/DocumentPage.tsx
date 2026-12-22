"use client";

import { Printer } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/atoms/Button";
import { controlVariants } from "@/components/atoms/Input";
import { Panel } from "@/components/atoms/Panel";
import {
  DocumentPrintButton,
  RECEIPT_LINES_PER_PAGE,
  poPaperHtml,
} from "@/components/molecules/DocumentPrintButton";
import { EmptyState } from "@/components/molecules/EmptyState";
import { FormError } from "@/components/molecules/FormError";
import { SegmentedChoice } from "@/components/molecules/SegmentedChoice";
import {
  DocumentPaper,
  blankLine,
  type PaperKind,
  type Signature,
} from "@/components/organisms/owner/DocumentPaper";
import {
  company,
  packingListRows,
  paperLinesKey,
  purchaseOrderRows,
  smokeOrderPrintRows,
  transportDocumentRows,
  transportDocumentTitle,
} from "@/components/organisms/shared/documentRows";
import { RECEIPT_CSS } from "@/components/organisms/shared/printDocumentCss";
import { useEntryActions } from "@/components/organisms/shared/useEntryActions";
import { useSaveMutation } from "@/components/organisms/shared/useSaveMutation";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { useLogoSrc } from "@/lib/attachment-store";
import { taxInvoiceTitles, vatModes } from "@/lib/forms";
import { latestDatabase } from "@/lib/persistence";
import {
  entries,
  kindsFor,
  mutate,
  nextNumberPreview,
  receiptLines,
  titles,
  visibleNotes,
  type Database,
  type Entry,
  type Lot,
  type ReceiptLine,
  type Values,
} from "@/lib/store";
import { cn } from "@/lib/utils";

/** The documents edited on their paper (2026-12-16), listed and created on the Lots page. */
export const groupLabel: Record<PaperKind, string> = {
  quotation: "ใบเสนอราคา",
  taxInvoice: "ใบกำกับภาษี / ใบเสร็จ",
  goodsReceipt: "ใบรับสินค้า",
};
export const paperKinds: PaperKind[] = [
  "quotation",
  "taxInvoice",
  "goodsReceipt",
];
/** Each kind's number key, as `mutate` issues it. */
export const numberKey: Record<PaperKind, string> = {
  quotation: "quotationNumber",
  taxInvoice: "taxInvoiceNumber",
  goodsReceipt: "receiptNumber",
};

/** The signature picture on this device (2026-12-16): localStorage only, never the database. */
const signatureKey = "nn-stock:document-signature";
function useSignature() {
  const [signature, setState] = useState<Signature>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(signatureKey) ?? "{}");
      return {
        image: typeof saved.image === "string" ? saved.image : "",
        height: Number(saved.height) || 56,
      };
    } catch {
      return { image: "", height: 56 };
    }
  });
  const [error, setError] = useState("");
  const setSignature = (next: Signature) => {
    setState(next);
    try {
      localStorage.setItem(signatureKey, JSON.stringify(next));
      setError("");
    } catch {
      // Over this browser's storage quota: it shows for this visit only, and says so.
      setError("รูปใหญ่เกินไป บันทึกในเครื่องไม่ได้");
    }
  };
  return [signature, setSignature, error] as const;
}

/** What a new document of `kind` starts with: our company from Settings (a ใบรับสินค้า: as its
 *  seller), VAT 7% added on top, and the signature shown on a ใบเสนอราคา only. */
const startValues = (db: Database, kind: PaperKind): Values =>
  kind === "goodsReceipt"
    ? {
        vendor: db.config.companyName ?? "",
        vendorAddress: db.config.companyAddress ?? "",
        vendorPhone: db.config.companyPhone ?? "",
        vatRate: "7",
        vatMode: "exclude",
      }
    : {
        company: db.config.companyName ?? "",
        companyAddress: db.config.companyAddress ?? "",
        companyContact: db.config.companyPhone ?? "",
        companyTaxId: db.config.taxId ?? "",
        vatRate: "7",
        vatMode: "exclude",
        showSignature: kind === "quotation" ? "1" : "0",
        ...(kind === "taxInvoice" && { title: taxInvoiceTitles[2] }),
      };

/** A saved document's values as the paper reads them: one saved before the VAT mode adds VAT
 *  on top; a ใบรับสินค้า saved before the rate has `vat` "1" for 7%; a ใบเสนอราคา saved before
 *  the toggle shows its signature. */
const openValues = (saved: Entry): Values => ({
  ...saved.values,
  vatMode: saved.values.vatMode || "exclude",
  vatRate: saved.values.vatRate ?? (saved.values.vat === "1" ? "7" : "0"),
  ...(saved.kind === "quotation" &&
    !saved.values.showSignature && { showSignature: "1" }),
});

/** Print the paper alone: every element beside the paper's ancestors is hidden, and the
 *  ancestors lose their own layout, so the paper starts at the top of the sheet. */
export const PRINT_CSS = `@media print{@page{size:A4;margin:10mm}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}:has(>.doc-paper,* .doc-paper)>:not(.doc-paper):not(:has(.doc-paper)){display:none!important}:has(.doc-paper){display:block!important;position:static!important;margin:0!important;padding:0!important;border:0!important;box-shadow:none!important;background:#fff!important;min-height:0!important;height:auto!important;width:auto!important;max-width:none!important;overflow:visible!important;transform:none!important;animation:none!important}.doc-paper{width:100%!important;min-height:0!important;margin:0!important;padding:5mm 8mm!important;border:0!important;box-shadow:none!important}}`;

/** A card of the list: its number over a grey line; pressed while it is open. */
export const Card = ({
  pressed,
  title,
  line,
  onClick,
  className,
}: {
  pressed?: boolean | null;
  title: string;
  line: string;
  onClick: () => void;
  className?: string;
}) => (
  <button
    type="button"
    aria-pressed={!!pressed}
    onClick={onClick}
    className={cn(
      "group flex min-h-11 shrink-0 cursor-pointer flex-col rounded-md border-l-3 border-l-border-strong py-2 pr-2 pl-2.25 text-left outline-focus-ring focus-visible:outline-2 aria-pressed:border-l-accent aria-pressed:bg-accent-subtle",
      className,
    )}
  >
    <strong className="font-semibold whitespace-nowrap transition-colors duration-(--motion-fast) ease-(--ease-standard) group-hover:text-accent">
      {title}
    </strong>
    <span className="text-caption text-text-secondary">{line}</span>
  </button>
);

/** One ใบเสนอราคา, ใบกำกับภาษี / ใบเสร็จ or ใบรับสินค้า: the toolbar over its paper. Saving goes
 *  through `mutate` (a new one gets its number, an edit keeps it) and keeps it open as saved. */
export function DocumentEditor({
  ws,
  kind: opened,
  entryId,
  onKind,
  onSaved,
}: {
  ws: Workspace;
  kind: PaperKind;
  entryId: string;
  /** A new document switched to another kind. */
  onKind: (kind: PaperKind) => void;
  onSaved: (id: string) => void;
}) {
  const { db, account, today } = ws;
  const saved = entryId
    ? visibleNotes(db, account).find((e) => e.id === entryId)
    : undefined;
  const kind = opened;
  const [values, setValues] = useState<Values>(() =>
    saved ? openValues(saved) : startValues(db, kind),
  );
  const [items, setItemsState] = useState<ReceiptLine[]>(() => {
    const lines = receiptLines(saved?.values.items);
    return lines.length ? lines : [blankLine];
  });
  const [date, setDateState] = useState(saved?.date ?? today);
  const [dirty, setDirty] = useState(false);
  const [signature, setSignature, signatureError] = useSignature();
  const { error, setError, run, saving } = useSaveMutation("บันทึกไม่สำเร็จ");
  const { remove } = useEntryActions(ws);
  const rows = company(db);
  const logo = useLogoSrc(rows.find(([key]) => key === "โลโก้")?.[1]);
  const changed = () => {
    setDirty(true);
    setError("");
  };
  const set = (change: Values) => {
    setValues((last) => ({ ...last, ...change }));
    changed();
  };
  const number =
    saved?.values[numberKey[kind]] || nextNumberPreview(db, kind, date) || "—";
  const mode = values.vatMode || "exclude";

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
        : mutate(latestDatabase(), account, kind, input, "", date),
    );
    if (!next) return;
    ws.setToast(`${saved ? "แก้แล้ว" : "จดแล้ว"}: ${titles[kind]}`);
    onSaved(saved?.id ?? next.entries.at(-1)!.id);
  };

  return (
    <section aria-label={titles[kind]} className="flex min-w-0 flex-col gap-3">
      <Panel className="flex flex-col gap-3 print:hidden">
        <div className="flex flex-wrap items-center gap-2.5">
          {!saved && (
            <SegmentedChoice
              label="ชนิดเอกสาร"
              value={kind}
              onChange={(next) => {
                // Keeps what was typed; a new kind's own start fills what it lacks.
                const start = startValues(db, next);
                setValues((last) => ({
                  ...start,
                  ...last,
                  showSignature: start.showSignature ?? "",
                  ...(next === "taxInvoice" && {
                    title: last.title || start.title,
                  }),
                }));
                onKind(next);
              }}
              options={paperKinds
                .filter((k) => kindsFor(account).includes(k))
                .map((k) => ({ value: k, label: groupLabel[k] }))}
            />
          )}
          {kind === "taxInvoice" && (
            <select
              aria-label="หัวเอกสาร"
              className={cn(
                controlVariants({ variant: "filter" }),
                "max-w-full",
              )}
              value={values.title ?? taxInvoiceTitles[2]}
              onChange={(event) => set({ title: event.target.value })}
            >
              {taxInvoiceTitles.map((title) => (
                <option key={title} value={title}>
                  {title}
                </option>
              ))}
            </select>
          )}
          <SegmentedChoice
            label="รูปแบบ VAT"
            value={mode as keyof typeof vatModes}
            onChange={(next) => set({ vatMode: next })}
            options={Object.entries(vatModes).map(([value, label]) => ({
              value: value as keyof typeof vatModes,
              label,
            }))}
          />
          <label
            className={cn(
              "flex items-center gap-1.5 text-body-sm font-medium",
              mode === "none" && "pointer-events-none opacity-40",
            )}
          >
            VAT
            <input
              inputMode="decimal"
              aria-label="อัตรา VAT (%)"
              className={cn(
                controlVariants({ variant: "filter" }),
                "w-16 min-w-0 text-center",
              )}
              value={values.vatRate ?? ""}
              onChange={(event) => set({ vatRate: event.target.value })}
            />
            %
          </label>
          {kind !== "goodsReceipt" && (
            <label className="flex min-h-11 cursor-pointer items-center gap-1.5 text-body-sm select-none">
              <input
                type="checkbox"
                className="size-4 accent-(--color-accent)"
                checked={values.showSignature !== "0"}
                onChange={(event) =>
                  set({ showSignature: event.target.checked ? "1" : "0" })
                }
              />
              แสดงลายเซ็น
            </label>
          )}
          <div className="ml-auto flex flex-wrap gap-2">
            {saved && (
              <Button
                tone="danger"
                variant="link"
                className="min-h-11 px-3"
                disabled={saving}
                // The composer's confirm asks first; its toast offers 「เลิกทำ」.
                onClick={() => remove(saved)}
              >
                ลบ
              </Button>
            )}
            <Button
              icon={<Printer aria-hidden />}
              onClick={() => window.print()}
            >
              พิมพ์ / Save PDF
            </Button>
            <Button
              variant="primary"
              disabled={saving || (!!saved && !dirty)}
              onClick={save}
            >
              {saving ? "กำลังบันทึก…" : "บันทึก"}
            </Button>
          </div>
        </div>
        {!saved && (
          <p className="m-0 text-caption text-text-secondary">
            เลขที่ {number} เป็นเลขถัดไป อาจเปลี่ยนถ้ามีเอกสารอื่นบันทึกก่อน
          </p>
        )}
        <FormError error={error} />
      </Panel>
      <div className="[scrollbar-gutter:stable] overflow-x-auto rounded-md bg-surface-sunken p-4 max-md:p-2 print:overflow-visible print:bg-white print:p-0">
        <DocumentPaper
          kind={kind}
          number={number}
          date={date}
          today={today}
          onDate={(next) => {
            setDateState(next);
            changed();
          }}
          values={values}
          set={set}
          items={items}
          setItems={(next) => {
            setItemsState(next);
            changed();
          }}
          company={{
            name: db.config.companyName ?? "",
            address: db.config.companyAddress ?? "",
            contact: db.config.companyPhone ?? "",
            taxId: db.config.taxId ?? "",
          }}
          logo={logo}
          signature={signature}
          setSignature={setSignature}
          signatureError={signatureError}
        />
      </div>
    </section>
  );
}

/** The A4 paper in CSS px as RECEIPT_CSS lays it (210 × 297mm at 96 per inch, / 1.26). */
const A4 = {
  width: (210 * 96) / 25.4 / 1.26,
  height: (297 * 96) / 25.4 / 1.26,
  gap: 24,
};

/** A PO's papers, read only (2026-12-16): the PO เนื้อ or PO รมควัน paper as Lots printed it,
 *  and a print button for it and each Packing List and ใบขนส่ง of a PO รมควัน. Lots shows it
 *  under a PO's 「เอกสาร」 tab. */
export function PoPapers({ ws, lot }: { ws: Workspace; lot: Lot }) {
  const { db } = ws;
  const order = entries(db, lot.kind ? "smokeOrder" : "purchase", lot.id).at(
    -1,
  );
  const title = lot.kind ? "Smoke Service Purchase Order" : "Purchase Order";
  const rows = order
    ? lot.kind
      ? smokeOrderPrintRows(db, lot, order)
      : purchaseOrderRows(db, order)
    : [];
  const logo = useLogoSrc(rows.find(([key]) => key === "โลโก้")?.[1]);
  const shown = !!order;
  // The paper 1:1, as Lots' preview, scaled down only to fit a narrower column. The frame is
  // there only while the PO has its order note: watched again once it is.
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
  }, [shown]);
  let lines = 1;
  try {
    lines = JSON.parse(
      rows.find(([key]) => key === paperLinesKey)?.[1] ?? "[]",
    ).length;
  } catch {}
  const pages = Math.max(1, Math.ceil(lines / RECEIPT_LINES_PER_PAGE));
  const of = (kind: Parameters<typeof entries>[1]) => entries(db, kind, lot.id);
  // A PO รมควัน's Packing Lists and ใบขนส่ง print even when its order note is gone.
  const packing = lot.kind ? of("packingList") : [];
  const transport = lot.kind ? [...of("dispatch"), ...of("return")] : [];
  return (
    <Panel
      flush
      aria-label={lot.poId}
      className="flex flex-col gap-3 p-5 max-md:p-3"
    >
      <strong className="text-body font-semibold">
        {lot.poId} · {lot.kind ? "PO รมควัน" : "PO เนื้อ"}
      </strong>
      {(order || packing.length > 0 || transport.length > 0) && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-caption text-text-secondary">พิมพ์</span>
          {order && (
            <DocumentPrintButton
              label={`${lot.kind ? "PO รมควัน" : "PO เนื้อ"} ${lot.poId}`}
              title={title}
              number={lot.poId}
              rows={rows}
            />
          )}
          {packing.map((e) => (
            <DocumentPrintButton
              key={e.id}
              label="Packing List"
              title="Packing List"
              number={lot.poId}
              rows={packingListRows(db, lot, e)}
            />
          ))}
          {transport.map((e) => (
            <DocumentPrintButton
              key={e.id}
              label={`${e.kind === "dispatch" ? "ใบขนส่งขาไป" : "ใบขนส่งขากลับ"} ${e.values.transferNumber ?? ""}`}
              title={transportDocumentTitle[e.kind as "dispatch" | "return"]}
              number={e.values.transferNumber || lot.poId}
              rows={transportDocumentRows(db, lot, e)}
            />
          ))}
        </div>
      )}
      {order ? (
        <>
          <style>{RECEIPT_CSS}</style>
          <div
            ref={frame}
            className="shrink-0 overflow-hidden"
            style={{ height: (pages * (A4.height + A4.gap) - A4.gap) * scale }}
          >
            <div
              className="mx-auto origin-top-left"
              style={{ width: A4.width, transform: `scale(${scale})` }}
              // Escaped by poPaperHtml: the same markup the print popup writes.
              dangerouslySetInnerHTML={{
                __html: poPaperHtml({ title, number: lot.poId, rows, logo }),
              }}
            />
          </div>
        </>
      ) : (
        <EmptyState compact text="PO นี้ไม่มีข้อมูลแล้ว" />
      )}
    </Panel>
  );
}
