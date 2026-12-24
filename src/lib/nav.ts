import {
  Beef,
  BookText,
  ChartColumn,
  ClipboardList,
  Factory,
  LayoutDashboard,
  Package,
  Receipt,
  Settings,
  SlidersHorizontal,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import type { Account } from "./accounts";
import { reservedSlugs } from "./store/model";
import { shopProject } from "./store/ledger";

export type Tab =
  | "overview"
  | "projectOverview"
  | "log"
  | "lots"
  | "meatStock"
  | "stock"
  | "sales"
  | "finance"
  | "projectFinance"
  | "projectMeatStock"
  | "projectStock"
  | "projectConfig"
  | "accounting"
  | "projectSettings"
  | "settings";

/** Every page: its name (English, V2-ACC-09), its icon and, for a page of a project, `group`:
 *  Nerdnuea x Delivery's slug, "project" for a page of any other project, "every" for one of
 *  every project. One with no `group` is the company's (but a branch's: `groupOf`). `short` is
 *  the name in a phone's bottom bar, where the whole one does not fit. */
export const pages: Record<
  Tab,
  { label: string; short?: string; icon: LucideIcon; group?: string }
> = {
  overview: {
    label: "Overview",
    icon: LayoutDashboard,
  },
  // The same name as the company's, under every project's heading: /owner/<slug>/overview. A
  // phone's bar holds the company's only; this one is in its menu, under the heading.
  projectOverview: {
    label: "Overview",
    icon: ChartColumn,
    group: "every",
  },
  log: {
    label: "Daily Log",
    icon: ClipboardList,
  },
  lots: {
    label: "Lots & Documents",
    short: "Lots & Docs",
    icon: Factory,
  },
  // The key `stock` is the Inventory page below.
  meatStock: {
    label: "Stock",
    icon: Beef,
  },
  stock: {
    label: "Inventory",
    icon: Package,
  },
  // A project's own Stock and Inventory: /owner/<slug>/stock, Nerdnuea x Delivery's too.
  projectMeatStock: {
    label: "Stock",
    icon: Beef,
    group: "every",
  },
  projectStock: {
    label: "Inventory",
    icon: Package,
    group: "every",
  },
  // A branch's only: where it jots its sale and its gift boxes, and reads them back.
  sales: {
    label: "Sales",
    icon: Receipt,
  },
  finance: {
    label: "Finance",
    icon: Wallet,
    group: shopProject,
  },
  // The Finance of a project other than Nerdnuea x Delivery: /owner/<slug>/finance.
  projectFinance: {
    label: "Finance",
    icon: Wallet,
    group: "project",
  },
  // The Settings of a project other than Nerdnuea x Delivery, the Owner's: /owner/<slug>/settings.
  projectConfig: {
    label: "Settings",
    icon: SlidersHorizontal,
    group: "project",
  },
  // The same name as the shop's, as the Overview is: /owner/nn-x-delivery/settings.
  projectSettings: {
    label: "Settings",
    icon: SlidersHorizontal,
    group: shopProject,
  },
  // Shop-wide, outside the section: every purchase, of the project or not.
  accounting: {
    label: "Accounting",
    icon: BookText,
  },
  settings: {
    label: "Settings",
    icon: Settings,
  },
};

/** Whether `tab` takes the slug of its project (`pagePath`, `setTab`). */
export const takesProject = (tab: Tab) =>
  pages[tab].group === "project" || pages[tab].group === "every";

/** The `group` of a page of an account: a branch's pages are all Nerdnuea x Delivery's. */
export const groupOf = (account: Pick<Account, "path">, tab: Tab) =>
  account.path === "/branch" ? shopProject : pages[tab].group;

/** The pages an account has, in menu order: the company's, then a project's (the sidebar draws
 *  them once per project). The Owner's central Settings comes last of the company's. A Manager
 *  has no Overview (it reads the sales) and Settings of Nerdnuea x Delivery only. A branch has
 *  four, Sales first (it is a branch's only, and what a branch jots most). */
export const navFor = (account: Pick<Account, "role">): Tab[] =>
  account.role === "branch"
    ? ["sales", "meatStock", "stock", "log"]
    : account.role === "manager"
      ? [
          "accounting",
          "lots",
          "meatStock",
          "stock",
          "log",
          "finance",
          "projectFinance",
          "projectMeatStock",
          "projectStock",
          "projectSettings",
        ]
      : [
          "overview",
          "lots",
          "meatStock",
          "stock",
          "log",
          "accounting",
          "settings",
          "projectOverview",
          "finance",
          "projectFinance",
          "projectMeatStock",
          "projectStock",
          "projectSettings",
          "projectConfig",
        ];

/** The pages of project `slug` in the menu, in its order. */
export const projectNav = (
  account: Pick<Account, "path" | "role">,
  slug: string,
): Tab[] =>
  navFor(account).filter((tab) =>
    [slug === shopProject ? shopProject : "project", "every"].includes(
      groupOf(account, tab) ?? "",
    ),
  );

/** The pages in a phone's bottom bar. An account with five pages or fewer: all of them, as
 *  tabs. With more: these four, beside a fifth button, "เมนู", that lists every page. */
export const barFor = (account: Pick<Account, "role">): Tab[] => {
  const all = navFor(account);
  return all.length <= 5
    ? all
    : account.role === "manager"
      ? ["accounting", "lots", "meatStock", "stock"]
      : ["overview", "lots", "meatStock", "stock"];
};

/** A page's address under an account's route: the menu name in lowercase with dashes, behind
 *  its project's slug when it is a project's page (`/owner/lots-documents`,
 *  `/branch/nn-x-delivery/stock`, `/owner/nn-x-prg/finance` for `projectFinance` of `project`). */
export const pagePath = (
  account: Pick<Account, "path">,
  tab: Tab,
  project = "",
) => {
  const slug = takesProject(tab) ? project : (groupOf(account, tab) ?? "");
  return `${account.path}${slug ? `/${slug}` : ""}/${pages[tab].label.toLowerCase().replace(/[^a-z]+/g, "-")}`;
};

/** The project slug of an address: the segment after the route (`/owner/<slug>/finance`). */
export const projectAt = (pathname: string) => pathname.split("/")[2] ?? "";

/** The page of the account at `pathname`, if it is one of its pages. A page that takes a
 *  project (`takesProject`) is of any slug but a reserved one, and one of the other projects
 *  never Nerdnuea x Delivery's: whether there is such a project is the workspace's to say
 *  (`config.projects`). */
export const tabAt = (
  account: Pick<Account, "path" | "role">,
  pathname: string,
) => {
  const project = projectAt(pathname);
  return navFor(account).find(
    (tab) =>
      pagePath(account, tab, project) === pathname &&
      (!takesProject(tab) ||
        (!reservedSlugs.includes(project) &&
          projectNav(account, project).includes(tab))),
  );
};
