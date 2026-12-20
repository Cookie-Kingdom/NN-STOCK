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
  | "paragonFinance"
  | "accounting"
  | "projectSettings"
  | "settings";

/** The sidebar section that holds the project's Overview, Lots, Stock, Inventory,
 *  Daily Log and Finance. */
export const shopGroup = shopProject;

/** The section's part of a page's address: /owner/nn-x-lm/daily-log. */
export const shopGroupSlug = "nn-x-lm";
export const paragonProject = "Nerdnuea x Paragon";

/** Every page: its name (English, V2-ACC-09), the line under it, its icon and, for a page
 *  that sits in a sidebar section, that section's heading. */
export const pages: Record<
  Tab,
  { label: string; description: string; icon: LucideIcon; group?: string }
> = {
  overview: {
    label: "Overview",
    description: "Financial Overview — ภาพรวมการเงินของบริษัท รวมทุกโปรเจกต์",
    icon: LayoutDashboard,
  },
  // The same name as the shop's, under the project's heading: /owner/nn-x-lm/overview. A
  // phone's bar holds the shop's only; this one is in its menu, under the heading.
  projectOverview: {
    label: "Overview",
    description: `Financial Overview — ภาพรวมการเงินของ ${shopProject}`,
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
  paragonFinance: {
    label: "Finance",
    description: `เงินเข้า–ออกจริงจาก Accounting ของ ${paragonProject}`,
    icon: Wallet,
    group: paragonProject,
  },
  // The same name as the shop's, as the Overview is: /owner/nn-x-lm/settings.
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

/** The pages an account has, in menu order: the Owner eleven, a Manager seven (no Overview: it
 *  reads the sales), a branch four, Sales first (it is a branch's only, and what a branch jots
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
          "paragonFinance",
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
 *  the section's slug when the page sits in it (`/owner/nn-x-lm/daily-log`, `/owner/settings`). */
export const pagePath = (account: Pick<Account, "path">, tab: Tab) =>
  `${account.path}${pages[tab].group ? `/${tab === "paragonFinance" ? "nn-x-prg" : shopGroupSlug}` : ""}/${pages[tab].label.toLowerCase().replaceAll(" ", "-")}`;

/** The page of the account at `pathname`, if it is one of its pages. */
export const tabAt = (
  account: Pick<Account, "path" | "role">,
  pathname: string,
) => navFor(account).find((tab) => pagePath(account, tab) === pathname);
