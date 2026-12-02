import type { ReactNode } from "react";
import { Check, Pencil, X } from "lucide-react";
import { IconButton } from "@/components/atoms/IconButton";
import { Spinner } from "@/components/atoms/Spinner";
import { ActionWithError } from "@/components/molecules/ActionWithError";
import { cn } from "@/lib/utils";

/**
 * The end of a row edited in place (`useRowEdit`): 「แก้ไข」 and the row's other actions
 * (`children`: move, 「ลบ」) as read, or while `editing` ✓ (บันทึก) and ✕ (ยกเลิก) icon buttons
 * in the same space, with the refusal (`error`) under them. `name` names the row in the buttons' labels. `disabled`
 * (another row open, a save in flight) turns off 「แก้ไข」; leave out `onEdit` for a row
 * that is not edited (a deleted one).
 */
export function RowEditActions({
  name,
  editing,
  saving,
  error,
  disabled,
  onEdit,
  onSave,
  onCancel,
  children,
}: {
  name: string;
  editing: boolean;
  saving?: boolean;
  error?: string;
  disabled?: boolean;
  onEdit?: () => void;
  onSave: () => void;
  onCancel: () => void;
  children?: ReactNode;
}) {
  // Both sets stay in one grid cell, the idle one hidden (and so out of the tab order):
  // the column is as wide as the wider set, whether the row is read or edited.
  return (
    <ActionWithError
      error={editing ? error : undefined}
      // w-0 min-w-full: the message wraps to the column instead of widening it.
      errorClassName="w-0 min-w-full whitespace-normal text-right"
    >
      <span className="grid items-center justify-items-end [&>*]:col-start-1 [&>*]:row-start-1">
        <span
          className={cn(
            "inline-flex items-center justify-end",
            editing && "invisible",
          )}
        >
          {onEdit && (
            <IconButton
              size="sm"
              label={`แก้ไข ${name}`}
              icon={<Pencil size={16} aria-hidden />}
              disabled={disabled}
              onClick={onEdit}
            />
          )}
          {children}
        </span>
        <span
          className={cn(
            "inline-flex items-center justify-end gap-1",
            !editing && "invisible",
          )}
        >
          <IconButton
            tone="danger"
            size="sm"
            label={`ยกเลิก ${name}`}
            disabled={!editing || saving}
            icon={<X size={16} aria-hidden />}
            onClick={onCancel}
          />
          <IconButton
            tone="success"
            size="sm"
            label={`บันทึก ${name}`}
            disabled={!editing || saving}
            className="bg-success-strong text-accent-fg hover:bg-success-strong/90"
            icon={saving ? <Spinner /> : <Check size={16} aria-hidden />}
            onClick={onSave}
          />
        </span>
      </span>
    </ActionWithError>
  );
}
