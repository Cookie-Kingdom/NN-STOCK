"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { ArrowLeftRight, LayoutGrid, LogOut, Plus, Store } from "lucide-react";
import { Badge } from "@/components/atoms/Badge";
import { Button } from "@/components/atoms/Button";
import { IconButton } from "@/components/atoms/IconButton";
import { Select } from "@/components/atoms/Select";
import { Dialog } from "@/components/molecules/Dialog";
import { SavedAccounts } from "@/components/molecules/SavedAccounts";
import { ThemeToggle } from "@/components/molecules/ThemeToggle";
import { AppBrand } from "@/components/organisms/workspace/AppHeader";
import { NotificationPopover } from "@/components/organisms/workspace/NotificationPopover";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { thaiDay } from "@/lib/format";
import { pages, scopeFor } from "@/lib/nav";
import { signOut } from "@/lib/session";
import { pointOpen, type Point } from "@/lib/store";

/** A booth point's days, as the mockup's tag: "บูธ 1 ธ.ค.–14 ธ.ค."; a point with no days is
 *  a delivery one. */
const pointDays = (point: Pick<Point, "from" | "to">) =>
  point.from && point.to
    ? `บูธ ${thaiDay(point.from)}–${thaiDay(point.to)}`
    : "Delivery";

/** The bar across the top of every signed-in page (the Phase 2 mockup's header). Left: what
 *  the page covers, "ทุกโปรเจกต์" or the project (a branch: and its own branch); below lg the
 *  brand stands over it, as the sidebar that holds the brand is then the bottom bar. On a
 *  project's page the Owner picks 「จุดขาย」: every point of the project or one (a point not
 *  selling today says 「(นอกช่วงขาย)」); a branch sees its own. One point shows its days
 *  (「บูธ 1 ธ.ค.–14 ธ.ค.」, 「· ยังไม่เริ่ม」 before its first day, 「· ปิดแล้ว」 after its last, or
 *  「Delivery」). Right:
 *  the bell, the theme switch, the account (its name from lg up), "สลับบัญชี" and sign-out.
 *  "สลับบัญชี" opens the accounts saved on this device (`SavedAccounts`) and "เพิ่มบัญชี", in
 *  a panel hung under the button the way the bell's is. Sign-out asks first (a confirm): it
 *  sits beside "สลับบัญชี", and a slip there would take the account off this device's list. */
export function AppTopbar({ ws }: { ws: Workspace }) {
  const { account, tab, project, today } = ws;
  const router = useRouter();
  const accountsId = useId();
  const accounts = useRef<HTMLElement>(null);
  // Two branch accounts share this route: the bar stays mounted through a switch.
  useEffect(() => accounts.current?.hidePopover?.(), [account.id]);
  const [leaving, setLeaving] = useState(false);
  const leavingId = useId();
  const scope = scopeFor(account, tab, project?.name);
  const inProject = !!pages[tab].project && !!project;
  const ScopeIcon = inProject ? Store : LayoutGrid;
  const point = ws.pointRow;

  return (
    <header className="sticky top-0 z-10 flex h-15 items-center gap-3 border-b border-border bg-surface px-8 max-lg:h-14 max-lg:gap-1 max-lg:px-4">
      <div className="min-w-0 lg:hidden">
        <AppBrand
          compact
          caption={
            <small className="block truncate text-caption text-text-secondary">
              {scope}
            </small>
          }
        />
      </div>
      <p className="m-0 flex min-w-0 items-center gap-2 text-label text-text-secondary max-lg:hidden">
        <ScopeIcon size={16} aria-hidden className="flex-none" />
        <span className="truncate">{scope}</span>
      </p>
      {inProject && account.role !== "branch" && (
        <Select
          aria-label="จุดขาย"
          className="w-auto max-w-64 min-w-44 max-lg:min-w-0 max-lg:flex-1"
          value={ws.point}
          onChange={ws.setPoint}
          options={[
            { value: "", label: "ทุกจุดขายของโปรเจกต์" },
            ...project.points.map((pt) => ({
              value: pt.id,
              label: `${pt.name}${pointOpen(pt, today) ? "" : " (นอกช่วงขาย)"}`,
            })),
          ]}
        />
      )}
      {inProject && point && (
        <Badge
          tone={
            !point.from
              ? "success"
              : pointOpen(point, today)
                ? "warning"
                : "neutral"
          }
          className="max-lg:hidden"
        >
          {pointDays(point)}
          {pointOpen(point, today)
            ? ""
            : point.from && today < point.from
              ? " · ยังไม่เริ่ม"
              : " · ปิดแล้ว"}
        </Badge>
      )}
      <div className="ml-auto flex flex-none items-center gap-1">
        <NotificationPopover ws={ws} />
        <ThemeToggle />
      </div>
      <div className="flex flex-none items-center gap-2.5 border-l border-border pl-3 max-lg:gap-1 max-lg:border-0 max-lg:pl-0">
        <span className="grid size-8.5 flex-none place-items-center rounded-md bg-accent-subtle text-accent max-lg:hidden">
          <account.icon size={18} aria-hidden />
        </span>
        <span className="max-w-48 min-w-0 max-lg:hidden">
          <strong className="block truncate text-body-sm font-semibold">
            {account.name}
          </strong>
          <small className="block truncate text-caption text-text-secondary">
            {account.title}
          </small>
        </span>
        <div className="group flex items-center gap-1">
          <IconButton
            size="sm"
            className="[anchor-name:--accounts] group-has-[:popover-open]:bg-bg max-lg:min-h-11 max-lg:min-w-11"
            label="สลับบัญชี"
            popoverTarget={accountsId}
            icon={<ArrowLeftRight size={16} />}
          />
          <section
            ref={accounts}
            id={accountsId}
            popover="auto"
            aria-label="สลับบัญชี"
            className="inset-auto [top:anchor(bottom)] m-0 mt-2.5 w-[min(300px,calc(100vw-32px))] origin-top-right scale-96 rounded-lg border border-border bg-surface p-2 text-text-primary opacity-0 shadow-lg transition-[opacity,scale,display,overlay] transition-discrete duration-(--motion-fast) ease-(--ease-exit) [position-anchor:--accounts] open:scale-100 open:opacity-100 open:duration-(--motion-base) open:ease-(--ease-enter) max-lg:right-4 lg:[right:anchor(right)] starting:open:scale-96 starting:open:opacity-0"
          >
            <div className="grid gap-2">
              <SavedAccounts />
              <Button
                className="w-full"
                icon={<Plus />}
                onClick={() => router.push("/?add")}
              >
                เพิ่มบัญชี
              </Button>
            </div>
          </section>
          <IconButton
            size="sm"
            className="max-lg:min-h-11 max-lg:min-w-11"
            label="ออกจากระบบ"
            icon={<LogOut size={16} />}
            onClick={() => setLeaving(true)}
          />
        </div>
      </div>
      {leaving && (
        <Dialog
          title="ออกจากระบบ?"
          size="sm"
          alert={{ describedBy: leavingId }}
          onClose={() => setLeaving(false)}
        >
          <div className="flex flex-col gap-4 px-6.5 pt-3 pb-6 max-md:px-4 max-md:pb-4">
            <p id={leavingId} className="m-0 text-body-sm text-text-secondary">
              {account.name} จะถูกนำออกจากบัญชีที่บันทึกไว้บนเครื่องนี้
              เข้าใช้ครั้งต่อไปต้องใส่รหัสผ่านใหม่
            </p>
            <div className="flex justify-end gap-2.5 max-md:[&>*]:flex-1">
              <Button
                tone="danger"
                data-autofocus
                onClick={() => setLeaving(false)}
              >
                ยกเลิก
              </Button>
              <Button
                tone="success"
                variant="primary"
                onClick={async () => {
                  await signOut();
                  router.replace("/");
                }}
              >
                ยืนยัน
              </Button>
            </div>
          </div>
        </Dialog>
      )}
    </header>
  );
}
