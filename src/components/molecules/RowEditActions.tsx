import type { ReactNode } from "react";
import { Check, Pencil, X } from "lucide-react";
import { Button } from "@/components/atoms/Button";
import { IconButton } from "@/components/atoms/IconButton";
import { Spinner } from "@/components/atoms/Spinner";
import { ActionWithError } from "@/components/molecules/ActionWithError";

/**
 * The end of a row edited in place (`useRowEdit`): 「แก้ไข」 and the row's other actions
 * (`children`: move, 「ลบ」) as read, or while `editing` 「✓ บันทึก」 and 「✕ ยกเลิก」 with the
 * refusal (`error`) under them. `name` names the row in the buttons' labels. `disabled`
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
  if (!editing)
    return (
      <span className="inline-flex items-center justify-end">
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
    );
  return (
    <ActionWithError error={error} errorClassName="max-w-56 whitespace-normal">
      <span className="inline-flex items-center gap-1.5">
        <Button
          variant="primary"
          size="sm"
          aria-label={`บันทึก ${name}`}
          disabled={saving}
          icon={saving ? <Spinner /> : <Check aria-hidden />}
          onClick={onSave}
        >
          บันทึก
        </Button>
        <Button
          variant="link"
          size="sm"
          aria-label={`ยกเลิก ${name}`}
          disabled={saving}
          icon={<X aria-hidden />}
          onClick={onCancel}
        >
          ยกเลิก
        </Button>
      </span>
    </ActionWithError>
  );
}
