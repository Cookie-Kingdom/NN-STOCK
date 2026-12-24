import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { isDeepStrictEqual } from "node:util";
import type { Account } from "./accounts";
import { scopeDatabase, scopeManager } from "./role-scope";
import {
  branchCategories,
  branches,
  canChange,
  changeKinds,
  isMeatEntry,
  isVoided,
  managerKinds,
  materialList,
  seed,
  stampedCodes,
  voidableKinds,
  type Database,
  type Entry,
  type EntryKind,
  type Values,
  ingredientCode,
} from "./store";

type AppStateRow = { payload: Database; revision: number };

/** Opens (or creates) the SQLite file and seeds the singleton row, the state a
 * Supabase project is in after the owner's first sign-in. */
export function openLocalDb(file: string) {
  if (file !== ":memory:") mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(
    "create table if not exists app_state (singleton integer primary key check (singleton = 1), payload text not null, revision integer not null)",
  );
  db.prepare("insert or ignore into app_state values (1, ?, 1)").run(
    JSON.stringify(seed),
  );
  return db;
}

export function readState(db: DatabaseSync): AppStateRow {
  const row = db.prepare("select payload, revision from app_state").get() as {
    payload: string;
    revision: number;
  };
  return { payload: JSON.parse(row.payload), revision: row.revision };
}

/** Like load_app_state (20261220000000_manager_role.sql): the Owner reads everything,
 * a Manager and a branch their role-scoped copy. */
export function loadState(
  db: DatabaseSync,
  account: Account | null,
): AppStateRow {
  // A missing, unknown or retired (e.g. old `chef`) cookie maps to null: never the full state.
  if (!account) fail("Authentication required");
  const row = readState(db);
  if (account!.role === "owner") return row;
  if (account!.role === "manager")
    return { ...row, payload: scopeManager(row.payload) };
  return {
    ...row,
    payload: scopeDatabase(
      row.payload,
      account!.branch ? [account!.branch] : [],
    ),
  };
}

const fail = (message: string): never => {
  throw new Error(message);
};

/** Kinds a branch may append (V2-ACC-07): its notes, and the changes to its own entries.
 *  `opening` is retired in the app (2026-10-14) but stays here as it stays in the SQL. */
const branchKinds: EntryKind[] = [
  "receive",
  "sale",
  "influencerBox",
  "pay",
  "transferReceive",
  "daily",
  "opening",
  "stockItem",
  "entryEdit",
  "void",
];
/** Kinds of its own a branch may edit: its notes less a list item and a transfer's receipt
 *  (editableKinds). */
const branchEditable: EntryKind[] = [
  "receive",
  "sale",
  "influencerBox",
  "pay",
  "daily",
  "opening",
];
const MAX_PAYLOAD_BYTES = 2 * 1024 * 1024;
// The Owner sends the whole state, which crossed 2 MiB on 2026-12-17.
const MAX_STATE_BYTES = 5 * 1024 * 1024;

/** JS port of `save_app_state` (latest in supabase/migrations/20261129000001_owner_manages_all.sql,
 * its size cap in 20261218000000_owner_state_limit.sql).
 * ponytail: duplicated rules, keep in step with that function when it changes. */
export function saveState(
  db: DatabaseSync,
  account: Account | null,
  input: unknown,
  expectedRevision: number | null,
): AppStateRow {
  if (!account) fail("Authentication required");
  if (account!.role === "manager") fail("Account is not active");
  if (account!.role !== "owner")
    fail("Branch accounts save through append_entries");
  if (Buffer.byteLength(JSON.stringify(input) ?? "") > MAX_STATE_BYTES)
    fail("Payload too large");
  const payload = input as Database;
  if (
    !payload ||
    typeof payload !== "object" ||
    !Array.isArray(payload.entries) ||
    !Array.isArray(payload.lots) ||
    typeof payload.config !== "object" ||
    payload.config === null ||
    Array.isArray(payload.config)
  )
    fail("Invalid application state");
  const { payload: old, revision } = readState(db);
  if (expectedRevision == null || expectedRevision !== revision)
    fail("State changed on another device. Reload and try again.");
  if (payload.entries.length < old.entries.length)
    fail("Existing history cannot be removed");
  if (
    old.entries.some(
      (entry, index) => !isDeepStrictEqual(entry, payload.entries[index]),
    )
  )
    fail("Existing history cannot be changed");
  // The Owner stamps "owner" on an entry it jotted for someone else (an old partner step; a
  // branch's note is refused below).
  for (const entry of payload.entries.slice(old.entries.length)) {
    const actorOk =
      entry?.actor === undefined ||
      (entry.actor === "owner" &&
        ["foodiva", "cm", "branch"].includes(entry.role));
    if (!actorOk) fail("Entry actor does not match signed-in account");
    // A branch's notes are the branch's to jot (appendState): no new entry with role "branch".
    // The Owner's changes (role "owner") of any note, a branch's included, it saves.
    if (entry?.role === "branch")
      fail("Only a branch account writes a branch's notes");
  }
  return replaceState(db, payload);
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** JS port of `append_entries` (latest in supabase/migrations/20261002000005_app_state_rpc.sql):
 * a branch save, which sends only its new entries (its lots must be empty).
 * ponytail: duplicated rules, keep in step with that function (and saveState) when they change. */
export function appendState(
  db: DatabaseSync,
  account: Account | null,
  entryInput: unknown,
  lotInput: unknown,
  expectedRevision: number | null,
): AppStateRow {
  if (!account) fail("Authentication required");
  if (
    Buffer.byteLength(JSON.stringify(entryInput) ?? "") +
      Buffer.byteLength(JSON.stringify(lotInput) ?? "") >
    MAX_PAYLOAD_BYTES
  )
    fail("Payload too large");
  const role = account!.role;
  if (role !== "branch") fail("Only branch accounts append entries");
  const added = entryInput as Entry[];
  const changes = lotInput ?? [];
  if (
    !Array.isArray(added) ||
    !Array.isArray(changes) ||
    added.some((entry) => !isObject(entry) || !isObject(entry.values))
  )
    fail("Invalid application state");
  const { payload: old, revision } = readState(db);
  if (expectedRevision == null || expectedRevision !== revision)
    fail("State changed on another device. Reload and try again.");
  if (added.some((entry) => entry.actor != null))
    fail("Entry actor does not match signed-in account");
  if (added.some((entry) => entry.role !== "branch"))
    fail("Entry role does not match signed-in account");
  if (added.some((entry) => entry.branch !== account!.branch))
    fail("Entry branch does not match signed-in account");
  if (added.some((entry) => !branchKinds.includes(entry.kind)))
    fail("Entry kind is not allowed for this account");
  const oldIds = new Set(old.entries.map((entry) => entry?.id));
  if (
    added.some(
      (entry) =>
        !entry.id ||
        oldIds.has(entry.id) ||
        added.filter((other) => other.id === entry.id).length > 1,
    )
  )
    fail("Entry id must be unique");

  // No branch kind opens a Lot or writes the lot cache.
  if ((changes as unknown[]).length) fail("Only an owner can change lots");
  const lotExists = (id: string) => old.lots.some((lot) => lot?.id === id);
  if (added.some((entry) => entry.lotId && !lotExists(entry.lotId)))
    fail("Entry lot does not exist");

  const today = new Date().toLocaleDateString("en-CA", {
    timeZone: "Asia/Bangkok",
  });
  // In log order, so an entry sees the ones before it in this save (an edit, then its undo).
  const log = { ...old, entries: [...old.entries] };
  for (const entry of added) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(entry.date ?? "") || entry.date > today)
      fail("Entry date is invalid or after today");
    // V2-ACC-07: a branch pays in its four categories, and an edit keeps a payment within them.
    const category =
      entry.kind === "pay"
        ? entry.values.category
        : entry.kind === "entryEdit"
          ? entry.values["to.category"]
          : "";
    if (category && !branchCategories.includes(category))
      fail("Payment category is not allowed for this account");
    const target = log.entries.find(
      (other) => other?.id === entry.values.targetId,
    );
    // A receipt names a live transfer sent to this branch (as saved, or as an edit put it).
    const sent = log.entries.find(
      (other) => other?.id === entry.values.transferId,
    );
    if (
      entry.kind === "transferReceive" &&
      !(
        sent?.kind === "transfer" &&
        sent.role !== "branch" &&
        !isVoided(log, sent.id) &&
        (sent.values?.to === entry.branch ||
          log.entries.some(
            (other) =>
              other?.kind === "entryEdit" &&
              other.values?.targetId === sent.id &&
              other.values["to.to"] === entry.branch,
          ))
      )
    )
      fail("Transfer is not one sent to this branch");
    // editBlock in store/visibility.ts: a branch edits a live entry of its own branch.
    if (entry.kind === "entryEdit") {
      if (!(
        target &&
        canChange(entry, target) &&
        branchEditable.includes(target.kind)
      ))
        fail("Edit target is not an entry of this branch");
      if (isVoided(log, target!.id)) fail("Entry is already deleted");
      // Only a receive changes Lot, to one that exists; no edit dates an entry after today.
      const { toLotId, toDate } = entry.values;
      if (
        toLotId != null &&
        toLotId !== "" &&
        !(target!.kind === "receive" && lotExists(toLotId))
      )
        fail("Edit cannot move an entry to another lot");
      if (
        toDate != null &&
        toDate !== "" &&
        !(
          typeof toDate === "string" &&
          /^\d{4}-\d{2}-\d{2}$/.test(toDate) &&
          toDate <= today
        )
      )
        fail("Entry date is invalid or after today");
    }
    // voidBlock in store/visibility.ts: a branch deletes a live entry of its own branch. Of an
    // edit that undoes it, of a delete it puts the entry back, and that is as far as it goes:
    // a delete naming a delete or an edit is not deleted in turn.
    if (entry.kind === "void") {
      if (!(
        target &&
        canChange(entry, target) &&
        voidableKinds.includes(target.kind)
      ))
        fail("Void target is not an entry of this branch");
      if (isVoided(log, target!.id)) fail("Entry is already deleted");
      const about = log.entries.find(
        (other) => other?.id === target!.values?.targetId,
      );
      if (
        target!.kind === "void" &&
        (!about?.kind || changeKinds.includes(about.kind))
      )
        fail("An undo cannot be undone");
    }
    log.entries.push(entry);
  }
  return replaceState(db, log);
}

const entryKeys = [
  "id",
  "kind",
  "role",
  "lotId",
  "branch",
  "date",
  "at",
  "values",
  "actor",
];

/** The ids a Manager's new row may have: never a meat's, an old sheet row's or the other list's. */
const rowIds = {
  materialList: /^(?!(meat|rice|chili)$|meat-|ing-)[A-Za-z0-9-]+$/,
  ingredientList: /^ing-[A-Za-z0-9-]+$/,
};
/** JS port of `append_catalogue_rows` (the same migration): the settings of `log` with the rows
 *  `json` after those stored under `key`, which stay as they are. */
function appendCatalogueRows(log: Database, key: string, json: string): Values {
  if (key !== "materialList" && key !== "ingredientList")
    fail("Manager accounts only add materials and ingredients");
  const list = key as keyof typeof rowIds;
  const read = (text: unknown) => {
    try {
      const rows: unknown = JSON.parse(String(text));
      if (Array.isArray(rows)) return rows as Values[];
    } catch {}
  };
  const added = read(json);
  if (!added?.length) fail("Invalid application state");
  const rows = read(
    log.config[list] ?? (list === "ingredientList" ? "[]" : undefined),
  );
  if (!rows) fail("The Owner must save this list in Settings first");
  const materials = list === "materialList";
  const notes = log.entries.filter((e) => materials && e.kind === "stockItem");
  const name = (text = "") => text.trim().toLowerCase();
  for (const row of added!) {
    if (
      !isObject(row) ||
      Object.keys(row).sort().join() !== "code,id,name,unit" ||
      Object.values(row).some((value) => typeof value !== "string")
    )
      fail("Invalid application state");
    if (
      !rowIds[list].test(row.id) ||
      !new RegExp(
        `^${materials ? "MAT" : ingredientCode(row.id)}-(\\d{4}|[1-9]\\d{4,8})$`,
      ).test(row.code) ||
      !row.name ||
      row.name !== row.name.trim()
    )
      fail("Settings row is not valid");
    const config = { ...log.config, [list]: JSON.stringify(rows) };
    const shown = materials
      ? materialList({ ...log, config })
      : (rows as Values[]);
    if (
      [...rows!, ...notes.map((e) => e.values)].some((x) => x?.id === row.id) ||
      rows!.some((x) => (x?.code ?? x?.sku) === row.code) ||
      stampedCodes(log).includes(row.code) ||
      shown.some((x) => name(x?.name) === name(row.name))
    )
      fail("Settings row is already in use");
    rows!.push(row);
  }
  return { ...log.config, [list]: JSON.stringify(rows) };
}

/** JS port of `append_manager_entries` (supabase/migrations/20261220000000_manager_role.sql): a
 * Manager save, which sends only its new entries.
 * shortcut: duplicated rules, keep in step with that function when it changes. */
export function appendManagerState(
  db: DatabaseSync,
  account: Account | null,
  entryInput: unknown,
  expectedRevision: number | null,
): AppStateRow {
  if (!account) fail("Authentication required");
  if (Buffer.byteLength(JSON.stringify(entryInput) ?? "") > MAX_PAYLOAD_BYTES)
    fail("Payload too large");
  if (account!.role !== "manager")
    fail("Only a manager account appends these entries");
  const added = entryInput as Entry[];
  if (
    !Array.isArray(added) ||
    added.some(
      (entry) =>
        !isObject(entry) ||
        typeof entry.at !== "string" ||
        !isObject(entry.values) ||
        Object.keys(entry).some((key) => !entryKeys.includes(key)) ||
        Object.values(entry.values).some((value) => typeof value !== "string"),
    )
  )
    fail("Invalid application state");
  const { payload: old, revision } = readState(db);
  if (expectedRevision == null || expectedRevision !== revision)
    fail("State changed on another device. Reload and try again.");
  if (added.some((entry) => entry.actor !== "manager"))
    fail("Entry actor does not match signed-in account");
  if (added.some((entry) => entry.role !== "owner"))
    fail("Entry role does not match signed-in account");
  if (
    added.some(
      (entry) =>
        ![...managerKinds, ...changeKinds, "config"].includes(entry.kind),
    )
  )
    fail("Entry kind is not allowed for this account");
  const oldIds = new Set(old.entries.map((entry) => entry?.id));
  if (
    added.some(
      (entry) =>
        !entry.id ||
        oldIds.has(entry.id) ||
        added.filter((other) => other.id === entry.id).length > 1,
    )
  )
    fail("Entry id must be unique");
  if (added.some(isMeatEntry)) fail("Only an owner allocates meat");

  const today = new Date().toLocaleDateString("en-CA", {
    timeZone: "Asia/Bangkok",
  });
  // In log order, so an entry sees the ones before it in this save (an edit, then its undo).
  const log = { ...old, entries: [...old.entries] };
  for (const entry of added) {
    const { kind, values } = entry;
    for (const date of [entry.date, values.toDate || today])
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? "") || date > today)
        fail("Entry date is invalid or after today");
    const target = log.entries.find((other) => other?.id === values.targetId);
    // The branch `mutate` stamps: the one a payment's stock goes to, or the warehouse's.
    const place = (values: Values) =>
      branches.includes(values.warehouse) ? values.warehouse : "";
    const branch =
      kind === "pay"
        ? (values.branch ?? "")
        : kind === "expense" || kind === "stockAdjust"
          ? place(values)
          : "";
    if (entry.branch !== branch || (branch && !branches.includes(branch)))
      fail("Entry branch does not match its values");
    if (changeKinds.includes(kind)) {
      if (!(
        target &&
        canChange(account!, target) &&
        [...managerKinds, ...(kind === "void" ? changeKinds : [])].includes(
          target.kind,
        )
      ))
        fail("Change target is not an entry of this account");
      if (isVoided(log, target!.id)) fail("Entry is already deleted");
    }
    if (kind === "config") {
      if (!Object.keys(values).length) fail("Invalid application state");
      for (const [key, rows] of Object.entries(values))
        log.config = appendCatalogueRows(log, key, rows);
    }
    // Which branch an entry is of is fixed when it is saved (`editLockedKeys` in store/model.ts).
    if (kind === "entryEdit")
      for (const to of [
        values["to.branch"],
        place({ warehouse: values["to.warehouse"] }),
      ])
        if (to && to !== target!.branch)
          fail("Edit cannot move an entry to another branch");
    // As in append_entries: a delete naming a delete or an edit is not deleted in turn.
    if (kind === "void" && target!.kind === "void") {
      const about = log.entries.find(
        (other) => other?.id === target!.values?.targetId,
      );
      if (!about?.kind || changeKinds.includes(about.kind))
        fail("An undo cannot be undone");
    }
    log.entries.push(entry);
  }
  return replaceState(db, log);
}

/** Writes the state with no guards. saveState calls it after its checks; on its own
 * it is e2e setup only (PUT /api/local-db). */
export function replaceState(db: DatabaseSync, payload: Database): AppStateRow {
  db.prepare("update app_state set payload = ?, revision = revision + 1").run(
    JSON.stringify(payload),
  );
  return readState(db);
}
