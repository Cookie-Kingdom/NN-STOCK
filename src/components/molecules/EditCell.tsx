"use client";

import type { ReactNode } from "react";
import { Combobox } from "@/components/atoms/Combobox";
import { DatePicker } from "@/components/atoms/DatePicker";
import { Input } from "@/components/atoms/Input";
import { Select, type Option } from "@/components/atoms/Select";
import { Textarea } from "@/components/atoms/Textarea";
import { dateLabel } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * The content of a table cell edited in place: the value as read, or while `editing` the
 * control for it. Goes inside the table's own cell (`Cell` of `StockTable`).
 *
 * `type`: `text` (default), `number` (a text field of figures, right-aligned: `mutate`
 * words the refusal of a bad one), `lines` (several lines), `date` (a `DatePicker`,
 * `YYYY-MM-DD`; `max` / `min` / `clearable`), `select` (a fixed `options` list) or `combo`
 * (typed text with `options` offered). `label` names the control (`aria-label`).
 * `children` is what the cell reads when not editing; by default the value (a date as
 * 「9 ต.ค. 2569」), or 「—」 when empty.
 */
export function EditCell({
  editing,
  value,
  onChange,
  label,
  type = "text",
  options = [],
  placeholder,
  min,
  max,
  clearable,
  autoFocus,
  className,
  children,
}: {
  editing: boolean;
  value: string;
  onChange: (value: string) => void;
  label: string;
  type?: "text" | "number" | "lines" | "date" | "select" | "combo";
  options?: Option[];
  placeholder?: string;
  min?: string;
  max?: string;
  clearable?: boolean;
  autoFocus?: boolean;
  className?: string;
  children?: ReactNode;
}) {
  if (!editing)
    return (
      <>{children ?? (type === "date" ? dateLabel(value) : value || "—")}</>
    );
  const shared = { "aria-label": label, autoFocus, placeholder };
  if (type === "lines")
    return (
      <Textarea
        {...shared}
        rows={3}
        className={cn("mt-0 min-w-48", className)}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    );
  if (type === "date")
    return (
      <DatePicker
        {...shared}
        title={label}
        className={cn("mt-0 min-h-10 min-w-36", className)}
        min={min}
        max={max}
        clearable={clearable}
        value={value}
        onChange={onChange}
      />
    );
  // The wrapper's top margin is a form's; a cell has none.
  if (type === "select" || type === "combo")
    return (
      <div className="[&>span]:mt-0">
        {type === "select" ? (
          <Select
            aria-label={label}
            autoFocus={autoFocus}
            className={cn("min-h-10 min-w-28", className)}
            options={options}
            value={value}
            onChange={onChange}
          />
        ) : (
          <Combobox
            {...shared}
            className={cn("min-h-10 w-28", className)}
            options={options}
            value={value}
            onChange={onChange}
          />
        )}
      </div>
    );
  return (
    <Input
      {...shared}
      inputMode={type === "number" ? "decimal" : undefined}
      className={cn(
        "mt-0 min-h-10",
        type === "number" ? "ml-auto w-24 text-right" : "min-w-28",
        className,
      )}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}
