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
import { reservedSlugs } from "./store/model";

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
  // The pages of every project (`config.projects`), at /<route>/<project slug>/<page slug>.
  | "projectOverview"
  | "sales"
  | "meatStock"
  | "projectLog"
  | "finance"
  // Developer only (`devTools`).
  | "maintenance";

/** The developer-only Maintenance page exists: `pnpm dev` on local SQLite, never in a
 *  production build (local or Vercel). Delete it with the page when development ends. */
export const devTools = LOCAL_DB && process.env.NODE_ENV !== "production";

/** The slug of the seeded delivery project (the branches'): where an address with no project
 *  (the branch's home, an address from before projects) lands. The server cannot read
 *  `config.projects`; the workspace resolves the slug. */
export const defaultProject = "delivery";

type Page = {
  /** The menu name (Thai, 2026-12-13; the English names of 2026-12-12 are gone). */
  label: string;
  description: string;
  icon: LucideIcon;
  /** The page's part of its address (ASCII): `/owner/<slug>`, or behind the project's. */
  slug: string;
  /** Last segments of addresses it had before, still sent to it (`movedTo`). */
  was?: string[];
  /** The heading a shop-wide page sits under in the Owner's menu; none: Overview, on top. */
  section?: "งานประจำวัน" | "การเงิน" | "ระบบ";
  /** One of each project's pages. */
  project?: true;
};

/** Every page: its name, the line under it, its icon and its address. */
export const pages: Record<Tab, Page> = {
  overview: {
    label: "ภาพรวม",
    description: "ภาพรวมร้าน",
    icon: LayoutDashboard,
    slug: "overview",
  },
  // The key `stock` is the Inventory page.
  stock: {
    label: "คลังสินค้า",
    description:
      "เนื้อ วัตถุดิบ และวัสดุบรรจุภัณฑ์ ยอดคงเหลือทุกที่ และประวัติของแต่ละรายการ",
    icon: Package,
    slug: "inventory",
    section: "งานประจำวัน",
  },
  lots: {
    label: "ล็อตรมควัน",
    description: "PO เนื้อ และ PO รมควัน",
    icon: Factory,
    slug: "smoked-lots",
    was: ["lots-document"],
    section: "งานประจำวัน",
  },
  menu: {
    label: "เมนูและสูตร",
    description: "สูตรต่อเมนู ต้นทุน และกำไรต่อช่องทาง",
    icon: ChefHat,
    slug: "menu-recipe",
    section: "งานประจำวัน",
  },
  staff: {
    label: "พนักงาน",
    description: "ค่าแรงและรายการจ่าย",
    icon: Users,
    slug: "staff",
    section: "งานประจำวัน",
  },
  log: {
    label: "ประวัติรายการ",
    description: "ประวัติการแก้ไขและบันทึก",
    icon: ClipboardList,
    slug: "history",
    was: ["daily-log"],
    section: "งานประจำวัน",
  },
  // Shop-wide: every purchase, of a project or not.
  accounting: {
    label: "บัญชี",
    description: "เงินเข้าออกของร้าน",
    icon: BookText,
    slug: "accounting",
    section: "การเงิน",
  },
  costBreakdown: {
    label: "วิเคราะห์ต้นทุน",
    description: "ต้นทุนต่อกล่องและแยกสาขา",
    icon: ChartPie,
    slug: "cost-analysis",
    was: ["cost-breakdown"],
    section: "การเงิน",
  },
  investment: {
    label: "เงินลงทุน",
    description: "เงินลงทุนและถอนทุน",
    icon: PiggyBank,
    slug: "investment",
    section: "การเงิน",
  },
  feasibility: {
    label: "จุดคุ้มทุนและคืนทุน",
    description: "ต้นทุน เงินลงทุน และจุดคืนทุน",
    icon: Calculator,
    slug: "break-even",
    was: ["feasibility"],
    section: "การเงิน",
  },
  settings: {
    label: "ตั้งค่า",
    description:
      "ตัวเลขสำหรับคำนวณ ช่องทางขาย ค่าใช้จ่ายคงที่ ยอดเงินยกมา และข้อมูลเอกสาร",
    icon: Settings,
    slug: "settings",
    section: "ระบบ",
  },
  maintenance: {
    label: "Maintenance",
    description: "ข้อมูลสินค้าและผู้ขาย",
    icon: Wrench,
    slug: "maintenance",
    section: "ระบบ",
  },

  projectOverview: {
    label: "ภาพรวม",
    description: "ยอดขาย กำไร และเงินเข้าของโปรเจกต์",
    icon: ChartColumn,
    slug: "overview",
    project: true,
  },
  // A branch jots its sale and its gift boxes here; the Owner reads every point's sales.
  sales: {
    label: "ยอดขาย",
    description: "ยอดขายและกล่องแจกของจุดขาย",
    icon: Receipt,
    slug: "sales",
    project: true,
  },
  meatStock: {
    label: "สต๊อก",
    description: "เนื้อและวัตถุดิบคงเหลือ",
    icon: Beef,
    slug: "stock",
    project: true,
  },
  projectLog: {
    label: "ประวัติรายการ",
    description: "ประวัติการแก้ไขและบันทึก",
    icon: ClipboardList,
    slug: "history",
    was: ["daily-log"],
    project: true,
  },
  finance: {
    label: "การเงิน",
    description: "เงินเข้า–ออกจริงของโปรเจกต์ ยอดค้างรับ และยอดค้างจ่าย",
    icon: Wallet,
    slug: "finance",
    project: true,
  },
};

/** The line under a page's name. A branch's Stock holds its own branch only. */
export const descriptionFor = (account: Pick<Account, "role">, tab: Tab) =>
  account.role === "branch" && tab === "meatStock"
    ? "เนื้อและวัตถุดิบคงเหลือของสาขา"
    : pages[tab].description;

/** What the top bar says the page covers: the whole shop, or the project open (a branch: its
 *  own name first, as a phone's top bar cuts the line short). */
export const scopeFor = (
  account: Pick<Account, "role" | "name">,
  tab: Tab,
  project = "",
) => {
  if (!pages[tab].project) return "ทุกโปรเจกต์";
  return account.role === "branch" ? `${account.name} · ${project}` : project;
};

/** The pages each project has for the account: the Owner five, a branch three. */
export const projectTabs = (account: Pick<Account, "role">): Tab[] =>
  account.role === "branch"
    ? ["sales", "meatStock", "projectLog"]
    : ["projectOverview", "sales", "meatStock", "projectLog", "finance"];

/** The account's pages above the projects, in menu order: the Owner's ภาพรวม, then by
 *  `section` (งานประจำวัน, การเงิน, ระบบ); a branch has none, so its list is its project's
 *  pages. The projects themselves come from `config.projects` (the sidebar). */
export const navFor = (account: Pick<Account, "role">): Tab[] =>
  account.role === "branch"
    ? projectTabs(account)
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
      ];

/** The pages in a phone's bottom bar. An account with five pages or fewer: all of them, as
 *  tabs. With more: these four, beside a fifth button, "เมนู", that lists every page. */
export const barFor = (account: Pick<Account, "role">): Tab[] => {
  const all = navFor(account);
  return all.length <= 5 ? all : ["overview", "stock", "lots", "log"];
};

/** A page's address under an account's route: its slug, behind the project's slug for a
 *  project's page (`/owner/delivery/history`, `/owner/settings`). */
export const pagePath = (
  account: Pick<Account, "path">,
  tab: Tab,
  project = defaultProject,
) =>
  `${account.path}${pages[tab].project ? `/${project}` : ""}/${pages[tab].slug}`;

/** A page's sections, each at its own address so Back walks them: the first at the page's
 *  own address, the others behind it (`/owner/accounting/pl`). */
export const sections: Partial<Record<Tab, readonly string[]>> = {
  accounting: ["book", "payables", "pl", "assets"],
  stock: ["overview", "orders", "history"],
  menu: ["list", "compare"],
};

export const sectionPath = (
  account: Pick<Account, "path">,
  tab: Tab,
  section: string,
) =>
  section === sections[tab]?.[0]
    ? pagePath(account, tab)
    : `${pagePath(account, tab)}/${section}`;

/** Every address of a page (of `project`, for a project's page): its own, and its sections'. */
export const pathsOf = (
  account: Pick<Account, "path">,
  tab: Tab,
  project?: string,
) =>
  sections[tab]?.map((section) => sectionPath(account, tab, section)) ?? [
    pagePath(account, tab, project),
  ];

/** The page of the account at `pathname`, if it is one of its pages: a shop-wide one (with
 *  its section), or a project's behind any slug that is no other page's (`project`: the slug;
 *  whether a project holds it is the workspace's to say, from `config.projects`). */
export const tabAt = (
  account: Pick<Account, "path" | "role">,
  pathname: string,
): { tab: Tab; project?: string; section?: string } | undefined => {
  for (const tab of navFor(account)) {
    if (pages[tab].project) continue;
    const section = sections[tab]?.find(
      (s) => sectionPath(account, tab, s) === pathname,
    );
    if (section) return { tab, section };
    if (!sections[tab] && pagePath(account, tab) === pathname) return { tab };
  }
  if (!pathname.startsWith(`${account.path}/`)) return undefined;
  const [project, sub, ...rest] = pathname
    .slice(account.path.length + 1)
    .split("/");
  const tab = projectTabs(account).find((t) => pages[t].slug === sub);
  return tab &&
    !rest.length &&
    /^[a-z0-9]+(-[a-z0-9]+)*$/.test(project) &&
    !reservedSlugs.includes(project)
    ? { tab, project }
    : undefined;
};

/** The section of `tab` at `pathname`, if any. */
export const sectionAt = (
  account: Pick<Account, "path">,
  tab: Tab,
  pathname: string,
) =>
  sections[tab]?.find(
    (section) => sectionPath(account, tab, section) === pathname,
  );

/** The project slugs before projects were data (`/owner/nn-x-lm/finance`). */
const oldGroups: Record<string, string> = {
  "nn-x-lm": defaultProject,
  "nn-x-prg": "paragon",
};

/** Where an address from before (with or without the account's route) now lives:
 *  `/owner/nn-x-lm/daily-log` → `/owner/delivery/history`, `/owner/nn-x-lm/lots` →
 *  `/owner/smoked-lots`, `/owner/daily-log` → `/owner/history`, `/branch/sales` →
 *  `/branch/delivery/sales`. An old project's page first, then the account's first page
 *  whose key, slug or old slug (`was`) is the old address's last segment. */
export const movedTo = (
  account: Pick<Account, "path" | "role">,
  path: string,
) => {
  const segs = path.split("/").filter(Boolean);
  if (`/${segs[0]}` === account.path) segs.shift();
  const last = segs.at(-1) ?? "";
  const matches = (tab: Tab) =>
    tab === last ||
    pages[tab].slug === last ||
    !!pages[tab].was?.includes(last);
  const group = oldGroups[segs[0]];
  const sub = group && segs.length === 2 && projectTabs(account).find(matches);
  if (sub) return pagePath(account, sub, group);
  const tab = navFor(account).find(matches);
  return tab && pagePath(account, tab);
};
