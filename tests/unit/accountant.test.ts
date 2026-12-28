import { describe, expect, it } from "vitest";
import {
  documentState,
  entries,
  ledgerRows,
  mutate,
  seed,
  type Database,
  type NoteKind,
  type Values,
} from "@/lib/store";

/* What the accountant asked for (2026-12-26): whether the document of every payment is in hand,
 * and a sales receipt's sum before VAT, VAT and GP. */
const day = "2026-12-01";
const owner = { role: "owner" } as const;
const branch = { role: "branch", branch: "ศาลาแดง" } as const;
const save = (db: Database, kind: NoteKind, values: Values) =>
  mutate(db, owner, kind, values, "", day);
const edit = (db: Database, targetId: string, values: Values) =>
  mutate(
    db,
    owner,
    "entryEdit",
    { targetId, values: JSON.stringify(values) },
    "",
    day,
  );

describe("ได้เอกสาร / ยังไม่ได้เอกสาร", () => {
  const spent = { itemType: "อื่นๆ", item: "หมึก", amount: "500" };

  it("is ยังไม่ได้ until marked, or ได้ at once with a file", () => {
    const none = save(seed, "expense", spent);
    expect(ledgerRows(none)[0].documents).toBe("pending");
    const id = none.entries.at(-1)!.id;
    const marked = edit(none, id, { docs: "received" });
    expect(ledgerRows(marked)[0].documents).toBe("received");
    expect(ledgerRows(edit(marked, id, { docs: "pending" }))[0].documents).toBe(
      "pending",
    );
    const filed = save(seed, "expense", { ...spent, attachment: "a.pdf" });
    expect(ledgerRows(filed)[0].documents).toBe("received");
  });

  it("a note saved before there was a choice reads by its file, but a sale's file proves the sale", () => {
    expect(documentState("pay", { attachment: "a.pdf" })).toBe("received");
    expect(documentState("pay", {})).toBe("pending");
    expect(documentState("sale", { attachment: "a.pdf" })).toBe("pending");
  });

  it("a branch's sale asks for one only with an expense", () => {
    const sale = (values: Values) =>
      entries(
        mutate(seed, branch, "sale", { boxes: "1", ...values }, "", day),
        "sale",
      )[0].values;
    expect(sale({ docs: "received" }).docs).toBeUndefined();
    expect(sale({ expense: "150", docs: "received" }).docs).toBe("received");
  });

  it("a PO goes by the payments it took; money in and a cancelled row have none", () => {
    const po = save(seed, "purchase", {
      supplier: "Foodiva",
      orderedKg: "100",
      price: "700",
    });
    expect(ledgerRows(po)[0].documents).toBeNull();
    const pay = { category: "meat", supplier: "Foodiva", amount: "30000" };
    const half = save(po, "pay", { ...pay, docs: "received" });
    expect(ledgerRows(half)[0].documents).toBe("received");
    expect(ledgerRows(save(half, "pay", pay))[0].documents).toBe("pending");
    expect(
      ledgerRows(save(seed, "expense", { ...spent, status: "cancelled" }))[0]
        .documents,
    ).toBeNull();
    expect(
      ledgerRows(save(seed, "income", { item: "ดอกเบี้ย", amount: "5" }))[0]
        .documents,
    ).toBeNull();
  });
});

describe("a sales receipt's ยอดก่อน VAT, VAT and GP", () => {
  const parts = { beforeVat: "10000", vat: "700", gp: "1070" };
  const income = (incomeType: string) =>
    entries(
      save(seed, "income", {
        incomeType,
        item: "LINE MAN",
        amount: "9555.10",
        ...parts,
      }),
      "income",
    )[0].values;

  it("is kept as typed on ค่าขาย, and on no other income", () => {
    expect(income("sales")).toMatchObject(parts);
    expect(income("other").vat).toBeUndefined();
  });
});
