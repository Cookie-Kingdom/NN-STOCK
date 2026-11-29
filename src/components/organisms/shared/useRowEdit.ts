"use client";

import { useState, type KeyboardEvent } from "react";
import { useSaveMutation } from "@/components/organisms/shared/useSaveMutation";
import type { Database, Values } from "@/lib/store";

/**
 * One table row edited in place (`EditCell` in its cells, `RowEditActions` at its end): a
 * draft of the row's values, saved only by `save` (the row's ✓, or Enter in one of its text
 * fields), dropped by `cancel` (✕, or Escape anywhere in the row). One row at a time: `start`
 * on another row drops the open one.
 *
 * `change(id, draft)` builds the saved database from `latestDatabase()` (a `mutate`), as
 * `useSaveMutation`'s `run` takes it: what it throws (`mutate`'s Thai message) is `error`
 * and the row stays open; nothing changed since `start` closes the row without a save.
 * `onSaved` runs after the save (a toast). `check(id, draft)` says, as typed, why the draft
 * cannot be saved (a name the list already holds; asked only once the name differs from the
 * one the row had): it is `error` until fixed, and `save` waits for it. `run` and `saving` are the same mutation's, for
 * the row's other actions (move, delete), so one in flight disables the rest.
 *
 * Spread `rowProps(id)` on the `<tr>`: it carries the Escape / Enter keys.
 */
export function useRowEdit(
  change: (id: string, draft: Values) => Database | Promise<Database>,
  onSaved?: (id: string, draft: Values) => void,
  check?: (id: string, draft: Values) => string,
) {
  const [row, setRow] = useState<{
    id: string;
    was: Values;
    draft: Values;
  } | null>(null);
  const { error, setError, run, saving } = useSaveMutation("บันทึกไม่สำเร็จ");
  const dirty =
    !!row &&
    Object.keys(row.draft).some(
      (key) => row.draft[key].trim() !== (row.was[key] ?? "").trim(),
    );

  const start = (id: string, values: Values) => {
    setError("");
    setRow({ id, was: values, draft: values });
  };
  const set = (key: string, value: string) => {
    setError("");
    setRow(
      (last) => last && { ...last, draft: { ...last.draft, [key]: value } },
    );
  };
  const cancel = () => {
    setError("");
    setRow(null);
  };
  const refused =
    (row &&
      (row.draft.name ?? "").trim().toLowerCase() !==
        (row.was.name ?? "").trim().toLowerCase() &&
      check?.(row.id, row.draft)) ||
    "";
  const save = async () => {
    if (!row) return;
    if (!dirty) return cancel();
    if (refused) return;
    const next = await run(() => change(row.id, row.draft));
    if (!next) return;
    onSaved?.(row.id, row.draft);
    setRow(null);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    // A list or a calendar open in the row handles its own keys first.
    if (!row || event.defaultPrevented) return;
    if (event.key === "Escape") {
      // Inside a Dialog, Escape drops the row and leaves the popup open.
      event.preventDefault();
      event.stopPropagation();
      cancel();
    } else if (
      event.key === "Enter" &&
      event.target instanceof HTMLInputElement
    ) {
      event.preventDefault();
      void save();
    }
  };

  return {
    /** The id of the row being edited, or null. */
    id: row?.id ?? null,
    /** The open row's values as typed. */
    draft: row?.draft ?? {},
    editing: (id: string) => row?.id === id,
    dirty,
    error: error || refused,
    setError,
    saving,
    run,
    start,
    set,
    cancel,
    save,
    rowProps: (id: string) =>
      row?.id === id ? { onKeyDown, "data-editing": "" } : {},
  };
}

export type RowEdit = ReturnType<typeof useRowEdit>;
