"use client";

import { AttachmentButton } from "@/components/molecules/AttachmentButton";
import { attachmentsOf } from "@/lib/attachment-name";

/** One view button per file of a note's file field `field` (several are saved one name a
 *  line, see `attachmentsOf`). One file keeps `label`; several show their names. */
export function AttachmentList({
  values,
  field = "attachment",
  label,
}: {
  values: Record<string, string>;
  field?: string;
  label?: string;
}) {
  const list = attachmentsOf(values, field);
  return (
    <span className="flex flex-col items-start gap-1">
      {list.map((file, i) => (
        <AttachmentButton
          key={i}
          action="view"
          label={list.length > 1 ? file.name : label}
          name={file.name}
          data={file.data}
          storageKey={file.storageKey}
        />
      ))}
    </span>
  );
}
