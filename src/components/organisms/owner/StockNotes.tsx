"use client";

import { Caption } from "@/components/atoms/Text";
import { DayCard } from "@/components/molecules/DayCard";
import { ShowMore, useShowMore } from "@/components/molecules/ShowMore";
import { NoteRow } from "@/components/organisms/shared/NoteRow";
import { useNoteEdit } from "@/components/organisms/shared/useEntryActions";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { visibleNotes, type Entry } from "@/lib/store";

/** Whether a move or a set balance is at one of the places `spots`: a project page's notes. */
export const notedAt = ({ values: v }: Entry, spots: string[]) =>
  [v.from, v.to, v.warehouse].some((place) => spots.includes(place));

/** The notes a stock page's figures are worked out from (`pick`), newest first, five at a
 *  time: each a NoteRow, whose 「แก้ไข」 (in place, one row at a time) and 「ลบ」 follow
 *  editBlock / voidBlock. */
export function StockNotes({
  ws,
  title,
  pick,
}: {
  ws: Workspace;
  title: string;
  pick: (e: Entry) => boolean;
}) {
  const notes = visibleNotes(ws.db, ws.account).filter(pick);
  const { limit, more } = useShowMore("", 5);
  const edit = useNoteEdit(ws);
  return (
    <DayCard
      aria-label={title}
      title={title}
      aside={<Caption>{notes.length} รายการ</Caption>}
    >
      {notes.length ? (
        notes
          .slice(0, limit)
          .map((e) => (
            <NoteRow key={e.id} entry={e} ws={ws} dated edit={edit} />
          ))
      ) : (
        <p className="m-0 px-5 py-8 text-center text-text-secondary max-md:px-4">
          ยังไม่มีบันทึก
        </p>
      )}
      <ShowMore
        shown={Math.min(limit, notes.length)}
        total={notes.length}
        onMore={more}
      />
    </DayCard>
  );
}
