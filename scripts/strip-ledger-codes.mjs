import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";

/* One-off: a ledger item (an item typed on Accounting that is no material, ingredient, kind of
 * meat or product) has no code any more, so the codes the old notes carry go, all in one save
 * (append-only: saved history may not change, and the Owner may not write a note with role
 * "branch"). A ledger code: a note's `sku` (or the `sku` cell of its `importedAccounting`) that
 * no list holds now (`catalogueCodes`).
 * `stripLedgerCodes`: each live note carrying one gets a copy appended (same kind, role, lot,
 * branch, date and time typed; its live values, edits laid over, without the code; the name
 * the app showed for the code, a rename of `config.skuNames` included), then the original is
 * deleted through `mutate` ("void"). `config.skuNames` and `config.skuHigh` are dropped.
 * `analyseLedgerCodes` reports what is touched.
 *
 *   node scripts/strip-ledger-codes.mjs                       dry-run (read-only)
 *   node scripts/strip-ledger-codes.mjs --apply --revision=N  save over revision N
 *   add --local[=file] for the local SQLite database (default .local/app.db) instead of prod:
 *   the codes dropped in place, ids kept (`stripLedgerCodesInPlace`)
 */

const owner = { role: "owner" };
const reasonText = "Ledger item codes removed";
/** Keys whose value is another entry's id. */
const linkKeys = ["targetId", "transferId", "dispatchId", "payableId"];
const norm = (name = "") => name.trim().toLowerCase();
const count = (list, key) =>
  list.reduce((all, item) => {
    const k = key(item);
    all[k] = (all[k] ?? 0) + 1;
    return all;
  }, {});
const parse = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

/** A note to strip: one carrying a ledger code. A branch's stockItem is the material
 *  list's history: its row already holds a MAT- code, and the old code on the note is read
 *  by nothing. */
const isTarget = (e, isLedger) =>
  e.kind !== "config" && e.kind !== "stockItem" && carries(e.values, isLedger);

/** Every code a list of `payload` holds: materials (deleted ones included), ingredients,
 *  kinds of meat (RM-/CM-) and products. Any other code on a note is a ledger item's. */
export function catalogueCodes(store, payload) {
  return new Set(
    [
      ...store.materialList(payload).map((m) => m.sku),
      ...store.ingredientList(payload.config).map((i) => i.sku),
      ...store.meatTypes(payload.config).map((t) => t.code),
      ...store.products(payload.config).map((p) => p.code),
    ].filter(Boolean),
  );
}

/** The name the app showed before for each ledger code (`skuCatalogue` as it was): the
 *  Owner's rename (`config.skuNames`), else the item of its first live expense, else the
 *  `itemName` of its first live transfer. */
export function shownNames(store, payload, isLedger) {
  const renamed = new Map(
    (Array.isArray(parse(payload.config.skuNames || "[]"))
      ? parse(payload.config.skuNames || "[]")
      : []
    ).map((row) => [String(row?.sku), String(row?.name ?? "").trim()]),
  );
  const names = new Map();
  const add = (sku, typed) => {
    if (isLedger(sku) && !names.has(sku))
      names.set(sku, renamed.get(sku) || typed);
  };
  for (const { values: v } of store.entries(payload, "expense"))
    add(v.sku, (v.item ?? "").trim());
  for (const { values: v } of store.entries(payload, "transfer"))
    add(v.sku, v.itemName ?? "");
  return names;
}

/** `values` without its ledger codes: `sku` (and an edit's `to.sku` / `from.sku`) and the
 *  `sku` cell of `importedAccounting` (the key dropped when nothing is left in it). With
 *  `names`, an item (`item`, `itemName`, an edit's `to.` ones) whose code the app showed under
 *  another name takes that name; an imported row showed its typed item, so it keeps it. */
function stripped(values, isLedger, names) {
  const v = { ...values };
  for (const prefix of ["", "to.", "from."]) {
    const sku = v[`${prefix}sku`];
    if (!isLedger(sku)) continue;
    delete v[`${prefix}sku`];
    const shown = names?.get(sku);
    if (prefix === "from." || !shown || values.importedAccounting) continue;
    for (const key of [`${prefix}item`, `${prefix}itemName`])
      if (v[key] !== undefined && norm(v[key]) !== norm(shown)) v[key] = shown;
  }
  const imported = v.importedAccounting && parse(v.importedAccounting);
  if (imported && isLedger(imported.sku)) {
    delete imported.sku;
    if (Object.keys(imported).length)
      v.importedAccounting = JSON.stringify(imported);
    else delete v.importedAccounting;
  }
  return v;
}
const carries = (values, isLedger) =>
  JSON.stringify(stripped(values, isLedger)) !== JSON.stringify(values);

/** What stripping the ledger codes of `payload` would touch (`store`: the app's store
 *  module). Pure: changes nothing. */
export function analyseLedgerCodes(store, payload) {
  const known = catalogueCodes(store, payload);
  const isLedger = (code) => !!code && !known.has(code);
  const targets = store
    .liveEntries(payload)
    // A branch's stockItem is the material list's history: its row already holds a MAT-
    // code, and the old code on the note is read by nothing.
    .filter((e) => isTarget(e, isLedger));
  const ids = new Set(targets.map((e) => e.id));
  // Every entry, deleted ones and edits included, that names a note to copy by id.
  const links = payload.entries.flatMap((e) =>
    Object.entries(e.values)
      .filter(([key, value]) => ids.has(value) && linkKeys.includes(key))
      .map(([key, value]) => ({
        kind: e.kind,
        key,
        live: !store.isVoided(payload, e.id),
        to: payload.entries.find((t) => t.id === value)?.kind,
      })),
  );
  const names = shownNames(store, payload, isLedger);
  const renamed = targets.filter(
    (e) =>
      JSON.stringify(stripped(e.values, isLedger, names)) !==
      JSON.stringify(stripped(e.values, isLedger)),
  );
  const blockers = [];
  const byBranch = targets.filter((e) => e.role === "branch");
  if (byBranch.length)
    blockers.push({
      what: "notes with role branch (the Owner may not write a copy)",
      byKind: count(byBranch, (e) => e.kind),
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
    ledgerCodes: [...new Set(targets.map((e) => e.values.sku))].filter(isLedger)
      .length,
    notesToCopy: targets.length,
    notesByKindRole: count(targets, (e) => `${e.kind}/${e.role}`),
    edited: targets.filter((e) =>
      payload.entries.some(
        (x) => x.kind === "entryEdit" && x.values.targetId === e.id,
      ),
    ).length,
    importedSkuCells: targets.filter(
      (e) =>
        e.values.importedAccounting &&
        isLedger(parse(e.values.importedAccounting)?.sku),
    ).length,
    renamedOnCopy: renamed.length,
    links: count(
      links,
      (l) => `${l.kind}.${l.key} -> ${l.to}${l.live ? "" : " (deleted)"}`,
    ),
    settings: {
      skuNamesRows: (parse(payload.config.skuNames || "[]") ?? []).length ?? 0,
      skuHigh: payload.config.skuHigh ?? "",
    },
    blockers,
  };
}

/** Pushes to `check` whatever the strip changed that it should not: a live note still
 *  carrying a ledger code, the ledger's rows (each one's item as the app showed it before:
 *  `shown`), every month's totals, supplier balances, the live expenses' amounts per type,
 *  status and purpose, the project assets and the stock lines; returns the payload size. */
function checkFigures(store, before, next, isLedger, shown, date, check) {
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  check(
    !store.liveEntries(next).some((e) => isTarget(e, isLedger)),
    "A live note still carries a ledger code",
  );
  check(
    !("skuNames" in next.config) && !("skuHigh" in next.config),
    "skuNames or skuHigh is still in the settings",
  );
  // Rows by what they show (an id changes with the copy); item and code checked apart.
  const rows = (db, item) =>
    store
      .ledgerRows(db)
      .map((r) => {
        const { id, entry, payNote, at, sku, ...rest } = r;
        void [id, payNote, at, sku];
        return JSON.stringify({ ...rest, item: norm(item(r, entry)) });
      })
      .sort();
  check(
    same(
      rows(next, (r) => r.item),
      rows(before, (r, e) =>
        e?.kind === "expense" && !e.values.importedAccounting
          ? (shown.get(e.values.sku) ?? r.item)
          : r.item,
      ),
    ),
    "Ledger rows changed (or an item's name differs from the one shown before)",
  );
  check(
    !store.ledgerRows(next).some((r) => isLedger(r.sku)),
    "A ledger row still shows a ledger code",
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
  const expenses = (db) => {
    const t = Object.create(null);
    for (const { values: v } of store.entries(db, "expense")) {
      const k = `${v.itemType ?? ""}/${v.status ?? ""}/${v.purpose ?? ""}/${v.project ?? ""}`;
      t[k] ??= { notes: 0, amount: 0, qty: 0 };
      t[k].notes++;
      t[k].amount += Number(v.amount || 0);
      t[k].qty += Number(v.qty || 0);
    }
    return Object.entries(t).sort(([a], [b]) => a.localeCompare(b));
  };
  check(same(expenses(next), expenses(before)), "Expense totals changed");
  const assets = (db) =>
    store.projectAssets(db).map(({ type, rows }) => ({
      type,
      paid: rows.reduce((s, r) => s + r.paid.satang, 0),
      times: rows.reduce((s, r) => s + r.times, 0),
    }));
  check(same(assets(next), assets(before)), "Project asset totals changed");
  // Every asset row (its grouping, name, quantity, last date), not just the totals.
  const assetRows = (db) =>
    store
      .projectAssets(db)
      .flatMap(({ type, rows }) =>
        rows.map((r) => JSON.stringify({ type, ...r })),
      )
      .sort();
  check(same(assetRows(next), assetRows(before)), "Project asset rows changed");
  check(
    same(
      before.lots.map((lot) => store.lotInfo(next, lot.id)),
      before.lots.map((lot) => store.lotInfo(before, lot.id)),
    ),
    "Lot figures changed",
  );
  check(
    same(store.stockLines(next, date), store.stockLines(before, date)),
    "Stock lines changed",
  );
  const payloadBytes = Buffer.byteLength(JSON.stringify(next));
  check(payloadBytes <= 2097152, "Payload exceeds RPC limit");
  return payloadBytes;
}

/** The payload with every ledger code stripped, append-only (pure: `payload` is not
 *  changed), the delete notes dated `date`, and what was done. Throws when blocked. */
export function stripLedgerCodes(store, payload, date) {
  const before = payload;
  const { blockers } = analyseLedgerCodes(store, before);
  assert.equal(blockers.length, 0, `Blocked: ${JSON.stringify(blockers)}`);
  const known = catalogueCodes(store, before);
  const isLedger = (code) => !!code && !known.has(code);
  const shown = shownNames(store, before, isLedger);
  const { skuNames, skuHigh, ...config } = before.config;
  void [skuNames, skuHigh];
  let next = { ...before, config };
  const targets = store
    .liveEntries(before)
    .filter((e) => isTarget(e, isLedger));
  const copies = [];
  for (const original of targets) {
    // save_app_state: a new entry's actor is none, or "owner" on a partner's note.
    const actor =
      original.actor === "owner" && original.role !== "owner"
        ? { actor: "owner" }
        : {};
    const copy = {
      id: randomUUID(),
      // The time typed kept: the ledger and the stock walk a day's notes in that order.
      at: original.at,
      kind: original.kind,
      role: original.role,
      ...actor,
      lotId: original.lotId,
      branch: original.branch,
      date: original.date,
      values: stripped(original.values, isLedger, shown),
    };
    next = { ...next, entries: [...next.entries, copy] };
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

  const problems = [];
  const check = (ok, what) => {
    if (!ok) problems.push(what);
  };
  check(
    JSON.stringify(next.entries.slice(0, before.entries.length)) ===
      JSON.stringify(before.entries),
    "History changed",
  );
  check(
    !next.entries.slice(before.entries.length).some((e) => e.role === "branch"),
    "A new entry has role branch",
  );
  const payloadBytes = checkFigures(
    store,
    before,
    next,
    isLedger,
    shown,
    date,
    check,
  );
  return {
    payload: next,
    problems,
    report: {
      copiedByKind: count(copies, (c) => c.kind),
      voided: copies.length,
      entriesAdded: next.entries.length - before.entries.length,
      payloadBytesBefore: Buffer.byteLength(JSON.stringify(before)),
      payloadBytes,
    },
  };
}

/** Local database only (test data, not bound by the append-only rule of save_app_state):
 *  every entry's ledger codes dropped in place, edits and deleted notes included, ids kept;
 *  a renamed item takes the name shown (pure: `payload` is not changed). */
export function stripLedgerCodesInPlace(store, payload, date) {
  const before = payload;
  const known = catalogueCodes(store, before);
  const isLedger = (code) => !!code && !known.has(code);
  const shown = shownNames(store, before, isLedger);
  const { skuNames, skuHigh, ...config } = before.config;
  void [skuNames, skuHigh];
  let rewritten = 0;
  const entries = before.entries.map((e) => {
    if (!isTarget(e, isLedger)) return e;
    rewritten++;
    return { ...e, values: stripped(e.values, isLedger, shown) };
  });
  const next = { ...before, config, entries };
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
    !next.entries.some((e) => isTarget(e, isLedger)),
    "An entry still carries a ledger code",
  );
  const payloadBytes = checkFigures(
    store,
    before,
    next,
    isLedger,
    shown,
    date,
    check,
  );
  return {
    payload: next,
    problems,
    report: {
      entriesRewritten: rewritten,
      payloadBytesBefore: Buffer.byteLength(JSON.stringify(before)),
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

const today = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

async function loadStore() {
  const { createServer } = await import("vite");
  const server = await createServer({
    configFile: false,
    server: { middlewareMode: true },
    resolve: { alias: { "@": path.resolve("src") } },
  });
  return { server, store: await server.ssrLoadModule("/src/lib/store.ts") };
}

function parseArgs(args) {
  assert(
    args.every(
      (a) =>
        ["--apply", "--dry-run", "--local"].includes(a) ||
        a.startsWith("--revision=") ||
        a.startsWith("--local=") ||
        a.startsWith("--env-dir="),
    ),
    "Unknown argument",
  );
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
  return { apply, revisionArg };
}

async function main() {
  const args = process.argv.slice(2);
  const { apply, revisionArg } = parseArgs(args);
  const local = args.find((a) => a.startsWith("--local"));
  if (local)
    return mainLocal(apply, revisionArg, local.slice(8) || ".local/app.db");
  const { createClient } = await import("@supabase/supabase-js");
  const { loadEnv } = await import("vite");
  const env = {
    ...loadEnv(
      "production",
      // The folder holding .env.local, when it is not this checkout's.
      args.find((a) => a.startsWith("--env-dir="))?.slice(10) ?? process.cwd(),
      "",
    ),
    ...process.env,
  };
  assert(env.NEXT_PUBLIC_SUPABASE_URL, "No Supabase URL in the environment");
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
  const { server, store } = await loadStore();
  try {
    const before = row.payload;
    const date = today();
    const analysis = analyseLedgerCodes(store, before);
    if (analysis.blockers.length) {
      // Blocked: show what blocks it, nothing is saved.
      const known = catalogueCodes(store, before);
      const blocked = store
        .liveEntries(before)
        .filter(
          (e) =>
            e.role === "branch" &&
            e.kind !== "config" &&
            carries(e.values, (c) => !!c && !known.has(c)),
        )
        .map(({ id, kind, branch, date, values }) => ({
          listed: store
            .materialList(before)
            .filter((m) => m.name === values.name || m.id === values.id),
          id,
          kind,
          branch,
          date,
          values,
        }));
      console.log(
        JSON.stringify({ revision: row.revision, analysis, blocked }, null, 2),
      );
      process.exitCode = 1;
      return;
    }
    const {
      payload: next,
      problems,
      report,
    } = stripLedgerCodes(store, before, date);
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
    const backup = `artifacts/ledger-codes-before-revision-${row.revision}-${stamp}.json`;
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

/** `main` for the local SQLite database: no sign-in; the codes dropped in place
 *  (`stripLedgerCodesInPlace`). */
async function mainLocal(apply, revisionArg, file) {
  assert(fs.existsSync(file), `No local database at ${file}`);
  const row = readLocal(file);
  assert.equal(row.payload.version, 9);
  const { server, store } = await loadStore();
  try {
    const before = row.payload;
    const date = today();
    const analysis = analyseLedgerCodes(store, before);
    const {
      payload: next,
      problems,
      report,
    } = stripLedgerCodesInPlace(store, before, date);
    console.log(
      JSON.stringify(
        {
          mode: apply ? "apply requested" : "dry-run",
          database: file,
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
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const backup = `${file}.bak-${stamp}-before-ledger-codes`;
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
