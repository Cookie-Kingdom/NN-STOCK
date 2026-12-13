"use client";

import { useMemo, useState } from "react";
import { ChevronRight } from "lucide-react";
import { Badge } from "@/components/atoms/Badge";
import { Button } from "@/components/atoms/Button";
import { DatePicker } from "@/components/atoms/DatePicker";
import { Panel } from "@/components/atoms/Panel";
import { ReadRow } from "@/components/atoms/ReadRow";
import { ScrollX } from "@/components/atoms/ScrollX";
import { Caption, Muted } from "@/components/atoms/Text";
import { EmptyState } from "@/components/molecules/EmptyState";
import { SegmentedChoice } from "@/components/molecules/SegmentedChoice";
import {
  TablePagination,
  usePagination,
} from "@/components/molecules/TablePagination";
import { TableFilter } from "@/components/molecules/TableFilter";
import { Num } from "@/components/organisms/owner/PlTable";
import {
  NoteEditGrid,
  inlineFields,
  noteDraft,
  shownFields,
} from "@/components/organisms/shared/NoteEditFields";
import {
  NoteEditActions,
  NoteValues,
} from "@/components/organisms/shared/NoteRow";
import {
  editDiff,
  entryWho,
  jottedAt,
  lotLabel,
  noteAmount,
  noteLine,
  noteSub,
  timeOf,
} from "@/components/organisms/shared/noteText";
import { td, th } from "@/components/organisms/shared/tableCell";
import {
  useEntryActions,
  useNoteEdit,
} from "@/components/organisms/shared/useEntryActions";
import type { RowEdit } from "@/components/organisms/shared/useRowEdit";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { dateLabel, thaiDay } from "@/lib/format";
import {
  editBlock,
  liveEntries,
  logRows,
  noBranch,
  placeName,
  titles,
  voidBlock,
  type LogGroup,
  type LogRow,
} from "@/lib/store";
import { cn } from "@/lib/utils";
import { useStableColumns } from "@/components/organisms/shared/useStableColumns";

const none = <Muted as="span">—</Muted>;
/** What came after a row, said quietly beside its title. */
const laterText = {
  "": "",
  deleted: "ลบแล้ว",
  edited: "แก้ไขภายหลัง",
  undone: "ย้อนกลับแล้ว",
};
const tones = { in: "text-success", out: "text-danger", net: "text-accent" };

/** One row of the log, and under it once pressed: every value of the note as it read then,
 *  who saved it and when, and what the account may do. A note that is still there gets
 *  「แก้ไข」 (its values become fields in place, `NoteEditFields`, or its form for a kind edited
 *  there) and 「ลบ」 (`editBlock`, `voidBlock`); a delete, an edit or a renumbering of a PO
 *  gets 「เลิกทำ」 while `voidBlock` allows (an edit only as the note's latest; a whole-lot
 *  delete puts the whole set back). From md up the row is the table's cells; below md it is one cell of two lines. */
function Row({
  row,
  ws,
  columns,
  edit,
  scoped,
}: {
  row: LogRow;
  ws: Workspace;
  columns: number;
  /** The log's one row edit (`useNoteEdit`). */
  edit: RowEdit;
  /** A project's log: the mockup's six columns (ผู้บันทึก, สาขา / จุดเก็บ; no PO, no amount). */
  scoped: boolean;
}) {
  const [open, setOpen] = useState(false);
  const { db, account } = ws;
  const { remove, confirmRemove, undo } = useEntryActions(ws);
  const { entry: e, note, action } = row;
  const own = account.role === "branch";
  const title = titles[note.kind] || note.kind;
  const amount = noteAmount(db, note);
  const diff = action === "edit" ? editDiff(db, e, account) : [];
  const detail =
    action === "edit"
      ? diff.map(([label, text]) => `${label}: ${text}`).join(" · ")
      : noteLine(db, note);
  const later = laterText[row.later];
  // T09: a transfer kept as a draft moves nothing until it is confirmed.
  const draft = note.kind === "transfer" && note.values.draft === "1" && (
    <Badge tone="warning" className="ml-1.5 py-0 font-medium">
      ร่าง
    </Badge>
  );
  // T11: why a past day's stock note was edited or deleted.
  const reason = (action === "edit" || action === "void") && e.values.reason;
  // A note jotted for another day than the one it was saved on.
  const backdated = note.date !== row.day;
  const chevron = (
    <ChevronRight
      aria-hidden
      className={cn(
        "size-4 shrink-0 text-text-secondary transition-transform duration-(--motion-fast) ease-(--ease-standard)",
        open && "rotate-90",
      )}
    />
  );
  // The live note with its edits laid over: what the form and the confirm read.
  const change = action === "void" || action === "edit" || e.kind === "lotEdit";
  const live =
    action === "jot" && !change
      ? liveEntries(db).find((x) => x.id === e.id)
      : undefined;
  const canUndo = change && !voidBlock(db, e, account);
  const canEdit = live && !editBlock(db, live, account);
  const canDelete = live && !voidBlock(db, live, account);
  const inline = live && inlineFields(db, live);
  const editing = !!live && edit.editing(live.id);
  const hidden = "max-md:hidden";
  return (
    <>
      {/* The buttons inside name the row for the keyboard; their press reaches this onClick. */}
      <tr
        data-entry={e.id}
        data-kind={action === "jot" ? e.kind : undefined}
        data-action={action}
        onClick={() => {
          if (editing) edit.cancel();
          setOpen(!open);
        }}
        className={cn(
          "h-20 cursor-pointer transition-colors duration-(--motion-fast) ease-(--ease-standard) hover:bg-surface-sunken",
          open && "bg-surface-sunken",
        )}
      >
        <td className={cn(td, hidden, "whitespace-nowrap tabular-nums")}>
          <button
            type="button"
            aria-expanded={open}
            className="inline-flex cursor-pointer items-center gap-1.5 pointer-coarse:min-h-11"
          >
            {chevron}
            {jottedAt(e.at)}
          </button>
        </td>
        {scoped ? (
          <>
            <td
              className={cn(
                td,
                hidden,
                "whitespace-nowrap",
                !backdated && "text-text-secondary",
              )}
            >
              {dateLabel(note.date)}
            </td>
            <td className={cn(td, hidden)}>
              <span className="line-clamp-2 wrap-anywhere">{row.who}</span>
            </td>
            <td className={cn(td, hidden)}>
              <span className="line-clamp-2 wrap-anywhere">
                {row.place ? placeName(db.config, row.place) : none}
              </span>
            </td>
            <td className={cn(td, hidden)}>
              <span className="line-clamp-2 wrap-anywhere">
                <Badge className="mr-1.5 py-0 font-medium">{row.label}</Badge>
                <span className="font-semibold">{title}</span>
              </span>
              {draft}
              {later && <Caption as="span"> · {later}</Caption>}
            </td>
            <td className={cn(td, hidden, "text-text-secondary")}>
              <span data-summary className="line-clamp-2 wrap-anywhere">
                {detail}
              </span>
            </td>
          </>
        ) : (
          <>
            <td className={cn(td, hidden)}>
              <Badge className="py-0 font-medium">{row.label}</Badge>
            </td>
            <td className={cn(td, hidden)}>
              <span className="line-clamp-2 font-semibold wrap-anywhere">
                {title}
              </span>
              {draft}
              {later && <Caption as="span"> · {later}</Caption>}
            </td>
            <td
              className={cn(
                td,
                hidden,
                "whitespace-nowrap",
                !backdated && "text-text-secondary",
              )}
            >
              {dateLabel(note.date)}
            </td>
            {!own && (
              <td className={cn(td, hidden)}>
                <span className="line-clamp-2 wrap-anywhere">
                  {note.branch || (note.role === "branch" ? noBranch : none)}
                </span>
              </td>
            )}
            <td className={cn(td, hidden)}>
              <span className="line-clamp-2 wrap-anywhere">
                {note.lotId ? lotLabel(db, note.lotId) : none}
              </span>
            </td>
            <td className={cn(td, hidden, "text-text-secondary")}>
              <span data-summary className="line-clamp-2 wrap-anywhere">
                {detail}
              </span>
            </td>
            <Num tone={amount?.tone} className={hidden}>
              {amount?.text}
            </Num>
          </>
        )}
        <td colSpan={columns} className={cn(td, "py-0 md:hidden")}>
          <button
            type="button"
            aria-expanded={open}
            className="grid min-h-20 w-full cursor-pointer grid-cols-[minmax(0,1fr)_auto] content-center items-baseline gap-x-2 py-3 text-left"
          >
            <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
              <span className="text-caption text-text-secondary tabular-nums">
                {timeOf(e.at)}
              </span>
              <Badge className="py-0 font-medium">{row.label}</Badge>
              <strong className="font-semibold">{title}</strong>
              {draft}
            </span>
            <span
              className={cn(
                "text-right font-semibold whitespace-nowrap tabular-nums",
                amount?.tone && tones[amount.tone],
              )}
            >
              {amount?.text}
            </span>
            <span className="col-span-2 mt-0.5 line-clamp-2 text-caption wrap-anywhere text-text-secondary">
              {[
                backdated && `วันที่เกิดรายการ ${thaiDay(note.date)}`,
                scoped && row.who,
                later,
                noteSub(db, note, account),
                detail,
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </button>
        </td>
      </tr>
      {open && (
        <tr className="bg-surface-sunken" {...edit.rowProps(e.id)}>
          <td colSpan={columns} className={cn(td, "pt-1 pb-5")}>
            <div className="flex animate-fade-in flex-col gap-3">
              {(diff.length > 0 || reason) && (
                <div>
                  {diff.map(([label, text]) => (
                    <ReadRow key={label} label={label} value={text} />
                  ))}
                  {reason && (
                    <ReadRow
                      label={action === "void" ? "เหตุผลที่ลบ" : "เหตุผลที่แก้"}
                      value={reason}
                    />
                  )}
                </div>
              )}
              {editing && inline ? (
                <NoteEditGrid
                  fields={shownFields(inline, edit.draft)}
                  edit={edit}
                />
              ) : (
                Object.keys(note.values).length > 0 && (
                  <NoteValues entry={note} ws={ws} />
                )
              )}
              <Caption>
                {row.label}โดย {entryWho(db.config, e)} · {jottedAt(e.at)}
              </Caption>
              {editing && live ? (
                <NoteEditActions entry={live} ws={ws} edit={edit} />
              ) : (
                (canEdit || canDelete || canUndo) && (
                  // Not the row's press: a button here acts, it does not close the row.
                  <div
                    className="flex flex-wrap gap-2"
                    onClick={(event) => event.stopPropagation()}
                  >
                    {canEdit && (
                      <Button
                        size="sm"
                        className="max-md:min-h-11"
                        disabled={!!edit.id || edit.saving}
                        onClick={() =>
                          inline
                            ? edit.start(live.id, noteDraft(db, live, inline))
                            : ws.edit(e.id)
                        }
                      >
                        แก้ไข
                      </Button>
                    )}
                    {canUndo && (
                      <Button
                        size="sm"
                        className="max-md:min-h-11"
                        onClick={() => undo(e, title)}
                      >
                        เลิกทำ
                      </Button>
                    )}
                    {canDelete && (
                      <Button
                        size="sm"
                        variant="danger"
                        className="max-md:min-h-11"
                        // An archive's delete is its Unarchive: no confirm, like the Archive.
                        onClick={() =>
                          live &&
                          (live.kind === "archive"
                            ? confirmRemove(live)
                            : remove(live))
                        }
                      >
                        {live?.kind === "archive" ? "Unarchive" : "ลบ"}
                      </Button>
                    )}
                  </div>
                )
              )}
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

/** Everything the account saved or may see saved, as one table, newest first by when it was
 *  saved (`logRows`): a note jotted, an edit, a delete and an undo are each a row.
 *  วันที่รายการ is the day the note is about, so one jotted for
 *  an earlier day reads as such. A page for looking: nothing here opens a new note, only a
 *  row its edit, delete or undo, and nothing here reminds (the bell does). The Owner filters
 *  the shop's log by group, every account by the days of saving. A project's log (the
 *  mockup's, 2026-12-13) holds only the notes of its points, or of `point`, in six columns:
 *  เวลาที่บันทึก, วันที่เกิดจริง, ผู้บันทึก (「Owner · แทน …」), สาขา / จุดเก็บ, รายการ, รายละเอียด;
 *  no group filter there. */
export function DailyLog({
  ws,
  project,
  point,
}: {
  ws: Workspace;
  /** A project's page: the project's id; its log keeps its points' notes. */
  project?: string;
  /** One point of the project; none: all of them. */
  point?: string;
}) {
  const { db, account, today } = ws;
  const table = useStableColumns();
  const [group, setGroup] = useState<LogGroup>("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const own = account.role === "branch";
  const scoped = !!(project || point);
  const all = useMemo(
    () =>
      logRows(
        db,
        account,
        scoped ? "all" : group,
        scoped ? (point ? { point } : { project }) : undefined,
      ),
    [db, account, group, scoped, project, point],
  );
  const rows = all.filter(
    (row) => (!from || row.day >= from) && (!to || row.day <= to),
  );
  const pagination = usePagination(
    rows.length,
    `${group}|${from}|${to}|${project}|${point}`,
  );
  const columns = scoped ? 6 : own ? 7 : 8;
  const edit = useNoteEdit(ws);
  const filtered = group !== "all" || !!from || !!to;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        {!own && !scoped && (
          <SegmentedChoice
            label="กรองบันทึก"
            value={group}
            onChange={setGroup}
            options={[
              { value: "all", label: "ทั้งหมด" },
              { value: "lot", label: "Lot" },
              { value: "money", label: "เงิน" },
              { value: "branch", label: "สาขา" },
            ]}
          />
        )}
        <TableFilter label="บันทึกตั้งแต่">
          <DatePicker
            variant="filter"
            title="บันทึกตั้งแต่"
            placeholder="วันแรก"
            value={from}
            onChange={setFrom}
            max={to || today}
            clearable
          />
        </TableFilter>
        <TableFilter label="ถึง">
          <DatePicker
            variant="filter"
            title="บันทึกถึง"
            placeholder="วันนี้"
            value={to}
            onChange={setTo}
            min={from}
            max={today}
            clearable
          />
        </TableFilter>
      </div>
      {rows.length ? (
        <Panel flush className="overflow-hidden">
          <ScrollX className="relative">
            <table
              ref={table}
              aria-label="บันทึกทั้งหมด เรียงตามเวลาที่บันทึก"
              // Authored widths keep pagination and expanded notes from resizing columns.
              className="w-full table-fixed border-collapse md:min-w-296 md:[&_:is(td,th)+:is(td,th)]:border-l [&_td]:px-3 [&_th]:px-3"
            >
              {scoped ? (
                <>
                  <colgroup className="max-md:hidden">
                    <col className="w-44" />
                    <col className="w-28" />
                    <col className="w-44" />
                    <col className="w-36" />
                    <col className="w-56" />
                    <col />
                  </colgroup>
                  <thead className="max-md:hidden">
                    <tr>
                      {[
                        "เวลาที่บันทึก",
                        "วันที่เกิดจริง",
                        "ผู้บันทึก",
                        "สาขา / จุดเก็บ",
                        "รายการ",
                        "รายละเอียด",
                      ].map((name) => (
                        <th key={name} scope="col" className={th}>
                          {name}
                        </th>
                      ))}
                    </tr>
                  </thead>
                </>
              ) : (
                <>
                  <colgroup className="max-md:hidden">
                    <col className="w-44" />
                    <col className="w-24" />
                    <col className="w-40" />
                    <col className="w-28" />
                    {!own && <col className="w-24" />}
                    <col className="w-36" />
                    <col />
                    <col className="w-32" />
                  </colgroup>
                  <thead className="max-md:hidden">
                    <tr>
                      {[
                        "เวลาที่บันทึก",
                        "การกระทำ",
                        "รายการ",
                        "วันที่เกิดรายการ",
                        ...(own ? [] : ["สาขา"]),
                        "PO / Lot",
                        "รายละเอียด",
                      ].map((name) => (
                        <th key={name} scope="col" className={th}>
                          {name}
                        </th>
                      ))}
                      <th scope="col" className={cn(th, "text-right")}>
                        จำนวนเงิน
                      </th>
                    </tr>
                  </thead>
                </>
              )}
              <tbody>
                {rows.slice(pagination.start, pagination.end).map((row) => (
                  <Row
                    key={row.entry.id}
                    row={row}
                    ws={ws}
                    columns={columns}
                    edit={edit}
                    scoped={scoped}
                  />
                ))}
              </tbody>
            </table>
          </ScrollX>
          <TablePagination total={rows.length} {...pagination} />
        </Panel>
      ) : (
        <EmptyState
          text={
            filtered
              ? "ไม่มีบันทึกตามตัวกรอง"
              : "ยังไม่มีบันทึก เมื่อจด แก้ไข หรือลบบันทึก รายการจะขึ้นที่นี่ตามเวลาที่บันทึก"
          }
        />
      )}
      <Caption aria-live="polite">{rows.length} รายการ</Caption>
    </div>
  );
}
