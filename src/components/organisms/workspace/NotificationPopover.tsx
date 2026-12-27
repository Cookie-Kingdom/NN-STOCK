import { Bell, NotebookPen } from "lucide-react";
import { Button } from "@/components/atoms/Button";
import { CountPill } from "@/components/atoms/CountPill";
import { IconButton } from "@/components/atoms/IconButton";
import { AlertListItem } from "@/components/molecules/AlertListItem";
import { EmptyState } from "@/components/molecules/EmptyState";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import {
  entryWho,
  jottedAt,
  logDetail,
  noteAmount,
} from "@/components/organisms/shared/noteText";
import { noteTitle } from "@/lib/store";
import {
  markNotificationsRead,
  readNotifications,
  subscribeNotificationsRead,
  unreadNotifications,
} from "@/lib/notification-read";
import { useId, useRef, useSyncExternalStore } from "react";

/** The bell: how many of the last 7 days' actions of the other accounts are unread (`news`: only
 *  what concerns this account, never its own doing or something still to jot), opening them, each
 *  with what was done, who did it and when; pressing one opens the Daily Log. A native `popover`:
 *  the browser owns open/close, Escape, click-outside and the button's expanded state; CSS anchor
 *  positioning hangs the panel on the bell. The bell sits in the top bar, so the panel opens
 *  downwards; on a phone it keeps to the screen's gutter. It grows out of the bell and shrinks back
 *  faster than it came: `transition-discrete` keeps it on screen until the fade is done. */
export function NotificationPopover({ ws }: { ws: Workspace }) {
  const id = useId();
  const panel = useRef<HTMLElement>(null);
  const list = ws.news;
  const read = useSyncExternalStore(
    subscribeNotificationsRead,
    () => readNotifications(ws.account.id),
    () => "[]",
  );
  const unread = unreadNotifications(list, read);
  return (
    <div className="group">
      <IconButton
        className="relative border border-border bg-surface text-accent [anchor-name:--notifications] group-has-[:popover-open]:bg-bg"
        label={`การแจ้งเตือนที่ยังไม่ได้อ่าน ${unread} รายการ`}
        popoverTarget={id}
        icon={
          <>
            <Bell size={19} />
            {unread > 0 && <CountPill>{unread}</CountPill>}
          </>
        }
      />
      <section
        ref={panel}
        id={id}
        popover="auto"
        onToggle={(event) => {
          if (event.newState === "open")
            markNotificationsRead(ws.account.id, list);
        }}
        className="inset-auto [top:anchor(bottom)] m-0 mt-2.5 w-[min(390px,calc(100vw-32px))] origin-top-right scale-96 rounded-lg border border-border bg-surface p-3.5 text-text-primary opacity-0 shadow-lg transition-[opacity,scale,display,overlay] transition-discrete duration-(--motion-fast) ease-(--ease-exit) [position-anchor:--notifications] open:scale-100 open:opacity-100 open:duration-(--motion-base) open:ease-(--ease-enter) max-lg:right-4 lg:[right:anchor(right)] lg:mt-5 starting:open:scale-96 starting:open:opacity-0"
        aria-label="การแจ้งเตือน"
      >
        <div className="flex items-center justify-between gap-3 border-b border-border px-0.75 pt-0.5 pb-3">
          <div className="grid gap-0.5">
            <strong className="text-body font-semibold">การแจ้งเตือน</strong>
            <span className="text-caption text-text-secondary">
              {list.length
                ? `7 วันล่าสุด ${list.length} รายการ`
                : "7 วันล่าสุด"}
            </span>
          </div>
          <Button
            tone="danger"
            variant="text"
            popoverTarget={id}
            popoverTargetAction="hide"
          >
            ปิด
          </Button>
        </div>
        {/* The list is never taller than the window: a phone on its side still shows the head. */}
        {list.length ? (
          <div className="mt-2.75 grid max-h-[min(24.375rem,100dvh_-_16rem)] gap-1.75 overflow-auto">
            {list.map((row) => (
              <AlertListItem
                as="button"
                key={row.entry.id}
                title={`${row.label} ${noteTitle(row.note.kind, row.note.values) || row.note.kind}`}
                detail={
                  <>
                    <span className="line-clamp-2 wrap-anywhere text-text-primary">
                      {[
                        logDetail(ws.db, row, ws.account),
                        noteAmount(ws.db, row.note)?.text,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                    {entryWho(row.entry)} · {jottedAt(row.entry.at)}
                  </>
                }
                // Blue: news, not the yellow of something missing. It covers the row's own tile.
                icon={
                  <span className="grid size-7 place-items-center rounded-md bg-accent-subtle text-accent">
                    <NotebookPen size={15} />
                  </span>
                }
                onClick={() => {
                  ws.setTab("log");
                  panel.current?.hidePopover();
                }}
              />
            ))}
          </div>
        ) : (
          <EmptyState
            compact
            text="ยังไม่มีรายการจากบัญชีอื่น"
            className="mx-0.75 mb-0.5"
          />
        )}
      </section>
    </div>
  );
}
