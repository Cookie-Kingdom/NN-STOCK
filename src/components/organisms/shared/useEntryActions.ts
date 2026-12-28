"use client";

import { useRef } from "react";
import { useRowEdit } from "@/components/organisms/shared/useRowEdit";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { today } from "@/lib/format";
import {
  latestDatabase,
  saveDatabase,
  saveDatabaseOrConflict,
} from "@/lib/persistence";
import {
  documentState,
  documentStates,
  forgetName,
  mutate,
  titles,
  undoGroup,
  type Actor,
  type Database,
  type DocumentState,
  type Entry,
  type Remembered,
  type Values,
  noteTitle,
} from "@/lib/store";

/** An edit of a note as `by` saves it: `values` laid over the note's (`toDate` its new day),
 *  `toLotId` its new lot (none keeps it). The one save of the composer's form and of a row
 *  edited in place; throws `mutate`'s refusal. */
export const editEntry = (
  db: Database,
  by: Actor,
  targetId: string,
  { toDate = "", ...values }: Values,
  toLotId = "",
) =>
  mutate(
    db,
    by,
    "entryEdit",
    { targetId, values: JSON.stringify(values), toDate, toLotId },
    "",
    today(),
  );

/** A note edited in place (`NoteEditFields`): `start(id, noteDraft(...))`, then ✓ saves
 *  `editEntry` on the latest log and toasts 「แก้แล้ว」. */
export function useNoteEdit(ws: Pick<Workspace, "account" | "setToast">) {
  return useRowEdit(
    (id, draft) => editEntry(latestDatabase(), ws.account, id, draft),
    (id) => {
      const kind = latestDatabase().entries.find((e) => e.id === id)?.kind;
      ws.setToast(`แก้แล้ว: ${kind ? titles[kind] : ""}`);
    },
  );
}

/** Delete. 「ลบ」 asks first (the confirm the composer shows), and a delete is still put back
 *  by 「เลิกทำ」 on its toast, and by nothing after that. A refusal by `mutate` is the red toast; one by the
 *  server is said by persistence (`DatabaseErrorToast`). */
export function useEntryActions(
  ws: Pick<Workspace, "account" | "setToast" | "fail" | "setDeleting">,
) {
  // The toast's undo outlives the row that was deleted, so no React state here.
  const busy = useRef(false);
  /** Saves what `change` makes of the latest log and resolves to the id of its last entry,
   *  or "" when nothing was saved. After a revision conflict it is rebuilt once on the
   *  reloaded log. */
  async function save(make: (db: Database) => Database) {
    if (busy.current) return "";
    busy.current = true;
    try {
      const change = () => make(latestDatabase());
      let next = change();
      let result = await saveDatabaseOrConflict(next);
      if (result === "conflict") {
        next = change();
        result = (await saveDatabase(next)) ? "saved" : "failed";
      }
      return result === "saved" ? next.entries.at(-1)!.id : "";
    } catch (error) {
      ws.fail(error instanceof Error ? error.message : "บันทึกไม่สำเร็จ");
      return "";
    } finally {
      busy.current = false;
    }
  }
  /** Saves a `void` naming `targetId`. */
  const saveVoid = (targetId: string) =>
    save((db) => mutate(db, ws.account, "void", { targetId }, "", today()));
  /** Deletes an entry; its toast offers the undo. */
  const confirmRemove = async (entry: Entry) => {
    const title = noteTitle(entry.kind, entry.values);
    // An archive's delete is its Unarchive.
    const [done, back] =
      entry.kind === "archive"
        ? ["Unarchive แล้ว", "Archive แล้ว"]
        : [`ลบแล้ว: ${title}`, `กู้คืนแล้ว: ${title}`];
    const voidId = await saveVoid(entry.id);
    if (voidId)
      ws.setToast(done, async () => {
        if (await saveVoid(voidId)) ws.setToast(back);
      });
  };
  /** What a 「ลบ」 button calls: opens the confirm on `entry`. */
  const remove = (entry: Entry) => ws.setDeleting(entry);
  /** Takes back an older change (a delete, an edit, a renumbering) from Daily Log: a void of
   *  it, or of every delete of its whole-lot action (`values.group`) at once. It is not
   *  undone again (`voidBlock`), so its toast offers nothing. */
  const undo = async (change: Entry, title: string) => {
    const group = change.kind === "void" ? change.values.group : "";
    const saved = await save((db) =>
      group
        ? undoGroup(db, ws.account, group, today())
        : mutate(db, ws.account, "void", { targetId: change.id }, "", today()),
    );
    if (saved) ws.setToast(`เลิกทำแล้ว: ${title}`);
  };
  /** Marks the document of money paid out as in hand or not (`docs` of `notes`), at once; its
   *  toast puts back what each had. */
  const markDocuments = async (
    notes: Entry[],
    state: DocumentState,
    title: string,
  ) => {
    const put = (to: (e: Entry) => DocumentState) =>
      save((db) =>
        notes
          .filter((e) => documentState(e.kind, e.values) !== state)
          .reduce(
            (next, e) => editEntry(next, ws.account, e.id, { docs: to(e) }),
            db,
          ),
      );
    if (await put(() => state))
      ws.setToast(`${documentStates[state]}: ${title}`, async () => {
        if (await put((e) => documentState(e.kind, e.values)))
          ws.setToast(`เลิกทำแล้ว: ${title}`);
      });
  };
  /** Takes a name out of the ones a form suggests; the Owner's alone, who keeps `config`. */
  const forget =
    ws.account.role === "owner"
      ? (group: Remembered, name: string) =>
          void save((db) => forgetName(db, ws.account, group, name, today()))
      : undefined;
  return { remove, confirmRemove, undo, markDocuments, forget };
}
