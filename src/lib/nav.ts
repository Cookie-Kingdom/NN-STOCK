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
  | "projectConfig"
  | "accounting"
  | "projectSettings"
  | "settings";

/** The sidebar section that holds Nerdnuea x Delivery's Overview, Lots, Stock, Inventory, Daily Log and
 *  Finance; its slug is the section's part of a page's address: /owner/nn-x-delivery/daily-log. */
export const shopGroup = shopProject;

/** Every page: its name (English, V2-ACC-09), the line under it, its icon and, for a page
 *  of a project, `group`: Nerdnuea x Delivery's slug, or "project" for the Finance and Settings of any other. */
export const pages: Record<
  Tab,
  { label: string; description: string; icon: LucideIcon; group?: string }
> = {
  overview: {
    label: "Overview",
    description: "Financial Overview — ภาพรวมการเงินของบริษัท รวมทุกโปรเจกต์",
    icon: LayoutDashboard,
  },
  // The same name as the shop's, under the project's heading: /owner/nn-x-delivery/overview. A
  // phone's bar holds the shop's only; this one is in its menu, under the heading.
  projectOverview: {
    label: "Overview",
    description: "Financial Overview — ภาพรวมการเงินของโปรเจกต์",
    icon: ChartColumn,
    group: shopGroup,
  },
  log: {
    label: "Daily Log",
    description: "บันทึกทั้งหมด เรียงตามวัน",
    icon: ClipboardList,
    group: shopGroup,
  },
  lots: {
    label: "Lots",
    description: "PO เนื้อ และ PO รมควัน",
    icon: Factory,
    group: shopGroup,
  },
  // The key `stock` is the Inventory page below.
  meatStock: {
    label: "Stock",
    description: "เนื้อและวัตถุดิบคงเหลือ",
    icon: Beef,
    group: shopGroup,
  },
  stock: {
    label: "Inventory",
    description: "วัสดุบรรจุภัณฑ์ และยอดคงเหลือของแต่ละสาขา",
    icon: Package,
    group: shopGroup,
  },
  // A branch's only: where it jots its sale and its gift boxes, and reads them back.
  sales: {
    label: "Sales",
    description: "ยอดขายและกล่องแจกของสาขา",
    icon: Receipt,
    group: shopGroup,
  },
  finance: {
    label: "Finance",
    description:
      "เงินเข้า–ออกจริงของโปรเจกต์ ยอดค้างรับ ยอดค้างจ่าย และเงินที่ต้องคืนพนักงาน",
    icon: Wallet,
    group: shopGroup,
  },
  // The Finance of a project other than Nerdnuea x Delivery: /owner/<slug>/finance.
  projectFinance: {
    label: "Finance",
    description: "เงินเข้า–ออกจริงจาก Accounting ของโปรเจกต์",
    icon: Wallet,
    group: "project",
  },
  // The Settings of a project other than Nerdnuea x Delivery, the Owner's: /owner/<slug>/settings.
  projectConfig: {
    label: "Settings",
    description: "ชื่อโปรเจกต์ และการลบโปรเจกต์",
    icon: SlidersHorizontal,
    group: "project",
  },
  // The same name as the shop's, as the Overview is: /owner/nn-x-delivery/settings.
  projectSettings: {
    label: "Settings",
    description:
      "ค่าที่ใช้คำนวณ รายการเนื้อ รายชื่อวัตถุดิบ และรายชื่อวัสดุของโปรเจกต์",
    icon: SlidersHorizontal,
    group: shopGroup,
  },
  // Shop-wide, outside the section: every purchase, of the project or not.
  accounting: {
    label: "Accounting",
    description: "รายรับและรายจ่ายทั้งหมดของร้าน",
    icon: BookText,
  },
  settings: {
    label: "Settings",
    description: "ช่องทางขาย หมวดจ่ายเงิน รายการสินค้า และข้อมูลเอกสาร",
    icon: Settings,
  },
};

/** The pages whose line under the name speaks of what a Manager is not shown: the money in, the
 *  Owner's settings. */
const managerDescriptions: Partial<Record<Tab, string>> = {
  accounting: "รายจ่ายทั้งหมดของร้าน",
  finance: "เงินออกจริงของโปรเจกต์ ยอดค้างจ่าย และเงินที่ต้องคืนพนักงาน",
  projectSettings: "รายชื่อวัสดุ และรายชื่อวัตถุดิบ สำหรับเพิ่มรายการที่จะซื้อ",
  projectFinance: "เงินออกจริงจาก Accounting ของโปรเจกต์",
};
/** The line under a page's name. A branch's Stock and Inventory hold its own branch only. */
export const descriptionFor = (account: Pick<Account, "role">, tab: Tab) =>
  account.role === "manager"
    ? (managerDescriptions[tab] ?? pages[tab].description)
    : account.role !== "branch"
      ? pages[tab].description
      : tab === "meatStock"
        ? "เนื้อและวัตถุดิบคงเหลือของสาขา"
        : tab === "stock"
          ? "วัสดุและสินทรัพย์อื่นของสาขา"
          : pages[tab].description;

/** The pages an account has, in menu order: the Owner twelve, a Manager eight (no Overview: it
 *  reads the sales; every project's Finance, as the Owner), a branch four, Sales first (it is a branch's only, and what a branch jots
 *  most). */
export const navFor = (account: Pick<Account, "role">): Tab[] =>
  account.role === "branch"
    ? ["sales", "meatStock", "stock", "log"]
    : account.role === "manager"
      ? [
          "accounting",
          "finance",
          "lots",
          "meatStock",
          "stock",
          "log",
          "projectSettings",
          "projectFinance",
        ]
      : [
          "overview",
          "projectOverview",
          "lots",
          "meatStock",
          "stock",
          "log",
          "finance",
          "projectSettings",
          "projectFinance",
          "projectConfig",
          "accounting",
          "settings",
        ];

/** The pages in a phone's bottom bar. An account with five pages or fewer: all of them, as
 *  tabs. With more: these four, beside a fifth button, "เมนู", that lists every page. */
export const barFor = (account: Pick<Account, "role">): Tab[] => {
  const all = navFor(account);
  return all.length <= 5
    ? all
    : account.role === "manager"
      ? ["accounting", "finance", "stock", "log"]
      : ["overview", "lots", "log", "finance"];
};

/** A page's address under an account's route: the menu name in lowercase with dashes, behind
 *  its project's slug when it is a project's page (`/owner/nn-x-delivery/daily-log`,
 *  `/owner/nn-x-prg/finance` for `projectFinance` of `project`, as `projectConfig`, `/owner/settings`). */
export const pagePath = (
  account: Pick<Account, "path">,
  tab: Tab,
  project = "",
) => {
  const { group, label } = pages[tab];
  const slug = group === "project" ? project : group ? shopProject : "";
  return `${account.path}${slug ? `/${slug}` : ""}/${label.toLowerCase().replaceAll(" ", "-")}`;
};

/** The project slug of an address: the segment after the route (`/owner/<slug>/finance`). */
export const projectAt = (pathname: string) => pathname.split("/")[2] ?? "";

/** The page of the account at `pathname`, if it is one of its pages. A `projectFinance` (or `projectConfig`) is
 *  of any slug but Nerdnuea x Delivery's and a reserved one (`nn-x-lm` goes to `oldProjectPath`):
 *  whether a project has it is the workspace's to say (`config.projects`). */
export const tabAt = (
  account: Pick<Account, "path" | "role">,
  pathname: string,
) => {
  const project = projectAt(pathname);
  return navFor(account).find(
    (tab) =>
      pagePath(account, tab, project) === pathname &&
      !(
        pages[tab].group === "project" &&
        (project === shopProject || reservedSlugs.includes(project))
      ),
  );
};

/** Nerdnuea x Delivery's address when it was Nerdnuea x LINE MAN: /owner/nn-x-lm/lots is /owner/nn-x-delivery/lots. */
export const oldProjectPath = (pathname: string) =>
  pathname.replace(/^(\/[^/]+)\/nn-x-lm(\/|$)/, `$1/${shopProject}$2`);
