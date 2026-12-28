"use client";

import { useMemo, useState } from "react";
import { ChevronRight } from "lucide-react";
import { Badge } from "@/components/atoms/Badge";
import { Button } from "@/components/atoms/Button";
import { DatePicker } from "@/components/atoms/DatePicker";
import { Panel } from "@/components/atoms/Panel";
import { ReadRow } from "@/components/atoms/ReadRow";
import { ScrollX } from "@/components/atoms/ScrollX";
import { Select } from "@/components/atoms/Select";
import { Caption, Muted } from "@/components/atoms/Text";
import { EmptyState } from "@/components/molecules/EmptyState";
import { FormError } from "@/components/molecules/FormError";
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
} from "@/components/organisms/shared/NoteEditFields";
import {
  NoteEditActions,
  NoteValues,
} from "@/components/organisms/shared/NoteRow";
import {
  editDiff,
  entryWho,
  jottedAt,
  logDetail,
  lotLabel,
  noteAmount,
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
  live,
  listedDay,
  liveEntries,
  logRows,
  noBranch,
  projects,
  voidBlock,
  type LogGroup,
  type LogRow,
  noteTitle,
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
/** The การกระทำ filter: what was done, whatever the note. A PO renumbered is an edit, and an
 *  archive goes with its Unarchive. */
const actionFilters = [
  { value: "", label: "ทั้งหมด" },
  { value: "jot", label: "จด" },
  { value: "edit", label: "แก้ไข" },
  { value: "void", label: "ลบ" },
  { value: "undo", label: "กู้คืน / ย้อนกลับ" },
  { value: "archive", label: "Archive / Unarchive" },
];
const actionOf = ({ action, note }: LogRow) =>
  note.kind === "archive"
    ? "archive"
    : action === "jot" && note.kind === "lotEdit"
      ? "edit"
      : action;
/** 「ทั้งหมด」 of the project filter: "" is the company, and no slug holds a "*". */
const everyProject = "*";
const tones = { in: "text-success", out: "text-danger" };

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
}: {
  row: LogRow;
  ws: Workspace;
  columns: number;
  /** The log's one row edit (`useNoteEdit`). */
  edit: RowEdit;
}) {
  const [open, setOpen] = useState(false);
  const { db, account } = ws;
  const { remove, confirmRemove, undo, forget } = useEntryActions(ws);
  const { entry: e, note, action } = row;
  const own = account.role === "branch";
  const title = noteTitle(note.kind, note.values) || note.kind;
  const amount = noteAmount(db, note);
  const diff = action === "edit" ? editDiff(db, e, account) : [];
  const detail = logDetail(db, row, account);
  const later = laterText[row.later];
  // A note jotted for another day than the one it was saved on.
  const backdated = listedDay(note) !== row.day;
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
  const current =
    action === "jot" && !change
      ? liveEntries(db).find((x) => x.id === e.id)
      : undefined;
  const canUndo = change && !voidBlock(db, e, account);
  const canEdit = current && !editBlock(db, current, account);
  const canDelete = current && !voidBlock(db, current, account);
  const inline = current && inlineFields(db, current, account);
  const editing = !!current && edit.editing(current.id);
  const hidden = "max-xl:hidden";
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
        <td className={cn(td, hidden)}>
          <Badge className="py-0 font-medium">{row.label}</Badge>
        </td>
        <td className={cn(td, hidden)}>
          <span className="line-clamp-2 font-semibold wrap-anywhere">
            {title}
          </span>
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
          {dateLabel(listedDay(note))}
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
        <td colSpan={columns} className={cn(td, "py-0 xl:hidden")}>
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
                backdated && `วันที่รายการ ${thaiDay(listedDay(note))}`,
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
          <td colSpan={columns} className={cn(td, "pt-3 pb-5")}>
            <div className="flex animate-fade-in flex-col gap-3">
              {diff.length > 0 && (
                <div>
                  {diff.map(([label, text]) => (
                    <ReadRow key={label} label={label} value={text} />
                  ))}
                </div>
              )}
              {editing && inline ? (
                <NoteEditGrid
                  db={db}
                  kind={current!.kind}
                  fields={inline}
                  edit={edit}
                  onForget={forget}
                />
              ) : (
                Object.keys(note.values).length > 0 && (
                  <NoteValues entry={note} ws={ws} />
                )
              )}
              {editing && <FormError error={edit.error} />}
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
                <Caption>
                  {row.label}โดย {entryWho(e)} · {jottedAt(e.at)}
                </Caption>
                {editing && current ? (
                  <NoteEditActions entry={current} ws={ws} edit={edit} />
                ) : (
                  (canEdit || canDelete || canUndo) && (
                    // Not the row's press: a button here acts, it does not close the row.
                    <div
                      className="ml-auto flex flex-wrap justify-end gap-2"
                      onClick={(event) => event.stopPropagation()}
                    >
                      {canEdit && (
                        <Button
                          size="sm"
                          className="max-xl:min-h-11"
                          disabled={!!edit.id || edit.saving}
                          onClick={() =>
                            inline
                              ? edit.start(
                                  current.id,
                                  noteDraft(db, current, inline),
                                )
                              : ws.edit(e.id)
                          }
                        >
                          แก้ไข
                        </Button>
                      )}
                      {canUndo && (
                        <Button
                          size="sm"
                          className="max-xl:min-h-11"
                          onClick={() => undo(e, title)}
                        >
                          เลิกทำ
                        </Button>
                      )}
                      {canDelete && (
                        <Button
                          size="sm"
                          variant="danger"
                          className="max-xl:min-h-11"
                          // An archive's delete is its Unarchive: no confirm, like the Archive.
                          onClick={() =>
                            current &&
                            (current.kind === "archive"
                              ? confirmRemove(current)
                              : remove(current))
                          }
                        >
                          {current?.kind === "archive" ? "Unarchive" : "ลบ"}
                        </Button>
                      )}
                    </div>
                  )
                )}
              </div>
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
 *  row its edit, delete or undo, and what others did is in the bell too. The Owner
 *  and the Manager filter by group and by project (`projectsOf`), every account by what was done
 *  (`actionOf`) and by the days of saving. */
export function DailyLog({ ws }: { ws: Workspace }) {
  const { db, account, today } = ws;
  const table = useStableColumns();
  const [group, setGroup] = useState<LogGroup>("all");
  const [project, setProject] = useState(everyProject);
  const [action, setAction] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const own = account.role === "branch";
  const all = useMemo(
    () =>
      logRows(
        db,
        account,
        group,
        project === everyProject ? undefined : project,
      ),
    [db, account, group, project],
  );
  const rows = all.filter(
    (row) =>
      (!action || actionOf(row) === action) &&
      (!from || row.day >= from) &&
      (!to || row.day <= to),
  );
  const pagination = usePagination(
    rows.length,
    `${group}|${project}|${action}|${from}|${to}`,
  );
  const columns = own ? 7 : 8;
  const edit = useNoteEdit(ws);
  const filtered =
    group !== "all" || project !== everyProject || !!action || !!from || !!to;

  return (
    <div className="flex flex-col gap-4">
      {/* A phone lines the controls up in a column beside their names. */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3 max-md:grid max-md:grid-cols-[auto_minmax(0,1fr)] max-md:gap-x-3 max-md:[&_[role=radiogroup]]:col-span-2">
        {!own && (
          <>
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
            <TableFilter label="โปรเจกต์" className="max-md:contents">
              <Select
                variant="filter"
                className="max-md:w-full"
                value={project}
                onChange={setProject}
                options={[
                  { value: everyProject, label: "ทั้งหมด" },
                  { value: "", label: "ส่วนกลาง" },
                  ...live(projects(db.config)).map((p) => ({
                    value: p.slug,
                    label: p.name,
                  })),
                ]}
              />
            </TableFilter>
          </>
        )}
        <TableFilter label="การกระทำ" className="max-md:contents">
          <Select
            variant="filter"
            className="max-md:w-full"
            value={action}
            onChange={setAction}
            // A branch archives nothing.
            options={actionFilters.filter(
              ({ value }) => !own || value !== "archive",
            )}
          />
        </TableFilter>
        {/* The two ends of one range wrap together. */}
        <div className="flex items-center gap-x-5 max-md:contents">
          <TableFilter label="บันทึกตั้งแต่" className="max-md:contents">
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
          <TableFilter label="ถึง" className="max-md:contents">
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
      </div>
      {rows.length ? (
        <Panel flush className="overflow-hidden">
          <ScrollX className="relative">
            <table
              ref={table}
              aria-label="บันทึกทั้งหมด เรียงตามเวลาที่บันทึก"
              // Authored widths keep pagination and expanded notes from resizing columns.
              className="w-full table-fixed border-collapse xl:min-w-296 xl:[&_:is(td,th)+:is(td,th)]:border-l [&_td]:px-3 [&_th]:px-3"
            >
              <colgroup className="max-xl:hidden">
                <col className="w-44" />
                <col className="w-24" />
                <col className="w-40" />
                <col className="w-28" />
                {!own && <col className="w-24" />}
                <col className="w-36" />
                <col />
                <col className="w-32" />
              </colgroup>
              <thead className="max-xl:hidden">
                <tr>
                  {[
                    "บันทึกเมื่อ",
                    "การกระทำ",
                    "รายการ",
                    "วันที่รายการ",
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
              <tbody>
                {rows.slice(pagination.start, pagination.end).map((row) => (
                  <Row
                    key={row.entry.id}
                    row={row}
                    ws={ws}
                    columns={columns}
                    edit={edit}
                  />
                ))}
              </tbody>
            </table>
          </ScrollX>
          <TablePagination total={rows.length} {...pagination} />
        </Panel>
      ) : (
        <EmptyState
          text={filtered ? "ไม่มีบันทึกตามตัวกรอง" : "ยังไม่มีบันทึก"}
        />
      )}
      <Caption aria-live="polite">{rows.length} รายการ</Caption>
    </div>
  );
}
