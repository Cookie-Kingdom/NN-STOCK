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
  type LucideIcon,
} from "lucide-react";
import type { Account } from "./accounts";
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
  | "paragonFinance";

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
    maintenance: true,
  },
  investment: {
    label: "Investment",
    description: "เงินลงทุนเข้ามาเท่าไหร่ ลงไปที่โปรเจกต์ไหน ใช้กับอะไร",
    icon: PiggyBank,
    maintenance: true,
  },
  // Shop-wide: every purchase, of a project or not.
  accounting: {
    label: "Accounting",
    description: "รายรับและรายจ่ายทั้งหมดของร้าน",
    icon: BookText,
  },
  staff: {
    label: "Staff",
    description: "พนักงานและค่าแรง",
    icon: Users,
    maintenance: true,
  },
  menu: {
    label: "Menu & Recipe",
    description: "สูตรต่อเมนู ต้นทุน และกำไรต่อช่องทาง",
    icon: ChefHat,
    maintenance: true,
  },
  costBreakdown: {
    label: "Cost Breakdown",
    description: "ต้นทุนละเอียด ต่อโปรเจกต์ ต่อสาขา ต่อเมนู ต่อวัตถุดิบ",
    icon: ChartPie,
    maintenance: true,
  },
  // The key `stock` is the Inventory page.
  stock: {
    label: "Inventory",
    description:
      "เนื้อ วัตถุดิบ และวัสดุบรรจุภัณฑ์ ยอดคงเหลือทุกที่ ของที่ต้องเติม และใช้จริงเทียบสูตร",
    icon: Package,
  },
  lots: {
    label: "Lots",
    description: "PO เนื้อ และ PO รมควัน",
    icon: Factory,
  },
  log: {
    label: "Daily Log",
    description: "บันทึกทั้งหมด เรียงตามวัน",
    icon: ClipboardList,
  },
  settings: {
    label: "Settings",
    description: "ตัวเลขสำหรับคำนวณ ยอดเงินยกมา และข้อมูลหัวเอกสาร",
    icon: Settings,
  },

  projectOverview: {
    label: "Overview",
    description: `Financial Overview — ภาพรวมการเงินของ ${shopProject}`,
    icon: ChartColumn,
    group: shopGroup,
  },
  // A branch jots its sale and its gift boxes here; the Owner's view is not built yet.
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
};

/** Whether `tab` shows "Under Maintenance" for this account. The Owner's Sales is not built
 *  yet; a branch's is its own page. */
export const underMaintenance = (account: Pick<Account, "role">, tab: Tab) =>
  !!pages[tab].maintenance || (tab === "sales" && account.role !== "branch");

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
 *  pages, then each project's; a branch its project's three. */
export const navFor = (account: Pick<Account, "role">): Tab[] =>
  account.role === "branch"
    ? ["sales", "meatStock", "projectLog"]
    : [
        "overview",
        "feasibility",
        "investment",
        "accounting",
        "staff",
        "menu",
        "costBreakdown",
        "stock",
        "lots",
        "log",
        "settings",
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
  stock: ["overview", "history", "usage"],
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
 *  `/owner/lots`, `/branch/sales` → `/branch/nn-x-lm/sales`, `/owner/log` → `/owner/daily-log`):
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
