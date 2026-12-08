import { describe, expect, it } from "vitest";
import {
  analyseLedgerCodes,
  stripLedgerCodes,
  stripLedgerCodesInPlace,
} from "../../scripts/strip-ledger-codes.mjs";
import * as store from "@/lib/store";
import { sampleData } from "@/lib/store/demo";
import type { Database, Entry } from "@/lib/store";

const day = "2026-12-08";
let typed = 0;
const note = (
  id: string,
  kind: string,
  values: Record<string, string>,
  role = "owner",
  branch = "",
) =>
  ({
    id,
    at: `2026-12-02T10:00:0${typed++}Z`,
    kind,
    role,
    lotId: "",
    branch,
    date: "2026-12-02",
    values,
  }) as Entry;
const expense = (item: string, sku: string, amount: string) => ({
  item,
  sku,
  amount,
  qty: "2",
  itemType: "อื่นๆ",
  purpose: "project",
  project: "Nerdnuea x LINE MAN",
  status: "paid",
});

// The sample as an old save left it: ledger items under SKU- codes, one renamed in Settings,
// one edited onto a code, one imported with its sheet's code, a stock note of one.
const sample = sampleData(day);
const old: Database = structuredClone({
  ...sample,
  config: {
    ...sample.config,
    skuNames: JSON.stringify([{ sku: "SKU-0101", name: "ถุงหิ้วใหญ่" }]),
    skuHigh: "SKU-0102",
  },
  entries: [
    ...sample.entries,
    note("x1", "expense", expense("ถุงหิ้ว", "SKU-0101", "100")),
    note("x22", "expense", expense("ถุงหิ้ว", "SKU-0101", "40")),
    note("x333", "expense", expense("กระดาษ", "", "30")),
    note("x4444", "entryEdit", {
      targetId: "x333",
      "to.sku": "SKU-0102",
      "to.item": "กระดาษ A4",
    }),
    note("x55555", "expense", {
      ...expense("ปากกา", "SKU-0103", "20"),
      importedAccounting: JSON.stringify({
        sku: "SKU-0103",
        sourceLabel: "เงินสด",
      }),
    }),
    note("x666666", "stockAdjust", {
      item: "ถุงหิ้ว",
      sku: "SKU-0101",
      qty: "3",
    }),
    // A deleted note keeps its code: it is history.
    note("x7777777", "expense", expense("ยาง", "SKU-0104", "5")),
    note("x88888888", "void", { targetId: "x7777777" }),
  ],
});
const material = store.materialList(old)[0].sku;

describe("analyseLedgerCodes", () => {
  const report = analyseLedgerCodes(store, old);

  it("finds every live note with a ledger code, not a list's code", () => {
    expect(report.notesByKindRole).toEqual({
      "expense/owner": 4,
      "stockAdjust/owner": 1,
    });
    expect(report.ledgerCodes).toBe(3);
    expect(report.edited).toBe(1);
    expect(report.importedSkuCells).toBe(1);
    expect(report.renamedOnCopy).toBe(3);
    expect(report.blockers).toEqual([]);
  });

  it("blocks a branch's note carrying one", () => {
    const branchy = structuredClone(old);
    branchy.entries.push(
      note(
        "b1",
        "stockItem",
        { id: "m-x", sku: "SKU-0999", name: "x" },
        "branch",
        "ศาลาแดง",
      ),
    );
    // A stockItem lays a row over the list: its code is a material's, not a ledger code.
    expect(analyseLedgerCodes(store, branchy).blockers).toEqual([]);
    branchy.entries.push(
      note(
        "b2",
        "daily",
        { sheet: "materials", sku: "SKU-0998" },
        "branch",
        "ศาลาแดง",
      ),
    );
    expect(
      analyseLedgerCodes(store, branchy).blockers.map(
        (b: { what: string }) => b.what,
      ),
    ).toEqual(["notes with role branch (the Owner may not write a copy)"]);
  });
});

describe("stripLedgerCodes", () => {
  const {
    payload: next,
    problems,
    report,
  } = stripLedgerCodes(store, old, day) as unknown as {
    payload: Database;
    problems: unknown[];
    report: { copiedByKind: Record<string, number>; voided: number };
  };
  const live = store.liveEntries(next);

  it("copies each note without its code and deletes the original, every check passing", () => {
    expect(JSON.stringify(problems, null, 1)).toBe("[]");
    expect(report.copiedByKind).toEqual({ expense: 4, stockAdjust: 1 });
    expect(report.voided).toBe(5);
    expect(live.some((e) => /^SKU-01/.test(e.values.sku ?? ""))).toBe(false);
    expect(next.config.skuNames).toBeUndefined();
    expect(next.config.skuHigh).toBeUndefined();
  });

  it("keeps the name the app showed, the edited values and the imported cells", () => {
    const items = store
      .entries(next, "expense")
      .filter((e) => !sample.entries.some((s) => s.id === e.id));
    expect(items.map((e) => e.values.item)).toEqual([
      "ถุงหิ้วใหญ่",
      "ถุงหิ้วใหญ่",
      "กระดาษ A4",
      "ปากกา",
    ]);
    expect(JSON.parse(items[3].values.importedAccounting)).toEqual({
      sourceLabel: "เงินสด",
    });
    expect(items.map((e) => e.at)).toEqual(
      ["x1", "x22", "x333", "x55555"].map(
        (id) => old.entries.find((e) => e.id === id)!.at,
      ),
    );
    expect(items.every((e) => e.actor === undefined)).toBe(true);
  });

  it("only appends: saved history stays as it was, a list's code untouched", () => {
    expect(next.entries.slice(0, old.entries.length)).toEqual(old.entries);
    expect(store.materialList(next)[0].sku).toBe(material);
    expect(next.entries.find((e) => e.id === "x7777777")?.values.sku).toBe(
      "SKU-0104",
    );
  });

  it("finds nothing left on a second run", () => {
    const again = stripLedgerCodes(store, next, day) as unknown as {
      problems: unknown[];
      report: { voided: number };
    };
    expect(again.problems).toEqual([]);
    expect(again.report.voided).toBe(0);
  });
});

describe("stripLedgerCodesInPlace (--local)", () => {
  const {
    payload: next,
    problems,
    report,
  } = stripLedgerCodesInPlace(store, old, day) as unknown as {
    payload: Database;
    problems: unknown[];
    report: { entriesRewritten: number };
  };

  it("drops every code in place, ids kept, every check passing", () => {
    expect(JSON.stringify(problems, null, 1)).toBe("[]");
    // The four expenses (the deleted one too), the edit and the stock note.
    expect(report.entriesRewritten).toBe(6);
    expect(next.entries.map((e) => e.id)).toEqual(old.entries.map((e) => e.id));
    expect(JSON.stringify(next.entries)).not.toMatch(/SKU-01/);
    expect(next.config.skuNames).toBeUndefined();
  });

  it("leaves the payload it is given as it was", () => {
    expect(old.entries.find((e) => e.id === "x1")?.values.sku).toBe("SKU-0101");
    expect(old.config.skuNames).toBeDefined();
  });
});
