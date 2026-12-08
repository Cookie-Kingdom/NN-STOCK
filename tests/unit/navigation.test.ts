import { expect, test } from "vitest";
import {
  movedTo,
  navFor,
  pagePath,
  pages,
  sectionAt,
  sectionPath,
  tabAt,
  underMaintenance,
} from "@/lib/nav";

const owner = { path: "/owner", role: "owner" } as const;
const branch = { path: "/branch", role: "branch" } as const;

test("the Phase 2 menu: shop-wide pages, then each project's", () => {
  expect(navFor(owner).slice(0, 11)).toEqual([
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
  ]);
  expect(navFor(owner)).not.toContain("product");
  expect(navFor(branch)).toEqual(["sales", "meatStock", "projectLog"]);
  // Every page has its own address, and each address leads back to its page.
  for (const account of [owner, branch]) {
    const paths = navFor(account).map((tab) => pagePath(account, tab));
    expect(new Set(paths).size).toBe(paths.length);
    for (const tab of navFor(account))
      expect(tabAt(account, pagePath(account, tab))).toBe(tab);
  }
  expect(pagePath(owner, "menu")).toBe("/owner/menu-recipe");
  expect(pagePath(owner, "lots")).toBe("/owner/lots");
  expect(pagePath(owner, "projectLog")).toBe("/owner/nn-x-lm/daily-log");
  expect(pagePath(owner, "paragonStock")).toBe("/owner/nn-x-prg/stock");
  expect(pagePath(branch, "sales")).toBe("/branch/nn-x-lm/sales");
});

test("pages not built yet are under maintenance; the Owner's Sales too", () => {
  expect(navFor(owner).filter((tab) => underMaintenance(owner, tab))).toEqual([
    "feasibility",
    "investment",
    "staff",
    "menu",
    "costBreakdown",
    "sales",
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
  expect(movedTo(owner, "nn-x-lm/inventory")).toBe("stock");
  expect(movedTo(owner, "log")).toBe("log");
  expect(movedTo(owner, "nn-x-lm/settings")).toBe("settings");
  expect(movedTo(branch, "sales")).toBe("sales");
  expect(movedTo(branch, "daily-log")).toBe("projectLog");
  expect(movedTo(owner, "product")).toBeUndefined();
  expect(movedTo(branch, "inventory")).toBeUndefined();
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
