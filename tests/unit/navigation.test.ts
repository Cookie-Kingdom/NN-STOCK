import { expect, test, vi } from "vitest";
import {
  barFor,
  movedTo,
  navFor,
  pagePath,
  pages,
  pathsOf,
  projectTabs,
  scopeFor,
  sectionAt,
  sectionPath,
  tabAt,
} from "@/lib/nav";
import { reservedSlugs } from "@/lib/store";

const owner = { path: "/owner", role: "owner" } as const;
const branch = { path: "/branch", role: "branch" } as const;

test("the Owner's menu: ภาพรวม, then งานประจำวัน, การเงิน, ระบบ, in Thai", () => {
  expect(navFor(owner)).toEqual([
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
  ]);
  expect(navFor(owner).map((tab) => pages[tab].label)).toEqual([
    "ภาพรวม",
    "คลังสินค้า",
    "ล็อตรมควัน",
    "เมนูและสูตร",
    "พนักงาน",
    "ประวัติรายการ",
    "บัญชี",
    "วิเคราะห์ต้นทุน",
    "เงินลงทุน",
    "จุดคุ้มทุนและคืนทุน",
    "ตั้งค่า",
  ]);
  expect(navFor(owner).map((tab) => pages[tab].section)).toEqual([
    undefined,
    ...Array(5).fill("งานประจำวัน"),
    ...Array(4).fill("การเงิน"),
    "ระบบ",
  ]);
  // The developer-only Maintenance page: `pnpm dev` on local SQLite only, not here.
  expect(navFor(owner)).not.toContain("maintenance");
  expect(tabAt(owner, "/owner/maintenance")).toBeUndefined();
  // Each project's pages, in Thai.
  expect(projectTabs(owner).map((tab) => pages[tab].label)).toEqual([
    "ภาพรวม",
    "ยอดขาย",
    "สต๊อก",
    "ประวัติรายการ",
    "การเงิน",
  ]);
  expect(navFor(branch)).toEqual(["sales", "meatStock", "projectLog"]);
  expect(projectTabs(branch)).toEqual(navFor(branch));
  expect(barFor(owner)).toEqual(["overview", "stock", "lots", "log"]);
  expect(barFor(branch)).toEqual(navFor(branch));
});

test("every address leads back to its page; a project's page sits behind the project's slug", () => {
  for (const account of [owner, branch]) {
    const paths = navFor(account).map((tab) => pagePath(account, tab));
    expect(new Set(paths).size).toBe(paths.length);
  }
  for (const tab of navFor(owner))
    expect(tabAt(owner, pagePath(owner, tab))?.tab).toBe(tab);
  expect(pagePath(owner, "lots")).toBe("/owner/smoked-lots");
  expect(pagePath(owner, "feasibility")).toBe("/owner/break-even");
  expect(pagePath(owner, "projectLog", "paragon")).toBe(
    "/owner/paragon/history",
  );
  expect(pagePath(branch, "sales")).toBe("/branch/delivery/sales");
  for (const slug of ["delivery", "paragon", "central-world", "pt-9"])
    for (const tab of projectTabs(owner))
      expect(tabAt(owner, pagePath(owner, tab, slug))).toEqual({
        tab,
        project: slug,
      });
  expect(tabAt(branch, "/branch/delivery/history")).toEqual({
    tab: "projectLog",
    project: "delivery",
  });
  // A branch has no project Overview or Finance; no slug is a shop-wide page's or an old one.
  expect(tabAt(branch, "/branch/delivery/overview")).toBeUndefined();
  expect(tabAt(branch, "/branch/delivery/finance")).toBeUndefined();
  expect(tabAt(owner, "/owner/accounting/sales")).toBeUndefined();
  expect(tabAt(owner, "/owner/nn-x-lm/finance")).toBeUndefined();
  expect(tabAt(owner, "/owner/Delivery/sales")).toBeUndefined();
  expect(tabAt(owner, "/owner/delivery/sales/x")).toBeUndefined();
  expect(tabAt(owner, "/owner/delivery")).toBeUndefined();
  for (const tab of navFor(owner))
    expect(reservedSlugs).toContain(pages[tab].slug);
});

test("the top bar names the whole shop or the project", () => {
  expect(scopeFor({ role: "owner", name: "Owner" }, "lots")).toBe(
    "ทุกโปรเจกต์",
  );
  expect(
    scopeFor({ role: "owner", name: "Owner" }, "sales", "เนิร์ดเนื้อ Delivery"),
  ).toBe("เนิร์ดเนื้อ Delivery");
  expect(
    scopeFor(
      { role: "branch", name: "สาขาศาลาแดง" },
      "sales",
      "เนิร์ดเนื้อ Delivery",
    ),
  ).toBe("สาขาศาลาแดง · เนิร์ดเนื้อ Delivery");
});

test("every address from before finds its page", () => {
  const moved = [
    [owner, "/owner/log", "/owner/history"],
    [owner, "/owner/daily-log", "/owner/history"],
    [owner, "/owner/lots", "/owner/smoked-lots"],
    [owner, "/owner/lots-document", "/owner/smoked-lots"],
    [owner, "/owner/cost-breakdown", "/owner/cost-analysis"],
    [owner, "/owner/feasibility", "/owner/break-even"],
    [owner, "/owner/nn-x-lm/lots", "/owner/smoked-lots"],
    [owner, "/owner/nn-x-lm/inventory", "/owner/inventory"],
    [owner, "/owner/nn-x-lm/settings", "/owner/settings"],
    [owner, "/owner/nn-x-lm/accounting", "/owner/accounting"],
    [owner, "/owner/nn-x-lm/overview", "/owner/delivery/overview"],
    [owner, "/owner/nn-x-lm/sales", "/owner/delivery/sales"],
    [owner, "/owner/nn-x-lm/stock", "/owner/delivery/stock"],
    [owner, "/owner/nn-x-lm/daily-log", "/owner/delivery/history"],
    [owner, "/owner/nn-x-lm/finance", "/owner/delivery/finance"],
    [owner, "/owner/nn-x-prg/finance", "/owner/paragon/finance"],
    [owner, "/owner/nn-x-prg/daily-log", "/owner/paragon/history"],
    [branch, "/branch/sales", "/branch/delivery/sales"],
    [branch, "/branch/stock", "/branch/delivery/stock"],
    [branch, "/branch/daily-log", "/branch/delivery/history"],
    [branch, "/branch/nn-x-lm/sales", "/branch/delivery/sales"],
    [branch, "/branch/nn-x-lm/daily-log", "/branch/delivery/history"],
  ] as const;
  for (const [account, path, to] of moved) {
    expect(movedTo(account, path), path).toBe(to);
    // The route gets the path without its account's part.
    expect(movedTo(account, path.split("/").slice(2).join("/")), path).toBe(to);
  }
  expect(movedTo(owner, "product")).toBeUndefined();
  expect(movedTo(owner, "sales")).toBeUndefined();
  expect(movedTo(branch, "inventory")).toBeUndefined();
  expect(movedTo(branch, "nn-x-lm/finance")).toBeUndefined();
});

test("each section has its own address, all on its page", () => {
  expect(sectionPath(owner, "accounting", "book")).toBe("/owner/accounting");
  for (const [tab, base, rest] of [
    ["accounting", "/owner/accounting", ["payables", "pl", "assets"]],
    ["stock", "/owner/inventory", ["orders", "history"]],
    ["menu", "/owner/menu-recipe", ["compare"]],
  ] as const) {
    expect(pathsOf(owner, tab)).toEqual([
      base,
      ...rest.map((s) => `${base}/${s}`),
    ]);
    for (const section of rest) {
      const path = `${base}/${section}`;
      expect(tabAt(owner, path)).toEqual({ tab, section });
      expect(sectionAt(owner, tab, path)).toBe(section);
    }
  }
  expect(sectionAt(owner, "accounting", "/owner/accounting")).toBe("book");
  expect(tabAt(owner, "/owner/accounting/book")).toBeUndefined();
  expect(tabAt(owner, "/owner/accounting/nothing")).toBeUndefined();
  expect(tabAt(owner, "/owner/inventory/overview")).toBeUndefined();
  expect(tabAt(owner, "/owner/smoked-lots/pl")).toBeUndefined();
  expect(tabAt(branch, "/branch/accounting/pl")).toBeUndefined();
  expect(tabAt(branch, "/branch/inventory/history")).toBeUndefined();
});

test("the Maintenance page sits under ระบบ after Settings, under `pnpm dev` on local SQLite only", async () => {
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
    expect(dev.pages.maintenance.section).toBe("ระบบ");
    expect(dev.navFor(branch)).not.toContain("maintenance");
    expect(dev.tabAt(owner, "/owner/maintenance")).toEqual({
      tab: "maintenance",
    });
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
