"use client";

import { useMemo } from "react";
import { Panel } from "@/components/atoms/Panel";
import { ReadRow } from "@/components/atoms/ReadRow";
import { DayCard } from "@/components/molecules/DayCard";
import { EmptyState } from "@/components/molecules/EmptyState";
import { ShowMore, useShowMore } from "@/components/molecules/ShowMore";
import { flowBaht } from "@/components/organisms/owner/MoneySummary";
import { NoteRow } from "@/components/organisms/shared/NoteRow";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { qty, thaiDay } from "@/lib/format";
import {
  giftBoxes,
  plBetween,
  pieceUnit,
  products,
  visibleNotes,
} from "@/lib/store";

/** Days drawn before 「ดูเพิ่มเติม」. */
const dayStep = 7;

/** A branch's Sales: today's figures, then the `sale` and `influencerBox` notes it has jotted,
 *  a card per day, newest day first. A row opens as it does in Daily Log, with its edit and
 *  delete. The two notes are jotted from the page's header (`kindsForPage`). */
export function BranchSales({ ws }: { ws: Workspace }) {
  const { db, account, today } = ws;
  const notes = useMemo(
    () =>
      visibleNotes(db, account).filter(
        (e) => e.kind === "sale" || e.kind === "influencerBox",
      ),
    [db, account],
  );
  // Newest first already (`visibleNotes`).
  const dates = [...new Set(notes.map((e) => e.date))];
  const { limit, more } = useShowMore("", dayStep);
  // A branch holds its own notes only. Its sales are its `sale` notes (`byBranch`), not the
  // money received (`sales`): the `income` notes never reach a branch.
  const sold = plBetween(db, today, today);
  const sales = sold.byBranch[account.branch ?? ""] ?? 0;
  // Pieces of every product; they are boxes while the box is the only one.
  const unit = pieceUnit(products(db.config));
  const boxes = unit === "กล่อง";
  return (
    <div className="flex flex-col gap-4">
      <Panel compact aria-label="ยอดวันนี้">
        <h2 className="m-0 text-h3">วันนี้</h2>
        <ReadRow
          label={boxes ? "กล่องที่ขาย" : `สินค้าที่ขาย (${unit})`}
          value={qty(sold.boxes)}
        />
        <ReadRow label="ยอดขาย" value={flowBaht(sales, "in")} />
        {/* The helper takes a date prefix: a whole date is that one day. */}
        <ReadRow
          label={boxes ? "กล่องแจก" : `สินค้าแจก (${unit})`}
          value={qty(giftBoxes(db, today).boxes)}
        />
      </Panel>
      {dates.length === 0 && <EmptyState text="ยังไม่มียอดขายหรือกล่องแจก" />}
      {dates.slice(0, limit).map((date) => (
        <DayCard
          key={date}
          data-date={date}
          title={`${thaiDay(date, { weekday: "long", day: "numeric", month: "short" })}${date === today ? " · วันนี้" : ""}`}
        >
          {notes
            .filter((e) => e.date === date)
            .map((e) => (
              <NoteRow key={e.id} entry={e} ws={ws} />
            ))}
        </DayCard>
      ))}
      <ShowMore
        shown={Math.min(limit, dates.length)}
        total={dates.length}
        onMore={more}
      />
    </div>
  );
}
