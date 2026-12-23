"use client";

import { ArrowLeft, ChevronDown } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Badge } from "@/components/atoms/Badge";
import { Button } from "@/components/atoms/Button";
import { MissingMark } from "@/components/atoms/MissingMark";
import { Panel } from "@/components/atoms/Panel";
import { ScrollX } from "@/components/atoms/ScrollX";
import { Caption, Muted } from "@/components/atoms/Text";
import { AttachmentButton } from "@/components/molecules/AttachmentButton";
import { ConfirmDialog } from "@/components/molecules/ConfirmDialog";
import { DayCard } from "@/components/molecules/DayCard";
import { EditCell } from "@/components/molecules/EditCell";
import { EmptyState } from "@/components/molecules/EmptyState";
import { Notice } from "@/components/molecules/Notice";
import { SegmentedChoice } from "@/components/molecules/SegmentedChoice";
import { RowEditActions } from "@/components/molecules/RowEditActions";
import { StatusTile } from "@/components/molecules/StatusTile";
import { Cell, StockTable } from "@/components/organisms/branch/BranchStock";
import {
  DocumentEditor,
  PRINT_CSS,
  PoPapers,
  groupLabel as paperLabel,
  numberKey,
  paperKinds,
} from "@/components/organisms/owner/DocumentPage";
import type { PaperKind } from "@/components/organisms/owner/DocumentPaper";
import { LotActions, PoNumber } from "@/components/organisms/owner/LotActions";
import { NoteRow } from "@/components/organisms/shared/NoteRow";
import { grid, td, th } from "@/components/organisms/shared/tableCell";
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
  kindsFor,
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
  receiptLines,
  receiptTotals,
  shipments,
  smokerOf,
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
const dash = <Muted as="span">—</Muted>;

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

/** Tabs show one group at a time as a table: PO เนื้อ, PO รมควัน, ใบเสนอราคา, ใบกำกับภาษี or
 *  ใบรับสินค้า (the Document page merged in, 2026-12-16), PO เนื้อ first (2026-12-18). A row
 *  opens its PO or document in the table's place, and 「เปลี่ยน PO」 (「เปลี่ยนเอกสาร」) brings the
 *  table back on the page it was on; a document edited and not saved asks before it is left. A PO opens under two tabs: 「รายละเอียด」 (shown first), whose 「เอกสาร」 row has a
 *  button per file attached to its notes, named by the file, and 「เอกสาร」 (its papers, read
 *  only, with their print buttons); a document, or a new one from 「+ สร้าง…」, as its A4 paper,
 *  edited on the paper (`DocumentEditor`). Every form of the page is a
 *  button where it belongs: the create buttons at the top (PO เนื้อ, PO รมควัน and the three documents), a round and the smoking
 *  invoice on a PO รมควัน, each round's three steps in its card, the waste and the meat
 *  invoice on a PO เนื้อ. A PO flagged `old` (carried over from the old workbook) is on no page.
 *  Each PO has its 「Archive」 / 「Unarchive」 (asked first); an archived one (V2-DOC-05) folds under
 *  「Archived (n)」 at the end of its own tab, and opens with nothing to jot on it. A Manager
 *  reads the page: all it jots here is a PO's payment (「จ่ายเงิน」). */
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
  // The tab pressed, or the one of the PO picked or sent to from another page.
  const [chosen, setTab] = useState<Group | undefined>(() => {
    const sent = [...lots, ...pos, ...shelved].find(
      (item) => item.id === ws.focusLot,
    );
    return sent && groupOf(sent);
  });
  const may = kindsFor(account);
  // The document tabs and create buttons: only the kinds the account may jot (none for a Manager).
  const docKinds = paperKinds.filter((kind) => may.includes(kind));
  const notesOf = visibleNotes(db, account);
  const saved = Object.fromEntries(
    paperKinds.map((kind) => [kind, notesOf.filter((e) => e.kind === kind)]),
  ) as Record<PaperKind, Entry[]>;
  // Until then the tab of the newest PO เนื้อ, else PO รมควัน (2026-12-18); no PO: the first
  // document tab with one.
  const newest = pos[0] ?? lots[0] ?? shelved[0];
  const tab: Group =
    chosen ??
    (newest
      ? groupOf(newest)
      : (docKinds.find((kind) => saved[kind].length) ?? "lot"));
  // The tab's live POs, and its archived ones folded at the end of its list.
  const live = tab === "lot" ? lots : pos;
  const folded = shelved.filter((item) => groupOf(item) === tab);
  // None once the one picked is deleted: the table is back.
  const lot = [...live, ...folded].find((item) => item.id === picked);
  // An archived PO is jotted on no more.
  const canOn = lot && archived.has(lot.id) ? () => false : can;
  // The page opens on the table, unless sent to a PO.
  const [browsing, setBrowsing] = useState(!ws.focusLot);
  const [archOpen, setArchOpen] = useState(!!lot && archived.has(lot.id));
  // A PO's inner tab: its details (first) or its papers.
  const [papers, setPapers] = useState(false);
  /** The document open: a saved one's id, "" for a new one; `seq` remounts it after a save. */
  const [open, setOpen] = useState<{
    kind: PaperKind;
    id: string;
    seq: number;
  } | null>(null);
  const paperTab = tab !== "po" && tab !== "lot" ? tab : undefined;
  // A saved one deleted (here or elsewhere) closes.
  const doc =
    paperTab &&
    open?.kind === paperTab &&
    (!open.id || saved[open.kind].some((e) => e.id === open.id)) &&
    open;
  const listing = browsing || !(paperTab ? doc : lot);
  /** The open document has edits not saved, and what would drop them, while it is asked. */
  const [unsaved, setUnsaved] = useState(false);
  const [leaving, setLeaving] = useState<(() => void) | null>(null);
  const leave = (go: () => void) => (unsaved ? setLeaving(() => go) : go());
  const create = (kind: PaperKind) =>
    leave(() => {
      setTab(kind);
      setOpen({ kind, id: "", seq: (open?.seq ?? 0) + 1 });
      setBrowsing(false);
    });

  const actions = (
    <div className="flex flex-wrap gap-2 empty:hidden max-sm:[&>button]:flex-1">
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
      {docKinds.map((kind) => (
        <Button key={kind} variant="primary" onClick={() => create(kind)}>
          + สร้าง{paperLabel[kind]}
        </Button>
      ))}
    </div>
  );
  if (
    !lots.length &&
    !pos.length &&
    !shelved.length &&
    !docKinds.some((kind) => saved[kind].length) &&
    !open
  )
    return (
      <div className="flex flex-col gap-4">
        {actions}
        <EmptyState text="ยังไม่มี PO รมควันและ PO เนื้อ" />
      </div>
    );

  const notes = notesOf.filter((e) => e.lotId === lot?.id);

  const bills = new Map(
    ledgerRows(db)
      .filter((row) => row.origin === "po")
      .map((row) => [row.id, row]),
  );
  const none = (
    <p className="m-0 px-5 py-8 text-center text-text-secondary max-md:px-4">
      ยังไม่มี{groupLabel[tab]}
    </p>
  );
  /** What a PO still lacks and what is left of it. */
  const poStatus = (item: Lot): { missing: string[]; left: string } => {
    if (item.kind) {
      const { yellow, remainingKg } = lotInfo(db, item.id);
      return {
        missing: yellow ? [`${missingText} ${yellow} อย่าง`] : [],
        left: `${remainingKg.isNegative() ? "เกิน" : "เหลือ"} ${remainingKg.abs().format()}`,
      };
    }
    const empty = missingKeys(
      entries(db, "purchase", item.id).at(-1)?.values ?? {},
    ).length;
    const info = poInfo(db, item.id);
    return {
      missing: [
        ...(empty ? [`${missingText} ${empty} ช่อง`] : []),
        ...(info.wastePending ? ["เนื้อรอรับ"] : []),
      ],
      left: `ฝากไว้ ${info.heldKg.format()}`,
    };
  };
  const owner = account.role === "owner";
  const poTable = (items: Lot[]) => (
    <StockTable
      columns={[
        "เลขที่",
        "วันที่",
        "ผู้ขาย / ผู้ให้บริการ",
        "เนื้อ",
        "ยอดเงิน",
        "การจ่ายเงิน",
        "สถานะ",
        ...(owner ? ["Archive"] : []),
      ]}
      right={["ยอดเงิน", "Archive"]}
      wideOnly={["วันที่", "ผู้ขาย / ผู้ให้บริการ", "เนื้อ", "การจ่ายเงิน"]}
    >
      {items.map((item) => {
        const bill = bills.get(item.id);
        const { missing, left } = poStatus(item);
        const meat = [
          ...new Set(
            lotLines(db, item.id).map((line) =>
              item.kind
                ? smokeLineName(db.config, line)
                : meatTypeName(db.config, line.meatType),
            ),
          ),
        ].join(", ");
        return (
          <tr
            key={item.id}
            data-lot={item.id}
            data-tone={missing.length ? "warning" : "ok"}
            className="cursor-pointer"
            onClick={() => {
              setPicked(item.id);
              // The PO picked keeps its tab when another group gets a new PO.
              setTab(tab);
              setBrowsing(false);
              setPapers(false);
              if (archived.has(item.id)) setArchOpen(true);
            }}
          >
            <NumberCell
              number={item.poId}
              under={[bill && dateLabel(bill.date), bill?.vendor, meat]}
            />
            <Cell className="whitespace-nowrap max-md:hidden">
              {bill ? dateLabel(bill.date) : dash}
            </Cell>
            <Cell className="max-md:hidden">{bill?.vendor || dash}</Cell>
            <Cell className="max-md:hidden">{meat || dash}</Cell>
            <Cell right>{bill?.poAmount?.format() ?? dash}</Cell>
            <Cell className="max-md:hidden">
              {bill ? (
                <Badge tone={bill.status === "paid" ? "success" : "warning"}>
                  {bill.statusLabel}
                </Badge>
              ) : (
                dash
              )}
            </Cell>
            <Cell>
              <span className="flex flex-wrap items-center gap-1.5">
                {missing.map((text) => (
                  <Badge key={text} tone="warning">
                    {text}
                  </Badge>
                ))}
                <span className="whitespace-nowrap tabular-nums">{left}</span>
              </span>
            </Cell>
            {owner && (
              // Its button and its confirm are not a press on the row.
              <Cell
                right
                className="cursor-auto py-1.5"
                onClick={(event) => event.stopPropagation()}
              >
                <ArchiveControl
                  ws={ws}
                  lot={item}
                  archiveId={archived.get(item.id)}
                />
              </Cell>
            )}
          </tr>
        );
      })}
    </StockTable>
  );
  const paperTable = (kind: PaperKind) => (
    <StockTable
      columns={[
        "เลขที่",
        "วันที่",
        kind === "goodsReceipt" ? "ผู้ขาย / ผู้ให้บริการ" : "ลูกค้า",
        "ยอดเงิน",
      ]}
      right={["ยอดเงิน"]}
      wideOnly={["วันที่", "ผู้ขาย / ผู้ให้บริการ", "ลูกค้า"]}
    >
      {saved[kind].map((e) => {
        const party = e.values.customer ?? e.values.vendor;
        const { priced, total } = receiptTotals(
          receiptLines(e.values.items),
          e.values,
        );
        return (
          <tr
            key={e.id}
            className="cursor-pointer"
            onClick={() => {
              setOpen({ kind, id: e.id, seq: (open?.seq ?? 0) + 1 });
              setBrowsing(false);
            }}
          >
            <NumberCell
              number={e.values[numberKey[kind]] || "—"}
              under={[dateLabel(e.date), party]}
            />
            <Cell className="whitespace-nowrap max-md:hidden">
              {dateLabel(e.date)}
            </Cell>
            <Cell className="max-md:hidden">{party || dash}</Cell>
            <Cell right>{priced ? total.format() : dash}</Cell>
          </tr>
        );
      })}
    </StockTable>
  );

  return (
    <div className="flex flex-col gap-4">
      {actions}
      <SegmentedChoice
        label="กลุ่ม PO"
        value={tab}
        onChange={(next) =>
          leave(() => {
            setTab(next);
            // Another tab opens on its table, with its archive folded.
            setPicked("");
            setArchOpen(false);
            setBrowsing(true);
            setPapers(false);
            setOpen(null);
          })
        }
        className={cn(
          // Its natural width on a wide screen, equal parts on a narrow one; under sm the tabs size
          // to their labels in smaller type and wrap, so the five fit a 375px phone.
          "self-start max-[1000px]:w-full [&>button]:whitespace-nowrap max-[1000px]:[&>button]:flex-1 max-sm:[&>button]:flex-auto max-sm:[&>button]:px-1 max-sm:[&>button]:text-caption",
          // A narrow screen with a PO open: 「เปลี่ยน PO」 brings the tabs back.
          !listing && "max-[1000px]:hidden",
        )}
        options={[
          { value: "po", label: `PO เนื้อ (${pos.length})` },
          { value: "lot", label: `PO รมควัน (${lots.length})` },
          ...docKinds.map((kind) => ({
            value: kind,
            label: `${groupLabel[kind]} (${saved[kind].length})`,
          })),
        ]}
      />
      {/* Kept while a row is open, only hidden: 「เปลี่ยน PO」 comes back to its page. */}
      <DayCard
        key={tab}
        hidden={!listing}
        aria-label={`รายการ${groupLabel[tab]}`}
        title={groupLabel[tab]}
        aside={
          <Caption>{(paperTab ? saved[paperTab] : live).length} รายการ</Caption>
        }
      >
        {paperTab
          ? saved[paperTab].length
            ? paperTable(paperTab)
            : none
          : live.length
            ? poTable(live)
            : none}
        {!paperTab && folded.length > 0 && (
          <details
            className="group border-t border-border"
            open={archOpen}
            onToggle={(e) => setArchOpen(e.currentTarget.open)}
          >
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 px-3 text-caption font-medium whitespace-nowrap text-text-secondary outline-focus-ring hover:text-accent focus-visible:outline-2 [&::-webkit-details-marker]:hidden">
              <ChevronDown
                size={16}
                aria-hidden
                className="transition-transform group-open:rotate-180"
              />
              Archived ({folded.length})
            </summary>
            {poTable(folded)}
          </details>
        )}
      </DayCard>
      {!listing && (
        <div className="flex min-w-0 flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <Button
              variant="text"
              icon={<ArrowLeft />}
              onClick={() => leave(() => setBrowsing(true))}
            >
              {paperTab ? "เปลี่ยนเอกสาร" : "เปลี่ยน PO"}
            </Button>
            {!paperTab && lot && (
              <ArchiveControl
                ws={ws}
                lot={lot}
                archiveId={archived.get(lot.id)}
              />
            )}
          </div>
          {paperTab
            ? doc && (
                <>
                  {/* Only the paper prints: every other part of the page, and of the app around it, is left out. */}
                  <style>{PRINT_CSS}</style>
                  <DocumentEditor
                    key={`${doc.id}-${doc.seq}`}
                    ws={ws}
                    kind={doc.kind}
                    entryId={doc.id}
                    onKind={(kind) => {
                      setTab(kind);
                      setOpen({ ...doc, kind });
                    }}
                    onSaved={(id) => setOpen({ ...doc, id, seq: doc.seq + 1 })}
                    onDirty={setUnsaved}
                  />
                </>
              )
            : lot && (
                <>
                  <SegmentedChoice
                    label={`มุมมอง ${lot.poId}`}
                    value={papers ? "papers" : "detail"}
                    onChange={(next) => setPapers(next === "papers")}
                    className="self-start"
                    options={[
                      { value: "detail", label: "รายละเอียด" },
                      { value: "papers", label: "เอกสาร" },
                    ]}
                  />
                  {papers ? (
                    <PoPapers key={lot.id} ws={ws} lot={lot} />
                  ) : (
                    // key: picking another PO re-mounts the panel, so its content fades in.
                    // A wide screen: the PO's notes sit beside its figures, not under them.
                    <Panel
                      key={lot.id}
                      flush
                      aria-label={lot.poId}
                      className="animate-fade-in overflow-hidden min-[1700px]:grid min-[1700px]:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]"
                    >
                      <div className="flex flex-col gap-4 border-b border-border p-5 last:border-b-0 max-md:px-4 min-[1700px]:border-r min-[1700px]:border-b-0 min-[1700px]:last:col-span-full min-[1700px]:last:border-r-0">
                        {lot.kind ? (
                          <LotHead
                            ws={ws}
                            can={canOn}
                            lot={lot}
                            onPapers={() => setPapers(true)}
                          />
                        ) : (
                          <PoHead
                            ws={ws}
                            can={canOn}
                            po={lot}
                            onPapers={() => setPapers(true)}
                          />
                        )}
                      </div>
                      {notes.length > 0 && (
                        <section aria-labelledby="lot-log" className="min-w-0">
                          <div className="border-b border-border px-5 pt-5 pb-3 max-md:px-4">
                            <h3 id="lot-log" className={section}>
                              บันทึกของ PO นี้ ({notes.length})
                            </h3>
                          </div>
                          {notes.map((e) => (
                            <NoteRow key={e.id} entry={e} ws={ws} dated />
                          ))}
                        </section>
                      )}
                    </Panel>
                  )}
                </>
              )}
        </div>
      )}
      {leaving && (
        <ConfirmDialog
          title="ยังไม่ได้บันทึกเอกสาร"
          onConfirm={() => {
            leaving();
            setLeaving(null);
          }}
          onClose={() => setLeaving(null)}
        >
          ออกจากเอกสารนี้? สิ่งที่แก้ไว้จะหายไป
        </ConfirmDialog>
      )}
    </div>
  );
}

/** A row's number, the button that names the row for the keyboard (its press reaches the row's
 *  own), and on a phone the columns left out there (`under`). */
const NumberCell = ({
  number,
  under,
}: {
  number: string;
  under: (string | undefined)[];
}) => (
  <Cell>
    <button
      type="button"
      className="cursor-pointer text-left font-semibold whitespace-nowrap text-accent outline-focus-ring focus-visible:outline-2 pointer-coarse:min-h-11"
    >
      {number}
    </button>
    <span className="block text-caption text-text-secondary md:hidden">
      {under.filter(Boolean).join(" · ")}
    </span>
  </Cell>
);

type Group = "po" | "lot" | PaperKind;
const groupLabel: Record<Group, string> = {
  po: "PO เนื้อ",
  lot: "PO รมควัน",
  quotation: "ใบเสนอราคา",
  taxInvoice: "ใบกำกับภาษี",
  goodsReceipt: "ใบรับสินค้า",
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

/** A PO's 「เอกสาร」 row: 「เปิดเอกสาร」 opens its 「เอกสาร」 tab, where its print buttons are
 *  (2026-12-16), beside a view button per attached file (2026-12-18). */
const Documents = ({
  onPapers,
  children,
}: {
  onPapers?: () => void;
  children?: ReactNode;
}) => (
  <div className="flex flex-wrap items-center gap-2">
    <span className="text-caption text-text-secondary">เอกสาร</span>
    {onPapers && (
      <Button size="sm" onClick={onPapers}>
        เปิดเอกสาร
      </Button>
    )}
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

const stepLabel: Record<Exclude<RoundKind, "cmReceive">, string> = {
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
    const label =
      kind === "cmReceive"
        ? `รับที่ ${smokerOf(entries(db, "smokeOrder", lot.id).at(-1)?.values)}`
        : stepLabel[kind];
    return entry ? (
      <InlineNote
        key={kind}
        ws={ws}
        edit={edit}
        entry={entry}
        label={label}
        spots={stepSpots[kind]}
      >
        {figures}
      </InlineNote>
    ) : (
      <StatusTile
        key={kind}
        label={label}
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

/** The Owner's 「Archive」 on a PO's row and over the open PO, or 「Unarchive」 on an archived one; each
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
            : `ย้าย ${lot.poId} ไปอยู่ใน Archived จดเพิ่มไม่ได้ และแจ้งเตือนของ PO นี้จะไม่ขึ้นในกระดิ่ง`}
        </ConfirmDialog>
      )}
    </>
  );
}

/** Whether a PO's bill is paid, as Accounting reads it (`ledgerRows`: a seller's payments
 *  fill its POs oldest first, so a payment may settle an older PO of the seller before this
 *  one), and 「จ่ายเงิน」 while it is not: the `pay` form with the seller and what is left.
 *  The badge comes first, then the action buttons (`children` after 「จ่ายเงิน」), which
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

function LotHead({
  ws,
  can,
  lot,
  onPapers,
}: Props & { lot: Lot; onPapers: () => void }) {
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
  const files = attachedFiles(ws, lot.id);
  const printable =
    !!order ||
    of("packingList").length > 0 ||
    of("dispatch").length > 0 ||
    of("return").length > 0;
  return (
    <>
      <div className={title}>
        <PoNumber ws={ws} lot={lot} />
        <span className="text-body-sm text-text-secondary">
          {["PO รมควัน", order && smokerOf(order.values), lotMeat(db, lot.id)]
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
            "คงเหลือที่ผู้ขาย / ผู้ให้บริการ",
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
              + {titles.smokingInvoice}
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
        <Small>ยังไม่มีรอบส่ง</Small>
      )}
      <h3 className={section}>สรุปทั้ง PO</h3>
      <dl className={facts}>
        <Fact label={`น้ำหนักรับที่ ${smokerOf(order?.values)}`}>
          {info.receivedKg.format()}
        </Fact>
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
        <Fact label="คงเหลือที่ผู้ขาย / ผู้ให้บริการ">
          <Kg value={info.centralKg} />
        </Fact>
      </dl>
      <Documents onPapers={printable ? onPapers : undefined}>
        {!printable && !files.length && <Small>ยังไม่มีเอกสาร</Small>}
        {files}
      </Documents>
    </>
  );
}

function PoHead({
  ws,
  can,
  po,
  onPapers,
}: Props & { po: Lot; onPapers: () => void }) {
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
        <Fact label="เนื้อที่ฝากไว้กับผู้ขาย / ผู้ให้บริการ">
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
            "ฝากไว้กับผู้ขาย / ผู้ให้บริการ",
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
      <h3 className={section}>Invoice {v.supplier || "เนื้อ"}</h3>
      {invoice ? (
        <InvoiceSummary ws={ws} edit={edit} entry={invoice} />
      ) : can("meatInvoice") ? (
        <div className={buttons}>
          <Button
            variant="secondary"
            onClick={() => ws.jot({ kind: "meatInvoice", lotId: po.id })}
          >
            + {titles.meatInvoice}
          </Button>
        </div>
      ) : (
        <Small>ยังไม่มี Invoice</Small>
      )}
      {(purchase || files.length > 0) && (
        <Documents onPapers={purchase ? onPapers : undefined}>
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
