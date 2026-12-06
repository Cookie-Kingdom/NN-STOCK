"use client";

import { useMemo, useState } from "react";
import { Notice } from "@/components/molecules/Notice";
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
  pl: "กำไรขาดทุน",
  assets: "สินทรัพย์",
} as const;
type Section = keyof typeof sections;

/** The shop's ledger, money both ways, in four sections picked at the top: 「บัญชี」 the book
 *  (every PO เนื้อ and PO รมควัน, every money-out line of Finance, every expense and income
 *  jotted by hand, with the running balance), 「ค้างชำระ」 what is still to pay, 「กำไรขาดทุน」 the
 *  P&L of a month or year, and 「สินทรัพย์」 what the asset expenses bought. */
export function AccountingPage({ ws }: { ws: Workspace }) {
  const { db, today } = ws;
  const [section, setSection] = useState<Section>("book");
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
        onChange={setSection}
        options={Object.entries(sections).map(([value, label]) => ({
          value: value as Section,
          label,
        }))}
      />
      {section === "book" && (
        <>
          <Notice className="my-0 text-body-sm">
            PO เนื้อและ PO รมควันจากหน้า Lots อยู่ในตารางนี้เป็นรายการรอจ่าย
            ยอดจ่ายจริงคิดจากรายการจ่ายเงินให้ผู้ขาย รายการจ่ายเงินอื่นจากหน้า
            Finance ขึ้นเองเป็นแถวจ่ายแล้ว ส่วนเงินที่ได้รับจดจากปุ่ม
            「บันทึกรายรับ」 ขึ้นเป็นแถวรายรับ ·
            ตัวเลขสีเหลืองคือยอดที่ยังรอจ่าย (นับในคงเหลือด้วย)
          </Notice>
          <AccountingBook ws={ws} ledger={ledger} />
        </>
      )}
      {section === "payables" && <AccountingPayables ws={ws} ledger={ledger} />}
      {section === "pl" && <AccountingPl ws={ws} />}
      {section === "assets" && <AccountingAssets ws={ws} ledger={ledger} />}
    </div>
  );
}
