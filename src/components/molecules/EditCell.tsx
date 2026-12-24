"use client";

import { useState, type ReactNode } from "react";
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
  history,
  onForget,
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
  /** A `combo` of names typed before (`Combobox`). */
  history?: boolean;
  onForget?: (value: string) => void;
  children?: ReactNode;
}) {
  // The value as last read, not the draft: typing must not widen the cell.
  const [readValue, setReadValue] = useState(value);
  if (!editing && readValue !== value) setReadValue(value);
  const read =
    children ?? (type === "date" ? dateLabel(readValue) : readValue || "—");
  const control = editing && (
    <Control
      type={type}
      label={label}
      value={value}
      onChange={onChange}
      options={options}
      placeholder={placeholder}
      min={min}
      max={max}
      clearable={clearable}
      autoFocus={autoFocus}
      className={className}
      history={history}
      onForget={onForget}
    />
  );
  // The read value stays in the cell, hidden while editing, under the control that fills
  // its width: the column keeps one width whether the row is read or edited (a table's
  // `useStableColumns` holds it too). In a table the control's box is 0 high, so the row
  // keeps the read line's height and the field spills into the cell's padding; not several
  // `lines`, which make the row taller, nor in a panel under the row (`data-panel`), where
  // the fields stand in the flow.
  return (
    <span
      className={cn(
        "grid items-center [&>*]:col-start-1 [&>*]:row-start-1",
        !editing && floors[type],
        // An empty value still holds its line, or the field spills over the row's top.
        editing && "min-h-[1lh]",
      )}
    >
      <span className={cn(editing && "invisible")} aria-hidden={editing}>
        {read}
      </span>
      {(type === "select" || type === "combo") && (
        // Reserve every choice plus the chevron before useStableColumns locks the widths.
        <span
          aria-hidden
          className="invisible grid min-w-28 pr-10 pl-2 text-body-sm whitespace-nowrap max-md:text-body pointer-coarse:text-body [&>*]:col-start-1 [&>*]:row-start-1"
        >
          <span>{readValue || placeholder}</span>
          {options.map((option) => (
            <span key={option.value}>
              {type === "select"
                ? (option.label ?? option.value)
                : option.value}
            </span>
          ))}
        </span>
      )}
      {control && (
        <span
          className={cn(
            "flex items-center",
            type !== "lines" && "[td_&:not([data-panel]_*)]:h-0",
          )}
        >
          {control}
        </span>
      )}
    </span>
  );
}

type ControlType = "text" | "number" | "lines" | "date" | "select" | "combo";

/** Room to type in, kept by the cell as read (`!editing`): a table's `useStableColumns`
 *  holds the columns as read, so the room is there when the row opens. */
const floors: Record<ControlType, string> = {
  text: "min-w-24",
  number: "min-w-20",
  lines: "min-w-44",
  date: "min-w-32",
  select: "min-w-24",
  combo: "min-w-24",
};

/** Out of a table, a control's own width, as in a form row. */
const widths: Record<ControlType, string> = {
  text: "min-w-28",
  number: "w-24",
  lines: "min-w-48",
  date: "min-w-36",
  select: "min-w-28",
  combo: "w-28",
};

// In a table the control fills the cell and sets no width of its own (w-0 min-w-full),
// and its narrower inset leaves more room for the figure in a narrow column. Lower than a
// form's, its focus ring against it, so neither reaches the row's lines.
const inCell =
  "[td_&]:w-0 [td_&]:min-w-full [td_&]:max-w-none [td_&]:px-2 [td_&]:py-1 [td_&]:min-h-9 [td_&]:focus:outline-offset-0";
const fit = (type: ControlType) => cn("mt-0 min-h-10", widths[type], inCell);

function Control({
  type,
  label,
  value,
  onChange,
  options,
  placeholder,
  min,
  max,
  clearable,
  autoFocus,
  className,
  history,
  onForget,
}: {
  type: ControlType;
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: Option[];
  placeholder?: string;
  min?: string;
  max?: string;
  clearable?: boolean;
  autoFocus?: boolean;
  className?: string;
  history?: boolean;
  onForget?: (value: string) => void;
}) {
  const shared = { "aria-label": label, autoFocus, placeholder };
  if (type === "lines")
    return (
      <Textarea
        {...shared}
        rows={3}
        className={cn(
          "mt-0",
          widths.lines,
          "[td_&]:w-0 [td_&]:min-w-full [td_&]:focus:outline-offset-0",
          // A row's field is two lines high (resizable); a panel's is three.
          "[td_&:not([data-panel]_*)]:h-[calc(2lh+1.375rem)] [td_&:not([data-panel]_*)]:min-h-[calc(2lh+1.375rem)]",
          className,
        )}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    );
  if (type === "date")
    return (
      <DatePicker
        {...shared}
        title={label}
        className={cn(fit(type), className)}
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
      <div className="w-full min-w-0 [&>span]:mt-0">
        {type === "select" ? (
          <Select
            aria-label={label}
            placeholder={placeholder}
            autoFocus={autoFocus}
            className={cn(fit(type), className)}
            options={options}
            value={value}
            onChange={onChange}
          />
        ) : (
          <Combobox
            {...shared}
            // Its chevron sits in the right inset.
            className={cn(fit(type), !history && "[td_&]:pr-10", className)}
            options={options}
            history={history}
            onForget={onForget}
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
      className={cn(fit(type), type === "number" && "text-right", className)}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}
