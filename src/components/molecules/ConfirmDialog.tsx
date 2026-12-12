"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/atoms/Button";
import { Spinner } from "@/components/atoms/Spinner";
import { Dialog } from "./Dialog";

/**
 * A centred ask before an action: `title`, the line that says what happens,
 * 「ยกเลิก」 (or Escape / ✕: `onClose`) and 「ยืนยัน」 (`onConfirm`). `saving` turns the
 * buttons off and spins the confirm; an `error` takes the message's place in red and keeps
 * the confirm off until the caller clears it. `field` (e.g. a reason to type) stays under
 * the message or the error, so a refusal never hides what it asks for.
 */
export function ConfirmDialog({
  title,
  children,
  saving = false,
  error = "",
  field,
  onConfirm,
  onClose,
}: {
  title: ReactNode;
  children: ReactNode;
  saving?: boolean;
  error?: string;
  field?: ReactNode;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog size="sm" title={title} onClose={onClose}>
      <div className="px-6.5 py-4 text-body max-md:px-4">
        {error ? (
          <p role="alert" className="m-0 text-danger">
            {error}
          </p>
        ) : (
          <p className="m-0">{children}</p>
        )}
        {field && <div className="mt-4">{field}</div>}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-2 border-t border-border px-6.5 py-3 max-md:px-4">
        <Button
          tone="danger"
          data-autofocus
          disabled={saving}
          onClick={onClose}
        >
          ยกเลิก
        </Button>
        <Button
          tone="success"
          variant="primary"
          disabled={saving || !!error}
          icon={saving ? <Spinner /> : undefined}
          onClick={onConfirm}
        >
          ยืนยัน
        </Button>
      </div>
    </Dialog>
  );
}
