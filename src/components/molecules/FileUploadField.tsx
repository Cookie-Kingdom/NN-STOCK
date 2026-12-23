"use client";

import { useId, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { FileInput } from "@/components/atoms/FileInput";
import { IconButton } from "@/components/atoms/IconButton";
import { Panel } from "@/components/atoms/Panel";
import { Caption } from "@/components/atoms/Text";
import {
  FieldHint,
  OptionalMark,
  fieldClassName,
} from "@/components/molecules/FormField";

/** One file in the list of a `multiple` field. `size` is unknown for a file saved earlier. */
export type FileUploadItem = { name: string; size?: number };

type FileUploadFieldProps = {
  label: ReactNode;
  accept?: string;
  /** Files larger than this are refused: `onFile` / `onFiles` never gets them. */
  maxBytes?: number;
  /** `multiple` only: the listed files together may not pass this. */
  maxTotalBytes?: number;
  /** Message shown on an oversize single pick. Defaults to "ไฟล์ใหญ่เกิน N MB …". */
  oversizeMessage?: string;
  /** Single: the selected file, or `null` when the selection is cleared. Callers do any FileReader work. */
  onFile?: (file: File | null) => void;
  /** Also receives each refusal message, for callers that show errors at form level. */
  onError?: (message: string) => void;
  /** Single: name of the chosen file → "เลือกแล้ว: {name}". */
  fileName?: string;
  /** Single: size of the chosen file in bytes, shown after its name. */
  fileSize?: number;
  /** Several files: each pick appends to `items` through `onFiles`. */
  multiple?: boolean;
  /** `multiple`: the files listed now, saved earlier or picked (a `File` is one). */
  items?: FileUploadItem[];
  /** `multiple`: the files of one pick that passed both limits, in order. */
  onFiles?: (files: File[]) => void;
  /** `multiple`: the list's × on the file at `index` of `items`. */
  onRemove?: (index: number) => void;
  hint?: ReactNode;
  /** Rendered inside the upload box, under the input (e.g. a logo preview). */
  preview?: ReactNode;
  required?: boolean;
  optional?: boolean;
  /** Replaces "ถ้ามี" in the optional marker, e.g. "ไม่บังคับ". */
  optionalText?: string;
  wide?: boolean;
  className?: string;
};

const MB = 1024 * 1024;

function megabytes(bytes: number) {
  return Number((bytes / MB).toFixed(1));
}

/** "1.3 MB", or "420 KB" under 1 MB. */
export function sizeText(bytes: number) {
  return bytes < MB
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${megabytes(bytes)} MB`;
}

/**
 * File picker laid out as a form field: a dashed `Panel` holding the `FileInput`, the
 * accepted size, the chosen file(s), an optional `preview` and a hint.
 * - Single (default): `onFile` receives the `File` — or `null` when the selection is
 *   cleared — and the caller does any reading. An oversize pick is refused here: the
 *   message shows in place, `onFile` never fires and the current `fileName` stays.
 * - `multiple`: `items` is the list, each with a remove button. A pick appends: each file
 *   over `maxBytes`, or that would take the list past `maxTotalBytes`, is refused and
 *   named in the message; the rest go to `onFiles`, and the listed files stay.
 */
export function FileUploadField({
  label,
  accept,
  maxBytes,
  maxTotalBytes,
  oversizeMessage,
  onFile,
  onError,
  fileName,
  fileSize,
  multiple = false,
  items = [],
  onFiles,
  onRemove,
  hint,
  preview,
  required,
  optional = false,
  optionalText,
  wide = false,
  className,
}: FileUploadFieldProps) {
  const [error, setError] = useState("");
  const labelId = useId();
  const used = items.reduce((sum, item) => sum + (item.size ?? 0), 0);
  const fail = (message: string) => {
    setError(message);
    if (message) onError?.(message);
  };
  const limit = [
    maxBytes !== undefined &&
      `${multiple ? "ไฟล์ละ" : "ไฟล์"}ไม่เกิน ${sizeText(maxBytes)}`,
    maxTotalBytes !== undefined &&
      `${maxBytes === undefined ? "ไฟล์" : ""}รวมไม่เกิน ${sizeText(maxTotalBytes)}`,
  ]
    .filter(Boolean)
    .join(" ");
  // A list with buttons in it cannot sit inside a <label>; the input is labelled by id then.
  const Field = multiple ? "div" : "label";
  return (
    <Field className={fieldClassName(wide, className)}>
      <span id={labelId}>
        {label}
        {optional && <OptionalMark text={optionalText} />}
      </span>
      <Panel
        as="div"
        dashed
        flush
        className="mt-2 grid gap-2 rounded-md bg-bg p-3"
      >
        <FileInput
          accept={accept}
          multiple={multiple || undefined}
          required={required && !(multiple && items.length)}
          aria-labelledby={multiple ? labelId : undefined}
          aria-invalid={error ? true : undefined}
          onChange={(event) => {
            const files = Array.from(event.currentTarget.files ?? []);
            if (multiple) {
              // The list is the state: the picker is emptied for the next pick.
              event.currentTarget.value = "";
              let total = used;
              const accepted: File[] = [];
              const refused: string[] = [];
              for (const file of files) {
                if (maxBytes !== undefined && file.size > maxBytes)
                  refused.push(
                    `${file.name} (${sizeText(file.size)}) ใหญ่เกินไฟล์ละ ${sizeText(maxBytes)}`,
                  );
                else if (
                  maxTotalBytes !== undefined &&
                  total + file.size > maxTotalBytes
                )
                  refused.push(
                    `${file.name} (${sizeText(file.size)}) ทำให้รวมเกิน ${sizeText(maxTotalBytes)}`,
                  );
                else {
                  accepted.push(file);
                  total += file.size;
                }
              }
              fail(
                refused.length ? `ไม่ได้เพิ่มไฟล์: ${refused.join(", ")}` : "",
              );
              if (accepted.length) onFiles?.(accepted);
              return;
            }
            const file = files[0];
            if (maxBytes !== undefined && file && file.size > maxBytes) {
              event.currentTarget.value = "";
              fail(
                oversizeMessage ??
                  `ไฟล์ใหญ่เกิน ${megabytes(maxBytes)} MB กรุณาเลือกไฟล์ที่เล็กกว่านี้`,
              );
              return;
            }
            setError("");
            onFile?.(file ?? null);
          }}
        />
        {(limit || multiple) && (
          <Caption as="span" className="font-normal">
            {limit && `รองรับ${limit}`}
            {multiple && maxTotalBytes !== undefined && (
              <>
                {" · "}
                <span aria-live="polite">
                  ใช้ไป {megabytes(used)} / {megabytes(maxTotalBytes)} MB
                </span>
              </>
            )}
          </Caption>
        )}
        {!multiple && fileName && (
          <Caption
            as="span"
            className="font-normal [overflow-wrap:anywhere] whitespace-pre-line"
          >
            เลือกแล้ว: {fileName}
            {fileSize !== undefined && ` (${sizeText(fileSize)})`}
          </Caption>
        )}
        {multiple && items.length > 0 && (
          <ul className="m-0 grid list-none gap-1 p-0">
            {items.map((item, index) => (
              <li
                key={`${index}-${item.name}`}
                className="flex min-w-0 items-center gap-1 text-caption"
              >
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                  {item.name}
                  {item.size !== undefined && (
                    <span className="text-text-secondary">
                      {" "}
                      ({sizeText(item.size)})
                    </span>
                  )}
                </span>
                {onRemove && (
                  <IconButton
                    size="sm"
                    tone="danger"
                    label={`เอาไฟล์ ${item.name} ออก`}
                    icon={<X size={14} />}
                    onClick={() => {
                      setError("");
                      onRemove(index);
                    }}
                  />
                )}
              </li>
            ))}
          </ul>
        )}
        {preview}
        {error && (
          <small role="alert" className="text-caption font-normal text-danger">
            {error}
          </small>
        )}
      </Panel>
      {hint && <FieldHint>{hint}</FieldHint>}
    </Field>
  );
}
