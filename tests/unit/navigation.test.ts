import { expect, test } from "vitest";
import {
  movedTo,
  navFor,
  pagePath,
  pages,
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
