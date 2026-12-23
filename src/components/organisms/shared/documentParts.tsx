"use client";

// What the document dialogs (PO, ใบรับสินค้า, ใบเสนอราคา) share: the dialog with its form on
// the left and its paper on the right, the number and date, the save, and the receipt lines.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/atoms/Button";
import { DatePicker } from "@/components/atoms/DatePicker";
import { IconButton } from "@/components/atoms/IconButton";
import { Input } from "@/components/atoms/Input";
import { Dialog } from "@/components/molecules/Dialog";
import { RECEIPT_LINES_PER_PAGE } from "@/components/molecules/DocumentPrintButton";
import { FormField } from "@/components/molecules/FormField";
import { fullDay } from "@/components/organisms/shared/formParts";
import { RECEIPT_CSS } from "@/components/organisms/shared/printDocumentCss";
import { RememberedField } from "@/components/organisms/shared/RememberedField";
import { useSaveMutation } from "@/components/organisms/shared/useSaveMutation";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { latestDatabase } from "@/lib/persistence";
import {
  fillRemembered,
  mutate,
  receiptLines,
  titles,
  type Actor,
  type Entry,
  type NoteKind,
  type ReceiptLine,
  type Remembered,
  type Values,
} from "@/lib/store";

/** The paper in CSS px (A4, 210 × 297mm at 96 per inch, / 1.26: the PO's units) and the gap
 *  between pages, as RECEIPT_CSS lays them. */
const A4 = {
  width: (210 * 96) / 25.4 / 1.26,
  height: (297 * 96) / 25.4 / 1.26,
  gap: 24,
};

/** How many A4 pages `lines` lines take. */
export const paperPages = (lines: number) =>
  Math.max(1, Math.ceil(lines / RECEIPT_LINES_PER_PAGE));

/** The save of a document: a new note of `kind` on `date`, or with `saved` an edit of it that
 *  re-dates it (its lot stays). Reads `latestDatabase()`, so `run` may rebuild it. */
export const documentChange =
  (
    by: Actor,
    kind: NoteKind,
    saved: Entry | undefined,
    input: Values,
    date: string,
    today: string,
  ) =>
  () =>
    saved
      ? mutate(
          latestDatabase(),
          by,
          "entryEdit",
          {
            targetId: saved.id,
            values: JSON.stringify(input),
            toDate: date,
            toLotId: saved.lotId,
          },
          "",
          today,
        )
      : mutate(latestDatabase(), by, kind, input, "", date);

/**
 * A document dialog: the form on the left, the paper it makes on the right (stacked below lg),
 * updated as the user types, the footer under both. `extra` sits in the dialog after the form
 * (a confirm). Not closed while saving: the save closes it itself when it lands.
 */
export function DocumentDialog({
  title,
  number,
  date,
  saving,
  onClose,
  onSubmit,
  previewLabel,
  pages,
  html,
  footer,
  extra,
  children,
}: {
  title: string;
  number: string;
  date: string;
  saving: boolean;
  onClose: () => void;
  onSubmit: () => void;
  /** The preview's accessible name. */
  previewLabel: string;
  pages: number;
  /** The paper's markup, escaped by its maker: the same the print popup writes. */
  html: string;
  footer: ReactNode;
  extra?: ReactNode;
  /** The form's sections. */
  children: ReactNode;
}) {
  // The paper shows 1:1 and scales down only to fit a narrower column.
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
  return (
    <Dialog
      size="xl"
      onClose={saving ? () => {} : onClose}
      title={title}
      subtitle={
        <>
          {number}
          {date && ` · ${fullDay(date)}`}
        </>
      }
    >
      <form
        noValidate
        aria-label={title}
        className="flex min-h-0 flex-auto flex-col"
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
      >
        {/* Below lg the form and its paper stack in one scroll area: two nested scrollers
            in a fixed-height grid each shrink to a sliver on a phone. xl: the preview column
            holds the 630px paper, its 26px padding and a scrollbar, so it shows 1:1. */}
        <div className="min-h-0 flex-auto overflow-auto lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(440px,0.95fr)] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden xl:grid-cols-[minmax(0,1fr)_minmax(700px,0.95fr)]">
          <div className="flex flex-col gap-5 border-b border-border p-6.5 max-md:p-4 lg:overflow-auto lg:border-r lg:border-b-0">
            {children}
          </div>
          <section
            aria-label={previewLabel}
            className="flex flex-col gap-3 bg-bg p-6.5 max-md:p-3 lg:overflow-auto"
          >
            <h3 className="m-0 text-label text-text-secondary">Preview</h3>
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
                dangerouslySetInnerHTML={{ __html: html }}
              />
            </div>
          </section>
        </div>
        {footer}
      </form>
      {extra}
    </Dialog>
  );
}

/** 「เลขที่」 (the web's, read only) and 「วันที่」, the head of every document's form. */
export function NumberDateFields({
  number,
  date,
  today,
  onDate,
}: {
  number: string;
  date: string;
  today: string;
  onDate: (date: string) => void;
}) {
  return (
    <>
      <FormField label="เลขที่">
        <Input readOnly value={number} />
      </FormField>
      <FormField label="วันที่">
        <DatePicker title="วันที่" max={today} value={date} onChange={onDate} />
      </FormField>
    </>
  );
}

const blankItem: ReceiptLine = { name: "", unit: "", qty: "", price: "" };

/** The state and save of a ใบรับสินค้า or a ใบเสนอราคา: its values, its lines (one blank to
 *  start), its date, and whether anything changed since it opened. `start` is a new one's
 *  values. 「บันทึก」 saves through `mutate`, toasts and closes. */
export function useReceiptForm(
  ws: Workspace,
  kind: "goodsReceipt" | "quotation",
  saved: Entry | undefined,
  start: () => Values,
  onClose: () => void,
) {
  const { account, today } = ws;
  const [values, setValues] = useState<Values>(start);
  const [items, setItems] = useState<ReceiptLine[]>(() => {
    const lines = receiptLines(saved?.values.items);
    return lines.length ? lines : [blankItem];
  });
  const [date, setDate] = useState(saved?.date ?? today);
  // Changed since it opened on a saved one (or since it opened at all).
  const [dirty, setDirty] = useState(false);
  const { error, setError, run, saving } = useSaveMutation("บันทึกไม่สำเร็จ");
  const set = (change: Values) => {
    setValues((last) =>
      Object.entries(change).reduce(
        (next, [key, value]) =>
          fillRemembered(ws.db, kind, next, key, value, !!saved),
        last,
      ),
    );
    setDirty(true);
    setError("");
  };
  const setLines = (next: ReceiptLine[]) => {
    setItems(next);
    setDirty(true);
    setError("");
  };
  const save = async () => {
    setError("");
    const input = { ...values, items: JSON.stringify(items) };
    const next = await run(
      documentChange(account, kind, saved, input, date, today),
    );
    if (!next) return;
    ws.setToast(`${saved ? "แก้แล้ว" : "จดแล้ว"}: ${titles[kind]}`);
    onClose();
  };
  /** A one-line text field of `values`; with `group`, a name remembered. */
  const text = (
    label: string,
    key: string,
    wide?: boolean,
    group?: Remembered,
  ) => (
    <FormField label={label} wide={wide}>
      {group ? (
        <RememberedField
          ws={ws}
          group={group}
          value={values[key] ?? ""}
          onChange={(next) => set({ [key]: next })}
        />
      ) : (
        <Input
          inputMode={key === "vatRate" ? "decimal" : undefined}
          value={values[key] ?? ""}
          onChange={(event) => set({ [key]: event.target.value })}
        />
      )}
    </FormField>
  );
  return {
    values,
    set,
    items,
    setLines,
    date,
    setDate: (next: string) => {
      setDate(next);
      setDirty(true);
    },
    clean: !!saved && !dirty,
    error,
    saving,
    save,
    text,
  };
}

/** 「รายการสินค้า」 of a ใบรับสินค้า or a ใบเสนอราคา: one card per line (รายการ, `detail`'s
 *  รายละเอียด, หน่วยนับ, จำนวน, ราคาต่อหน่วย), its delete, and 「เพิ่มรายการ」. */
export function ReceiptItems({
  items,
  onChange,
  detail,
}: {
  items: ReceiptLine[];
  onChange: (next: ReceiptLine[]) => void;
  /** Each line has a รายละเอียด too (a ใบเสนอราคา's). */
  detail?: boolean;
}) {
  const setItem = (at: number, change: Partial<ReceiptLine>) =>
    onChange(
      items.map((item, i) => (i === at ? { ...item, ...change } : item)),
    );
  return (
    <section
      aria-label="รายการสินค้า"
      className="flex flex-col gap-3 border-t border-border pt-5"
    >
      <h3 className="m-0 text-h3">รายการสินค้า</h3>
      {items.map((item, i) => (
        <div
          // Lines have no id and are never reordered: the index is their key.
          key={i}
          className="flex items-start gap-2 rounded-lg border border-border p-3"
        >
          <span className="mt-9 w-5 shrink-0 text-body-sm text-text-secondary tabular-nums">
            {i + 1}
          </span>
          <div className="grid min-w-0 flex-1 grid-cols-2 items-end gap-x-3 gap-y-2 sm:grid-cols-3">
            <FormField label="รายการ" className="col-span-2 sm:col-span-3">
              <Input
                value={item.name}
                onChange={(event) => setItem(i, { name: event.target.value })}
              />
            </FormField>
            {detail && (
              <FormField
                label="รายละเอียด"
                className="col-span-2 sm:col-span-3"
              >
                <Input
                  placeholder="เช่น (ราคาต่อกิโลกรัม)"
                  value={item.detail ?? ""}
                  onChange={(event) =>
                    setItem(i, { detail: event.target.value })
                  }
                />
              </FormField>
            )}
            <FormField label="หน่วยนับ" className="max-sm:col-span-2">
              <Input
                value={item.unit}
                onChange={(event) => setItem(i, { unit: event.target.value })}
              />
            </FormField>
            <FormField label="จำนวน">
              <Input
                inputMode="decimal"
                value={item.qty}
                onChange={(event) => setItem(i, { qty: event.target.value })}
              />
            </FormField>
            <FormField label="ราคาต่อหน่วย">
              <Input
                inputMode="decimal"
                value={item.price}
                onChange={(event) => setItem(i, { price: event.target.value })}
              />
            </FormField>
          </div>
          <IconButton
            tone="danger"
            label={`ลบรายการที่ ${i + 1}`}
            icon={<Trash2 size={16} />}
            className="mt-7"
            disabled={items.length === 1}
            onClick={() => onChange(items.filter((_, at) => at !== i))}
          />
        </div>
      ))}
      <Button
        className="self-start"
        icon={<Plus aria-hidden />}
        onClick={() => onChange([...items, blankItem])}
      >
        เพิ่มรายการ
      </Button>
    </section>
  );
}
