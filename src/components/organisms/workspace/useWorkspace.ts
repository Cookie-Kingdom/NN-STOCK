"use client";

import { usePathname, useRouter } from "next/navigation";
import { startTransition, useMemo, useOptimistic, useState } from "react";
import type { Account } from "@/lib/accounts";
import { today as bangkokToday } from "@/lib/format";
import {
  navFor,
  pagePath,
  paragonProject,
  sectionAt,
  sectionPath,
  tabAt,
  type Tab,
} from "@/lib/nav";
import { useDatabase, useDatabaseLoaded } from "@/lib/persistence";
import {
  shopProject,
  todos,
  type Entry,
  type NoteKind,
  type Todo,
  type Values,
} from "@/lib/store";

/** What the composer opens on: a `kind` is that kind's form,
 *  started from the lot, date and values given; an `editId` is the edit of that entry. */
export type Draft = {
  kind?: NoteKind;
  lotId?: string;
  date?: string;
  values?: Values;
  editId?: string;
  /** The edit opens locked: every field read only until 「แก้ไข」 unlocks it (a PO is never
   *  unlocked here, it offers 「เปิด PO」). */
  locked?: boolean;
  /** The Owner jots this branch kind for the branch named (T12): the note is the branch's,
   *  stamped `actor: "owner"`. Goes with the draft, never into the next form. */
  asBranch?: string;
  /** A locked view of no note (a payment shown as the expense form): the note its 「ลบ」
   *  deletes. */
  deleteId?: string;
};

type ToastState = {
  /** Counts up with every toast, so the same message twice is shown twice. */
  id: number;
  message: string;
  tone?: "danger" | "info";
  undo?: () => void;
};

/** A page's section (Accounting's, Inventory's): in the workspace, not in the page, because
 *  the shell's buttons follow Accounting's. Each has its own address, so Back steps through
 *  the sections; optimistic like the page. */
function useSection(
  account: Account,
  pathname: string,
  of: Tab,
  first: string,
) {
  const router = useRouter();
  const [section, show] = useOptimistic(
    sectionAt(account, of, pathname) ?? first,
  );
  const set = (next: string) =>
    startTransition(() => {
      show(next);
      router.push(sectionPath(account, of, next));
    });
  return [section, set] as const;
}

/** State every page of the workspace shares: the signed-in account, the database, the page
 *  in view, the composer's draft and the toast. */
export function useWorkspace(account: Account) {
  const db = useDatabase();
  const loaded = useDatabaseLoaded();
  const router = useRouter();
  const today = bangkokToday();
  // The page is the one at the URL: /owner/nn-x-lm/finance → "finance". One the account does not
  // have (a branch on Overview) is its home page instead.
  const pathname = usePathname();
  const page = tabAt(account, pathname) ?? account.homeTab;
  /* The URL stays the source of truth, but the menu and the page switch on the click's own
   * frame instead of waiting for the route payload. The optimistic value reverts when the
   * transition settles, by which time the segment matches. */
  const [tab, showTab] = useOptimistic(page);
  const [draft, setDraft] = useState<(Draft & { seq: number }) | null>(null);
  const [toast, show] = useState<ToastState>({ id: 0, message: "" });
  const [deleting, setDeleting] = useState<Entry | null>(null);
  // The PO the Lots page opens on when another page links to it (`showLot`).
  const [focusLot, setFocusLot] = useState("");
  const [accountingSection, setAccountingSection] = useSection(
    account,
    pathname,
    "accounting",
    "book",
  );
  const [stockSection, setStockSection] = useSection(
    account,
    pathname,
    "stock",
    "overview",
  );
  const say = (next: Omit<ToastState, "id">) =>
    show((last) => ({ ...next, id: last.id + 1 }));
  /** Opens the composer on `preset.kind`'s form (or `preset.editId`'s edit). Each call
   *  is a fresh form (`seq`). */
  const jot = (preset: Draft) =>
    setDraft((last) => ({
      ...preset,
      // Paragon Finance is that project's money; Finance's income is the shop project's.
      values:
        tab === "paragonFinance" &&
        (preset.kind === "expense" || preset.kind === "income")
          ? { purpose: "project", project: paragonProject, ...preset.values }
          : tab === "finance" && preset.kind === "income"
            ? { purpose: "project", project: shopProject, ...preset.values }
            : preset.values,
      seq: (last?.seq ?? 0) + 1,
    }));
  const setTab = (next: Tab) => {
    // A form and a toast belong to the page they were opened on.
    setDraft(null);
    say({ message: "" });
    setFocusLot("");
    startTransition(() => {
      showTab(next);
      router.push(pagePath(account, next));
    });
  };
  // Not while the seed stands in for the server payload: it would list a week of days.
  const list = useMemo(
    () => (loaded ? todos(db, account, today) : []),
    [db, account, today, loaded],
  );

  return {
    account,
    db,
    loaded,
    /** `YYYY-MM-DD`, Bangkok: what every derived function takes as `today`. */
    today,
    tab,
    setTab,
    focusLot,
    /** The section Accounting shows: book, payables, pl or assets. */
    accountingSection,
    setAccountingSection,
    /** The section Inventory shows: overview or history. */
    stockSection,
    setStockSection,
    /** Goes to the Lots page with the PO (or Lot) `lotId` picked. */
    showLot: (lotId: string) => {
      setTab("lots");
      setFocusLot(lotId);
    },
    toast,
    /** The green toast of a save; `undo` adds the 「เลิกทำ」 button. "" closes it. */
    setToast: (message: string, undo?: () => void) => say({ message, undo }),
    /** The red toast of a change that was refused. */
    fail: (message: string) => say({ message, tone: "danger" }),
    /** The blue toast of a piece of information. */
    inform: (message: string) => say({ message, tone: "info" }),
    draft,
    jot,
    /** Opens the composer on the edit of one entry. */
    edit: (editId: string) => jot({ editId }),
    /** Opens the composer on one entry, locked: its details, 「แก้ไข」 unlocks the fields. */
    view: (editId: string) => jot({ editId, locked: true }),
    closeDraft: () => setDraft(null),
    /** The note a 「ลบ」 is asking about: the composer shows its confirm. `null` closes it. */
    deleting,
    setDeleting,
    /** Everything yellow for this account: the bell lists it. */
    todos: list,
    /** What selecting a todo does: the form it names, the edit of its entry, or the Stock or Inventory page. */
    openTodo: (todo: Todo) => {
      // A branch's Inventory left its menu in Phase 2: its sheet's line opens nothing.
      if (todo.page) {
        if (navFor(account).includes(todo.page)) setTab(todo.page);
      } else if (todo.editId) jot({ editId: todo.editId });
      else
        jot({
          kind: todo.kind,
          lotId: todo.lotId,
          date: todo.date,
          values: todo.category
            ? { category: todo.category }
            : todo.dispatchId
              ? { dispatchId: todo.dispatchId }
              : todo.transferId
                ? { transferId: todo.transferId }
                : undefined,
        });
    },
  };
}

export type Workspace = ReturnType<typeof useWorkspace>;
