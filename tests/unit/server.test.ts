import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { accountById } from "@/lib/accounts";
import { today } from "@/lib/format";
import {
  appendState,
  loadState,
  openLocalDb,
  readState,
  replaceState,
  saveState,
} from "@/lib/local-db.server";
import { branchScope, scopeDatabase } from "@/lib/role-scope";
import {
  branchItem,
  meatTypeOf,
  rawMeatTypeOf,
  mutate,
  type Database,
  type Entry,
  type EntryKind,
  type Values,
} from "@/lib/store";
import { sampleData } from "@/lib/store/demo";

/* The server side of the local SQLite mode (what e2e runs on), and its parity with the migrations
 * (20261002000004, 20261002000005): the same state and cases as supabase/tests/v2_app_state_test.sql, read from
 * that file by their dollar-quote tags. */
const owner = accountById("owner")!;
const saladaeng = accountById("saladaeng")!;
const minburi = accountById("minburi")!;
const stored = (payload: Database) => {
  const db = openLocalDb(":memory:");
  replaceState(db, payload);
  return db;
};
const tagged = (file: string, tag: string) =>
  JSON.parse(readFileSync(file, "utf8").split(`$${tag}$`)[1]);
const sqlTest = "supabase/tests/v2_app_state_test.sql";
/** A copy without `config.projects`, which names every point of sale. */
const withoutProjects = (db: Database) => ({
  ...db,
  config: { ...db.config, projects: "" },
});

test("branch projection keeps cooked output, aggregates SO receipts and preserves legacy balances", () => {
  const state: Database = tagged(
    "supabase/tests/raw_cooked_scope_test.sql",
    "raw_cooked_state",
  );
  const projected = scopeDatabase(state, ["มีนบุรี"]);
  expect(projected.lots[0].values).toEqual({
    meatType: "meat",
    outputMeatType: "meat-cooked",
  });
  expect(projected.lots[1].values).toEqual({
    meatType: "meat",
    outputMeatType: "meat-cooked",
  });
  expect(projected.lots[2].values).toEqual({ meatType: "meat" });
  expect(rawMeatTypeOf(projected.lots[0])).toBe("meat");
  expect(meatTypeOf(projected.lots[0])).toBe("meat-cooked");
  expect(meatTypeOf(projected.lots[2])).toBe("meat");
  for (const db of [state, projected]) {
    expect(
      branchItem(db, "มีนบุรี", "meat-cooked", "2026-09-01").remaining,
    ).toBe(25);
    expect(branchItem(db, "มีนบุรี", "meat", "2026-09-01").remaining).toBe(3);
  }
  expect(scopeDatabase(state, ["ศาลาแดง"]).entries).toEqual([]);
});

test("branchScope equals the rule JSON in the migration", () => {
  expect(branchScope).toEqual(
    // The file that last defined app_state_scope_rules().
    tagged("supabase/migrations/20261213000000_project_points.sql", "rules"),
  );
});

test("branches cannot create or rename catalogue rows, while historical rows still load and undo", () => {
  const historical: Entry = {
    id: "historical-stock-item",
    kind: "stockItem",
    role: "branch",
    lotId: "",
    branch: "ศาลาแดง",
    date: "2026-09-10",
    at: "",
    values: {
      id: "old-material",
      name: "ถุงเดิม",
      unit: "ถุง",
      sku: "SKU-0999",
    },
  };
  const sample = sampleData(today());
  const db = stored({ ...sample, entries: [...sample.entries, historical] });
  expect(loadState(db, minburi).payload.entries).toContainEqual(historical);
  const append = (entry: Entry) =>
    appendState(db, saladaeng, [entry], [], readState(db).revision);
  const before = readState(db);
  expect(() => append({ ...historical, id: "new-stock-item" })).toThrow(
    "Entry kind is not allowed for this account",
  );
  expect(() =>
    append({
      ...historical,
      id: "rename-stock-item",
      kind: "entryEdit",
      values: { targetId: historical.id, "to.name": "ชื่อใหม่" },
    }),
  ).toThrow("Edit target is not an entry of this branch");
  expect(readState(db)).toEqual(before);
  append({
    ...historical,
    id: "delete-stock-item",
    kind: "void",
    values: { targetId: historical.id },
  });
  append({
    ...historical,
    id: "restore-stock-item",
    kind: "void",
    values: { targetId: "delete-stock-item" },
  });
  expect(
    loadState(db, minburi).payload.entries.map((entry) => entry.id),
  ).toContain("restore-stock-item");
});

test("the Owner's copy is whole, and nobody signed out gets one", () => {
  const sample = sampleData(today());
  const db = stored(sample);
  expect(loadState(db, owner).payload).toEqual(sample);
  expect(() => loadState(db, null)).toThrow("Authentication required");
});

test("a branch's copy holds its own entries and the cut-down stock lines, nothing else", () => {
  const sample = sampleData(today());
  const { payload } = loadState(stored(sample), minburi);
  expect(payload.entries.filter((e) => e.role === "branch")).toEqual(
    sample.entries.filter((e) => e.role === "branch" && e.branch === "มีนบุรี"),
  );
  // What the Owner bought for it: what and how many, no amount, payer or detail.
  // The Owner's counts there arrive cut down too: what, which SKU, where, how many.
  for (const e of payload.entries.filter((e) => e.kind === "stockAdjust"))
    expect(Object.keys(e.values).sort()).toEqual([
      "item",
      "qty",
      "sku",
      "warehouse",
    ]);
  expect(
    payload.entries
      .filter(
        (e) =>
          e.role !== "branch" &&
          e.kind !== "stockAdjust" &&
          e.kind !== "transfer",
      )
      .map((e) => e.values),
  ).toEqual([
    {
      category: "ingredient",
      item: "ing-chili",
      qty: "200",
      branch: "มีนบุรี",
    },
  ]);
  // The transfer the sample sent it (received short): the branch receives it, so it is whole.
  expect(
    payload.entries
      .filter((e) => e.kind === "transfer")
      .map((e) => [e.values.to, e.values.qty]),
  ).toEqual([["มีนบุรี", "3"]]);
  expect(payload.lots.map((lot) => lot.kind)).toEqual([
    "shipment",
    "shipment",
    "shipment",
  ]);
  // Every key of the scope the sample saved (not `unitCosts`: only the Owner's save stamps it).
  expect(Object.keys(payload.config).sort()).toEqual(
    branchScope.configKeys.filter((key) => key in sample.config).sort(),
  );
  expect(sample.config.unitCosts).toBeUndefined();
  // Of the branches that count raw rice it is told its own alone (the sample: ศาลาแดง only).
  expect(payload.config.rawRiceBranches).toBe("[]");
  expect(loadState(stored(sample), saladaeng).payload.config).toMatchObject({
    rawRiceBranches: '["ศาลาแดง"]',
  });
  // The project list names every point (the sidebar reads it); nothing else names the other.
  expect(JSON.stringify(withoutProjects(payload))).not.toContain("ศาลาแดง");
});

test("a branch pays only in its four categories, and saves only by appending", () => {
  const db = stored(sampleData(today()));
  const { payload, revision } = loadState(db, saladaeng);
  const pay = (category: string): Entry => ({
    id: crypto.randomUUID(),
    kind: "pay",
    role: "branch",
    lotId: "",
    branch: "ศาลาแดง",
    date: today(),
    at: "",
    values: { category, amount: "10" },
  });
  for (const category of ["meat", "payroll", "rent"])
    expect(() =>
      appendState(db, saladaeng, [pay(category)], [], revision),
    ).toThrow("Payment category is not allowed for this account");
  expect(() => saveState(db, saladaeng, payload, revision)).toThrow(
    "Branch accounts save through append_entries",
  );
  expect(
    appendState(db, saladaeng, [pay("transport")], [], revision).revision,
  ).toBe(revision + 1);
});

test("the JS ports give what the SQL test expects on the same state and cases", () => {
  const state: Database = tagged(sqlTest, "state");
  const withValues = (id: string, values: Values) => ({
    ...state.entries.find((e) => e.id === id)!,
    values,
  });

  // scope_app_state
  const branchSees: [string, Values][] = tagged(sqlTest, "branch");
  const scoped = scopeDatabase(state, ["มีนบุรี"]);
  expect(scoped.entries).toEqual(
    branchSees.map(([id, values]) => withValues(id, values)),
  );
  expect(scoped.lots).toEqual([
    { ...state.lots[1], config: { packKg: "0.12" }, values: { note: "x" } },
    state.lots[2],
  ]);
  expect(scoped.config).toEqual({
    packKg: "0.12",
    materialList: "[]",
    rawRiceBranches: '["มีนบุรี"]',
    boxRecipe: "[]",
    products: '[{"id":"box","name":"กล่องมาตรฐาน","items":[]}]',
    productMoney: '[{"id":"box","price":"350","cost":"25"}]',
    meatTypes: '[{"id":"meat","name":"เนื้อ"}]',
    ingredientList:
      '[{"id":"ing-1","code":"ING-0001","name":"ข้าวเหนียว","unit":"กก."}]',
  });
  // Nothing names the other branch but its rows of the shared material list (si, siv), and a
  // transfer the Owner re-addressed between the two (t8, t8e, t9, t9e), whole as every transfer.
  const shared = ["si", "siv", "t8", "t8e", "t9", "t9e"];
  expect(
    JSON.stringify({
      ...scoped,
      entries: scoped.entries.filter((e) => !shared.includes(e.id)),
    }),
  ).not.toContain("ศาลาแดง");
  expect(scoped.entries.map((e) => e.id)).not.toContain("d2");
  expect(scoped.entries.map((e) => e.id)).not.toContain("op2");
  expect(scopeDatabase(state, ["ศาลาแดง"]).config.rawRiceBranches).toBe(
    '["ศาลาแดง"]',
  );
  expect(scopeDatabase(state, []).config.rawRiceBranches).toBe("[]");
  expect(
    scopeDatabase(
      { ...state, config: { ...state.config, rawRiceBranches: "x" } },
      ["มีนบุรี"],
    ).config,
  ).not.toHaveProperty("rawRiceBranches");
  expect(scopeDatabase(state, []).entries).toEqual([]);

  const db = stored(state);
  expect(loadState(db, minburi).payload).toEqual(scoped);
  const errorOf = (save: () => unknown) => {
    try {
      save();
      return "";
    } catch (error) {
      return (error as Error).message;
    }
  };

  // append_entries, as มีนบุรี
  const appends: [string, EntryKind, string, Values, string][] = tagged(
    sqlTest,
    "appends",
  );
  for (const [id, kind, lotId, values, error] of appends) {
    const entry = {
      id,
      kind,
      role: "branch",
      lotId,
      branch: "มีนบุรี",
      date: "2026-09-10",
      values,
    };
    expect(
      errorOf(() =>
        appendState(db, minburi, [entry], [], readState(db).revision),
      ),
      JSON.stringify([id, kind, values]),
    ).toBe(error);
  }
  expect(
    loadState(db, minburi)
      .payload.entries.map((e) => e.id)
      .join(),
  ).toBe(
    "s1,r1,r0,ov,m0,ps,pse,psv,pb,oe,mc,xe,xee,t1,t3,t3e,t5,t6,t7,t8,t8e,t9,t9e,t4,tv,d1,op1,si,siv,a1,a2,a3,a4,e1,e2,v1,v2,v3,a5,a6,a10,a7,a8,e3,e4",
  );

  const log = readState(db).payload.entries;
  expect(log.slice(0, state.entries.length)).toEqual(state.entries);
  expect(
    log
      .slice(state.entries.length)
      .map((e) => e.id)
      .join(),
  ).toBe("a1,a2,a3,a4,e1,e2,v1,v2,v3,v4,a5,a6,a10,a7,a8,e3,e4");
});

test("a branch appends only its own branch's kinds, the centre jots its notes only stamped for it and changes any, and what the centre buys for it reaches it alone", () => {
  const db = stored(sampleData(today()));
  const { revision } = loadState(db, saladaeng);
  const entry = (over: Partial<Entry>): Entry => ({
    id: crypto.randomUUID(),
    kind: "daily",
    role: "branch",
    lotId: "",
    branch: "ศาลาแดง",
    date: today(),
    at: "",
    values: { sheet: "meat", "used.meat": "5" },
    ...over,
  });
  const refused: [Partial<Entry>, string][] = [
    [{ branch: "มีนบุรี" }, "Entry branch does not match signed-in account"],
    [{ role: "owner" }, "Entry role does not match signed-in account"],
    [{ actor: "owner" }, "Entry actor does not match signed-in account"],
    [{ kind: "purchase" }, "Entry kind is not allowed for this account"],
    [{ kind: "config" }, "Entry kind is not allowed for this account"],
    [{ kind: "stockItem" }, "Entry kind is not allowed for this account"],
    [{ kind: "closeDay" }, "Entry kind is not allowed for this account"],
    // The counts are retired: a branch's stock is its daily sheet.
    [{ kind: "meatCount" }, "Entry kind is not allowed for this account"],
    [{ kind: "materials" }, "Entry kind is not allowed for this account"],
    [{ lotId: "nope" }, "Entry lot does not exist"],
    [{ date: "2999-01-01" }, "Entry date is invalid or after today"],
  ];
  for (const [over, message] of refused)
    expect(
      () => appendState(db, saladaeng, [entry(over)], [], revision),
      JSON.stringify(over),
    ).toThrow(message);
  expect(() =>
    appendState(db, saladaeng, [entry({})], [{ id: "x" }], revision),
  ).toThrow("Only an owner can change lots");
  expect(() => appendState(db, owner, [entry({})], [], revision)).toThrow(
    "Only branch accounts append entries",
  );
  expect(() => appendState(db, null, [entry({})], [], revision)).toThrow(
    "Authentication required",
  );
  // A stale revision (another device saved first) is refused, not merged.
  expect(() =>
    appendState(db, saladaeng, [entry({})], [], revision - 1),
  ).toThrow("State changed on another device. Reload and try again.");
  expect(readState(db).revision).toBe(revision);

  // A branch's notes are the branch's to jot: the Owner jots one only stamped "owner" for a
  // real branch (2026-12-12).
  const copy = loadState(db, owner);
  const full = copy.payload;
  const noteId = full.entries.find((e) => e.role === "branch")!.id;
  const change = (kind: EntryKind, targetId: string, id?: string) =>
    entry({
      kind,
      role: "owner",
      branch: "",
      values: { targetId },
      ...(id ? { id } : {}),
    });
  const centre: [Entry[], string][] = [
    [
      [entry({ branch: "มีนบุรี" })],
      "Only a branch account writes a branch's notes",
    ],
    [
      [entry({ kind: "opening", branch: "มีนบุรี" })],
      "Only a branch account writes a branch's notes",
    ],
    [
      [entry({ kind: "stockItem", branch: "มีนบุรี" })],
      "Only a branch account writes a branch's notes",
    ],
    // Recorded for a branch (2026-12-12), it must name a real one.
    [
      [entry({ branch: "ครัวกลาง", actor: "owner" })],
      "Entry branch is not a branch",
    ],
    [[entry({ branch: "", actor: "owner" })], "Entry branch is not a branch"],
  ];
  for (const [added, message] of centre)
    expect(
      () =>
        saveState(
          db,
          owner,
          { ...full, entries: [...full.entries, ...added] },
          copy.revision,
        ),
      JSON.stringify(added),
    ).toThrow(message);
  expect(readState(db).revision).toBe(revision);
  // A branch's note the Owner records for it (actor "owner", 2026-12-12) it saves.
  const recorded = stored(full);
  const forBranch = entry({ branch: "มีนบุรี", actor: "owner" });
  saveState(
    recorded,
    owner,
    { ...full, entries: [...full.entries, forBranch] },
    readState(recorded).revision,
  );
  expect(readState(recorded).payload.entries.at(-1)).toEqual(forBranch);
  // Its edits, deletes and undos of a branch's note it saves (2026-11-29).
  const changed = stored(full);
  for (const added of [
    [change("entryEdit", noteId)],
    [change("void", noteId, "ov")],
    [change("void", "ov")],
  ])
    saveState(
      changed,
      owner,
      {
        ...full,
        entries: [...readState(changed).payload.entries, ...added],
      },
      readState(changed).revision,
    );
  expect(readState(changed).payload.entries.length).toBe(
    full.entries.length + 3,
  );

  // V2-PAY-05: the Owner still buys for มีนบุรี.
  const next = mutate(
    full,
    owner,
    "pay",
    {
      category: "packaging",
      amount: "500",
      item: "m1",
      qty: "50",
      branch: "มีนบุรี",
      payer: "บริษัท",
    },
    "",
    today(),
  );
  saveState(db, owner, next, copy.revision);
  const added = (account: typeof minburi) =>
    loadState(db, account)
      .payload.entries.slice(-1)
      .map((e) => [e.kind, e.values]);
  expect(added(minburi)).toEqual([
    // For stock only: no amount, no payer.
    [
      "pay",
      { category: "packaging", item: "m1", qty: "50", branch: "มีนบุรี" },
    ],
  ]);
  expect(
    JSON.stringify(withoutProjects(loadState(db, saladaeng).payload)),
  ).not.toContain("มีนบุรี");
});

test("the Owner saves an archive of a PO and its Unarchive; no branch receives either", () => {
  const db = stored(sampleData(today()));
  const copy = loadState(db, owner);
  const lotId = copy.payload.lots.find((lot) => lot.kind === "shipment")!.id;
  let next = mutate(
    copy.payload,
    owner,
    "archive",
    { targetLotId: lotId },
    lotId,
    today(),
  );
  const archive = next.entries.at(-1)!;
  next = mutate(next, owner, "void", { targetId: archive.id }, "", today());
  saveState(db, owner, next, copy.revision);
  expect(loadState(db, owner).payload.entries.slice(-2)).toEqual(
    next.entries.slice(-2),
  );
  for (const account of [saladaeng, minburi])
    expect(
      loadState(db, account).payload.entries.filter(
        (e) => e.kind === "archive" || e.values.targetId === archive.id,
      ),
    ).toEqual([]);
});

test("the Owner's changes of a branch's notes and its adjustment at the branch reach that branch (as in the SQL test)", () => {
  const state: Database = tagged(sqlTest, "state");
  const db = stored(state);
  const change = (id: string, kind: EntryKind, values: Values): Entry => ({
    id,
    kind,
    role: "owner",
    lotId: "",
    branch: kind === "stockAdjust" ? "มีนบุรี" : "",
    date: "2026-09-10",
    at: "",
    values,
  });
  const added = [
    change("o5", "entryEdit", {
      targetId: "d1",
      targetKind: "daily",
      "to.used.meat": "9",
    }),
    change("o6", "void", { targetId: "si", targetKind: "stockItem" }),
    change("o7", "void", { targetId: "oe", targetKind: "entryEdit" }),
    change("o8", "void", { targetId: "ov", targetKind: "void" }),
    change("o9", "stockAdjust", {
      item: "โต๊ะ",
      itemName: "โต๊ะ",
      sku: "SKU-0012",
      warehouse: "มีนบุรี",
      qty: "-1",
      note: "นับจริง",
    }),
  ];
  saveState(
    db,
    owner,
    { ...state, entries: [...state.entries, ...added] },
    readState(db).revision,
  );
  const seen = loadState(db, minburi).payload.entries;
  expect(seen.slice(-5).map((e) => e.id)).toEqual([
    "o5",
    "o6",
    "o7",
    "o8",
    "o9",
  ]);
  expect(seen.at(-1)!.values).toEqual({
    item: "โต๊ะ",
    sku: "SKU-0012",
    warehouse: "มีนบุรี",
    qty: "-1",
  });
});

test("points of sale: the JS ports give what project_points_test.sql expects (a booth account, counts, work days, sales)", () => {
  const file = "supabase/tests/project_points_test.sql";
  const state: Database = tagged(file, "pp_state");
  const booth = accountById("pt-1")!;
  expect(booth).toMatchObject({
    role: "branch",
    branch: "pt-1",
    homeTab: "sales",
  });

  const sees: [string, Values][] = tagged(file, "pp_sees");
  const scoped = scopeDatabase(state, ["pt-1"]);
  expect(scoped.entries).toEqual(
    sees.map(([id, values]) => ({
      ...state.entries.find((e) => e.id === id)!,
      values,
    })),
  );
  // Every setting but the company's name: the projects (no rent), the staff list (no pay), the prices.
  const { staffList, projects } = tagged(file, "pp_config");
  expect({
    ...scoped.config,
    staffList: JSON.parse(scoped.config.staffList),
    projects: JSON.parse(scoped.config.projects),
  }).toEqual({ ...state.config, companyName: undefined, staffList, projects });
  expect(
    scopeDatabase({ ...state, config: { staffList: "x", projects: "y" } }, [
      "pt-1",
    ]).config,
  ).toEqual({ staffList: "[]", projects: "[]" });

  const db = stored(state);
  expect(loadState(db, booth).payload).toEqual(scoped);
  const errorOf = (save: () => unknown) => {
    try {
      save();
      return "";
    } catch (error) {
      return (error as Error).message;
    }
  };
  const appends: [string, EntryKind, string, Values, string, string?][] =
    tagged(file, "pp_appends");
  for (const [id, kind, lotId, values, error, date] of appends) {
    const entry = {
      id,
      kind,
      role: "branch",
      lotId,
      branch: "pt-1",
      date: date ?? "2026-12-05",
      values,
    };
    expect(
      errorOf(() =>
        appendState(db, booth, [entry], [], readState(db).revision),
      ),
      JSON.stringify([id, kind, values]),
    ).toBe(error);
  }
  const log = readState(db).payload.entries;
  expect(
    log
      .slice(state.entries.length)
      .map((e) => e.id)
      .join(),
  ).toBe("k1,k2,k3,k4,k5,k6,k7");

  // The Owner records a note for a point of its config.projects, not another.
  const full = readState(db).payload;
  const recorded = (branch: string): Entry => ({
    id: "o1",
    kind: "stockCount",
    role: "branch",
    actor: "owner",
    lotId: "",
    branch,
    date: "2026-12-05",
    at: "",
    values: { place: branch },
  });
  const save = (branch: string) =>
    errorOf(() =>
      saveState(
        db,
        owner,
        { ...full, entries: [...full.entries, recorded(branch)] },
        readState(db).revision,
      ),
    );
  expect(save("pt-9")).toBe("Entry branch is not a branch");
  expect(save("pt-1")).toBe("");
});
