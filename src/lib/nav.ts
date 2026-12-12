import {
  Beef,
  BookText,
  Calculator,
  ChartColumn,
  ChartPie,
  ChefHat,
  ClipboardList,
  Factory,
  LayoutDashboard,
  Package,
  PiggyBank,
  Receipt,
  Settings,
  Users,
  Wallet,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import type { Account } from "./accounts";
import { LOCAL_DB } from "./local-db";
import { paragonProject, shopProject } from "./store/ledger";

export type Tab =
  // The Owner's shop-wide pages, above the projects.
  | "overview"
  | "feasibility"
  | "investment"
  | "accounting"
  | "staff"
  | "menu"
  | "costBreakdown"
  | "stock"
  | "lots"
  | "log"
  | "settings"
  // Nerdnuea x LINE MAN.
  | "projectOverview"
  | "sales"
  | "meatStock"
  | "projectLog"
  | "finance"
  // Nerdnuea x Paragon.
  | "paragonOverview"
  | "paragonSales"
  | "paragonStock"
  | "paragonLog"
  | "paragonFinance"
  // Developer only (`devTools`).
  | "maintenance";

/** The developer-only Maintenance page exists: `pnpm dev` on local SQLite, never in a
 *  production build (local or Vercel). Delete it with the page when development ends. */
export const devTools = LOCAL_DB && process.env.NODE_ENV !== "production";

/** The sidebar section that holds the shop project's pages. */
export const shopGroup = shopProject;
export { paragonProject };

/** A project's part of a page's address: /owner/nn-x-lm/daily-log. */
export const groupSlugs: Record<string, string> = {
  [shopGroup]: "nn-x-lm",
  [paragonProject]: "nn-x-prg",
};

type Page = {
  label: string;
  description: string;
  icon: LucideIcon;
  /** The project section the page sits in; none: a shop-wide page above the projects. */
  group?: string;
  /** The heading a shop-wide page sits under in the Owner's menu; none: on top, unheaded. */
  section?: "Daily Work" | "Finance" | "System";
  /** Not built yet: the page shows "Under Maintenance" (Phase 2 shell, round01/004). */
  maintenance?: true;
};

/** Every page: its name (English, V2-ACC-09), the line under it, its icon, its project. */
export const pages: Record<Tab, Page> = {
  overview: {
    label: "Overview",
    description: "Financial Overview — ภาพรวมการเงินของบริษัท รวมทุกโปรเจกต์",
    icon: LayoutDashboard,
  },
  feasibility: {
    label: "Feasibility",
    description: "ต้นทุน เงินลงทุน และจุดคืนทุน",
    icon: Calculator,
    section: "Finance",
  },
  investment: {
    label: "Investment",
    description: "เงินลงทุนเข้ามาและถอนออกเท่าไหร่ คงเหลือเท่าไหร่",
    icon: PiggyBank,
    section: "Finance",
  },
  // Shop-wide: every purchase, of a project or not.
  accounting: {
    label: "Accounting",
    description: "รายรับและรายจ่ายทั้งหมดของร้าน",
    icon: BookText,
    section: "Finance",
  },
  staff: {
    label: "Staff",
    description: "พนักงานและค่าแรง",
    icon: Users,
    section: "Daily Work",
  },
  menu: {
    label: "Menu & Recipe",
    description: "สูตรต่อเมนู ต้นทุน และกำไรต่อช่องทาง",
    icon: ChefHat,
    section: "Daily Work",
  },
  costBreakdown: {
    label: "Cost Breakdown",
    description: "ต้นทุนละเอียด ต่อโปรเจกต์ ต่อสาขา ต่อเมนู ต่อวัตถุดิบ",
    icon: ChartPie,
    section: "Finance",
  },
  // The key `stock` is the Inventory page.
  stock: {
    label: "Inventory",
    description:
      "เนื้อ วัตถุดิบ และวัสดุบรรจุภัณฑ์ ยอดคงเหลือทุกที่ และประวัติของแต่ละรายการ",
    icon: Package,
    section: "Daily Work",
  },
  lots: {
    label: "Lots & Document",
    description: "PO เนื้อ และ PO รมควัน",
    icon: Factory,
    section: "Daily Work",
  },
  log: {
    label: "Daily Log",
    description: "บันทึกทั้งหมด เรียงตามวัน",
    icon: ClipboardList,
    section: "Daily Work",
  },
  settings: {
    label: "Settings",
    description:
      "ตัวเลขสำหรับคำนวณ ช่องทางขาย ค่าใช้จ่ายคงที่ ยอดเงินยกมา และข้อมูลเอกสาร",
    icon: Settings,
    section: "System",
  },

  projectOverview: {
    label: "Overview",
    description: `Financial Overview — ภาพรวมการเงินของ ${shopProject}`,
    icon: ChartColumn,
    group: shopGroup,
  },
  // A branch jots its sale and its gift boxes here; the Owner reads every branch's sales.
  sales: {
    label: "Sales",
    description: "ยอดขายและกล่องแจกของสาขา",
    icon: Receipt,
    group: shopGroup,
  },
  meatStock: {
    label: "Stock",
    description: "เนื้อและวัตถุดิบคงเหลือ",
    icon: Beef,
    group: shopGroup,
  },
  // The same Daily Log as the shop-wide one: every note today is the shop project's.
  projectLog: {
    label: "Daily Log",
    description: "บันทึกทั้งหมด เรียงตามวัน",
    icon: ClipboardList,
    group: shopGroup,
  },
  finance: {
    label: "Finance",
    description: "เงินเข้า–ออกจริงของโปรเจกต์ ยอดค้างรับ และยอดค้างจ่าย",
    icon: Wallet,
    group: shopGroup,
  },

  paragonOverview: {
    label: "Overview",
    description: `Financial Overview — ภาพรวมการเงินของ ${paragonProject}`,
    icon: ChartColumn,
    group: paragonProject,
    maintenance: true,
  },
  paragonSales: {
    label: "Sales",
    description: "ยอดขายและกล่องแจก",
    icon: Receipt,
    group: paragonProject,
    maintenance: true,
  },
  paragonStock: {
    label: "Stock",
    description: "เนื้อ วัตถุดิบ และวัสดุบรรจุภัณฑ์",
    icon: Beef,
    group: paragonProject,
    maintenance: true,
  },
  paragonLog: {
    label: "Daily Log",
    description: "บันทึกทั้งหมด เรียงตามวัน",
    icon: ClipboardList,
    group: paragonProject,
    maintenance: true,
  },
  paragonFinance: {
    label: "Finance",
    description: `เงินเข้า–ออกจริงจาก Accounting ของ ${paragonProject}`,
    icon: Wallet,
    group: paragonProject,
  },
  maintenance: {
    label: "Maintenance",
    description:
      "สำหรับนักพัฒนาเท่านั้น: รายการกลาง และค่าที่ยังไม่มีหน้าไหนแสดง",
    icon: Wrench,
    section: "System",
  },
};

/** Whether `tab` shows "Under Maintenance" for this account. */
export const underMaintenance = (_account: Pick<Account, "role">, tab: Tab) =>
  !!pages[tab].maintenance;

/** The line under a page's name. A branch's Stock holds its own branch only. */
export const descriptionFor = (account: Pick<Account, "role">, tab: Tab) =>
  account.role === "branch" && tab === "meatStock"
    ? "เนื้อและวัตถุดิบคงเหลือของสาขา"
    : pages[tab].description;

/** What the top bar says the page covers: the whole shop, or a project (and a branch's own). */
export const scopeFor = (account: Pick<Account, "role" | "name">, tab: Tab) => {
  const group = pages[tab].group;
  if (!group) return "ทุกโปรเจกต์";
  // A branch's own name first: a phone's top bar cuts the line short.
  return account.role === "branch" ? `${account.name} · ${group}` : group;
};

/** The pages an account has, in menu order (the Phase 2 mockup): the Owner's shop-wide
 *  pages by their `section` (Overview unheaded, then Daily Work, Finance, System), then each
 *  project's; a branch its project's three. */
export const navFor = (account: Pick<Account, "role">): Tab[] =>
  account.role === "branch"
    ? ["sales", "meatStock", "projectLog"]
    : [
        "overview",
        "stock",
        "lots",
        "menu",
        "staff",
        "log",
        "accounting",
        "costBreakdown",
        "investment",
        "feasibility",
        "settings",
        ...(devTools ? (["maintenance"] as const) : []),
        "projectOverview",
        "sales",
        "meatStock",
        "projectLog",
        "finance",
        "paragonOverview",
        "paragonSales",
        "paragonStock",
        "paragonLog",
        "paragonFinance",
      ];

/** The pages in a phone's bottom bar. An account with five pages or fewer: all of them, as
 *  tabs. With more: these four, beside a fifth button, "เมนู", that lists every page. */
export const barFor = (account: Pick<Account, "role">): Tab[] => {
  const all = navFor(account);
  return all.length <= 5 ? all : ["overview", "lots", "log", "finance"];
};

const slug = (label: string) => label.toLowerCase().replace(/[^a-z0-9]+/g, "-");

/** A page's address under an account's route: the menu name in lowercase with dashes, behind
 *  the project's slug when the page sits in one (`/owner/nn-x-lm/daily-log`, `/owner/settings`). */
export const pagePath = (account: Pick<Account, "path">, tab: Tab) => {
  const group = pages[tab].group;
  return `${account.path}${group ? `/${groupSlugs[group]}` : ""}/${slug(pages[tab].label)}`;
};

/** A page's sections, each at its own address so Back walks them: the first at the page's
 *  own address, the others behind it (`/owner/accounting/pl`). */
export const sections: Partial<Record<Tab, readonly string[]>> = {
  accounting: ["book", "payables", "pl", "assets"],
  stock: ["overview", "history"],
};

export const sectionPath = (
  account: Pick<Account, "path">,
  tab: Tab,
  section: string,
) =>
  section === sections[tab]?.[0]
    ? pagePath(account, tab)
    : `${pagePath(account, tab)}/${section}`;

/** Every address of a page: its own, and its sections'. */
export const pathsOf = (account: Pick<Account, "path">, tab: Tab) =>
  sections[tab]?.map((section) => sectionPath(account, tab, section)) ?? [
    pagePath(account, tab),
  ];

/** The page of the account at `pathname`, if it is one of its pages. */
export const tabAt = (
  account: Pick<Account, "path" | "role">,
  pathname: string,
) => navFor(account).find((tab) => pathsOf(account, tab).includes(pathname));

/** The section of `tab` at `pathname`, if any. */
export const sectionAt = (
  account: Pick<Account, "path">,
  tab: Tab,
  pathname: string,
) =>
  sections[tab]?.find(
    (section) => sectionPath(account, tab, section) === pathname,
  );

/** Where an address from before the Phase 2 menu now lives (`/owner/nn-x-lm/lots` →
 *  `/owner/lots-document`, `/branch/sales` → `/branch/nn-x-lm/sales`, `/owner/log` → `/owner/daily-log`):
 *  the account's first page whose key or last segment matches the old address's last one. */
export const movedTo = (
  account: Pick<Account, "path" | "role">,
  path: string,
) => {
  const last = path.split("/").at(-1);
  return navFor(account).find(
    (tab) => tab === last || pagePath(account, tab).endsWith(`/${last}`),
  );
};
