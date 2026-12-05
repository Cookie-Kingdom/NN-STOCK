import { expect, test } from "vitest";
import { navFor, pagePath, pages, tabAt } from "@/lib/nav";

const owner = { path: "/owner", role: "owner" } as const;

test("Product is an owner page outside every project", () => {
  expect(navFor(owner)).toContain("product");
  expect(navFor(owner)).not.toContain("projectSettings");
  expect(pages.product.group).toBeUndefined();
  expect(pagePath(owner, "product")).toBe("/owner/product");
  expect(tabAt(owner, "/owner/product")).toBe("product");
  expect(navFor({ role: "branch" })).not.toContain("product");
  expect(pagePath(owner, "settings")).toBe("/owner/settings");
});
