"use client";

import { Combobox, SearchSelect } from "@/components/atoms/Combobox";
import { DatePicker } from "@/components/atoms/DatePicker";
import { Input, grouped } from "@/components/atoms/Input";
import { Select } from "@/components/atoms/Select";
import { Caption } from "@/components/atoms/Text";
import { Textarea } from "@/components/atoms/Textarea";
import { TimePicker } from "@/components/atoms/TimePicker";
import { AddressFields } from "@/components/molecules/AddressFields";
import { FileUploadField } from "@/components/molecules/FileUploadField";
import { FormField } from "@/components/molecules/FormField";
import { LockedValue, fullDay } from "@/components/organisms/shared/formParts";
import type { Field } from "@/lib/forms";
import type { Values } from "@/lib/store";
import { cn } from "@/lib/utils";

const MAX_ATTACHMENT_BYTES = 2 * 1024 * 1024;

/** One control of a note form (`fields()` in forms.ts), rendered by its `type`. A core field
 *  still empty is tinted yellow: it saves, and the row then says ยังไม่ได้จด (V2-RUL-02). */
export function EntryFieldControl({
  field: f,
  values,
  set,
  onFile,
  onFileError,
  autoFocus = false,
  locked = false,
}: {
  field: Field;
  values: Values;
  set: (key: string, value: string) => void;
  onFile: (key: string, file: File | null) => void;
  onFileError: (message: string) => void;
  autoFocus?: boolean;
  /** Read only: the value as text in a grey box (`LockedValue`), not a control. */
  locked?: boolean;
}) {
  // Saved as the caller sends it, never shown (a count's `before`).
  if (f.hidden) return null;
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
  // A note is two columns wide and two rows tall in a three-column grid, full width else.
  const note =
    f.type === "textarea" &&
    "col-span-full flex flex-col self-stretch lg:group-data-[cols=3]/grid:col-span-2 lg:group-data-[cols=3]/grid:row-span-2 [&>:is(textarea,span)]:flex-1";
  if (locked) {
    const option = f.options?.find((o) => o.value === value);
    return (
      <FormField label={label} hint={f.hint} className={note || undefined}>
        <LockedValue
          rows={f.type === "textarea" ? noteRows(f.key) : undefined}
          file={f.type === "file"}
        >
          {!value
            ? ""
            : option
              ? option.label || value
              : f.type === "date"
                ? fullDay(value)
                : f.type === "number"
                  ? // The unit on the left, as the control shows it.
                    `${f.prefix ? `${f.prefix} ` : ""}${grouped(value)}`
                  : value}
        </LockedValue>
      </FormField>
    );
  }
  if (f.type === "file")
    return (
      <FileUploadField
        label={label}
        hint={f.hint}
        accept={f.accept}
        maxBytes={MAX_ATTACHMENT_BYTES}
        oversizeMessage="ไฟล์ใหญ่เกิน 2 MB กรุณาเลือกไฟล์ที่เล็กกว่านี้"
        onError={onFileError}
        onFile={(file) => onFile(f.key, file)}
        fileName={value}
        // The native picker is wider than a 180px column; let it shrink with its cell.
        className="[&_input]:w-full [&_input]:min-w-0"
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
  const options = f.options ?? [];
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
    <FormField label={label} hint={f.hint} className={note || undefined}>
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
        <Textarea {...control} onChange={onChange} rows={noteRows(f.key)} />
      ) : f.options ? (
        <Combobox
          {...input}
          onChange={pick}
          options={options}
          strict={f.strict}
        />
      ) : f.prefix ? (
        // The unit on the left, inside the box: the padding leaves it room by its length.
        <span className="relative block">
          <span
            aria-hidden
            className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-body-sm text-text-secondary"
          >
            {f.prefix}
          </span>
          <Input
            {...input}
            aria-description={`หน่วย ${f.prefix}`}
            style={{ paddingLeft: `calc(${f.prefix.length}ch + 1.5rem)` }}
            onChange={onChange}
          />
        </span>
      ) : (
        <Input {...input} onChange={onChange} />
      )}
    </FormField>
  );
}

const noteRows = (key: string) =>
  key === "packs" ? 5 : key === "note" ? 2 : 3;
