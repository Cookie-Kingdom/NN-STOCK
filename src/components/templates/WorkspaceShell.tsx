"use client";

import type { ReactNode } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/atoms/Button";
import { LoadingPanel } from "@/components/molecules/LoadingState";
import { PageHeading } from "@/components/molecules/PageHeading";
import { DatabaseErrorToast } from "@/components/molecules/Toast";
import { AppSidebar } from "@/components/organisms/workspace/AppSidebar";
import { AppTopbar } from "@/components/organisms/workspace/AppTopbar";
import { Composer } from "@/components/organisms/workspace/Composer";
import { WorkspaceToast } from "@/components/organisms/workspace/WorkspaceToast";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { descriptionFor, pages } from "@/lib/nav";
import { kindsForPage, type NoteKind, titles } from "@/lib/store";

/** The layout of every signed-in page (the Phase 2 mockup): the menu (bottom tabs below lg)
 *  beside one column holding the top bar, the page's head with a button per note kind of the
 *  page, and the page (`children`). The composer opens as a dialog over it; toasts float at the bottom
 *  of the screen. */
export function WorkspaceShell({
  ws,
  children,
}: {
  ws: Workspace;
  children: ReactNode;
}) {
  const page = pages[ws.tab];
  // Accounting: income and expense on its 「บัญชี」 section, none on the rest.
  const kinds: NoteKind[] =
    ws.tab !== "accounting" || ws.accountingSection === "book"
      ? kindsForPage(ws.account, ws.tab)
      : [];
  return (
    <div className="grid min-h-dvh grid-cols-[264px_minmax(0,1fr)] items-start bg-bg text-body text-text-primary tabular-nums max-lg:block">
      <AppSidebar ws={ws} />
      <div className="flex min-w-0 flex-col">
        <AppTopbar ws={ws} />
        <main className="mx-auto flex w-full min-w-0 flex-col gap-6 px-8 pt-7 pb-16 max-lg:gap-4 max-lg:px-4 max-lg:pt-5 max-lg:pb-24">
          <PageHeading
            title={page.label}
            description={descriptionFor(ws.account, ws.tab)}
            action={
              // Lots and the Owner's Inventory draw their own jot buttons on the page;
              // Overview, Daily Log and Settings have none.
              ws.tab !== "lots" &&
              !(ws.tab === "stock" && ws.account.role !== "branch") &&
              kinds.length > 0 && (
                <div
                  role="group"
                  aria-label="จดบันทึก"
                  className="flex flex-wrap gap-2"
                >
                  {kinds.map((kind) => (
                    <Button
                      key={kind}
                      icon={<Plus />}
                      variant="primary"
                      // Not while the seed stands in for the server payload: a form would read it.
                      disabled={!ws.loaded}
                      // `jot` presets the project of Finance's and Paragon Finance's forms.
                      onClick={() => ws.jot({ kind })}
                    >
                      {/* A button is an action: the ledger forms' titles are only nouns. */}
                      {kind === "income" || kind === "expense"
                        ? `บันทึก${titles[kind]}`
                        : titles[kind]}
                    </Button>
                  ))}
                </div>
              )
            }
          />
          {/* Server payload still loading: the page would show seed data, so show its shape instead. */}
          {!ws.loaded ? (
            <LoadingPanel />
          ) : (
            <div key={ws.tab} className="animate-fade-in">
              {children}
            </div>
          )}
          {/* A modal dialog over the page: it takes no room in the column. */}
          <Composer ws={ws} />
          {/* Above the bottom tabs on a phone. The composer shows its own over its dialog. */}
          <WorkspaceToast
            ws={ws}
            className="fixed inset-x-4 bottom-6 z-30 max-lg:bottom-[calc(4.5rem+env(safe-area-inset-bottom))]"
          >
            <DatabaseErrorToast className="my-0 shadow-lg" />
          </WorkspaceToast>
        </main>
      </div>
    </div>
  );
}
