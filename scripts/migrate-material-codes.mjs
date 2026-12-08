import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";

/* One-off: the old SKU- materials move to MAT-, all in one save (append-only: saved history
 * may not change, and the Owner may not write a note with role "branch").
 * `migrateMaterialCodes`: one Owner `config` note writes the final list, each old row replaced
 * in its place by a new one (new id, MAT-<same number>, or the next free MAT- number on a
 * clash; same name and unit) and the old rows dropped; the branches' `stockItem` notes are
 * folded into it. Each live note naming an old code gets a copy through `mutate` (its code
 * found by name in the new list), then the original is deleted through `mutate` ("void").
 * `analyseMaterialCodes` reports what is touched.
 *
 *   node scripts/migrate-material-codes.mjs                       dry-run (read-only)
 *   node scripts/migrate-material-codes.mjs --apply --revision=N  save over revision N
 *   add --local[=file] for the local SQLite database (default .local/app.db) instead of prod:
 *   the move in place, ids kept (`renameMaterialCodesInPlace`)
 */

const isOldCode = (code) => /^SKU-\d+$/.test(code ?? "");
const isCodeKey = (key) => key === "sku" || key.endsWith(".sku");
const isImportedKey = (key) =>
  key === "importedAccounting" || key.endsWith(".importedAccounting");
/** Keys whose value is another entry's id. */
const linkKeys = ["targetId", "transferId", "dispatchId", "payableId"];
const count = (list, key) =>
  list.reduce((all, item) => {
    const k = key(item);
    all[k] = (all[k] ?? 0) + 1;
    return all;
  }, {});

/** What moving the old SKU- materials to MAT- would touch in `payload` (`store`: the app's
 *  store module, for the live notes and the lists as read). Pure: changes nothing. */
export function analyseMaterialCodes(store, payload) {
  const materials = store.materialList(payload);
  const old = materials.filter((m) => isOldCode(m.code));
  const codes = new Set(old.map((m) => m.code));
  const ids = new Set(old.map((m) => m.id));
  const live = store.liveEntries(payload).filter((e) => e.kind !== "config");
  const reasons = (e) => {
    const why = [];
    for (const [key, value] of Object.entries(e.values)) {
      if (isCodeKey(key) && codes.has(value)) why.push(`code:${key}`);
      else if (isImportedKey(key) && value) {
        try {
          if (codes.has(JSON.parse(value)?.sku)) why.push(`code:${key}`);
        } catch {}
      }
      const dot = key.lastIndexOf(".");
      if (dot > 0 && ids.has(key.slice(dot + 1)))
        why.push(`id:${key.slice(0, dot)}.<id>`);
      else if (!isCodeKey(key) && ids.has(value)) why.push(`id:${key}`);
    }
    return [...new Set(why)];
  };
  // A `stockItem` note is folded into the list by the Owner's list save (`materialListAfter`):
  // no reader lays it over again, so it needs no copy.
  const inert = new Set(
    payload.entries.filter((e) => e.kind === "stockItem").map((e) => e.id),
  );
  const named = live
    .map((e) => ({ e, why: reasons(e) }))
    .filter((x) => x.why.length);
  const affected = named.filter((x) => !inert.has(x.e.id));
  const affectedIds = new Set(affected.map((x) => x.e.id));
  // Every entry, deleted ones and edits included, that names an affected note by id.
  const links = payload.entries.flatMap((e) =>
    Object.entries(e.values)
      .filter(
        ([key, value]) =>
          affectedIds.has(value) && (linkKeys.includes(key) || key !== "id"),
      )
      .map(([key, value]) => ({
        kind: e.kind,
        key,
        live: !store.isVoided(payload, e.id),
        to: payload.entries.find((t) => t.id === value)?.kind,
      })),
  );
  const config = payload.config ?? {};
  const products = store
    .products(config)
    .filter((p) => [...p.items.keys()].some((id) => ids.has(id)));
  const minimums = Object.keys(store.stockMinimums(config)).filter((key) =>
    ids.has(key.slice(key.indexOf("|") + 1)),
  );
  const skuNamed = (() => {
    try {
      return JSON.parse(config.skuNames || "[]").filter((r) =>
        codes.has(r?.sku),
      ).length;
    } catch {
      return 0;
    }
  })();
  const noteKinds = new Set(store.noteKinds);
  const blockers = [];
  const byBranch = affected.filter((x) => x.e.role === "branch");
  if (byBranch.length)
    blockers.push({
      what: "notes with role branch (the Owner may not write a copy)",
      byKind: count(byBranch, (x) => x.e.kind),
    });
  const retired = affected.filter((x) => !noteKinds.has(x.e.kind));
  if (retired.length)
    blockers.push({
      what: "retired kinds (mutate refuses a new one)",
      byKind: count(retired, (x) => x.e.kind),
    });
  if (products.length || minimums.length)
    blockers.push({
      what: "settings naming an old row by id (a new row has a new id)",
      products: products.map((p) => p.name),
      stockMinimums: minimums.length,
    });
  // An edit or a delete of a note to copy is settled by the copy (live values) and the
  // delete of the original; any other live link would point at a deleted note.
  const liveLinks = links.filter(
    (l) => l.live && l.kind !== "entryEdit" && l.kind !== "void",
  );
  if (liveLinks.length)
    blockers.push({
      what: "live entries naming a note to copy by id (would point at the deleted original)",
      byKindKey: count(liveLinks, (l) => `${l.kind}.${l.key} -> ${l.to}`),
    });
  return {
    materials: materials.length,
    oldMaterials: old.map((m) => ({
      id: m.id,
      code: m.code,
      name: m.name,
      removed: !!m.removed,
    })),
    stockItemsFoldedNotCopied: count(
      named.filter((x) => inert.has(x.e.id)),
      (x) => `${x.e.kind}/${x.e.role}`,
    ),
    notesToCopy: affected.length,
    notesByKindRole: count(affected, (x) => `${x.e.kind}/${x.e.role}`),
    notesByReason: count(
      affected.flatMap((x) => x.why),
      (why) => why,
    ),
    links: count(
      links,
      (l) => `${l.kind}.${l.key} -> ${l.to}${l.live ? "" : " (deleted)"}`,
    ),
    settings: {
      productsNamingOldIds: products.map((p) => p.name),
      stockMinimumsNamingOldIds: minimums.length,
      skuNamesRowsNamingOldCodes: skuNamed,
      skuHigh: config.skuHigh ?? "",
    },
    blockers,
  };
}

const owner = { role: "owner" };
const reasonText = "Material code SKU- → MAT-";
const matNumber = (code = "") => Number(/^MAT-(\d+)$/.exec(code)?.[1] ?? 0);
const matText = (n) => `MAT-${String(n).padStart(4, "0")}`;
/** A note's values with any old code swapped for its new one, and any old row id (a value,
 *  as a payment's `item`, or a key's `.<id>` end) for the new row's. */
const swapped = (values, codes, ids) =>
  Object.fromEntries(
    Object.entries(values).map(([key, value]) => {
      const dot = key.lastIndexOf(".");
      if (dot > 0 && ids[key.slice(dot + 1)])
        key = `${key.slice(0, dot)}.${ids[key.slice(dot + 1)]}`;
      if (isCodeKey(key) && codes[value]) return [key, codes[value]];
      if (!isCodeKey(key) && ids[value]) return [key, ids[value]];
      if (isImportedKey(key) && value)
        try {
          const original = JSON.parse(value);
          if (codes[original?.sku])
            return [
              key,
              JSON.stringify({ ...original, sku: codes[original.sku] }),
            ];
        } catch {}
      return [key, value];
    }),
  );
const namesOld = (values, codes, ids) =>
  JSON.stringify(swapped(values, codes, ids)) !== JSON.stringify(values);

/** The material list of `payload`, its old SKU- rows and the MAT- code each moves to:
 *  MAT-<same number>, or past the highest MAT- held (a material's or stamped on a note). */
function planCodes(store, payload) {
  const materials = store.materialList(payload);
  const old = materials.filter((m) => isOldCode(m.code));
  const held = new Set(
    [...materials.map((m) => m.code), ...store.stampedCodes(payload)].filter(
      (code) => matNumber(code) > 0,
    ),
  );
  const codes = Object.create(null);
  const clashed = [];
  for (const m of old) {
    const want = `MAT-${m.code.slice(4)}`;
    if (held.has(want)) clashed.push(m);
    else {
      codes[m.code] = want;
      held.add(want);
    }
  }
  let high = Math.max(0, ...[...held].map(matNumber));
  for (const m of clashed) codes[m.code] = matText(++high);
  return { materials, old, codes, clashed };
}

/** Pushes to `check` whatever figure the move changed: each old material's stock lines and
 *  balances (its id after: `idAfter`), every other stock line, ledger, monthly and supplier
 *  totals, and the payload size (returned). */
function checkFigures(store, before, next, old, codes, idAfter, date, check) {
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const linesOf = (db) =>
    new Map(store.stockLines(db, date).map((l) => [l.sku, l]));
  const linesBefore = linesOf(before);
  const linesAfter = linesOf(next);
  for (const m of old) {
    const a = linesBefore.get(m.code);
    const b = linesAfter.get(codes[m.code]);
    check(
      same(
        { at: b?.at, inTransit: b?.inTransit },
        { at: a?.at, inTransit: a?.inTransit },
      ),
      `Stock lines of ${m.code} changed`,
    );
    check(
      same(
        store.itemBalances(next, idAfter(m), date),
        store.itemBalances(before, m.id, date),
      ),
      `Balances of ${m.code} changed`,
    );
  }
  for (const [sku, line] of linesBefore)
    if (!codes[sku])
      check(same(linesAfter.get(sku)?.at, line.at), `Stock of ${sku} changed`);
  const ledgerTotals = (db) => {
    const t = Object.create(null);
    for (const r of store.ledgerRows(db)) {
      const k = `${r.direction}/${r.status}`;
      t[k] ??= { rows: 0, paid: 0, poAmount: 0 };
      t[k].rows++;
      t[k].paid += r.paid ?? 0;
      t[k].poAmount += r.poAmount ?? 0;
    }
    return t;
  };
  check(
    same(ledgerTotals(next), ledgerTotals(before)),
    "Ledger totals changed",
  );
  for (const month of new Set(before.entries.map((e) => e.date.slice(0, 7))))
    check(
      same(store.monthPl(next, month), store.monthPl(before, month)),
      `Monthly totals of ${month} changed`,
    );
  check(
    same(store.supplierBalances(next), store.supplierBalances(before)),
    "Supplier balances changed",
  );
  const payloadBytes = Buffer.byteLength(JSON.stringify(next));
  check(payloadBytes <= 2097152, "Payload exceeds RPC limit");
  return payloadBytes;
}

/** The payload with every old SKU- material moved to MAT- (pure: `payload` is not changed),
 *  the delete notes dated `date`, and what moved. `store`: the app's store module with
 *  `stampedCodes` (model.ts) and `itemBalances` (ledger.ts). Throws when a check fails. */
export function migrateMaterialCodes(store, payload, date) {
  const before = payload;
  // A branch's note, a retired kind or a live link to a note to copy: not handled here.
  const { blockers, settings } = analyseMaterialCodes(store, before);
  assert.equal(blockers.length, 0, `Blocked: ${JSON.stringify(blockers)}`);
  const { materials, old, codes, clashed } = planCodes(store, before);
  const newIds = Object.assign(
    Object.create(null),
    Object.fromEntries(old.map((m) => [m.id, randomUUID()])),
  );
  const rows = materials.map(({ id, code, name, unit, removed }) => ({
    id: newIds[id] ?? id,
    code: codes[code] ?? code,
    name,
    unit,
    ...(removed && { removed }),
  }));

  /* 1. The list, as an Owner `config` note of the shape `mutate` records a list save in
   *    (values `materialList` and `materialListAfter`, which folds the branches' `stockItem`
   *    notes in; `skuHigh` kept as a save keeps it). Built here, not through `mutate`: while
   *    the notes still name the old codes, the catalogue reads those as ledger items of the
   *    same names and refuses the list. The list checks run on the result (step 3). */
  const materialList = JSON.stringify(rows);
  const materialListAfter =
    before.entries.findLast((e) => e.kind === "stockItem")?.id ?? "";
  let next = {
    ...before,
    config: { ...before.config, materialList, materialListAfter },
    entries: [
      ...before.entries,
      {
        id: randomUUID(),
        at: new Date().toISOString(),
        kind: "config",
        role: "owner",
        lotId: "",
        branch: "",
        date,
        values: { materialList, materialListAfter },
      },
    ],
  };
  if (store.skuHigh(next, false) !== next.config.skuHigh)
    next.config.skuHigh = store.skuHigh(next, false);
  assert.deepEqual(
    store.materialList(next).map((m) => [m.id, m.code, m.name, m.unit]),
    rows.map((m) => [m.id, m.code, m.name, m.unit]),
    "The list as read differs from the one planned",
  );

  // 2. A copy of each live note naming an old row (code or id), then the original deleted.
  const targets = store
    .liveEntries(before)
    .filter((e) => e.kind !== "config" && e.kind !== "stockItem")
    .filter((e) => namesOld(e.values, codes, newIds));
  const recomputed = {};
  const copies = [];
  const refused = [];
  const direct = [];
  for (const original of targets) {
    const want = swapped(original.values, codes, newIds);
    try {
      next = store.mutate(
        next,
        owner,
        original.kind,
        want,
        original.lotId,
        original.date,
      );
    } catch (error) {
      /* An Owner expense the form of today refuses (an older or imported row: no qty, bill
       * type or place, or a name the list no longer uses) is copied as it is: appended with
       * its live values, only the code moved (save_app_state allows a new Owner entry with
       * no actor). Anything else `mutate` refuses is left as it is, and said. */
      if (original.kind === "expense" && original.role === "owner") {
        next = {
          ...next,
          entries: [
            ...next.entries,
            {
              id: randomUUID(),
              at: new Date().toISOString(),
              kind: original.kind,
              role: original.role,
              lotId: original.lotId,
              branch: original.branch,
              date: original.date,
              values: want,
            },
          ],
        };
        direct.push({ id: original.id, why: error.message });
      } else {
        const row = store
          .materialList(next)
          .find((m) => m.code === want.sku || m.id === want.item);
        refused.push({
          id: original.id,
          kind: original.kind,
          date: original.date,
          error: error.message,
          item: original.values.item ?? "",
          itemType: original.values.itemType ?? "",
          listName: row?.name ?? "",
        });
        continue;
      }
    }
    const copy = next.entries.at(-1);
    assert.equal(copy.kind, original.kind, `${original.id}: kind`);
    assert.equal(copy.role, original.role, `${original.id}: role`);
    assert.equal(copy.date, original.date, `${original.id}: date`);
    assert.equal(copy.branch, original.branch, `${original.id}: branch`);
    assert.equal(copy.lotId, original.lotId, `${original.id}: lot`);
    for (const key of new Set([
      ...Object.keys(want),
      ...Object.keys(copy.values),
    ]))
      if ((copy.values[key] ?? "") !== (want[key] ?? "")) {
        const k = `${original.kind}.${key}`;
        recomputed[k] ??= [];
        recomputed[k].push({
          id: original.id,
          was: want[key] ?? null,
          now: copy.values[key] ?? null,
        });
      }
    next = store.mutate(
      next,
      owner,
      "void",
      { targetId: original.id, reason: reasonText },
      "",
      date,
    );
    copies.push({ from: original.id, to: copy.id, kind: original.kind });
  }

  // 3. Checks.
  const problems = [];
  const check = (ok, what) => {
    if (!ok) problems.push(what);
  };
  // The final list passes the list checks as a save of its own would (thrown away).
  try {
    const recheck = store.mutate(
      next,
      owner,
      "config",
      { materialList: next.config.materialList },
      "",
      date,
    );
    check(
      JSON.stringify(store.materialList(recheck).map((m) => m.code)) ===
        JSON.stringify(rows.map((m) => m.code)),
      "The final list does not keep its codes",
    );
  } catch (error) {
    problems.push(`The final list is refused: ${error.message}`);
  }
  if (refused.length) problems.push({ refusedByMutate: refused });
  if (Object.keys(recomputed).length)
    problems.push({ recomputedByMutate: recomputed });
  check(
    JSON.stringify(next.entries.slice(0, before.entries.length)) ===
      JSON.stringify(before.entries),
    "History changed",
  );
  check(
    !store
      .liveEntries(next)
      .some(
        (e) =>
          e.kind !== "config" &&
          e.kind !== "stockItem" &&
          namesOld(e.values, codes, newIds),
      ),
    "A live note still names an old row",
  );
  check(
    !store.materialList(next).some((m) => isOldCode(m.code)),
    "An old row is still read",
  );
  const readNow = new Map(store.materialList(next).map((m) => [m.id, m]));
  for (const m of old)
    check(
      !!readNow.get(newIds[m.id])?.removed === !!m.removed,
      `The removed flag of ${m.code} changed`,
    );
  // skuNames rows are not rewritten here, so none may name an old code.
  check(
    settings.skuNamesRowsNamingOldCodes === 0,
    `${settings.skuNamesRowsNamingOldCodes} skuNames rows name an old code`,
  );
  const payloadBytes = checkFigures(
    store,
    before,
    next,
    old,
    codes,
    (m) => newIds[m.id],
    date,
    check,
  );
  const at = (id) => next.entries.findIndex((e) => e.id === id);
  const stockItems = before.entries.filter((e) => e.kind === "stockItem");
  const folded = stockItems.filter(
    (e) => at(e.id) <= at(next.config.materialListAfter),
  ).length;
  check(folded === stockItems.length, "A stockItem note is still laid over");
  return {
    payload: next,
    problems,
    report: {
      codes,
      collisions: clashed.map((m) => ({ from: m.code, to: codes[m.code] })),
      copiedByKind: count(copies, (c) => c.kind),
      copiedAsIs: direct.length,
      copiedAsIsBecause: count(direct, (d) => d.why),
      voided: copies.length,
      stockItemsFolded: `${folded} of ${stockItems.length}`,
      entriesAdded: next.entries.length - before.entries.length,
      oldRowsRemoved: old.filter((m) => m.removed).length,
      payloadBytes,
    },
  };
}

/** Local database only (test data, not bound by the append-only rule of save_app_state):
 *  every old SKU- material moved to MAT- in place (pure: `payload` is not changed). Each row
 *  keeps its id, its code now under `code`; every entry value naming an old code (`sku`,
 *  `*.sku`, `importedAccounting`), edits included, is rewritten; ids, sheets and links stay. */
export function renameMaterialCodesInPlace(store, payload, date) {
  const before = payload;
  const { old, codes, clashed } = planCodes(store, before);
  const noIds = Object.create(null);
  let rewritten = 0;
  const entries = before.entries.map((e) => {
    if (!namesOld(e.values, codes, noIds)) return e;
    rewritten++;
    return { ...e, values: swapped(e.values, codes, noIds) };
  });
  const rows = JSON.parse(before.config.materialList || "[]").map(
    ({ sku, ...row }) => {
      const code = row.code ?? sku;
      return code === undefined ? row : { ...row, code: codes[code] ?? code };
    },
  );
  const next = {
    ...before,
    config: { ...before.config, materialList: JSON.stringify(rows) },
    entries,
  };
  if (store.skuHigh(next, false) !== next.config.skuHigh)
    next.config.skuHigh = store.skuHigh(next, false);

  const problems = [];
  const check = (ok, what) => {
    if (!ok) problems.push(what);
  };
  check(
    JSON.stringify(next.entries.map((e) => [e.id, e.kind, e.date])) ===
      JSON.stringify(before.entries.map((e) => [e.id, e.kind, e.date])),
    "Entries changed in number, id, kind or date",
  );
  check(
    !next.entries.some((e) => namesOld(e.values, codes, noIds)),
    "A value still names an old code",
  );
  const read = (db) =>
    store
      .materialList(db)
      .map((m) => [m.id, m.code, m.name, m.unit, !!m.removed]);
  check(
    JSON.stringify(read(next)) ===
      JSON.stringify(
        read(before).map(([id, code, ...rest]) => [
          id,
          codes[code] ?? code,
          ...rest,
        ]),
      ),
    "The list as read is not the old one with new codes",
  );
  check(
    !store.materialList(next).some((m) => isOldCode(m.code)),
    "An old row is still read",
  );
  const productCodes = new Set(
    store.products(before.config).map((p) => p.code),
  );
  for (const m of old)
    check(!productCodes.has(m.code), `${m.code} is a product code too`);
  const payloadBytes = checkFigures(
    store,
    before,
    next,
    old,
    codes,
    (m) => m.id,
    date,
    check,
  );
  return {
    payload: next,
    problems,
    report: {
      codes,
      collisions: clashed.map((m) => ({ from: m.code, to: codes[m.code] })),
      rowsRenamed: old.length,
      entriesRewritten: rewritten,
      skuHigh: `${before.config.skuHigh ?? ""} -> ${next.config.skuHigh ?? ""}`,
      payloadBytes,
    },
  };
}

/** The local SQLite database's row (`src/lib/local-db.server.ts`), read-only. */
export function readLocal(file) {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    const row = db.prepare("select payload, revision from app_state").get();
    return { payload: JSON.parse(row.payload), revision: row.revision };
  } finally {
    db.close();
  }
}

/** Saves `next` over revision `revision` of the local database if it still holds `before`:
 *  a copy of the file to `backup` first, then one transaction; returns the row read back. */
export function saveLocal(file, before, next, revision, backup) {
  const db = new DatabaseSync(file);
  try {
    db.prepare("vacuum into ?").run(backup);
    db.exec("begin immediate");
    try {
      const row = db.prepare("select payload, revision from app_state").get();
      assert.equal(
        row.revision,
        revision,
        "Concurrent write; do not retry automatically",
      );
      assert.deepEqual(JSON.parse(row.payload), before);
      db.prepare(
        "update app_state set payload = ?, revision = revision + 1",
      ).run(JSON.stringify(next));
      db.exec("commit");
    } catch (error) {
      db.exec("rollback");
      throw error;
    }
  } finally {
    db.close();
  }
  return readLocal(file);
}

async function main() {
  const args = process.argv.slice(2);
  assert(
    args.every(
      (a) =>
        ["--apply", "--dry-run", "--local"].includes(a) ||
        a.startsWith("--revision=") ||
        a.startsWith("--local="),
    ),
    "Unknown argument",
  );
  const local = args.find((a) => a.startsWith("--local"));
  if (local) return mainLocal(args, local.slice(8) || ".local/app.db");
  const { createClient } = await import("@supabase/supabase-js");
  const { createServer, loadEnv } = await import("vite");
  assert(
    !(args.includes("--apply") && args.includes("--dry-run")),
    "Choose apply or dry-run",
  );
  const apply = args.includes("--apply");
  const revisionArg = args.find((a) => a.startsWith("--revision="))?.slice(11);
  assert(
    !apply || revisionArg,
    "--apply requires --revision=<dry-run revision>",
  );
  const env = { ...loadEnv("production", process.cwd(), ""), ...process.env };
  const host = new URL(env.NEXT_PUBLIC_SUPABASE_URL).hostname;
  assert.equal(
    host,
    "myyogfdspwwoupklaesi.supabase.co",
    "Unexpected database host",
  );
  const client = createClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const checked = (result) => {
    if (result.error)
      throw new Error(
        `Database operation failed (${result.error.code || "unknown"})`,
      );
    return result.data;
  };
  checked(
    await client.auth.signInWithPassword({
      email: env.OWNER_EMAIL,
      password: env.OWNER_PASSWORD,
    }),
  );
  const row = checked(await client.rpc("load_app_state"))[0];
  assert.equal(row.payload.version, 9);
  const server = await createServer({
    configFile: false,
    server: { middlewareMode: true },
    resolve: { alias: { "@": path.resolve("src") } },
  });
  try {
    const store = {
      ...(await server.ssrLoadModule("/src/lib/store.ts")),
      ...(await server.ssrLoadModule("/src/lib/store/model.ts")),
      ...(await server.ssrLoadModule("/src/lib/store/ledger.ts")),
    };
    const before = row.payload;
    const date = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Bangkok",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
    const analysis = analyseMaterialCodes(store, before);
    delete analysis.oldMaterials;
    const {
      payload: next,
      problems,
      report,
    } = migrateMaterialCodes(store, before, date);
    console.log(
      JSON.stringify(
        {
          mode: apply ? "apply requested" : "dry-run",
          revision: row.revision,
          entries: before.entries.length,
          date,
          analysis,
          ...report,
          problems,
          validated: problems.length === 0,
        },
        null,
        2,
      ),
    );
    if (!apply) return;
    assert.equal(problems.length, 0, "Checks failed; nothing saved");
    assert.equal(
      String(revisionArg),
      String(row.revision),
      "Stale dry-run; run it again and review",
    );
    const fresh = checked(await client.rpc("load_app_state"))[0];
    assert.equal(
      fresh.revision,
      row.revision,
      "Concurrent write; do not retry automatically",
    );
    assert.deepEqual(fresh.payload, before);
    fs.mkdirSync("artifacts", { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const backup = `artifacts/material-codes-before-revision-${row.revision}-${stamp}.json`;
    fs.writeFileSync(backup, JSON.stringify({ ...row, report }), {
      flag: "wx",
      mode: 0o600,
    });
    assert.deepEqual(
      JSON.parse(fs.readFileSync(backup, "utf8")).payload,
      before,
    );
    checked(
      await client.rpc("save_app_state", {
        p_payload: next,
        p_expected_revision: row.revision,
      }),
    );
    const saved = checked(await client.rpc("load_app_state"))[0];
    assert.deepEqual(
      saved.payload,
      JSON.parse(JSON.stringify(next)),
      "Readback differs; inspect revision history before any further action",
    );
    assert.equal(Number(saved.revision), Number(row.revision) + 1);
    console.log(
      JSON.stringify({ saved: true, revision: saved.revision, backup }),
    );
  } finally {
    await server.close();
    await client.auth.signOut({ scope: "local" });
  }
}

/** `main` for the local SQLite database: no sign-in; the move in place
 *  (`renameMaterialCodesInPlace`). */
async function mainLocal(args, file) {
  const { createServer } = await import("vite");
  assert(
    !(args.includes("--apply") && args.includes("--dry-run")),
    "Choose apply or dry-run",
  );
  const apply = args.includes("--apply");
  const revisionArg = args.find((a) => a.startsWith("--revision="))?.slice(11);
  assert(
    !apply || revisionArg,
    "--apply requires --revision=<dry-run revision>",
  );
  assert(fs.existsSync(file), `No local database at ${file}`);
  const row = readLocal(file);
  assert.equal(row.payload.version, 9);
  const server = await createServer({
    configFile: false,
    server: { middlewareMode: true },
    resolve: { alias: { "@": path.resolve("src") } },
  });
  try {
    const store = {
      ...(await server.ssrLoadModule("/src/lib/store.ts")),
      ...(await server.ssrLoadModule("/src/lib/store/model.ts")),
      ...(await server.ssrLoadModule("/src/lib/store/ledger.ts")),
    };
    const before = row.payload;
    const date = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Bangkok",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
    const {
      payload: next,
      problems,
      report,
    } = renameMaterialCodesInPlace(store, before, date);
    console.log(
      JSON.stringify(
        {
          mode: apply ? "apply requested" : "dry-run",
          database: file,
          revision: row.revision,
          entries: before.entries.length,
          date,
          ...report,
          problems,
          validated: problems.length === 0,
        },
        null,
        2,
      ),
    );
    if (!apply) return;
    assert.equal(problems.length, 0, "Checks failed; nothing saved");
    assert.equal(
      String(revisionArg),
      String(row.revision),
      "Stale dry-run; run it again and review",
    );
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const backup = `${file}.bak-${stamp}-before-material-codes`;
    const saved = saveLocal(file, before, next, row.revision, backup);
    assert.deepEqual(
      saved.payload,
      JSON.parse(JSON.stringify(next)),
      "Readback differs; restore the backup before any further action",
    );
    assert.equal(Number(saved.revision), Number(row.revision) + 1);
    console.log(
      JSON.stringify({ saved: true, revision: saved.revision, backup }),
    );
  } finally {
    await server.close();
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
)
  await main();
