import { Button } from "@/components/atoms/Button";
import { Caption } from "@/components/atoms/Text";
import { EmptyState } from "@/components/molecules/EmptyState";
import { baht, qty } from "@/lib/format";
import type { productSales } from "@/lib/store";
import { cn } from "@/lib/utils";
import { balanceBaht, flowBaht } from "./MoneySummary";
import { share } from "./PlTable";

export type ProductSale = ReturnType<typeof productSales>[number];

/** เมนูขายดี: each product's estimated sales as one bar split into its cost (grey), the
 *  channels' GP (light grey) and the profit left (slot 6), with the pieces and the sales
 *  beside its name and the profit and margin at the right. While a product has no cost yet, or
 *  `moneyMissing` (the span sold pieces with no money typed), its profit is not worked out:
 *  no green part, its sales read as มูลค่าตามราคาเมนู, and `onRecipe` opens Menu & Recipe.
 *  All figures are estimates (`productSales`). */
export function TopProducts({
  rows,
  moneyMissing = false,
  onRecipe,
}: {
  rows: ProductSale[];
  moneyMissing?: boolean;
  onRecipe?: () => void;
}) {
  if (!rows.length)
    return (
      <EmptyState
        compact
        text="ยังไม่มียอดขายในช่วงนี้"
        className="m-0 px-5 py-4"
      />
    );
  const parts = [
    { name: "ต้นทุน", tone: "bg-series-neutral" },
    { name: "GP", tone: "bg-series-neutral-subtle" },
    { name: "กำไร", tone: "bg-series-6" },
  ];
  return (
    <div className="grid gap-4 px-5 py-4 max-md:px-4">
      <div className="flex flex-wrap gap-x-4.5 gap-y-1 text-caption text-text-secondary">
        {parts.map((part) => (
          <span key={part.name} className="inline-flex items-center gap-1.5">
            <i className={cn("size-2.5 rounded-[3px]", part.tone)} />
            {part.name}
          </span>
        ))}
      </div>
      {rows.map((row) => {
        const pending = row.cost === null || moneyMissing;
        const values = [
          row.cost ?? 0,
          row.gp,
          pending ? 0 : Math.max(0, row.profit),
        ];
        const base = Math.max(row.sales, values[0] + values[1], 1);
        return (
          <div
            key={row.id}
            className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-x-3 gap-y-1.5 text-body-sm"
          >
            <span className="min-w-0">
              <span className="block truncate font-medium">{row.name}</span>
              <Caption>
                {qty(row.qty)} {row.unit} ·{" "}
                {pending ? "มูลค่าตามราคาเมนู" : "ยอดขาย"}{" "}
                {flowBaht(row.sales, "in")}
                {row.cost === null && " · ยังไม่มีต้นทุน"}
              </Caption>
            </span>
            {pending ? (
              <span className="text-right">
                <Caption className="block text-warning">
                  ยังคำนวณกำไรไม่ได้
                </Caption>
                {onRecipe && row.cost === null && (
                  <Button size="sm" variant="text" onClick={onRecipe}>
                    เปิดสูตร
                  </Button>
                )}
              </span>
            ) : (
              <span className="text-right whitespace-nowrap tabular-nums">
                <b className="block font-semibold">{balanceBaht(row.profit)}</b>
                <Caption>{share(row.profit, row.sales) || "—"}</Caption>
              </span>
            )}
            <span className="sr-only">
              ต้นทุน{" "}
              {row.cost === null ? "ยังไม่มี" : flowBaht(row.cost, "out")} · GP{" "}
              {balanceBaht(row.gp)} · กำไร{" "}
              {pending ? "ยังคำนวณไม่ได้" : balanceBaht(row.profit)}
            </span>
            <div
              aria-hidden
              className="col-span-full flex h-5.5 overflow-hidden rounded-sm bg-surface-sunken"
            >
              {parts.map(
                (part, i) =>
                  values[i] > 0 && (
                    <i
                      key={part.name}
                      title={`${part.name} ${baht(values[i])} · ${share(values[i], row.sales)} ของยอดขาย`}
                      className={cn(
                        "h-full not-first:border-l-2 not-first:border-surface",
                        part.tone,
                      )}
                      style={{ width: `${(values[i] / base) * 100}%` }}
                    />
                  ),
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
