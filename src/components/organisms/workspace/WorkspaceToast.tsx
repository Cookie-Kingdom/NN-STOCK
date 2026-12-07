"use client";

import type { ReactNode } from "react";
import { Toast } from "@/components/molecules/Toast";
import { cn } from "@/lib/utils";
import type { Workspace } from "./useWorkspace";

/** The workspace's toast (`ws.toast`) in its floating strip, and `children` (more toasts)
 *  under it. The shell floats it over the page; an open composer floats its own inside the
 *  dialog, since a modal dialog keeps everything outside it behind its backdrop. Only the
 *  toasts take clicks, not the strip. */
export function WorkspaceToast({
  ws,
  className,
  children,
}: {
  ws: Pick<Workspace, "toast" | "setToast">;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <div
      className={cn(
        "pointer-events-none mx-auto grid max-w-md gap-2 *:pointer-events-auto",
        className,
      )}
    >
      <Toast
        key={ws.toast.id}
        className="my-0 shadow-lg"
        message={ws.toast.message}
        tone={ws.toast.tone ?? "success"}
        action={ws.toast.undo && { label: "เลิกทำ", onClick: ws.toast.undo }}
        onClose={() => ws.setToast("")}
      />
      {children}
    </div>
  );
}
