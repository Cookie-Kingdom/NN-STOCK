"use client";

import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/atoms/Button";
import {
  Combobox,
  SearchSelect,
  type AddChoice,
} from "@/components/atoms/Combobox";
import { DatePicker } from "@/components/atoms/DatePicker";
import { IconButton } from "@/components/atoms/IconButton";
import { Input } from "@/components/atoms/Input";
import { Select } from "@/components/atoms/Select";
import { Caption } from "@/components/atoms/Text";
import { Textarea } from "@/components/atoms/Textarea";
import { TimePicker } from "@/components/atoms/TimePicker";
import { AddressFields } from "@/components/molecules/AddressFields";
import { FileUploadField } from "@/components/molecules/FileUploadField";
import { FormField } from "@/components/molecules/FormField";
import { SegmentedChoice } from "@/components/molecules/SegmentedChoice";
import { attachmentsOf } from "@/lib/attachment-name";
import { fieldOptions, type Field } from "@/lib/forms";
import type { Remembered, Values } from "@/lib/store";
import { cn } from "@/lib/utils";

/** All the files of one note together; one file may be any size within it. */
const MAX_ATTACHMENTS_BYTES = 5 * 1024 * 1024;

/** One control of a note form (`fields()` in forms.ts), rendered by its `type`. A core field
 *  still empty is tinted yellow: it saves, and the row then says ยังไม่ได้จด (V2-RUL-02). */
export function EntryFieldControl({
  field: f,
  values,
  set,
  files = [],
  onFile,
  onFileError,
  autoFocus = false,
  add,
  onForget,
}: {
  field: Field;
  values: Values;
  set: (key: string, value: string) => void;
  /** A file field's files picked in this form, not uploaded yet. */
  files?: File[];
  /** A file field's picked files, all of them, after a pick or a remove. */
  onFile: (key: string, files: File[]) => void;
  onFileError: (message: string) => void;
  autoFocus?: boolean;
  /** A text field with suggestions: the last row of its list, to create a new one. */
  add?: AddChoice;
  /** A `history` field: takes a name out of the ones it suggests. */
  onForget?: (group: Remembered, name: string) => void;
}) {
  const value = values[f.key] ?? "";
  const label = (
    <>
      {f.label}
      {f.unit && (
        <Caption as="span" className="font-normal">
          {" "}
          ({f.unit})
        </Caption>
      )}
    </>
  );
  if (f.type === "file") {
    // The files saved on the note come first; they are uploaded, so they take no room.
    const saved = attachmentsOf(values, f.key);
    return (
      <FileUploadField
        multiple
        label={label}
        hint={f.hint}
        accept={f.accept}
        maxTotalBytes={MAX_ATTACHMENTS_BYTES}
        onError={onFileError}
        items={[...saved, ...files]}
        onFiles={(added) => onFile(f.key, [...files, ...added])}
        onRemove={(index) => {
          if (index >= saved.length)
            return onFile(
              f.key,
              files.filter((_, i) => i !== index - saved.length),
            );
          const kept = saved.filter((_, i) => i !== index);
          set(f.key, kept.map((file) => file.name).join("\n"));
          set(
            `${f.key}StorageKey`,
            kept.map((file) => file.storageKey ?? "").join("\n"),
          );
        }}
        // The native picker is wider than a 180px column; let it shrink with its cell.
        className="[&_input]:w-full [&_input]:min-w-0"
      />
    );
  }
  if (f.type === "orderLines" || f.type === "lineTerms")
    return (
      <LineRows
        field={f}
        value={value}
        set={(next) => set(f.key, next)}
        autoFocus={autoFocus}
      />
    );
  if (f.type === "address")
    return (
      <AddressFields
        label={f.label}
        hint={f.hint}
        value={value}
        onChange={(next) => set(f.key, next)}
      />
    );
  // Two choices, one always picked: both in sight.
  if (f.key === "docs")
    return (
      <FormField as="div" wide label={label}>
        <SegmentedChoice
          label={f.label}
          className="mt-2 flex w-fit"
          value={value}
          onChange={(next) => set(f.key, next)}
          options={f.options ?? []}
        />
      </FormField>
    );
  const control = {
    autoFocus,
    // Inside a `Dialog`, which focuses it once it opens.
    "data-autofocus": autoFocus || undefined,
    value,
    className: cn(f.core && !value && "border-warning/60 bg-warning-subtle"),
  };
  const onChange = (event: { target: { value: string } }) =>
    set(f.key, event.target.value);
  const pick = (next: string) => set(f.key, next);
  const options = fieldOptions(f, values);
  const Pick = f.search ? SearchSelect : Select;
  // A number is typed as text: `mutate` says why it refuses one, the browser would not.
  const input = {
    ...control,
    type: f.type === "tel" ? "tel" : "text",
    inputMode:
      f.type === "number" && !f.signed
        ? f.integer
          ? ("numeric" as const)
          : ("decimal" as const)
        : undefined,
    autoComplete: "off",
  };
  return (
    <FormField label={label} hint={f.hint} wide={f.type === "textarea"}>
      {f.type === "select" ? (
        <Pick
          {...control}
          placeholder={f.core ? `เลือก${f.label}` : "เลือก"}
          onChange={pick}
          options={[
            // A choice the entry already has stands, even when it is no longer offered.
            ...(value && !options.some((o) => o.value === value)
              ? [{ value }]
              : []),
            ...options,
          ]}
        />
      ) : f.type === "time" ? (
        <TimePicker {...control} onChange={pick} title={f.label} clearable />
      ) : f.type === "date" ? (
        <DatePicker {...control} onChange={pick} title={f.label} clearable />
      ) : f.type === "textarea" ? (
        <Textarea
          {...control}
          onChange={onChange}
          rows={f.key === "packs" ? 5 : f.key === "note" ? 2 : 3}
        />
      ) : f.options ? (
        <Combobox
          {...input}
          onChange={pick}
          options={options}
          strict={f.strict}
          add={add}
          history={!!f.history}
          onForget={
            f.history && onForget && ((name) => onForget(f.history!, name))
          }
        />
      ) : (
        <Input {...input} onChange={onChange} />
      )}
    </FormField>
  );
}

/** The rows of an `orderLines` field (a PO's lines: added, removed down to one) or a
 *  `lineTerms` field (one row per line of its PO, none added or removed), each row the
 *  field's `columns` as their own controls. Laid out as a ใบรับสินค้า's lines
 *  (GoodsReceiptDialog). A line a note already takes from is refused removal by mutate. */
function LineRows({
  field: f,
  value,
  set,
  autoFocus,
}: {
  field: Field;
  value: string;
  set: (value: string) => void;
  autoFocus: boolean;
}) {
  const fixed = f.type === "lineTerms";
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(value);
  } catch {}
  const terms = (parsed ?? {}) as Record<string, Values>;
  const rows: Values[] = fixed
    ? (f.options ?? []).map((o) => ({ ...terms[o.value], id: o.value }))
    : Array.isArray(parsed) && parsed.length
      ? parsed
      : [{}];
  const write = (next: Values[]) =>
    set(
      JSON.stringify(
        fixed
          ? Object.fromEntries(next.map(({ id, ...row }) => [id, row]))
          : next,
      ),
    );
  return (
    <FormField as="div" wide label={f.label} hint={f.hint}>
      <div className="flex flex-col gap-3">
        {rows.map((row, i) => (
          <div
            // Rows are never reordered: the index is their key.
            key={i}
            className="flex items-start gap-2 rounded-lg border border-border p-3"
          >
            <span className="mt-9 w-5 shrink-0 text-body-sm text-text-secondary tabular-nums">
              {i + 1}
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              {fixed && (
                <span className="text-body-sm font-medium">
                  {f.options?.[i]?.label}
                </span>
              )}
              <div className="grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] items-start gap-x-3 gap-y-2">
                {(f.columns ?? []).map((column, at) => (
                  <EntryFieldControl
                    key={column.key}
                    field={column}
                    values={row}
                    autoFocus={autoFocus && !i && !at}
                    set={(key, next) =>
                      write(
                        rows.map((r, j) =>
                          j === i ? { ...r, [key]: next } : r,
                        ),
                      )
                    }
                    onFile={() => {}}
                    onFileError={() => {}}
                  />
                ))}
              </div>
            </div>
            {!fixed && (
              <IconButton
                tone="danger"
                label={`ลบรายการที่ ${i + 1}`}
                icon={<Trash2 size={16} />}
                className="mt-7"
                disabled={rows.length === 1}
                onClick={() => write(rows.filter((_, at) => at !== i))}
              />
            )}
          </div>
        ))}
        {!fixed && (
          <Button
            className="self-start"
            icon={<Plus aria-hidden />}
            onClick={() => write([...rows, {}])}
          >
            เพิ่มรายการ
          </Button>
        )}
      </div>
    </FormField>
  );
}
