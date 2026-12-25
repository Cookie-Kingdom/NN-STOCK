"use client";

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/atoms/Button";
import { DatePicker } from "@/components/atoms/DatePicker";
import { IconButton } from "@/components/atoms/IconButton";
import { Input } from "@/components/atoms/Input";
import { SearchSelect } from "@/components/atoms/Combobox";
import { Caption } from "@/components/atoms/Text";
import { Dialog } from "@/components/molecules/Dialog";
import {
  FieldHint,
  FormField,
  controlOnly,
  fieldClassName,
} from "@/components/molecules/FormField";
import { EntryFieldControl } from "@/components/organisms/shared/EntryFieldControl";
import {
  FieldSections,
  FiguresPanel,
  FormFooter,
  SaveButton,
  fullDay,
  type Figure,
  type Figures,
} from "@/components/organisms/shared/formParts";
import { AddItemDialog } from "@/components/organisms/owner/AddItemDialog";
import {
  lotLabel,
  noteAmount,
  noteLine,
} from "@/components/organisms/shared/noteText";
import { GoodsReceiptDialog } from "@/components/organisms/shared/GoodsReceiptDialog";
import { QuotationDialog } from "@/components/organisms/shared/QuotationDialog";
import { PoDocumentDialog } from "@/components/organisms/shared/PoDocumentDialog";
import {
  editEntry,
  useEntryActions,
} from "@/components/organisms/shared/useEntryActions";
import { useSaveMutation } from "@/components/organisms/shared/useSaveMutation";
import type {
  Draft,
  Workspace,
} from "@/components/organisms/workspace/useWorkspace";
import { attachmentsOf } from "@/lib/attachment-name";
import { saveAttachment } from "@/lib/attachment-store";
import { plainNumber, thaiDay } from "@/lib/format";
import { Money, Quantity, Weight, kgUnit } from "@/lib/units";
import {
  attachmentFolder,
  defaults,
  dropFiltered,
  openedItem,
  fields,
  type Field,
} from "@/lib/forms";
import { latestDatabase } from "@/lib/persistence";
import {
  archivedLots,
  branchItem,
  capacityWarning,
  sameKg,
  centralMeatStock,
  centralPlace,
  foodivaPlace,
  noteTitle,
  titles,
  skuItem,
  skuUnit,
  stockLines,
  placeLabel,
  defaultRound,
  dispatchLines,
  entries,
  fillRemembered,
  isProductKey,
  isRoundKind,
  productQty,
  soldItems,
  skuFor,
  ingredientType,
  kindInfo,
  lotLines,
  meatTypeName,
  missingKeys,
  missingText,
  mutate,
  orderLine,
  poInfo,
  poTerms,
  prefillLineKg,
  purchaseLots,
  remainingKg,
  roundsOf,
  salePreview,
  shipments,
  smokerOf,
  supplierBalances,
  visibleNotes,
  type Actor,
  type Database,
  type Entry,
  type NoteKind,
  type Product,
  type Values,
} from "@/lib/store";
import { ledgerStatuses } from "@/lib/store/ledger";
import { normName } from "@/lib/store/model";
import { cn } from "@/lib/utils";

/** The workspace's dialogs, floating over the page so it stays where it was: the note being
 *  jotted, and the confirm a 「ลบ」 opens. */
export function Composer({ ws }: { ws: Workspace }) {
  return (
    <>
      <DraftDialog ws={ws} />
      {ws.deleting && <ConfirmDelete ws={ws} entry={ws.deleting} />}
    </>
  );
}

/** The dialog where a note is jotted: the form of `draft.kind` (opened by a page's jot
 *  buttons or a todo), or with `editId` the same form on that entry. */
function DraftDialog({ ws }: { ws: Workspace }) {
  const { draft, db, account } = ws;
  const editId = draft?.editId;
  // Found once per change, not on every render: visibleNotes sorts the whole log.
  const target = useMemo(
    () =>
      editId
        ? visibleNotes(db, account).find((e) => e.id === editId)
        : undefined,
    [db, account, editId],
  );
  if (!draft) return null;
  const kind = target ? (target.kind as NoteKind) : draft.kind;
  // No kind, or an entry deleted on another device while its edit was opening.
  if (!kind || (draft.editId && !target)) return null;
  // A PO เนื้อ / PO รมควัน is jotted as its document, in its own dialog.
  if (kind === "purchase" || kind === "smokeOrder")
    return (
      <PoDocumentDialog
        key={draft.seq}
        ws={ws}
        kind={kind}
        entryId={draft.editId}
        values={draft.values}
        date={draft.date}
        onClose={ws.closeDraft}
      />
    );
  // So is a ใบรับสินค้า.
  if (kind === "goodsReceipt")
    return (
      <GoodsReceiptDialog
        key={draft.seq}
        ws={ws}
        entryId={draft.editId}
        onClose={ws.closeDraft}
      />
    );
  // So is a ใบเสนอราคา.
  if (kind === "quotation")
    return (
      <QuotationDialog
        key={draft.seq}
        ws={ws}
        entryId={draft.editId}
        onClose={ws.closeDraft}
      />
    );
  return (
    <NoteForm
      key={draft.seq}
      ws={ws}
      draft={draft}
      kind={kind}
      target={target}
    />
  );
}

/** The step between 「ลบ」 and the delete: which note it is, and focus on
 *  「ยกเลิก」. Confirming deletes as before, with 「เลิกทำ」 on the toast. */
function ConfirmDelete({ ws, entry }: { ws: Workspace; entry: Entry }) {
  const { db } = ws;
  const { confirmRemove } = useEntryActions(ws);
  const textId = useId();
  const close = () => ws.setDeleting(null);
  const amount = noteAmount(db, entry);
  const rows = [
    ["บันทึก", noteTitle(entry.kind, entry.values)],
    ["รายละเอียด", noteLine(db, entry) || "—"],
    [
      "วันที่",
      [fullDay(entry.date), entry.lotId && lotLabel(db, entry.lotId)]
        .filter(Boolean)
        .join(" · "),
    ],
    ...(amount ? [["ยอด", amount.text]] : []),
  ];
  return (
    <Dialog
      size="sm"
      title="ลบบันทึกนี้?"
      alert={{ describedBy: textId }}
      onClose={close}
    >
      <div className="flex flex-col gap-4 px-6.5 pt-3 pb-6 max-md:px-4 max-md:pb-4">
        <dl
          id={textId}
          className="m-0 flex flex-col gap-2 rounded-md border border-border bg-bg px-4 py-3"
        >
          {rows.map(([label, value]) => (
            <div key={label} className="flex items-baseline gap-3">
              <dt className="w-20 shrink-0 text-body-sm text-text-secondary">
                {label}
              </dt>
              <dd className="m-0 min-w-0 font-medium [overflow-wrap:anywhere] tabular-nums">
                {value}
              </dd>
            </div>
          ))}
        </dl>
        <div className="flex justify-end gap-2.5 max-md:[&>*]:flex-1">
          <Button tone="danger" data-autofocus onClick={close}>
            ยกเลิก
          </Button>
          <Button
            tone="success"
            variant="primary"
            onClick={() => {
              close();
              confirmRemove(entry);
            }}
          >
            ยืนยัน
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

/** The form of every note kind. `md` and one column for a short note; `lg` with the
 *  「ตัวเลขสรุป」 rail for a kind the web works figures out for (and, without a rail, for a
 *  long note). */
function NoteForm({
  ws,
  draft,
  kind,
  target,
}: {
  ws: Workspace;
  draft: Draft;
  kind: NoteKind;
  /** The entry being edited, with its earlier edits laid over. */
  target?: Entry;
}) {
  const { db, account, today } = ws;
  // The log without the note being edited, kept while `db` stays so derived caches hit.
  const targetId = target?.id;
  const rest = useMemo(
    () =>
      targetId
        ? { ...db, entries: db.entries.filter((e) => e.id !== targetId) }
        : db,
    [db, targetId],
  );
  const info = kindInfo[kind];
  /* An edit is checked as a note by the account that recorded it (mutate's `recorder`), so
   * the form offers that account's choices: its categories, its branch. */
  const by: Actor = !target
    ? account
    : target.role === "branch" && !target.actor
      ? { role: "branch", branch: target.branch }
      : account.role === "manager"
        ? account
        : { role: "owner" };
  // Newest first. A PO kind goes on a PO เนื้อ, the other lot kinds on a PO รมควัน.
  // A branch's receipt lists no old lot: one holds no stock, so its receipt adds none.
  // An archived PO is offered to no new note; an edit on one keeps it (the picker adds `lotId`).
  const archived = archivedLots(db);
  const lots = (
    info.lot === "po"
      ? purchaseLots(db)
      : info.lot
        ? shipments(db).filter((lot) => info.lot !== "optional" || !lot.old)
        : []
  )
    .filter((lot) => !archived.has(lot.id))
    .reverse();
  const [lotId, setLotId] = useState(
    () =>
      target?.lotId ??
      draft.lotId ??
      (info.lot === "optional"
        ? // A branch's receipt: the branch picks its PO รมควัน, or none.
          ""
        : // The rest go on the newest one. purchase and smokeOrder open their own lot.
          (lots[0]?.id ?? "")),
  );
  /** What the web fills in for the lot picked: a dispatch the line of the PO รมควัน it takes
   *  from (`lineId`, given or the first with kg left; none on a one-line PO, mutate fills it)
   *  and the kg that line has left, a round step its round, a waste receipt the PO เนื้อ's
   *  waste kg. */
  const prefill = (lot: string, lineId?: string): Values => {
    if (isRoundKind(kind))
      return { dispatchId: (lot && defaultRound(db, lot, kind)?.id) || "" };
    if (!lot) return {};
    if (kind === "dispatch") {
      const lines = lotLines(db, lot);
      const line =
        lineId ||
        (lines.length > 1
          ? (
              lines.find((l) =>
                remainingKg(db, lot, target?.id, l.id).isPositive(),
              ) ?? lines[0]
            ).id
          : undefined);
      const left = remainingKg(db, lot, target?.id, line);
      return {
        ...(line && { lineId: line }),
        ...(left.isPositive() && { dispatchKg: String(left.rounded().value) }),
      };
    }
    if (kind === "ownerWasteReceive") {
      const waste = poTerms(db, lot).wasteKg;
      return waste.isPositive()
        ? { receivedKg: String(waste.rounded().value) }
        : {};
    }
    return {};
  };
  /** The keys the user (or the edited entry, or the todo) gave: a new lot leaves them be. */
  const typed = useRef(
    new Set(Object.keys(target?.values ?? draft.values ?? {})),
  );
  const [values, setValues] = useState<Values>(() => {
    if (!target)
      return {
        ...defaults(kind, db),
        ...prefill(lotId, draft.values?.lineId),
        ...draft.values,
      };
    const v = { ...target.values };
    // A catalogue item opens under the name it goes by now (it may have been renamed).
    if (kind === "expense" || kind === "transfer") v.item = openedItem(db, v);
    // A dispatch saved with one PO เนื้อ (poLotId) opens as one line.
    if (kind === "dispatch" && !v.poLines && v.poLotId)
      v.poLines = JSON.stringify(
        dispatchLines(v).map((line) => ({ ...line, kg: line.kg.value })),
      );
    return v;
  });
  /** A dispatch keeps only the PO เนื้อ rows whose line is of the raw kind its PO รมควัน line
   *  (`v.lineId` of `lot`) sends. */
  const keepRaw = (v: Values, lot: string) => {
    const raw = orderLine(db, lot, v.lineId)?.meatType;
    v.poLines = JSON.stringify(
      formLines(v.poLines).filter(
        (row) =>
          !row.poLotId ||
          orderLine(db, row.poLotId, row.poLineId)?.meatType === raw,
      ),
    );
    return v;
  };
  const pickLot = (next: string) => {
    setLotId(next);
    setValues((last) => {
      const v = { ...last };
      // A line is of its lot: the new lot's (a dispatch's is prefilled below).
      delete v.lineId;
      if (kind === "dispatch") delete v.poLotId;
      // A round belongs to its lot: always the new lot's.
      for (const [key, value] of Object.entries(prefill(next)))
        if (key === "dispatchId" || key === "lineId" || !typed.current.has(key))
          v[key] = value;
      return kind === "dispatch" ? keepRaw(v, next) : v;
    });
  };
  const [date, setDate] = useState(target?.date ?? draft.date ?? today);
  /** Files picked per file field, not uploaded yet; the note's saved ones stay in `values`. */
  const [files, setFiles] = useState<Record<string, File[]>>({});
  /** Storage keys of files already uploaded, so a second attempt does not upload again. */
  const uploaded = useRef(new Map<File, string>());
  const { forget } = useEntryActions(ws);
  const { error, setError, run, saving } = useSaveMutation("บันทึกไม่สำเร็จ");
  /* Gift boxes are jotted for several people at once, one note each (V2-BR-04). An edit is
   * of one note, so it keeps the plain form. */
  const multi = kind === "influencerBox" && !target;
  const [people, setPeople] = useState<Values[]>([{}]);
  const typedPeople = people.filter((row) =>
    Object.values(row).some((value) => value.trim()),
  );
  /** What each note saved lays over the form's shared values: one per person typed. */
  const notes = multi && typedPeople.length ? typedPeople : [{}];

  const allFields = fields(
    kind,
    db,
    by,
    lotId,
    target?.values,
    // จัดสรร offers the goods of the page it is pressed on.
    ws.tab === "stock" || ws.tab === "projectStock"
      ? "materials"
      : ws.tab === "meatStock" || ws.tab === "projectMeatStock"
        ? "meat"
        : undefined,
  );
  const visible = allFields
    .filter((f) => !f.hidden && (!f.when || f.when(values)))
    .map((f) => {
      // What a move counts the item in.
      if (kind === "transfer" && f.key === "qty" && !lotId && !values.meatType)
        return {
          ...f,
          unit: skuUnit(
            db,
            skuItem(db, values.item, target?.values)?.sku ?? "",
          ),
        };
      // The code the name typed gets (V2-LED-03): a catalogue item's; a ledger item has none.
      if (kind !== "expense" || f.key !== "item" || !values.item?.trim())
        return f;
      const { sku, isNew } = skuFor(
        db,
        values.item,
        target?.values,
        values.itemType === ingredientType,
      );
      return sku ? { ...f, hint: isNew ? `ใหม่: ${sku}` : sku } : f;
    })
    // No product is not jotted while any has a count (as `mutate` lists them).
    .map((f) =>
      f.core && isProductKey(f.key) && counted(values)
        ? { ...f, core: false }
        : f,
    );
  /** A sale's count fields, one per product: laid out as rows (`SaleRowsControl`). */
  const counts =
    kind === "sale" ? visible.filter((f) => isProductKey(f.key)) : [];
  // The people's rows stand where the name field was, a sale's products where the first was.
  const shown = multi
    ? visible.filter((f) => f.key === "influencer" || !isGiftKey(f.key))
    : visible.filter((f) => !counts.includes(f) || f === counts[0]);
  const set = (key: string, value: string) => {
    typed.current.add(key);
    setValues((last) => {
      // Another ประเภทสินค้า drops a รายการ picked of the old one; a name brings its details.
      const v = dropFiltered(
        allFields,
        fillRemembered(db, kind, last, key, value, !!target),
        key,
        last[key],
      );
      if (kind !== "dispatch" || key !== "lineId") return v;
      // Another line of the PO รมควัน: the kg it has left, and PO เนื้อ of its raw kind.
      if (!typed.current.has("dispatchKg")) {
        const left = remainingKg(db, lotId, target?.id, value || undefined);
        v.dispatchKg = left.isPositive() ? String(left.rounded().value) : "";
      }
      return keepRaw(v, lotId);
    });
  };
  /** 「+ เพิ่มสินค้า」 of an expense's รายการ: the text typed when it was pressed, null when the
   *  add form is closed; its field takes the focus back then (no keyboard on a touch screen). */
  const [adding, setAdding] = useState<string | null>(null);
  const itemField = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    const field = itemField.current;
    if (adding !== null || !field) return;
    itemField.current = null;
    if (matchMedia("(pointer: coarse)").matches) field.inputMode = "none";
    field.focus();
  }, [adding]);
  const onFile = (key: string, picked: File[]) =>
    setFiles((last) => ({ ...last, [key]: picked }));

  // A dispatch whose PO เนื้อ lines do not add up cannot be saved; the footer says why.
  const gap = kind === "dispatch" ? lineCheck(values).gap : "";
  const figures = multi
    ? giftFigures(
        typedPeople,
        // A product deleted in Settings only when the note holds some of it.
        soldItems(db.config).filter(
          (p) => !p.removed || typedPeople.some((row) => productQty(p, row)),
        ),
      )
    : noteFigures(kind, db, rest, lotId, values, date, target);
  const size = figures || shown.length > 8 ? "lg" : "md";
  // No rail while there is nothing to show in it (e.g. no round picked yet).
  const rail = figures?.rows.length || figures?.note ? figures : null;
  const core = visible.filter((f) => f.core);
  const branch = by.branch ?? target?.branch;
  const preview =
    counts.length && branch
      ? salePreview(db, branch, values, date, target)
      : [];

  const save = async () => {
    setError("");
    const next = await run(async () => {
      const input: Values = { ...values };
      for (const [key, picked] of Object.entries(files)) {
        if (!picked.length) continue;
        const saved = attachmentsOf(input, key);
        const keys: string[] = [];
        for (const file of picked) {
          // A payroll receipt goes to its own folder.
          const stored =
            uploaded.current.get(file) ??
            (await saveAttachment(file, attachmentFolder(kind, input)));
          uploaded.current.set(file, stored);
          keys.push(stored);
        }
        // Inline bytes are only an old first file's, kept only while that file is.
        if (!saved[0]?.data) delete input[`${key}Data`];
        input[key] = [...saved, ...picked].map((file) => file.name).join("\n");
        input[`${key}StorageKey`] = [
          ...saved.map((file) => file.storageKey ?? ""),
          ...keys,
        ].join("\n");
      }
      const latest = latestDatabase();
      return target
        ? editEntry(
            latest,
            account,
            target.id,
            { ...input, toDate: date },
            lotId,
          )
        : notes.reduce(
            (to, row) =>
              mutate(to, account, kind, { ...input, ...row }, lotId, date),
            latest,
          );
    });
    if (!next) return;
    const saved = target
      ? visibleNotes(next, account).filter((e) => e.id === target.id)
      : next.entries.slice(-notes.length);
    const missing = saved.reduce(
      (a, e) => a + missingKeys(e.values, e.kind).length,
      0,
    );
    ws.setToast(
      `${target ? "แก้แล้ว" : "จดแล้ว"}: ${noteTitle(kind, values)}${notes.length > 1 ? ` ${notes.length} รายการ` : ""}${missing ? ` · ${missingText} ${missing} ช่อง` : ""}`,
    );
    ws.closeDraft();
  };

  return (
    <>
      <Dialog
        size={size}
        // Not while saving: the save closes the form itself when it lands.
        onClose={saving ? () => {} : ws.closeDraft}
        title={`${target ? "แก้ไข: " : ""}${titles[kind]}${
          // A meat transfer has no lot picker: the title says which PO รมควัน.
          kind === "transfer" && lotId
            ? ` · เนื้อรมควัน ${db.lots.find((lot) => lot.id === lotId)?.poId ?? ""}`
            : ""
        }`}
        subtitle={[
          target && `แก้ไขบันทึกของ ${thaiDay(target.date)}`,
          lotId && lotLabel(db, lotId),
          !target && date && fullDay(date),
        ]
          .filter(Boolean)
          .join(" · ")}
      >
        <form
          aria-label="จดบันทึก"
          noValidate
          className="flex min-h-0 flex-auto flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
        >
          {/* With a rail the form and the rail scroll on their own from md up; below md they
            stack in one scroll area, the rail as a box under the form. */}
          <div
            className={cn(
              "min-h-0 flex-auto overflow-auto",
              rail &&
                "md:grid md:grid-cols-[minmax(0,1fr)_17.5rem] md:grid-rows-[minmax(0,1fr)] md:overflow-hidden",
            )}
          >
            <div className="flex flex-col gap-5 p-6.5 max-md:p-4 md:overflow-auto">
              <FieldSections
                whenTitle={info.lot ? "เมื่อไร และของ PO ไหน" : undefined}
                shown={shown}
                narrow={size === "md"}
                when={
                  <>
                    <FormField label="วันที่">
                      <DatePicker
                        title="วันที่"
                        max={today}
                        value={date}
                        onChange={setDate}
                      />
                    </FormField>
                    {info.lot && (
                      <FormField
                        label={info.lot === "po" ? "PO เนื้อ" : "PO รมควัน"}
                      >
                        <SearchSelect
                          value={lotId}
                          onChange={pickLot}
                          placeholder={
                            !lots.length
                              ? `ยังไม่มี ${info.lot === "po" ? "PO เนื้อ" : "PO รมควัน"}`
                              : undefined
                          }
                          options={[
                            // An edit moves a note to another lot; it never clears one.
                            ...(info.lot === "optional" && !target?.lotId
                              ? [{ value: "", label: "ไม่ระบุ PO รมควัน" }]
                              : []),
                            ...(lotId && !lots.some((lot) => lot.id === lotId)
                              ? [{ value: lotId, label: lotLabel(db, lotId) }]
                              : []),
                            ...lots.map((lot) => ({
                              value: lot.id,
                              label: lot.poId,
                            })),
                          ]}
                        />
                      </FormField>
                    )}
                  </>
                }
                render={(f, first) =>
                  f.type === "poLines" ? (
                    <PoLinesControl
                      key={f.key}
                      field={f}
                      db={db}
                      lotId={lotId}
                      values={values}
                      set={set}
                      exceptId={target?.id}
                    />
                  ) : f === counts[0] ? (
                    <SaleRowsControl
                      key={f.key}
                      fields={counts}
                      values={values}
                      set={set}
                      autoFocus={first}
                      preview={preview}
                    />
                  ) : multi && f.key === "influencer" ? (
                    <GiftRowsControl
                      key={f.key}
                      fields={visible.filter((x) => isGiftKey(x.key))}
                      rows={people}
                      write={setPeople}
                    />
                  ) : (
                    <EntryFieldControl
                      key={f.key}
                      field={f}
                      autoFocus={first}
                      values={values}
                      set={set}
                      files={files[f.key]}
                      onFile={onFile}
                      onFileError={setError}
                      onForget={forget}
                      add={
                        kind === "expense" && f.key === "item"
                          ? {
                              label: "+ เพิ่มสินค้า",
                              onAdd: (typed, field) => {
                                itemField.current = field;
                                setAdding(typed);
                              },
                            }
                          : undefined
                      }
                    />
                  )
                }
              />
            </div>
            {rail && (
              <FiguresPanel
                figures={rail}
                className="p-6.5 max-md:m-4 max-md:rounded-lg max-md:border max-md:border-border max-md:p-4 md:overflow-auto md:border-l md:border-border"
              />
            )}
          </div>
          <FormFooter
            stack={size === "md"}
            missing={
              core.length
                ? notes.reduce(
                    (a, row) =>
                      a +
                      core.filter(
                        (f) =>
                          !(row[f.key] ?? values[f.key]) &&
                          !(isProductKey(f.key) && counted(row)),
                      ).length,
                    0,
                  )
                : undefined
            }
            blocked={gap && `บันทึกไม่ได้ เพราะ${gap}`}
            error={error}
          >
            <Button
              tone="danger"
              variant="link"
              className="min-h-11 px-2"
              disabled={saving}
              onClick={ws.closeDraft}
            >
              ยกเลิก
            </Button>
            <SaveButton saving={saving} disabled={!!gap} />
          </FormFooter>
        </form>
      </Dialog>
      {/* Beside the note's dialog, not in it: its form would submit the note's. */}
      {adding !== null && (
        <AddItemDialog
          ws={ws}
          name={adding}
          itemType={values.itemType}
          onAdded={({ item, itemType }) => {
            set("item", item);
            if (kind === "expense") set("itemType", itemType);
            setAdding(null);
          }}
          onClose={() => setAdding(null)}
        />
      )}
    </>
  );
}

/** What a gift-box form takes per person; its other fields are shared by every note. */
const isGiftKey = (key: string) =>
  key === "influencer" || key === "shippingFee" || isProductKey(key);

/** Any product of a sale or a gift has a count. */
const counted = (values: Values) =>
  Object.keys(values).some((key) => isProductKey(key) && values[key]);

/** 「ตัวเลขสรุป」 of a gift-box form: the people typed so far and what they get in all. */
function giftFigures(rows: Values[], list: Product[]): Figures {
  const fees = Money.sum(rows.map((row) => Money.of(Number(row.shippingFee))));
  return {
    rows: [
      { label: "จำนวนคน", value: `${plainNumber(rows.length)} คน` },
      ...list.map((product) => ({
        label: list.length > 1 ? product.name : "กล่องที่แจก",
        value: Quantity.sum(
          rows.map((row) => Quantity.of(productQty(product, row))),
          product.unit,
        ).format(),
      })),
      { label: "ค่าส่ง", value: fees.format(), rule: true },
    ],
  };
}

/** A gift-box form's people: rows of [name | a count per product | shipping fee | remove],
 *  the counts under the name, wrapping, below md or when there are too many for its line. A
 *  row left wholly empty is not saved. */
function GiftRowsControl({
  fields: rowFields,
  rows,
  write,
}: {
  fields: Field[];
  rows: Values[];
  write: (next: Values[]) => void;
}) {
  const hint = rowFields.find((f) => f.hint);
  const [nameField, ...countFields] = rowFields;
  const oneLine = countFields.length <= 4;
  const input = (f: Field, row: Values, index: number) => {
    const value = row[f.key] ?? "";
    const name = f === nameField;
    return (
      <label
        key={f.key}
        onClick={controlOnly}
        className={fieldClassName(false)}
      >
        {/* From md up the first row's labels head the columns. */}
        <span className={cn(oneLine && index > 0 && "md:sr-only")}>
          {f.label}
          {f.unit && (
            <Caption as="span" className="font-normal">
              {" "}
              ({f.unit})
            </Caption>
          )}
        </span>
        <Input
          autoFocus={name}
          data-autofocus={(name && index === 0) || undefined}
          inputMode={
            f.type === "number"
              ? f.integer
                ? "numeric"
                : "decimal"
              : undefined
          }
          autoComplete="off"
          value={value}
          className={cn(
            !name && "text-right tabular-nums",
            f.core &&
              !value &&
              !(isProductKey(f.key) && counted(row)) &&
              "border-warning/60 bg-warning-subtle",
          )}
          onChange={(event) =>
            write(
              rows.map((r, i) =>
                i === index ? { ...r, [f.key]: event.target.value } : r,
              ),
            )
          }
        />
      </label>
    );
  };
  return (
    <div className="col-span-full flex flex-col gap-3">
      {rows.map((row, index) => (
        <div
          key={index}
          role="group"
          aria-label={`คนที่ ${index + 1}`}
          style={{ "--n": countFields.length } as CSSProperties}
          className={cn(
            "grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2 border-border not-first:border-t not-first:pt-3",
            oneLine &&
              "md:grid-cols-[minmax(0,1fr)_repeat(var(--n),5.5rem)_auto] md:not-first:border-t-0 md:not-first:pt-0",
          )}
        >
          {input(nameField, row, index)}
          <div
            className={cn(
              "order-last col-span-full grid grid-cols-[repeat(auto-fit,minmax(5.5rem,1fr))] items-end gap-2",
              oneLine && "md:contents",
            )}
          >
            {countFields.map((f) => input(f, row, index))}
          </div>
          <IconButton
            tone="danger"
            label={`ลบคนที่ ${index + 1}`}
            icon={<X size={18} />}
            disabled={rows.length === 1}
            onClick={() => write(rows.filter((_, i) => i !== index))}
          />
        </div>
      ))}
      <Button
        icon={<Plus />}
        className="w-fit"
        onClick={() => write([...rows, {}])}
      >
        เพิ่มอีกคน
      </Button>
      {hint && (
        <FieldHint>
          {hint.label}: {hint.hint}
        </FieldHint>
      )}
    </div>
  );
}

/** A sale's products: rows of [product | count | remove], a product in one row only. The
 *  note keeps a count per product (`fields`): a row removed, or moved to another product,
 *  leaves its own empty. Under them, what the sale takes from the branch's stock and what
 *  is left (`salePreview`): told, never refused (V2-RUL-05). */
function SaleRowsControl({
  fields: counts,
  values,
  set,
  autoFocus,
  preview,
}: {
  fields: Field[];
  values: Values;
  set: (key: string, value: string) => void;
  autoFocus: boolean;
  preview: ReturnType<typeof salePreview>;
}) {
  const titleId = useId();
  /** The value key of each row's product: those the note has a count of, else the first. */
  const [keys, setKeys] = useState(() => {
    const held = counts.filter((f) => values[f.key]).map((f) => f.key);
    return held.length ? held : [counts[0].key];
  });
  // A product removed meanwhile (the poll) drops its row; none left falls back to the first.
  const kept = keys.filter((key) => counts.some((f) => f.key === key));
  const rows = kept.length ? kept : [counts[0].key];
  const none = !counts.some((f) => values[f.key]);
  const grid =
    "grid grid-cols-[minmax(0,1fr)_6rem_2.75rem_auto] gap-2 max-md:grid-cols-[minmax(0,1fr)_4.5rem_2.5rem_auto]";
  return (
    <div className={fieldClassName(true, "flex flex-col gap-2")}>
      {/* The controls name themselves; these head the columns for the eye. */}
      <div aria-hidden className={cn(grid, "-mb-2")}>
        <span>สินค้า</span>
        <span>จำนวน</span>
      </div>
      {rows.map((key, index) => {
        const f = counts.find((x) => x.key === key)!;
        return (
          <div key={key} className={cn(grid, "items-end")}>
            <SearchSelect
              aria-label={`สินค้า บรรทัด ${index + 1}`}
              value={key}
              onChange={(next) => {
                set(next, values[key] ?? "");
                set(key, "");
                setKeys(rows.map((k) => (k === key ? next : k)));
              }}
              options={counts
                .filter((x) => x.key === key || !rows.includes(x.key))
                .map((x) => ({ value: x.key, label: x.label }))}
            />
            <Input
              aria-label={`${f.label} (${f.unit})`}
              autoFocus={autoFocus && index === 0}
              data-autofocus={(autoFocus && index === 0) || undefined}
              inputMode="numeric"
              autoComplete="off"
              value={values[key] ?? ""}
              className={cn(
                "text-right tabular-nums",
                none && "border-warning/60 bg-warning-subtle",
              )}
              onChange={(event) => set(key, event.target.value)}
            />
            <span className="pb-3 font-normal text-text-secondary">
              {f.unit}
            </span>
            <IconButton
              tone="danger"
              label={`ลบบรรทัด ${index + 1}`}
              icon={<X size={18} />}
              disabled={rows.length === 1}
              onClick={() => {
                set(key, "");
                setKeys(rows.filter((k) => k !== key));
              }}
            />
          </div>
        );
      })}
      {rows.length < counts.length && (
        <Button
          icon={<Plus />}
          className="mt-1 w-fit"
          onClick={() =>
            setKeys([...rows, counts.find((f) => !rows.includes(f.key))!.key])
          }
        >
          เพิ่มรายการ
        </Button>
      )}
      {preview.length > 0 && (
        <div className="mt-1 rounded-md border border-border bg-bg px-4 py-3 font-normal">
          <p id={titleId} className="m-0 text-label text-text-secondary">
            สต๊อกหลังบันทึก
          </p>
          <ul
            aria-labelledby={titleId}
            aria-live="polite"
            className="m-0 mt-2 grid list-none grid-cols-[minmax(0,1fr)_auto_auto] gap-x-4 gap-y-1.5 p-0 tabular-nums"
          >
            {preview.map((line) => (
              <li
                key={line.id}
                className="col-span-full grid grid-cols-subgrid items-baseline"
              >
                <span className="[overflow-wrap:anywhere]">{line.name}</span>
                {line.weigh ? (
                  <span className="col-span-2 text-right text-text-secondary">
                    ไม่ตัดอัตโนมัติ
                  </span>
                ) : (
                  <>
                    <span className="text-right text-text-secondary">
                      ตัด {line.take.format()}
                    </span>
                    <span
                      className={cn(
                        "text-right font-medium",
                        line.left.isNegative() && "text-danger",
                      )}
                    >
                      เหลือ {line.left.isNegative() && "−"}
                      {line.left.abs().format()}
                    </span>
                  </>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

type Line = { poLotId: string; kg: string; poLineId?: string };
/** A `poLines` value as the form holds it: rows whose PO or kg may still be empty; `poLineId`
 *  the line of the PO (none: its first, `"L1"`). */
function formLines(json = ""): Line[] {
  try {
    const rows: unknown = JSON.parse(json || "[]");
    if (Array.isArray(rows))
      return rows.map((row) => ({
        poLotId: String(row?.poLotId ?? ""),
        kg: String(row?.kg ?? ""),
        ...(row?.poLineId && { poLineId: String(row.poLineId) }),
      }));
  } catch {}
  return [];
}
/** A dispatch's PO เนื้อ lines against its dispatchKg. `gap` is why it may not be saved, ""
 *  when it may: every line has a PO and a kg, and they add up (`mutate` refuses the rest).
 *  An empty dispatchKg becomes the lines' total (mutate fills it in). */
function lineCheck(values: Values) {
  const rows = formLines(values.poLines);
  const total = Quantity.sum(
    rows.map((row) => Weight.of(Number(row.kg))),
    kgUnit,
  );
  const target = Weight.of(Number(values.dispatchKg));
  const left = target.minus(total);
  const even = target.isZero() || sameKg(total, target);
  const gap = !rows.length
    ? "ยังไม่ได้เลือก PO เนื้อ"
    : even
      ? rows.every((row) => row.poLotId && row.kg.trim())
        ? ""
        : "บรรทัด PO เนื้อยังไม่ครบ"
      : `${left.isPositive() ? "ขาด" : "เกิน"} ${left.abs().format()}`;
  return { total, target, gap };
}

/** 「ตัวเลขสรุป」 for a note, worked out from what is typed so far; `null` for a kind with
 *  nothing to work out (it gets no rail). */
function noteFigures(
  kind: NoteKind,
  db: Database,
  /** `db` without the note being edited. */
  rest: Database,
  lotId: string,
  v: Values,
  date: string,
  target?: Entry,
): Figures | null {
  const typed = (key: string) => v[key] && Number.isFinite(Number(v[key]));
  if (kind === "transfer" && !lotId) {
    const sku = v.meatType
      ? ""
      : (skuItem(db, v.item, target?.values)?.sku ?? "");
    const stock = sku
      ? stockLines(rest, date).find((line) => line.sku === sku)?.at
      : undefined;
    // What each place holds of the item now (without the note being edited) and after this.
    const typedQty = v.meatType
      ? Weight.parse(v.qty ?? "")
      : Quantity.parse(v.qty ?? "", { unit: skuUnit(db, sku) });
    const qty = typeof typedQty === "string" ? null : typedQty;
    const place = (at: string | undefined, sign: 1 | -1): Figures["rows"] => {
      const name = at
        ? placeLabel(db.config, at)
        : sign > 0
          ? "ปลายทาง"
          : "ต้นทาง";
      if (!at || (!v.meatType && !stock?.[at]))
        return [
          { label: `${name} คงเหลือตอนนี้`, value: "—" },
          {
            label: `${name} หลังจัดสรร`,
            value: "—",
          },
        ];
      const now = !v.meatType
        ? stock![at]
        : at === centralPlace
          ? centralMeatStock(rest, v.meatType)
          : branchItem(rest, at, v.meatType, date).remaining;
      const after = qty && (sign > 0 ? now.plus(qty) : now.minus(qty));
      return [
        // Blue for what is held now; red where it drops, green where it grows.
        {
          label: `${name} คงเหลือตอนนี้`,
          value: now.format(),
          tone: "primary",
        },
        {
          label: `${name} หลังจัดสรร`,
          // Below zero is refused on save (balanceBlock): say how much is missing.
          value: !after
            ? "—"
            : after.isNegative() && after.lt(now)
              ? `ไม่พอ ขาด ${after.abs().format()}`
              : after.format(),
          tone:
            !after || after.compare(now) === 0
              ? undefined
              : after.lt(now)
                ? "danger"
                : "success",
        },
      ];
    };
    const [toNow, ...toRest] = place(v.to, 1);
    // An old note's `foodivaPlace` (or none) is คลังกลาง, as `mutate` reads it.
    const from = !v.from || v.from === foodivaPlace ? centralPlace : v.from;
    return {
      rows: [...place(from, -1), { ...toNow, rule: true }, ...toRest],
    };
  }
  if (kind === "dispatch") {
    // Whether the PO เนื้อ lines add up, and what the PO รมควัน has room for.
    const lines = lineCheck(v);
    const kg = lines.target;
    const line = v.lineId || undefined;
    const room = lotId ? remainingKg(db, lotId, target?.id, line) : null;
    const after = room?.minus(kg);
    return {
      rows: [
        { label: "น้ำหนักรวมจาก PO เนื้อ", value: lines.total.format() },
        {
          label: "น้ำหนักที่ส่ง",
          value: kg.isZero() ? "—" : kg.format(),
        },
        {
          label: "ส่วนต่าง",
          value: lines.gap || "ครบ",
          tone: lines.gap ? "warning" : "success",
        },
        {
          label: "PO รมควันรับได้อีก",
          value: room?.format({ signed: true }) ?? "—",
          rule: true,
        },
        {
          label: "คงเหลือหลังส่งรอบนี้",
          value: after?.format({ signed: true }) ?? "—",
          tone: after?.isNegative() ? "warning" : undefined,
        },
      ],
      note:
        lotId && v.dispatchKg
          ? capacityWarning(db, lotId, kg, target?.id, line)
          : "",
    };
  }
  if (kind === "cmReceive" || kind === "smoked") {
    // A round step: a receipt against what was sent, a smoked weight's waste.
    const round = lotId
      ? roundsOf(db, lotId).find((r) => r.dispatch.id === v.dispatchId)
      : undefined;
    if (!round) return { rows: [] };
    if (kind === "cmReceive") {
      const got = typed("receivedKg") ? Weight.of(Number(v.receivedKg)) : null;
      const diff = got?.minus(round.sentKg);
      const same = got && sameKg(got, round.sentKg);
      return {
        rows: [
          { label: "น้ำหนักที่ส่งรอบนี้", value: round.sentKg.format() },
          { label: "น้ำหนักรับจริง", value: got?.format() ?? "—" },
          {
            label: "ส่วนต่างจากที่ส่ง",
            value: !diff
              ? "—"
              : same
                ? "ตรงกัน"
                : `${diff.isPositive() ? "+" : "−"}${diff.abs().format()}`,
            tone: !diff ? undefined : same ? "success" : "warning",
            rule: true,
          },
        ],
      };
    }
    // The base: what the smoker received this round, else what was sent.
    const base = round.received ? round.receivedKg : round.sentKg;
    const smoked = typed("smokedKg") ? Weight.of(Number(v.smokedKg)) : null;
    const waste = smoked && base.minus(smoked);
    return {
      rows: [
        {
          label: round.received
            ? `น้ำหนักที่ ${smokerOf(entries(db, "smokeOrder", lotId).at(-1)?.values)} รับ`
            : "น้ำหนักที่ส่งรอบนี้",
          value: base.format(),
        },
        {
          label: "น้ำหนักหลังรมควัน",
          value: smoked?.format() ?? "—",
        },
        {
          label: "Waste",
          value: waste?.format({ signed: true }) ?? "—",
          rule: true,
        },
        {
          label: "Waste %",
          value:
            waste && base.isPositive()
              ? `${plainNumber((waste.value / base.value) * 100)}%`
              : "—",
        },
      ],
    };
  }
  if (kind === "expense") {
    const { sku, isNew } = skuFor(
      db,
      v.item ?? "",
      target?.values,
      v.itemType === ingredientType,
    );
    const amount = Money.of(Number(v.amount));
    // As the ledger reads a row: a status typed, else paid once it has an amount.
    const status = (v.status ||
      (amount.isZero() ? "pending" : "paid")) as keyof typeof ledgerStatuses;
    return {
      rows: [
        // Only an item with a code (a material, an ingredient); a ledger item has none.
        ...(sku
          ? [
              { label: "SKU", value: sku },
              { label: "รายการนี้", value: isNew ? "ใหม่" : "เดิม" },
            ]
          : []),
        {
          label: "สถานะ",
          value: ledgerStatuses[status] ?? "—",
          rule: !!sku,
        },
        {
          label: "ยอดค้างจ่าย",
          value: (status === "pending" ? amount : Money.zero).format(),
          tone:
            status === "pending" && !amount.isZero() ? "warning" : undefined,
        },
      ],
    };
  }
  if (kind === "pay") {
    const money = (values: Values | undefined, key: string) =>
      Money.of(Number(values?.[key]));
    const amount = money(v, "amount");
    const rows: Figure[] = [
      { label: "ยอดจ่ายครั้งนี้", value: amount.format() },
    ];
    if (!v.supplier) return { rows };
    // Balances group a supplier's name trimmed and in any case.
    const balance = supplierBalances(db).find(
      (b) => normName(b.supplier) === normName(v.supplier),
    );
    // An edit: the saved balance already counts this payment (and its bill), so take the
    // saved one back out before laying what is typed over it.
    const own =
      balance && normName(target?.values.supplier) === normName(v.supplier)
        ? money(target?.values, "amount").minus(
            money(target?.values, "fullAmount"),
          )
        : Money.zero;
    const before = (balance?.left ?? Money.zero)
      .plus(own)
      .plus(money(v, "fullAmount"));
    const after = before.minus(amount);
    return {
      rows: [
        ...rows,
        {
          label: `ยอดค้างจ่าย ${v.supplier} ก่อนจ่าย`,
          value: before.format(),
          rule: true,
        },
        {
          label: "ยอดค้างจ่ายหลังจ่าย",
          value: after.format(),
          tone: after.isPositive() ? "warning" : "success",
        },
      ],
    };
  }
  return null;
}

/** A dispatch's PO เนื้อ lines: rows of [PO (and its line, on a PO of several) | kg | remove].
 *  A PO line picked fills its kg with what it still holds, up to what the dispatch still lacks
 *  (`prefillLineKg`); a PO line is picked once. Whether they add up is in the rail. */
function PoLinesControl({
  field: f,
  db,
  lotId,
  values,
  set,
  exceptId,
}: {
  field: Field;
  db: Database;
  /** The PO รมควัน: its line (`values.lineId`) narrows the PO lines to its raw kind. */
  lotId: string;
  values: Values;
  set: (key: string, value: string) => void;
  /** The dispatch being edited: its own lines do not count against a PO. */
  exceptId?: string;
}) {
  const rows = formLines(values[f.key]);
  const write = (next: Line[]) =>
    set(f.key, next.length ? JSON.stringify(next) : "");
  /** A PO line as one choice of the select. */
  const choiceOf = (poLotId: string, poLineId = "L1") =>
    `${poLotId}|${poLineId}`;
  const rowChoice = (row: Line) =>
    row.poLotId ? choiceOf(row.poLotId, row.poLineId) : "";
  const held = (poLotId: string, poLineId = "L1") =>
    poInfo(db, poLotId, exceptId).lines.find((line) => line.id === poLineId)
      ?.heldKg ?? Weight.zero;
  // The PO lines of the raw kind the PO รมควัน line sends (every kind with no PO รมควัน) with
  // meat left, unless a row already names one.
  const raw = lotId ? orderLine(db, lotId, values.lineId)?.meatType : undefined;
  const archived = archivedLots(db);
  const choices = purchaseLots(db)
    .reverse()
    .flatMap((lot) => {
      const lines = lotLines(db, lot.id);
      return lines.map((line) => ({
        value: choiceOf(lot.id, line.id),
        label: [
          lotLabel(db, lot.id),
          lines.length > 1 && meatTypeName(db.config, line.meatType),
          held(lot.id, line.id).format(),
        ]
          .filter(Boolean)
          .join(" · "),
        offered:
          !archived.has(lot.id) &&
          (!raw || line.meatType === raw) &&
          held(lot.id, line.id).isPositive(),
      }));
    })
    .filter(
      (choice) =>
        choice.offered || rows.some((row) => rowChoice(row) === choice.value),
    );
  const pick = (index: number, choice: string) => {
    const [poLotId = "", poLineId] = choice ? choice.split("|") : [];
    const kg = poLotId
      ? String(
          prefillLineKg(
            db,
            poLotId,
            rows.filter((_, i) => i !== index),
            Weight.of(Number(values.dispatchKg)),
            exceptId,
            poLineId,
          ).value,
        )
      : "";
    write(
      rows.map((row, i) => (i === index ? { poLotId, poLineId, kg } : row)),
    );
  };
  const empty = "border-warning/60 bg-warning-subtle";
  return (
    <FormField
      as="div"
      wide
      label={
        <>
          {f.label}
          <Caption as="span" className="font-normal">
            {" "}
            ({f.unit})
          </Caption>
        </>
      }
      hint={f.hint}
    >
      <div className="flex flex-col gap-2">
        {rows.map((row, index) => (
          <div
            key={index}
            className="grid grid-cols-[minmax(0,1fr)_120px_auto] items-end gap-2 max-md:grid-cols-[minmax(0,1fr)_88px_auto]"
          >
            <SearchSelect
              aria-label={`PO เนื้อ บรรทัด ${index + 1}`}
              placeholder="เลือก PO เนื้อ"
              value={rowChoice(row)}
              className={cn(!row.poLotId && empty)}
              onChange={(value) => pick(index, value)}
              options={[
                ...(row.poLotId &&
                !choices.some((choice) => choice.value === rowChoice(row))
                  ? [
                      {
                        value: rowChoice(row),
                        label: lotLabel(db, row.poLotId),
                      },
                    ]
                  : []),
                ...choices
                  .filter(
                    (choice) =>
                      choice.value === rowChoice(row) ||
                      !rows.some((other) => rowChoice(other) === choice.value),
                  )
                  .map(({ value, label }) => ({ value, label })),
              ]}
            />
            <Input
              aria-label={`กก. บรรทัด ${index + 1}`}
              inputMode="decimal"
              autoComplete="off"
              value={row.kg}
              className={cn("text-right tabular-nums", !row.kg && empty)}
              onChange={(event) =>
                write(
                  rows.map((r, i) =>
                    i === index ? { ...r, kg: event.target.value } : r,
                  ),
                )
              }
            />
            <IconButton
              tone="danger"
              label={`ลบบรรทัด ${index + 1}`}
              icon={<X size={18} />}
              onClick={() => write(rows.filter((_, i) => i !== index))}
            />
          </div>
        ))}
        {rows.length < choices.length && (
          <Button
            icon={<Plus />}
            className="mt-1 w-fit"
            onClick={() => write([...rows, { poLotId: "", kg: "" }])}
          >
            เพิ่ม PO เนื้อ
          </Button>
        )}
      </div>
    </FormField>
  );
}
