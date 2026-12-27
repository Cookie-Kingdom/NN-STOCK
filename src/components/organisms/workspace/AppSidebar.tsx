"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import {
  ArrowLeftRight,
  ChevronDown,
  LogOut,
  Menu,
  Plus,
  Store,
} from "lucide-react";
import { Button } from "@/components/atoms/Button";
import { IconButton } from "@/components/atoms/IconButton";
import { Dialog } from "@/components/molecules/Dialog";
import { SavedAccounts } from "@/components/molecules/SavedAccounts";
import { ThemeToggle } from "@/components/molecules/ThemeToggle";
import { AppBrand } from "@/components/organisms/workspace/AppHeader";
import { NotificationPopover } from "@/components/organisms/workspace/NotificationPopover";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { CreateProjectDialog } from "@/components/organisms/workspace/CreateProjectDialog";
import {
  barFor,
  navFor,
  pagePath,
  pages,
  groupOf,
  projectNav,
  takesProject,
  type Tab,
} from "@/lib/nav";
import { signOut } from "@/lib/session";
import { live, projectName, projects, shopProject } from "@/lib/store";
import { cn } from "@/lib/utils";

/** A page's row in the sidebar and in the phone's menu; `tabClass` turns it into a bottom tab
 *  below lg (phones and iPad portrait). */
const rowClass =
  "flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-3 text-left text-label -outline-offset-2 transition-colors duration-(--motion-fast) ease-(--ease-standard)";
const tabClass =
  "max-lg:min-h-14 max-lg:min-w-11 max-lg:flex-col max-lg:justify-center max-lg:gap-0.5 max-lg:rounded-none max-lg:px-0.5 max-lg:text-caption max-lg:font-medium";
/** The heads of the projects: 「โปรเจกต์」 over them all, and each one's name on a band, as a
 *  table's head is. */
const projectsClass = "m-0 px-3 pb-1.5 text-body font-semibold";
const projectClass = "bg-surface-head font-semibold text-text-primary";
const idleClass = "text-text-secondary hover:bg-bg hover:text-text-primary";
const openTabClass =
  "max-lg:bg-transparent max-lg:text-accent max-lg:shadow-[inset_0_3px_0_var(--color-accent)]";

/** The workspace's frame. From lg up a 256px column: brand, the account's pages (the company's on
 *  top, then under 「โปรเจกต์」 each live project as a page-sized header that expands and collapses,
 *  its pages (`projectNav`) indented behind a guide line; the Owner's last row,
 *  「สร้างโปรเจกต์」, opens `CreateProjectDialog`), which scroll under the brand, and a 64px bar
 *  over the page (`WorkspaceShell` leaves its room) with, at the right, the bell, the theme
 *  switch, the account, "สลับบัญชี" and sign-out. "สลับบัญชี" opens the accounts saved on
 *  this device (`SavedAccounts`) and "เพิ่มบัญชี", in a panel hung on the button the way the
 *  bell's is. Sign-out asks first (a confirm): it sits beside "สลับบัญชี", and a slip there
 *  would take the account off this device's saved list. Below lg it is a top bar (brand, bell,
 *  theme, สลับบัญชี, sign-out) and the pages become tabs fixed to the bottom of the screen: all of them
 *  for a branch, four for an account with more than five (`barFor`), beside a fifth button,
 *  "เมนู". That one opens a sheet over the page, above the bar, listing every page the way
 *  the sidebar does (「สร้างโปรเจกต์」 too): a project's heading as a label, its pages in two columns behind the
 *  guide line. The sheet is a native `popover`, as the bell's panel is: the browser owns
 *  Escape, a tap outside and a second press on "เมนู". */
export function AppSidebar({ ws }: { ws: Workspace }) {
  const { account, tab, setTab } = ws;
  const router = useRouter();
  const [closed, setClosed] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);
  const all = navFor(account);
  const bar = barFor(account);
  const hasMenu = bar.length < all.length;
  // The company's pages on top, then each project's: Nerdnuea x Delivery's first.
  const top = all.filter((id) => !groupOf(account, id));
  const groups = [
    { slug: shopProject, name: projectName(ws.db.config, shopProject) },
    // Not a deleted one (`removed`): it is restored from the shop's Settings.
    ...live(projects(ws.db.config)).filter((p) => p.slug !== shopProject),
  ]
    .map(({ slug, name }) => ({
      slug,
      name,
      items: projectNav(account, slug).map((id) => ({
        id,
        project: takesProject(id) ? slug : "",
      })),
    }))
    .filter((group) => group.items.length > 0);
  const creates = account.role === "owner";
  const slugs = groups.map((group) => group.slug).join("/");
  /** Page `id` (of `project`, for one that takes it) is the one open. */
  const isOpen = (id: Tab, project = "") =>
    tab === id && (!takesProject(id) || ws.project === project);
  const menuId = useId();
  const menu = useRef<HTMLDivElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const accountsId = useId();
  const accounts = useRef<HTMLElement>(null);
  // Two branch accounts share this route: the sidebar stays mounted through a switch.
  useEffect(() => accounts.current?.hidePopover?.(), [account.id]);
  const [leaving, setLeaving] = useState(false);
  const leavingId = useId();
  /* The pages are buttons, not <Link>s, so nothing prefetches them on its own. Every page
   * route renders nothing, so warming all of them up front is cheap and keeps the URL from
   * lagging behind the pressed page. */
  useEffect(() => {
    for (const id of navFor(account))
      if (!groupOf(account, id)) router.prefetch(pagePath(account, id));
    for (const slug of slugs.split("/"))
      for (const id of projectNav(account, slug))
        router.prefetch(pagePath(account, id, slug));
  }, [account, router, slugs]);

  const pageButton = (id: Tab, project = "") => {
    const page = pages[id];
    const selected = isOpen(id, project);
    return (
      <button
        type="button"
        key={`${id}/${project}`}
        aria-current={selected ? "page" : undefined}
        onClick={() => setTab(id, project)}
        className={cn(
          rowClass,
          tabClass,
          /* five share the bar by the length of their names, so the longest fits 320px */
          hasMenu ? "max-lg:flex-auto" : "max-lg:flex-1",
          !bar.includes(id) && "max-lg:hidden",
          selected ? cn("bg-accent text-accent-fg", openTabClass) : idleClass,
        )}
      >
        <page.icon size={18} aria-hidden />
        {page.short ? (
          <>
            <span className="max-lg:hidden">{page.label}</span>
            <span className="lg:hidden">{page.short}</span>
          </>
        ) : (
          page.label
        )}
      </button>
    );
  };
  const pageRow = (id: Tab, project = "") => {
    const page = pages[id];
    const selected = isOpen(id, project);
    return (
      <button
        type="button"
        key={`${id}/${project}`}
        aria-current={selected ? "page" : undefined}
        onClick={() => {
          setTab(id, project);
          menu.current?.hidePopover();
        }}
        className={cn(
          rowClass,
          "min-w-0",
          selected ? "bg-accent text-accent-fg" : idleClass,
        )}
      >
        <page.icon size={18} aria-hidden className="flex-none" />
        <span className="min-w-0 truncate">{page.label}</span>
      </button>
    );
  };

  return (
    <aside className="sticky top-0 z-10 flex h-dvh flex-col border-r border-border bg-surface max-lg:h-auto max-lg:flex-row max-lg:items-center max-lg:gap-1 max-lg:border-r-0 max-lg:border-b max-lg:px-4 max-lg:py-2 lg:z-20 max-lg:[@media(max-height:500px)]:static">
      <div className="max-lg:mr-auto max-lg:min-w-0 lg:flex lg:h-16 lg:flex-none lg:items-center lg:border-b lg:border-border lg:px-5">
        <AppBrand
          compact
          caption={
            <small className="block truncate text-caption text-text-secondary lg:hidden">
              {account.name}
            </small>
          }
        />
      </div>
      <nav
        aria-label="หน้า"
        className="flex flex-col gap-0.5 max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-20 max-lg:flex-row max-lg:gap-0 max-lg:border-t max-lg:border-border max-lg:bg-surface max-lg:pb-[env(safe-area-inset-bottom)] lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:px-3 lg:py-4"
      >
        {top.map((id) => pageButton(id))}
        {groups.length > 0 && (
          <p
            key="projects"
            className={cn(
              projectsClass,
              "max-lg:hidden",
              top.length > 0 && "mt-3 border-t border-border pt-4",
            )}
          >
            โปรเจกต์
          </p>
        )}
        {groups.map(({ slug, name, items }) => {
          const folded = closed.includes(slug);
          return [
            <button
              type="button"
              key={`group-${slug}`}
              aria-expanded={!folded}
              onClick={() =>
                setClosed((c) =>
                  folded ? c.filter((g) => g !== slug) : [...c, slug],
                )
              }
              className={cn(
                rowClass,
                projectClass,
                "mt-1.5 hover:bg-surface-head/70 max-lg:hidden",
                /* a folded section still says it holds the open page */
                folded &&
                  items.some((item) => isOpen(item.id, item.project)) &&
                  "text-accent",
              )}
            >
              <Store size={18} aria-hidden className="flex-none" />
              <span className="min-w-0 flex-1 py-1 leading-snug">{name}</span>
              <ChevronDown
                size={16}
                aria-hidden
                className={cn(
                  "-ml-1 flex-none transition-transform duration-(--motion-base) ease-(--ease-standard)",
                  folded && "-rotate-90",
                )}
              />
            </button>,
            /* lg up the pages fold by easing the grid row between 1fr and 0fr; `invisible`
             * takes them out of the tab order once folded (visibility flips at the end of a
             * fold and at the start of an unfold). The inner one hangs a guide line under the
             * header's icon and indents the pages so their icons sit under the header's label.
             * Below lg both wrappers are `contents`, so the pages stay plain bottom tabs. */
            <div
              key={`pages-${slug}`}
              className={cn(
                "max-lg:contents lg:grid lg:transition-[grid-template-rows] lg:duration-(--motion-base) lg:ease-(--ease-standard)",
                folded ? "lg:grid-rows-[0fr]" : "lg:grid-rows-[1fr]",
              )}
            >
              <div
                className={cn(
                  "max-lg:contents lg:mt-1 lg:ml-5.25 lg:flex lg:min-h-0 lg:flex-col lg:gap-0.5 lg:overflow-hidden lg:border-l lg:border-border lg:pl-2 lg:transition-[visibility] lg:duration-(--motion-base)",
                  folded && "lg:invisible",
                )}
              >
                {items.map((item) => pageButton(item.id, item.project))}
              </div>
            </div>,
          ];
        })}
        {creates && (
          <button
            type="button"
            key="create"
            aria-haspopup="dialog"
            onClick={() => setCreating(true)}
            className={cn(rowClass, idleClass, "max-lg:hidden")}
          >
            <Plus size={18} aria-hidden className="flex-none" />
            สร้างโปรเจกต์
          </button>
        )}
        {hasMenu && (
          <button
            type="button"
            ref={menuButton}
            popoverTarget={menuId}
            aria-expanded={menuOpen}
            aria-controls={menuId}
            className={cn(
              rowClass,
              tabClass,
              "max-lg:flex-auto lg:hidden",
              /* the open page is not in the bar: the bar still says where you are */
              bar.includes(tab) ? idleClass : openTabClass,
            )}
          >
            <Menu size={18} aria-hidden />
            เมนู
          </button>
        )}
      </nav>
      {hasMenu && (
        /* Sits on the bar's top edge (a 56px tab, its border, the home indicator's inset) and
         * dims the page but not the bar. It rises as it fades in and leaves faster, the way
         * the bell's panel does; a phone on its side scrolls the list inside the sheet. */
        <div
          ref={menu}
          id={menuId}
          popover="auto"
          role="dialog"
          aria-label="เมนู"
          onToggle={(event) => {
            const open = event.newState === "open";
            setMenuOpen(open);
            if (open)
              menu.current
                ?.querySelector<HTMLElement>('[aria-current="page"]')
                ?.focus();
            // A browser that does not focus a pressed button has nowhere to return to.
            else if (document.activeElement === document.body)
              menuButton.current?.focus();
          }}
          className="inset-x-0 top-auto bottom-[calc(3.5rem+1px+env(safe-area-inset-bottom))] m-0 max-h-[calc(100dvh-4.5rem-env(safe-area-inset-bottom))] w-auto max-w-none translate-y-2 overflow-y-auto overscroll-contain rounded-t-lg border-t border-border bg-surface p-3 text-text-primary opacity-0 transition-[opacity,translate,display,overlay] transition-discrete duration-(--motion-fast) ease-(--ease-exit) backdrop:bottom-[calc(3.5rem+1px+env(safe-area-inset-bottom))] backdrop:bg-text-primary/55 open:translate-y-0 open:opacity-100 open:duration-(--motion-base) open:ease-(--ease-enter) open:backdrop:animate-fade-in lg:hidden dark:backdrop:bg-black/65 starting:open:translate-y-2 starting:open:opacity-0"
        >
          <div className="flex flex-col gap-0.5">
            {top.map((id) => pageRow(id))}
            {groups.length > 0 && (
              <p
                aria-hidden
                className={cn(
                  projectsClass,
                  top.length > 0 && "mt-2 border-t border-border pt-3",
                )}
              >
                โปรเจกต์
              </p>
            )}
            {groups.map(({ slug, name, items }) => (
              <div key={slug} role="group" aria-label={name} className="mb-1.5">
                <p
                  aria-hidden
                  className={cn(
                    projectClass,
                    "m-0 mb-1 flex min-h-10 items-center gap-3 rounded-md px-3 text-label",
                  )}
                >
                  <Store size={18} className="flex-none" />
                  {name}
                </p>
                <div className="ml-5.25 grid grid-cols-2 gap-0.5 border-l border-border pl-2 sm:max-w-md">
                  {items.map((item) => pageRow(item.id, item.project))}
                </div>
              </div>
            ))}
            {creates && (
              <button
                type="button"
                aria-haspopup="dialog"
                onClick={() => {
                  menu.current?.hidePopover();
                  setCreating(true);
                }}
                className={cn(rowClass, idleClass)}
              >
                <Plus size={18} aria-hidden className="flex-none" />
                สร้างโปรเจกต์
              </button>
            )}
          </div>
        </div>
      )}
      <div className="flex items-center gap-1 lg:fixed lg:top-0 lg:right-0 lg:left-64 lg:h-16 lg:justify-end lg:gap-3 lg:border-b lg:border-border lg:bg-surface lg:px-8">
        <div className="flex items-center gap-1">
          <NotificationPopover ws={ws} />
          <ThemeToggle />
        </div>
        <div className="flex items-center gap-2.5 lg:border-l lg:border-border lg:pl-4">
          <span className="grid size-8.5 flex-none place-items-center rounded-md bg-accent-subtle text-accent max-lg:hidden">
            <account.icon size={18} />
          </span>
          <span className="max-lg:hidden">
            <strong className="block text-body-sm font-semibold">
              {account.name}
            </strong>
            <small className="block text-caption text-text-secondary">
              {account.title}
            </small>
          </span>
          <div className="group flex items-center max-lg:gap-1">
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
              className="inset-auto [top:anchor(bottom)] m-0 mt-2.5 w-[min(300px,calc(100vw-32px))] origin-top-right scale-96 rounded-lg border border-border bg-surface p-2 text-text-primary opacity-0 shadow-lg transition-[opacity,scale,display,overlay] transition-discrete duration-(--motion-fast) ease-(--ease-exit) [position-anchor:--accounts] open:scale-100 open:opacity-100 open:duration-(--motion-base) open:ease-(--ease-enter) max-lg:right-4 lg:right-8 lg:mt-6 starting:open:scale-96 starting:open:opacity-0"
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
            {leaving && (
              <Dialog
                title="ออกจากระบบ?"
                size="sm"
                alert={{ describedBy: leavingId }}
                onClose={() => setLeaving(false)}
              >
                <div className="flex flex-col gap-4 px-6.5 pt-3 pb-6 max-md:px-4 max-md:pb-4">
                  <p
                    id={leavingId}
                    className="m-0 text-body-sm text-text-secondary"
                  >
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
          </div>
        </div>
      </div>
      {creating && (
        <CreateProjectDialog ws={ws} onClose={() => setCreating(false)} />
      )}
    </aside>
  );
}
