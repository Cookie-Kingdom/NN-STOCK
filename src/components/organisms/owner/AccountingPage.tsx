"use client";

import { useMemo } from "react";
import { SegmentedChoice } from "@/components/molecules/SegmentedChoice";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { cashOpening, ledgerBook, ledgerRows, liveEntries } from "@/lib/store";
import { AccountingAssets } from "./AccountingAssets";
import { AccountingBook } from "./AccountingBook";
import { AccountingPayables } from "./AccountingPayables";
import { AccountingPl } from "./AccountingPl";
import type { Ledger } from "./accountingParts";

const sections = {
  book: "บัญชี",
  payables: "ค้างชำระ",
  pl: "งบกำไรขาดทุน",
  assets: "สินทรัพย์และค่าเสื่อม",
} as const;
type Section = keyof typeof sections;

/** The shop's ledger, money both ways, in four sections picked at the top: 「บัญชี」 the book
 *  (the money that really moved: every money-out line of Finance, each payment toward a PO or a
 *  payable included, every expense and income jotted by hand, with the running balance),
 *  「ค้างชำระ」 what is still to pay (the POs and payables), 「งบกำไรขาดทุน」 the
 *  statement of a month or year, and 「สินทรัพย์และค่าเสื่อม」 what the asset expenses bought. */
export function AccountingPage({ ws }: { ws: Workspace }) {
  const { db, today } = ws;
  const section = ws.accountingSection as Section;
  // Each reads the whole log: worked out once per db and day, not on every keystroke of a filter.
  const ledger = useMemo<Ledger>(() => {
    const all = ledgerRows(db);
    return {
      all,
      live: new Map(liveEntries(db).map((e) => [e.id, e])),
      book: new Map(
        ledgerBook(all, cashOpening(db, `${today}~`)).map((line) => [
          line.row,
          line,
        ]),
      ),
    };
  }, [db, today]);
  return (
    <div className="flex flex-col gap-4">
      <SegmentedChoice
        label="ส่วนของหน้า Accounting"
        className="self-start"
        value={section}
        onChange={ws.setAccountingSection}
        options={Object.entries(sections).map(([value, label]) => ({
          value: value as Section,
          label,
        }))}
      />
      {section === "book" && <AccountingBook ws={ws} ledger={ledger} />}
      {section === "payables" && <AccountingPayables ws={ws} ledger={ledger} />}
      {section === "pl" && <AccountingPl ws={ws} />}
      {section === "assets" && <AccountingAssets ws={ws} ledger={ledger} />}
    </div>
  );
}
