import type { ReactNode } from "react";
import { Caption, Muted } from "@/components/atoms/Text";
import { td, th } from "@/components/organisms/shared/tableCell";
import type { supplierBalances } from "@/lib/store";
import { cn } from "@/lib/utils";
import { FigureCard, FigureTable, Num } from "./PlTable";

/** The two gross columns of an owed table, hidden on a phone: their figures fold under the
 *  name (`folded`), so the name, what is still open and its button fit. */
export const gross = "max-md:hidden";
export const folded = (pairs: [string, ReactNode][]) => (
  <Caption as="span" className="block tabular-nums md:hidden">
    {pairs.map(([label, value]) => (
      <span key={label} className="block">
        {label} <span className="whitespace-nowrap">{value}</span>
      </span>
    ))}
  </Caption>
);

/** What is still unpaid per supplier (V2-CAL-13): the company's on Accounting, the shop's on
 *  its Finance. */
export function SupplierBalances({
  balances,
}: {
  balances: ReturnType<typeof supplierBalances>;
}) {
  return (
    <FigureCard title="ยอดค้างจ่ายแยกผู้ขาย / ผู้ให้บริการ">
      {balances.length ? (
        <FigureTable paginate>
          <thead>
            <tr>
              <th className={th}>ผู้ขาย / ผู้ให้บริการ</th>
              {["ยอดตามใบ", "จ่ายแล้ว", "ค้างจ่าย"].map((name, i) => (
                <th key={name} className={cn(th, "text-right", i < 2 && gross)}>
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {balances.map((x) => (
              <tr key={x.supplier}>
                <td className={td}>
                  {x.supplier}
                  {folded([
                    ["ยอดตามใบ", x.billed.format()],
                    ["จ่ายแล้ว", x.paid.format()],
                  ])}
                </td>
                <Num className={gross}>{x.billed.format()}</Num>
                <Num className={gross}>{x.paid.format()}</Num>
                {x.left.isPositive() ? (
                  <Num tone="warning">{x.left.format()}</Num>
                ) : (
                  <Num tone="ok">จ่ายครบแล้ว</Num>
                )}
              </tr>
            ))}
          </tbody>
        </FigureTable>
      ) : (
        <Muted className="px-5 py-3 text-body-sm max-md:px-4">
          ยังไม่มีใบจากผู้ขาย / ผู้ให้บริการ
        </Muted>
      )}
    </FigureCard>
  );
}
