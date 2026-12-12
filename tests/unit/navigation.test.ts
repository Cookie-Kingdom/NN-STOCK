import { expect, test, vi } from "vitest";
import {
  movedTo,
  navFor,
  pagePath,
  pages,
  pathsOf,
  sectionAt,
  sectionPath,
  tabAt,
  underMaintenance,
} from "@/lib/nav";

const owner = { path: "/owner", role: "owner" } as const;
const branch = { path: "/branch", role: "branch" } as const;

test("the Phase 2 menu: shop-wide pages under Thai headings, then each project's", () => {
  expect(navFor(owner).slice(0, 11)).toEqual([
    "overview",
    "log",
    "stock",
    "lots",
    "menu",
    "accounting",
    "staff",
    "costBreakdown",
    "investment",
    "feasibility",
    "settings",
  ]);
  expect(
    navFor(owner)
      .slice(0, 11)
      .map((tab) => pages[tab].section),
  ).toEqual([
    ...Array(2).fill("วันนี้"),
    ...Array(3).fill("ของและการผลิต"),
    ...Array(5).fill("เงิน"),
    "ตั้งค่า",
  ]);
  expect(navFor(owner)[11]).toBe("projectOverview");
  expect(navFor(owner)).not.toContain("product");
  // The developer-only Maintenance page: `pnpm dev` on local SQLite only, not here.
  expect(navFor(owner)).not.toContain("maintenance");
  expect(tabAt(owner, "/owner/maintenance")).toBeUndefined();
  expect(navFor(branch)).toEqual(["sales", "meatStock", "projectLog"]);
  // Every page has its own address, and each address leads back to its page.
  for (const account of [owner, branch]) {
    const paths = navFor(account).map((tab) => pagePath(account, tab));
    expect(new Set(paths).size).toBe(paths.length);
    for (const tab of navFor(account))
      expect(tabAt(account, pagePath(account, tab))).toBe(tab);
  }
  expect(pagePath(owner, "menu")).toBe("/owner/menu-recipe");
  expect(pagePath(owner, "lots")).toBe("/owner/lots-document");
  expect(pagePath(owner, "projectLog")).toBe("/owner/nn-x-lm/daily-log");
  expect(pagePath(owner, "paragonStock")).toBe("/owner/nn-x-prg/stock");
  expect(pagePath(branch, "sales")).toBe("/branch/nn-x-lm/sales");
});

test("pages not built yet are under maintenance; the Owner's Sales, Feasibility, Cost Breakdown, Staff and Investment are built", () => {
  expect(navFor(owner).filter((tab) => underMaintenance(owner, tab))).toEqual([
    "paragonOverview",
    "paragonSales",
    "paragonStock",
    "paragonLog",
  ]);
  expect(navFor(branch).some((tab) => underMaintenance(branch, tab))).toBe(
    false,
  );
  expect(pages.paragonFinance.maintenance).toBeUndefined();
});

test("an address from before the Phase 2 menu finds its page", () => {
  expect(movedTo(owner, "nn-x-lm/lots")).toBe("lots");
  // Lots was renamed Lots & Document: its old address still finds it.
  expect(tabAt(owner, "/owner/lots")).toBeUndefined();
  expect(movedTo(owner, "lots")).toBe("lots");
  expect(movedTo(owner, "nn-x-lm/inventory")).toBe("stock");
  expect(movedTo(owner, "log")).toBe("log");
  expect(movedTo(owner, "nn-x-lm/settings")).toBe("settings");
  expect(movedTo(branch, "sales")).toBe("sales");
  expect(movedTo(branch, "daily-log")).toBe("projectLog");
  expect(movedTo(owner, "product")).toBeUndefined();
  expect(movedTo(branch, "inventory")).toBeUndefined();
});

test("the Thai menu headings keep every address: each page's own and its sections', and every old one", () => {
  // Page names stay English: the addresses are slugs of them, so regrouping moves none.
  const addresses = {
    owner: [
      "/owner/overview",
      "/owner/daily-log",
      "/owner/inventory",
      "/owner/inventory/history",
      "/owner/lots-document",
      "/owner/menu-recipe",
      "/owner/accounting",
      "/owner/accounting/payables",
      "/owner/accounting/pl",
      "/owner/accounting/assets",
      "/owner/staff",
      "/owner/cost-breakdown",
      "/owner/investment",
      "/owner/feasibility",
      "/owner/settings",
      "/owner/nn-x-lm/overview",
      "/owner/nn-x-lm/sales",
      "/owner/nn-x-lm/stock",
      "/owner/nn-x-lm/daily-log",
      "/owner/nn-x-lm/finance",
      "/owner/nn-x-prg/overview",
      "/owner/nn-x-prg/sales",
      "/owner/nn-x-prg/stock",
      "/owner/nn-x-prg/daily-log",
      "/owner/nn-x-prg/finance",
    ],
    branch: [
      "/branch/nn-x-lm/sales",
      "/branch/nn-x-lm/stock",
      "/branch/nn-x-lm/daily-log",
    ],
  };
  for (const account of [owner, branch]) {
    const all = navFor(account).flatMap((tab) => pathsOf(account, tab));
    expect(all.toSorted()).toEqual(addresses[account.role].toSorted());
    for (const tab of navFor(account))
      for (const path of pathsOf(account, tab))
        expect(tabAt(account, path)).toBe(tab);
  }
  // Addresses from before the Phase 2 menu (`movedTo`), each still to the same page.
  const moved = [
    [owner, "/owner/log", "log"],
    [owner, "/owner/lots", "lots"],
    [owner, "/owner/nn-x-lm/lots", "lots"],
    [owner, "/owner/nn-x-lm/inventory", "stock"],
    [owner, "/owner/nn-x-lm/settings", "settings"],
    [owner, "/owner/nn-x-lm/accounting", "accounting"],
    [owner, "/owner/overview", "overview"],
    [owner, "/owner/daily-log", "log"],
    [branch, "/branch/sales", "sales"],
    [branch, "/branch/stock", "meatStock"],
    [branch, "/branch/daily-log", "projectLog"],
  ] as const;
  for (const [account, path, tab] of moved)
    expect(movedTo(account, path), path).toBe(tab);
});

test("each Accounting section has its own address, all on the Accounting page", () => {
  expect(sectionPath(owner, "accounting", "book")).toBe("/owner/accounting");
  for (const section of ["payables", "pl", "assets"]) {
    const path = `/owner/accounting/${section}`;
    expect(sectionPath(owner, "accounting", section)).toBe(path);
    expect(tabAt(owner, path)).toBe("accounting");
    expect(sectionAt(owner, "accounting", path)).toBe(section);
  }
  expect(sectionAt(owner, "accounting", "/owner/accounting")).toBe("book");
  expect(tabAt(owner, "/owner/accounting/book")).toBeUndefined();
  expect(tabAt(owner, "/owner/accounting/nothing")).toBeUndefined();
  expect(tabAt(owner, "/owner/lots/pl")).toBeUndefined();
  expect(tabAt(branch, "/branch/accounting/pl")).toBeUndefined();
});

test("each Inventory section has its own address, all on the Inventory page", () => {
  expect(sectionPath(owner, "stock", "overview")).toBe("/owner/inventory");
  expect(tabAt(owner, "/owner/inventory/history")).toBe("stock");
  expect(sectionAt(owner, "stock", "/owner/inventory/history")).toBe("history");
  expect(tabAt(owner, "/owner/inventory/overview")).toBeUndefined();
  expect(tabAt(owner, "/owner/inventory/usage")).toBeUndefined();
  expect(tabAt(branch, "/branch/inventory/history")).toBeUndefined();
});

test("the Maintenance page sits under ตั้งค่า after Settings, under `pnpm dev` on local SQLite only", async () => {
  const navIn = async (db: string, env: string) => {
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_LOCAL_DB", db);
    vi.stubEnv("NODE_ENV", env);
    return import("@/lib/nav");
  };
  try {
    const dev = await navIn("1", "development");
    const devNav = dev.navFor(owner);
    expect(devNav[devNav.indexOf("settings") + 1]).toBe("maintenance");
    expect(dev.pages.maintenance.section).toBe("ตั้งค่า");
    expect(dev.navFor(branch)).not.toContain("maintenance");
    expect(dev.tabAt(owner, "/owner/maintenance")).toBe("maintenance");
    expect((await navIn("1", "production")).navFor(owner)).not.toContain(
      "maintenance",
    );
    expect((await navIn("", "development")).navFor(owner)).not.toContain(
      "maintenance",
    );
  } finally {
    vi.unstubAllEnvs();
    vi.resetModules();
  }
});
