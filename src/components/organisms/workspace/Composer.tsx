"use client";

import {
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { Pencil, Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/atoms/Button";
import { DatePicker } from "@/components/atoms/DatePicker";
import { IconButton } from "@/components/atoms/IconButton";
import { Input } from "@/components/atoms/Input";
import { ReadRow } from "@/components/atoms/ReadRow";
import { SearchSelect } from "@/components/atoms/Combobox";
import { Spinner } from "@/components/atoms/Spinner";
import { Caption } from "@/components/atoms/Text";
import { AttachmentButton } from "@/components/molecules/AttachmentButton";
import { Dialog } from "@/components/molecules/Dialog";
import { FormGrid } from "@/components/molecules/FormGrid";
import { Notice } from "@/components/molecules/Notice";
import { Toast } from "@/components/molecules/Toast";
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
  LockedValue,
  lockedFields,
  FormFooter,
  SaveButton,
  fullDay,
  type Figure,
  type Figures,
} from "@/components/organisms/shared/formParts";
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
  needsReason,
  useEntryActions,
} from "@/components/organisms/shared/useEntryActions";
import { useSaveMutation } from "@/components/organisms/shared/useSaveMutation";
import { WorkspaceToast } from "@/components/organisms/workspace/WorkspaceToast";
import type {
  Draft,
  Workspace,
} from "@/components/organisms/workspace/useWorkspace";
import { saveAttachment } from "@/lib/attachment-store";
import { baht, dateLabel, qty, thaiDay } from "@/lib/format";
import {
  attachmentFolder,
  defaults,
  fields,
  mustFill,
  type Field,
} from "@/lib/forms";
import { latestDatabase } from "@/lib/persistence";
import {
  archivedLots,
  capacityWarning,
  defaultRound,
  dispatchLines,
  editBlock,
  entries,
  isProductKey,
  placeName,
  isRoundKind,
  productQty,
  products,
  skuFor,
  ingredientList,
  ingredientType,
  inventoryItems,
  transferItem,
  meatTypes,
  centralPlace,
  foodivaPlace,
  itemBalances,
  places,
  type InventoryItem,
  assetType,
  packagingType,
  materialList,
  skuName,
  kindInfo,
  ledgerRows,
  missingKeys,
  missingText,
  mutate,
  poInfo,
  poTerms,
  prefillLineKg,
  purchaseLots,
  rawMeatTypeOf,
  remainingKg,
  roundsOf,
  salePreview,
  shipments,
  supplierBalances,
  titles,
  visibleNotes,
  voidBlock,
  type Actor,
  type Database,
  type Entry,
  type NoteKind,
  type Product,
  type Values,
} from "@/lib/store";
import { cn } from "@/lib/utils";

/** An expense type whose item is picked from a Product list, so it has a SKU (as `mutate`). */
const skuTyped = (itemType = "") =>
  [packagingType, ingredientType, assetType].includes(itemType);

/** A kg the web works out, as typed into a field: at most two decimals. */
const kgValue = (x: number) => String(Math.round(x * 100) / 100);
const kgText = (x: number) => `${qty(x)} กก.`;
/** An item's unit after a number: " กก.", or nothing with none. */
const unitText = (item: { unit?: string }) =>
  // No break between a number and its unit.
  item.unit ? ` ${item.unit}` : "";

/** A payment from a PO's row on Accounting 「ค้างชำระ」 (`poLotId`): that PO's ledger row and
 *  what is left to pay on it, the payment `except` (the one being edited) taken out. None
 *  once the PO is gone: the form is the plain one again. */
function poPayment(db: Database, lotId = "", except?: string) {
  if (!lotId) return null;
  const without = except
    ? { ...db, entries: db.entries.filter((e) => e.id !== except) }
    : db;
  const row = ledgerRows(without).find(
    (r) => r.origin === "po" && r.id === lotId,
  );
  return row
    ? { row, left: Math.max(0, (row.poAmount ?? 0) - (row.paid ?? 0)) }
    : null;
}
/** The amount box of that payment form: its one input. */
const poPayLabel = "ยอดชำระ";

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
  if (!draft) return null;
  const target = draft.editId
    ? visibleNotes(db, account).find((e) => e.id === draft.editId)
    : undefined;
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
        locked={draft.locked && !!target}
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
  // A fresh `seq` per open: a fresh form in a fresh dialog.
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

const amountTones = {
  in: "text-success",
  out: "text-danger",
  net: "text-accent",
};

/** The step between 「ลบ」 and the delete: which note it is, what follows, and focus on
 *  「ยกเลิก」. Confirming deletes as before, with 「เลิกทำ」 on the toast. */
function ConfirmDelete({ ws, entry }: { ws: Workspace; entry: Entry }) {
  const { db } = ws;
  const { confirmRemove } = useEntryActions(ws);
  const textId = useId();
  const close = () => ws.setDeleting(null);
  // T11: a past day's stock note names why it goes.
  const ask = needsReason(entry);
  const [reason, setReason] = useState("");
  const amount = noteAmount(db, entry);
  const rows: [string, ReactNode][] = [
    ["บันทึก", titles[entry.kind]],
    ["รายละเอียด", noteLine(db, entry) || "—"],
    [
      "วันที่",
      [fullDay(entry.date), entry.lotId && lotLabel(db, entry.lotId)]
        .filter(Boolean)
        .join(" · "),
    ],
    ...(amount
      ? [
          [
            "ยอด",
            <span
              key="amount"
              className={amount.tone && amountTones[amount.tone]}
            >
              {amount.text}
            </span>,
          ] as [string, ReactNode],
        ]
      : []),
  ];
  return (
    <Dialog
      size="sm"
      title="ลบบันทึกนี้?"
      alert={{ describedBy: textId }}
      onClose={close}
    >
      <div className="flex flex-col gap-4 px-6.5 pt-3 pb-6 max-md:px-4 max-md:pb-4">
        <dl className="m-0 flex flex-col gap-2 rounded-md border border-border bg-bg px-4 py-3">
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
        <p id={textId} className="m-0 text-body-sm text-text-secondary">
          ตัวเลขที่คิดจากบันทึกนี้จะเปลี่ยนตาม
          บันทึกที่ลบยังดูได้ในหน้าประวัติรายการ
        </p>
        {ask && (
          <ReasonField
            label="เหตุผลที่ลบ"
            hint="ใส่เหตุผลที่ลบรายการของวันก่อนหน้า"
            value={reason}
            onChange={setReason}
          />
        )}
        <div className="flex justify-end gap-2.5 max-md:[&>*]:flex-1">
          <Button tone="danger" data-autofocus onClick={close}>
            ยกเลิก
          </Button>
          <Button
            tone="success"
            variant="primary"
            disabled={ask && !reason.trim()}
            onClick={() => {
              close();
              confirmRemove(entry, reason.trim());
            }}
          >
            ยืนยัน
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

/** 「เหตุผลที่แก้」 / 「เหตุผลที่ลบ」 of a past day's stock note (T11, `needsReason`): tinted, with
 *  what to do under it, while empty. */
function ReasonField({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const empty = !value.trim();
  return (
    <FormField
      label={label}
      hint={empty && <span className="text-warning">{hint}</span>}
    >
      <Input
        autoComplete="off"
        value={value}
        className={cn(empty && "border-warning/60 bg-warning-subtle")}
        onChange={(event) => onChange(event.target.value)}
      />
    </FormField>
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
  const info = kindInfo[kind];
  /* An edit is checked as a note by the account that recorded it (mutate's `recorder`), so
   * the form offers that account's choices: its categories, its branch. A new note the Owner
   * jots for a branch (`asBranch`, T12) is that branch's, stamped `actor`. */
  const asBranch = (account.role === "owner" && draft.asBranch) || "";
  const by: Actor = !target
    ? asBranch
      ? { role: "branch", branch: asBranch, actor: "owner" }
      : account
    : target.role === "branch"
      ? { role: "branch", branch: target.branch }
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
  /** What the web fills in for the lot picked: a dispatch the kg the PO รมควัน has left, a
   *  round step its round, a waste receipt the PO เนื้อ's waste kg. */
  const prefill = (lot: string): Values => {
    if (isRoundKind(kind))
      return { dispatchId: (lot && defaultRound(db, lot, kind)?.id) || "" };
    if (!lot) return {};
    if (kind === "dispatch") {
      const left = remainingKg(db, lot, target?.id);
      return left > 0 ? { dispatchKg: kgValue(left) } : {};
    }
    if (kind === "ownerWasteReceive") {
      const waste = poTerms(db, lot).wasteKg;
      return waste > 0 ? { receivedKg: kgValue(waste) } : {};
    }
    return {};
  };
  /** The transfer a receipt (`transferReceive`) is of. */
  const sentOf = (id = "") =>
    id ? entries(db, "transfer").find((e) => e.id === id) : undefined;
  /** The keys the user (or the edited entry, or the todo) gave: a new lot leaves them be. */
  const typed = useRef(
    new Set(Object.keys(target?.values ?? draft.values ?? {})),
  );
  const [values, setValues] = useState<Values>(() => {
    const v: Values = target
      ? { ...target.values }
      : { ...defaults(kind, db.config), ...prefill(lotId), ...draft.values };
    // รายจ่ายของ / รายรับของ picks บริษัท or the project by its name (`mutate` splits it).
    if ((kind === "expense" || kind === "income") && v.purpose === "project")
      v.purpose = v.project ?? "";
    // A meat moved with no PO (the Stock page's direct meat, a saved one) shows in 「รายการ」
    // under its name now, from the central warehouse unless it names another place (an old
    // one's Foodiva is that warehouse).
    const meat =
      kind === "transfer" &&
      !lotId &&
      meatTypes(db.config).find((t) => t.id === v.meatType);
    if (meat) {
      v.item = meat.name;
      if (!v.from || v.from === foodivaPlace) v.from = centralPlace;
    }
    // A receipt starts on all that was sent (T10).
    if (kind === "transferReceive" && !target && !v.receivedQty)
      v.receivedQty = sentOf(v.transferId)?.values.qty ?? "";
    if (!target) return v;
    // A ledger item opens under the name it goes by now (the Owner may have renamed it).
    if (kind === "expense" || kind === "transfer")
      v.item = skuName(db, v.sku, v.item);
    // A dispatch saved with one PO เนื้อ (poLotId) opens as one line.
    if (kind === "dispatch" && !v.poLines && v.poLotId)
      v.poLines = JSON.stringify(dispatchLines(v));
    return v;
  });
  const pickLot = (next: string) => {
    setLotId(next);
    setValues((last) => {
      const v = { ...last };
      if (kind === "dispatch") {
        const raw = rawMeatTypeOf(db.lots.find((lot) => lot.id === next));
        v.poLines = JSON.stringify(
          formLines(v.poLines).filter(
            (line) =>
              !line.poLotId ||
              rawMeatTypeOf(db.lots.find((lot) => lot.id === line.poLotId)) ===
                raw,
          ),
        );
        delete v.poLotId;
      }
      // A round belongs to its lot: always the new lot's.
      for (const [key, value] of Object.entries(prefill(next)))
        if (key === "dispatchId" || !typed.current.has(key)) v[key] = value;
      return v;
    });
  };
  const [date, setDate] = useState(target?.date ?? draft.date ?? today);
  // Opened as a row's details: read only until 「แก้ไข」 (where the account may change it).
  // Its 「บันทึก」 and 「ยกเลิก」 go back to the details instead of closing.
  // Locked with no entry (a sale's ค่าใช้จ่ายสาขา shown as an expense): read only for good.
  const details = !!(draft.locked && target);
  const [locked, setLocked] = useState(!!draft.locked);
  /** The form as the details show it, which 「ยกเลิก」 puts back. */
  const before = useRef({ values, date, lotId });
  const files = useRef<Record<string, File>>({});
  /** Storage keys of files already uploaded, so a second attempt does not upload again. */
  const uploaded = useRef<Record<string, string>>({});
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

  // A payment of one PO shows that PO's row, read only, and asks only the date and amount;
  // its category, supplier and source stay as the row's button set them.
  const poPay = useMemo(
    () => (kind === "pay" ? poPayment(db, values.poLotId, target?.id) : null),
    [kind, db, values.poLotId, target?.id],
  );
  // จัดสรรสินค้า: the item moved (a meat without PO, or the catalogue item `mutate` resolves)
  // and its balance at each place today, the note being edited taken out.
  const stock = useMemo(() => {
    if (kind !== "transfer" || lotId) return null;
    const base = target
      ? { ...db, entries: db.entries.filter((e) => e.id !== target.id) }
      : db;
    const items = inventoryItems(base);
    const moved = transferItem(
      db,
      values.item ?? "",
      target?.values,
      values.meatType,
    );
    const sku = moved.item?.sku;
    const item = moved.meat
      ? items.find((i) => i.id === moved.meat!.id)
      : sku
        ? items.find(
            (i) =>
              i.code === sku &&
              (i.group === "ingredient" || i.group === "material"),
          )
        : undefined;
    return item
      ? { item, at: itemBalances(base, item.id, today, { items }).at }
      : null;
  }, [kind, lotId, db, target, today, values.meatType, values.item]);
  // จัดสรรสินค้า: the source holds less than the quantity moved. Not saved (`blocked`); the
  // preview and the quantity field say 「ไม่เพียงพอ」.
  const moving = Number(values.qty);
  const shortAt =
    stock && places.includes(values.from) && moving > 0
      ? (stock.at[values.from] ?? 0)
      : null;
  const short = shortAt !== null && moving - shortAt > 1e-9;
  // T09: a transfer, new or still a draft, is kept as a draft (「เก็บร่าง」, may be incomplete)
  // or confirmed (「ยืนยันย้ายของ」); a confirmed one is never a draft again (mutate).
  const draftOpen = kind === "transfer" && target?.values.draft === "1";
  const draftable = kind === "transfer" && (!target || draftOpen);
  /** The values a confirm checks: a draft confirmed is a draft no longer. */
  const confirmed = draftable ? { ...values, draft: "" } : values;
  // T10: a receipt names its transfer and who took it; of the receipt the Owner edits only
  // its note and the check (`checkNote`, the Owner's alone, so not on a new one).
  const receipt = kind === "transferReceive";
  const required = (f: Field) =>
    mustFill(kind, f, confirmed) ||
    (receipt && !target && (f.key === "transferId" || f.key === "receiver"));
  const sent = receipt ? sentOf(values.transferId) : undefined;
  const sentQty = Number(sent?.values.qty) || 0;
  // Left empty, all of it arrived (mutate).
  const gotQty = values.receivedQty?.trim()
    ? Number(values.receivedQty)
    : sentQty;
  const overReceived =
    receipt && !target && !!sent && !(gotQty >= 0 && gotQty <= sentQty);
  const visible = fields(kind, db, by, lotId, target?.values)
    .filter((f) => !f.hidden && (!f.when || f.when(values)))
    .filter((f) =>
      !receipt
        ? true
        : target
          ? f.key === "note" || f.key === "checkNote"
          : f.key !== "checkNote",
    )
    .filter((f) => (poPay ? f.key === "amount" : f.key !== "poLotId"))
    .map((f) => (poPay ? { ...f, label: poPayLabel } : f))
    // A field that must be filled is tinted while empty, as a core one is, and says so under
    // it (UX-07).
    .map((f) =>
      required(f)
        ? {
            ...f,
            core: true,
            ...(!values[f.key]?.trim() &&
              !f.hint && {
                hint: (
                  <span className="text-warning">
                    {f.type === "select" || f.options ? "เลือก" : "กรอก"}
                    {f.label}
                  </span>
                ),
              }),
          }
        : f,
    )
    .map((f) =>
      // T10: what was sent, what arrived and what fell short, before the save.
      receipt && !target && f.key === "receivedQty" && sent
        ? {
            ...f,
            hint: (
              <span className={cn(overReceived && "text-danger")}>
                ส่ง {qty(sentQty)} · รับ {qty(gotQty || 0)} · ขาด{" "}
                {qty(Math.max(0, sentQty - (gotQty || 0)))}
                {overReceived && " · รับได้ 0 ถึงจำนวนที่ส่ง"}
              </span>
            ),
          }
        : f,
    )
    .map((f) => {
      // จัดสรรสินค้า: the quantity in the item's unit, 「ไม่เพียงพอ」 under it when the source
      // holds less.
      if (kind === "transfer" && !lotId && f.key === "qty")
        return {
          ...f,
          ...(stock?.item.unit && { prefix: stock.item.unit }),
          ...(short && {
            hint: (
              <span className="text-danger">
                ไม่เพียงพอ · ต้นทางมี {qty(shortAt!)}
                {unitText(stock!.item)}
              </span>
            ),
          }),
        };
      // A count of an expense's item is in that item's unit.
      if (kind === "expense" && f.key === "qty") {
        const unit = [...materialList(db), ...ingredientList(db.config)].find(
          (m) => m.name === values.item,
        )?.unit;
        return unit ? { ...f, prefix: unit } : f;
      }
      // A ledger item keeps the SKU selected from Product.
      if (
        kind !== "expense" ||
        f.key !== "item" ||
        !values.item?.trim() ||
        !skuTyped(values.itemType)
      )
        return f;
      const { sku } = skuFor(
        db,
        values.item,
        target?.values,
        values.itemType === ingredientType,
      );
      return { ...f, hint: sku };
    });
  /** A sale's count fields, one per product: laid out as rows (`SaleRowsControl`). */
  const counts =
    kind === "sale" ? visible.filter((f) => isProductKey(f.key)) : [];
  // The people's rows stand where the name field was, a sale's products where the first was.
  const shown = multi
    ? visible.filter((f) => f.key === "influencer" || !isGiftKey(f.key))
    : visible.filter((f) => !counts.includes(f) || f === counts[0]);
  const set = (key: string, value: string) => {
    typed.current.add(key);
    setValues((last) => ({
      ...last,
      [key]: value,
      // An expense's items are its type's: a new type picks its item again.
      ...(kind === "expense" &&
        key === "itemType" &&
        value !== last.itemType && { item: "" }),
      // A receipt of another transfer starts on all of that one.
      ...(kind === "transferReceive" &&
        key === "transferId" &&
        value !== last.transferId && {
          receivedQty: sentOf(value)?.values.qty ?? "",
        }),
    }));
  };
  const onFile = (key: string, file: File | null) => {
    delete uploaded.current[key];
    if (file) files.current[key] = file;
    else delete files.current[key];
    set(key, file?.name ?? "");
  };

  // A dispatch whose PO เนื้อ lines do not add up cannot be saved.
  const gap = kind === "dispatch" ? lineCheck(values).gap : "";
  // An income or expense saves only once every field outside 「เพิ่มเติม」 is filled; a
  // transfer is confirmed, and a receipt saved, only once theirs are.
  const unfilled = visible.some((f) => required(f) && !values[f.key]?.trim());
  const paying = Number(values.amount);
  // T11: an edit of a past day's stock note names why.
  const askReason = !!target && needsReason(target);
  const [reason, setReason] = useState("");
  // 「บันทึก」 stays off until the form can be saved; the footer gives no reason.
  const blocked =
    !!gap ||
    (!!poPay &&
      (!values.amount?.trim() ||
        !(paying > 0) ||
        paying - poPay.left >= 0.005)) ||
    unfilled ||
    short ||
    overReceived ||
    (askReason && !reason.trim());
  // A draft moves nothing: only what the edit itself needs.
  const draftBlocked = askReason && !reason.trim();
  const figures = multi
    ? giftFigures(
        typedPeople,
        // A product deleted in Settings only when the note holds some of it.
        products(db.config).filter(
          (p) => !p.removed || typedPeople.some((row) => productQty(p, row)),
        ),
      )
    : poPay
      ? poPayFigures(poPay.left, paying || 0)
      : noteFigures(kind, db, lotId, values, target, stock);
  const size = figures || shown.length > 8 ? "lg" : "md";
  /** 「ตัวเลขสรุป」 beside the fields, not over them (the expense, pay and จัดสรรสินค้า forms). */
  const rail =
    kind === "expense" || kind === "pay" || (kind === "transfer" && !lotId);
  // A sale's products are not jotted only when none has a count (as `mutate` lists them).
  const core = visible.filter(
    (f) => f.core && !(counts.includes(f) && counts.some((x) => values[x.key])),
  );
  const branch = by.branch ?? target?.branch;
  const preview =
    counts.length && branch
      ? salePreview(db, branch, values, date, target)
      : [];

  // A locked form's file field cannot be opened: its file is opened from the footer.
  const file = target && fields(kind, db, by).find((f) => f.type === "file");
  /** A locked view of no note: the note (`draft.deleteId`) its 「ลบ」 deletes, where it may. */
  const shownAs =
    !target && draft.deleteId
      ? visibleNotes(db, account).find((e) => e.id === draft.deleteId)
      : undefined;
  const removable =
    shownAs && !voidBlock(db, shownAs, account) ? shownAs : undefined;
  const attached = file && target.values[file.key];

  const unchanged = () => {
    const was = before.current;
    return (
      !Object.keys(files.current).length &&
      date === was.date &&
      lotId === was.lotId &&
      [...new Set([...Object.keys(values), ...Object.keys(was.values)])].every(
        (key) => (values[key] ?? "") === (was.values[key] ?? ""),
      )
    );
  };
  /** Back to the details: the fields locked, a file picked and not saved dropped. */
  const relock = () => {
    files.current = {};
    uploaded.current = {};
    setError("");
    setReason("");
    setLocked(true);
  };
  const cancelEdit = () => {
    const was = before.current;
    setValues(was.values);
    setDate(was.date);
    setLotId(was.lotId);
    relock();
  };

  /** `keepDraft`: a transfer kept as a draft (「เก็บร่าง」); else a draft open is confirmed. */
  const save = async (keepDraft = false) => {
    // A locked view of no note (a row worked out from another note) is read only.
    if (locked && !target) return;
    setError("");
    const confirming = draftOpen && !keepDraft;
    if (details && !confirming && unchanged()) {
      ws.inform("ไม่มีอะไรเปลี่ยน บันทึกยังเหมือนเดิม");
      relock();
      return;
    }
    const next = await run(async () => {
      const input: Values = { ...values };
      for (const [key, file] of Object.entries(files.current)) {
        input[key] = file.name;
        delete input[`${key}Data`];
        // A payroll receipt goes to its own folder.
        input[`${key}StorageKey`] = uploaded.current[key] ??=
          await saveAttachment(file, attachmentFolder(kind, input));
      }
      if (draftable) {
        if (keepDraft) input.draft = "1";
        // Confirming a draft is an edit that clears it; a new move confirmed has none.
        else if (target) input.draft = "";
        else delete input.draft;
      }
      const latest = latestDatabase();
      return target
        ? editEntry(
            latest,
            account,
            target.id,
            { ...input, toDate: date },
            lotId,
            reason.trim(),
          )
        : notes.reduce(
            (to, row) =>
              mutate(to, by, kind, { ...input, ...row }, lotId, date),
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
      `${keepDraft ? "เก็บร่างแล้ว" : confirming ? "ยืนยันแล้ว" : details ? "บันทึกสำเร็จ" : target ? "แก้แล้ว" : "จดแล้ว"}: ${titles[kind]}${notes.length > 1 ? ` ${notes.length} รายการ` : ""}${missing ? ` · ${missingText} ${missing} ช่อง` : ""}`,
    );
    if (details) {
      before.current = { values, date, lotId };
      relock();
    } else ws.closeDraft();
  };

  const dateField = (
    <FormField label="วันที่">
      {locked ? (
        <LockedValue>{fullDay(date)}</LockedValue>
      ) : (
        <DatePicker
          title="วันที่"
          max={today}
          value={date}
          onChange={setDate}
        />
      )}
    </FormField>
  );

  return (
    <Dialog
      size={size}
      // Not while saving: the save closes (or reopens) the form itself when it lands.
      onClose={saving ? () => {} : ws.closeDraft}
      title={`${target && !locked ? "แก้ไข: " : ""}${titles[kind]}${
        // A meat transfer has no lot picker: the title says which PO รมควัน.
        kind === "transfer" && lotId
          ? ` · เนื้อรมควัน ${db.lots.find((lot) => lot.id === lotId)?.poId ?? ""}`
          : ""
      }`}
      subtitle={[
        target &&
          `${locked ? "บันทึก" : "แก้ไขบันทึก"}ของ ${thaiDay(target.date)}`,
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
        {/* 「ตัวเลขสรุป」 is a strip over the fields, outside their scroll area: always seen. The
            expense and pay forms keep it as a rail on the right on desktop. */}
        {figures && (
          <FiguresPanel
            figures={figures}
            // จัดสรรสินค้า's groups (moved · source · destination) read as a column on a phone too.
            rail={kind === "transfer" && !lotId}
            // A rail form shows the strip only below desktop (phones and tablets).
            className={cn(
              "shrink-0 border-b border-border px-6.5 py-3 max-md:px-4",
              rail && "lg:hidden",
            )}
          />
        )}
        <div
          className={cn(
            "min-h-0 flex-auto scroll-area overflow-auto",
            rail &&
              "lg:grid lg:[scrollbar-gutter:auto] lg:grid-cols-[minmax(0,1fr)_17.5rem] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden",
          )}
        >
          <fieldset
            disabled={locked}
            aria-label={locked ? "ข้อมูลบันทึก (อ่านอย่างเดียว)" : undefined}
            className={cn(
              "m-0 flex min-w-0 flex-col gap-4 border-0 px-6.5 py-6 max-md:p-4",
              rail && "lg:scroll-area lg:overflow-auto",
              locked && lockedFields,
            )}
          >
            {asBranch && !target && (
              <Notice tone="warning" className="my-0 font-medium">
                บันทึกแทนสาขา{asBranch}
              </Notice>
            )}
            {draftOpen && !locked && (
              // What 「ยืนยันย้ายของ」 moves, before it is pressed.
              <div
                aria-label="สรุปก่อนยืนยันย้ายของ"
                className="rounded-md border border-border bg-bg px-4"
              >
                <ReadRow
                  label="ย้าย"
                  value={
                    [
                      values.item,
                      values.qty &&
                        `${qty(Number(values.qty))}${stock ? unitText(stock.item) : ""}`,
                    ]
                      .filter(Boolean)
                      .join(" ") || "—"
                  }
                />
                <ReadRow
                  label="จาก → ไป"
                  value={`${values.from ? placeName(db.config, values.from) : "—"} → ${values.to ? placeName(db.config, values.to) : "—"}`}
                />
              </div>
            )}
            {poPay && (
              <div
                aria-label="รายการค้างชำระ"
                className="rounded-md border border-border bg-bg px-4"
              >
                <ReadRow label="จ่ายให้" value={poPay.row.vendor || "—"} />
                <ReadRow
                  label="รายการ / เอกสาร"
                  value={poPay.row.reference || poPay.row.item || "—"}
                />
                <ReadRow label="ประเภท" value="ใบสั่งซื้อ" />
                <ReadRow label="วันที่" value={dateLabel(poPay.row.date)} />
                <ReadRow
                  label="ยอดค้าง"
                  value={
                    <span className="text-accent">
                      {baht(poPay.row.poAmount ?? 0)}
                    </span>
                  }
                />
                <ReadRow
                  label="คงเหลือ"
                  value={
                    <span className="text-warning">{baht(poPay.left)}</span>
                  }
                />
              </div>
            )}
            {poPay ? (
              // The date and the amount one under the other, the same width.
              <FormGrid data-cols={2} className="my-0 grid-cols-1 gap-y-3.5">
                {dateField}
                {shown.map((f, index) => (
                  <EntryFieldControl
                    key={f.key}
                    field={f}
                    locked={locked}
                    autoFocus={!index}
                    values={values}
                    set={set}
                    onFile={onFile}
                    onFileError={setError}
                  />
                ))}
              </FormGrid>
            ) : (
              <FieldSections
                shown={shown}
                narrow={size === "md"}
                when={
                  <>
                    {dateField}
                    {info.lot && (
                      <FormField
                        label={info.lot === "po" ? "PO เนื้อ" : "PO รมควัน"}
                      >
                        {locked ? (
                          <LockedValue>
                            {lotId &&
                              (db.lots.find((lot) => lot.id === lotId)?.poId ??
                                lotLabel(db, lotId))}
                          </LockedValue>
                        ) : (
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
                        )}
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
                      locked={locked}
                      autoFocus={first}
                      values={values}
                      set={set}
                      onFile={onFile}
                      onFileError={setError}
                    />
                  )
                }
              />
            )}
            {askReason && !locked && (
              <ReasonField
                label="เหตุผลที่แก้"
                hint="ใส่เหตุผลที่แก้รายการของวันก่อนหน้า"
                value={reason}
                onChange={setReason}
              />
            )}
          </fieldset>
          {figures && rail && (
            <FiguresPanel
              rail
              figures={figures}
              className="p-6.5 max-lg:hidden lg:scroll-area lg:overflow-auto lg:border-l lg:border-border"
            />
          )}
        </div>
        {locked && !target && removable ? (
          // A read-only view of a note shown as another's form (a payment as the expense
          // form): only its 「ลบ」.
          <FormFooter stack={size === "md"}>
            <Button
              variant="danger"
              icon={<Trash2 size={16} />}
              onClick={() => {
                ws.closeDraft();
                ws.setDeleting(removable);
              }}
            >
              ลบ
            </Button>
          </FormFooter>
        ) : locked && target ? (
          // The header's ✕ closes the details.
          <FormFooter stack={size === "md"}>
            {attached && (
              <AttachmentButton
                action="view"
                label="เปิดเอกสาร"
                name={attached}
                data={target.values[`${file.key}Data`]}
                storageKey={target.values[`${file.key}StorageKey`]}
              />
            )}
            {!voidBlock(db, target, account) && (
              <Button
                variant="danger"
                icon={<Trash2 size={16} />}
                onClick={() => {
                  ws.closeDraft();
                  ws.setDeleting(target);
                }}
              >
                ลบ
              </Button>
            )}
            {!editBlock(db, target, account) && (
              <Button
                variant="primary"
                icon={<Pencil size={16} />}
                onClick={() => setLocked(false)}
              >
                แก้ไข
              </Button>
            )}
          </FormFooter>
        ) : locked ? null : (
          <FormFooter
            stack={size === "md"}
            missing={
              // A PO's payment has one amount, blocked until valid: no count to show.
              !poPay && !blocked && core.length
                ? notes.reduce(
                    (a, row) =>
                      a +
                      core.filter((f) => !(row[f.key] ?? values[f.key])).length,
                    0,
                  )
                : undefined
            }
          >
            <Button
              tone="danger"
              variant="link"
              className="min-h-11 px-2"
              disabled={saving}
              onClick={details ? cancelEdit : ws.closeDraft}
            >
              ยกเลิก
            </Button>
            {draftable ? (
              <>
                <Button
                  disabled={saving || draftBlocked}
                  onClick={() => save(true)}
                >
                  เก็บร่าง
                </Button>
                <Button
                  tone="success"
                  type="submit"
                  variant="primary"
                  disabled={saving || blocked}
                >
                  {saving && <Spinner />}
                  ยืนยันย้ายของ
                </Button>
              </>
            ) : (
              <SaveButton saving={saving} disabled={blocked} />
            )}
          </FormFooter>
        )}
      </form>
      {/* Over the footer: outside the dialog the backdrop would hide them. A refused save
       *  stays red until closed or saved again. The workspace's toast is copied in only while
       *  the details are shown (a save there): over a form being jotted it would double the
       *  shell's own. */}
      <WorkspaceToast
        ws={locked ? ws : { ...ws, toast: { ...ws.toast, message: "" } }}
        className="absolute inset-x-4 bottom-24 z-10 max-md:bottom-36"
      >
        <Toast
          tone="danger"
          className="my-0 shadow-lg"
          message={error}
          onClose={() => setError("")}
        />
      </WorkspaceToast>
    </Dialog>
  );
}

/** What a gift-box form takes per person; its other fields are shared by every note. */
const isGiftKey = (key: string) =>
  key === "influencer" || key === "shippingFee" || isProductKey(key);

/** 「ตัวเลขสรุป」 of a gift-box form: the people typed so far and what they get in all. */
function giftFigures(rows: Values[], list: Product[]): Figures {
  const fees = rows.reduce((a, row) => a + (Number(row.shippingFee) || 0), 0);
  return {
    rows: [
      { label: "จำนวนคน", value: `${qty(rows.length)} คน` },
      ...list.map((product) => ({
        label: list.length > 1 ? product.name : "กล่องที่แจก",
        value: `${qty(rows.reduce((a, row) => a + productQty(product, row), 0))} ${product.unit}`,
      })),
      {
        label: "ค่าส่ง",
        value: baht(fees),
        rule: true,
        tone: "danger" as const,
      },
    ],
  };
}

/** A gift-box form's people: rows of [name | a count per product | shipping fee | remove],
 *  the name on its own line below md. A row left wholly empty is not saved.
 *  shortcut: every count shares one line, so past three products the columns get narrow at
 *  390px; wrap them when a shop lists that many. */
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
  return (
    <div className="col-span-full flex flex-col gap-3">
      {rows.map((row, index) => (
        <div
          key={index}
          role="group"
          aria-label={`คนที่ ${index + 1}`}
          style={{ "--n": rowFields.length - 1 } as CSSProperties}
          className="grid grid-cols-[repeat(var(--n),minmax(0,1fr))_auto] items-end gap-2 border-border max-md:not-first:border-t max-md:not-first:pt-3 md:grid-cols-[minmax(0,1fr)_repeat(var(--n),5.5rem)_auto]"
        >
          {rowFields.map((f) => {
            const value = row[f.key] ?? "";
            const name = f.key === "influencer";
            return (
              <label
                key={f.key}
                onClick={controlOnly}
                className={fieldClassName(
                  false,
                  name ? "max-md:col-[1/-2]" : "max-md:order-last",
                )}
              >
                {/* From md up the first row's labels head the columns. */}
                <span className={cn(index > 0 && "md:sr-only")}>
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
                    f.core && !value && "border-warning/60 bg-warning-subtle",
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
          })}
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
  const signed = (x: number) => `${x < 0 ? "−" : ""}${qty(Math.abs(x))}`;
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
                    ไม่ตัดอัตโนมัติ · ชั่งแล้วกรอกน้ำหนักที่ใช้ไปเองในหน้าสต๊อก
                  </span>
                ) : (
                  <>
                    <span className="text-right text-text-secondary">
                      ตัด {qty(line.take)} {line.unit}
                    </span>
                    <span
                      className={cn(
                        "text-right font-medium",
                        line.left < 0 && "text-danger",
                      )}
                    >
                      เหลือ {signed(line.left)} {line.unit}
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

type Line = { poLotId: string; kg: string };
/** A `poLines` value as the form holds it: rows whose PO or kg may still be empty. */
function formLines(json = ""): Line[] {
  try {
    const rows: unknown = JSON.parse(json || "[]");
    if (Array.isArray(rows))
      return rows.map((row) => ({
        poLotId: String(row?.poLotId ?? ""),
        kg: String(row?.kg ?? ""),
      }));
  } catch {}
  return [];
}
/** A dispatch's PO เนื้อ lines against its dispatchKg. `gap` is why it may not be saved, ""
 *  when it may: every line has a PO and a kg, and they add up (`mutate` refuses the rest).
 *  An empty dispatchKg becomes the lines' total (mutate fills it in). */
function lineCheck(values: Values) {
  const rows = formLines(values.poLines);
  const total = rows.reduce((a, row) => a + (Number(row.kg) || 0), 0);
  const target = Number(values.dispatchKg) || 0;
  const left = target - total;
  const even = !target || Math.abs(left) < 0.005;
  const gap = !rows.length
    ? "ยังไม่ได้เลือก PO เนื้อ"
    : even
      ? rows.every((row) => row.poLotId && row.kg.trim())
        ? ""
        : "บรรทัด PO เนื้อยังไม่ครบ"
      : left > 0
        ? `ขาด ${kgText(left)}`
        : `เกิน ${kgText(-left)}`;
  return { total, target, gap };
}

/** 「ตัวเลขสรุป」 of a payment of one PO: what it leaves owed on that PO. */
const poPayFigures = (left: number, amount: number): Figures => ({
  rows: [
    { label: "ยอดจ่ายครั้งนี้", value: baht(amount), tone: "accent" },
    {
      label: "คงเหลือก่อนจ่าย",
      value: baht(left),
      rule: true,
      tone: "warning",
    },
    {
      label: "คงเหลือหลังจ่าย",
      value: baht(left - amount),
      // Still owed amber, paid off blue (a balance), overpaid red.
      tone:
        left - amount >= 0.005
          ? "warning"
          : left - amount <= -0.005
            ? "danger"
            : "accent",
    },
  ],
});

/** 「ตัวเลขสรุป」 for a note, worked out from what is typed so far; `null` for a kind with
 *  nothing to work out (it gets no rail). */
function noteFigures(
  kind: NoteKind,
  db: Database,
  lotId: string,
  v: Values,
  target?: Entry,
  /** จัดสรรสินค้า (no lot): every item's balance at each place, without this note. */
  stock?: { item: InventoryItem; at: Record<string, number> } | null,
): Figures | null {
  const typed = (key: string) => v[key] && Number.isFinite(Number(v[key]));
  if (kind === "transfer" && !lotId) {
    // As the pay form's: the quantity moved, then what the source and the destination hold
    // now and after it. Every row always shows, 「—」 until the fields it needs are filled.
    const moved = Number(v.qty) > 0 ? Number(v.qty) : null;
    const unit = stock ? unitText(stock.item) : "";
    // Short labels that never wrap mid-word: the place is in the field beside them.
    const side = (name: string, place: string, sign: 1 | -1): Figure[] => {
      const now =
        stock && places.includes(place) ? (stock.at[place] ?? 0) : null;
      const after = now === null || moved === null ? null : now + sign * moved;
      return [
        {
          label: `${name} มีอยู่`,
          value: now === null ? "—" : `${qty(now)}${unit}`,
          rule: true,
        },
        {
          label: `${name} หลังย้าย`,
          // The source must hold what leaves it (`blocked`).
          value:
            after === null
              ? "—"
              : sign < 0 && moved! - now! > 1e-9
                ? "ไม่เพียงพอ"
                : `${qty(after)}${unit}`,
          // Down red, up green.
          tone: after === null ? undefined : sign < 0 ? "danger" : "success",
        },
      ];
    };
    return {
      rows: [
        {
          label: "จำนวนที่ย้าย",
          value: moved === null ? "—" : `${qty(moved)}${unit}`,
          tone: moved === null ? undefined : "accent",
        },
        ...side("ต้นทาง", v.from, -1),
        ...side("ปลายทาง", v.to, 1),
      ],
    };
  }
  if (kind === "dispatch") {
    // Whether the PO เนื้อ lines add up, and what the PO รมควัน has room for.
    const lines = lineCheck(v);
    const kg = lines.target;
    const room = lotId ? remainingKg(db, lotId, target?.id) : null;
    return {
      rows: [
        { label: "น้ำหนักรวมจาก PO เนื้อ", value: kgText(lines.total) },
        { label: "น้ำหนักที่ส่ง", value: kg ? kgText(kg) : "—" },
        {
          label: "ส่วนต่าง",
          value: lines.gap || "ครบ",
          tone: lines.gap ? "warning" : "success",
        },
        {
          label: "PO รมควันรับได้อีก",
          value: room === null ? "—" : kgText(room),
          rule: true,
        },
        {
          label: "คงเหลือหลังส่งรอบนี้",
          value: room === null ? "—" : kgText(room - kg),
          tone: room !== null && room - kg < 0 ? "warning" : undefined,
        },
      ],
      note:
        lotId && v.dispatchKg ? capacityWarning(db, lotId, kg, target?.id) : "",
    };
  }
  if (kind === "cmReceive" || kind === "smoked") {
    // A round step: a receipt against what was sent, a smoked weight's waste.
    const round = lotId
      ? roundsOf(db, lotId).find((r) => r.dispatch.id === v.dispatchId)
      : undefined;
    if (!round)
      return { rows: [], note: "ตัวเลขจะขึ้นเมื่อเลือกรอบส่งไปรมควัน" };
    if (kind === "cmReceive") {
      const got = typed("receivedKg") ? Number(v.receivedKg) : null;
      const diff = got === null ? 0 : got - round.sentKg;
      const same = Math.abs(diff) < 0.005;
      return {
        rows: [
          { label: "น้ำหนักที่ส่งรอบนี้", value: kgText(round.sentKg) },
          { label: "น้ำหนักรับจริง", value: got === null ? "—" : kgText(got) },
          {
            label: "ส่วนต่างจากที่ส่ง",
            value:
              got === null
                ? "—"
                : same
                  ? "ตรงกัน"
                  : `${diff > 0 ? "+" : "−"}${kgText(Math.abs(diff))}`,
            tone: got === null ? undefined : same ? "success" : "warning",
            rule: true,
          },
        ],
      };
    }
    // The base: what Chef House received this round, else what was sent.
    const base = round.received ? round.receivedKg : round.sentKg;
    const smoked = typed("smokedKg") ? Number(v.smokedKg) : null;
    const waste = smoked === null ? 0 : base - smoked;
    return {
      rows: [
        {
          label: round.received
            ? "น้ำหนักที่ Chef House รับ"
            : "น้ำหนักที่ส่งรอบนี้",
          value: kgText(base),
        },
        {
          label: "น้ำหนักหลังรมควัน",
          value: smoked === null ? "—" : kgText(smoked),
        },
        {
          label: "Waste",
          value: smoked === null ? "—" : kgText(waste),
          rule: true,
        },
        {
          label: "Waste %",
          value:
            smoked === null || base <= 0
              ? "—"
              : `${qty((waste / base) * 100)}%`,
        },
      ],
    };
  }
  if (kind === "expense") {
    const { sku } = skuTyped(v.itemType)
      ? skuFor(db, v.item ?? "", target?.values, v.itemType === ingredientType)
      : { sku: "" };
    return {
      rows: [
        { label: "รหัส", value: sku || "—" },
        {
          label: "รายการนี้",
          value: !sku ? "—" : "จากคลังสินค้า",
        },
      ],
      note:
        sku || !skuTyped(v.itemType)
          ? ""
          : "เลือกรายการที่สร้างไว้ในหน้าคลังสินค้า",
    };
  }
  if (kind === "pay") {
    const amount = Number(v.amount) || 0;
    // No supplier yet: only the bill typed on this payment is owed.
    const balance = v.supplier
      ? supplierBalances(db).find((b) => b.supplier === v.supplier)
      : undefined;
    // An edit: the saved balance already counts this payment (and its bill), so take the
    // saved one back out before laying what is typed over it.
    const own =
      balance && target?.values.supplier === v.supplier
        ? (Number(target.values.amount) || 0) -
          (Number(target.values.fullAmount) || 0)
        : 0;
    const before = (balance?.left ?? 0) + own + (Number(v.fullAmount) || 0);
    const after = before - amount;
    return {
      rows: [
        {
          label: "ยอดจ่ายครั้งนี้",
          value: baht(amount),
          tone: "danger" as const,
        },
        {
          label: `ยอดค้างจ่าย${v.supplier ? ` ${v.supplier}` : ""} ก่อนจ่าย`,
          value: baht(before),
          rule: true,
          tone: "danger" as const,
        },
        {
          label: "ยอดค้างจ่ายหลังจ่าย",
          value: baht(after),
          tone: after > 0 ? "warning" : "success",
        },
      ],
    };
  }
  return null;
}

/** A dispatch's PO เนื้อ lines: rows of [PO | kg | remove]. A PO picked fills its kg with what
 *  it still holds, up to what the dispatch still lacks (`prefillLineKg`); a PO is picked once.
 *  Whether they add up is in the rail. */
function PoLinesControl({
  field: f,
  db,
  values,
  set,
  exceptId,
}: {
  field: Field;
  db: Database;
  values: Values;
  set: (key: string, value: string) => void;
  /** The dispatch being edited: its own lines do not count against a PO. */
  exceptId?: string;
}) {
  const rows = formLines(values[f.key]);
  const write = (next: Line[]) =>
    set(f.key, next.length ? JSON.stringify(next) : "");
  const held = (id: string) => poInfo(db, id, exceptId).heldKg;
  // Of the PO the field offers (the Lot's kind of meat), one with nothing left is not, unless
  // a line already names it.
  const offered = new Set(f.options?.map((option) => option.value));
  const archived = archivedLots(db);
  const pos = purchaseLots(db)
    .reverse()
    .filter(
      (lot) =>
        (offered.has(lot.id) &&
          !archived.has(lot.id) &&
          held(lot.id) > 0.005) ||
        rows.some((row) => row.poLotId === lot.id),
    );
  const label = (id: string) => `${lotLabel(db, id)} · ${qty(held(id))} กก.`;
  const pick = (index: number, poLotId: string) => {
    const kg = poLotId
      ? kgValue(
          prefillLineKg(
            db,
            poLotId,
            rows.filter((_, i) => i !== index),
            Number(values.dispatchKg) || null,
            exceptId,
          ),
        )
      : "";
    write(rows.map((row, i) => (i === index ? { poLotId, kg } : row)));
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
              value={row.poLotId}
              className={cn(!row.poLotId && empty)}
              onChange={(value) => pick(index, value)}
              options={[
                ...(row.poLotId && !pos.some((lot) => lot.id === row.poLotId)
                  ? [{ value: row.poLotId, label: lotLabel(db, row.poLotId) }]
                  : []),
                ...pos
                  .filter(
                    (lot) =>
                      lot.id === row.poLotId ||
                      !rows.some((other) => other.poLotId === lot.id),
                  )
                  .map((lot) => ({ value: lot.id, label: label(lot.id) })),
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
        {rows.length < pos.length && (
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
