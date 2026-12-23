import { describe, expect, test } from "vitest";
import { accountById } from "@/lib/accounts";
import { fields } from "@/lib/forms";
import {
  barFor,
  groupOf,
  navFor,
  pagePath,
  pages,
  projectNav,
  tabAt,
  takesProject,
  type Tab,
} from "@/lib/nav";
import {
  live,
  liveEntries,
  mutate,
  newProjectSlug,
  projectName,
  projects,
  purgeBlock,
  purgeConfigRow,
  restoreConfigRow,
  shopProject,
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
    for (const tab of Object.keys(pages) as Tab[])
      expect(reservedSlugs).toContain(
        pagePath(owner, tab, "x").split("/").at(-1),
      );
    expect(newProjectSlug(seed.config, "Lots & Documents")).toBe(
      "lots-documents-2",
    );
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
    expect(pagePath(owner, "finance")).toBe("/owner/nn-x-delivery/finance");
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
    expect(tabAt(owner, "/owner/settings/finance")).toBe(undefined);
  });
});

/* System Restructure, 2026-12-23: production, stock and the log are the company's; every
 * project has its own Finance, Stock and Inventory. */
describe("the menu", () => {
  const manager = accountById("manager")!;
  const branch = accountById("saladaeng")!;
  const slug = "nerdnuea-x-iconsiam";
  const names = (tabs: Tab[]) => tabs.map((tab) => pages[tab].label);
  const central = (account: typeof owner) =>
    names(navFor(account).filter((tab) => !groupOf(account, tab)));

  test("the Owner's: the company's pages, Settings last, and each project's", () => {
    expect(central(owner)).toEqual([
      "Overview",
      "Lots & Documents",
      "Stock",
      "Inventory",
      "Daily Log",
      "Accounting",
      "Settings",
    ]);
    for (const project of [shopProject, "nn-x-prg", slug])
      expect(names(projectNav(owner, project))).toEqual([
        "Overview",
        "Finance",
        "Stock",
        "Inventory",
        "Settings",
      ]);
    expect(barFor(owner)).toEqual(["overview", "lots", "stock", "log"]);
  });
  test("the Manager's: no Overview, no central Settings, Settings of the shop's alone", () => {
    expect(central(manager)).toEqual([
      "Accounting",
      "Lots & Documents",
      "Stock",
      "Inventory",
      "Daily Log",
    ]);
    expect(names(projectNav(manager, shopProject))).toEqual([
      "Finance",
      "Stock",
      "Inventory",
      "Settings",
    ]);
    expect(names(projectNav(manager, slug))).toEqual([
      "Finance",
      "Stock",
      "Inventory",
    ]);
  });
  test("a branch's pages and addresses are as they were", () => {
    expect(central(branch)).toEqual([]);
    expect(projectNav(branch, "nn-x-prg")).toEqual([]);
    expect(
      projectNav(branch, shopProject).map((tab) => pagePath(branch, tab)),
    ).toEqual([
      "/branch/nn-x-delivery/sales",
      "/branch/nn-x-delivery/stock",
      "/branch/nn-x-delivery/inventory",
      "/branch/nn-x-delivery/daily-log",
    ]);
  });
  test("every page's address leads back to it, and no two share one", () => {
    for (const account of [owner, manager, branch]) {
      const paths = [
        ...navFor(account)
          .filter((tab) => !takesProject(tab))
          .map((tab) => [tab, ""] as const),
        ...[shopProject, "nn-x-prg", slug].flatMap((project) =>
          projectNav(account, project)
            .filter(takesProject)
            .map((tab) => [tab, project] as const),
        ),
      ].map(([tab, project]) => {
        const path = pagePath(account, tab, project);
        expect(tabAt(account, path)).toBe(tab);
        return path;
      });
      expect(new Set(paths).size).toBe(paths.length);
    }
    expect(pagePath(owner, "lots")).toBe("/owner/lots-documents");
    expect(tabAt(owner, "/owner/overview")).toBe("overview");
    for (const project of [shopProject, slug])
      expect(pagePath(owner, "projectOverview", project)).toBe(
        `/owner/${project}/overview`,
      );
    expect(tabAt(manager, `/manager/${slug}/overview`)).toBe(undefined);
    expect(pagePath(owner, "projectStock", slug)).toBe(
      `/owner/${slug}/inventory`,
    );
    expect(tabAt(owner, "/owner/stock")).toBe("meatStock");
    expect(tabAt(owner, "/owner/nn-x-delivery/stock")).toBe("projectMeatStock");
    expect(tabAt(owner, "/owner/lots-documents/stock")).toBe(undefined);
  });
  test("an address from before the restructure is no page", () => {
    for (const account of [owner, manager])
      for (const old of [
        "lots",
        "log",
        "nn-x-delivery/lots",
        "nn-x-delivery/daily-log",
        "nn-x-lm/lots",
        "nn-x-lm/daily-log",
        "nn-x-lm/finance",
        "nn-x-lm/stock",
      ])
        expect(tabAt(account, `${account.path}/${old}`)).toBe(undefined);
    for (const old of ["log", "nn-x-lm", "nn-x-lm/stock"])
      expect(tabAt(branch, `/branch/${old}`)).toBe(undefined);
  });
});

describe("a project's Settings: rename, delete, restore, delete for good", () => {
  const save = (
    db: Database,
    change: (p: ReturnType<typeof projects>[number]) => object,
    slug = "nn-x-prg",
    by = owner,
  ) =>
    mutate(
      db,
      by,
      "config",
      {
        projects: JSON.stringify(
          projects(db.config).map((p) =>
            p.slug === slug ? { ...p, ...change(p) } : p,
          ),
        ),
      },
      "",
      day,
    );
  const removed = save(seed, () => ({ removed: "1" }));
  const expenseOf = (db: Database) =>
    mutate(
      db,
      owner,
      "expense",
      {
        itemType: "การตลาด",
        item: "บูธ",
        amount: "100",
        status: "paid",
        purpose: "project",
        project: "nn-x-prg",
      },
      "",
      day,
    );
  const choices = (db: Database) =>
    fields("expense", db, owner, "", {})
      .find((f) => f.key === "project")!
      .options!.map((o) => o.value);

  test("a rename keeps the slug; a name another project holds is refused", () => {
    const db = save(seed, () => ({ name: "Paragon Pop-up" }));
    expect(projects(db.config)[1]).toEqual({
      slug: "nn-x-prg",
      name: "Paragon Pop-up",
    });
    expect(
      errorOf(() => save(seed, () => ({ name: "nerdnuea x delivery" }))),
    ).toMatch("มีรายการนี้อยู่แล้ว");
  });
  test("the shop's project may be renamed, never deleted", () => {
    const db = save(seed, () => ({ name: "NN Delivery" }), shopProject);
    expect(projectName(db.config, shopProject)).toBe("NN Delivery");
    expect(
      errorOf(() => save(seed, () => ({ removed: "1" }), shopProject)),
    ).toBe("ลบโปรเจกต์ของร้านไม่ได้");
  });
  test("a delete flags it removed: off the pickers, its name still shown", () => {
    expect(projects(removed.config)[1]).toEqual({
      slug: "nn-x-prg",
      name: "Nerdnuea x Paragon",
      removed: "1",
    });
    expect(live(projects(removed.config)).map((p) => p.slug)).toEqual([
      shopProject,
    ]);
    expect(choices(removed)).not.toContain("nn-x-prg");
    expect(projectName(removed.config, "nn-x-prg")).toBe("Nerdnuea x Paragon");
    // A new note may not name it.
    expect(errorOf(() => expenseOf(removed))).not.toBe("");
  });
  test("an edited note keeps its deleted project, by name", () => {
    const db = save(expenseOf(seed), () => ({ removed: "1" }));
    const note = db.entries.at(-2)!;
    const options = fields("expense", db, owner, "", note.values).find(
      (f) => f.key === "project",
    )!.options!;
    expect(options).toContainEqual({
      value: "nn-x-prg",
      label: "Nerdnuea x Paragon",
    });
  });
  test("restore brings it back", () => {
    const db = restoreConfigRow(removed, owner, "projects", "nn-x-prg", day);
    expect(projects(db.config)[1]).toEqual({
      slug: "nn-x-prg",
      name: "Nerdnuea x Paragon",
    });
  });
  test("delete for good: only a deleted project no note names", () => {
    expect(purgeBlock(seed, "projects", "nn-x-prg")).toBe(
      "ลบรายการนี้ก่อน จึงลบถาวรได้",
    );
    const used = save(expenseOf(seed), () => ({ removed: "1" }));
    expect(purgeBlock(used, "projects", "nn-x-prg")).toMatch("ลบถาวรไม่ได้");
    expect(
      errorOf(() => purgeConfigRow(used, owner, "projects", "nn-x-prg", day)),
    ).toMatch("ลบถาวรไม่ได้");
    expect(purgeBlock(removed, "projects", "nn-x-prg")).toBe(undefined);
    const db = purgeConfigRow(removed, owner, "projects", "nn-x-prg", day);
    expect(projects(db.config).map((p) => p.slug)).toEqual([shopProject]);
  });
  test("an edit that once named it, or an opening balance, blocks delete for good", () => {
    const withNote = expenseOf(seed);
    const note = withNote.entries.at(-1)!;
    const edited = mutate(
      withNote,
      owner,
      "entryEdit",
      { targetId: note.id, values: JSON.stringify({ project: shopProject }) },
      "",
      day,
    );
    // No live note names it now: only the edit's history does.
    expect(
      liveEntries(edited).some((e) => e.values.project === "nn-x-prg"),
    ).toBe(false);
    expect(
      purgeBlock(
        save(edited, () => ({ removed: "1" })),
        "projects",
        "nn-x-prg",
      ),
    ).toMatch("ลบถาวรไม่ได้");
    const opening = mutate(
      seed,
      owner,
      "config",
      {
        cashOpeningBalances: JSON.stringify([
          {
            id: "o1",
            date: day,
            amount: "100",
            purpose: "project",
            project: "nn-x-prg",
          },
        ]),
      },
      "",
      day,
    );
    expect(
      purgeBlock(
        save(opening, () => ({ removed: "1" })),
        "projects",
        "nn-x-prg",
      ),
    ).toMatch("ลบถาวรไม่ได้");
  });
  test("a live project is never dropped by a save", () => {
    expect(
      errorOf(() =>
        mutate(
          seed,
          owner,
          "config",
          { projects: JSON.stringify(projects(seed.config).slice(0, 1)) },
          "",
          day,
        ),
      ),
    ).toBe("โปรเจกต์: อ่านรายการไม่ได้");
  });
  test("the Manager may not rename or delete", () => {
    const manager = accountById("manager")!;
    for (const change of [() => ({ name: "X" }), () => ({ removed: "1" })])
      expect(errorOf(() => save(seed, change, "nn-x-prg", manager))).toBe(
        "บัญชีนี้ไม่มีสิทธิ์จดรายการนี้",
      );
  });
  test("its Settings page is /owner/<slug>/settings, the Owner's only", () => {
    expect(pagePath(owner, "projectConfig", "nn-x-prg")).toBe(
      "/owner/nn-x-prg/settings",
    );
    expect(tabAt(owner, "/owner/nn-x-prg/settings")).toBe("projectConfig");
    // The shop's project keeps its own Settings; a reserved slug is no project.
    expect(tabAt(owner, `/owner/${shopProject}/settings`)).toBe(
      "projectSettings",
    );
    expect(tabAt(owner, "/owner/settings")).toBe("settings");
    expect(tabAt(owner, "/owner/nn-x-lm/settings")).toBe(undefined);
    expect(tabAt(accountById("manager")!, "/manager/nn-x-prg/settings")).toBe(
      undefined,
    );
  });
});
