"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { IconButton } from "@/components/atoms/IconButton";
import { cn } from "@/lib/utils";

type Size = "sm" | "md" | "lg" | "xl";
/** 420 / 520 / 860 / 1280px: a confirm, a short note, a note with its rail or a list with
 *  row actions, a PO document. */
const widths: Record<Size, string> = {
  sm: "w-105",
  md: "w-130",
  lg: "w-215",
  xl: "w-320",
};

/**
 * A modal `<dialog>`: centered over a dimmed backdrop, as wide as its `size`. The header
 * holds `title` (the dialog's name), one quiet `subtitle` line of context and the close
 * button; Escape and the close button call `onClose`. Below md, `sm` is a bottom sheet and
 * the other sizes are full-screen. `children` fill the rest as a flex column, so a form can
 * scroll its body (`min-h-0 overflow-y-auto`) and keep its action row in view; content that
 * does not, such as a confirm on a short landscape phone, scrolls with the whole dialog.
 * `side` puts it on the right edge at full height, over the page it details; a press on the
 * backdrop closes it. Mount to open, unmount to close. React's `autoFocus` runs while the dialog is still
 * closed, so a control marked `data-autofocus` takes focus once it opens; on a touch
 * screen a text field does not keep it, so the keyboard waits for a tap.
 */
export function Dialog({
  title,
  subtitle,
  size = "md",
  side,
  alert,
  onClose,
  children,
}: {
  title: ReactNode;
  /** Under the title, e.g. the PO and the date of the note. */
  subtitle?: ReactNode;
  size?: Size;
  side?: boolean;
  /** A confirm: `role="alertdialog"`, described by the element of this id, and no close
   *  button. */
  alert?: { describedBy: string };
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal?.();
    dialog.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    // On a touch screen a text field in focus brings the keyboard up over the form before a
    // tap, and a picker opened then moves as it goes.
    const at = document.activeElement;
    if (
      window.matchMedia("(pointer: coarse)").matches &&
      at instanceof HTMLElement &&
      dialog.contains(at) &&
      at.matches("input, textarea")
    )
      at.blur();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      role={alert ? "alertdialog" : undefined}
      aria-labelledby={titleId}
      aria-describedby={alert?.describedBy}
      className={cn(
        "m-auto max-h-[92dvh] max-w-[calc(100%-3rem)] flex-col overflow-x-hidden overflow-y-auto rounded-lg bg-surface p-0 text-text-primary shadow-2xl backdrop:bg-text-primary/55 open:flex open:animate-scale-in open:backdrop:animate-fade-in max-md:w-full max-md:max-w-full max-md:open:animate-fade-up dark:backdrop:bg-black/65",
        widths[size],
        size === "sm"
          ? "max-md:mt-auto max-md:mb-0 max-md:rounded-b-none"
          : // A short screen (a landscape phone) is wider than md but has no room for a centred card.
            "max-md:m-0 max-md:h-dvh max-md:max-h-dvh max-md:rounded-none [@media(max-height:500px)]:m-0 [@media(max-height:500px)]:h-dvh [@media(max-height:500px)]:max-h-dvh [@media(max-height:500px)]:w-full [@media(max-height:500px)]:max-w-full [@media(max-height:500px)]:rounded-none",
        side &&
          "mr-0 h-dvh max-h-dvh max-w-full rounded-none open:animate-slide-in",
      )}
      onClick={
        // Its content fills it, so a press on the element itself is on the backdrop.
        side
          ? (event) => event.target === event.currentTarget && onClose()
          : undefined
      }
      onCancel={(event) => {
        // Escape: keep the element open and let the parent unmount it.
        event.preventDefault();
        onClose();
      }}
    >
      <header
        className={cn(
          "flex items-start justify-between gap-3 py-4 pr-3 pl-6.5 max-md:py-3 max-md:pr-2 max-md:pl-4 [@media(max-height:500px)]:py-2 [@media(max-height:500px)]:pl-4",
          alert
            ? "pr-6.5 pb-0 max-md:pr-4"
            : "border-b border-border [@media(max-height:500px)]:pr-2",
        )}
      >
        <div className="min-w-0 py-1">
          <h2 id={titleId} className="m-0 text-h2">
            {title}
          </h2>
          {subtitle && (
            <p className="m-0 text-body-sm text-text-secondary">{subtitle}</p>
          )}
        </div>
        {!alert && (
          <IconButton
            tone="danger"
            label="ปิด"
            icon={<X size={18} />}
            onClick={onClose}
          />
        )}
      </header>
      {children}
    </dialog>
  );
}
