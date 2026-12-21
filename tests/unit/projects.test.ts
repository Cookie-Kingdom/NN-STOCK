import { describe, expect, test } from "vitest";
import { accountById } from "@/lib/accounts";
import { fields } from "@/lib/forms";
import { oldProjectPath, pagePath, pages, tabAt } from "@/lib/nav";
import {
  mutate,
  newProjectSlug,
  projectName,
  projects,
  reservedSlugs,
  seed,
  type Database,
} from "@/lib/store";

/* Projects by slug (2026-12-21): Nerdnuea x Delivery (once Nerdnuea x LINE MAN) and Paragon in the seed, and
 * the ones the Owner adds with 「สร้างโปรเจกต์」. */
const owner = accountById("owner")!;
const day = "2026-12-01";
const add = (db: Database, name: string, by = owner) =>
  mutate(
    db,
    by,
    "config",
    {
      projects: JSON.stringify([...projects(db.config), { name }]),
    },
    "",
    day,
  );
const errorOf = (run: () => unknown) => {
  try {
    run();
    return "";
  } catch (error) {
    return (error as Error).message;
  }
};

describe("a new project's slug", () => {
  test("its name in a-z 0-9 and dashes", () => {
    expect(newProjectSlug(seed.config, "  Nerdnuea x ICONSIAM! ")).toBe(
      "nerdnuea-x-iconsiam",
    );
  });
  test("a name with no a-z or 0-9 is project-<n>", () => {
    expect(newProjectSlug(seed.config, "บูธสยาม")).toBe("project-1");
    const db = add(seed, "บูธสยาม");
    expect(newProjectSlug(db.config, "งานวัด")).toBe("project-2");
  });
  test("never a slug a project or a page address holds", () => {
    expect(newProjectSlug(seed.config, "NN x Delivery")).toBe(
      "nn-x-delivery-2",
    );
    expect(newProjectSlug(seed.config, "Settings")).toBe("settings-2");
    expect(newProjectSlug(seed.config, "nn x lm")).toBe("nn-x-lm-2");
  });
  test("every page's address segment is reserved", () => {
    for (const { label } of Object.values(pages))
      expect(reservedSlugs).toContain(label.toLowerCase().replace(" ", "-"));
  });
});

describe("creating a project", () => {
  test("the Owner adds one: its slug from its name, the others kept", () => {
    const db = add(seed, "Nerdnuea x ICONSIAM");
    expect(projects(db.config)).toEqual([
      { slug: "nn-x-delivery", name: "Nerdnuea x Delivery" },
      { slug: "nn-x-prg", name: "Nerdnuea x Paragon" },
      { slug: "nerdnuea-x-iconsiam", name: "Nerdnuea x ICONSIAM" },
    ]);
    expect(projectName(db.config, "nerdnuea-x-iconsiam")).toBe(
      "Nerdnuea x ICONSIAM",
    );
    // A note names it by slug, as the ledger forms offer it.
    const expense = fields("expense", db, owner, "", {}).find(
      (f) => f.key === "project",
    )!;
    expect(expense.options?.map((o) => o.value)).toContain(
      "nerdnuea-x-iconsiam",
    );
  });
  test("a project named Delivery takes the free slug delivery", () => {
    expect(newProjectSlug(seed.config, "Delivery")).toBe("delivery");
    const db = add(seed, "Delivery");
    expect(projects(db.config).at(-1)).toEqual({
      slug: "delivery",
      name: "Delivery",
    });
  });
  test("only the Owner", () => {
    for (const id of ["manager", "saladaeng"] as const)
      expect(errorOf(() => add(seed, "X", accountById(id)!))).toBe(
        "บัญชีนี้ไม่มีสิทธิ์จดรายการนี้",
      );
  });
  test("refuses an empty name and a name a project holds, in any case", () => {
    expect(errorOf(() => add(seed, "  "))).toMatch("ยังไม่ได้ใส่ชื่อ");
    expect(errorOf(() => add(seed, " NERDNUEA X DELIVERY "))).toMatch(
      "มีรายการนี้อยู่แล้ว",
    );
  });
  test("refuses dropping a project or a slug made by hand that is an address", () => {
    const save = (rows: unknown[]) =>
      errorOf(() =>
        mutate(
          seed,
          owner,
          "config",
          { projects: JSON.stringify(rows) },
          "",
          day,
        ),
      );
    const kept = projects(seed.config);
    expect(save(kept.slice(1))).toBe("โปรเจกต์: อ่านรายการไม่ได้");
    expect(save([...kept, { slug: "settings", name: "S" }])).toBe(
      "โปรเจกต์: อ่านรายการไม่ได้",
    );
    expect(save([...kept, { slug: "Bad Slug", name: "S" }])).toBe(
      "โปรเจกต์: อ่านรายการไม่ได้",
    );
  });
  test("an unknown value shows as stored", () => {
    expect(projectName(seed.config, "Nerdnuea x LINE MAN")).toBe(
      "Nerdnuea x LINE MAN",
    );
  });
});

describe("a project's addresses", () => {
  test("Nerdnuea x Delivery's pages under /nn-x-delivery, another project's Finance under its slug", () => {
    expect(pagePath(owner, "lots")).toBe("/owner/nn-x-delivery/lots");
    expect(pagePath(owner, "projectFinance", "nn-x-prg")).toBe(
      "/owner/nn-x-prg/finance",
    );
    expect(tabAt(owner, "/owner/nn-x-delivery/finance")).toBe("finance");
    expect(tabAt(owner, "/owner/my-booth/finance")).toBe("projectFinance");
    expect(tabAt(accountById("manager")!, "/manager/nn-x-prg/finance")).toBe(
      "projectFinance",
    );
  });
  test("Nerdnuea x Delivery's and a reserved slug are never a project's Finance", () => {
    expect(tabAt(owner, "/owner/nn-x-delivery/finance")).toBe("finance");
    expect(tabAt(owner, "/owner/nn-x-lm/finance")).toBe(undefined);
    expect(oldProjectPath("/owner/nn-x-lm/finance")).toBe(
      "/owner/nn-x-delivery/finance",
    );
    expect(tabAt(owner, "/owner/settings/finance")).toBe(undefined);
  });
  test("Nerdnuea x Delivery's old address goes to the same page", () => {
    expect(oldProjectPath("/owner/nn-x-lm/daily-log")).toBe(
      "/owner/nn-x-delivery/daily-log",
    );
    expect(oldProjectPath("/branch/nn-x-lm")).toBe("/branch/nn-x-delivery");
    expect(oldProjectPath("/owner/settings")).toBe("/owner/settings");
  });
});
