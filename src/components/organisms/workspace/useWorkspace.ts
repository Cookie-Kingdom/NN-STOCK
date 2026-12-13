"use client";

import { usePathname, useRouter } from "next/navigation";
import { startTransition, useMemo, useOptimistic, useState } from "react";
import type { Account } from "@/lib/accounts";
import { today as bangkokToday } from "@/lib/format";
import {
  navFor,
  pagePath,
  projectTabs,
  sectionAt,
  sectionPath,
  tabAt,
  type Tab,
} from "@/lib/nav";
import { useDatabase, useDatabaseLoaded } from "@/lib/persistence";
import {
  pointOf,
  projectOfPoint,
  projects,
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
export function useWorkspace(signedIn: Account) {
  const db = useDatabase();
  // A booth account is named by its point id until its profile is read (accountById): name it
  // by its point instead, as the project list says.
  const boothName =
    signedIn.name === `จุดขาย ${signedIn.branch}`
      ? pointOf(db.config, signedIn.branch ?? "")?.name
      : undefined;
  const account = useMemo(
    () => (boothName ? { ...signedIn, name: boothName } : signedIn),
    [signedIn, boothName],
  );
  const loaded = useDatabaseLoaded();
  const router = useRouter();
  const today = bangkokToday();
  // The page is the one at the URL: /owner/delivery/finance → "finance" of the project whose
  // slug is "delivery". One the account does not have (a branch on Overview) is its home page
  // instead.
  const pathname = usePathname();
  const at = tabAt(account, pathname);
  /* The URL stays the source of truth, but the menu and the page switch on the click's own
   * frame instead of waiting for the route payload. The optimistic value reverts when the
   * transition settles, by which time the segment matches. */
  const [{ tab, slug }, showTab] = useOptimistic({
    tab: at?.tab ?? account.homeTab,
    slug: at?.project ?? "",
  });
  const all = projects(db.config);
  /** A branch's own project: the one its point is in. */
  const home = account.branch
    ? projectOfPoint(db.config, account.branch)
    : undefined;
  // A project's page: the project at its slug (a branch: only its own). None: a shop-wide
  // page, or an address no project holds (the workspace says so).
  const project = !slug
    ? undefined
    : account.role === "branch"
      ? home?.slug === slug
        ? home
        : undefined
      : all.find((p) => p.slug === slug);
  // The point the top bar picked, kept per project; "" is every point of the project.
  const [picked, pick] = useState({ project: "", point: "" });
  const point =
    account.role === "branch"
      ? (account.branch ?? "")
      : project && picked.project === project.id
        ? picked.point
        : "";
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
  const [menuSection, setMenuSection] = useSection(
    account,
    pathname,
    "menu",
    "list",
  );
  const say = (next: Omit<ToastState, "id">) =>
    show((last) => ({ ...next, id: last.id + 1 }));
  /** Opens the composer on `preset.kind`'s form (or `preset.editId`'s edit). Each call
   *  is a fresh form (`seq`). */
  const jot = (preset: Draft) =>
    setDraft((last) => ({
      ...preset,
      // A project's Finance: its income and expense are that project's money.
      values:
        tab === "finance" &&
        project &&
        (preset.kind === "expense" || preset.kind === "income")
          ? { purpose: "project", project: project.id, ...preset.values }
          : preset.values,
      seq: (last?.seq ?? 0) + 1,
    }));
  /** Opens a page; a project's page of the project with slug `to` (default: the one open, a
   *  branch's own, else the first). */
  const setTab = (next: Tab, to?: string) => {
    // A form and a toast belong to the page they were opened on.
    setDraft(null);
    say({ message: "" });
    setFocusLot("");
    const target = projectTabs(account).includes(next)
      ? (to ?? project?.slug ?? home?.slug ?? all.find((p) => !p.removed)?.slug)
      : "";
    startTransition(() => {
      showTab({ tab: next, slug: target ?? "" });
      router.push(pagePath(account, next, target || undefined));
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
    /** The project whose page is open; undefined on a shop-wide page or an unknown slug. */
    project,
    /** The slug in the address of a project's page ("" on a shop-wide page). */
    projectSlug: slug,
    /** The point of sale the page is narrowed to: a branch's own; the Owner's pick in the top
     *  bar ("" = every point of the project). */
    point,
    /** The Owner picks a point of the open project ("" = all). */
    setPoint: (next: string) => {
      if (project) pick({ project: project.id, point: next });
    },
    /** The point narrowed to, as stored (`pointOf`). */
    pointRow: point ? pointOf(db.config, point) : undefined,
    focusLot,
    /** The section Accounting shows: book, payables, pl or assets. */
    accountingSection,
    setAccountingSection,
    /** The section Inventory shows: overview, orders or history. */
    stockSection,
    setStockSection,
    /** The section Menu & Recipe shows: list or compare. */
    menuSection,
    setMenuSection,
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
        if ([...navFor(account), ...projectTabs(account)].includes(todo.page))
          setTab(todo.page);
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
