import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import {
  analyseMaterialCodes,
  migrateMaterialCodes,
  readLocal,
  renameMaterialCodesInPlace,
  saveLocal,
} from "../../scripts/migrate-material-codes.mjs";
import * as store from "@/lib/store";
import * as model from "@/lib/store/model";
import * as ledger from "@/lib/store/ledger";
import { sampleData } from "@/lib/store/demo";
import { seed, type Database, type Entry, type Values } from "@/lib/store";

const note = (
  id: string,
  kind: string,
  values: Record<string, string>,
  role = "owner",
  branch = "",
) =>
  ({
    id,
    at: "2026-12-01T00:00:00Z",
    kind,
    role,
    lotId: "",
    branch,
    date: "2026-12-01",
    values,
  }) as Entry;

const payload: Database = {
  ...seed,
  config: {
    ...seed.config,
    materialList: JSON.stringify([
      { id: "m1", sku: "SKU-0001", name: "กล่อง", unit: "กล่อง" },
      { id: "m2", code: "MAT-0002", name: "ถุง", unit: "ถุง" },
    ]),
    stockMinimums: JSON.stringify({ "ศาลาแดง|m1": "5" }),
  },
  entries: [
    note("e1", "expense", { sku: "SKU-0001", item: "กล่อง", qty: "5" }),
    // A product's or a ledger item's SKU- code is not a material's.
    note("e2", "expense", { sku: "SKU-0009", item: "กระดาษ A4" }),
    note("e3", "transfer", { sku: "SKU-0001", item: "กล่อง", qty: "2" }),
    note("e4", "transferReceive", { transferId: "e3" }, "branch", "ศาลาแดง"),
    note("e5", "daily", { sheet: "materials", "used.m1": "1" }, "branch"),
    // An edit moves e6 onto the old code; a deleted note is not counted.
    note("e6", "stockAdjust", { sku: "MAT-0002", item: "ถุง" }),
    note("e7", "entryEdit", { targetId: "e6", "to.sku": "SKU-0001" }),
    note("e8", "expense", { sku: "SKU-0001", item: "กล่อง" }),
    note("e9", "void", { targetId: "e8" }),
  ],
};

describe("analyseMaterialCodes", () => {
  const report = analyseMaterialCodes(store, payload);

  it("finds the old materials and every live note naming one, by code or by id", () => {
    expect(report.oldMaterials).toEqual([
      { id: "m1", code: "SKU-0001", name: "กล่อง", removed: false },
    ]);
    expect(report.notesByKindRole).toEqual({
      "expense/owner": 1,
      "transfer/owner": 1,
      "daily/branch": 1,
      "stockAdjust/owner": 1,
    });
    expect(report.settings.stockMinimumsNamingOldIds).toBe(1);
  });

  it("lists the links to those notes and what blocks the move", () => {
    expect(report.links).toMatchObject({
      "transferReceive.transferId -> transfer": 1,
      "entryEdit.targetId -> stockAdjust": 1,
    });
    expect(report.blockers.map((b: { what: string }) => b.what)).toEqual([
      "notes with role branch (the Owner may not write a copy)",
      "settings naming an old row by id (a new row has a new id)",
      "live entries naming a note to copy by id (would point at the deleted original)",
    ]);
  });

  it("leaves the payload it is given as it was", () => {
    expect(payload.entries).toHaveLength(9);
    expect(JSON.parse(payload.config.materialList)[0].sku).toBe("SKU-0001");
  });
});

describe("migrateMaterialCodes", () => {
  const day = "2026-12-08";
  // The sample with its materials still on SKU- codes; MAT-0023's row holds MAT-0001, so
  // SKU-0001 clashes and takes MAT-0901, past the highest held (deleted SKU-0900). What the move blocks is
  // left out: transfers (their receipts link to them), the branches' material sheets,
  // recipes and minimums (by material id).
  const relabel = (code: string) =>
    code === "MAT-0023" ? "MAT-0001" : code.replace(/^MAT-/, "SKU-");
  const sample = sampleData(day);
  const old: Database = structuredClone({
    ...sample,
    entries: sample.entries.filter(
      (e) =>
        e.kind !== "transfer" &&
        e.kind !== "transferReceive" &&
        !(e.kind === "daily" && e.values.sheet === "materials"),
    ),
  });
  // What names a material by id is blocked too (a new row has a new id).
  old.config.products = "[]";
  old.config.stockMinimums = "{}";
  // A deleted old material moves too, and stays deleted.
  old.config.materialList = JSON.stringify([
    ...JSON.parse(old.config.materialList).map((row: Values) => ({
      ...row,
      code: relabel(row.code),
    })),
    {
      id: "gone",
      code: "SKU-0900",
      name: "เลิกใช้",
      unit: "ชิ้น",
      removed: "1",
    },
  ]);
  for (const e of old.entries)
    for (const key of Object.keys(e.values))
      if (key === "sku" || key.endsWith(".sku"))
        e.values[key] = relabel(e.values[key]);
  const all = { ...store, ...model, ...ledger };
  const {
    payload: next,
    problems,
    report,
  } = migrateMaterialCodes(all, old, day) as unknown as {
    payload: Database;
    problems: unknown[];
    report: {
      codes: Record<string, string>;
      collisions: unknown[];
      copiedByKind: Record<string, number>;
      oldRowsRemoved: number;
    };
  };

  it("moves every old code to MAT-, past a clash, with every check passing", () => {
    expect(JSON.stringify(problems, null, 1)).toBe("[]");
    expect(report.codes["SKU-0002"]).toBe("MAT-0002");
    expect(report.collisions).toEqual([{ from: "SKU-0001", to: "MAT-0901" }]);
    expect(store.materialList(next).map((m) => m.name)).toEqual(
      store.materialList(old).map((m) => m.name),
    );
    expect(store.materialList(next).some((m) => /^SKU-/.test(m.code))).toBe(
      false,
    );
    expect(Object.keys(report.copiedByKind).length).toBeGreaterThan(0);
  });

  it("keeps a deleted old material deleted, under a new id", () => {
    const gone = store.materialList(next).find((m) => m.code === "MAT-0900");
    expect(gone).toMatchObject({ name: "เลิกใช้", removed: "1" });
    expect(gone?.id).not.toBe("gone");
    expect(report.oldRowsRemoved).toBe(1);
  });

  it("only appends: saved history stays as it was", () => {
    expect(next.entries.slice(0, old.entries.length)).toEqual(old.entries);
    expect(next.entries.length).toBeGreaterThan(old.entries.length);
  });
});

describe("the local database (--local)", () => {
  it("saves over the read revision only, after a backup, and reads it back", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "material-codes-"));
    const file = path.join(dir, "app.db");
    const db = new DatabaseSync(file);
    db.exec(
      "create table app_state (singleton integer primary key check (singleton = 1), payload text not null, revision integer not null)",
    );
    db.prepare("insert into app_state values (1, ?, 7)").run(
      JSON.stringify(payload),
    );
    db.close();
    const row = readLocal(file);
    expect(row.revision).toBe(7);
    const next = { ...row.payload, entries: [] };
    const backup = path.join(dir, "app.db.bak");

    expect(() =>
      saveLocal(file, row.payload, next, 6, `${backup}-stale`),
    ).toThrow(/Concurrent write/);
    expect(readLocal(file)).toEqual(row);

    const saved = saveLocal(file, row.payload, next, 7, backup);
    expect(saved).toEqual({ payload: next, revision: 8 });
    expect(readLocal(backup)).toEqual(row);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe("renameMaterialCodesInPlace (--local)", () => {
  const day = "2026-12-08";
  // The sample with its materials back on SKU- (under `sku`, as saved before `code`) and
  // every note naming one, branch sheets, transfers and edits included.
  const sample = sampleData(day);
  const old: Database = structuredClone(sample);
  old.config.materialList = JSON.stringify(
    JSON.parse(old.config.materialList).map(({ code, ...row }: Values) => ({
      ...row,
      sku: code.replace(/^MAT-/, "SKU-"),
    })),
  );
  for (const e of old.entries)
    for (const key of Object.keys(e.values))
      if (key === "sku" || key.endsWith(".sku"))
        e.values[key] = e.values[key].replace(/^MAT-/, "SKU-");
  // Before material codes moved, products held no SKU- code of their own.
  old.config.products = JSON.stringify(
    JSON.parse(old.config.products).map((row: Values) => ({
      ...row,
      code: "",
    })),
  );
  const all = { ...store, ...model, ...ledger };
  const {
    payload: next,
    problems,
    report,
  } = renameMaterialCodesInPlace(all, old, day) as unknown as {
    payload: Database;
    problems: unknown[];
    report: { rowsRenamed: number; entriesRewritten: number };
  };

  it("moves every code in place, ids and entries kept, every check passing", () => {
    expect(JSON.stringify(problems, null, 1)).toBe("[]");
    expect(report.rowsRenamed).toBeGreaterThan(0);
    expect(report.entriesRewritten).toBeGreaterThan(0);
    expect(store.materialList(next)).toEqual(store.materialList(sample));
    expect(next.entries.map((e) => e.id)).toEqual(old.entries.map((e) => e.id));
    expect(next.config.materialList).not.toMatch(/"sku"/);
  });

  it("finds nothing left on a second run", () => {
    const again = renameMaterialCodesInPlace(all, next, day) as unknown as {
      payload: Database;
      problems: unknown[];
      report: { rowsRenamed: number; entriesRewritten: number };
    };
    expect(again.problems).toEqual([]);
    expect(again.report).toMatchObject({ rowsRenamed: 0, entriesRewritten: 0 });
    expect(again.payload.entries).toEqual(next.entries);
  });

  it("leaves the payload it is given as it was", () => {
    expect(JSON.parse(old.config.materialList)[0].sku).toMatch(/^SKU-/);
  });
});
