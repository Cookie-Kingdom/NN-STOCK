/** What each account may see and change of the log, and what its bell tells. */
import {
  canChange,
  changeKinds,
  editableKinds,
  firstDay,
  isEditOverlay,
  isNoteKind,
  kindInfo,
  managerKinds,
  titles,
  unpack,
  voidableKinds,
  type Actor,
  type Database,
  type Entry,
  type EntryKind,
  type Role,
} from "./model";
import { byDateAt, isVoided, liveEntries, projectsOf } from "./derived";
/** The part of the raw log an account sees, changes included (the Daily Log reads it). The
 *  Owner: everything. A Manager: everything the server sent it (`managerScope`). A branch: the entries stamped with it, plus every change to one of them
 *  and every undo of such a change, whoever made it. A change comes after what it names in the
 *  log, so one pass in log order follows the chain. The Owner's payments for a branch reach it
 *  for stock only and are never listed. */
export function visibleEntries(db: Database, by: Actor): Entry[] {
  if (by.role !== "branch") return db.entries;
  const seen = new Set<string>();
  for (const e of db.entries)
    if (
      (e.role === "branch" && e.branch === by.branch) ||
      (changeKinds.includes(e.kind) && seen.has(e.values.targetId))
    )
      seen.add(e.id);
  return db.entries.filter((e) => seen.has(e.id));
}
/** Whether `e` is a move of stock in or out of `branch` that the Owner or the Manager jotted: a
 *  transfer from or to it, goods bought straight into it, or a balance set at it. The branch reads it (Daily Log, the
 *  bell) and changes nothing of it; a payment for the branch that buys no stock is not one. */
const movesStockAt = (e: Entry, branch = "") =>
  e.role !== "branch" &&
  !!branch &&
  (e.kind === "transfer"
    ? [e.values.from, e.values.to].includes(branch)
    : e.branch === branch &&
      (e.kind === "stockAdjust" ||
        ((e.kind === "expense" || e.kind === "pay") &&
          !!e.values.qty &&
          e.values.status !== "cancelled")));
/** The Bangkok day of a moment `at`. */
const dayOf = (at: string) =>
  new Date(at).toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" });
/** The day a note is shown and listed under: its own, but the day it was saved for the meat a
 *  deleted PO รมควัน left (`carryOvers` files it under `firstDay`, so it counts on every day). */
export const listedDay = (e: Entry) =>
  e.kind === "meatStock" && e.date === firstDay ? dayOf(e.at) : e.date;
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
    .sort((a, b) =>
      byDateAt(
        { date: listedDay(a), at: a.at },
        { date: listedDay(b), at: b.at },
      ),
    )
    .reverse();
}
/** What a row of the Daily Log did: a note jotted, an edit, a delete, or the delete of a
 *  change (`undo`: it puts a deleted note back, or an edit's old values). */
type LogAction = "jot" | "edit" | "void" | "undo";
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
};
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
  transfer: "branch",
  meatStock: "branch",
  stockAdjust: "branch",
  archive: "lot",
  lotEdit: "lot",
};
/** The Daily Log of an account: one row per entry it may see (`visibleEntries`, and for a
 *  branch the stock moved in or out of it, `movesStockAt`; settings are not notes), newest first by when it was saved (`at`), never by the day a note is about.
 *  `group` keeps the notes of one group, and a change with the note it is about. `project` keeps
 *  the notes of one project (`projectsOf`; "" the company's), and an edit that moved a note
 *  between projects under both. */
export function logRows(
  db: Database,
  by: Actor,
  group: LogGroup = "all",
  project?: string,
): LogRow[] {
  const seen = new Set(visibleEntries(db, by).map((e) => e.id));
  // A branch also reads what was moved in or out of it, with the changes of it.
  if (by.role === "branch")
    for (const e of db.entries)
      if (
        movesStockAt(e, by.branch) ||
        (changeKinds.includes(e.kind) && seen.has(e.values.targetId))
      )
        seen.add(e.id);
      // An edit that sent the goods to this branch (or took them from it) brings its note.
      else if (
        e.kind === "entryEdit" &&
        !!by.branch &&
        [e.values["to.from"], e.values["to.to"]].includes(by.branch)
      )
        seen.add(e.id).add(e.values.targetId);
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
    let was = e;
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
      was = before;
      action = undone ? "undo" : e.kind === "void" ? "void" : "edit";
      label = undo ?? (e.kind === "void" ? "ลบ" : "แก้ไข");
      note =
        action === "edit"
          ? {
              ...before,
              // Laid over the note: an edit saved since 2026-12-18 holds only the keys it changed.
              values: {
                ...before.values,
                ...unpack("from.", v),
                ...unpack("to.", v),
              },
              date: v.toDate || before.date,
              lotId: v.toLotId || before.lotId,
            }
          : undone && change.kind === "entryEdit"
            ? {
                ...before,
                values: { ...before.values, ...unpack("from.", change.values) },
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
      // The retired notes of a Lot (Packing List, the seller's freezer) are Lot notes too.
      (group !== "all" &&
        noteGroup !== group &&
        !(
          group === "lot" &&
          (note.kind === "packingList" || note.kind === "foodivaReturnReceive")
        )) ||
      (project !== undefined &&
        ![was, note].some((x) => projectsOf(db, x).includes(project)))
    )
      continue;
    rows.push({
      entry: e,
      action,
      label,
      note,
      day: dayOf(e.at),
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
 *  included (2026-11-29), a Manager its own, a branch its own branch's. */
export function editBlock(db: Database, target: Entry, by: Actor) {
  if (!editableKinds.includes(target.kind))
    return "รายการชนิดนี้แก้ไขย้อนหลังไม่ได้";
  if (isVoided(db, target.id)) return "รายการนี้ถูกลบแล้ว";
  if (!canChange(by, target)) return "แก้ไขได้เฉพาะรายการของบัญชีนี้";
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
 *  included); a Manager only its own, a branch only its own branch's, never a change the Owner
 *  made. The changes of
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
/** Whether `by` saved `e` itself. */
const savedBy = (e: Entry, by: Actor) =>
  by.role === "branch"
    ? e.role === "branch" && e.branch === by.branch && !e.actor
    : by.role === "manager"
      ? e.actor === "manager"
      : e.actor === "owner" || (e.role === "owner" && !e.actor);
/** What a Manager works on: the money out and the stock, never the money in or the POs. */
const managerNews: EntryKind[] = [...managerKinds, "daily", "stockItem"];
/** The bell (2026-12-27): what the other accounts saved in the last 7 days that concerns `by`,
 *  newest first, never its own doing and never something still to jot. The Owner: everything a
 *  branch or the Manager did. A Manager: `managerNews`. A branch: the rows of its Daily Log, so
 *  the stock moved in, out or set for it and the changes of its own notes; what the Owner buys
 *  into คลังกลาง is nothing to it. */
export function news(db: Database, by: Actor, today: string): LogRow[] {
  const from = new Date(Date.parse(today) - 6 * 86400000)
    .toISOString()
    .slice(0, 10);
  return logRows(db, by).filter(
    (row) =>
      row.day >= from &&
      !savedBy(row.entry, by) &&
      (by.role !== "manager" || managerNews.includes(row.note.kind)),
  );
}
