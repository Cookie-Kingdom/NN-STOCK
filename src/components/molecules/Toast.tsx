"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { Button } from "@/components/atoms/Button";
import { Notice } from "@/components/molecules/Notice";
import { cn } from "@/lib/utils";

/** How long a success message stays before it closes itself. */
const SHOWN_MS = 6000;

/** Success message after a save (green), a danger message when the database refuses one
 *  (red), or a piece of information (blue). A success or an information closes itself after
 *  six seconds; a refusal stays until it is closed. `action`
 *  is the one thing to do about it (เลิกทำ) and closes the toast when pressed. */
export function Toast({
  message,
  onClose,
  tone = "success",
  action,
  className,
}: {
  message: string;
  onClose: () => void;
  tone?: "success" | "danger" | "info";
  action?: { label: string; onClick: () => void };
  className?: string;
}) {
  const close = useEffectEvent(onClose);
  useEffect(() => {
    if (!message || tone === "danger") return;
    const timer = window.setTimeout(close, SHOWN_MS);
    return () => window.clearTimeout(timer);
  }, [message, tone]);
  if (!message) return null;
  return (
    // key: a new message remounts, so the fade-up replays instead of swapping text in place.
    <Notice
      key={message}
      tone={tone}
      onDismiss={onClose}
      dismissLabel="ปิดข้อความ"
      role={tone === "info" ? "status" : undefined}
      className={cn(
        "animate-fade-up",
        // Notice's info is a quiet grey box; a toast's information is blue.
        tone === "info" && "border-accent/40 bg-accent-subtle text-accent",
        className,
      )}
      action={
        action && (
          <Button
            variant="link"
            className="min-h-11 px-3 font-semibold"
            onClick={() => {
              action.onClick();
              onClose();
            }}
          >
            {action.label}
          </Button>
        )
      }
    >
      {message}
    </Notice>
  );
}

/** Shows the `database-error` event persistence.ts dispatches when a load or save fails. */
export function DatabaseErrorToast({ className }: { className?: string }) {
  const [message, setMessage] = useState("");
  useEffect(() => {
    const show = (event: Event) =>
      setMessage(String((event as CustomEvent).detail));
    window.addEventListener("database-error", show);
    return () => window.removeEventListener("database-error", show);
  }, []);
  return (
    <Toast
      tone="danger"
      message={message}
      onClose={() => setMessage("")}
      className={className}
    />
  );
}
