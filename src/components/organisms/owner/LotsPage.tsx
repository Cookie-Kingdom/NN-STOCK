"use client";

import { ChevronDown } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Badge } from "@/components/atoms/Badge";
import { Button } from "@/components/atoms/Button";
import { CountPill } from "@/components/atoms/CountPill";
import { MissingMark } from "@/components/atoms/MissingMark";
import { Panel } from "@/components/atoms/Panel";
import { ScrollX } from "@/components/atoms/ScrollX";
import { AttachmentButton } from "@/components/molecules/AttachmentButton";
import { DocumentPrintButton } from "@/components/molecules/DocumentPrintButton";
import { ConfirmDialog } from "@/components/molecules/ConfirmDialog";
import { EditCell } from "@/components/molecules/EditCell";
import { EmptyState } from "@/components/molecules/EmptyState";
import { Notice } from "@/components/molecules/Notice";
import { SegmentedChoice } from "@/components/molecules/SegmentedChoice";
import { RowEditActions } from "@/components/molecules/RowEditActions";
import { StatusTile } from "@/components/molecules/StatusTile";
import { LotActions, PoNumber } from "@/components/organisms/owner/LotActions";
import { GoodsReceiptDialog } from "@/components/organisms/shared/GoodsReceiptDialog";
import { QuotationDialog } from "@/components/organisms/shared/QuotationDialog";
import { NoteRow } from "@/components/organisms/shared/NoteRow";
import { grid, td, th } from "@/components/organisms/shared/tableCell";
import {
  packingListRows,
  purchaseOrderRows,
  smokeOrderPrintRows,
  transportDocumentRows,
  transportDocumentTitle,
} from "@/components/organisms/shared/documentRows";
import { lotLabel, lotMeat } from "@/components/organisms/shared/noteText";
import { useNoteEdit } from "@/components/organisms/shared/useEntryActions";
import { type RowEdit } from "@/components/organisms/shared/useRowEdit";
import { useSaveMutation } from "@/components/organisms/shared/useSaveMutation";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { dateLabel, plainNumber } from "@/lib/format";
import { attachmentsOf } from "@/lib/attachment-name";
import { latestDatabase } from "@/lib/persistence";
import {
  archivedLots,
  dispatchLines,
  editBlock,
  entries,
  invoiceLineTerms,
  invoiceOf,
  kindsForPage,
  ledgerRows,
  lineMeatType,
  lotInfo,
  sameKg,
  lotLines,
  meatTypeName,
  missingKeys,
  missingText,
  mutate,
  poInfo,
  poTerms,
  purchaseLots,
  shipments,
  titles,
  visibleNotes,
  type Entry,
  type Lot,
  type NoteKind,
  type OrderLine,
  type Round,
  type RoundKind,
  type Values,
} from "@/lib/store";
import { Money, Quantity, Weight } from "@/lib/units";
import { cn } from "@/lib/utils";

/** A figure the web cannot work out until more is jotted. */
const unknown = <MissingMark>ยังคิดไม่ได้</MissingMark>;

const Small = ({ children }: { children: ReactNode }) => (
  <small className="text-caption font-normal text-text-secondary">
    {children}
  </small>
);

const Fact = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="min-w-0">
    <dt className="text-caption text-text-secondary">{label}</dt>
    <dd className="m-0 font-semibold [overflow-wrap:anywhere] tabular-nums">
      {children}
    </dd>
  </div>
);

/** A weight; a negative one is red. `signed`: a difference, which says how far below zero. */
const Kg = ({ value, signed }: { value: Quantity; signed?: boolean }) => (
  <span className={cn(value.isNegative() && "text-danger")}>
    {value.format({ signed })}
  </span>
);

/** The page's props, plus what this page lets the account jot. */
type Props = { ws: Workspace; can: (kind: NoteKind) => boolean };

/** Tabs over the list at the left show one group at a time: PO เนื้อ, PO รมควัน, ใบรับสินค้า or
 *  ใบเสนอราคา. The page opens on the newest PO เนื้อ (else PO รมควัน); each PO's 「เอกสาร」
 *  row has a button per file attached to its notes, named by the file.
 *  A PO tab lists its POs as cards, each with its 「Archive」 / 「Unarchive」 (asked first), and
 *  opens the one picked at the right (the tab's newest live PO until one is picked); the
 *  ใบรับสินค้า and ใบเสนอราคา tabs list the saved documents, each opening its dialog, with a hint
 *  at the right.
 *  Under 1000px the page opens on the cards and shows a PO only once one is picked; the list
 *  then folds to that card and 「เปลี่ยน PO」 brings the tabs back. Every form of the page is a
 *  button where it belongs: the three create buttons at the top, a round and the Chef House
 *  invoice on a PO รมควัน, each round's three steps in its card, the waste and the Foodiva
 *  invoice on a PO เนื้อ. A PO flagged `old` (carried over from the old workbook) is on no page.
 *  An archived one (V2-DOC-05) folds under 「Archived (n)」 at the end of its own tab's list,
 *  and opens with nothing to jot on it. A Manager reads the page:
 *  all it jots here is a PO's payment (「จ่ายเงิน」). */
export function LotsPage({ ws }: { ws: Workspace }) {
  const { db, account } = ws;
  const [picked, setPicked] = useState(ws.focusLot);
  const kinds = kindsForPage(account, "lots");
  const can = (kind: NoteKind) => kinds.includes(kind);
  const archived = archivedLots(db);
  // Newest first.
  const mine = (lot: Lot) => !lot.old && !archived.has(lot.id);
  const lots = shipments(db).filter(mine).toReversed();
  const pos = purchaseLots(db).filter(mine).toReversed();
  const shelved = [...purchaseLots(db), ...shipments(db)]
    .filter((lot) => !lot.old && archived.has(lot.id))
    .toReversed();
  // Saved ใบรับสินค้า, newest first: a document of their own, on no PO.
  const receipts = can("goodsReceipt")
    ? visibleNotes(db, account).filter((e) => e.kind === "goodsReceipt")
    : [];
  // Saved ใบเสนอราคา, the same way (2026-12-10).
  const quotations = can("quotation")
    ? visibleNotes(db, account).filter((e) => e.kind === "quotation")
    : [];
  // The tab pressed, or the one of the PO picked or sent to from another page.
  const [chosen, setTab] = useState<Group | undefined>(() => {
    const sent = [...lots, ...pos, ...shelved].find(
      (item) => item.id === ws.focusLot,
    );
    return sent && groupOf(sent);
  });
  // Until then the tab of the PO the page opens on (the newest PO เนื้อ, else PO รมควัน;
  // 2026-12-18), so a first PO saved shows as before.
  const newest = pos[0] ?? lots[0] ?? shelved[0];
  const tab: Group =
    chosen ??
    (newest
      ? groupOf(newest)
      : receipts.length
        ? "receipt"
        : quotations.length
          ? "quotation"
          : "lot");
  // The tab's live POs, and its archived ones folded at the end of its list.
  const live = tab === "lot" ? lots : tab === "po" ? pos : [];
  const folded = shelved.filter(
    (item) => tab !== "receipt" && groupOf(item) === tab,
  );
  // Nothing picked, or the one picked was deleted: the tab's newest live PO, never an archived one.
  const lot =
    [...live, ...folded].find((item) => item.id === picked) ?? live[0];
  // An archived PO is jotted on no more.
  const canOn = lot && archived.has(lot.id) ? () => false : can;
  // A phone opens on the cards (no PO shown until one is picked), unless sent to a PO.
  const [browsing, setBrowsing] = useState(!ws.focusLot);
  const [archOpen, setArchOpen] = useState(!!lot && archived.has(lot.id));
  /** The ใบรับสินค้า open: a saved one's id, "" for a new one, null for none. */
  const [receiving, setReceiving] = useState<string | null>(null);
  /** The ใบเสนอราคา open, the same way. */
  const [quoting, setQuoting] = useState<string | null>(null);
  const listing = browsing || !lot;

  const actions = (can("purchase") ||
    can("smokeOrder") ||
    can("goodsReceipt") ||
    can("quotation")) && (
    <div className="flex flex-wrap gap-2 max-sm:[&>button]:flex-1">
      {can("purchase") && (
        <Button variant="primary" onClick={() => ws.jot({ kind: "purchase" })}>
          + สร้าง PO เนื้อ
        </Button>
      )}
      {can("smokeOrder") && (
        <Button
          variant="primary"
          onClick={() => ws.jot({ kind: "smokeOrder" })}
        >
          + สร้าง PO รมควัน
        </Button>
      )}
      {can("goodsReceipt") && (
        <Button variant="primary" onClick={() => setReceiving("")}>
          + สร้างใบรับสินค้า
        </Button>
      )}
      {receiving !== null && (
        <GoodsReceiptDialog
          // Another receipt is another form.
          key={receiving}
          ws={ws}
          entryId={receiving || undefined}
          onClose={() => setReceiving(null)}
        />
      )}
      {can("quotation") && (
        <Button variant="primary" onClick={() => setQuoting("")}>
          + สร้างใบเสนอราคา
        </Button>
      )}
      {quoting !== null && (
        <QuotationDialog
          key={quoting}
          ws={ws}
          entryId={quoting || undefined}
          onClose={() => setQuoting(null)}
        />
      )}
    </div>
  );
  // The saved documents the tab lists, if it is a document's tab.
  const papers =
    tab === "receipt" ? receipts : tab === "quotation" ? quotations : null;
  if (
    !lots.length &&
    !pos.length &&
    !shelved.length &&
    !receipts.length &&
    !quotations.length
  )
    return (
      <div className="flex flex-col gap-4">
        {actions}
        <EmptyState
          text={`ยังไม่มี PO รมควันและ PO เนื้อ${actions ? " สร้างได้จากปุ่มด้านบน" : ""}`}
        />
      </div>
    );

  // A card: pressing it opens the PO; its 「Archive」 / 「Unarchive」 sits on the right.
  // `count`: what the PO still lacks, centred on the card's height beside its 「Archive」.
  const item = (
    item: Lot,
    warning: boolean,
    status: ReactNode,
    count?: ReactNode,
  ) => (
    <div
      key={item.id}
      data-lot={item.id}
      data-tone={warning ? "warning" : "ok"}
      className={cn(
        "flex shrink-0 items-center gap-2 rounded-md border-l-3 pr-2 -outline-offset-2 outline-transparent transition-[background-color,outline-color] duration-(--motion-fast) ease-(--ease-standard) has-[[aria-pressed=true]]:outline-2 has-[[aria-pressed=true]]:outline-accent",
        warning ? "border-l-warning bg-warning-subtle" : "border-l-success",
        // A phone with a PO open: the list folds to its card.
        !listing && item.id !== lot?.id && "max-[1000px]:hidden",
        // A phone that has picked nothing yet marks no card as the one open.
        browsing && !picked && "max-[1000px]:outline-transparent!",
      )}
    >
      <button
        type="button"
        aria-pressed={item.id === lot?.id}
        onClick={() => {
          setPicked(item.id);
          // The PO picked keeps its tab when another group gets a new PO.
          setTab(tab);
          setBrowsing(false);
          if (archived.has(item.id)) setArchOpen(true);
        }}
        className="group flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md py-2 pl-2.25 text-left outline-focus-ring focus-visible:outline-2 max-[1000px]:min-h-14 max-[1000px]:py-2.5"
      >
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
            <strong className="font-semibold whitespace-nowrap transition-colors duration-(--motion-fast) ease-(--ease-standard) group-hover:text-accent">
              {item.poId}
            </strong>
            {lotMeat(db, item.id) && (
              <span className="text-caption text-text-secondary min-[1000px]:basis-full">
                {item.kind === "shipment"
                  ? lotLines(db, item.id)
                      .map((line) => smokeLineName(db.config, line))
                      .join(", ")
                  : lotMeat(db, item.id)}
              </span>
            )}
          </span>
          <span
            className={cn(
              "flex items-center gap-1.5 text-caption whitespace-nowrap tabular-nums",
              warning ? "text-warning" : "text-text-secondary",
            )}
          >
            {status}
          </span>
        </span>
        {count}
      </button>
      <ArchiveControl ws={ws} lot={item} archiveId={archived.get(item.id)} />
    </div>
  );
  const notes = visibleNotes(db, account).filter((e) => e.lotId === lot?.id);

  const poItem = (po: Lot) => {
    const empty = missingKeys(
      entries(db, "purchase", po.id).at(-1)?.values ?? {},
    ).length;
    const info = poInfo(db, po.id);
    return item(
      po,
      empty > 0 || info.wastePending,
      <>
        {empty
          ? `${missingText} ${empty} ช่อง`
          : `ฝากไว้ ${info.heldKg.format()}`}
        {info.wastePending && (
          <span
            className="size-2 rounded-full bg-warning"
            role="img"
            aria-label="เนื้อรอรับ"
          />
        )}
      </>,
    );
  };
  const lotItem = (lot: Lot) => {
    const { yellow, remainingKg } = lotInfo(db, lot.id);
    return item(
      lot,
      yellow > 0,
      <>
        {remainingKg.isNegative() ? "เกิน" : "เหลือ"}{" "}
        {remainingKg.abs().format()}
      </>,
      yellow > 0 && (
        <CountPill aria-label={`${missingText} ${yellow} อย่าง`}>
          {yellow}
        </CountPill>
      ),
    );
  };

  return (
    <div className="flex flex-col gap-4">
      {actions}
      <SegmentedChoice
        label="กลุ่ม PO"
        value={tab}
        onChange={(next) => {
          setTab(next);
          // Another tab opens its own newest PO, folded archive, and on a phone its cards.
          setPicked("");
          setArchOpen(false);
          setBrowsing(true);
        }}
        className={cn(
          // Never wraps: its natural width on a wide screen, equal parts on a narrow one; under sm
          // the four tabs size to their labels in smaller type, so they fit a 375px phone.
          "flex-nowrap self-start max-[1000px]:w-full [&>button]:whitespace-nowrap max-[1000px]:[&>button]:flex-1 max-sm:[&>button]:flex-auto max-sm:[&>button]:px-1 max-sm:[&>button]:text-caption",
          // A phone with a PO open: 「เปลี่ยน PO」 brings the tabs back.
          !listing && "max-[1000px]:hidden",
        )}
        options={[
          { value: "po", label: `PO เนื้อ (${pos.length})` },
          { value: "lot", label: `PO รมควัน (${lots.length})` },
          ...(can("goodsReceipt")
            ? [
                {
                  value: "receipt" as const,
                  label: `ใบรับสินค้า (${receipts.length})`,
                },
              ]
            : []),
          ...(can("quotation")
            ? [
                {
                  value: "quotation" as const,
                  label: `ใบเสนอราคา (${quotations.length})`,
                },
              ]
            : []),
        ]}
      />
      <div className="grid grid-cols-[280px_minmax(0,1fr)] items-start gap-6 max-[1000px]:grid-cols-1 max-md:gap-4">
        <Panel
          flush
          aria-label="รายการ PO รมควัน และ PO เนื้อ"
          className="flex flex-col gap-0.5 p-2"
        >
          <div className="flex flex-col gap-2 pb-1 empty:hidden">
            {!listing && (
              <div className="flex items-center justify-between gap-2 pl-1 min-[1000px]:hidden">
                <span className="text-caption font-medium text-text-secondary">
                  {groupLabel[tab]}
                </span>
                <Button variant="text" onClick={() => setBrowsing(true)}>
                  เปลี่ยน PO
                </Button>
              </div>
            )}
            {!(papers ?? [...live, ...folded]).length && (
              <p className="m-0 px-2 py-3 text-caption text-text-secondary">
                ยังไม่มี{groupLabel[tab]}
              </p>
            )}
          </div>
          {live.map(tab === "po" ? poItem : lotItem)}
          {papers?.map((e) => (
            // A card that opens its document; it has no panel of its own on the right.
            <button
              key={e.id}
              type="button"
              data-receipt={tab === "receipt" ? e.id : undefined}
              data-quotation={tab === "quotation" ? e.id : undefined}
              onClick={() =>
                (tab === "receipt" ? setReceiving : setQuoting)(e.id)
              }
              className="group flex min-h-11 shrink-0 cursor-pointer flex-col rounded-md border-l-3 border-l-border-strong py-2 pr-2 pl-2.25 text-left outline-focus-ring focus-visible:outline-2 max-[1000px]:min-h-14 max-[1000px]:py-2.5"
            >
              <strong className="font-semibold whitespace-nowrap transition-colors duration-(--motion-fast) ease-(--ease-standard) group-hover:text-accent">
                {e.values.receiptNumber ?? e.values.quotationNumber}
              </strong>
              <span className="text-caption text-text-secondary">
                {[e.values.vendor ?? e.values.customer, dateLabel(e.date)]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </button>
          ))}
          {folded.length > 0 && (
            <details
              className="group shrink-0"
              open={archOpen}
              onToggle={(e) => setArchOpen(e.currentTarget.open)}
            >
              <summary
                className={cn(
                  "flex min-h-11 cursor-pointer list-none items-center gap-1 px-3 pt-2 pb-1 text-caption font-medium whitespace-nowrap text-text-secondary outline-focus-ring hover:text-accent focus-visible:outline-2 [&::-webkit-details-marker]:hidden",
                  !listing && "max-[1000px]:hidden",
                )}
              >
                <ChevronDown
                  size={16}
                  aria-hidden
                  className="transition-transform group-open:rotate-180"
                />
                Archived ({folded.length})
              </summary>
              <div className="flex flex-col gap-0.5">
                {folded.map(tab === "po" ? poItem : lotItem)}
              </div>
            </details>
          )}
        </Panel>
        {papers && (
          // A document opens in its dialog, so the right only says so; a phone has the cards alone.
          <EmptyState
            className="max-[1000px]:hidden"
            text={
              papers.length
                ? `กดการ์ด${groupLabel[tab]}เพื่อเปิดเอกสาร`
                : `ยังไม่มี${groupLabel[tab]} สร้างได้จากปุ่มด้านบน`
            }
          />
        )}
        {lot && (
          // key: picking another PO re-mounts the panel, so its content fades in.
          // A wide screen: the PO's notes sit beside its figures, not under them.
          <Panel
            key={lot.id}
            flush
            aria-label={lot.poId}
            className={cn(
              "animate-fade-in overflow-hidden min-[1700px]:grid min-[1700px]:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]",
              // A phone picking another PO: the list takes the screen, the open PO steps aside.
              browsing && "max-[1000px]:hidden",
            )}
          >
            <div className="flex flex-col gap-4 border-b border-border p-5 last:border-b-0 max-md:px-4 min-[1700px]:border-r min-[1700px]:border-b-0 min-[1700px]:last:col-span-full min-[1700px]:last:border-r-0">
              {lot.kind ? (
                <LotHead ws={ws} can={canOn} lot={lot} />
              ) : (
                <PoHead ws={ws} can={canOn} po={lot} />
              )}
            </div>
            {notes.length > 0 && (
              <section aria-labelledby="lot-log" className="min-w-0">
                <div className="border-b border-border px-5 pt-5 pb-3 max-md:px-4">
                  <h3 id="lot-log" className={section}>
                    บันทึกของ PO นี้ ({notes.length})
                  </h3>
                  <p className="m-0 mt-0.5 text-caption text-text-secondary">
                    ทุกอย่างที่จดไว้ใน PO นี้ กดที่แถวเพื่อดูรายละเอียด
                    {account.role !== "manager" && " แก้ไข หรือลบ"}
                  </p>
                </div>
                {notes.map((e) => (
                  <NoteRow key={e.id} entry={e} ws={ws} dated />
                ))}
              </section>
            )}
          </Panel>
        )}
      </div>
    </div>
  );
}
type Group = "po" | "lot" | "receipt" | "quotation";
const groupLabel: Record<Group, string> = {
  po: "PO เนื้อ",
  lot: "PO รมควัน",
  receipt: "ใบรับสินค้า",
  quotation: "ใบเสนอราคา",
};
/** A PO's tab, archived or not. */
const groupOf = (item: Lot): Group => (item.kind ? "lot" : "po");
const title = "flex flex-wrap items-center gap-x-3 gap-y-2";
const facts =
  "m-0 grid grid-cols-[repeat(auto-fill,minmax(130px,1fr))] gap-x-5 gap-y-3";
const section = "m-0 text-body font-semibold";
const buttons = "flex flex-wrap gap-2 max-sm:[&>button]:flex-1";

/** One view button per file attached to a note of the PO `lotId` (its invoice, …) or to a
 *  payment that went to it (its receipt, `payNotes`), named by the file (2026-12-18). */
const attachedFiles = (ws: Workspace, lotId: string) =>
  [
    ...visibleNotes(ws.db, ws.account).filter((e) => e.lotId === lotId),
    ...(ledgerRows(ws.db).find((row) => row.origin === "po" && row.id === lotId)
      ?.payNotes ?? []),
  ].flatMap((e) =>
    attachmentsOf(e.values).map((file, i) => (
      <AttachmentButton
        key={`${e.id}-${i}`}
        action="view"
        label={file.name}
        name={file.name}
        data={file.data}
        storageKey={file.storageKey}
      />
    )),
  );

const Documents = ({ children }: { children: ReactNode }) => (
  <div className="flex flex-wrap items-center gap-2">
    <span className="text-caption text-text-secondary">เอกสาร</span>
    {children}
  </div>
);

/** A PO รมควัน line by its kinds of meat: raw → cooked. */
const smokeLineName = (config: Values, line: OrderLine) =>
  `${meatTypeName(config, line.meatType)} → ${meatTypeName(config, lineMeatType(line))}`;

/** A PO's lines, a row each: only on a PO of several lines. The first column names the line,
 *  the rest are figures. */
const LineTable = ({
  label,
  head,
  rows,
}: {
  label: string;
  head: string[];
  rows: { id: string; cells: ReactNode[] }[];
}) => (
  <ScrollX className="rounded-md border border-border">
    <table aria-label={label} className={grid}>
      <thead>
        <tr>
          {head.map((name, at) => (
            <th key={name} className={cn(th, at > 0 && "text-right")}>
              {name}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.id} data-line={row.id}>
            {row.cells.map((cell, at) => (
              <td
                key={at}
                className={cn(
                  td,
                  at > 0 && "text-right whitespace-nowrap tabular-nums",
                )}
              >
                {cell}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  </ScrollX>
);

/** A field of a note edited in place: `toDate` is the note's own date. */
type Spot = { key: string; label: string; type?: "number" | "date" };

/** A jotted note as a green tile: its figures, ✎ turns `spots` into fields with ✓ / ✕ in the
 *  tile, and 「ฟอร์ม」 opens the whole form (its time, note and attachment are not in the tile). */
function InlineNote({
  ws,
  edit,
  entry,
  label,
  spots,
  children,
}: {
  ws: Workspace;
  edit: RowEdit;
  entry: Entry;
  label: string;
  spots: Spot[];
  children: ReactNode;
}) {
  const editing = edit.editing(entry.id);
  const start = () =>
    edit.start(
      entry.id,
      Object.fromEntries(
        spots.map(({ key }) => [
          key,
          key === "toDate" ? entry.date : (entry.values[key] ?? ""),
        ]),
      ),
    );
  return (
    <div
      data-tone="ok"
      data-note={entry.kind}
      {...edit.rowProps(entry.id)}
      className="flex min-h-11 min-w-0 flex-col gap-1 rounded-md border border-success/30 bg-success-subtle px-3 py-2 text-success"
    >
      <div className="flex items-start justify-between gap-2">
        <strong className="pt-1 text-body-sm font-semibold">{label}</strong>
        {!editBlock(ws.db, entry, ws.account) && (
          <RowEditActions
            name={label}
            editing={editing}
            saving={edit.saving}
            error={edit.error}
            disabled={edit.saving}
            onEdit={start}
            onSave={edit.save}
            onCancel={edit.cancel}
          >
            <Button size="sm" variant="text" onClick={() => ws.edit(entry.id)}>
              ฟอร์ม
            </Button>
          </RowEditActions>
        )}
      </div>
      {editing ? (
        <div className="flex flex-wrap gap-2 text-text-primary">
          {spots.map((spot, index) => (
            <label
              key={spot.key}
              className="flex flex-col gap-1 text-caption text-text-secondary"
            >
              {spot.label}
              <EditCell
                editing
                autoFocus={index === 0}
                type={spot.type}
                label={`${label} · ${spot.label}`}
                max={spot.type === "date" ? ws.today : undefined}
                value={edit.draft[spot.key] ?? ""}
                onChange={(value) => edit.set(spot.key, value)}
              />
            </label>
          ))}
        </div>
      ) : (
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-caption tabular-nums">
          {children}
        </span>
      )}
    </div>
  );
}
const dateSpot: Spot = { key: "toDate", label: "วันที่", type: "date" };
const stepSpots: Record<RoundKind, Spot[]> = {
  cmReceive: [
    dateSpot,
    { key: "receivedKg", label: "น้ำหนักรับจริง (กก.)", type: "number" },
  ],
  smoked: [
    dateSpot,
    { key: "smokedKg", label: "น้ำหนักหลังรมควัน (กก.)", type: "number" },
    { key: "boxes", label: "กล่อง", type: "number" },
  ],
  return: [
    dateSpot,
    { key: "returnKg", label: "น้ำหนักส่งกลับ (กก.)", type: "number" },
    { key: "shippingFee", label: "ค่าขนส่ง (บาท)", type: "number" },
  ],
};
const invoiceSpots: Spot[] = [
  { key: "invoiceNumber", label: "เลข Invoice" },
  { key: "netPayable", label: "ยอด (บาท)", type: "number" },
  { key: "invoiceDate", label: "วันที่ Invoice", type: "date" },
];

/** "ตรง" when the weight received is the weight sent, else how far off. */
const diffBadge = (diff: Quantity) =>
  sameKg(diff, Weight.zero) ? (
    <Badge tone="success">ตรง</Badge>
  ) : (
    <Badge tone="warning">
      {diff.isNegative() ? "−" : "+"}
      {diff.abs().format()}
    </Badge>
  );

const stepLabel: Record<RoundKind, string> = {
  cmReceive: "รับที่ Chef House",
  smoked: "หลังรมควัน",
  return: "ส่งกลับ",
};

/** One dispatch round: its number, date, weight and PO เนื้อ lines, then its three steps,
 *  each a button: "+ จด…" when missing, its figures (tap to edit) when jotted. */
function RoundCard({
  ws,
  can,
  lot,
  round,
  index,
  edit,
}: Props & { lot: Lot; round: Round; index: number; edit: RowEdit }) {
  const { db } = ws;
  const { dispatch } = round;
  const latest = (kind: RoundKind) =>
    entries(db, kind, lot.id)
      .filter((e) => e.values.dispatchId === dispatch.id)
      .at(-1);
  const jot = (kind: RoundKind) =>
    ws.jot({ kind, lotId: lot.id, values: { dispatchId: dispatch.id } });
  const step = (kind: RoundKind, figures: ReactNode) => {
    const entry = latest(kind);
    return entry ? (
      <InlineNote
        key={kind}
        ws={ws}
        edit={edit}
        entry={entry}
        label={stepLabel[kind]}
        spots={stepSpots[kind]}
      >
        {figures}
      </InlineNote>
    ) : (
      <StatusTile
        key={kind}
        label={stepLabel[kind]}
        onJot={can(kind) ? () => jot(kind) : undefined}
        jotText={`+ จด${titles[kind]}`}
        // The after-smoking form is the one a round must have, so its tile stands out.
        className={
          kind === "smoked"
            ? "border-2 border-warning font-semibold shadow-sm ring-2 ring-warning/30"
            : undefined
        }
      />
    );
  };
  // The after-smoking weight is what lets Stock allocate this round (`meatStock`'s
  // `waiting`), so a round without it says so above its steps, not just in a yellow tile.
  const smoked = latest("smoked");
  const lines = dispatchLines(dispatch.values);
  // A PO of several lines names the line: the round's of the PO รมควัน, each PO เนื้อ row's.
  const soLines = lotLines(db, lot.id);
  const soLine =
    soLines.length > 1 && soLines.find((line) => line.id === round.lineId);
  const poLine = (poLotId: string, poLineId = "L1") => {
    const of = lotLines(db, poLotId);
    const line = of.length > 1 && of.find((l) => l.id === poLineId);
    return line ? ` ${meatTypeName(db.config, line.meatType)}` : "";
  };
  return (
    <li
      data-round={dispatch.id}
      className="flex flex-col gap-3 rounded-lg border border-border p-3"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <strong className="font-semibold">รอบ {index + 1}</strong>
          <span className="text-body-sm text-text-secondary">
            {[
              round.number,
              dateLabel(dispatch.date),
              soLine && smokeLineName(db.config, soLine),
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </div>
        {!editBlock(db, dispatch, ws.account) && (
          <Button variant="text" onClick={() => ws.edit(dispatch.id)}>
            แก้ไขรอบส่ง
          </Button>
        )}
      </div>
      <p className="m-0 text-body-sm tabular-nums">
        ส่ง <strong>{round.sentKg.format()}</strong>
        {lines.length > 0 && (
          <span className="text-text-secondary">
            {" "}
            · จาก{" "}
            {lines
              .map(
                (line) =>
                  `${lotLabel(db, line.poLotId)}${poLine(line.poLotId, line.poLineId)} ${line.kg.format()}`,
              )
              .join(", ")}
          </span>
        )}
      </p>
      {round.wasteKg === null && can("smoked") && (
        <Notice
          tone="warning"
          className="my-0 border-warning max-sm:flex-col max-sm:items-stretch"
          action={
            <Button
              variant="primary"
              onClick={() => (smoked ? ws.edit(smoked.id) : jot("smoked"))}
            >
              จดน้ำหนักหลังรมควัน
            </Button>
          }
        >
          <strong className="block font-semibold">ต้องจดหลังรมควัน</strong>
          <span className="text-body-sm">
            เนื้อรอบนี้จะจัดสรรไปสาขาได้เมื่อจดน้ำหนักหลังรมควันแล้ว
          </span>
        </Notice>
      )}
      <div className="grid grid-cols-3 gap-2 max-sm:grid-cols-1">
        {step(
          "cmReceive",
          round.received ? (
            <>
              {round.receivedKg.format()}{" "}
              {round.receiveDiffKg && diffBadge(round.receiveDiffKg)}
            </>
          ) : (
            <MissingMark />
          ),
        )}
        {step(
          "smoked",
          round.wasteKg === null ? (
            <MissingMark />
          ) : (
            <>
              {round.smokedKg.format()}
              {round.boxes.isPositive() && ` · ${round.boxes.format()}`}
              <span>
                Waste {round.wasteKg.format({ signed: true })}
                {round.wastePct !== null &&
                  ` (${plainNumber(round.wastePct)}%)`}
              </span>
            </>
          ),
        )}
        {step(
          "return",
          <>
            {round.returnKg.format()} · ค่าขนส่ง {round.shippingFee.format()}
          </>,
        )}
      </div>
    </li>
  );
}

/** Whether a PO's bill is paid, as Accounting reads it (`ledgerRows`: a seller's payments
 *  fill its POs oldest first, so a payment may settle an older PO of the seller before this
 *  one), and 「จ่ายเงิน」 while it is not: the `pay` form with the seller and what is left. */
/** The Owner's 「Archive」 on a PO's card in the list, or 「Unarchive」 on an archived one; each
 *  asks first, then saves an `archive` entry or its `void`. No figure changes (V2-DOC-05). */
function ArchiveControl({
  ws,
  lot,
  archiveId,
}: {
  ws: Workspace;
  lot: Lot;
  /** The lot's live `archive` entry (`archivedLots`, worked out once by the page). */
  archiveId?: string;
}) {
  const { error, setError, run, saving } = useSaveMutation("บันทึกไม่สำเร็จ");
  const [asking, setAsking] = useState(false);
  if (ws.account.role !== "owner") return null;
  const label = archiveId ? "Unarchive" : "Archive";
  const save = async () => {
    const next = await run(() =>
      archiveId
        ? mutate(
            latestDatabase(),
            ws.account,
            "void",
            { targetId: archiveId },
            "",
            ws.today,
          )
        : mutate(
            latestDatabase(),
            ws.account,
            "archive",
            { targetLotId: lot.id },
            lot.id,
            ws.today,
          ),
    );
    if (!next) return;
    setAsking(false);
    ws.setToast(`${label} แล้ว`);
  };
  return (
    <>
      <Button
        variant="text"
        className="shrink-0"
        aria-label={`${label} ${lot.poId}`}
        onClick={() => setAsking(true)}
      >
        {label}
      </Button>
      {asking && (
        <ConfirmDialog
          title={`${label} ${lot.poId}`}

          saving={saving}
          error={error}
          onConfirm={save}
          onClose={() => {
            setError("");
            setAsking(false);
          }}
        >
          {archiveId
            ? `ย้าย ${lot.poId} กลับไปอยู่ในรายการ PO ปกติ จดต่อได้ และแจ้งเตือนของ PO นี้จะกลับมาในกระดิ่ง`
            : `ย้าย ${lot.poId} ไปอยู่ใน Archived จดเพิ่มไม่ได้ และแจ้งเตือนของ PO นี้จะไม่ขึ้นในกระดิ่ง ตัวเลขทุกตัวเหมือนเดิม`}
        </ConfirmDialog>
      )}
    </>
  );
}

/** A PO head's payment badge, then its action buttons (`children` after 「จ่ายเงิน」), which
 *  take their own full row below sm and sit in the head's line from sm up. */
function PoPayment({
  ws,
  lot,
  children,
}: {
  ws: Workspace;
  lot: Lot;
  children: ReactNode;
}) {
  const row = ledgerRows(ws.db).find(
    (row) => row.origin === "po" && row.id === lot.id,
  );
  const actions = (pay?: ReactNode) => (
    <div className={cn(buttons, "w-full empty:hidden sm:contents")}>
      {pay}
      {children}
    </div>
  );
  if (!row) return actions();
  const paid = row.paid ?? Money.zero;
  const left = (row.poAmount ?? Money.zero).minus(paid);
  if (row.status === "paid")
    return (
      <>
        <Badge tone="success">จ่ายเงินแล้ว</Badge>
        {actions()}
      </>
    );
  return (
    <>
      <Badge tone="warning">
        {paid.isPositive()
          ? `จ่ายแล้ว ${paid.format()} ค้างจ่าย ${left.format()}`
          : "ยังไม่จ่ายเงิน"}
      </Badge>
      {/* An archived PO is jotted on no more. */}
      {actions(
        !archivedLots(ws.db).has(lot.id) && (
          <Button
            size="sm"
            onClick={() =>
              ws.jot({
                kind: "pay",
                values: {
                  category: lot.kind === "shipment" ? "smoke" : "meat",
                  supplier: row.vendor,
                  amount: left.isPositive() ? String(left.baht) : "",
                },
              })
            }
          >
            จ่ายเงิน
          </Button>
        ),
      )}
    </>
  );
}

function LotHead({ ws, can, lot }: Props & { lot: Lot }) {
  const { db } = ws;
  const info = lotInfo(db, lot.id);
  const edit = useNoteEdit(ws);
  const of = (kind: Parameters<typeof entries>[1]) => entries(db, kind, lot.id);
  const order = of("smokeOrder").at(-1);
  const invoice = invoiceOf(db, lot.id);
  const over = info.remainingKg.isNegative();
  const share = info.capacityKg.isZero()
    ? 0
    : info.sentKg.value / info.capacityKg.value;
  // The waste % over the rounds weighed so far.
  const weighed = info.rounds.filter((round) => round.wasteKg !== null);
  const base = Quantity.sum(weighed.map((round) => round.wasteBaseKg));
  const documents = [
    ...of("smokeOrder").map((e) => (
      <DocumentPrintButton
        key={e.id}
        label={`PO รมควัน ${lot.poId}`}
        title="Smoke Service Purchase Order"
        number={lot.poId}
        rows={smokeOrderPrintRows(db, lot, e)}
      />
    )),
    ...of("packingList").map((e) => (
      <DocumentPrintButton
        key={e.id}
        label="Packing List"
        title="Packing List"
        number={lot.poId}
        rows={packingListRows(db, lot, e)}
      />
    )),
    ...[...of("dispatch"), ...of("return")].map((e) => (
      <DocumentPrintButton
        key={e.id}
        label={`${e.kind === "dispatch" ? "ใบขนส่งขาไป" : "ใบขนส่งขากลับ"} ${e.values.transferNumber ?? ""}`}
        title={transportDocumentTitle[e.kind as "dispatch" | "return"]}
        number={e.values.transferNumber || lot.poId}
        rows={transportDocumentRows(db, lot, e)}
      />
    )),
    ...attachedFiles(ws, lot.id),
  ];
  return (
    <>
      <div className={title}>
        <PoNumber ws={ws} lot={lot} />
        <span className="text-body-sm text-text-secondary">
          {["PO รมควัน", order?.values.smoker, lotMeat(db, lot.id)]
            .filter(Boolean)
            .join(" · ")}
        </span>
        <Badge tone={info.complete ? "success" : "warning"}>
          {info.complete ? "จดครบแล้ว" : `${missingText} ${info.yellow} อย่าง`}
        </Badge>
        <PoPayment ws={ws} lot={lot}>
          {order && can("smokeOrder") && (
            <Button
              size="sm"
              variant="primary"
              onClick={() => ws.edit(order.id)}
            >
              แก้ไข PO
            </Button>
          )}
          <LotActions ws={ws} lot={lot} />
        </PoPayment>
        {archivedLots(db).has(lot.id) && <Badge>Archived</Badge>}
      </div>
      {info.lines.length > 1 ? (
        <LineTable
          label="รายการใน PO รมควัน"
          head={[
            "เนื้อดิบ → เนื้อปรุงสุก",
            "สั่งรม",
            "ส่งแล้ว",
            "เหลือ",
            "หลังรมควัน",
            "คงเหลือที่ Foodiva",
            "ค่ารม",
            "ต้นทุนต่อ กก.",
          ]}
          rows={info.lines.map((line) => ({
            id: line.id,
            cells: [
              smokeLineName(db.config, line.line),
              line.capacityKg.format(),
              line.sentKg.format(),
              <Kg key="left" value={line.remainingKg} signed />,
              line.backKg.format(),
              <Kg key="central" value={line.centralKg} />,
              info.fee.isZero() ? unknown : line.feeShare.format(),
              line.costPerKg === null
                ? unknown
                : Money.of(line.costPerKg).format(),
            ],
          }))}
        />
      ) : (
        <dl className={facts}>
          <Fact label="เนื้อดิบที่ใช้">
            {meatTypeName(db.config, info.lines[0].meatType)}
          </Fact>
          <Fact label="เนื้อปรุงสุกที่ได้">
            {meatTypeName(db.config, info.lines[0].outputMeatType)}
            {!info.lines[0].line.outputMeatType && (
              <Small> · ใช้ชนิดเนื้อเดิม (ยังไม่ได้ระบุผลผลิต)</Small>
            )}
          </Fact>
        </dl>
      )}
      <div className="flex flex-col gap-1.5">
        <p className="m-0 text-body-sm tabular-nums">
          ส่งแล้ว <strong>{info.sentKg.digits()}</strong> /{" "}
          {info.capacityKg.format()} ·{" "}
          {over ? (
            <strong className="text-warning">
              เกิน {info.remainingKg.abs().format()}
            </strong>
          ) : (
            <>เหลือ {info.remainingKg.format()}</>
          )}
        </p>
        <div
          role="progressbar"
          aria-label="น้ำหนักที่ส่งไปรมแล้ว"
          aria-valuemin={0}
          aria-valuemax={info.capacityKg.rounded().value}
          aria-valuenow={info.sentKg.rounded().value}
          className="h-2 overflow-hidden rounded-full bg-surface-sunken"
        >
          <div
            className={cn(
              "h-full rounded-full",
              over ? "bg-warning" : "bg-accent",
            )}
            style={{ width: `${Math.min(100, share * 100)}%` }}
          />
        </div>
      </div>
      <div className={cn(buttons, "empty:hidden")}>
        {can("dispatch") && (
          <Button
            variant="primary"
            onClick={() => ws.jot({ kind: "dispatch", lotId: lot.id })}
          >
            + ส่งไปรมควัน (รอบใหม่)
          </Button>
        )}
        {invoice ? (
          <InvoiceSummary ws={ws} edit={edit} entry={invoice} />
        ) : (
          can("smokingInvoice") && (
            // Yellow: the invoice is among what the heading counts as not jotted.
            <Button
              variant="secondary"
              onClick={() => ws.jot({ kind: "smokingInvoice", lotId: lot.id })}
            >
              + บันทึก Invoice Chef House
            </Button>
          )
        )}
      </div>
      {info.unlinked && (
        <StatusTile
          label="PO เนื้อที่ใช้"
          onJot={
            editBlock(db, info.unlinked, ws.account)
              ? undefined
              : () => ws.edit(info.unlinked!.id)
          }
          jotText="ยังไม่ได้เลือก PO เนื้อ"
        />
      )}
      <h3 className={section}>รอบส่ง ({info.rounds.length})</h3>
      {info.rounds.length ? (
        <ol className="m-0 flex list-none flex-col gap-3 p-0">
          {info.rounds.map((round, index) => (
            <RoundCard
              key={round.dispatch.id}
              ws={ws}
              can={can}
              lot={lot}
              round={round}
              index={index}
              edit={edit}
            />
          ))}
        </ol>
      ) : (
        <Small>
          {ws.account.role === "manager"
            ? "ยังไม่มีรอบส่ง"
            : 'ยังไม่มีรอบส่ง เพิ่มได้จากปุ่ม "+ ส่งไปรมควัน (รอบใหม่)"'}
        </Small>
      )}
      <h3 className={section}>สรุปทั้ง PO</h3>
      <dl className={facts}>
        <Fact label="น้ำหนักรับที่ Chef House">{info.receivedKg.format()}</Fact>
        <Fact label="น้ำหนักหลังรมควัน">
          {info.backKg.format()}{" "}
          <Small>{info.boxes.digits()} กล่องรมควัน</Small>
        </Fact>
        <Fact label="Waste">
          {base.isZero()
            ? unknown
            : `${info.wasteKg.format({ signed: true })} (${plainNumber((info.wasteKg.value / base.value) * 100)}%)`}
        </Fact>
        <Fact label="Yield">
          {info.yield === null ? unknown : `${plainNumber(info.yield * 100)}%`}
        </Fact>
        <Fact label="ค่าเนื้อ">
          {info.linked ? info.meatCost.format() : unknown}
        </Fact>
        <Fact label="ค่ารม">
          {info.fee.isZero() ? unknown : info.fee.format()}
        </Fact>
        <Fact label="ค่าขนส่งรวม">{info.shippingFee.format()}</Fact>
        <Fact label="ต้นทุนต่อ กก.">
          {info.costPerKg === null
            ? unknown
            : Money.of(info.costPerKg).format()}
        </Fact>
        {/* Read from `productMoney`, which a Manager is not sent: its figure would be the seed's. */}
        {ws.account.role !== "manager" && (
          <Fact label="ต้นทุนต่อกล่อง">
            {info.costPerBox === null ? (
              unknown
            ) : (
              <>
                {Money.of(info.costPerBox).format()} <Small>รวมแพ็กเกจ</Small>
              </>
            )}
          </Fact>
        )}
        <Fact label="คงเหลือที่ Foodiva">
          <Kg value={info.centralKg} />
        </Fact>
      </dl>
      <Documents>
        {documents.length ? (
          documents
        ) : (
          <Small>
            จะขึ้นเมื่อมี PO รมควัน, Packing List, รอบส่ง หรือไฟล์แนบ
          </Small>
        )}
      </Documents>
    </>
  );
}

function PoHead({ ws, can, po }: Props & { po: Lot }) {
  const { db } = ws;
  const purchase = entries(db, "purchase", po.id).at(-1);
  const v = purchase?.values ?? {};
  const info = poInfo(db, po.id);
  const edit = useNoteEdit(ws);
  const terms = poTerms(db, po.id);
  const invoice = info.invoice;
  const received = entries(db, "ownerWasteReceive", po.id).at(-1);
  const empty = missingKeys(v);
  const none = <MissingMark />;
  const many = info.lines.length > 1;
  // A figure the invoice gives wins over the PO's (poTerms): per line (`lineTerms`), and on a
  // one-line PO also its own keys.
  const overrides = invoiceLineTerms(invoice?.values.lineTerms);
  const fromInvoice = (key: string, lineId = "L1") =>
    [overrides[lineId]?.[key], many ? "" : invoice?.values[key]].some((x) =>
      x?.trim(),
    );
  const byInvoice = (key: string, lineId?: string) =>
    fromInvoice(key, lineId) ? <Small>(ตาม Invoice)</Small> : null;
  const typed = (key: string) => fromInvoice(key) || !!v[key]?.trim();
  const files = attachedFiles(ws, po.id);
  return (
    <>
      <div className={title}>
        <PoNumber ws={ws} lot={po} />
        <span className="text-body-sm text-text-secondary">
          {["PO เนื้อ", v.supplier, lotMeat(db, po.id)]
            .filter(Boolean)
            .join(" · ")}
        </span>
        {empty.length > 0 && (
          <Badge tone="warning">
            {missingText} {empty.length} ช่อง
          </Badge>
        )}
        <PoPayment ws={ws} lot={po}>
          {purchase && can("purchase") && (
            <Button
              size="sm"
              variant="primary"
              onClick={() => ws.edit(purchase.id)}
            >
              แก้ไข PO
            </Button>
          )}
          <LotActions ws={ws} lot={po} />
        </PoPayment>
        {archivedLots(ws.db).has(po.id) && <Badge>Archived</Badge>}
      </div>
      <dl className={facts}>
        <Fact label="เนื้อ">
          {many || typed("orderedKg") ? terms.meatKg.format() : none}{" "}
          {byInvoice("orderedKg")}
        </Fact>
        <Fact label="เนื้อสไลด์">
          {info.slicedKg?.format() ?? <Small>ยังไม่ได้ระบุ</Small>}
        </Fact>
        <Fact label="เนื้อรอรับ">
          {terms.wasteKg.format()} {byInvoice("wasteKg")}
        </Fact>
        {/* Lost to the saw: bought − sliced − waiting. Red below zero (typed more than bought). */}
        <Fact label="Waste จากการสไลด์">
          {info.lossKg === null ? (
            <Small>ยังไม่ได้ระบุเนื้อสไลด์</Small>
          ) : (
            <>
              <Kg value={info.lossKg} signed />
              {terms.meatKg.isPositive() && (
                <Small>
                  {" "}
                  ({plainNumber((info.lossKg.value / terms.meatKg.value) * 100)}
                  %)
                </Small>
              )}
            </>
          )}
        </Fact>
        {/* Several lines: each its own price, in the table below. */}
        {!many && (
          <Fact label="ราคา / กก.">
            {typed("price") ? Money.of(terms.price).format() : none}{" "}
            {byInvoice("price")}
          </Fact>
        )}
        <Fact label="มูลค่า">
          {(many ? terms.priced : !terms.meatKg.isZero() && terms.price)
            ? terms.amount.format()
            : unknown}
        </Fact>
        <Fact label="น้ำหนักที่ส่งไปรมแล้ว">{info.sentKg.format()}</Fact>
        <Fact label="เนื้อที่ฝากไว้กับผู้ขาย">
          <Kg value={info.heldKg} />
        </Fact>
        <Fact label="PO รมควันที่ใช้เนื้อนี้">
          {info.lotIds.map((id) => lotLabel(db, id)).join(", ") || (
            <Small>ยังไม่มี</Small>
          )}
        </Fact>
      </dl>
      {many && (
        <LineTable
          label="รายการใน PO เนื้อ"
          head={[
            "เนื้อ",
            "น้ำหนัก",
            "ราคา / กก.",
            "มูลค่า",
            "ส่งไปรมแล้ว",
            "ฝากไว้กับผู้ขาย",
          ]}
          rows={info.lines.map((line) => ({
            id: line.id,
            cells: [
              meatTypeName(db.config, line.meatType),
              <>
                {line.orderedKg.format()} {byInvoice("orderedKg", line.id)}
              </>,
              <>
                {line.price ? Money.of(line.price).format() : none}{" "}
                {byInvoice("price", line.id)}
              </>,
              line.amount.isZero() ? unknown : line.amount.format(),
              line.sentKg.format(),
              <Kg key="held" value={line.heldKg} />,
            ],
          }))}
        />
      )}
      {info.wastePending ? (
        <Notice
          tone="warning"
          className="my-0 max-sm:flex-col max-sm:items-stretch"
          action={
            can("ownerWasteReceive") && (
              <Button
                variant="primary"
                onClick={() =>
                  ws.jot({
                    kind: "ownerWasteReceive",
                    lotId: po.id,
                    values: {
                      receivedKg: String(info.wasteKg.rounded().value),
                    },
                  })
                }
              >
                รับเนื้อรอรับแล้ว
              </Button>
            )
          }
        >
          <strong className="tabular-nums">
            เนื้อรอรับ {info.wasteKg.format()}
          </strong>
        </Notice>
      ) : (
        received && (
          <InlineNote
            ws={ws}
            edit={edit}
            entry={received}
            label="เนื้อรอรับ"
            spots={[
              dateSpot,
              {
                key: "receivedKg",
                label: "น้ำหนักที่รับ (กก.)",
                type: "number",
              },
            ]}
          >
            รับเนื้อรอรับแล้ว {info.wasteReceivedKg.format()} ·{" "}
            {dateLabel(received.date)}
          </InlineNote>
        )
      )}
      <h3 className={section}>Invoice Foodiva</h3>
      {invoice ? (
        <InvoiceSummary ws={ws} edit={edit} entry={invoice} />
      ) : can("meatInvoice") ? (
        <div className={buttons}>
          <Button
            variant="secondary"
            onClick={() => ws.jot({ kind: "meatInvoice", lotId: po.id })}
          >
            + บันทึก Invoice Foodiva
          </Button>
        </div>
      ) : (
        <Small>ยังไม่มี Invoice</Small>
      )}
      {(purchase || files.length > 0) && (
        <Documents>
          {purchase && (
            <DocumentPrintButton
              label="PO เนื้อ"
              title="Purchase Order"
              number={po.poId}
              rows={purchaseOrderRows(db, purchase)}
            />
          )}
          {files}
        </Documents>
      )}
    </>
  );
}

const InvoiceSummary = ({
  ws,
  edit,
  entry,
}: {
  ws: Workspace;
  edit: RowEdit;
  entry: Entry;
}) => (
  <InlineNote
    ws={ws}
    edit={edit}
    entry={entry}
    label={`Invoice ${entry.values.invoiceNumber || ""}`.trim()}
    spots={invoiceSpots}
  >
    {entry.values.netPayable ? (
      Money.of(Number(entry.values.netPayable)).format()
    ) : (
      <MissingMark />
    )}
    {entry.values.invoiceDate && ` · ${dateLabel(entry.values.invoiceDate)}`}
  </InlineNote>
);
