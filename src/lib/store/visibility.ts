/** What each account may see and change of the log, and the list of everything yellow. */
import {
  branches,
  canChange,
  centralPlace,
  changeKinds,
  entryBy,
  editableKinds,
  isEditOverlay,
  isNoteKind,
  kindInfo,
  missingKeys,
  payCategories,
  placeName,
  rentCategory,
  titles,
  unpack,
  voidableKinds,
  type Actor,
  type Database,
  type Entry,
  type EntryKind,
  type NoteKind,
  type Role,
  type Sheet,
} from "./model";
import {
  byDateAt,
  countStatus,
  entries,
  supplyReceiptOf,
  scopePoints,
  type SaleScope,
  pendingTransfers,
  saleDue,
  uncheckedTransfers,
  isVoided,
  liveEntries,
  lotInfo,
  outflows,
  archivedLots,
  poInfo,
  purchaseLots,
  shipments,
} from "./derived";
/** The part of the raw log an account sees, changes included (the Daily Log reads it). The
 *  Owner: everything. A branch: the entries stamped with it, plus every change to one of them
 *  and every undo of such a change, whoever made it. A change comes after what it names in the
 *  log, so one pass in log order follows the chain. The Owner's payments for a branch reach it
 *  for stock only and are never listed. */
export function visibleEntries(db: Database, by: Actor): Entry[] {
  if (by.role === "owner") return db.entries;
  const seen = new Set<string>();
  for (const e of db.entries)
    if (
      (e.role === "branch" && e.branch === by.branch) ||
      (changeKinds.includes(e.kind) && seen.has(e.values.targetId))
    )
      seen.add(e.id);
  return db.entries.filter((e) => seen.has(e.id));
}
/** The notes of an account: live, with their edits laid over, newest first.
 *  Settings are not notes, and neither is an archive of a PO or its renumbering. */
export function visibleNotes(db: Database, by: Actor): Entry[] {
  const seen = new Set(visibleEntries(db, by).map((e) => e.id));
  return liveEntries(db)
    .filter(
      (e) =>
        e.kind !== "config" &&
        e.kind !== "archive" &&
        e.kind !== "lotEdit" &&
        seen.has(e.id),
    )
    .sort(byDateAt)
    .reverse();
}
/** What a row of the Daily Log did: a note jotted, an edit, a delete, or the delete of a
 *  change (`undo`: it puts a deleted note back, or an edit's old values). */
export type LogAction = "jot" | "edit" | "void" | "undo";
export type LogGroup = "all" | "lot" | "money" | "branch";
export type LogRow = {
  /** The entry that was saved: the note itself, or the change. */
  entry: Entry;
  action: LogAction;
  /** จด, แก้ไข, ลบ, or what the undo did. */
  label: string;
  /** The note the row is about, as it read once `entry` was saved: a jot as it was jotted,
   *  not as later edits left it. With no `values` when the log does not hold the note. */
  note: Entry;
  /** The Bangkok day `entry.at` falls on. */
  day: string;
  /** What came after: the note was deleted or edited, the change undone. */
  later: "" | "deleted" | "edited" | "undone";
  /** สาขา / จุดเก็บ (2026-12-13): the place the note is of: a move's `to`, an adjustment's
   *  `warehouse`, a count's `place`, else its branch ("" for none). */
  place: string;
  /** ผู้บันทึก: who saved `entry`; the Owner jotting for a point "Owner · แทน <point>". */
  who: string;
};
/** Every place a note is of: a move both its ends. */
const notePlaces = (note: Entry) =>
  note.kind === "transfer"
    ? [note.values.to ?? "", note.values.from ?? ""]
    : note.kind === "stockAdjust"
      ? [note.values.warehouse || note.branch]
      : note.kind === "stockCount" || note.kind === "workDay"
        ? [note.values.place || note.branch]
        : [note.branch];
const undoLabels: Partial<Record<EntryKind, string>> = {
  void: "กู้คืนรายการ",
  entryEdit: "ย้อนกลับการแก้ไข",
  archive: "Unarchive",
  lotEdit: "ย้อนกลับการแก้ไขเลข PO",
};
/** The note a change names, from what the change itself carries. */
const named = (change: Entry): Entry => ({
  id: change.values.targetId,
  kind: change.values.targetKind as EntryKind,
  role: change.values.targetRole as Role,
  lotId: change.lotId,
  branch: change.values.targetBranch ?? "",
  date: change.values.targetDate,
  at: change.at,
  values: {},
});
/** The ledger's two kinds in the filter: `kindInfo` keeps them a group of their own (`kindsFor`
 *  reads it: the Owner jots both), the Daily Log files an expense under money and a move of
 *  stock under the branches, so every note is in one group. An archive of a PO is a Lot row. */
const ledgerGroups: Partial<Record<EntryKind, LogGroup>> = {
  expense: "money",
  // Retired 2026-12-07: an old staff reimbursement still reads under money.
  reimburse: "money",
  // Retired 2026-12-07: an old payable still reads under money.
  payable: "money",
  // A work day is a wage owed (Staff 2026-12-13).
  workDay: "money",
  transfer: "branch",
  meatStock: "branch",
  stockAdjust: "branch",
  archive: "lot",
  lotEdit: "lot",
};
/** The Daily Log of an account: one row per entry it may see (`visibleEntries`; settings are
 *  not notes), newest first by when it was saved (`at`), never by the day a note is about.
 *  `group` keeps the notes of one group, and a change with the note it is about. `scope`
 *  (2026-12-13, a project's log): only the notes of its points (`scopePoints`), a move to or
 *  from one of them included. */
export function logRows(
  db: Database,
  by: Actor,
  group: LogGroup = "all",
  scope?: SaleScope,
): LogRow[] {
  const seen = new Set(visibleEntries(db, by).map((e) => e.id));
  const inScope = scope && scopePoints(db.config, scope);
  const byId = new Map(db.entries.map((e) => [e.id, e]));
  const edited = new Set(
    db.entries
      .filter((e) => e.kind === "entryEdit" && !isVoided(db, e.id))
      .map((e) => e.values.targetId),
  );
  // Each note as it reads at this point of the log.
  const now = new Map<string, Entry>();
  const rows: LogRow[] = [];
  for (const e of db.entries) {
    if (e.kind === "config") continue;
    const v = e.values;
    let action: LogAction = "jot";
    let label = "จด";
    let note = e;
    if (changeKinds.includes(e.kind)) {
      const target = byId.get(v.targetId);
      // An undo names the change it undoes, and that names the note.
      const undo =
        e.kind === "void"
          ? // The undo of an Unarchive archives the PO again.
            target?.kind === "void" && target.values.targetKind === "archive"
            ? "Archive"
            : undoLabels[(v.targetKind || target?.kind) as EntryKind]
          : undefined;
      const undone = !!undo;
      const change = (undone && target) || e;
      // An Unarchive is about the archive itself: it names no note (nor does a renumbering's undo).
      const before =
        change.kind === "archive" || change.kind === "lotEdit"
          ? change
          : (now.get(change.values.targetId) ?? named(change));
      action = undone ? "undo" : e.kind === "void" ? "void" : "edit";
      label = undo ?? (e.kind === "void" ? "ลบ" : "แก้ไข");
      note =
        action === "edit"
          ? {
              ...before,
              values: { ...unpack("from.", v), ...unpack("to.", v) },
              date: v.toDate || before.date,
              lotId: v.toLotId || before.lotId,
            }
          : undone && change.kind === "entryEdit"
            ? {
                ...before,
                values: unpack("from.", change.values),
                date: change.values.fromDate || before.date,
                lotId: change.values.fromLotId || before.lotId,
              }
            : before;
    } else if (e.kind === "archive") label = "Archive";
    else if (e.kind === "lotEdit") label = titles.lotEdit;
    now.set(note.id, note);
    const noteGroup =
      ledgerGroups[note.kind] ??
      (isNoteKind(note.kind) ? kindInfo[note.kind].group : "");
    if (
      !seen.has(e.id) ||
      (inScope && !notePlaces(note).some((place) => inScope.includes(place))) ||
      // The retired notes of a Lot (Packing List, Foodiva's freezer) are Lot notes too.
      (group !== "all" &&
        noteGroup !== group &&
        !(
          group === "lot" &&
          (note.kind === "packingList" || note.kind === "foodivaReturnReceive")
        ))
    )
      continue;
    rows.push({
      entry: e,
      action,
      label,
      note,
      place: notePlaces(note)[0] ?? "",
      who:
        e.role === "branch"
          ? e.actor === "owner"
            ? `Owner · แทน ${placeName(db.config, e.branch)}`
            : `ผู้ดูแล${placeName(db.config, e.branch)}`
          : entryBy(e),
      day: new Date(e.at).toLocaleDateString("en-CA", {
        timeZone: "Asia/Bangkok",
      }),
      later:
        action !== "jot"
          ? isVoided(db, e.id)
            ? "undone"
            : ""
          : isVoided(db, e.id)
            ? e.kind === "archive" || e.kind === "lotEdit"
              ? "undone"
              : "deleted"
            : edited.has(e.id)
              ? "edited"
              : "",
    });
  }
  // Stable, then reversed: of two saved in the same instant the later in the log is first.
  return rows
    .sort((a, b) => Date.parse(a.entry.at) - Date.parse(b.entry.at))
    .reverse();
}
/** Why `by` may not edit `target` ("" when it may): the Owner edits any note, a branch's
 *  included (2026-11-29), a branch its own branch's. A transfer's receipt only the Owner
 *  (T10: its date, note and the `checkNote` that closes ค้างตรวจ; `mutate` keeps the rest):
 *  a branch deletes it and receives again. */
export function editBlock(db: Database, target: Entry, by: Actor) {
  if (!editableKinds.includes(target.kind))
    return "รายการชนิดนี้แก้ไขย้อนหลังไม่ได้";
  if (isVoided(db, target.id)) return "รายการนี้ถูกลบแล้ว";
  if (!canChange(by, target)) return "แก้ไขได้เฉพาะรายการของบัญชีนี้";
  if (target.kind === "transferReceive" && by.role !== "owner")
    return "รายการชนิดนี้แก้ไขย้อนหลังไม่ได้";
  // 2026-12-13: a confirmed count stays as it was adjusted; the adjustment is undone by a delete.
  if (target.kind === "stockCount" && countStatus(db, target) === "confirmed")
    return "ผลนับนี้ยืนยันปรับแล้ว ลบการปรับยอดก่อน";
  if (target.kind === "stockAdjust" && target.values.countId)
    return "การปรับยอดจากผลนับแก้ไขไม่ได้ ให้ลบเพื่อยกเลิกการยืนยัน";
  // Inventory 2026-12-13: a supply PO stays as it was received; its receipt goes first.
  if (target.kind === "supplyOrder" && supplyReceiptOf(db, target.id))
    return "ใบสั่งซื้อนี้รับของแล้ว ลบการรับของก่อน";
  return "";
}
/** Edits applied to one entry, oldest first; a voided one no longer applies, so it is left out. */
function entryEdits(db: Database, targetId: string) {
  const target = db.entries.find((e) => e.id === targetId);
  return db.entries.filter(
    (e) =>
      e.values.targetId === targetId &&
      isEditOverlay(e, target) &&
      !isVoided(db, e.id),
  );
}
/** Why `by` may not delete `target` ("" when it may). Deleting an edit undoes it, deleting a
 *  delete puts the entry back. The Owner deletes and undoes any entry (a branch's note
 *  included); a branch only its own branch's, never a change the Owner made. The changes of
 *  one entry are a stack: only its latest edit is undone, and an undo is not undone (edit or
 *  delete again instead). That also keeps every void within two steps of the entry it is
 *  about, which is as far as scope_app_state follows them for a branch. */
export function voidBlock(db: Database, target: Entry, by: Actor) {
  if (!voidableKinds.includes(target.kind)) return "รายการชนิดนี้ลบไม่ได้";
  if (isVoided(db, target.id))
    return changeKinds.includes(target.kind)
      ? "รายการนี้ย้อนกลับแล้ว"
      : "รายการนี้ถูกลบแล้ว";
  const about = db.entries.find((e) => e.id === target.values.targetId);
  if (!canChange(by, target)) return "ลบได้เฉพาะรายการของบัญชีนี้";
  if (target.kind === "void" && (!about || changeKinds.includes(about.kind)))
    return "รายการนี้ย้อนกลับไม่ได้ ให้แก้ไขหรือลบใหม่แทน";
  // T10: a received transfer goes only once its receipt is deleted.
  if (
    target.kind === "transfer" &&
    entries(db, "transferReceive").some(
      (e) => e.values.transferId === target.id,
    )
  )
    return "ลบการรับก่อน";
  if (target.kind === "supplyOrder" && supplyReceiptOf(db, target.id))
    return "ใบสั่งซื้อนี้รับของแล้ว ลบการรับของก่อน";
  // Restoring a deleted receipt: its PO / transfer may have been received again since.
  if (
    target.kind === "void" &&
    about?.kind === "supplyReceive" &&
    supplyReceiptOf(db, about.values.orderId)
  )
    return "ใบสั่งซื้อนี้รับของแล้ว ลบการรับของใหม่ก่อน";
  if (
    target.kind === "void" &&
    about?.kind === "transferReceive" &&
    entries(db, "transferReceive").some(
      (e) => e.values.transferId === about.values.transferId,
    )
  )
    return "รายการนี้ยืนยันรับแล้ว ลบการรับใหม่ก่อน";
  if (target.kind === "stockCount" && countStatus(db, target) === "confirmed")
    return "ผลนับนี้ยืนยันปรับแล้ว ลบการปรับยอดก่อน";
  if (
    target.kind === "entryEdit" &&
    entryEdits(db, target.values.targetId).at(-1)?.id !== target.id
  )
    return "ย้อนกลับการแก้ไขล่าสุดของรายการนี้ก่อน";
  if (target.kind === "lotEdit") {
    const lotId = target.values.targetLotId;
    const latest = db.entries.findLast(
      (e) =>
        e.kind === "lotEdit" &&
        e.values.targetLotId === lotId &&
        !isVoided(db, e.id),
    );
    if (latest?.id !== target.id) return "ย้อนกลับการแก้ไขเลข PO ล่าสุดก่อน";
    const number = target.values.fromPoId.trim().toLowerCase();
    if (
      db.lots.some(
        (l) => l.id !== lotId && l.poId.trim().toLowerCase() === number,
      )
    )
      return `เลข PO「${target.values.fromPoId}」ซ้ำกับ PO อื่น`;
  }
  return "";
}
/** One thing that is yellow, and what selecting it opens: a form (`kind`, with the date, lot
 *  or category to start from), the edit of an entry (`editId`) or the Stock or Inventory page. One
 *  with none of the three opens nothing (`todoOpens`): a branch's note the Owner only watches. */
export type Todo = {
  text: string;
  kind?: NoteKind;
  date?: string;
  lotId?: string;
  /** A round step's form starts on this dispatch round. */
  dispatchId?: string;
  category?: string;
  /** A receipt's form (`transferReceive`) starts on this transfer. */
  transferId?: string;
  editId?: string;
  page?: "stock" | "meatStock";
};
/** The page that holds each daily sheet, by the name the menu gives it. */
const sheetPages = {
  meat: { page: "meatStock", label: "Stock" },
  materials: { page: "stock", label: "Inventory" },
} as const;
export const todoOpens = (todo: Todo) =>
  !!(todo.kind || todo.editId || todo.page);
const thaiDate = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("th-TH", {
    ...options,
    timeZone: "UTC",
  });
const shortDate = (date: string) =>
  thaiDate(date, { day: "numeric", month: "short" });
const n = (qty = "") =>
  (Number(qty) || 0).toLocaleString("th-TH", { maximumFractionDigits: 2 });
/** Spec section 7: everything yellow for an account, as one list for the bell. A branch lists its own branch; the Owner both, each
 *  line led by the branch name: the sale of each of the last 7 days the branch was open and
 *  jotted none (`saleDue`), never a daily sheet not saved. A branch: each transfer waiting
 *  for its receipt (T10). The Owner: each draft transfer (T09) and each receipt ค้างตรวจ (T10).
 *  A lot flagged `old` or archived
 *  (V2-DOC-05) and the notes on it raise none. */
export function todos(db: Database, by: Actor, today: string): Todo[] {
  const list: Todo[] = [];
  const old = new Set([
    ...db.lots.filter((lot) => lot.old).map((lot) => lot.id),
    ...archivedLots(db).keys(),
  ]);
  const own = by.role === "branch";
  for (const branch of own ? [by.branch ?? ""] : branches) {
    const lead = own ? "" : `${branch}: `;
    for (let back = 0; back < 7; back++) {
      const date = new Date(Date.parse(today) - back * 86400000)
        .toISOString()
        .slice(0, 10);
      // Only the branch jots its sale: for the Owner the line is a status. A day the branch
      // jotted nothing on (the shop was closed) raises none, and neither does a sheet not saved.
      if (saleDue(db, branch, date))
        list.push({
          text: `${lead}ยอดขาย ${back ? shortDate(date) : "วันนี้"}`,
          ...(own && { kind: "sale" as const, date }),
        });
    }
  }
  const moved = (e: Entry) =>
    `${e.values.transferNumber ? `${e.values.transferNumber} ` : ""}${e.values.itemName || e.values.item || ""}`.trim();
  // T10: a branch receives what was sent to it; the line opens the receipt on that transfer.
  if (own)
    for (const e of pendingTransfers(db, by.branch ?? ""))
      list.push({
        text: `รอรับของ ${moved(e)} ${n(e.values.qty)} จาก${placeName(db.config, e.values.from ?? "")} (${shortDate(e.date)})`,
        kind: "transferReceive",
        transferId: e.id,
        date: today,
      });
  // 2026-12-13: a count with a difference waits for the Owner (ยืนยันปรับ or ให้นับใหม่); one
  // sent back waits for its point to count again. Both open the Stock page's counts.
  for (const e of entries(db, "stockCount")) {
    const status = countStatus(db, e);
    const v = e.values;
    if (!own && status === "pending")
      list.push({
        text: `ผลนับ${placeName(db.config, v.place || centralPlace)}: ${v.itemName} ต่าง ${n(String(Number(v.qty) - Number(v.before)))} รอยืนยัน`,
        page: "stock",
      });
    if (own && status === "recount" && v.place === by.branch)
      list.push({
        text: `ให้นับใหม่ ${v.itemName}: ${v.recountNote}`,
        page: "stock",
      });
  }
  if (!own) {
    // T09: each draft transfer waits for the Owner to confirm it (an edit of the draft).
    for (const e of entries(db, "transfer"))
      if (e.values.draft === "1")
        list.push({
          text: `ร่างย้ายของรอยืนยัน ${shortDate(e.date)}: ${moved(e) || "ยังไม่ระบุรายการ"}`,
          editId: e.id,
        });
    // T10: a receipt short of what was sent is ค้างตรวจ until the Owner notes the check.
    for (const t of uncheckedTransfers(db))
      list.push({
        text: `ค้างตรวจ ${placeName(db.config, t.transfer.values.to ?? "")}: ${moved(t.transfer)} ขาด ${n(String(t.toCheck))}`,
        editId: t.receipt?.id,
      });
    // A PO รมควัน: no round yet, each round's missing steps, no invoice (V2-LOT-01).
    for (const lot of shipments(db).reverse()) {
      if (old.has(lot.id)) continue;
      const info = lotInfo(db, lot.id);
      const lotTodo = (kind: NoteKind) =>
        list.push({
          text: `${lot.poId}: ยังไม่ได้จด ${titles[kind]}`,
          kind,
          lotId: lot.id,
        });
      if (!info.rounds.length) lotTodo("dispatch");
      for (const round of info.rounds)
        for (const kind of round.missing)
          list.push({
            text: `${lot.poId} รอบ ${round.number}: ยังไม่ได้จด ${titles[kind]}`,
            kind,
            lotId: lot.id,
            dispatchId: round.dispatch.id,
          });
      if (info.missing.includes("smokingInvoice")) lotTodo("smokingInvoice");
    }
    // A PO เนื้อ: its waste to receive, and its invoice once meat was sent from it.
    for (const lot of purchaseLots(db).reverse()) {
      if (old.has(lot.id)) continue;
      const po = poInfo(db, lot.id);
      if (po.wastePending)
        list.push({
          text: `เนื้อรอรับ ${lot.poId} ${po.wasteKg.toLocaleString("th-TH", { maximumFractionDigits: 2 })} กก.`,
          kind: "ownerWasteReceive",
          lotId: lot.id,
        });
      if (po.sentKg > 0 && !po.invoice)
        list.push({
          text: `${lot.poId}: ยังไม่ได้จด Invoice Foodiva`,
          kind: "meatInvoice",
          lotId: lot.id,
        });
    }
    const month = today.slice(0, 7);
    const rent = payCategories(db.config).find((c) => c.id === rentCategory);
    // A rent category deleted in Settings is not asked for: the pay form no longer offers it.
    if (
      !rent?.removed &&
      !outflows(db).some(
        (o) => o.category === rentCategory && o.date.startsWith(month),
      )
    )
      list.push({
        text: `${rent?.name ?? "ค่าเช่า/น้ำไฟ"} ของ${thaiDate(today, { month: "long", year: "numeric" })}`,
        kind: "pay",
        category: rentCategory,
      });
  }
  for (const e of visibleNotes(db, by)) {
    const missing = missingKeys(e.values, e.kind).length;
    // A branch's gaps are the branch's bell alone (2026-11-25: the Owner's bell stays quiet).
    if (!own && e.role === "branch") continue;
    // A draft transfer has its own line above: its gaps are filled when it is confirmed.
    if (e.kind === "transfer" && e.values.draft === "1") continue;
    if (missing && !old.has(e.lotId))
      list.push({
        text: `${titles[e.kind]} ${shortDate(e.date)}: ยังไม่ได้จด ${missing} ช่อง`,
        // A note this account may not edit is a status line; a sheet is saved again from its page.
        ...(!editBlock(db, e, by) &&
          (e.kind === "daily"
            ? { page: sheetPages[e.values.sheet as Sheet]?.page }
            : { editId: e.id })),
      });
  }
  return list;
}
