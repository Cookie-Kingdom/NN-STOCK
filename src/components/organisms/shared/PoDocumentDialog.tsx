"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/atoms/Button";
import { DatePicker } from "@/components/atoms/DatePicker";
import { Input } from "@/components/atoms/Input";
import { Caption } from "@/components/atoms/Text";
import { Dialog } from "@/components/molecules/Dialog";
import {
  DocumentPrintButton,
  poPaperHtml,
} from "@/components/molecules/DocumentPrintButton";
import { FormField } from "@/components/molecules/FormField";
import { EntryFieldControl } from "@/components/organisms/shared/EntryFieldControl";
import {
  FieldSections,
  FiguresPanel,
  LockedValue,
  lockedFields,
  FormFooter,
  SaveButton,
  fullDay,
} from "@/components/organisms/shared/formParts";
import {
  purchaseOrderRows,
  smokeOrderPrintRows,
} from "@/components/organisms/shared/documentRows";
import { balanceBaht } from "@/components/organisms/owner/MoneySummary";
import { cn } from "@/lib/utils";
import { RECEIPT_CSS } from "@/components/organisms/shared/printDocumentCss";
import { useSaveMutation } from "@/components/organisms/shared/useSaveMutation";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { useLogoSrc } from "@/lib/attachment-store";
import { defaults, fields } from "@/lib/forms";
import { latestDatabase } from "@/lib/persistence";
import {
  mutate,
  meatItem,
  nextNumberPreview,
  smokeServiceRate,
  titles,
  visibleNotes,
  type Values,
} from "@/lib/store";

const documentTitle = {
  purchase: "Purchase Order",
  smokeOrder: "Smoke Service Purchase Order",
};

/** The A4 paper in CSS px, as RECEIPT_CSS lays it (210 × 297mm at 96 per inch, / 1.26). */
const A4 = {
  width: (210 * 96) / 25.4 / 1.26,
  height: (297 * 96) / 25.4 / 1.26,
};

/**
 * A PO เนื้อ or a PO รมควัน as a document: the sectioned form on the left, the PO paper it
 * makes on the right (stacked below lg), updated as the user types. 「พิมพ์ / ดาวน์โหลด PDF」
 * works before saving (the next number); 「บันทึก」 saves through `mutate`
 * like the composer and closes the dialog. With `entryId` it opens that saved note (view,
 * edit, reprint) and the paper carries the real number. The form opens with 「ข้อมูลเอกสาร」:
 * the number (read only) and the date. No status in the subtitle and no 「ยกเลิก」: the dialog's X
 * closes it (2026-12-11). Mount to open, unmount to close.
 */
export function PoDocumentDialog({
  ws,
  kind,
  entryId,
  values: preset,
  date: presetDate,
  locked,
  onClose,
}: {
  ws: Workspace;
  kind: "purchase" | "smokeOrder";
  /** A saved `purchase` / `smokeOrder` note to open. */
  entryId?: string;
  /** Starting values of a new draft (over the kind's defaults). */
  values?: Values;
  /** Starting date of a new draft; today when not given. */
  date?: string;
  /** A saved PO opened as a ledger row's details: read only, with 「เปิด PO」 to its lot. */
  locked?: boolean;
  onClose: () => void;
}) {
  const { db, account, today } = ws;
  const saved = entryId
    ? visibleNotes(db, account).find((e) => e.id === entryId)
    : undefined;
  const [values, setValues] = useState<Values>(() =>
    saved ? { ...saved.values } : { ...defaults(kind, db.config), ...preset },
  );
  const [date, setDate] = useState(saved?.date ?? presetDate ?? today);
  // Changed since the last save (or since it opened on a saved note).
  const [dirty, setDirty] = useState(false);
  const legacyOutput =
    kind === "smokeOrder" && saved && !saved.values.outputMeatType
      ? saved.values.meatType || meatItem
      : "";
  const [outputTouched, setOutputTouched] = useState(false);
  const { error, setError, run, saving } = useSaveMutation("บันทึกไม่สำเร็จ");
  // A price per kg past 1,000 baht is most likely a slip of the keyboard: asked once more.
  const price = Number(values[kind === "purchase" ? "price" : "serviceRate"]);
  const [checking, setChecking] = useState(false);
  const checkId = useId();
  // The paper shows 1:1, as a ใบรับสินค้า's, scaled down only to fit a narrower column.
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

  // The saved note's values keep its own choices (a removed supplier or kind of meat) offered.
  const shown = fields(kind, db, account, undefined, saved?.values).filter(
    (f) => !f.when || f.when(values),
  );
  const set = (key: string, value: string) => {
    if (key === "outputMeatType") setOutputTouched(true);
    setValues((last) => {
      const next = { ...last, [key]: value };
      if (key === "outputMeatType" && value === legacyOutput)
        delete next.outputMeatType;
      return next;
    });
    setDirty(true);
    setError("");
  };

  // What the paper shows: the saved note as it is, else the values typed so far, numbered
  // as the save would number them.
  const clean = saved && !dirty;
  const lot = saved && db.lots.find((l) => l.id === saved.lotId);
  const number =
    // A PO รมควัน's number may be renamed (`lotEdit`) after its `orderNumber` was saved.
    (lot ? lot.poId : saved?.values.orderNumber) ||
    nextNumberPreview(db, kind, date) ||
    "—";
  const kg = Number(values.rawKg) || 0;
  const rate =
    values.serviceRate || (kg ? String(smokeServiceRate(db.config, kg)) : "");
  const note = clean
    ? saved
    : {
        date,
        values:
          kind === "purchase"
            ? values
            : {
                ...values,
                serviceRate: rate,
                estimatedCost: kg && rate ? String(kg * Number(rate)) : "",
                orderNumber: number,
              },
      };
  const rows =
    kind === "purchase"
      ? purchaseOrderRows(db, note)
      : smokeOrderPrintRows(db, lot || undefined, note);
  const logo = useLogoSrc(rows.find(([key]) => key === "โลโก้")?.[1]);
  const title = documentTitle[kind];
  const row = (label: string) =>
    rows.find(([key]) => key === label)?.[1] || "—";
  // A price or a total is neither in nor out: blue once there is one.
  const money = (value: string) =>
    value === "—" ? {} : { tone: "accent" as const };
  const core = shown.filter((f) => f.core);

  const save = async () => {
    setError("");
    const next = await run(() =>
      saved
        ? mutate(
            latestDatabase(),
            account,
            "entryEdit",
            {
              targetId: saved.id,
              values: JSON.stringify(values),
              toDate: date,
              toLotId: saved.lotId,
            },
            "",
            today,
          )
        : mutate(latestDatabase(), account, kind, values, "", date),
    );
    if (!next) return;
    ws.setToast(`${saved ? "แก้แล้ว" : "จดแล้ว"}: ${titles[kind]}`);
    onClose();
  };

  return (
    <Dialog
      size="xl"
      // Not while saving: the save closes the document itself when it lands.
      onClose={saving ? () => {} : onClose}
      title={titles[kind]}
      subtitle={
        <>
          {number}
          {date && ` · ${fullDay(date)}`}
        </>
      }
    >
      <form
        noValidate
        aria-label={titles[kind]}
        className="flex min-h-0 flex-auto flex-col"
        onSubmit={(event) => {
          event.preventDefault();
          if (price > 1000) setChecking(true);
          else save();
        }}
      >
        {/* Below lg the form and its paper stack in one scroll area: two nested scrollers
            in a fixed-height grid each shrink to a sliver on a phone. */}
        <div className="min-h-0 flex-auto scroll-area overflow-auto lg:grid lg:[scrollbar-gutter:auto] lg:grid-cols-[minmax(0,1fr)_minmax(440px,0.95fr)] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden xl:grid-cols-[minmax(0,1fr)_minmax(700px,0.95fr)]">
          <fieldset
            disabled={locked}
            className={cn(
              "m-0 flex min-w-0 flex-col gap-4 border-0 border-b border-border p-6.5 max-md:p-4 lg:scroll-area lg:overflow-auto lg:border-r lg:border-b-0",
              locked && lockedFields,
            )}
          >
            <FieldSections
              narrow
              shown={shown}
              whenTitle="ข้อมูลเอกสาร"
              when={
                <>
                  <FormField label="เลขที่">
                    <Input readOnly value={number} />
                  </FormField>
                  <FormField label="วันที่">
                    {locked ? (
                      <LockedValue>{fullDay(date)}</LockedValue>
                    ) : (
                      <DatePicker
                        title="วันที่"
                        max={today}
                        value={date}
                        onChange={(next) => {
                          setDate(next);
                          setDirty(true);
                        }}
                      />
                    )}
                  </FormField>
                </>
              }
              render={(f, first) => (
                <EntryFieldControl
                  key={f.key}
                  field={f}
                  locked={locked}
                  autoFocus={first && !saved}
                  values={
                    legacyOutput && !outputTouched
                      ? { ...values, outputMeatType: legacyOutput }
                      : values
                  }
                  set={set}
                  onFile={() => {}}
                  onFileError={setError}
                />
              )}
            />
            <FiguresPanel
              className="rounded-lg border border-border p-4"
              figures={{
                rows: [
                  { label: "จำนวน", value: row("จำนวน") },
                  {
                    label: "ราคา / กก.",
                    value: row("ราคา / กก."),
                    ...money(row("ราคา / กก.")),
                  },
                  {
                    label: "ยอดรวมก่อน VAT",
                    value: row("ยอดรวมก่อน VAT"),
                    rule: true,
                    ...money(row("ยอดรวมก่อน VAT")),
                  },
                ],
                note:
                  kind === "smokeOrder" && !values.serviceRate && rate
                    ? "ค่ารมต่อ กก. คิดตามขั้นน้ำหนักในหน้าตั้งค่า"
                    : "",
              }}
            />
          </fieldset>
          <section
            aria-label="Preview เอกสาร PO"
            className="flex flex-col gap-3 bg-bg p-6.5 max-md:p-3 lg:scroll-area lg:overflow-auto"
          >
            <div>
              <h3 className="m-0 text-label text-text-secondary">Preview</h3>
              <Caption className="block">
                {clean
                  ? "เอกสารตามข้อมูลที่บันทึกแล้ว"
                  : "ตัวอย่างเปลี่ยนตามข้อมูลที่กรอก พิมพ์ก่อนบันทึกได้ แต่เลขที่เอกสารอาจเปลี่ยนเมื่อบันทึก"}
              </Caption>
            </div>
            <style>{RECEIPT_CSS}</style>
            <div
              ref={frame}
              className="shrink-0 overflow-hidden"
              style={{ height: A4.height * scale }}
            >
              <div
                className="mx-auto origin-top-left"
                style={{ width: A4.width, transform: `scale(${scale})` }}
                // Escaped by poPaperHtml: the same markup the print popup writes.
                dangerouslySetInnerHTML={{
                  __html: poPaperHtml({
                    title,
                    number,
                    rows,
                    logo,
                    draft: !clean,
                  }),
                }}
              />
            </div>
          </section>
        </div>
        <FormFooter
          missing={
            core.length ? core.filter((f) => !values[f.key]).length : undefined
          }
          error={error}
        >
          {/* No cancel (2026-12-11): the header's ✕ closes it. */}
          {locked && saved?.lotId && (
            <Button
              variant="secondary"
              onClick={() => {
                onClose();
                ws.showLot(saved.lotId);
              }}
            >
              เปิด PO
            </Button>
          )}
          <DocumentPrintButton
            size="md"
            title={title}
            number={number}
            rows={rows}
            draft={!clean}
            label="พิมพ์ / ดาวน์โหลด PDF"
          />
          {!locked && <SaveButton saving={saving} disabled={clean} />}
        </FormFooter>
      </form>
      {checking && (
        <Dialog
          title="ราคา / กก. เกิน 1,000 บาท"
          size="sm"
          alert={{ describedBy: checkId }}
          onClose={() => setChecking(false)}
        >
          <div className="flex flex-col gap-4 px-6.5 pt-3 pb-6 max-md:px-4 max-md:pb-4">
            <p id={checkId} className="m-0 text-body-sm text-text-secondary">
              {kind === "purchase" ? "ราคา / กก." : "ราคาค่ารม / กก."}{" "}
              ที่กรอกคือ {balanceBaht(price)}{" "}
              ตรวจให้แน่ใจว่าไม่ได้พิมพ์เกินก่อนบันทึก
            </p>
            <div className="flex justify-end gap-2.5 max-md:[&>*]:flex-1">
              <Button
                tone="danger"
                data-autofocus
                onClick={() => setChecking(false)}
              >
                ยกเลิก
              </Button>
              <Button
                tone="success"
                variant="primary"
                onClick={() => {
                  setChecking(false);
                  save();
                }}
              >
                ยืนยัน
              </Button>
            </div>
          </div>
        </Dialog>
      )}
    </Dialog>
  );
}
