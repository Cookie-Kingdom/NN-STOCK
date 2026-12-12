"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, Menu, Store } from "lucide-react";
import { AppBrand } from "@/components/organisms/workspace/AppHeader";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { barFor, navFor, pagePath, pages, type Tab } from "@/lib/nav";
import { cn } from "@/lib/utils";

/** The account's pages cut into runs: a project's pages together, the shop-wide ones together
 *  by their heading (`section`). */
function sections(ids: Tab[]) {
  const runs: { group?: string; section?: string; ids: Tab[] }[] = [];
  for (const id of ids) {
    const { group, section } = pages[id];
    const last = runs.at(-1);
    if (last && last.group === group && last.section === section)
      last.ids.push(id);
    else runs.push({ group, section, ids: [id] });
  }
  return runs;
}

/** A page's row in the sidebar and in the phone's menu; `tabClass` turns it into a bottom tab
 *  below lg (phones and iPad portrait). */
const rowClass =
  "flex min-h-10 cursor-pointer items-center gap-3 rounded-md px-3 text-left text-label -outline-offset-2 transition-colors duration-(--motion-fast) ease-(--ease-standard) max-lg:min-h-11";
const tabClass =
  "max-lg:min-h-14 max-lg:min-w-11 max-lg:flex-col max-lg:justify-center max-lg:gap-0.5 max-lg:rounded-none max-lg:px-0.5 max-lg:text-caption max-lg:font-medium";
const idleClass = "text-text-secondary hover:bg-bg hover:text-text-primary";
const openTabClass =
  "max-lg:bg-transparent max-lg:text-accent max-lg:shadow-[inset_0_3px_0_var(--color-accent)]";
/** A heading over a run of pages (วันนี้, ของและการผลิต, เงิน, ตั้งค่า, ยอดขาย; the client handoff P2). */
const sectionLabel = (text: string) => (
  <p
    aria-hidden
    className="m-0 px-3 pt-4 pb-1.5 text-caption text-text-secondary"
  >
    {text}
  </p>
);

/** The workspace's menu (the Phase 2 mockup). From lg up a 264px column: the brand, the shop-wide
 *  pages under their headings, then "ยอดขาย" and each project as a header that folds and unfolds its pages
 *  (indented behind a guide line). Only the project of the open page starts unfolded, the way
 *  the mockup opens one project at a time; a folded project that holds the open page still
 *  says so in the accent. The bell, the theme and the account live in the top bar
 *  (`AppTopbar`). Below lg the pages become tabs fixed to the bottom of the screen: all of
 *  them for a branch, four for an account with more than five (`barFor`), beside a fifth
 *  button, "เมนู". That one opens a sheet over the page, above the bar, listing every page
 *  the way the sidebar does, in two columns (three on a tablet). The sheet is a native
 *  `popover`, as the bell's panel is: the browser owns Escape, a tap outside and a second
 *  press on "เมนู". */
export function AppSidebar({ ws }: { ws: Workspace }) {
  const { account, tab, setTab } = ws;
  const router = useRouter();
  const all = navFor(account);
  const bar = barFor(account);
  const hasMenu = bar.length < all.length;
  const runs = sections(all);
  const [closed, setClosed] = useState<string[]>(() =>
    runs.flatMap((run) =>
      run.group && run.group !== pages[tab].group ? [run.group] : [],
    ),
  );
  const menuId = useId();
  const menu = useRef<HTMLDivElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  /* The pages are buttons, not <Link>s, so nothing prefetches them on its own. Every page
   * route is static and renders nothing, so warming all of them up front is cheap and keeps
   * the URL from lagging behind the pressed page. */
  useEffect(() => {
    for (const id of navFor(account)) router.prefetch(pagePath(account, id));
  }, [account, router]);
  const firstGroup = runs.findIndex((run) => run.group);

  return (
    <aside className="sticky top-0 z-20 flex h-dvh flex-col border-r border-border bg-surface max-lg:contents">
      <div className="flex h-15 flex-none items-center border-b border-border px-5 max-lg:hidden">
        <AppBrand compact />
      </div>
      <nav
        aria-label="หน้า"
        className="flex flex-col gap-0.5 overflow-y-auto px-3 py-4 max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-20 max-lg:flex-row max-lg:gap-0 max-lg:overflow-visible max-lg:border-t max-lg:border-border max-lg:bg-surface max-lg:p-0 max-lg:pb-[env(safe-area-inset-bottom)] lg:scroll-area"
      >
        {runs.map(({ group, section, ids: own }, i) => {
          const pageButton = (id: Tab) => {
            const page = pages[id];
            const selected = tab === id;
            return (
              <button
                type="button"
                key={id}
                aria-current={selected ? "page" : undefined}
                onClick={() => setTab(id)}
                className={cn(
                  rowClass,
                  tabClass,
                  /* five share the bar by the length of their names, so the longest fits 320px */
                  hasMenu ? "max-lg:flex-auto" : "max-lg:flex-1",
                  !bar.includes(id) && "max-lg:hidden",
                  selected
                    ? cn("bg-accent text-accent-fg", openTabClass)
                    : idleClass,
                )}
              >
                <page.icon size={18} aria-hidden className="flex-none" />
                <span className="min-w-0 truncate max-lg:max-w-full">
                  {page.label}
                </span>
              </button>
            );
          };
          if (!group)
            return [
              section && (
                <div key={`section-${section}`} className="max-lg:hidden">
                  {sectionLabel(section)}
                </div>
              ),
              ...own.map(pageButton),
            ];
          const folded = closed.includes(group);
          return [
            i === firstGroup && (
              <div key="projects" className="max-lg:hidden">
                {sectionLabel("ยอดขาย")}
              </div>
            ),
            <button
              type="button"
              key={`group-${group}`}
              aria-expanded={!folded}
              onClick={() =>
                setClosed((c) =>
                  folded ? c.filter((g) => g !== group) : [...c, group],
                )
              }
              className={cn(
                rowClass,
                "hover:bg-bg hover:text-text-primary max-lg:hidden",
                own.includes(tab)
                  ? "font-semibold text-text-primary"
                  : "text-text-secondary",
                folded && own.includes(tab) && "text-accent",
              )}
            >
              <Store size={18} aria-hidden className="flex-none" />
              <span className="min-w-0 flex-1 truncate">{group}</span>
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
              key={`pages-${group}`}
              className={cn(
                "max-lg:contents lg:grid lg:transition-[grid-template-rows] lg:duration-(--motion-base) lg:ease-(--ease-standard)",
                folded ? "lg:grid-rows-[0fr]" : "lg:grid-rows-[1fr]",
              )}
            >
              <div
                className={cn(
                  "max-lg:contents lg:ml-5.25 lg:flex lg:min-h-0 lg:flex-col lg:gap-0.5 lg:overflow-hidden lg:border-l lg:border-border lg:pl-2 lg:transition-[visibility] lg:duration-(--motion-base)",
                  folded && "lg:invisible",
                )}
              >
                {own.map(pageButton)}
              </div>
            </div>,
          ];
        })}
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
          className="inset-x-0 top-auto bottom-[calc(3.5rem+1px+env(safe-area-inset-bottom))] m-0 max-h-[calc(100dvh-4.5rem-env(safe-area-inset-bottom))] w-auto max-w-none translate-y-2 scroll-area overflow-y-auto overscroll-contain rounded-t-lg border-t border-border bg-surface p-3 text-text-primary opacity-0 transition-[opacity,translate,display,overlay] transition-discrete duration-(--motion-fast) ease-(--ease-exit) backdrop:bottom-[calc(3.5rem+1px+env(safe-area-inset-bottom))] backdrop:bg-text-primary/55 open:translate-y-0 open:opacity-100 open:duration-(--motion-base) open:ease-(--ease-enter) open:backdrop:animate-fade-in lg:hidden dark:backdrop:bg-black/65 starting:open:translate-y-2 starting:open:opacity-0"
        >
          <div className="flex flex-col gap-0.5">
            {runs.map(({ group, section, ids: own }, i) => {
              const pageRow = (id: Tab) => {
                const page = pages[id];
                const selected = tab === id;
                return (
                  <button
                    type="button"
                    key={id}
                    aria-current={selected ? "page" : undefined}
                    onClick={() => {
                      setTab(id);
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
              if (!group)
                return (
                  <div key={`top-${own[0]}`}>
                    {section && sectionLabel(section)}
                    <div className="grid grid-cols-2 gap-0.5 md:grid-cols-3">
                      {own.map(pageRow)}
                    </div>
                  </div>
                );
              return (
                <div key={group} role="group" aria-label={group}>
                  {i === firstGroup && sectionLabel("ยอดขาย")}
                  <p
                    aria-hidden
                    className="m-0 flex min-h-9 items-center gap-3 px-3 text-label text-text-secondary"
                  >
                    <Store size={18} className="flex-none" />
                    {group}
                  </p>
                  <div className="ml-5.25 grid grid-cols-2 gap-0.5 border-l border-border pl-2 md:grid-cols-3">
                    {own.map(pageRow)}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </aside>
  );
}
